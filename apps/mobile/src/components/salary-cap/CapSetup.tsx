import { useState } from "react";
import { usePreferences } from "@/api/preferences";
import { useSalaryCap } from "@/api/salaryCap";
import { useTalk } from "@/lib/talk";
import { colors } from "@/lib/theme";
import { Button, Muted, Section } from "../ui";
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
  return (
    <Section title={talk.salaryCap}>
      <Muted>
        Optional. You&apos;ve set what matters most. Is there anything you&apos;d like less of? Give
        each bad habit a price and set a weekly limit for all of them together. Staying under it is
        fine, and going over doesn&apos;t lower your rating by itself.
      </Muted>
      {cap.data.habits.length > 0 || open ? (
        <CapEditor cap={cap.data} />
      ) : (
        <>
          <Button title="Set it up" variant="ghost" onPress={() => setOpen(true)} />
          <Muted style={{ color: colors.court500 }}>Or do it any time from Habits.</Muted>
        </>
      )}
    </Section>
  );
}
