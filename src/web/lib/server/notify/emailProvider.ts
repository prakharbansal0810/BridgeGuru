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

// Any standard mail server, configured by SMTP_* settings. Added so the app
// can send through a free Gmail account (smtp.gmail.com with a Google "app
// password", roughly 500 emails a day) once SendGrid's free credit ran out.
// Sending from the Gmail account itself also lands in inboxes more reliably
// than a @gmail.com sender relayed through SendGrid.
class SmtpEmailProvider implements EmailProvider {
  private transport: import("nodemailer").Transporter;
  private from: string;

  constructor(config: { host: string; port: number; user: string; pass: string; from: string }) {
    this.transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465, // 465 = encrypted from the start; 587 upgrades to encryption after connecting
      auth: { user: config.user, pass: config.pass },
    });
    this.from = config.from;
  }

  async send(msg: EmailMessage): Promise<void> {
    await this.transport.sendMail({ to: msg.to, from: this.from, subject: msg.subject, text: msg.text });
  }
}

/**
 * Reads the SMTP_* settings, if all the required ones are present.
 * @returns the mail-server details, or null when SMTP isn't configured.
 *   SMTP_FROM is optional: without it, mail is sent from the login address.
 */
function smtpConfigFromEnv(): { host: string; port: number; user: string; pass: string; from: string } | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  // Google shows app passwords in groups of four ("abcd efgh ..."); the spaces aren't part of it.
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT) || 587;
  return { host, port, user, pass, from: process.env.SMTP_FROM || user };
}

// The seam: everything else in the app calls getEmailProvider().send(...)
// and never knows or cares which service sends it. Order of preference:
// a configured mail server (SMTP_*), then SendGrid, then the console stub.
export function getEmailProvider(): EmailProvider {
  const smtp = smtpConfigFromEnv();
  if (smtp) {
    return new SmtpEmailProvider(smtp);
  }
  const apiKey = process.env.SENDGRID_API_KEY;
  const from = process.env.SENDGRID_FROM_EMAIL;
  if (apiKey && from) {
    return new SendGridSmtpEmailProvider(apiKey, from);
  }
  return new ConsoleStubEmailProvider();
}
