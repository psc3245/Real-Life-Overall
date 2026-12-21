import {
  CAP_IDEAS,
  CAP_KIND_LABELS,
  CAP_KINDS,
  capHabitProblem,
  capSafetyNote,
  cutHabitProblem,
  DEFAULT_CAP,
  describeHit,
  MAX_CAP,
  MAX_CAP_HIT,
  MAX_CAPPED_HABITS,
  type CapHabitDto,
  type CapKind,
  type SalaryCapDto,
} from "@rlo/shared";
import { useState, type FormEvent } from "react";
import { useMoveToCap } from "../../api/cuts";
import { useMe } from "../../api/hooks";
import {
  useAddCapHabit,
  useRemoveCapHabit,
  useSetCap,
  useUpdateCapHabit,
} from "../../api/salaryCap";
import { Button } from "../../components/Button";
import { compactFieldClass } from "../../components/form";
import { useTalk } from "../../lib/talk";
import { CutForm, SafetyNote } from "../cuts/CutForm";
import { ErrorNote } from "../onboarding/ErrorNote";
import { LimitForm } from "./CapLimits";
import { PhaseList } from "./PhaseList";

const label = "block text-xs uppercase tracking-wider text-court-300";
const validCap = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_CAP;
const validHit = (n: number) => n >= 0.5 && n <= MAX_CAP_HIT && Number.isInteger(n * 2);

/** Sets the weekly cap and what counts against it. Used in onboarding and on the habits page. */
export function CapEditor({ cap }: { cap: SalaryCapDto }) {
  /** "new", a habit id being edited, or null. */
  const [editing, setEditing] = useState<string | null>(cap.habits.length ? null : "new");
  return (
    <div className="space-y-4">
      {cap.cap !== null && <CapField key={cap.cap} cap={cap.cap} />}
      {cap.habits.length > 0 && (
        <ul className="divide-y divide-court-800">
          {cap.habits.map((h) =>
            editing === h.id ? (
              <li key={h.id} className="py-3">
                <CapHabitForm habit={h} needsCap={false} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <HabitRow key={h.id} habit={h} onEdit={() => setEditing(h.id)} />
            ),
          )}
        </ul>
      )}
      {editing === "new" ? (
        <CapHabitForm
          needsCap={cap.cap === null}
          onDone={() => setEditing(null)}
          taken={cap.habits.map((h) => h.name)}
          canCancel={cap.habits.length > 0}
        />
      ) : (
        cap.habits.length < MAX_CAPPED_HABITS && (
          <Button onClick={() => setEditing("new")}>+ Add a habit</Button>
        )
      )}
    </div>
  );
}

function CapField({ cap }: { cap: number }) {
  const save = useSetCap();
  const [value, setValue] = useState(String(cap));
  const next = Number(value);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (validCap(next)) save.mutate(next);
      }}
    >
      <label className={label}>
        Points a week
        <input
          type="number"
          min={1}
          max={MAX_CAP}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className={`${compactFieldClass} mt-1 block w-28`}
        />
      </label>
      {next !== cap && (
        <Button type="submit" variant="primary" disabled={!validCap(next) || save.isPending}>
          Save
        </Button>
      )}
      <ErrorNote error={save.error} />
    </form>
  );
}

function HabitRow({ habit: h, onEdit }: { habit: CapHabitDto; onEdit: () => void }) {
  const remove = useRemoveCapHabit();
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState<"limit" | "cut" | null>(null);
  const close = () => setOpen(null);
  if (open) {
    return (
      <li className="space-y-3 py-3">
        <p className="font-medium">{h.name}</p>
        {open === "limit" ? (
          <LimitForm habit={h} onDone={close} />
        ) : (
          <CutForm capped={h} onDone={close} onCancel={close} />
        )}
      </li>
    );
  }
  return (
    <li className="space-y-2 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
          <span className="block truncate font-medium">{h.name}</span>
          <span className="text-xs text-court-500">{describeHit(h.kind, h.hit)}</span>
        </span>
        {confirming ? (
          <span className="flex items-center gap-1 text-sm text-court-300">
            Remove? What it used this week still counts.
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(h.id)}
            >
              Remove
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </span>
        ) : (
          // On a phone the actions sit under the name, lined up with it.
          <span className="-ml-4 flex sm:ml-0 sm:gap-2">
            <Button variant="ghost" onClick={onEdit} aria-label={`Edit ${h.name}`}>
              Edit
            </Button>
            <Button
              variant="ghost"
              onClick={() => setOpen("limit")}
              aria-label={`Weekly limit for ${h.name}`}
            >
              Limit
            </Button>
            {!cutHabitProblem(h.name) && (
              <Button variant="ghost" onClick={() => setOpen("cut")} aria-label={`Cut ${h.name}`}>
                Cut it
              </Button>
            )}
            <Button
              variant="danger"
              onClick={() => setConfirming(true)}
              aria-label={`Remove ${h.name}`}
            >
              Remove
            </Button>
          </span>
        )}
      </div>
      {h.note && <SafetyNote text={h.note} />}
      <PhaseList phases={h.before} />
      <ErrorNote error={remove.error} />
    </li>
  );
}

