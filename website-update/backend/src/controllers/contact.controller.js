import { sendContactFormEmail } from "../services/email.service.js";
import { deliverLead } from "../services/telecrmQueue.js";
import { forwardLeadToCrm } from "../services/crmIntake.service.js";
import { registerWebsiteLead } from "../services/webinar.service.js";
import {
  verifyPhoneToken,
  isOtpBudgetExhausted,
  isIndianMobile,
  isValidIndianMobile,
  isValidInternationalMobile,
} from "../services/whistleOtp.service.js";
import { isWhatsappOtpAvailable } from "../services/whatsappOtp.service.js";
import logger from "../utils/logger.js";

// Forms that require a verified phone number before a lead is created: the
// /mentorship, /webinar and /free-cv-session forms carry the OTP step. The contact form, exit popup
// and book-a-slot widget submit without one and must keep working untouched.
// For webinar and cv this runs before registerWebsiteLead, so an unverified number
// never gets a Zoom registration either.
const OTP_REQUIRED_TYPES = new Set(["mentorship", "webinar", "cv"]);

// Forms that register the visitor into a Zoom session, and which session.
const ZOOM_EVENT_BY_TYPE = { webinar: "awareness", cv: "cv" };

export const submitContactForm = async (req, res, next) => {
  try {
    // phoneToken is pulled out explicitly rather than left to ride the
    // ...utmParams spread — that spread is forwarded verbatim to TeleCRM, and a
    // signed auth token has no business being stored on a CRM record.
    const { name, email, phone, medSchool, message, type, phoneToken, ...utmParams } =
      req.body;

    // Validation
    if (!name || !email || !message || !phone || !medSchool) {
      const error = new Error("Name, email, phone, college and message are required");
      error.statusCode = 400;
      throw error;
    }

        // Email validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            const error = new Error('Invalid email address');
            error.statusCode = 400;
            throw error;
        }

    // Phone verification gate. Enforced here rather than trusting the frontend:
    // the browser flow can be skipped entirely by POSTing to this endpoint
    // directly, so the signed token is what actually proves the visitor received
    // an SMS on the number they typed. verifyPhoneToken also confirms the token's
    // phone matches THIS submission's phone, so a single verified number can't be
    // replayed to create leads for other numbers.
    //
    // Every number is verified: Indian ones by WhatsApp (SMS fallback), all other
    // countries by WhatsApp only. The form does the same, so this must agree with it.
    if (OTP_REQUIRED_TYPES.has(type) && !isIndianMobile(phone)) {
      // Other countries are verified by WhatsApp only (the SMS gateway is
      // India-only). The signed token is required, except while WhatsApp itself is
      // down (not configured, or over its daily cap): with no SMS to fall back on,
      // insisting would turn every foreign applicant away. Decided here, never by
      // the client, and only for an outage, not for one number that won't receive.
      if (!isValidInternationalMobile(phone)) {
        const error = new Error("Enter a valid phone number");
        error.statusCode = 400;
        throw error;
      }
      if (!isWhatsappOtpAvailable()) {
        logger.warn(
          "[contact] OTP gate bypassed for a non-India number — WhatsApp verification " +
            "is unavailable (not configured or over its daily cap). Accepting unverified.",
        );
      } else {
        const { valid, reason } = verifyPhoneToken(phoneToken, phone);
        if (!valid) {
          const error = new Error(reason || "Phone not verified");
          error.statusCode = 400;
          throw error;
        }
      }
    } else if (OTP_REQUIRED_TYPES.has(type)) {
      // Checked ahead of the budget bypass below, so an exhausted budget can't
      // become a way to land a malformed Indian number in the CRM.
      if (!isValidIndianMobile(phone)) {
        const error = new Error("Enter a valid 10-digit Indian mobile number");
        error.statusCode = 400;
        throw error;
      }
      // The daily SMS budget is read from the service HERE, server-side. It is
      // never taken from the request: /api/otp/send reports `budgetExhausted` so
      // the form knows to skip the modal, but a client that could ASSERT it would
      // be able to skip verification at will, which is the whole gate. The budget
      // can also trip between a visitor's send call and this submit, and asking
      // the authority at submit time is what makes that race resolve correctly.
      if (isOtpBudgetExhausted()) {
        logger.warn(
          "[contact] OTP gate bypassed — daily SMS budget exhausted. Accepting the " +
            "lead unverified, which is the deliberate trade: a lost applicant costs " +
            "more than a day without the spam filter.",
        );
      } else {
        const { valid, reason } = verifyPhoneToken(phoneToken, phone);
        if (!valid) {
          const error = new Error(reason || "Phone not verified");
          error.statusCode = 400;
          throw error;
        }
      }
    }

    // Push the lead to TeleCRM first (never throws, so a CRM hiccup can't block
    // the submission, and the lead is captured even if the notification email
    // below fails). Runs for every form type.
    //
    // deliverLead, not pushLeadToTeleCRM: it makes exactly one attempt inline —
    // so submit latency is unchanged — and puts anything that fails transiently
    // on a disk queue that a background worker retries for ~28 hours. Calling
    // the raw push here would reintroduce the silent lead loss of 2026-09-12.
    const delivery = await deliverLead({
      name,
      email,
      phone,
      medSchool,
      message,
      type,
      ...utmParams
    });

    // Copy the lead to the new CRM (lead-bridge, website source). Runs only after
    // TeleCRM has had its attempt, and is deliberately NOT awaited: the submit
    // never waits on it and its failure or timeout can't affect the visitor or
    // TeleCRM. forwardLeadToCrm never rejects; it is off until its env is set.
    void forwardLeadToCrm({
      name,
      email,
      phone,
      medSchool,
      message,
      type,
      ...utmParams
    });

    // /webinar form: register the visitor into the recurring Zoom meeting, so
    // Zoom emails them a personal join link. Deliberately NOT awaited — the
    // lead is already safe with TeleCRM above, and this submit must never wait
    // on Zoom or fail because of it. registerWebsiteLead never throws; the
    // webinar sweeper retries anything Zoom turns away.
    // The /free-cv-session landing page (type "cv") does the same for the CV
    // Webinar meeting (CV_ZOOM_MEETING_ID).
    if (ZOOM_EVENT_BY_TYPE[type]) {
      void registerWebsiteLead({
        name,
        email,
        phone,
        medSchool,
        stage: utmParams.stage,
        eventKey: ZOOM_EVENT_BY_TYPE[type],
      });
    }

    // Send notification email. Once the lead is with TeleCRM (or safely on the
    // retry queue), a failed email must not answer 500: the visitor sees "Something
    // went wrong", submits again, and the CRM records a second capture of a lead
    // that was already fine. Only when the email is the lead's last surviving
    // copy is its failure the visitor's problem.
    try {
      await sendContactFormEmail({
        name,
        email,
        phone,
        medSchool,
        message,
        type,
        ...utmParams
      });
    } catch (emailError) {
      if (!delivery.delivered && !delivery.queued) throw emailError;
      logger.error(
        `[contact] Notification email failed for a ${type || "n/a"} lead already with TeleCRM: ${emailError.message}`,
      );
    }

        res.status(200).json({
            success: true,
            message: 'Your message has been sent successfully. We will get back to you soon!',
        });
    } catch (error) {
        next(error);
    }
};
