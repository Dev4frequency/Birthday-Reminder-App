import nodemailer from "nodemailer";

/**
 * Mail goes out through Gmail by default, which needs EMAIL_USER plus a
 * 16-character App Password in EMAIL_PASS — Gmail rejects ordinary account
 * passwords over SMTP. Setting SMTP_HOST switches to any other provider
 * instead, which matters because Gmail also caps sending at roughly 500 a day.
 *
 * With nothing configured the app still runs; only the features that send mail
 * are unavailable, and they say so rather than throwing.
 */
const usingCustomSmtp = () => Boolean(process.env.SMTP_HOST);

export const isEmailConfigured = () =>
  Boolean(
    process.env.EMAIL_USER &&
      (usingCustomSmtp() || process.env.EMAIL_PASS)
  );

let transporter = null;

const getTransporter = () => {
  if (!isEmailConfigured()) return null;

  // Created once per process and reused. Building one per message opens a new
  // SMTP connection every time.
  if (!transporter) {
    transporter = usingCustomSmtp()
      ? nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 587,
          secure: process.env.SMTP_SECURE === "true",
          // Some relays authenticate, others accept by IP allow-list.
          auth: process.env.EMAIL_PASS
            ? {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS,
              }
            : undefined,
        })
      : nodemailer.createTransport({
          service: "gmail",
          auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS,
          },
        });
  }

  return transporter;
};

export const sendMail = async ({
  to,
  subject,
  html,
  replyTo,
  unsubscribeUrl,
}) => {
  const mailer = getTransporter();
  if (!mailer) throw new Error("Email is not configured on this server.");

  return mailer.sendMail({
    from: `"Frequency" <${process.env.EMAIL_USER}>`,
    to,
    subject,
    html,
    // Replies reach a real person instead of the app's own mailbox.
    ...(replyTo ? { replyTo } : {}),
    // Gmail and Outlook render these as a native "Unsubscribe" control beside
    // the sender name. A reader who can leave in one click doesn't press
    // "Report spam" — and spam complaints are what actually ruin the sending
    // reputation of the single account this product mails through.
    ...(unsubscribeUrl
      ? {
          headers: {
            "List-Unsubscribe": `<${unsubscribeUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        }
      : {}),
  });
};

/**
 * Where the frontend lives, for links inside emails. Falls back to the Vite dev
 * server so reset links work in local development.
 */
/**
 * Where this API answers from, for links that must work when clicked out of an
 * email by someone who is not signed in — the unsubscribe link, above all.
 */
export const apiBaseUrl = () =>
  (process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 3000}`)
    .replace(/\/+$/, "");

export const clientBaseUrl = () => {
  const configured = (process.env.CLIENT_URL || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return configured[0] || "http://localhost:5173";
};
