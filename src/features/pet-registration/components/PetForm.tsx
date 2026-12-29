"use client";

import { startTransition, useActionState, useEffect, useId, useState, type FormEvent } from "react";

import { Card } from "@/ui/Card";
import { SnackbarProvider, useSnackbar } from "@/ui/Snackbar";
import { StickyHeader } from "@/ui/StickyHeader";
import type { Locale } from "@/lib/i18n";
import { getDictionary } from "@/lib/i18n";
import { MAX_GUARDIANS, type PetSpecies } from "@/types/pet";

import { submitPet, type SubmitState } from "../actions";
import { AboutField } from "./AboutField";
import { AllergiesField } from "./AllergiesField";
import { BirthdateField } from "./BirthdateField";
import { BreedField } from "./BreedField";
import { ChoiceGroup } from "./ChoiceGroup";
import { codeErrorTexts } from "./codeErrors";
import { ConsentFields } from "./ConsentFields";
import { RequiredMark } from "./FieldMarks";
import { ADD_BUTTON_CLASS, HINT_CLASS, INPUT_CLASS, LABEL_CLASS } from "./fieldStyles";
import { FormIntro } from "./FormIntro";
import { ImageUpload } from "./ImageUpload";
import { NeuteredField } from "./NeuteredField";
import { PhoneFields } from "./PhoneFields";
import { PrimaryEmailField } from "./PrimaryEmailField";
import { SharedUpdateNotice } from "./SharedUpdateNotice";
import { SpeciesField } from "./SpeciesField";
import { useKeyedList } from "./useKeyedList";
import { WeightField } from "./WeightField";

const initialState: SubmitState = { status: "idle" };

type Dict = ReturnType<typeof getDictionary>;

/**
 * Layout, by width:
 *  - phones: one column of cards;
 *  - `sm`–`lg` (tablets): still one column, but wider, with short fields
 *    paired side by side (`FIELD_GRID`) so the page isn't a long ribbon;
 *  - `lg`: two columns — the pet on the left, the guardians on the right —
 *    where the cards are wide enough that pairing would be cramped.
 */
// `grid-cols-1` (= `minmax(0, 1fr)`) rather than the implicit `auto` column: an auto
// column grows to its widest unbreakable content (a long photo file name), taking
// the whole card past the phone's width.
const FIELD_GRID = "grid grid-cols-1 gap-4 sm:max-lg:grid-cols-2";
const FULL_ROW = "sm:max-lg:col-span-2";

// ── Guardian fields ───────────────────────────────────────────────────────────

type FormContext = { hashId: string; locale: Locale };

function GuardianFields({ index, hashId, locale }: { index: number } & FormContext) {
  const dict = getDictionary(locale);
  const p = `g${index}_`;
  const isPrimary = index === 0;

  return (
    <div className={FIELD_GRID}>
      <Field
        label={dict.guardianName}
        name={`${p}name`}
        required={isPrimary}
        autoComplete="name"
        placeholder={dict.guardianNamePlaceholder}
        hint={isPrimary ? dict.guardianNameHint : undefined}
      />
      {isPrimary ? (
        // The primary guardian proves the address is theirs; it may be shared across their pets.
        <div className={FULL_ROW}>
          <PrimaryEmailField name={`${p}email`} hashId={hashId} locale={locale} />
        </div>
      ) : (
        <Field
          label={dict.guardianEmailOptional}
          name={`${p}email`}
          type="email"
          autoComplete="email"
          placeholder={dict.guardianEmailPlaceholder}
        />
      )}

      <div className={FULL_ROW}>
        <PhoneFields prefix={p} isPrimaryGuardian={isPrimary} dict={dict} />
      </div>

      {/* Social links — most guardians fill none or one, so they start folded
          away (inputs inside a closed <details> are still submitted). */}
      <details className={`group rounded-lg border border-black/10 bg-white ${FULL_ROW}`}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
          {dict.socialSectionOptional}
          <span aria-hidden="true" className="text-lg leading-none text-ink/70 transition group-open:rotate-45">
            +
          </span>
        </summary>
        <div className="border-t border-black/10 px-3 py-4">
          <p className="mb-3 text-xs text-ink/70">{dict.socialHint}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Instagram" name={`${p}social_instagram`} placeholder={dict.socialPlaceholder} />
            <Field label="X" name={`${p}social_x`} placeholder={dict.socialPlaceholder} />
            <Field label="Facebook" name={`${p}social_facebook`} placeholder={dict.socialPlaceholder} />
            <Field label="TikTok" name={`${p}social_tiktok`} placeholder={dict.socialPlaceholder} />
          </div>
        </div>
      </details>
    </div>
  );
}

