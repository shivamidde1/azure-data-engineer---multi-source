import logger from "../utils/logger.js";

const TELECRM_BASE = "https://next-api.telecrm.in";
// The Sync API is a different host AND a different token type — an Async token is
// rejected by Sync endpoints and vice versa.
const TELECRM_SYNC_BASE = "https://next.telecrm.in/autoupdate/v2";

// Hard ceiling on one delivery attempt. `fetch` has no default timeout, so a
// TeleCRM that accepts the connection and then stalls would hold the visitor's
// form submission open until the OS gives up on the socket (minutes). The
// caller retries out of band, so failing fast here costs nothing.
const REQUEST_TIMEOUT_MS = 8000;

// The read-back is an extra round trip on the visitor's submit, so it gets a
// tighter budget than the write. Failing to verify is not failing to deliver
// (see verifyLeadLanded), so giving up early is cheap.
const VERIFY_TIMEOUT_MS = 4000;

/**
 * Is this HTTP status worth trying again later?
 *
 * 5xx / 408 / 429 are the textbook transient set — TeleCRM's own 500s
 * (`{"error":"SERVER_ERROR"}`) are what motivated the queue in the first place.
 *
 * 401/403 are deliberately IN the retryable set even though they look like
 * permanent config errors. The queue outlives a process restart, so a wrong or
 * rotated TELECRM_TOKEN becomes recoverable: fix the env, restart, and the
 * backlog flushes. Treating them as permanent would dead-letter real leads over
 * a typo in .env.
 *
 * Everything else 4xx (a malformed payload, a bad enterprise id in the URL) will
 * fail identically forever, so retrying only delays the loud log.
 */
const isRetryableStatus = (status) =>
  status >= 500 || status === 408 || status === 429 || status === 401 || status === 403;

// Human-readable lead source per form `type`, so you can tell in TeleCRM where
// a lead came from instead of every form looking identical.
const SOURCE_LABELS = {
  contact: "Website — Contact Form",
  exit_intent: "Website — Exit Popup",
  mentorship: "Website — Mentorship Form",
  book_slot: "Website — Book a Slot (In-Person Meet)",
  // /webinar registrations. This label is what a TeleCRM automation can key on
  // to push the lead into the Zoom auto-registration flow.
  webinar: "Website — Webinar Registration",
  // /free-cv-session landing page: registered into the CV Webinar Zoom meeting.
  cv: "Website — Free CV Session",
};

/**
 * Normalize a phone number to TeleCRM's expected format: digits only, including
 * country code, no '+' or spaces (e.g. "+91 98765 43210" -> "919876543210").
 * TeleCRM uses phone as the unique lead identifier, so consistent formatting is
 * what makes de-duplication / updates work. A bare 10-digit number (no country
 * code) gets the default country code prepended.
 */
const normalizePhone = (raw, defaultCc = "91") => {
  if (!raw) return "";
  let digits = String(raw).replace(/\D/g, ""); // strip +, spaces, dashes, etc.
  if (!digits) return "";
  if (digits.length === 10) digits = defaultCc + digits; // local number
  return digits;
};

/**
 * TeleCRM's `current_usmle_stage` dropdown option labels use capital "For"
 * ("Preparing For Step 1" / "Preparing For Step 2 CK"), which doesn't
 * exactly match the mentorship form's own copy ("Preparing for Step 1" /
 * "Preparing for Step 2 CK"). Translate the known values; anything not in
 * this map (including "Not Started Yet", which already matches TeleCRM's
 * option verbatim) is passed through unchanged so this step never itself
 * drops a value.
 *
 * "Alreay Attempted" is misspelled in TeleCRM's own option list. The value has
 * to match their option exactly or the field is silently discarded, so the
 * typo is reproduced here on purpose — the form shows the correct spelling.
 * If someone ever fixes it in TeleCRM, delete this line.
 *
 * The form's "I'm not an MBBS student / just exploring" option is deliberately
 * absent: TeleCRM has no such option, so LeadForm.tsx sends an empty `stage`
 * for it and records the disqualification in the message instead.
 */
