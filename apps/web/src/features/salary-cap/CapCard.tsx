import { Link } from "react-router";
import { useSalaryCap } from "../../api/salaryCap";
import { useTalk } from "../../lib/talk";
import { ErrorNote } from "../onboarding/ErrorNote";
import { CapEntries } from "./CapEntries";
import { CapMeter } from "./CapMeter";

/** Today's widget: room left this week, and quick logging. Hidden until the cap is in use. */
export function CapCard() {
  const talk = useTalk();
  const cap = useSalaryCap();
  if (!cap.data?.habits.length) return null;
  const { week, today } = cap.data;
  const missing = week.days.filter(
    (d) => !d.reported && !d.paused && !d.future && d.date !== today,
  ).length;
  return (
    <section className="space-y-3 rounded-xl border border-court-700 bg-court-900/70 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl uppercase tracking-wider">{talk.salaryCap}</h2>
        <Link to="/habits#salary-cap" className="text-sm text-court-300 hover:text-neon">
          This week →
        </Link>
      </div>
      <CapMeter week={week} />
      {missing > 0 && (
        <p className="text-sm text-court-500">
          {missing} {missing === 1 ? "day" : "days"} this week not reported
        </p>
      )}
      <CapEntries cap={cap.data} />
    </section>
  );
}

/** The day log's section: what a day used, today or in the backfill window. */
export function DayCap({ date }: { date: string }) {
  const talk = useTalk();
  const cap = useSalaryCap(date);
  if (cap.isError) return <ErrorNote error={cap.error} />;
  if (!cap.data?.habits.length) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-xl uppercase tracking-wider">{talk.salaryCap}</h2>
        <Link to="/habits#salary-cap" className="text-sm text-court-300 hover:text-neon">
          Change it →
        </Link>
      </div>
      <div className="space-y-3 rounded-xl border border-court-700 bg-court-900/70 p-4">
        <CapMeter week={cap.data.week} />
        <CapEntries cap={cap.data} />
      </div>
    </section>
  );
}
