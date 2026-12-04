"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

import { getDictionary, type Locale } from "@/lib/i18n";
import { PRIVACY_PATH } from "@/lib/utils/routes";
import { useSnackbar } from "@/ui/Snackbar";

import { requestEmailCode } from "../actions";
import {
  CODE_FIELD,
  CODE_LENGTH,
  CODE_TTL_MINUTES,
  RESEND_COOLDOWN_SECONDS,
  cleanCode,
} from "../email-code-format";
import { RequiredMark } from "./FieldMarks";
import { HINT_CLASS, INPUT_CLASS, LABEL_CLASS } from "./fieldStyles";
import { codeErrorText } from "./codeErrors";

type PrimaryEmailFieldProps = { name: string; hashId: string; locale: Locale };

/**
 * The primary guardian's e-mail together with its confirmation: a button that
 * sends a code to the address and the field the code is typed into. The code
 * is only checked when the form is submitted.
 */
export function PrimaryEmailField({ name, hashId, locale }: PrimaryEmailFieldProps) {
  const dict = getDictionary(locale);
  const { show } = useSnackbar();
  const emailRef = useRef<HTMLInputElement>(null);
  const emailHintId = useId();
  const codeHintId = useId();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [sending, startSending] = useTransition();

  const address = email.trim();
  const sent = sentTo !== null && sentTo === address;
  // The pause between sends is per address: a corrected typo needn't wait.
  const waiting = sent && wait > 0;

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = () => {
    const input = emailRef.current;
    // The browser's own message for an empty or malformed address.
    if (!input?.reportValidity()) return;
    startSending(async () => {
      try {
        const result = await requestEmailCode(hashId, address, locale);
        if (!result.ok) {
          show(codeErrorText(result.error, dict), { variant: "error" });
          return;
        }
        setSentTo(address);
        setCode("");
        setWait(RESEND_COOLDOWN_SECONDS);
      } catch {
        show(dict.errorVerificationUnavailable, { variant: "error" });
      }
    });
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="block">
          <span className={LABEL_CLASS}>
            {dict.email}
            <RequiredMark />
          </span>
          <input
            ref={emailRef}
            name={name}
            type="email"
            required
            autoComplete="email"
            placeholder={dict.guardianEmailPlaceholder}
            aria-describedby={emailHintId}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              // A code belongs to the address it was sent to.
              setCode("");
            }}
            className={INPUT_CLASS}
          />
        </label>
        <p id={emailHintId} className={HINT_CLASS}>
          {dict.guardianEmailHint}
        </p>
      </div>

      <div className="rounded-lg border border-black/10 bg-white p-3">
        <p id={codeHintId} className="text-xs text-ink/70">
          {dict.codeHint}
        </p>
        <button
          type="button"
          onClick={send}
          disabled={sending || waiting}
          className="mt-2 min-h-11 w-full rounded-full border border-ink/15 bg-white px-5 text-sm font-semibold text-ink transition hover:border-ink/40 hover:bg-ink/5 disabled:opacity-60"
        >
          {sending ? dict.codeSending : waiting ? dict.codeResendIn(wait) : sent ? dict.codeResend : dict.codeSend}
        </button>
        <p role="status" className={sent ? "mt-2 break-words text-xs font-medium text-ink" : "sr-only"}>
          {sent ? dict.codeSent(sentTo, CODE_TTL_MINUTES) : ""}
        </p>
        <label className="mt-3 block">
          <span className={LABEL_CLASS}>
            {dict.codeLabel}
            <RequiredMark />
          </span>
          <input
            name={CODE_FIELD}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            pattern={`\\d{${CODE_LENGTH}}`}
            placeholder={dict.codePlaceholder}
            aria-describedby={codeHintId}
            value={code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
            className={`${INPUT_CLASS} font-mono tracking-[0.3em]`}
          />
        </label>
        <p className="mt-2 text-xs text-ink/70">
          <a href={PRIVACY_PATH} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {dict.codePrivacyNote}
          </a>
        </p>
      </div>
    </div>
  );
}
