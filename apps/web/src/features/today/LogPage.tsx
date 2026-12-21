import {
  bucketHabits,
  addDays,
  BACKFILL_DAYS,
  groupProgress,
  isCut,
  isDayHabitDone,
  isAvoid,
  isEntryDone,
  isSlip,
  MAX_DAY_JOURNAL,
  type DayDto,
  type DayHabitDto,
  type RatedNodeDto,
} from "@rlo/shared";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useDay, useHabitBuckets, useSaveEntry, useSaveJournal } from "../../api/days";
import { usePreferences } from "../../api/preferences";
import { useRatings } from "../../api/ratings";
import { DayPicker } from "../../components/DayPicker";
import { SectionNav } from "../../components/SectionNav";
import { useHashScroll } from "../../components/useHashScroll";
import { NodeChip } from "../../components/NodeChip";
import { ErrorNote } from "../onboarding/ErrorNote";
import { DayCuts } from "../cuts/CutCard";
import { DayCap } from "../salary-cap/CapCard";
import { DayGoals } from "./DayGoals";
import { DayBody, DayWorkouts } from "./DayTraining";
import { GuidedPrompts } from "./GuidedPrompts";
import { HabitEntryInput } from "./HabitEntryInput";
import { RecapPanel } from "./RecapPanel";
import { weekdayDate } from "../../lib/format";
import { DebugId, DebugJson } from "../../components/debug/Debug";

function dayTitle(date: string, today: string) {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return weekdayDate(date);
}

/** Logging one day: guided prompts, journal, habits and the recap. `?date=` picks a past day. */
export function LogPage() {
  const [params, setParams] = useSearchParams();
  const date = params.get("date");
  const day = useDay(date);
  const ratings = useRatings();
  const on = usePreferences().features;
  useHashScroll(day.isSuccess);

  if (ratings.data === null) {
    return (
      <div className="pt-16 text-center">
        <p className="font-display text-3xl uppercase">Build your rating first</p>
        <p className="mt-2 text-court-300">Daily logging moves ratings you don't have yet.</p>
        <Link to="/onboarding" className="mt-4 inline-block text-neon hover:underline">
          Start onboarding →
        </Link>
      </div>
    );
  }
  if (day.isPending) return <p className="pt-10 text-court-500">Loading…</p>;
  if (day.isError) return <ErrorNote error={day.error} />;

  const d = day.data;
  const go = (target: string) => setParams(target === d.today ? {} : { date: target });

  return (
    <div className="space-y-8 pt-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/today" className="text-sm text-court-300 hover:text-neon">
            ← Today at a glance
          </Link>
          <p className="text-sm uppercase tracking-[0.3em] text-neon">Day log</p>
          <h1 className="font-display text-4xl font-bold uppercase md:text-5xl">
            {dayTitle(d.date, d.today)}
          </h1>
        </div>
        <nav className="flex items-center gap-2" aria-label="Change day">
          <DayPicker today={d.today} selected={d.date} />
          <button
            type="button"
            aria-label="Previous day"
            onClick={() => go(addDays(d.date, -1))}
            className="h-10 w-10 rounded-lg border border-court-700 text-court-100 hover:border-neon disabled:opacity-30"
          >
            ←
          </button>
          <button
            type="button"
            aria-label="Next day"
            disabled={d.date >= d.today}
            onClick={() => go(addDays(d.date, 1))}
            className="h-10 w-10 rounded-lg border border-court-700 text-court-100 hover:border-neon disabled:opacity-30"
          >
            →
          </button>
        </nav>
      </header>
      {!d.editable && (
        <p className="rounded-lg border border-court-700 px-3 py-2 text-sm text-court-300">
          This day is past the {BACKFILL_DAYS}-day backfill window, so it's read-only.
        </p>
      )}

      <SectionNav
        sections={[
          ...(on.guidedPrompts ? [{ id: "questions", label: "Questions" }] : []),
          ...(on.journal ? [{ id: "journal-section", label: "Journal" }] : []),
          ...(on.habits ? [{ id: "habits", label: "Habits" }] : []),
          ...(on.workouts ? [{ id: "workouts", label: "Workouts" }] : []),
          ...(on.goals ? [{ id: "goals", label: "Goals" }] : []),
          { id: "recap", label: "Recap" },
        ]}
      />
      {on.guidedPrompts && (
        <div id="questions" className="scroll-mt-16">
          <GuidedPrompts key={`prompts-${d.date}-${d.prompts.length}`} day={d} />
        </div>
      )}
      {on.journal && (
        <div id="journal-section" className="scroll-mt-16">
          <Journal key={d.date} day={d} />
        </div>
      )}
      {on.habits && (
        <div id="habits" className="scroll-mt-16 space-y-8">
          <Habits day={d} leaves={ratings.data?.nodes ?? []} />
          <DayCap date={d.date} />
          <DayCuts date={d.date} />
        </div>
      )}
      <div id="workouts" className="scroll-mt-16 space-y-8">
        {on.workouts && <DayWorkouts day={d} />}
        <DayBody day={d} />
      </div>
      {on.goals && (
        <div id="goals" className="scroll-mt-16">
          <DayGoals day={d} />
        </div>
      )}
      <div id="recap" className="scroll-mt-16" data-tour="recap">
        <RecapPanel day={d} />
      </div>
      <DebugJson label="day (DayDto)" data={d} />
    </div>
  );
}

