import { logger } from "../../logger";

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
  private sgMail: typeof import("@sendgrid/mail");

  constructor(apiKey: string, from: string) {
    // Required at module scope, not top-of-file, so the package is only
    // touched when SendGrid is actually configured — the stub path never
    // needs @sendgrid/mail installed correctly to run.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    this.sgMail = require("@sendgrid/mail");
    this.sgMail.setApiKey(apiKey);
    this.from = from;
  }

  async send(msg: EmailMessage): Promise<void> {
    await this.sgMail.send({ to: msg.to, from: this.from, subject: msg.subject, text: msg.text });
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
