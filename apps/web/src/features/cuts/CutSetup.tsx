import { cleanText, MAX_CUTS } from "@rlo/shared";
import { useState } from "react";
import { useCuts } from "../../api/cuts";
import { usePreferences } from "../../api/preferences";
import { Button } from "../../components/Button";
import { useTalk } from "../../lib/talk";
import { CutForm } from "./CutForm";

/** Onboarding's introduction to quitting, next to the cap's (DESIGN.md §5.1). Always optional. */
export function CutSetup() {
  const talk = useTalk();
  const on = usePreferences().features.habits;
  const cuts = useCuts();
  const [open, setOpen] = useState(false);
  if (!on || !cuts.data) return null;
  const { today, cuts: list } = cuts.data;
  return (
    <section
      className="space-y-4 rounded-xl border border-court-700 bg-court-900/70 p-5"
      aria-label={talk.cuts}
    >
      <div>
        <h3 className="font-display text-xl uppercase tracking-wider">
          {talk.cuts}{" "}
          <span className="text-sm normal-case tracking-normal text-court-500">Optional</span>
        </h3>
        <p className="mt-1 text-sm text-court-300">
          Is there anything you want to quit completely? Track your clean days, the urges you get
          through and what sets them off.
        </p>
      </div>
      {list.length > 0 && (
        <ul className="divide-y divide-court-800">
          {list.map((c) => (
            <li key={c.id} className="flex justify-between gap-3 py-2">
              <span>{c.name}</span>
              <span className="text-court-500">{cleanText(c.streaks)}</span>
            </li>
          ))}
        </ul>
      )}
      {open ? (
        <CutForm today={today} onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
      ) : (
        list.length < MAX_CUTS && (
          <Button onClick={() => setOpen(true)}>{list.length ? "+ Another" : "Cut a habit"}</Button>
        )
      )}
    </section>
  );
}
