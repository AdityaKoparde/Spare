import type { AppConfig } from "./config.js";

export interface PasswordResetEmail {
  to: string;
  name: string;
  url: string;
}

export interface Mailer {
  sendPasswordReset(email: PasswordResetEmail): Promise<void>;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildPasswordResetEmail(email: PasswordResetEmail): { subject: string; html: string; text: string } {
  const name = escapeHtml(email.name);
  const url = escapeHtml(email.url);
  return {
    subject: "Reset your Spare password",
    html: `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f7f4fd;color:#1d1236;font-family:Arial,sans-serif;line-height:1.6">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:2px solid #1d1236;border-radius:14px;padding:28px">
      <p style="margin:0 0 12px;font-size:14px;font-weight:700;color:#7b3ff2">Spare</p>
      <h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">Reset your password</h1>
      <p style="margin:0 0 16px">Hi ${name},</p>
      <p style="margin:0 0 20px">We received a request to reset the password for your Spare account. This link works once and expires in 30 minutes.</p>
      <p style="margin:0 0 24px">
        <a href="${url}" style="display:inline-block;background:#ff9233;color:#1d1236;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px;border:2px solid #1d1236">Choose a new password</a>
      </p>
      <p style="margin:0 0 16px;font-size:13px;color:#5f5578">If you did not ask for this, you can ignore this email. Your password will not change.</p>
      <p style="margin:0;font-size:12px;color:#5f5578">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">${url}</span></p>
    </div>
  </body>
</html>`,
    text: `Hi ${email.name},

We received a request to reset the password for your Spare account.
Open this link to choose a new password. It works once and expires in 30 minutes:

${email.url}

If you did not ask for this, ignore this email. Your password will not change.`,
  };
}

export function createMailer(config: AppConfig): Mailer | null {
  if (config.resendApiKey && config.emailFrom) {
    const apiKey = config.resendApiKey;
    const from = config.emailFrom;
    return {
      async sendPasswordReset(email: PasswordResetEmail): Promise<void> {
        const content = buildPasswordResetEmail(email);
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from,
            to: [email.to],
            subject: content.subject,
            html: content.html,
            text: content.text,
          }),
          signal: AbortSignal.timeout(10_000),
        });

        if (!response.ok) {
          throw new Error(`Email service returned status ${response.status}.`);
        }
      },
    };
  }

  if (!config.isProduction) {
    return {
      async sendPasswordReset(email: PasswordResetEmail): Promise<void> {
        console.log(`[dev email] Password reset for ${email.to}: ${email.url}`);
      },
    };
  }

  return null;
}
