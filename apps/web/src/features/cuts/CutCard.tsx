import { cleanText, cleanTotalText, type CutDto, type CutsDto } from "@rlo/shared";
import { Link } from "react-router";
import { useCuts } from "../../api/cuts";
import { useTalk } from "../../lib/talk";
import { ErrorNote } from "../onboarding/ErrorNote";
import { CutActions } from "./CutActions";

/** A cut habit's name, days clean, and what the day holds so far. */
export function CutSummary({ cut }: { cut: CutDto }) {
  const talk = useTalk();
  const blocks = cut.day.events.filter((e) => e.kind === "block").length;
  const total = cleanTotalText(cut.streaks);
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Link to={`/habits/cuts/${cut.id}`} className="font-medium hover:text-neon">
          {cut.name}
        </Link>
        <span className="font-display text-lg tabular-nums">{cleanText(cut.streaks)}</span>
      </p>
      <p className="text-xs text-court-500">
        {[
          total,
          cut.day.slipped && "Slip logged",
          blocks > 0 && `${talk.blocks.toLowerCase()}: ${blocks}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );
}

function CutList({ data }: { data: CutsDto }) {
  return (
    <ul className="divide-y divide-court-800">
      {data.cuts
        .filter((c) => c.day.started)
        .map((c) => (
          <li key={c.id} className="space-y-3 py-3 first:pt-0 last:pb-0">
            <CutSummary cut={c} />
            <CutActions cut={c} date={data.date} today={data.today} editable={data.editable} />
          </li>
        ))}
    </ul>
  );
}

/** Today's widget. Hidden until something is cut. */
export function CutCard() {
  const talk = useTalk();
  const cuts = useCuts();
  if (!cuts.data?.cuts.length) return null;
  return (
    <section className="space-y-3 rounded-xl border border-court-700 bg-court-900/70 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl uppercase tracking-wider">{talk.cuts}</h2>
        <Link to="/habits#cuts" className="text-sm text-court-300 hover:text-neon">
          All →
        </Link>
      </div>
      <CutList data={cuts.data} />
    </section>
  );
}

/** The day log's section, for today or a day in the backfill window. */
export function DayCuts({ date }: { date: string }) {
  const talk = useTalk();
  const cuts = useCuts(date);
  if (cuts.isError) return <ErrorNote error={cuts.error} />;
  if (!cuts.data?.cuts.some((c) => c.day.started)) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-display text-xl uppercase tracking-wider">{talk.cuts}</h2>
      <div className="rounded-xl border border-court-700 bg-court-900/70 p-4">
        <CutList key={date} data={cuts.data} />
      </div>
    </section>
  );
}
