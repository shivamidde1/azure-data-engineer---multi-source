import transporter from "../config/email.js";
import logger from "../utils/logger.js";
import path from "path";
import ejs from "ejs";
import fs from "fs";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Send payment notification email
 * @param {Object} paymentData - Payment details
 */
export const sendPaymentNotification = async (paymentData) => {
  const { amount, currency, email, metadata, sessionId } = paymentData;

  const mailOptions = {
    from: `"Next Steps USMLE" <${process.env.EMAIL_USER}>`,
    to: process.env.PAYMENT_EMAIL
      ? `${process.env.PAYMENT_EMAIL}, support@nextstepsusmle.com`
      : "support@nextstepsusmle.com, career@nextstepsusmle.com",
    subject: `New Payment Received - ${amount} ${currency.toUpperCase()}`,
    html: `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                    .header { background: linear-gradient(135deg, #179BAE 0%, #11A8D4 100%); color: white; padding: 20px; border-radius: 8px 8px 0 0; }
                    .content { background: #f9f9f9; padding: 20px; border: 1px solid #ddd; border-top: none; }
                    .info-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                    .info-table td { padding: 10px; border-bottom: 1px solid #ddd; }
                    .info-table td:first-child { font-weight: bold; width: 40%; background: #f0f0f0; }
                    .amount { font-size: 24px; color: #179BAE; font-weight: bold; }
                    .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1 style="margin: 0;">💳 New Payment Received</h1>
                    </div>
                    <div class="content">
                        <p>A new payment has been successfully processed</p>
                        
                        <h3>Payment Details</h3>
                        <table class="info-table">
                            <tr>
                                <td>Amount</td>
                                <td class="amount">${amount} ${currency.toUpperCase()}</td>
                            </tr>
                            <tr>
                                <td>Customer Email</td>
                                <td>${email}</td>
                            </tr>
                             <tr>
                                <td>Date & Time</td>
                                <td>${new Date().toLocaleString("en-US", {
                                  dateStyle: "full",
                                  timeStyle: "long",
                                  timeZone: "America/New_York",
                                })}</td>
                            </tr>
                        </table>

                        ${
                          metadata && Object.keys(metadata).length > 0
                            ? `
                        <h3>Student Information</h3>
                        <table class="info-table">
                            ${metadata.name ? `<tr><td>Name</td><td>${metadata.name}</td></tr>` : ""}
                            ${metadata.medicalCollege ? `<tr><td>Medical College</td><td>${metadata.medicalCollege}</td></tr>` : ""}
                            ${metadata.country ? `<tr><td>Country</td><td>${metadata.country}</td></tr>` : ""}
                            ${metadata.paymentType ? `<tr><td>Payment Type</td><td>${metadata.paymentType}</td></tr>` : ""}
                            ${metadata.studentId ? `<tr><td>Student ID</td><td>${metadata.studentId}</td></tr>` : ""}
                        </table>
                        `
                            : ""
                        }

                        <div style="margin-top: 20px; padding: 15px; background: #e8f4f8; border-left: 4px solid #179BAE; border-radius: 4px;">
                            <strong>⚠️ Action Required:</strong> Please follow up with the student to confirm enrollment and provide next steps.
                        </div>
                    </div>
                    <div class="footer">
                        <p>This is an automated notification from Next Steps USMLE Payment System<br>
                        © ${new Date().getFullYear()} Next Steps Career Corporation</p>
                    </div>
                </div>
            </body>
            </html>
        `,
    text: `
New Payment Received - Next Steps USMLE

Payment Details:
- Amount: ${amount} ${currency.toUpperCase()}
- Customer Email: ${email}
- Session ID: ${sessionId}
- Date: ${new Date().toLocaleString()}

${
  metadata && Object.keys(metadata).length > 0
    ? `
Student Information:
${metadata.name ? `- Name: ${metadata.name}` : ""}
${metadata.medicalCollege ? `- Medical College: ${metadata.medicalCollege}` : ""}
${metadata.country ? `- Country: ${metadata.country}` : ""}
${metadata.paymentType ? `- Payment Type: ${metadata.paymentType}` : ""}
${metadata.studentId ? `- Student ID: ${metadata.studentId}` : ""}
`
    : ""
}

Please follow up with the student to confirm enrollment.

---
Next Steps USMLE Payment System
        `.trim(),
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.info(`Payment notification email sent: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    logger.error(`Error sending payment notification email: ${error.message}`);
    throw error;
  }
};

/**
 * Send payment confirmation email to customer
 * @param {Object} paymentData - Payment details
 */
export const sendCustomerConfirmation = async (paymentData) => {
  const { amount, currency, email, metadata } = paymentData;

  const mailOptions = {
    from: `"Next Steps USMLE" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "Payment Confirmation - Next Steps USMLE",
    html: `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                    .header { background: linear-gradient(135deg, #179BAE 0%, #11A8D4 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
                    .content { background: white; padding: 30px; border: 1px solid #ddd; border-top: none; }
                    .success-icon { font-size: 48px; margin-bottom: 10px; }
                    .amount { font-size: 32px; color: #179BAE; font-weight: bold; margin: 20px 0; }
                    .info-box { background: #f0f8fa; padding: 20px; border-radius: 8px; margin: 20px 0; }
                    .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; background: #f9f9f9; }
                    .button { display: inline-block; padding: 12px 30px; background: #179BAE; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <div class="success-icon">✅</div>
                        <h1 style="margin: 0;">Payment Successful!</h1>
                    </div>
                    <div class="content">
                        <p>Dear ${metadata?.name || metadata?.firstName || "Student"},</p>
                        
                        <p>Thank you for your payment! Your transaction has been processed successfully.</p>
                        
                        <div style="text-align: center;">
                            <div class="amount">${amount} ${currency.toUpperCase()}</div>
                            <p style="color: #666;">Payment received on ${new Date().toLocaleDateString()}</p>
                        </div>

                        <div class="info-box">
                            <h3 style="margin-top: 0; color: #179BAE;">What's Next?</h3>
                            <ul style="line-height: 2;">
                                <li>Our team will contact you within 24 - 48 business hours</li>
                                <li>You will receive your course access credentials</li>
                                <li>Check your email for enrollment details</li>
                            </ul>
                        </div>

                        <p><strong>Need Help?</strong><br>
                        If you have any questions, please contact us at:<br>
                        📧 <a href="mailto:support@nextstepsusmle.com">support@nextstepsusmle.com</a><br>

                        <div style="text-align: center; margin-top: 30px;">
                            <a href="https://nextstepsusmle.com" class="button">Visit Our Website</a>
                        </div>
                    </div>
                    <div class="footer">
                        <p><strong>Next Steps Career Corporation</strong><br>
                        30 N Gould St, STE R, Sheridan, WY 82801, USA<br>
                        © ${new Date().getFullYear()} All rights reserved</p>
                    </div>
                </div>
            </body>
            </html>
        `,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.info(`Customer confirmation email sent: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    logger.error(`Error sending customer confirmation email: ${error.message}`);
    return { success: false, error: error.message };
  }
};

export const sendRazorpayCustomerConfirmation = async (paymentData) => {
  const { amount, currency, email, metadata } = paymentData;

  const displayAmount = metadata?.original_amount_usd || amount;

  const mailOptions = {
    from: `"Next Steps USMLE" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "Payment Confirmation - Next Steps USMLE",
    html: `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                    .header { background: linear-gradient(135deg, #179BAE 0%, #11A8D4 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
                    .content { background: white; padding: 30px; border: 1px solid #ddd; border-top: none; }
                    .success-icon { font-size: 48px; margin-bottom: 10px; }
                    .amount { font-size: 32px; color: #179BAE; font-weight: bold; margin: 20px 0; }
                    .info-box { background: #f0f8fa; padding: 20px; border-radius: 8px; margin: 20px 0; }
                    .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; background: #f9f9f9; }
                    .button { display: inline-block; padding: 12px 30px; background: #179BAE; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <div class="success-icon">✅</div>
                        <h1 style="margin: 0;">Payment Successful!</h1>
                    </div>
                    <div class="content">
                        <p>Dear ${metadata?.name || metadata?.firstName || "Student"},</p>
                        
                        <p>Thank you for your payment! Your transaction has been processed successfully.</p>
                        
                        <div style="text-align: center;">
                             <div class="amount">${displayAmount} ${currency.toUpperCase()}</div>
                            <p style="color: #666;">Payment received on ${new Date().toLocaleDateString()}</p>
                        </div>

                        <div class="info-box">
                            <h3 style="margin-top: 0; color: #179BAE;">What's Next?</h3>
                            <ul style="line-height: 2;">
                                <li>Our team will contact you within 24 - 48 business hours</li>
                                <li>You will receive your course access credentials</li>
                                <li>Check your email for enrollment details</li>
                            </ul>
                        </div>

                        <p><strong>Need Help?</strong><br>
                        If you have any questions, please contact us at:<br>
                        📧 <a href="mailto:support@nextstepsusmle.com">support@nextstepsusmle.com</a><br>

                        <div style="text-align: center; margin-top: 30px;">
                            <a href="https://nextstepsusmle.com" class="button">Visit Our Website</a>
                        </div>
                    </div>
                    <div class="footer">
                        <p><strong>Next Steps Career Corporation</strong><br>
                        30 N Gould St, STE R, Sheridan, WY 82801, USA<br>
                        © ${new Date().getFullYear()} All rights reserved</p>
                    </div>
                </div>
            </body>
            </html>
        `,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.info(`Razorpay customer confirmation email sent: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    logger.error(
      `Error sending Razorpay customer confirmation email: ${error.message}`,
    );
    return { success: false, error: error.message };
  }
};

/**
 * Send contact form submission email
 * @param {Object} contactData - Contact form details
 */
export const sendContactFormEmail = async (contactData) => {
  const { name, email, phone, medSchool, message, stage, date, type, ...utmParams } = contactData;

  // Map the form's `type` to a human-readable label so each submission is
  // distinguishable in the inbox (subject + body heading).
  const formLabels = {
    book_slot: "Book a Consultation",
    exit_intent: "On Exit",
    contact: "Contact Us",
    mentorship: "Mentorship Contact Form Submission",
    webinar: "Webinar Registration",
    cv: "Free CV Session Registration",
  };
  const formLabel = formLabels[type] || "New Contact Form Submission";

  // Render any extra fields the form sent (e.g. SlotDate/SlotTime for bookings,
  // countryCode, and utm_* attribution) as their own rows so they're visible in
  // the email instead of being silently dropped.
  const prettyKey = (k) =>
    k
      .replace(/^utm_/, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  const extraRows = Object.entries(utmParams)
    .filter(([, v]) => v !== undefined && v !== null && `${v}`.trim() !== "")
    .map(
      ([k, v]) =>
        `<tr><td>${prettyKey(k)}</td><td>${v}</td></tr>`,
    )
    .join("");

  const mailOptions = {
    from: `"Next Steps USMLE Contact Form" <${process.env.EMAIL_USER}>`,
    to: process.env.CONTACT_EMAIL || "admin@nextstepsusmle.com",
    replyTo: email,
    subject: `${formLabel} - ${name}`,
    html: `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                    .header { background: linear-gradient(135deg, #179BAE 0%, #11A8D4 100%); color: white; padding: 20px; border-radius: 8px 8px 0 0; }
                    .content { background: #f9f9f9; padding: 20px; border: 1px solid #ddd; border-top: none; }
                    .info-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                    .info-table td { padding: 12px; border-bottom: 1px solid #ddd; }
                    .info-table td:first-child { font-weight: bold; width: 30%; background: #f0f0f0; }
                    .message-box { background: white; padding: 20px; border-left: 4px solid #179BAE; border-radius: 4px; margin: 20px 0; }
                    .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1 style="margin: 0;">📧 ${formLabel}</h1>
                    </div>
                    <div class="content">
                        <p>You have received a new message from the Next Steps USMLE website contact form.</p>
                        
                        <h3>Contact Information</h3>
                        <table class="info-table">
                            <tr>
                                <td>Name</td>
                                <td>${name}</td>
                            </tr>
                            <tr>
                                <td>Email</td>
                                <td><a href="mailto:${email}">${email}</a></td>
                            </tr>
                            ${
                              phone
                                ? `
                            <tr>
                                <td>Phone</td>
                                <td><a href="tel:${phone}">${phone}</a></td>
                            </tr>
                            `
                                : ""
                            }
                            ${
                              medSchool
                                ? `
                            <tr>
                                <td>Med School</td>
                                <td>${medSchool}</td>
                            </tr>
                            `
                                : ""
                            }
                            ${extraRows}
                            <tr>
                                <td>Date & Time</td>
                                <td>${new Date().toLocaleString("en-US", {
                                  dateStyle: "full",
                                  timeStyle: "long",
                                  timeZone: "America/New_York",
                                })}</td>
                            </tr>
                        </table>

                        <h3>Message</h3>
                        <div class="message-box">
                            <p style="white-space: pre-wrap; margin: 0;">${message}</p>
                        </div>

                        <div style="margin-top: 20px; padding: 15px; background: #e8f4f8; border-left: 4px solid #179BAE; border-radius: 4px;">
                            <strong>💡 Quick Action:</strong> Click reply to respond directly to ${email}
                        </div>
                    </div>
                    <div class="footer">
                        <p>This is an automated notification from Next Steps USMLE Contact Form<br>
                        © ${new Date().getFullYear()} Next Steps Career Corporation</p>
                    </div>
                </div>
            </body>
            </html>
        `,
    text: `
${formLabel} - Next Steps USMLE

Contact Information:
- Name: ${name}
- Email: ${email}
${phone ? `- Phone: ${phone}` : ""}
${medSchool ? `- Med School: ${medSchool}` : ""}
${Object.entries(utmParams)
  .filter(([, v]) => v !== undefined && v !== null && `${v}`.trim() !== "")
  .map(([k, v]) => `- ${prettyKey(k)}: ${v}`)
  .join("\n")}
- Date: ${new Date().toLocaleString()}

Message:
${message}

---
Reply to this email to respond to ${email}
        `.trim(),
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.info(`Contact form email sent: ${info.messageId}`);
    // Lead push to TeleCRM now lives in telecrm.service.js and is invoked from
    // the contact controller (best-effort, decoupled from email delivery).
    return { success: true, messageId: info.messageId };
  } catch (error) {
    logger.error(`Error sending contact form email: ${error.message}`);
    throw error;
  }
};

/**
 * Send Zelle payment notification with screenshot
 * @param {Object} paymentData - Payment details
 * @param {Object} file - Uploaded screenshot file
 */
export const sendZellePaymentNotification = async (paymentData, file) => {
  const {
    firstName,
    lastName,
    email,
    medicalCollege,
    studentId,
    amount,
    paymentType,
  } = paymentData;

  const mailOptions = {
    from: `"Next Steps USMLE" <${process.env.EMAIL_USER}>`,
    to: "support@nextstepsusmle.com, career@nextstepsusmle.com",
    subject: `New Zelle Payment Screenshot - ${firstName} ${lastName}`,
    html: `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                    .header { background: linear-gradient(135deg, #179BAE 0%, #11A8D4 100%); color: white; padding: 20px; border-radius: 8px 8px 0 0; }
                    .content { background: #f9f9f9; padding: 20px; border: 1px solid #ddd; border-top: none; }
                    .info-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                    .info-table td { padding: 10px; border-bottom: 1px solid #ddd; }
                    .info-table td:first-child { font-weight: bold; width: 40%; background: #f0f0f0; }
                    .amount { font-size: 24px; color: #179BAE; font-weight: bold; }
                    .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1 style="margin: 0;">📱 New Zelle Payment Reported</h1>
                    </div>
                    <div class="content">
                        <p>A student has reported a payment via Zelle and uploaded a screenshot.</p>
                        
                        <h3>Student Information</h3>
                        <table class="info-table">
                            <tr>
                                <td>Name</td>
                                <td>${firstName} ${lastName}</td>
                            </tr>
                            <tr>
                                <td>Email</td>
                                <td>${email}</td>
                            </tr>
                            <tr>
                                <td>Amount</td>
                                <td class="amount">${amount} USD</td>
                            </tr>
                            <tr>
                                <td>Payment For</td>
                                <td>${paymentType}</td>
                            </tr>
                            ${medicalCollege ? `<tr><td>Medical College</td><td>${medicalCollege}</td></tr>` : ""}
                            ${studentId ? `<tr><td>Student ID</td><td>${studentId}</td></tr>` : ""}
                            <tr>
                                <td>Date reported</td>
                                <td>${new Date().toLocaleString()}</td>
                            </tr>
                        </table>

                        <p>The payment screenshot is attached to this email.</p>
                    </div>
                    <div class="footer">
                        <p>This is an automated notification from Next Steps USMLE Payment System<br>
                        © ${new Date().getFullYear()} Next Steps Career Corporation</p>
                    </div>
                </div>
            </body>
            </html>
        `,
    attachments: [
      {
        filename: file.originalname,
        content: file.buffer,
      },
    ],
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.info(`Zelle notification email sent: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    logger.error(`Error sending Zelle notification email: ${error.message}`);
    throw error;
  }
};

export const generateHtml = async (data) => {
  const { templateName, params } = data;
  if (templateName) {
    // const template = fs.readFileSync(path.resolve(__dirname, "..", "..", "EmailTemplates", templateName)).toString("utf-8");
    const templatePath = path.resolve(
      __dirname,
      "..",
      "..",
      "EmailTemplates",
      templateName,
    );

    const template = fs.readFileSync(templatePath, "utf-8");

    return ejs.render(template, params);
  }
  return;
};

export const sendInvoiceEmail = async ({
  to,
  invoiceNumber,
  amount,
  currency,
  pdfBuffer,
  metadata,
  subjectPrefix = "Invoice",
}) => {
  const mailOptions = {
    from: `"Next Steps USMLE" <${process.env.EMAIL_USER}>`,
    to: to,
    subject: `${subjectPrefix} ${invoiceNumber} - Next Steps USMLE`,
    html: `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                    .header { background: linear-gradient(135deg, #179BAE 0%, #11A8D4 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
                    .content { background: white; padding: 30px; border: 1px solid #ddd; border-top: none; }
                    .invoice-box { background: #f0f8fa; padding: 20px; border-radius: 8px; margin: 20px 0; }
                    .amount { font-size: 24px; color: #179BAE; font-weight: bold; }
                    .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; background: #f9f9f9; }
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1 style="margin: 0;">Invoice Attached</h1>
                    </div>

                    <div class="content">
                        <p>Dear ${metadata?.name || metadata?.firstName || "Student"},</p>

                        <p>
                            Thank you for your payment. Please find attached the invoice for your recent transaction with <strong>Next Steps USMLE</strong>
                        </p>

                        <div class="invoice-box">
                            <p><strong>Invoice Number:</strong> ${invoiceNumber}</p>
                            <p><strong>Invoice Date:</strong> ${new Date().toLocaleDateString()}</p>
                            <p><strong>Amount Paid:</strong> <span class="amount">${amount} ${currency.toUpperCase()}</span></p>
                        </div>

                        <p>
                            If you have any questions regarding this invoice, feel free to reach out to us at
                            <a href="mailto:support@nextstepsusmle.com">support@nextstepsusmle.com</a>.
                        </p>
                    </div>

                    <div class="footer">
                        <p><strong>Next Steps Career Corporation</strong><br>
                        30 N Gould St, STE R, Sheridan, WY 82801, USA<br>
                        © ${new Date().getFullYear()} All rights reserved</p>
                    </div>
                </div>
            </body>
            </html>
        `,
    attachments: [
      {
        filename: `${invoiceNumber}.pdf`,
        content: pdfBuffer,
      },
    ],
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    logger.info(`Invoice email send: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    logger.error(`Error sending invoice to customer: ${error.message}`);
    return { success: false, error: error.message };
  }
};

export const sendInvoiceToInternal = async (data) => {
  return sendInvoiceEmail({
    ...data,
    to: process.env.EMAIL_USER || "support@nextstepsusmle.com",
    subjectPrefix: "Customer Invoice",
  });
};

export const sendInvoiceToCustomer = async (data) => {
  return sendInvoiceEmail({
    ...data,
    to: data.email,
    subjectPrefix: "Invoice",
  });
};
