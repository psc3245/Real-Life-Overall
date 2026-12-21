import {
  cleanTotalText,
  CUT_TRIGGERS,
  MAX_CUT_NOTE,
  MAX_CUT_TRIGGER,
  parseTimeOfDay,
  timeInputValue,
  type CutDto,
  type CutEventDto,
  type CutEventKind,
} from "@rlo/shared";
import { useState } from "react";
import { Link } from "react-router";
import { useLogCutEvent, useRemoveCutEvent, useUpdateCutEvent } from "../../api/cuts";
import { Button } from "../../components/Button";
import { compactFieldClass } from "../../components/form";
import { useTalk } from "../../lib/talk";
import { ErrorNote } from "../onboarding/ErrorNote";

/** One tap logs an urge resisted or a slip; the details after that are optional. */
export function CutActions({
  cut,
  date,
  today,
  editable,
}: {
  cut: CutDto;
  date: string;
  today: string;
  editable: boolean;
}) {
  const talk = useTalk();
  const log = useLogCutEvent(cut.id);
  const [event, setEvent] = useState<CutEventDto | null>(null);
  if (!cut.day.started) return null;

  const add = (kind: CutEventKind) => {
    const now = new Date();
    // "Now" only means something on the day itself.
    const minutes = date === today ? now.getHours() * 60 + now.getMinutes() : null;
    log.mutate(
      { kind, date, minutes },
      {
        onSuccess: ({ eventId }) =>
          setEvent({ id: eventId, kind, date, minutes, trigger: null, note: null }),
      },
    );
  };

  return (
    <div className="space-y-3">
      {event ? (
        <CutEventForm key={event.id} cut={cut} event={event} fresh onDone={() => setEvent(null)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button disabled={!editable || log.isPending} onClick={() => add("block")}>
            {talk.blockAction}
          </Button>
          <Button
            variant="danger"
            disabled={!editable || log.isPending}
            onClick={() => add("slip")}
            aria-label={`I slipped: ${cut.name}`}
          >
            I slipped
          </Button>
        </div>
      )}
      <ErrorNote error={log.error} />
    </div>
  );
}

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-sm ${on ? "border-neon bg-neon/10 text-neon" : "border-court-700 text-court-300 hover:border-neon"}`;

/** What set it off, when, and a note. Everything is optional and saves as it's entered. */
export function CutEventForm({
  cut,
  event,
  fresh = false,
  onDone,
}: {
  cut: CutDto;
  event: CutEventDto;
  /** Just logged: show the reason, the replacement and Undo. */
  fresh?: boolean;
  onDone: () => void;
}) {
  const save = useUpdateCutEvent(event.id);
  const remove = useRemoveCutEvent();
  const [trigger, setTrigger] = useState(event.trigger ?? "");
  const [note, setNote] = useState(event.note ?? "");
  const [time, setTime] = useState(event.minutes === null ? "" : timeInputValue(event.minutes));
  const preset = CUT_TRIGGERS.includes(trigger);
  const [other, setOther] = useState(preset ? "" : trigger);

  const pick = (value: string) => {
    if (value === trigger) return;
    setTrigger(value);
    save.mutate({ trigger: value || null });
  };
  const total = cleanTotalText(cut.streaks);

  return (
    <div className="space-y-3 rounded-lg border border-court-700 bg-court-950/60 p-4">
      {fresh && (
        <>
          <p>
            {event.kind === "block"
              ? "Logged. You got through that one."
              : `Logged. It's one day${total ? `: ${total} in all` : ""}.`}
          </p>
          {cut.reason && (
            <p className="border-l-2 border-neon pl-3 text-court-300">
              <span className="block text-xs uppercase tracking-wider text-court-500">
                Why you're quitting
              </span>
              {cut.reason}
            </p>
          )}
          {cut.replacement && (
            <Link to="/log#habits" className="inline-block text-sm text-neon hover:underline">
              Do this instead: {cut.replacement.name} →
            </Link>
          )}
        </>
      )}
      <fieldset>
        <legend className="mb-2 text-xs uppercase tracking-wider text-court-300">
          What set it off? <span className="normal-case text-court-500">Optional</span>
        </legend>
        <div className="flex flex-wrap items-center gap-2">
          {CUT_TRIGGERS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={trigger === t}
              onClick={() => {
                setOther("");
                pick(trigger === t ? "" : t);
              }}
              className={chip(trigger === t)}
            >
              {t}
            </button>
          ))}
          <input
            aria-label="Something else"
            placeholder="Something else"
            value={other}
            maxLength={MAX_CUT_TRIGGER}
            onChange={(e) => setOther(e.target.value)}
            onBlur={() => {
              const value = other.trim();
              if (value || !preset) pick(value);
            }}
            className={`${compactFieldClass} w-40`}
          />
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <label className="text-xs uppercase tracking-wider text-court-300">
          Time
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            onBlur={() => {
              const minutes = time ? parseTimeOfDay(time) : null;
              if (minutes !== event.minutes) save.mutate({ minutes });
            }}
            className={`${compactFieldClass} mt-1 block`}
          />
        </label>
        <label className="min-w-48 flex-1 text-xs uppercase tracking-wider text-court-300">
          Note
          <input
            value={note}
            maxLength={MAX_CUT_NOTE}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note.trim() !== (event.note ?? "") && save.mutate({ note })}
            className={`${compactFieldClass} mt-1 block w-full normal-case tracking-normal`}
          />
        </label>
      </div>
      <ErrorNote error={save.error ?? remove.error} />
      <div className="flex gap-2">
        <Button onClick={onDone}>Done</Button>
        <Button
          variant="ghost"
          disabled={remove.isPending}
          onClick={() => remove.mutate(event.id, { onSuccess: onDone })}
        >
          {fresh ? "Undo" : "Remove"}
        </Button>
      </div>
    </div>
  );
}
