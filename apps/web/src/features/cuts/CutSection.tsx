import { MAX_CUTS } from "@rlo/shared";
import { useState } from "react";
import { useCuts } from "../../api/cuts";
import { Button } from "../../components/Button";
import { useHashScroll } from "../../components/useHashScroll";
import { useTalk } from "../../lib/talk";
import { ErrorNote } from "../onboarding/ErrorNote";
import { CutActions } from "./CutActions";
import { CutSummary } from "./CutCard";
import { CutForm } from "./CutForm";

/** The habits page's list of habits being quit. */
export function CutSection() {
  const talk = useTalk();
  const cuts = useCuts();
  const [adding, setAdding] = useState(false);
  useHashScroll(cuts.isSuccess);
  if (cuts.isError) return <ErrorNote error={cuts.error} />;
  if (!cuts.data) return null;
  const { today, date, editable, cuts: list } = cuts.data;
  return (
    <section id="cuts" className="scroll-mt-16 space-y-3" aria-label={talk.cuts}>
      <h2 className="flex flex-wrap items-baseline gap-x-3 font-display text-xl uppercase tracking-wider">
        {talk.cuts}
        <span className="text-sm normal-case tracking-normal text-court-500">
          Bad habits you're quitting
        </span>
      </h2>
      {list.length === 0 && !adding && (
        <p className="rounded-xl border border-dashed border-court-700 p-5 text-sm text-court-300">
          For things you want none of. Write down why, log the urges you get through, and see what
          sets them off. A slip never erases your clean days.
        </p>
      )}
      <ul className="grid gap-4 lg:grid-cols-2">
        {list.map((c) => (
          <li
            key={c.id}
            className="space-y-3 rounded-xl border border-court-700 bg-court-900/70 p-4"
          >
            <CutSummary cut={c} />
            <CutActions cut={c} date={date} today={today} editable={editable} />
          </li>
        ))}
      </ul>
      {adding ? (
        <CutForm today={today} onDone={() => setAdding(false)} onCancel={() => setAdding(false)} />
      ) : (
        list.length < MAX_CUTS && <Button onClick={() => setAdding(true)}>+ Cut a habit</Button>
      )}
    </section>
  );
}
