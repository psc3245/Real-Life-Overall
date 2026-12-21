import { cleanText, cleanTotalText, type CutDto, type CutsDto } from "@rlo/shared";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useCuts } from "@/api/cuts";
import { useTalk } from "@/lib/talk";
import { colors, fonts, space } from "@/lib/theme";
import { Body, Card, ErrorNote, Label, Muted, Section } from "../ui";
import { CutActions } from "./CutActions";

/** A cut habit's name, days clean, and what the day holds so far. Opens its page. */
export function CutSummary({ cut }: { cut: CutDto }) {
  const talk = useTalk();
  const blocks = cut.day.events.filter((e) => e.kind === "block").length;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: "/cuts/[id]", params: { id: cut.id } })}
    >
      <View style={styles.head}>
        <Body style={styles.name}>{cut.name}</Body>
        <Text style={styles.clean}>{cleanText(cut.streaks)} ›</Text>
      </View>
      <Muted style={{ fontSize: 13 }}>
        {[
          cleanTotalText(cut.streaks),
          cut.day.slipped && "Slip logged",
          blocks > 0 && `${talk.blocks.toLowerCase()}: ${blocks}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Muted>
    </Pressable>
  );
}

function CutList({ data }: { data: CutsDto }) {
  return (
    <View style={{ gap: space.lg }}>
      {data.cuts
        .filter((c) => c.day.started)
        .map((c) => (
          <View key={c.id} style={{ gap: space.md }}>
            <CutSummary cut={c} />
            <CutActions cut={c} date={data.date} today={data.today} editable={data.editable} />
          </View>
        ))}
    </View>
  );
}

/** Today's widget. Hidden until something is cut. */
export function CutCard() {
  const talk = useTalk();
  const cuts = useCuts();
  if (!cuts.data?.cuts.length) return null;
  return (
    <Section title={talk.cuts}>
      <CutList data={cuts.data} />
    </Section>
  );
}

/** The day log's section, for today or a day in the backfill window. */
export function DayCuts({ date }: { date: string }) {
  const talk = useTalk();
  const cuts = useCuts(date);
  if (cuts.isError) return <ErrorNote error={cuts.error} />;
  if (!cuts.data?.cuts.some((c) => c.day.started)) return null;
  return (
    <View style={{ gap: space.md }}>
      <Label>{talk.cuts}</Label>
      <Card>
        <CutList key={date} data={cuts.data} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: space.md,
  },
  name: { fontWeight: "600", flexShrink: 1 },
  clean: { color: colors.court100, fontFamily: fonts.display, fontSize: 17 },
});
