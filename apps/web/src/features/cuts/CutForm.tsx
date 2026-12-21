import {
  canCut,
  capSafetyNote,
  CUT_IDEAS,
  cutHabitProblem,
  isAvoid,
  type CapHabitDto,
  MAX_CUT_REASON,
  type CutDetailDto,
} from "@rlo/shared";
import { useState, type FormEvent } from "react";
import { useCreateCut, useMoveToCut, useUpdateCut } from "../../api/cuts";
import { useHabits } from "../../api/days";
import { Button } from "../../components/Button";
import { compactFieldClass } from "../../components/form";
import { ErrorNote } from "../onboarding/ErrorNote";

const label = "block text-xs uppercase tracking-wider text-court-300";
const field = `${compactFieldClass} mt-1 block w-full normal-case tracking-normal`;
const chip =
  "rounded-full border border-court-700 px-3 py-1 text-sm text-court-300 hover:border-neon hover:text-neon";

export function SafetyNote({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-court-500 bg-court-950 px-3 py-2 text-sm text-court-300">
      {text}
    </p>
  );
}

/**
 * Starts quitting a habit, edits one, or moves one here from the cap (from today, under the same
 * name). `today` bounds the quit date.
 */
export function CutForm({
  cut,
  capped,
  today = "",
  onDone,
  onCancel,
}: {
  cut?: CutDetailDto;
  capped?: CapHabitDto;
  today?: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const create = useCreateCut();
  const update = useUpdateCut(cut?.id ?? "");
  const move = useMoveToCut(capped?.id ?? "");
  const habits = useHabits().data ?? [];
  const [habitId, setHabitId] = useState<string | null>(null);
  const [name, setName] = useState(cut?.name ?? capped?.name ?? "");
  const [reason, setReason] = useState(cut?.reason ?? "");
  const [startsOn, setStartsOn] = useState(cut?.startsOn ?? today);
  const [replacementId, setReplacementId] = useState(cut?.replacement?.id ?? "");

  const avoided = cut ? [] : habits.filter(canCut);
  const others = habits.filter((h) => !isAvoid(h.config));
  const problem = name.trim() ? cutHabitProblem(name) : null;
  const note = problem ? null : capSafetyNote(name);
  const valid = name.trim() && !problem && (capped || (startsOn && startsOn <= today));
  const saving = create.isPending || update.isPending || move.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const body = { name: name.trim(), reason, startsOn, replacementId: replacementId || null };
    if (capped) {
      move.mutate({ reason, replacementId: replacementId || null }, { onSuccess: onDone });
    } else if (cut) update.mutate(body, { onSuccess: onDone });
    else create.mutate({ ...body, ...(habitId && { habitId }) }, { onSuccess: onDone });
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-court-700 bg-court-950/60 p-4"
    >
      {capped && (
        <p className="text-sm text-court-300">
          Quitting {capped.name} starts today, and any amount after that is a slip. It comes off the
          cap, and its history is kept.
        </p>
      )}
      {!cut && !capped && (
        <div className="flex flex-wrap gap-2" aria-label="Ideas">
          {avoided.map((h) => (
            <button
              key={h.id}
              type="button"
              aria-pressed={habitId === h.id}
              onClick={() => {
                setHabitId(h.id);
                setName(h.name);
                setStartsOn(h.startsOn);
              }}
              className={habitId === h.id ? `${chip} border-neon text-neon` : chip}
            >
              {h.name} <span className="text-court-500">(avoiding now)</span>
            </button>
          ))}
          {CUT_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => {
                if (habitId) setStartsOn(today);
                setHabitId(null);
                setName(idea);
              }}
              className={chip}
            >
              {idea}
            </button>
          ))}
        </div>
      )}
      {!capped && (
        <label className={label}>
          What are you quitting?
          <input
            value={name}
            maxLength={60}
            placeholder="e.g. Smoking"
            onChange={(e) => setName(e.target.value)}
            className={field}
          />
        </label>
      )}
      <label className={label}>
        Why? You'll see this when it's hard
        <textarea
          value={reason}
          rows={2}
          maxLength={MAX_CUT_REASON}
          onChange={(e) => setReason(e.target.value)}
          className={field}
        />
      </label>
      <div className="flex flex-wrap gap-3">
        {!capped && (
          <label className={label}>
            Quit on
            <input
              type="date"
              value={startsOn}
              max={today}
              onChange={(e) => setStartsOn(e.target.value)}
              className={`${compactFieldClass} mt-1 block`}
            />
          </label>
        )}
        {others.length > 0 && (
          <label className={label}>
            Do this instead
            <select
              value={replacementId}
              onChange={(e) => setReplacementId(e.target.value)}
              className={`${compactFieldClass} mt-1 block normal-case tracking-normal`}
            >
              <option value="">Nothing picked</option>
              {others.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {problem && <p className="text-sm text-flare">{problem}.</p>}
      {note && <SafetyNote text={note} />}
      <ErrorNote error={create.error ?? update.error ?? move.error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!valid || saving}>
          {saving ? "Saving…" : cut ? "Save" : "Cut it"}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