function Journal({ day }: { day: DayDto }) {
  const save = useSaveJournal(day.date);
  const [text, setText] = useState(day.journal);
  const [dirty, setDirty] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(day.journal);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Written on another device while nothing here is unsaved, queued or in flight: show that copy.
  useEffect(() => {
    if (dirty || save.isPending || timer.current !== undefined) return;
    if (day.journal === latest.current) return;
    latest.current = day.journal;
    setText(day.journal);
  }, [day.journal, dirty, save.isPending]);

  const onChange = (value: string) => {
    setText(value);
    latest.current = value;
    setDirty(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      // Only the newest text clears "Saving…"; an older save landing late doesn't.
      save.mutate(value, { onSuccess: () => latest.current === value && setDirty(false) });
    }, 800);
  };

  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <label htmlFor="journal" className="font-display text-xl uppercase tracking-wider">
          Journal
        </label>
        <span aria-live="polite" className="text-xs uppercase tracking-wider text-court-500">
          {save.isError ? "Not saved" : dirty ? "Saving…" : text ? "Saved" : ""}
        </span>
      </div>
      <textarea
        id="journal"
        value={text}
        rows={6}
        maxLength={MAX_DAY_JOURNAL}
        disabled={!day.editable}
        onChange={(e) => onChange(e.target.value)}
        placeholder="How did the day go? What did you work on, what got in the way, what went well?"
        className="w-full scroll-mt-16 rounded-xl border border-court-700 bg-court-900/70 p-4 leading-relaxed outline-none focus:border-neon"
      />
      <ErrorNote error={save.error} />
    </section>
  );
}

