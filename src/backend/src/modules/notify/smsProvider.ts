import { logger } from "../../logger";

export interface SmsProvider {
  send(to: string, body: string): Promise<void>;
}

// Default when Twilio env vars aren't set — logs instead of sending. Same
// reasoning as ConsoleStubEmailProvider: local dev and tests never need
// real Twilio credentials or make a real network/billing call.
class ConsoleStubSmsProvider implements SmsProvider {
  async send(to: string, body: string): Promise<void> {
    logger.info({ provider: "sms-stub", to, body }, "SMS not sent — stub provider");
  }
}

class TwilioSmsProvider implements SmsProvider {
  private client: import("twilio").Twilio;
  private from: string;

  constructor(accountSid: string, authToken: string, from: string) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const twilio = require("twilio");
    this.client = twilio(accountSid, authToken);
    this.from = from;
  }

  async send(to: string, body: string): Promise<void> {
    await this.client.messages.create({ to, from: this.from, body });
  }
}

export function getSmsProvider(): SmsProvider {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (sid && token && from) {
    return new TwilioSmsProvider(sid, token, from);
  }
  return new ConsoleStubSmsProvider();
}
