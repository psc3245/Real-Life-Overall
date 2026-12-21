import {
  CAP_STEP,
  capEntryText,
  limitText,
  MAX_CAP_AMOUNT,
  type CapHabitDto,
  type SalaryCapDto,
} from "@rlo/shared";
import { useEffect, useRef, useState } from "react";
import { useSaveCapEntry, useSetCapClear } from "../../api/salaryCap";
import { Button } from "../../components/Button";
import { ErrorNote } from "../onboarding/ErrorNote";

const DEBOUNCE_MS = 500;
const stepButton =
  "h-8 w-8 rounded-lg border border-court-700 text-court-100 hover:border-neon disabled:opacity-40";

/** What each capped habit used on a day, plus "Nothing today" when none of them did. */
export function CapEntries({ cap }: { cap: SalaryCapDto }) {
  const { day, habits, today } = cap;
  const clear = useSetCapClear(day.date);
  const spent = Object.keys(day.amounts).length > 0;
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-court-800">
        {habits.map((h) => (
          <CapEntryRow
            key={`${day.date}-${h.id}`}
            habit={h}
            date={day.date}
            saved={day.amounts[h.id] ?? 0}
            disabled={!day.editable}
          />
        ))}
      </ul>
      {!spent && (
        <Button
          aria-pressed={day.clear}
          disabled={!day.editable || clear.isPending}
          onClick={() => clear.mutate(!day.clear)}
          className={day.clear ? "border-neon bg-neon/10 text-neon" : ""}
        >
          {day.clear ? "✓ " : ""}
          {day.date === today ? "Nothing today" : "Nothing this day"}
        </Button>
      )}
      <ErrorNote error={clear.error} />
    </div>
  );
}

function CapEntryRow({
  habit: h,
  date,
  saved,
  disabled,
}: {
  habit: CapHabitDto;
  date: string;
  saved: number;
  disabled: boolean;
}) {
  const save = useSaveCapEntry(date, h.id);
  const [amount, setAmount] = useState(saved);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { mutate } = save;
  const flush = useRef(() => {});
  useEffect(() => {
    flush.current = () => {
      clearTimeout(timer.current);
      if (pending.current === null) return;
      const value = pending.current;
      pending.current = null;
      mutate(value);
    };
  }, [mutate]);
  // Leaving the page mid-tap still saves.
  useEffect(() => () => flush.current(), []);
  // Changed elsewhere (another device, a failed save) while nothing here is waiting to be sent.
  useEffect(() => {
    if (pending.current === null && !save.isPending) setAmount(saved);
  }, [saved, save.isPending]);

  const change = (next: number) => {
    const value = Math.min(MAX_CAP_AMOUNT[h.kind], Math.max(0, Math.round(next) || 0));
    setAmount(value);
    pending.current = value;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush.current(), DEBOUNCE_MS);
  };
  // From the pending amount, so taps faster than a render all count.
  const step = (by: 1 | -1) => change((pending.current ?? amount) + by * CAP_STEP[h.kind]);

  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate">{h.name}</span>
        <span className="block text-xs tabular-nums text-court-500">
          {capEntryText(h, amount)}
          {/* What's being tapped in counts before it's saved. */}
          {h.limit && ` · ${limitText(h, h.limit.used + amount - saved)}`}
        </span>
      </span>
      {h.kind === "check" ? (
        <button
          type="button"
          aria-pressed={amount > 0}
          aria-label={h.name}
          disabled={disabled}
          onClick={() => change(amount > 0 ? 0 : 1)}
          className={`rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40 ${amount > 0 ? "border-neon bg-neon/10 text-neon" : "border-court-700 text-court-300 hover:border-neon"}`}
        >
          {amount > 0 ? "Yes" : "No"}
        </button>
      ) : (
        <span className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={`Less ${h.name}`}
            disabled={disabled || amount === 0}
            onClick={() => step(-1)}
            className={stepButton}
          >
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_CAP_AMOUNT[h.kind]}
            aria-label={`${h.name}, ${h.kind === "time" ? "minutes" : (h.unit ?? "times")}`}
            value={amount === 0 ? "" : amount}
            placeholder="0"
            disabled={disabled}
            onChange={(e) => change(Number(e.target.value))}
            className="w-16 rounded-lg border border-court-700 bg-court-950 px-2 py-1.5 text-center text-sm tabular-nums outline-none focus:border-neon"
          />
          {h.kind === "time" && <span className="text-xs text-court-500">min</span>}
          <button
            type="button"
            aria-label={`More ${h.name}`}
            disabled={disabled}
            onClick={() => step(1)}
            className={stepButton}
          >
            +
          </button>
        </span>
      )}
      {save.isError && (
        <span className="w-full">
          <ErrorNote error={save.error} />
        </span>
      )}
    </li>
  );
}