function Habits({ day, leaves }: { day: DayDto; leaves: RatedNodeDto[] }) {
  const names = new Map(leaves.map((n) => [n.id, n.name]));
  const buckets = useHabitBuckets().data ?? [];
  const [showOff, setShowOff] = useState(false);
  // Habits being quit have their own section.
  const habits = day.habits.filter((h) => !isCut(h.habit.config));
  const scheduled = habits.filter((h) => h.scheduled);
  // Off-schedule habits stay out of the way unless already logged (a bonus day).
  const logged = (h: DayHabitDto) => Boolean(h.entry || h.children?.some((c) => c.entry));
  const shown = habits.filter((h) => h.scheduled || logged(h));
  const off = habits.filter((h) => !h.scheduled && !logged(h));
  const done = scheduled.filter(isDayHabitDone);
  const groups = bucketHabits(shown, (h) => h.habit, buckets);
  const item = (h: DayHabitDto) => (
    <div key={`${day.date}-${h.habit.id}`} className={h.scheduled ? undefined : "opacity-80"}>
      <HabitItem item={h} day={day} names={names} />
    </div>
  );

  return (
    <section className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-xl uppercase tracking-wider">
          Habits{" "}
          {scheduled.length > 0 && (
            <span className="text-court-500 tabular-nums">
              {done.length}/{scheduled.length}
            </span>
          )}
        </h2>
        <Link to="/habits/manage" className="text-sm text-court-300 hover:text-neon">
          Manage habits →
        </Link>
      </div>
      {habits.length === 0 && (
        <p className="rounded-xl border border-dashed border-court-700 p-6 text-center text-court-500">
          No habits yet.{" "}
          <Link to="/habits/manage" className="text-neon hover:underline">
            Add one
          </Link>{" "}
          to log alongside your journal.
        </p>
      )}
      {habits.length > 0 && shown.length === 0 && (
        <p className="text-sm text-court-500">Nothing scheduled today.</p>
      )}
      {groups.map((g) => (
        <div key={g.bucket?.id ?? "none"} className="space-y-3">
          {(g.bucket || groups.length > 1) && (
            <p className="pt-1 text-xs uppercase tracking-wider text-court-300">
              {g.bucket?.name ?? "Other"}
            </p>
          )}
          {g.items.map(item)}
        </div>
      ))}
      {off.length > 0 && (
        <div className="space-y-3">
          <button
            type="button"
            aria-expanded={showOff}
            onClick={() => setShowOff((v) => !v)}
            className="text-sm text-court-500 hover:text-neon"
          >
            {showOff ? "Hide" : "Show"} {off.length} not scheduled today {showOff ? "▲" : "▼"}
          </button>
          {showOff && <div className="space-y-3 opacity-80">{off.map(item)}</div>}
        </div>
      )}
    </section>
  );
}

/** A habit row, or a group with its sub-habits indented below. */
function HabitItem(props: { item: DayHabitDto; day: DayDto; names: Map<string, string> }) {
  const { item } = props;
  if (item.habit.type !== "group") return <HabitRow {...props} />;
  const done = isDayHabitDone(item);
  return (
    <div
      id={`habit-${item.habit.id}`}
      className={`scroll-mt-16 space-y-3 rounded-xl border bg-court-900/40 p-4 ${done ? "border-neon/50" : "border-court-700"}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium">
          {item.habit.name}
          {done && <span className="ml-2 text-sm text-neon">✓ done</span>}
        </p>
        <span className="text-sm tabular-nums text-court-300">{groupProgress(item)}</span>
      </div>
      <div className="space-y-2 border-l border-court-700 pl-3">
        {(item.children ?? []).map((c) => (
          <HabitRow key={c.habit.id} {...props} item={c} />
        ))}
      </div>
    </div>
  );
}

function HabitRow({
  item,
  day,
  names,
}: {
  item: DayHabitDto;
  day: DayDto;
  names: Map<string, string>;
}) {
  const save = useSaveEntry(day.date, item.habit.id);
  const { habit, entry } = item;
  const done = isEntryDone(habit.type, habit.config, entry);
  const slipped = isSlip(habit.type, habit.config, entry);
  const wide = habit.type === "journal" || habit.type === "shorttext" || habit.type === "slider";

  return (
    <div
      id={`habit-${habit.id}`}
      className={`scroll-mt-16 rounded-xl border bg-court-900/70 p-4 transition ${slipped ? "border-flare/60" : done ? "border-neon/50" : "border-court-700"}`}
    >
      <div className={`flex gap-3 ${wide ? "flex-col" : "flex-wrap items-center justify-between"}`}>
        <div className="min-w-0">
          <p className="font-medium">
            {habit.name}
            <DebugId id={habit.id} />
            {isAvoid(habit.config) && (
              <span className="ml-2 rounded bg-flare/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-flare">
                Avoid
              </span>
            )}
          </p>
          {habit.links.length > 0 && (
            <p className="mt-0.5 flex flex-wrap gap-1.5">
              {habit.links.map((id) => (
                <NodeChip key={id} id={id} name={names.get(id)} />
              ))}
            </p>
          )}
        </div>
        <HabitEntryInput
          habit={habit}
          entry={entry}
          disabled={!day.editable}
          onSave={(value) => save.mutate(value)}
        />
      </div>
      {save.isError && (
        <div className="mt-2">
          <ErrorNote error={save.error} />
        </div>
      )}
    </div>
  );
}
