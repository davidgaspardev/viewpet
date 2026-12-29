/**
 * Composition root for the e-mail layer — picks the concrete EmailProvider
 * from `EMAIL_PROVIDER` on first use and keeps it.
 *
 * Unlike the database and storage factories it never falls back to `local` in
 * production: that adapter only writes to the log, so a forgotten variable
 * would look like a working form whose codes never arrive.
 */

import type { EmailProvider } from "./interface";
import { LocalEmailProvider } from "./local";
import { ResendEmailProvider } from "./resend";

export type EmailProviderType = "local" | "resend";

declare global {
  // eslint-disable-next-line no-var
  var _emailProviderFactory: EmailProviderFactory | undefined;
}

type Env = Record<string, string | undefined>;

/** Builds the provider `env` asks for; throws when it cannot be a working one. */
export function createEmailProvider(env: Env = process.env): EmailProvider {
  const raw = env.EMAIL_PROVIDER?.trim() || (env.NODE_ENV === "production" ? "" : "local");

  if (raw === "local") return new LocalEmailProvider();
  if (raw === "resend") {
    const apiKey = env.RESEND_API_KEY?.trim();
    const from = env.EMAIL_FROM?.trim();
    if (!apiKey || !from) {
      throw new Error("EMAIL_PROVIDER=resend needs RESEND_API_KEY and EMAIL_FROM");
    }
    return new ResendEmailProvider({ apiKey, from });
  }
  throw new Error(`Set EMAIL_PROVIDER to "resend" or "local" (got ${JSON.stringify(raw)})`);
}

export class EmailProviderFactory {
  private readonly provider: EmailProvider;

  private constructor() {
    this.provider = createEmailProvider();
  }

  /** The active provider, created on first call. Throws on a broken configuration. */
  static getInstance(): EmailProvider {
    globalThis._emailProviderFactory ??= new EmailProviderFactory();
    return globalThis._emailProviderFactory.provider;
  }

  /** Clears the singleton — used by tests between cases. */
  static reset(): void {
    globalThis._emailProviderFactory = undefined;
  }
}
