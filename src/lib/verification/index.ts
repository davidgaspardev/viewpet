/**
 * Public API of the e-mail confirmation storage — pure barrel, no logic.
 * Provider selection and the singleton live in `./factory`.
 */

export { VerificationStoreFactory } from "./factory";

export type { VerificationStore, CodeRecord, SendRule, SendReservation } from "./interface";
