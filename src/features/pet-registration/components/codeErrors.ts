import type { getDictionary } from "@/lib/i18n";

type Dict = ReturnType<typeof getDictionary>;

/** Server error code → text, for what asking for or checking an e-mail code can answer. */
export function codeErrorTexts(dict: Dict): Record<string, string> {
  return {
    code_required: dict.errorCodeRequired,
    code_wrong: dict.errorCodeWrong,
    code_expired: dict.errorCodeExpired,
    code_locked: dict.errorCodeLocked,
    code_cooldown: dict.errorCodeCooldown,
    too_many_codes: dict.errorTooManyCodes,
    verification_unavailable: dict.errorVerificationUnavailable,
    invalid_email: dict.errorEmail,
    tag_unavailable: dict.errorTagUnavailable,
  };
}

export function codeErrorText(error: string, dict: Dict): string {
  return codeErrorTexts(dict)[error] ?? dict.errorVerificationUnavailable;
}
