import {
  cutHabitProblem,
  limitInput,
  limitProblem,
  limitText,
  limitUnit,
  parseLimitInput,
  TAPER_EVERY,
  TAPER_EVERY_LABELS,
  taperLength,
  weeklyAmount,
  type CapHabitDto,
} from "@rlo/shared";
import { useState, type FormEvent } from "react";
import { useSetCapLimit } from "../../api/salaryCap";
import { Button } from "../../components/Button";
import { compactFieldClass } from "../../components/form";
import { shortDate } from "../../lib/format";
import { CutForm, SafetyNote } from "../cuts/CutForm";
import { ErrorNote } from "../onboarding/ErrorNote";

/** Habits with their own weekly limit: where each stands, its next step down, and cutting at zero. */
export function CapLimits({ habits }: { habits: CapHabitDto[] }) {
  const limited = habits.filter((h) => h.limit);
  if (!limited.length) return null;
  return (
    <ul className="divide-y divide-court-800 border-t border-court-800" aria-label="Weekly limits">
      {limited.map((h) => (
        <LimitRow key={h.id} habit={h} />
      ))}
    </ul>
  );
}

function LimitRow({ habit: h }: { habit: CapHabitDto }) {
  const save = useSetCapLimit(h.id);
  const [open, setOpen] = useState<"limit" | "cut" | null>(null);
  const close = () => setOpen(null);
  const { weekly, next } = h.limit!;
  const canCut = weekly === 0 && !cutHabitProblem(h.name);
  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{h.name}</p>
          <p className="text-sm text-court-300">{limitText(h)}</p>
          {next && (
            <p className="text-sm text-court-500">
              Goes down to {weeklyAmount(h.kind, h.unit, next.weekly)} on {shortDate(next.start)}
            </p>
          )}
        </div>
        {!open && (
          <>
            {next && (
              <Button
                variant="ghost"
                disabled={save.isPending}
                onClick={() => save.mutate({ weekly })}
                aria-label={`Hold ${h.name} here`}
              >
                Hold here
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => setOpen("limit")}
              aria-label={`Change the limit for ${h.name}`}
            >
              Change
            </Button>
          </>
        )}
      </div>
      {canCut && !open && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-court-300">
          Want to quit it for good?
          <Button onClick={() => setOpen("cut")}>Cut it</Button>
        </div>
      )}
      {open === "limit" && <LimitForm habit={h} onDone={close} />}
      {open === "cut" && <CutForm capped={h} onDone={close} onCancel={close} />}
      <ErrorNote error={save.error} />
    </li>
  );
}

const label = "block text-xs uppercase tracking-wider text-court-300";

/** Sets a habit's weekly limit, and optionally lowers it over time. Every number is the player's. */
export function LimitForm({ habit: h, onDone }: { habit: CapHabitDto; onDone: () => void }) {
  const save = useSetCapLimit(h.id);
  const [weekly, setWeekly] = useState(h.limit ? limitInput(h.kind, h.limit.weekly) : "");
  const [lower, setLower] = useState(Boolean(h.limit?.step));
  const [step, setStep] = useState(h.limit?.step ? limitInput(h.kind, h.limit.step) : "");
  const [every, setEvery] = useState(h.limit?.everyWeeks ?? 1);
  const amount = parseLimitInput(h.kind, weekly);
  const by = lower ? parseLimitInput(h.kind, step) : null;
  const typed =
    Number.isInteger(amount) && amount >= 0 && (by === null || (Number.isInteger(by) && by > 0));
  const problem = typed ? limitProblem(h.kind, { weekly: amount, step: by }) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!typed || problem) return;
    const everyWeeks = TAPER_EVERY.find((n) => n === every) ?? 1;
    save.mutate(
      { weekly: amount, step: by, everyWeeks: by === null ? null : everyWeeks },
      { onSuccess: onDone },
    );
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-court-700 bg-court-950/60 p-4"
    >
      <label className={label}>
        Limit, {limitUnit(h.kind, h.unit)}
        <input
          type="number"
          min={0}
          step={h.kind === "time" ? 0.5 : 1}
          value={weekly}
          onChange={(e) => setWeekly(e.target.value)}
          className={`${compactFieldClass} mt-1 block w-24`}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={lower}
          onChange={(e) => setLower(e.target.checked)}
          className="accent-neon"
        />
        Lower it over time
      </label>
      {lower && (
        <div className="flex flex-wrap gap-3">
          <label className={label}>
            Lower it by
            <input
              type="number"
              min={h.kind === "time" ? 0.5 : 1}
              step={h.kind === "time" ? 0.5 : 1}
              value={step}
              onChange={(e) => setStep(e.target.value)}
              className={`${compactFieldClass} mt-1 block w-24`}
            />
          </label>
          <label className={label}>
            How often
            <select
              value={every}
              onChange={(e) => setEvery(Number(e.target.value))}
              className={`${compactFieldClass} mt-1 block normal-case tracking-normal`}
            >
              {TAPER_EVERY.map((n) => (
                <option key={n} value={n}>
                  {TAPER_EVERY_LABELS[n]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {problem ? (
        <p className="text-sm text-flare">{problem}.</p>
      ) : (
        typed && by && <p className="text-sm text-court-300">{taperLength(amount, by, every)}</p>
      )}
      {h.note && <SafetyNote text={h.note} />}
      <ErrorNote error={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={!typed || Boolean(problem) || save.isPending}
        >
          Save limit
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        {h.limit && (
          <Button
            variant="danger"
            disabled={save.isPending}
            onClick={() => save.mutate({ weekly: null }, { onSuccess: onDone })}
          >
            Remove limit
          </Button>
        )}
      </div>
    </form>
  );
}
