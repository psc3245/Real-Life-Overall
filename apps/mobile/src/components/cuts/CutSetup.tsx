import { cleanText, MAX_CUTS } from "@rlo/shared";
import { useState } from "react";
import { View } from "react-native";
import { useCuts } from "@/api/cuts";
import { usePreferences } from "@/api/preferences";
import { useTalk } from "@/lib/talk";
import { Body, Button, Muted, Section } from "../ui";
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
    <Section title={talk.cuts}>
      <Muted>
        Optional. Is there anything you want to quit completely? Track your clean days, the urges
        you get through and what sets them off.
      </Muted>
      {list.map((c) => (
        <View key={c.id} style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Body>{c.name}</Body>
          <Muted>{cleanText(c.streaks)}</Muted>
        </View>
      ))}
      {open ? (
        <CutForm today={today} onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
      ) : (
        list.length < MAX_CUTS && (
          <Button
            title={list.length ? "+ Another" : "Cut a habit"}
            variant="ghost"
            onPress={() => setOpen(true)}
          />
        )
      )}
    </Section>
  );
}
