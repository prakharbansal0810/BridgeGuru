import "server-only";
import nodemailer from "nodemailer";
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

// SendGrid via its SMTP relay rather than the @sendgrid/mail Web API client —
// same account, same API key (it doubles as the SMTP password; the username
// is always the literal string "apikey"), just a different transport. Chosen
// so this provider is a plain nodemailer SMTP config: swapping to another
// SMTP-speaking provider later is a host/port change, not a new SDK.
const SENDGRID_SMTP_HOST = "smtp.sendgrid.net";
const SENDGRID_SMTP_PORT = 587; // STARTTLS; nodemailer upgrades automatically

class SendGridSmtpEmailProvider implements EmailProvider {
  private transport: import("nodemailer").Transporter;
  private from: string;

  constructor(apiKey: string, from: string) {
    this.transport = nodemailer.createTransport({
      host: SENDGRID_SMTP_HOST,
      port: SENDGRID_SMTP_PORT,
      secure: false, // port 587 = STARTTLS, not implicit TLS
      auth: { user: "apikey", pass: apiKey },
    });
    this.from = from;
  }

  async send(msg: EmailMessage): Promise<void> {
    await this.transport.sendMail({ to: msg.to, from: this.from, subject: msg.subject, text: msg.text });
  }
}

// The seam: everything else in the app calls getEmailProvider().send(...)
// and never knows or cares whether it's SendGrid or the console stub.
// Swapping providers later is a new class + a branch here, nothing else.
export function getEmailProvider(): EmailProvider {
  const apiKey = process.env.SENDGRID_API_KEY;
  const from = process.env.SENDGRID_FROM_EMAIL;
  if (apiKey && from) {
    return new SendGridSmtpEmailProvider(apiKey, from);
  }
  return new ConsoleStubEmailProvider();
}
