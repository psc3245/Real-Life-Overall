import {
  birthDateNotice,
  COUNTRIES,
  EDUCATION_LABELS,
  EDUCATION_LEVELS,
  localDateIn,
  MAX_OCCUPATION,
  MAX_REGION,
  WORK_STATUS_LABELS,
  WORK_STATUSES,
  ageStatus,
  type PlayerProfileBody,
  type PlayerProfileDto,
} from "@rlo/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../../components/Button";
import { fieldClass } from "../../components/form";
import { ErrorNote } from "../onboarding/ErrorNote";

const today = () => localDateIn(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");

/**
 * Date of birth and optional background (DESIGN.md §5.10), used by onboarding, settings and the
 * prompt for players from before this existed. An under-18 date asks for a second click.
 */
export function PlayerForm({
  profile,
  onSave,
  saving,
  error,
  submitLabel,
  birthDateOnly = false,
  requireChange = false,
  children,
}: {
  profile: PlayerProfileDto;
  onSave: (changes: PlayerProfileBody) => void;
  saving: boolean;
  error: unknown;
  submitLabel: string;
  birthDateOnly?: boolean;
  /** Only allow saving once something changed (settings). */
  requireChange?: boolean;
  /** Next to the save button. */
  children?: ReactNode;
}) {
  const [draft, setDraft] = useState(profile);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const set = (changes: Partial<PlayerProfileDto>) => setDraft((d) => ({ ...d, ...changes }));
  const setBirthDate = (birthDate: string) => {
    set({ birthDate: birthDate || null });
    setProblem(null);
    setConfirming(null);
  };
  const locked = ageStatus(profile.birthDate, today()) === "minor";
  const dirty = (Object.keys(draft) as (keyof PlayerProfileDto)[]).some(
    (k) => (draft[k] || null) !== profile[k],
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const { birthDate, ...background } = draft;
    const notice = birthDateNotice(birthDate, profile.birthDate, today());
    setProblem(notice.error);
    if (notice.error) return;
    if (notice.confirm && !confirming) return setConfirming(notice.confirm);
    setConfirming(null);
    onSave({
      ...(birthDate !== profile.birthDate && birthDate && { birthDate }),
      ...(!birthDateOnly && background),
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" aria-label="About you">
      <Field label="Date of birth">
        <input
          type="date"
          value={draft.birthDate ?? ""}
          max={today()}
          disabled={locked}
          autoComplete="bday"
          aria-invalid={!!problem}
          onChange={(e) => setBirthDate(e.target.value)}
          className={`${fieldClass} scheme-dark sm:max-w-56`}
        />
      </Field>
      {!birthDateOnly && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Work or school" optional>
            <Picker
              value={draft.workStatus}
              options={WORK_STATUSES.map((s) => [s, WORK_STATUS_LABELS[s]] as const)}
              onChange={(workStatus) => set({ workStatus })}
            />
          </Field>
          <Field label="Job or field of study" optional>
            <input
              value={draft.occupation ?? ""}
              maxLength={MAX_OCCUPATION}
              placeholder="e.g. Nurse, or computer science"
              onChange={(e) => set({ occupation: e.target.value })}
              className={fieldClass}
            />
          </Field>
          <Field label="Education" optional>
            <Picker
              value={draft.education}
              options={EDUCATION_LEVELS.map((l) => [l, EDUCATION_LABELS[l]] as const)}
              onChange={(education) => set({ education })}
            />
          </Field>
          <Field label="Country" optional>
            <Picker
              value={draft.country}
              options={COUNTRIES}
              onChange={(country) => set({ country })}
            />
          </Field>
          <Field label="State or region" optional>
            <input
              value={draft.region ?? ""}
              maxLength={MAX_REGION}
              onChange={(e) => set({ region: e.target.value })}
              className={fieldClass}
            />
          </Field>
        </div>
      )}
      {confirming && (
        <p role="alert" className="rounded-lg border border-neon/40 bg-neon/5 p-3 text-sm">
          {confirming}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-flare">
          {problem}
        </p>
      )}
      <ErrorNote error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={saving || (requireChange && !dirty)}>
          {saving ? "Saving…" : confirming ? "That's right, save it" : submitLabel}
        </Button>
        {children}
      </div>
    </form>
  );
}

function Field({
  label,
  optional,
  children,
}: {
  label: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs uppercase tracking-wider text-court-300">
        {label}
        {optional && (
          <span className="normal-case tracking-normal text-court-500"> (optional)</span>
        )}
      </span>
      {children}
    </label>
  );
}

function Picker<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T | null;
  options: readonly (readonly [T, string])[];
  onChange: (value: T | null) => void;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange((e.target.value as T) || null)}
      className={fieldClass}
    >
      <option value="">Not set</option>
      {options.map(([v, label]) => (
        <option key={v} value={v}>
          {label}
        </option>
      ))}
    </select>
  );
}
