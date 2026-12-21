import { capStreakText, formatPoints, type SalaryCapDto } from "@rlo/shared";
import { useState } from "react";
import { View } from "react-native";
import { useSalaryCap } from "@/api/salaryCap";
import { shortDate } from "@/lib/format";
import { useTalk } from "@/lib/talk";
import { space } from "@/lib/theme";
import { Button, ErrorNote, Muted, Section } from "../ui";
import { CapEditor } from "./CapEditor";
import { CapLimits } from "./CapLimits";
import { CapDays, CapMeter } from "./CapMeter";

const RESULT: Record<SalaryCapDto["history"][number]["result"], string> = {
  open: "",
  under: "Under",
  over: "Over",
  neutral: "Doesn't count",
};

/** The habits view's bad-habits section: this week, the streak, past weeks and the settings. */
export function CapSection() {
  const talk = useTalk();
  const cap = useSalaryCap();
  const [open, setOpen] = useState(false);
  if (cap.isError) return <ErrorNote error={cap.error} onRetry={() => void cap.refetch()} />;
  if (!cap.data) return null;
  const { habits, week, streak, history, today } = cap.data;
  const inUse = habits.length > 0 || cap.data.cap !== null;

  return (
    <Section title={talk.salaryCap}>
      <Muted>
        {inUse
          ? "A weekly budget for bad habits."
          : "For things you want less of, not none of. Give each one a price, set a weekly limit, " +
            "and spend it however you like. It starts fresh every week."}
      </Muted>
      {inUse && (
        <>
          <CapMeter week={week} />
          <CapDays week={week} today={today} />
          <Muted>{capStreakText(streak)}</Muted>
        </>
      )}
      {open ? <CapEditor cap={cap.data} /> : <CapLimits habits={habits} />}
      {!open &&
        history.map((w) => (
          <View key={w.start} style={{ flexDirection: "row", gap: space.md }}>
            <Muted style={{ flex: 1 }}>
              {shortDate(w.start)} – {shortDate(w.end)}
            </Muted>
            <Muted>
              {formatPoints(w.total)}/{w.cap} {RESULT[w.result]}
            </Muted>
          </View>
        ))}
      <Button
        title={open ? "Done" : inUse ? "Change it" : "Set it up"}
        variant="ghost"
        onPress={() => setOpen((v) => !v)}
      />
    </Section>
  );
}
