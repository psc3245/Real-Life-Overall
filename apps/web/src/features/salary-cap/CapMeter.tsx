import { capRoom, formatPoints, WEEKDAY_LETTERS, dayOfWeek, type CapWeekDto } from "@rlo/shared";
import { shortDate } from "../../lib/format";
import { useTalk } from "../../lib/talk";

const TONE = {
  under: { bar: "bg-neon", text: "text-neon" },
  over: { bar: "bg-amber-400", text: "text-amber-400" },
  tax: { bar: "bg-flare", text: "text-flare" },
} as const;

/** The week's total against the cap: how much room is left, or how far over. */
export function CapMeter({ week }: { week: CapWeekDto }) {
  const talk = useTalk();
  const { cap, total, status } = week;
  if (cap === null || status === null) {
    return <p className="font-display text-3xl tabular-nums">{formatPoints(total)} points</p>;
  }
  const tone = TONE[status];
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-display text-3xl tabular-nums">
          {formatPoints(total)}
          <span className="text-court-500">/{cap}</span>
        </span>
        <span className={`text-sm ${tone.text}`}>
          {status === "tax" && `${talk.luxuryTax} · `}
          {capRoom(total, cap)}
        </span>
      </p>
      <div
        className="h-1.5 rounded-full bg-court-700"
        role="meter"
        aria-label={`${talk.salaryCap} used this week`}
        aria-valuemin={0}
        aria-valuemax={cap}
        aria-valuenow={Math.min(total, cap)}
        aria-valuetext={`${formatPoints(total)} of ${cap} points, ${capRoom(total, cap)}`}
      >
        <div
          className={`h-full rounded-full ${tone.bar}`}
          style={{ width: `${Math.min(100, (100 * total) / cap)}%` }}
        />
      </div>
    </div>
  );
}

/** Each day of the week: its points, a check when clear, a "?" when nothing was reported. */
export function CapDays({ week, today }: { week: CapWeekDto; today: string }) {
  return (
    <ul className="grid grid-cols-7 gap-1.5" aria-label="Days this week">
      {week.days.map((d) => {
        const missing = !d.reported && !d.paused && !d.future && d.date !== today;
        const state = d.paused
          ? "paused"
          : d.points > 0
            ? `${formatPoints(d.points)} points`
            : d.reported
              ? "nothing used"
              : missing
                ? "not reported"
                : "nothing yet";
        return (
          <li
            key={d.date}
            title={`${shortDate(d.date)}: ${state}`}
            aria-label={`${shortDate(d.date)}: ${state}`}
            className={`rounded-lg border py-1 text-center text-xs ${
              d.date === today
                ? "border-neon"
                : missing
                  ? "border-dashed border-court-500"
                  : "border-court-700"
            } ${d.future ? "opacity-40" : ""}`}
          >
            <span className="block text-court-500">{WEEKDAY_LETTERS[dayOfWeek(d.date)]}</span>
            <span className="tabular-nums">
              {d.paused
                ? "–"
                : d.points > 0
                  ? formatPoints(d.points)
                  : d.reported
                    ? "✓"
                    : missing
                      ? "?"
                      : "·"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
