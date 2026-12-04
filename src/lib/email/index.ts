/**
 * Public API of the e-mail module — pure barrel, no logic.
 * Provider selection and the singleton live in `./factory`.
 */

export { EmailProviderFactory } from "./factory";
export type { EmailProviderType } from "./factory";

export type { EmailProvider, EmailMessage } from "./interface";