// ── Guardian list (dynamic) ───────────────────────────────────────────────────

function GuardianList({ hashId, locale }: FormContext) {
  const dict = getDictionary(locale);
  const { keys, add, remove } = useKeyedList();

  return (
    <>
      {keys.map((key, idx) => (
        <Card
          key={key}
          step={idx === 0 ? 3 : undefined}
          title={idx === 0 ? dict.guardianSection : dict.guardianNumber(idx + 1)}
          description={idx === 0 ? dict.guardianSectionHint : undefined}
          headerAction={
            idx > 0 ? (
              <button
                type="button"
                onClick={() => remove(idx)}
                className="mr-2 min-h-10 px-2 text-sm text-ink/70 transition hover:text-red-700"
              >
                {dict.removeGuardian}
              </button>
            ) : undefined
          }
        >
          <GuardianFields index={idx} hashId={hashId} locale={locale} />
        </Card>
      ))}

      {keys.length < MAX_GUARDIANS && (
        <div>
          <button
            type="button"
            onClick={add}
            className={ADD_BUTTON_CLASS}
          >
            + {dict.addGuardian}
          </button>
          <p className="mt-1.5 text-center text-xs text-ink/70">{dict.addGuardianHint}</p>
        </div>
      )}
    </>
  );
}

// ── Root form ─────────────────────────────────────────────────────────────────

type PetFormProps = {
  hashId: string;
  locale: Locale;
};

export function PetForm(props: PetFormProps) {
  return (
    <SnackbarProvider closeLabel={getDictionary(props.locale).close}>
      <PetFormBody {...props} />
    </SnackbarProvider>
  );
}

