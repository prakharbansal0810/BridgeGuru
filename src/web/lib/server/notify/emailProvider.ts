import "server-only";
import sgMail from "@sendgrid/mail";
import { logger } from "../logger";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailProvider {
  send(msg: EmailMessage): Promise<void>;
}

// Default when SENDGRID_API_KEY/SENDGRID_FROM_EMAIL aren't set — logs
// instead of sending, so local dev and the automated test suite never make
// a real network call or need real credentials. This is what every
// verification email was until this module existed.
class ConsoleStubEmailProvider implements EmailProvider {
  async send(msg: EmailMessage): Promise<void> {
    logger.info({ provider: "email-stub", to: msg.to, subject: msg.subject, text: msg.text }, "Email not sent — stub provider");
  }
}

class SendGridEmailProvider implements EmailProvider {
  private from: string;

  constructor(apiKey: string, from: string) {
    // Stage B: @sendgrid/mail is a real "dependencies" entry (unlike the
    // old Express backend, where a require() here kept it out of the stub
    // path's load unless configured) — Next's build always bundles it
    // either way, so a plain static import is simpler and just as safe.
    sgMail.setApiKey(apiKey);
    this.from = from;
  }

  async send(msg: EmailMessage): Promise<void> {
    await sgMail.send({ to: msg.to, from: this.from, subject: msg.subject, text: msg.text });
  }
}

// The seam: everything else in the app calls getEmailProvider().send(...)
// and never knows or cares whether it's SendGrid or the console stub.
// Swapping providers later is a new class + a branch here, nothing else.
export function getEmailProvider(): EmailProvider {
  const apiKey = process.env.SENDGRID_API_KEY;
  const from = process.env.SENDGRID_FROM_EMAIL;
  if (apiKey && from) {
    return new SendGridEmailProvider(apiKey, from);
  }
  return new ConsoleStubEmailProvider();
}
