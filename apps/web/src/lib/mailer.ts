/**
 * Sending email, behind a tiny interface so the provider can change.
 *
 * Two drivers:
 *   console  prints the email in the terminal running `npm run dev`. Good
 *            enough to test password resets locally, but in production the
 *            message only lands in the Worker log, so nobody receives it.
 *   resend   sends through the Resend HTTP API. Set MAIL_DRIVER=resend and
 *            `npx wrangler secret put RESEND_API_KEY`.
 *
 * To add another provider (Postmark, SMTP through a Worker...):
 *   1. write a function that returns a Mailer,
 *   2. add it to DRIVERS below,
 *   3. set MAIL_DRIVER in .env / wrangler.jsonc.
 */
import { env } from "./env.ts";

export interface Email {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Prints emails to the terminal. Development only. */
export function consoleMailer(from: string, log: (line: string) => void = console.log): Mailer {
  return {
    async send(email) {
      log(
        [
          "",
          "──────────── email (console mailer) ────────────",
          `From:    ${from}`,
          `To:      ${email.to}`,
          `Subject: ${email.subject}`,
          "",
          email.text,
          "────────────────────────────────────────────────",
          "",
        ].join("\n"),
      );
    },
  };
}

/**
 * Sends through the Resend HTTP API (https://resend.com/docs). Plain `fetch`,
 * so no dependency is added; the key never reaches the browser because this
 * module is server-only (see src/lib/env.ts).
 */
export function resendMailer(
  from: string,
  apiKey: string,
  endpoint = "https://api.resend.com/emails",
  transport: typeof fetch = fetch,
): Mailer {
  return {
    async send(email) {
      if (!apiKey) throw new Error("MAIL_DRIVER=resend but RESEND_API_KEY is not set.");
      const res = await transport(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          from,
          to: [email.to],
          subject: email.subject,
          text: email.text,
          ...(email.html ? { html: email.html } : {}),
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`Resend rejected the message (HTTP ${res.status}): ${detail.slice(0, 300)}`);
      }
    },
  };
}

const DRIVERS: Record<string, () => Mailer> = {
  console: () => consoleMailer(env.mailFrom),
  resend: () => resendMailer(env.mailFrom, env.mailApiKey),
};

let cached: Mailer | null = null;

export function getMailer(): Mailer {
  if (cached) return cached;
  const make = DRIVERS[env.mailDriver];
  if (!make) throw new Error(`Unknown MAIL_DRIVER "${env.mailDriver}". Known: ${Object.keys(DRIVERS).join(", ")}`);
  if (env.isProd && env.mailDriver === "console") {
    console.warn(
      "[mailer] MAIL_DRIVER=console in production: password-reset emails are printed to the Worker log, " +
        "never delivered. Set MAIL_DRIVER=resend and run `npx wrangler secret put RESEND_API_KEY`.",
    );
  }
  cached = make();
  return cached;
}