function PetFormBody({ hashId, locale }: PetFormProps) {
  const dict = getDictionary(locale);
  const { show } = useSnackbar();
  // Lifted here because the breed field's suggestions depend on it.
  const [species, setSpecies] = useState<PetSpecies>();
  // The primary guardian's address as typed: the question about other pets is about one address.
  const [primaryEmail, setPrimaryEmail] = useState("");
  const [state, formAction, pending] = useActionState<SubmitState, FormData>(
    submitPet.bind(null, hashId),
    initialState,
  );

  // Submitted by hand: React clears a form after running its `action`, and
  // everything typed (the picture included) has to survive a wrong code or the
  // question about the other pets.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };

  // Server error code → text; anything else (`missing_fields`) is the generic one.
  const errorTexts: Record<string, string> = {
    ...codeErrorTexts(dict),
    too_many_requests: dict.errorTooMany,
    invalid_picture: dict.errorPicture,
    invalid_picture_type: dict.errorPictureType,
    invalid_picture_size: dict.errorPictureSize,
    invalid_birthdate: dict.errorBirthdate,
    invalid_details: dict.errorDetails,
    invalid_phone: dict.errorPhone,
    invalid_phone_channels: dict.errorPhoneChannels,
    invalid_email: dict.errorEmail,
    consent_required: dict.errorConsent,
    tag_unavailable: dict.errorTagUnavailable,
  };
  const errorMessage =
    state.status === "error" ? (errorTexts[state.message ?? ""] ?? dict.errorMissing) : null;

  // `state` is a new object on every submission, so a repeated error is shown again.
  useEffect(() => {
    if (errorMessage) show(errorMessage, { variant: "error" });
  }, [state, errorMessage, show]);

  return (
    <>
      <StickyHeader />
      <main className="mx-auto min-h-screen w-full max-w-md px-4 pb-16 pt-24 sm:max-w-2xl sm:px-6 lg:max-w-5xl">
        <FormIntro hashId={hashId} locale={locale} />

        <form
          action={formAction}
          onSubmit={submit}
          onChange={(event) => {
            const field = event.target as unknown as HTMLInputElement;
            if (field.name === "g0_email") setPrimaryEmail(field.value.trim());
          }}
          className="mt-8 md:mt-10"
        >
          <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
            <div className="space-y-6">
              <Card step={1} title={dict.petSection} description={dict.petSectionHint}>
                <div className={FIELD_GRID}>
                  <div className={FULL_ROW}>
                    <Field
                      label={dict.petName}
                      name="name"
                      required
                      autoComplete="off"
                      placeholder={dict.petNamePlaceholder}
                      hint={dict.petNameHint}
                    />
                  </div>
                  <SpeciesField locale={locale} value={species} onValueChange={setSpecies} />
                  <GenderField dict={dict} />
                  <BreedField locale={locale} species={species} />
                  <div className={FULL_ROW}>
                    <BirthdateField locale={locale} />
                  </div>
                  <div className={FULL_ROW}>
                    <ImageUpload name="picture" required locale={locale} />
                  </div>
                </div>
              </Card>

              <Card step={2} title={dict.petDetailsSection} description={dict.petDetailsHint}>
                <div className={FIELD_GRID}>
                  <WeightField locale={locale} />
                  <NeuteredField locale={locale} />
                </div>
                <AllergiesField locale={locale} />
                <AboutField locale={locale} />
              </Card>
            </div>

            <div className="space-y-6">
              <GuardianList hashId={hashId} locale={locale} />
            </div>
          </div>

          <ConsentFields locale={locale} />

          {state.status === "confirm_shared" && state.email === primaryEmail && (
            <SharedUpdateNotice key={state.email} email={state.email} otherPets={state.otherPets} locale={locale} />
          )}

          <div className="mx-auto mt-6 max-w-md space-y-3 text-center">
            <p className="text-sm text-ink/70">{dict.submitNotice}</p>
            <SubmitButton pending={pending} labelIdle={dict.submit} labelBusy={dict.submitting} />
          </div>
        </form>
      </main>
    </>
  );
}

// ── Shared primitives ─────────────────────────────────────────────────────────

function GenderField({ dict }: { dict: Dict }) {
  return (
    <ChoiceGroup
      legend={dict.petGender}
      name="gender"
      required
      choices={[
        { value: "male", label: dict.genderMale },
        { value: "female", label: dict.genderFemale },
      ]}
    />
  );
}

function Field({
  label,
  name,
  type = "text",
  required = false,
  placeholder,
  autoComplete,
  hint,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
  autoComplete?: string;
  /** Short explanation under the input — why it's asked, or what's done with it. */
  hint?: string;
}) {
  const hintId = useId();
  return (
    <div>
      <label className="block">
        <span className={LABEL_CLASS}>
          {label}
          {required && <RequiredMark />}
        </span>
        <input
          name={name}
          type={type}
          required={required}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-describedby={hint ? hintId : undefined}
          className={INPUT_CLASS}
        />
      </label>
      {hint && (
        <p id={hintId} className={HINT_CLASS}>
          {hint}
        </p>
      )}
    </div>
  );
}

function SubmitButton({ pending, labelIdle, labelBusy }: { pending: boolean; labelIdle: string; labelBusy: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="min-h-12 w-full rounded-full bg-ink bg-[url(/noise-light.png)] px-6 text-base font-semibold text-white shadow-pill transition hover:bg-ink/90 disabled:opacity-60"
    >
      {pending ? labelBusy : labelIdle}
    </button>
  );
}
