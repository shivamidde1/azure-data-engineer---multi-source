import logger from "../utils/logger.js";
import * as store from "../db/webinar.db.js";
import { EVENTS, eventByKey, isEventConfigured } from "../config/webinarEvents.js";
import {
  addLeadAction,
  findLeadIdByPhone,
  updateLeadFields,
} from "./telecrm.service.js";
import {
  addRegistrant,
  clearOccurrenceCache,
  getNextSession,
  isZoomConfigured,
} from "./zoom.service.js";

/**
 * Orchestration between the HTTP layer, the SQLite store and Zoom.
 *
 * The controller never talks to Zoom directly: it persists the lead and
 * returns 202 immediately, then this module does the slow part. That way a
 * Zoom outage or a 3-second Zoom response never turns into a failed webhook on
 * TeleCRM's side (TeleCRM has no documented retry, so a failed call there
 * would lose the lead permanently).
 */

const MAX_ATTEMPTS = 5;
const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const SWEEP_BATCH = 20;

// Join link → TeleCRM. 12 attempts at the 5-minute sweep ≈ an hour, which
// covers TeleCRM taking its time to create a website lead that was only just
// pushed. Attempts are not spent while the Sync token is unconfigured. Which
// lead field and which action each event uses is in config/webinarEvents.js.
const MAX_CRM_ATTEMPTS = 12;
// A session this long past its start is over: sending its link would be noise.
const SESSION_GRACE_MS = 60 * 60 * 1000;

/** "Thu, 29 Oct, 6:00 pm" — the session as students read it, in IST. */
export const formatSession = (startMs) =>
  new Date(startMs).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * Tidy a phone number for Zoom while KEEPING its leading "+".
 *
 * Meta's Instant Form captures the number with its international dial code
 * ("+918179766495") because the user picks a country in the phone widget, and
 * this ad targets IMGs worldwide. Stripping the "+" would throw away the only
 * reliable country signal we have, so we keep it and merely drop the spaces
 * and dashes.
 *
 * Deliberately does NOT prepend a default country code to a bare local number:
 * inventing "+91" for a 10-digit US number is worse than leaving it ambiguous.
 *
 * NOTE: this is intentionally different from `normalizePhone` in
 * telecrm.service.js, which must stay digits-only because TeleCRM keys leads on
 * that format. Same field, two representations, for two different consumers.
 */
export const toInternationalPhone = (raw) => {
  if (!raw) return "";
  const s = String(raw).trim();
  const digits = s.replace(/\D/g, "");
  if (!digits) return "";
  return s.startsWith("+") ? `+${digits}` : digits;
};

/**
 * Meta Instant Forms collect one "full name" field, and that is what TeleCRM
 * stores — but Zoom requires `first_name`. Split on the first space and treat
 * the remainder as the surname.
 */
export const splitName = (name = "", first = "", last = "") => {
  const f = String(first || "").trim();
  const l = String(last || "").trim();
  if (f) return { firstName: f, lastName: l };

  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: "", lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
};

/**
 * Where a new lead's row is filed: the event's next session. With none
 * scheduled (or Zoom unreachable) it is filed under the event's latest
 * meeting with no session and parks; `registerRow` resolves it again later.
 */
export const resolveSessionKeys = async (event) => {
  try {
    const session = await getNextSession(event);
    if (session) {
      return { meetingId: session.meetingId, occurrenceId: session.occurrenceId, session };
    }
  } catch (err) {
    logger.warn(`[webinar] Could not resolve ${event.label} session: ${err.message}`);
  }
  return { meetingId: event.meetingIds().at(-1), occurrenceId: null, session: null };
};

/**
 * Push one stored row to Zoom and record the outcome.
 * Never throws — callers are fire-and-forget.
 *
 * The session is resolved here rather than taken from the row, so a row that
 * parked while nothing was scheduled registers into whatever is next once it
 * is — for the CV Webinar, that is a different meeting.
 */
