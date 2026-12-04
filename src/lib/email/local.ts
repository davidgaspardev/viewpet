import type { EmailMessage, EmailProvider } from "./interface";

/**
 * Development and test adapter: nothing leaves the machine. The message is
 * printed to the server log (that is where a developer reads the code) and
 * kept in `sent` for tests.
 */
export class LocalEmailProvider implements EmailProvider {
  readonly sent: EmailMessage[] = [];

  constructor(private readonly log: (line: string) => void = console.log) {}

  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
    this.log(`[Email:local] To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`);
  }
}