const USMLE_STAGE_TELECRM_LABELS = {
  "Preparing for Step 1": "Preparing For Step 1",
  "Preparing for Step 2 CK": "Preparing For Step 2 CK",
  "Already Attempted": "Alreay Attempted",
};
const normalizeUsmleStage = (raw) =>
  raw ? USMLE_STAGE_TELECRM_LABELS[raw] || raw : raw;

/**
 * TeleCRM's `country` dropdown uses a couple of labels that don't exactly
 * match the mentorship form's college-country picker (e.g. "United States"
 * vs "United States of America", "Other" vs "Others"). Translate the known
 * mismatches; anything else (including every country that already matches
 * verbatim) passes through unchanged.
 */
const COLLEGE_COUNTRY_TELECRM_LABELS = {
  "United States": "United States of America",
  Other: "Others",
};
const normalizeCollegeCountry = (raw) =>
  raw ? COLLEGE_COUNTRY_TELECRM_LABELS[raw] || raw : raw;

/**
 * Read a lead back out of TeleCRM to prove the write actually landed.
 *
 * WHY THIS EXISTS: the Async API is, in TeleCRM's own words, "fire and forget —
 * no immediate response data". `autoupdatelead` answers a bare `OK` whether it
 * stored the lead or dropped it. On 2026-09-25, between 08:00 and 10:36 UTC, it
 * answered `OK` to every new-lead create and persisted none of them; updates to
 * existing leads kept working and the Facebook integration kept creating leads in
 * the same workspace, so nothing anywhere looked wrong. Roughly two and a half
 * hours of website leads existed only in the notification emails.
 *
 * No amount of care on the write side can detect that, because the response
 * carries no information. The only way to know is to ask a second time. The Sync
 * API is a separate host and token type that does return real JSON, so this reads
 * the lead back by its identifier.
 *
 * DELIBERATELY NOT the delivery path: the Sync API cannot upsert (create 409s on
 * an existing lead, update needs a leadId in the path and 404s without one), and
 * `autoupdatelead`'s upsert is what drives the workspace's "Recaptured Leads"
 * automation. Verifying leaves all of that untouched.
 *
 * @returns {Promise<boolean|null>} true = confirmed present, false = confirmed
 *   absent (the write lied), null = could not check, which is NOT a failure.
 */