export const registerRow = async (row) => {
  try {
    const event = eventByKey(row.event_key);

    let session;
    try {
      session = await getNextSession(event);
    } catch (err) {
      store.markFailed(row.id, err.message, true);
      logger.error(`[webinar] Could not resolve ${event.label} session for ${row.email}: ${err.message}`);
      return { ok: false, retryable: true, error: err.message };
    }

    // Nothing to register into yet. Park the lead rather than failing it: it
    // is waiting, not failing, so it must not spend one of its retry attempts.
    if (!session) {
      const error = `no upcoming ${event.label} session — schedule the next one in Zoom`;
      store.markParked(row.id, error);
      logger.warn(`[webinar] Parked ${row.email}: ${error}`);
      return { ok: false, retryable: true, parked: true, error };
    }

    // A row that sat parked can find the person has since registered again
    // for this same session; registering both would WhatsApp them twice.
    const other = store.findRegistration(session.meetingId, session.occurrenceId, row.email);
    if (other && other.id !== row.id) {
      store.markDuplicate(row.id, `same session as row ${other.id}`);
      logger.info(`[webinar] ${row.email} already has row ${other.id} for this session`);
      return { ok: false, duplicate: true };
    }

    const result = await addRegistrant(session, {
      email: row.email,
      firstName: row.first_name || row.email.split("@")[0],
      lastName: row.last_name,
      phone: row.phone,
      // Used to answer the Zoom form's required custom questions with the
      // student's real answers instead of placeholders.
      lead: {
        medSchool: row.med_school,
        journeyStage: row.journey_stage,
        examTimeframe: row.exam_timeframe,
      },
    });

    if (result.ok) {
      store.markRegistered(row.id, result);
      logger.info(
        `[webinar] Registered ${row.email} for ${event.label} (registrant ${result.registrantId})`,
      );
      // Straight on to TeleCRM so the WhatsApp goes out within seconds; the
      // sweeper retries anything this first try can't finish.
      await syncJoinLinkToCrm({
        ...row,
        zoom_join_url: result.joinUrl,
        meeting_id: result.meetingId,
        occurrence_id: result.occurrenceId || row.occurrence_id,
      });
      return result;
    }

    store.markFailed(row.id, result.error, result.retryable);
    logger.error(
      `[webinar] ${result.retryable ? "Retryable" : "Permanent"} failure for ` +
        `${row.email}: ${result.error}`,
    );
    return result;
  } catch (err) {
    // An unexpected throw is treated as retryable — better to try again than
    // to discard a paid-for lead.
    store.markFailed(row.id, err.message, true);
    logger.error(`[webinar] Unexpected error for ${row.email}: ${err.message}`);
    return { ok: false, retryable: true, error: err.message };
  }
};

/**
 * Put a registrant's personal join link on their TeleCRM lead, then log the
 * event's "link ready" action (Awareness: "Zoom Link Ready"; CV: "CV Webinar
 * Link Ready"). That action is what the event's TeleCRM workflow listens for:
 * it sends the approved WhatsApp template, reading the link (and, for the CV
 * Webinar, the session date) back out of the lead's fields. The fields are
 * written first, so they are always in place by the time the workflow runs.
 *
 * The lead id comes from TeleCRM itself for Meta leads (the workflow sends
 * it), and is looked up by phone for /webinar sign-ups, whose lead was pushed
 * moments earlier. Never throws; every outcome is recorded on the row.
 */
export const syncJoinLinkToCrm = async (row) => {
  try {
    if (!row.zoom_join_url) return;
    const event = eventByKey(row.event_key);

    // occurrence_id is the session's start time in epoch ms. Don't WhatsApp a
    // link for a Sunday that has already happened (e.g. a backlog that sat
    // waiting for the Sync token to be configured).
    const start = Number(row.occurrence_id);
    if (start && start + SESSION_GRACE_MS < Date.now()) {
      store.markCrmFinal(row.id, "skipped", "session already over");
      return;
    }

    let leadId = row.telecrm_lead_id || null;
    if (!leadId) {
      const found = await findLeadIdByPhone(row.phone);
      if (!found.ok || !found.leadId) {
        const reason = found.ok ? "lead not in TeleCRM yet" : found.error;
        store.markCrmRetry(row.id, reason, found.configured !== false);
        if (found.configured === false) {
          logger.warn(`[webinar] Join link for ${row.email} waiting: ${found.error}`);
        }
        return;
      }
      leadId = found.leadId;
    }

    const session = start ? formatSession(start) : "the next session";
    const fields = { [event.crmLinkField]: row.zoom_join_url };
    if (event.crmSessionField) fields[event.crmSessionField] = session;

    const upd = await updateLeadFields(leadId, fields);
    if (!upd.ok) {
      store.markCrmRetry(row.id, upd.error, upd.configured !== false);
      logger.warn(`[webinar] Could not put join link on lead ${leadId}: ${upd.error}`);
      return;
    }

    // The action's default Notes field is mandatory (TeleCRM locks it on) and
    // an action missing it is silently dropped — so always fill it, within
    // its 102-character limit.
    const notes = `${event.noteLabel} saved for ${session} IST. WhatsApp sent by workflow.`.slice(0, 102);
    const act = await addLeadAction(leadId, event.crmAction(), { notes });
    if (!act.ok) {
      store.markCrmRetry(row.id, act.error, act.configured !== false);
      logger.warn(`[webinar] Link on lead ${leadId} but action not logged: ${act.error}`);
      return;
    }

    store.markCrmSynced(row.id, leadId);
    logger.info(`[webinar] ${event.label} join link on TeleCRM lead ${leadId} for ${row.email}; WhatsApp workflow triggered`);
  } catch (err) {
    store.markCrmRetry(row.id, err.message, true);
    logger.error(`[webinar] CRM sync error for ${row.email}: ${err.message}`);
  }
};

