import type { EmailMessage, EmailProvider } from "./interface";

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 10_000;

type Options = {
  apiKey: string;
  /** `Name <address@domain>`; the domain has to be verified in Resend. */
  from: string;
  fetch?: typeof fetch;
};

/** Sends through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendEmailProvider implements EmailProvider {
  constructor(private readonly options: Options) {}

  async send({ to, subject, text }: EmailMessage): Promise<void> {
    const send = this.options.fetch ?? fetch;
    const response = await send(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "viewpet",
      },
      body: JSON.stringify({ from: this.options.from, to: [to], subject, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      // Only the status and Resend's error name: the full answer may echo the address.
      const body = (await response.json().catch(() => null)) as { name?: unknown } | null;
      const name = typeof body?.name === "string" ? ` ${body.name}` : "";
      throw new Error(`Resend refused the message: ${response.status}${name}`);
    }
  }
}
