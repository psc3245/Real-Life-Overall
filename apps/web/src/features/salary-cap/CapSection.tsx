import { capStreakText, formatPoints, type SalaryCapDto } from "@rlo/shared";
import { useState } from "react";
import { useSalaryCap } from "../../api/salaryCap";
import { Button } from "../../components/Button";
import { shortDate } from "../../lib/format";
import { useTalk } from "../../lib/talk";
import { useHashScroll } from "../../components/useHashScroll";
import { ErrorNote } from "../onboarding/ErrorNote";
import { CapEditor } from "./CapEditor";
import { CapLimits } from "./CapLimits";
import { CapDays, CapMeter } from "./CapMeter";

const RESULT: Record<SalaryCapDto["history"][number]["result"], string> = {
  open: "",
  under: "Under",
  over: "Over",
  neutral: "Doesn't count",
};

/** The habits page's bad-habits section: this week, the streak, past weeks and the settings. */
export function CapSection() {
  const talk = useTalk();
  const cap = useSalaryCap();
  const [open, setOpen] = useState(false);
  useHashScroll(cap.isSuccess);
  if (cap.isError) return <ErrorNote error={cap.error} />;
  if (!cap.data) return null;
  const { habits, week, streak, history, today } = cap.data;
  const inUse = habits.length > 0 || cap.data.cap !== null;

  return (
    <section id="salary-cap" className="scroll-mt-16 space-y-3" aria-label={talk.salaryCap}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="flex flex-wrap items-baseline gap-x-3 font-display text-xl uppercase tracking-wider">
          {talk.salaryCap}
          <span className="text-sm normal-case tracking-normal text-court-500">
            A weekly budget for bad habits
          </span>
        </h2>
        {inUse && (
          <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? "Done" : "Change it"}
          </Button>
        )}
      </div>
      {!inUse && !open && (
        <div className="space-y-3 rounded-xl border border-dashed border-court-700 p-5">
          <p className="text-sm text-court-300">
            For things you want less of, not none of. Give each one a price, set a weekly limit, and
            spend it however you like. It starts fresh every week.
          </p>
          <Button onClick={() => setOpen(true)}>Set it up</Button>
        </div>
      )}
      {(inUse || open) && (
        <div className="space-y-4 rounded-xl border border-court-700 bg-court-900/70 p-5">
          {inUse && (
            <>
              <CapMeter week={week} />
              <CapDays week={week} today={today} />
              <p className="text-sm text-court-300">{capStreakText(streak)}</p>
            </>
          )}
          {open ? <CapEditor cap={cap.data} /> : <CapLimits habits={habits} />}
          {!open && history.length > 0 && (
            <ul className="divide-y divide-court-800 border-t border-court-800 text-sm">
              {history.map((w) => (
                <li key={w.start} className="flex justify-between gap-3 py-1.5">
                  <span className="text-court-300">
                    {shortDate(w.start)} – {shortDate(w.end)}
                  </span>
                  <span className="tabular-nums">
                    {formatPoints(w.total)}/{w.cap}{" "}
                    <span className="text-court-500">{RESULT[w.result]}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