/**
 * Accept a lead: persist first, then register.
 * Returns quickly; the Zoom call is deliberately not awaited by the caller.
 */
export const acceptLead = (lead) => {
  const { row, duplicate } = store.upsertLead(lead);

  if (duplicate) {
    logger.info(
      `[webinar] Duplicate ignored for ${row.email} (status=${row.status})`,
    );
    return { row, duplicate: true };
  }

  // Fire and forget — the response has already gone back to TeleCRM.
  registerRow(row).catch(() => {});
  return { row, duplicate: false };
};

/**
 * Register a lead from the site's own /webinar form.
 *
 * Called by contact.controller.js AFTER the lead is safely in TeleCRM's hands,
 * and deliberately not awaited there: the visitor's submit must never wait on
 * Zoom, and must never fail because of it. So this function never throws — a
 * missing config, a Zoom outage or a bad row is logged and the website lead
 * stands regardless. Zoom's own confirmation email is what carries the
 * visitor's personal join link.
 *
 * The session is resolved BEFORE the row is stored, as the TeleCRM route
 * does. The meeting registers per occurrence, and the store de-duplicates on
 * meeting + occurrence + email — without it, someone who registered for one
 * Sunday would be silently treated as a duplicate for every later Sunday.
 */
export const registerWebsiteLead = async ({
  name,
  email,
  phone,
  medSchool,
  stage,
  eventKey = "awareness",
}) => {
  try {
    // /webinar registers into the Awareness Session, /free-cv-session into the
    // CV Webinar. Anything unknown falls back to Awareness, as before.
    const event = eventByKey(eventKey);
    if (!isEventConfigured(event)) {
      logger.warn(`[webinar] Zoom env vars not set for ${event.label} — website registration not sent to Zoom`);
      return;
    }

    const cleanEmail = String(email || "").trim().toLowerCase();
    const { firstName, lastName } = splitName(name);
    if (!cleanEmail || !firstName) {
      logger.warn("[webinar] Website registration missing email or name — not sent to Zoom");
      return;
    }

    // With no session resolved the row parks, and the sweeper registers it
    // once one can be.
    const { meetingId, occurrenceId } = await resolveSessionKeys(event);

    acceptLead({
      eventKey: event.key,
      meetingId,
      occurrenceId,
      email: cleanEmail,
      firstName,
      lastName,
      phone: toInternationalPhone(phone),
      medSchool,
      journeyStage: stage,
    });
  } catch (err) {
    logger.error(`[webinar] Website registration error for ${email}: ${err.message}`);
  }
};

/**
 * Retry sweeper.
 *
 * Covers three cases: Zoom was down, we were rate-limited, or there was no
 * upcoming occurrence when the lead arrived. The last one is why the
 * occurrence cache is cleared first — when you schedule new sessions in Zoom,
 * the parked leads must see them.
 */
export const sweep = async () => {
  if (!isZoomConfigured()) return;

  try {
    clearOccurrenceCache();

    const expired = store.expireExhausted(MAX_ATTEMPTS);
    if (expired) {
      logger.warn(`[webinar] ${expired} registration(s) gave up after ${MAX_ATTEMPTS} attempts`);
    }

    const rows = store.claimRetryable(MAX_ATTEMPTS, SWEEP_BATCH);
    if (rows.length) {
      logger.info(`[webinar] Sweeper retrying ${rows.length} registration(s)`);
      for (const row of rows) {
        // Sequential on purpose: tiny volume, and it keeps us well inside Zoom's
        // rate limit without needing a concurrency limiter.
        await registerRow(row);
      }
    }

    // Registered with Zoom, but the link has not reached TeleCRM yet.
    const crmExpired = store.expireCrmExhausted(MAX_CRM_ATTEMPTS);
    if (crmExpired) {
      logger.warn(`[webinar] ${crmExpired} join link(s) never reached TeleCRM — no WhatsApp sent`);
    }
    for (const row of store.claimCrmPending(MAX_CRM_ATTEMPTS, SWEEP_BATCH)) {
      await syncJoinLinkToCrm(row);
    }
  } catch (err) {
    logger.error(`[webinar] Sweeper error: ${err.message}`);
  }
};

let timer = null;

/** Start the sweeper. No-op when Zoom isn't configured. */
export const startSweeper = () => {
  if (timer) return;
  if (!isZoomConfigured()) {
    logger.warn(
      "[webinar] Zoom env vars not set — registration endpoint disabled, sweeper not started",
    );
    return;
  }
  timer = setInterval(() => { sweep(); }, SWEEP_INTERVAL_MS);
  timer.unref?.(); // never hold the process open on shutdown
  logger.info("[webinar] Retry sweeper started (every 5 min)");
};

export const stopSweeper = () => {
  if (timer) clearInterval(timer);
  timer = null;
};

export { store };
