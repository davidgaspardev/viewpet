/**
 * Transactional e-mail port. High-level code depends on this interface, never
 * on a provider (see PATTERN.md — Dependency Inversion).
 */

export type EmailMessage = {
  to: string;
  subject: string;
  /** Plain text only: nothing a visitor typed goes into these messages. */
  text: string;
};

export interface EmailProvider {
  /** Resolves once the provider accepted the message; throws otherwise. */
  send(message: EmailMessage): Promise<void>;
}