/** Adds a habit, edits one, or puts one that was cut back on the cap. */
export function CapHabitForm({
  habit,
  cut,
  needsCap,
  onDone,
  onMoved = onDone,
  taken = [],
  canCancel = true,
}: {
  habit?: CapHabitDto;
  /** The cut habit being moved here. */
  cut?: { id: string; name: string };
  /** No cap yet: ask for it with the first habit. */
  needsCap: boolean;
  onDone: () => void;
  onMoved?: () => void;
  taken?: string[];
  canCancel?: boolean;
}) {
  const talk = useTalk();
  const minor = useMe().data?.ageStatus === "minor";
  const add = useAddCapHabit();
  const update = useUpdateCapHabit();
  const move = useMoveToCap(cut?.id ?? "");
  const [name, setName] = useState(habit?.name ?? cut?.name ?? "");
  const [kind, setKind] = useState<CapKind>(habit?.kind ?? "count");
  const [unit, setUnit] = useState(habit?.unit ?? "");
  const [hit, setHit] = useState(String(habit?.hit ?? 2));
  const [cap, setCap] = useState(String(DEFAULT_CAP));
  const saving = add.isPending || update.isPending || move.isPending;

  const names = new Set(taken.map((n) => n.toLowerCase()));
  const ideas =
    habit || cut
      ? []
      : CAP_IDEAS.filter((i) => !names.has(i.name.toLowerCase()) && !capHabitProblem(i, minor));
  const countUnit = kind === "count" ? unit.trim() || null : null;
  const problem = name.trim() ? capHabitProblem({ name, unit: countUnit }, minor) : null;
  const note = problem ? null : capSafetyNote(name, countUnit);
  const valid =
    name.trim() && validHit(Number(hit)) && (!needsCap || validCap(Number(cap))) && !problem;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const body = { name: name.trim(), unit: countUnit, hit: Number(hit) };
    const fresh = { ...body, kind, ...(needsCap && { cap: Number(cap) }) };
    if (habit) update.mutate({ id: habit.id, ...body }, { onSuccess: onDone });
    else if (cut) move.mutate(fresh, { onSuccess: onMoved });
    else add.mutate(fresh, { onSuccess: onDone });
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-court-700 bg-court-950/60 p-4"
    >
      {ideas.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Ideas">
          {ideas.map((i) => (
            <button
              key={i.name}
              type="button"
              onClick={() => {
                setName(i.name);
                setKind(i.kind);
                setUnit(i.unit ?? "");
                setHit(String(i.hit));
              }}
              className="rounded-full border border-court-700 px-3 py-1 text-sm text-court-300 hover:border-neon hover:text-neon"
            >
              {i.name}
            </button>
          ))}
        </div>
      )}
      <label className={label}>
        Bad habit
        <input
          value={name}
          maxLength={60}
          placeholder="e.g. Fast food"
          onChange={(e) => setName(e.target.value)}
          className={`${compactFieldClass} mt-1 block w-full normal-case tracking-normal`}
        />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className={label}>
          Logged as
          <select
            value={kind}
            // Fixed once it has been logged: it decides what past amounts mean.
            disabled={Boolean(habit)}
            onChange={(e) => setKind(e.target.value as CapKind)}
            className={`${compactFieldClass} mt-1 block`}
          >
            {CAP_KINDS.map((k) => (
              <option key={k} value={k}>
                {CAP_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        {kind === "count" && (
          <label className={label}>
            Unit
            <input
              value={unit}
              maxLength={20}
              placeholder="times"
              onChange={(e) => setUnit(e.target.value)}
              className={`${compactFieldClass} mt-1 block w-28 normal-case tracking-normal`}
            />
          </label>
        )}
        <label className={label}>
          {talk.capHit}, points {{ check: "a day", count: "each", time: "an hour" }[kind]}
          <input
            type="number"
            min={0.5}
            max={MAX_CAP_HIT}
            step={0.5}
            value={hit}
            onChange={(e) => setHit(e.target.value)}
            className={`${compactFieldClass} mt-1 block w-24`}
          />
        </label>
        {needsCap && (
          <label className={label}>
            {talk.salaryCap}, points a week
            <input
              type="number"
              min={1}
              max={MAX_CAP}
              value={cap}
              onChange={(e) => setCap(e.target.value)}
              className={`${compactFieldClass} mt-1 block w-24`}
            />
          </label>
        )}
      </div>
      {problem && <p className="text-sm text-flare">{problem}.</p>}
      {note && <SafetyNote text={note} />}
      <ErrorNote error={add.error ?? update.error ?? move.error} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!valid || saving}>
          {saving ? "Saving…" : habit ? "Save" : cut ? "Move it" : "Add"}
        </Button>
        {canCancel && (
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
