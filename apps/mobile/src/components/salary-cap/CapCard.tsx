import { View } from "react-native";
import { useSalaryCap } from "@/api/salaryCap";
import { useTalk } from "@/lib/talk";
import { space } from "@/lib/theme";
import { Card, ErrorNote, Label, Muted, Section, TextLink } from "../ui";
import { CapEntries } from "./CapEntries";
import { CapMeter } from "./CapMeter";

const HABITS = { pathname: "/habits", params: { view: "habits" } } as const;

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
    <Section title={talk.salaryCap} action={{ label: "This week →", href: HABITS }}>
      <CapMeter week={week} />
      {missing > 0 && (
        <Muted>
          {missing} {missing === 1 ? "day" : "days"} this week not reported
        </Muted>
      )}
      <CapEntries cap={cap.data} />
    </Section>
  );
}

/** The day log's section: what a day used, today or in the backfill window. */
export function DayCap({ date }: { date: string }) {
  const talk = useTalk();
  const cap = useSalaryCap(date);
  if (cap.isError) return <ErrorNote error={cap.error} />;
  if (!cap.data?.habits.length) return null;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Label>{talk.salaryCap}</Label>
        <TextLink href={HABITS}>Change it →</TextLink>
      </View>
      <Card style={{ gap: space.md }}>
        <CapMeter week={cap.data.week} />
        <CapEntries cap={cap.data} />
      </Card>
    </View>
  );
}
