import { useEffect, useRef } from "react";

import { getDictionary, type Locale } from "@/lib/i18n";

import { CONFIRM_SHARED_FIELD } from "../email-code-format";
import { RequiredMark } from "./FieldMarks";

type SharedUpdateNoticeProps = { email: string; otherPets: number; locale: Locale };

/**
 * Shown above the submit button when publishing would also change other pets'
 * pages. The box carries the address the warning is about, so agreeing to it
 * doesn't carry over to another e-mail.
 */
export function SharedUpdateNotice({ email, otherPets, locale }: SharedUpdateNoticeProps) {
  const dict = getDictionary(locale);
  const ref = useRef<HTMLDivElement>(null);

  // It appears in answer to "publish": make sure it is on screen.
  useEffect(() => {
    // A block body: newer browsers return a promise here, which an effect must not.
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div ref={ref} role="alert" className="mx-auto mt-6 max-w-2xl rounded-card border border-amber-500 bg-amber-50 px-4 py-4 text-left text-sm text-ink">
      <h2 className="font-semibold">{dict.sharedUpdateTitle}</h2>
      <p className="mt-1">{dict.sharedUpdateBody(otherPets)}</p>
      <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          name={CONFIRM_SHARED_FIELD}
          value={email}
          required
          className="mt-0.5 h-5 w-5 flex-none cursor-pointer accent-ink"
        />
        <span className="font-semibold">
          {dict.sharedUpdateAccept}
          <RequiredMark />
        </span>
      </label>
    </div>
  );
}
