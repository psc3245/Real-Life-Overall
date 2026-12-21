import { useState } from "react";
import { usePreferences } from "../../api/preferences";
import { useSalaryCap } from "../../api/salaryCap";
import { Button } from "../../components/Button";
import { useTalk } from "../../lib/talk";
import { CapEditor } from "./CapEditor";

/**
 * Onboarding's introduction to the cap (DESIGN.md §5.1), an optional part of the weights step.
 * Changes save as they're made, apart from the weights.
 */
export function CapSetup() {
  const talk = useTalk();
  const on = usePreferences().features.habits;
  const cap = useSalaryCap();
  const [open, setOpen] = useState(false);
  if (!on || !cap.data) return null;
  const started = cap.data.habits.length > 0;
  return (
    <section
      className="space-y-4 rounded-xl border border-court-700 bg-court-900/70 p-5"
      aria-label={talk.salaryCap}
    >
      <div>
        <h3 className="font-display text-xl uppercase tracking-wider">
          {talk.salaryCap}{" "}
          <span className="text-sm normal-case tracking-normal text-court-500">Optional</span>
        </h3>
        <p className="mt-1 text-sm text-court-300">
          You've set what matters most. Is there anything you'd like less of? Give each bad habit a
          price and set a weekly limit for all of them together. Staying under it is fine, and going
          over doesn't lower your rating by itself.
        </p>
      </div>
      {started || open ? (
        <CapEditor cap={cap.data} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setOpen(true)}>Set it up</Button>
          <span className="text-sm text-court-500">Or do it any time from Habits.</span>
        </div>
      )}
    </section>
  );
}