const verifyLeadLanded = async (phone) => {
  const enterpriseId = process.env.TELECRM_ENTERPRISE_ID;
  const syncToken = process.env.TELECRM_SYNC_TOKEN;
  // Unconfigured is not a failure: without a sync token this whole function is a
  // no-op and delivery behaves exactly as it did before it existed.
  if (!enterpriseId || !syncToken || !phone) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${TELECRM_SYNC_BASE}/enterprise/${enterpriseId}/lead/search`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${syncToken}`,
          "Content-Type": "application/json",
        },
        // Search is exact-match, and `phone` is the identifier field, so this is
        // the same key the write used — normalized by the same function.
        body: JSON.stringify({ fields: { phone } }),
        signal: controller.signal,
      },
    );
    if (!res.ok) {
      // A 401 here means the sync token is missing or is an Async token. Worth
      // shouting about, but it says nothing about whether the lead was stored.
      logger.warn(
        `[telecrm] Verify skipped — sync search returned HTTP ${res.status}. ` +
          (res.status === 401
            ? "TELECRM_SYNC_TOKEN must be a Sync-typed token; Async tokens are rejected."
            : ""),
      );
      return null;
    }
    const data = await res.json();
    return Number(data?.total_count) > 0;
  } catch (err) {
    const reason = err.name === "AbortError" ? `timed out after ${VERIFY_TIMEOUT_MS}ms` : err.message;
    logger.warn(`[telecrm] Verify skipped — ${reason}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Is this lead in TeleCRM yet? Same contract as verifyLeadLanded (true / false /
 * null = could not check), keyed on the lead's raw phone. The retry queue asks
 * this before re-sending a lead that was only queued because the first read-back
 * missed it: TeleCRM often hasn't indexed a brand-new lead a few milliseconds
 * after the write, and writing it again would count as a recapture
 * (capture_frequency 2, status flipped to "Recaptured Leads").
 */
export const isLeadInCRM = (lead = {}) => verifyLeadLanded(normalizePhone(lead.phone));

/**
 * Sync API helpers used by the webinar flow to put a student's Zoom join link
 * on their lead and log the "Zoom Link Ready" action that fires the WhatsApp
 * workflow (see backend/docs/webinar-zoom-whatsapp.md).
 *
 * Deliberately the Sync API, never `autoupdatelead`: that upsert counts as a
 * re-submission, and the workspace's recapture automation would flip every
 * registrant to "Recaptured Leads" (backend/docs/telecrm-recaptured-leads.md).
 * A Sync update by lead id is a plain edit.
 *
 * Never throws. `configured: false` means the Sync token or enterprise id is
 * missing — callers treat that as "wait", not "fail", so a backlog survives
 * until the token is set.
 */
const syncRequest = async (path, body) => {
  const enterpriseId = process.env.TELECRM_ENTERPRISE_ID;
  const syncToken = process.env.TELECRM_SYNC_TOKEN;
  if (!enterpriseId || !syncToken) {
    return {
      ok: false,
      configured: false,
      error: "TELECRM_SYNC_TOKEN or TELECRM_ENTERPRISE_ID is not set",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${TELECRM_SYNC_BASE}/enterprise/${enterpriseId}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${syncToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // Non-JSON body: keep the raw text for the error message below.
    }
    return {
      ok: res.ok,
      configured: true,
      status: res.status,
      data,
      error: res.ok ? undefined : `HTTP ${res.status} ${text.slice(0, 300)}`,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err.name === "AbortError" ? `timed out after ${REQUEST_TIMEOUT_MS}ms` : err.message,
    };
  } finally {
    clearTimeout(timer);
  }
};

/**
 * The id of the lead with this phone number, or null if TeleCRM has none yet.
 * Phone is the workspace's lead identifier, normalized exactly as the write
 * path does, so this finds the lead `pushLeadToTeleCRM` created.
 */
export const findLeadIdByPhone = async (phone) => {
  const normalized = normalizePhone(phone);
  if (!normalized) return { ok: false, configured: true, leadId: null, error: "no phone" };
  const r = await syncRequest("/lead/search?limit=1", { fields: { phone: normalized } });
  return { ...r, leadId: r.ok ? r.data?.data?.[0]?.id || null : null };
};

/**
 * Set fields on a lead by id. TeleCRM answers 200 even when it drops a field
 * that failed validation, listing it in `remarks` — so a field named there is
 * reported as a failure rather than trusted.
 */
export const updateLeadFields = async (leadId, fields) => {
  const r = await syncRequest(`/lead/${encodeURIComponent(leadId)}`, { fields });
  const remarks = r.data?.remarks;
  const dropped =
    r.ok && remarks && Object.keys(fields).filter((k) => JSON.stringify(remarks).includes(k));
  if (dropped?.length) {
    return { ...r, ok: false, error: `TeleCRM dropped ${dropped.join(", ")}: ${JSON.stringify(remarks)}` };
  }
  return r;
};

/**
 * Log an action on a lead by id. Custom action types go as their bare number
 * ("1002" for ACTION_1002) — TeleCRM prepends "ACTION_" itself. Any field
 * the action marks mandatory (e.g. its default `notes`) must be included, or
 * TeleCRM silently drops the action.
 */
export const addLeadAction = (leadId, type, fields = {}) =>
  syncRequest(`/lead/${encodeURIComponent(leadId)}/action`, {
    actions: [{ type: String(type).replace(/^ACTION_/, ""), fields }],
  });

/**
 * The lead's most recent Facebook form submission since `sinceMs`, or null.
 *
 * TeleCRM logs EVERY Facebook form submission as a FACEBOOK action on the
 * lead, returning people included, and that action carries the form name
 * (`formName`) and every answer (`fbLeadMappings`). The lead's own fields do
 * NOT reliably reflect it: on a recapture TeleCRM keeps the old ad's values
 * (a lead captured 8 times still showed "First Aid 2026 16-Apr" after
 * submitting the Awareness form). So this action is the only trustworthy
 * record of which form someone just used.
 */
export const getLatestFacebookSubmission = async (leadId, sinceMs) => {
  const r = await syncRequest(`/lead/${encodeURIComponent(leadId)}/action/search?limit=10`, {
    type: "FACEBOOK",
    created_on: { from: sinceMs, to: Date.now() },
  });
  if (!r.ok) return { ...r, submission: null };
  const newest =
    (r.data?.data || []).sort((a, b) => (b.creationTimestamp || 0) - (a.creationTimestamp || 0))[0] ||
    null;
  return { ...r, submission: newest };
};

/**
 * Push (create or update) a lead in TeleCRM.
 *
 * Design notes:
 * - BEST-EFFORT: this never throws. A CRM outage must not break the visitor's
 *   form submission — the caller can ignore the return value safely.
 * - ONE ATTEMPT: this is the delivery primitive, not the delivery policy. It
 *   tries exactly once and reports whether the failure is worth repeating via
 *   `retryable`. Durability lives in telecrmQueue.js, which owns the disk queue,
 *   the backoff schedule and the dead-letter file. Call `deliverLead` from there
 *   rather than this function directly, or a failed lead is gone again.
 * - OBSERVABLE: unlike the previous inline version, this checks `res.ok` and
 *   logs the HTTP status + response body on failure (fetch does NOT throw on
 *   401/400). That turns silent failures into something you can see in the logs
 *   and verify delivery against.
 *
 * Required env vars:
 *   TELECRM_ENTERPRISE_ID  — the enterprise/company id in the API URL
 *   TELECRM_TOKEN          — the Async API bearer token (Integration page)
 * Optional:
 *   TELECRM_ASSIGNEE       — email to auto-assign leads to (default below)
 *
 * NOTE on fields: `name`, `phone`, `email`, `status`, `form_name` are
 * standard. The custom ones (`med_school`, `queries`, `mbbs_year`,
 * `current_usmle_stage`, `exam_target_date`, `country`, `state`, UTM params)
 * are mapped 1:1 from the actual site form fields (Name, Email, Phone, Med
 * School, Message, + MBBS year on the exit popup, + USMLE stage / target
 * exam month / college country+state on the mentorship form). They only
 * land if those exact field API names exist in your TeleCRM — verified against
 * the live field list on 2026-08-21, including utm_source/medium/campaign/
 * term/content and the ad click ids gclid/fbclid/gbraid/wbraid/msclkid.
 * TeleCRM ignores field names it doesn't recognise rather than rejecting the
 * lead (proven by the utm_* params, which had no fields for months while leads
 * kept arriving) — so an unmapped extra is silently dropped, never fatal.
 * `oppref` (ChatGPT Ads) is captured by the frontend and rides through on the
 * spread, so it needs a TeleCRM field of that exact name or it lands nowhere but
 * the notification email. `rdt_cid` (Reddit Ads) is the exception: TeleCRM
 * cannot hold a field by that name at all, so it is renamed explicitly below.
 *
 * @param {Object} lead - form data ({ name, email, phone, medSchool, mbbsYear,
 *   message, type, stage, qualified, date, medSchoolCountry, medSchoolState, ...utmParams })
 * @returns {Promise<{success:boolean, retryable?:boolean, skipped?:boolean, status?:number, body?:string, error?:string, verified?:boolean|null}>}
 *   `verified` is true when the lead was read back out of the CRM, null when the
 *   read-back could not run (no TELECRM_SYNC_TOKEN, or the check itself failed).
 *   A confirmed-absent lead is returned as a retryable failure, never a success.
 */
export const pushLeadToTeleCRM = async (lead = {}) => {
  const enterpriseId = process.env.TELECRM_ENTERPRISE_ID;
  const token = process.env.TELECRM_TOKEN;

  if (!enterpriseId || !token) {
    logger.warn(
      "[telecrm] Skipped lead push — TELECRM_ENTERPRISE_ID / TELECRM_TOKEN not set in env.",
    );
    // Retryable, and `skipped` so the queue knows not to burn an attempt on it:
    // nothing was sent, so counting this towards the dead-letter limit would
    // expire a perfectly good lead while the env was simply not filled in yet.
    return { success: false, skipped: true, retryable: true };
  }

  const {
    name,
    email,
    phone,
    medSchool,
    mbbsYear,
    message,
    type,
    // Pulled out so they don't get spread into TeleCRM as stray fields:
    countryCode, // already encoded into `phone`
    stage, // mentorship form's USMLE-stage dropdown; mapped to current_usmle_stage below
    date, // mentorship form's target exam month ("YYYY-MM"); mapped to exam_target_date below
    medSchoolCountry, // mentorship form's college-country picker; mapped to `country` below
    medSchoolState, // mentorship form's Indian-state picker (India only); mapped to `state` below
    SlotDate, // "Book a Slot" widget's chosen date; mapped to TeleCRM's `date` below
    SlotTime, // "Book a Slot" widget's chosen time; mapped to TeleCRM's `slottime` below
    rdt_cid, // Reddit Ads click id; mapped to TeleCRM's "rdt cid" below
    qualified, // mentorship form only; false when the visitor is self-disqualified —
    // pulled out so it isn't spread into TeleCRM as a stray boolean field, and used
    // below to set `status` instead
    ...utmParams // utm_* params + ad click ids (gclid, fbclid, …) remain
  } = lead;

  const body = {
    fields: {
      // --- Standard TeleCRM fields ---
      name: name || undefined,
      email: email || undefined,
      phone: normalizePhone(phone) || undefined,
      // `qualified === false` rather than `!qualified`: only the mentorship form's
      // escape option sends this field at all. Contact, Exit-Intent and Book-a-Slot
      // never do, so it arrives `undefined` for them and must fall through to the
      // normal status — a loose falsy check would wrongly catch that `undefined`.
      status: qualified === false ? "Not a MBBS Student" : "New Enquiry",
      form_name: SOURCE_LABELS[type] || "Website",
      // --- Custom fields, mapped from the actual site form fields ---
      // (must exist with these exact API names in your TeleCRM)
      med_school: medSchool || undefined, // "Med School" input
      queries: message || undefined, // "Message" textarea
      // exit-popup only. `mbbs_year_of_passing`, NOT `mbbs_year`: the latter is
      // the name this sent until 2026-09-25 and no such field exists in TeleCRM,
      // so every exit-popup year was quietly dropped on arrival. Checked against
      // the live field list — the label is "MBBS Year Of Passing".
      mbbs_year_of_passing: mbbsYear || undefined,
      current_usmle_stage: normalizeUsmleStage(stage) || undefined, // mentorship form only
      exam_target_date: date || undefined, // mentorship form only, "YYYY-MM"
      country: normalizeCollegeCountry(medSchoolCountry) || undefined, // college country (mentorship form only)
      state: medSchoolState || undefined, // Indian state, only set when country === India
      // --- "Book a Slot" widget: the appointment slot the visitor picked ---
      // TeleCRM's API names for these do NOT match their labels — the field
      // LABELLED "SlotDate" has apiName `date`, and "SlotTime" has `slottime`.
      // This previously let `SlotDate`/`SlotTime` ride through the ...utmParams
      // spread verbatim, so TeleCRM matched neither name and silently dropped
      // both. Careful reading `date:` here: it is the *slot* date. The
      // mentorship form's own `date` (target exam month) is a different value
      // and goes to exam_target_date above.
      date: SlotDate || undefined,
      slottime: SlotTime || undefined,
      // --- Reddit Ads click id ---
      // Reddit puts this on the landing URL as `rdt_cid`, and that's the name
      // the frontend captures it under (traffic.ts). TeleCRM can't hold a field
      // by that name: its field-name box rejects underscores outright ("only
      // alphanumeric with dash and space allowed"), and it then uses whatever
      // you typed VERBATIM as the api name. So the field had to be created as
      // "rdt cid" — space included — and the rename happens here.
      // Established on 2026-09-07 by posting `rdt_cid`, `rdt-cid` and `rdt cid`
      // on one test lead and seeing which value stuck; only the space matched.
      // (The underscored api names above — med_school, utm_source, … — predate
      // this restriction or were made another way; don't copy them as proof
      // that a new underscored field can be created.)
      "rdt cid": rdt_cid || undefined,
      // --- Optional auto-assignment (only sent if configured) ---
      ...(process.env.TELECRM_ASSIGNEE
        ? { assignee: process.env.TELECRM_ASSIGNEE }
        : {}),
      // --- Marketing attribution (utm_source, utm_medium, ...) when present ---
      ...utmParams,
      // A Google Ads click id wins the channel, whatever the browser classified
      // this visit as. The frontend sets lead_channel from the page load that
      // started the session, but re-attaches a click id from an ad visit up to 90
      // days earlier (traffic.ts getLeadAttribution), so someone who clicked an
      // ad and came back later through WhatsApp or a bookmark arrived here as
      // "Referral - l.wl.co" or "Direct" while still carrying the gclid. Google
      // Ads credits that same click, so the CRM now agrees with it. Same label
      // the frontend's classifyVisit produces for a fresh ad click.
      ...(utmParams.gclid || utmParams.gbraid || utmParams.wbraid
        ? { lead_channel: "Paid - Google Ads" }
        : {}),
    },
  };

  try {
    // AbortController rather than AbortSignal.timeout() so this keeps working on
    // any Node that has fetch at all, and so the timer is always cleared below
    // instead of being left to fire against a request that already finished.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let res;
    let text;
    try {
      res = await fetch(
        `${TELECRM_BASE}/enterprise/${enterpriseId}/autoupdatelead`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        },
      );
      text = await res.text().catch(() => "");
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const retryable = isRetryableStatus(res.status);
      logger.error(
        `[telecrm] Lead push failed: HTTP ${res.status} ${res.statusText} — ${text}`,
      );
      return { success: false, retryable, status: res.status, body: text };
    }

    const who = email || normalizePhone(phone) || name || "unknown";

    // A 2xx from the Async API means "received", never "stored" — so ask the Sync
    // API whether the lead is actually there before reporting success upstream.
    const landed = await verifyLeadLanded(body.fields.phone);
    if (landed === false) {
      // The write was accepted and the lead does not exist. Retryable, so the
      // disk queue picks it up and keeps trying for ~27.8h — which is exactly
      // what should have happened during the 2026-09-25 outage and didn't,
      // because this branch did not exist and the lead was reported delivered.
      logger.error(
        `[telecrm] Lead ACCEPTED BUT NOT STORED (${type || "n/a"}) for ${who} — ` +
          `API returned HTTP ${res.status} "${text}" but the lead is absent from the CRM. Queued for retry.`,
      );
      return {
        success: false,
        retryable: true,
        // Tells the queue to look again before re-sending: most of these are a
        // lead TeleCRM simply hadn't indexed yet, not one it dropped.
        notStored: true,
        status: res.status,
        body: `accepted but not stored (API said "${text}")`,
      };
    }

    logger.info(
      `[telecrm] Lead pushed (${type || "n/a"}) for ${who} — response "${text}"` +
        // Says plainly which of the two this was, so "pushed" can never again be
        // read as "stored" when nothing actually checked.
        (landed === true ? ", verified present in CRM" : ", NOT verified"),
    );
    return { success: true, body: text, verified: landed };
  } catch (err) {
    // Everything that lands here is a transport-level failure — DNS, TCP reset,
    // TLS, or our own abort above. None of them say anything about whether the
    // payload is acceptable, so all of them are worth another go later.
    const reason = err.name === "AbortError" ? `timed out after ${REQUEST_TIMEOUT_MS}ms` : err.message;
    logger.error(`[telecrm] Lead push error: ${reason}`);
    return { success: false, retryable: true, error: reason };
  }
};
