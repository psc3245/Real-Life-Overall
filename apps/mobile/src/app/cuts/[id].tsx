import { CUT_MILESTONES, cutEventText, isEditableDate, type CutDetailDto } from "@rlo/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useCut, useStopCut } from "@/api/cuts";
import { useSalaryCap } from "@/api/salaryCap";
import { CutActions, CutEventForm, SafetyNote } from "@/components/cuts/CutActions";
import { CutForm } from "@/components/cuts/CutForm";
import { CapHabitForm } from "@/components/salary-cap/CapEditor";
import { PhaseList } from "@/components/salary-cap/PhaseList";
import { StatGrid, StatTile } from "@/components/StatTile";
import { Body, Button, ErrorNote, Loading, Muted, Screen, Section } from "@/components/ui";
import { shortDate } from "@/lib/format";
import { useTalk } from "@/lib/talk";
import { colors, space } from "@/lib/theme";

/** Log rows shown before "Show all". */
const FIRST_ROWS = 20;

/** One habit being quit: why, how it's going, and what makes it hard. */
export default function CutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cut = useCut(id);
  if (cut.isPending) return <Loading />;
  if (cut.isError) {
    return (
      <Screen>
        <ErrorNote error={cut.error} onRetry={() => void cut.refetch()} />
      </Screen>
    );
  }
  return <CutDetail key={id} cut={cut.data} onRefresh={cut.refetch} />;
}

function CutDetail({ cut, onRefresh }: { cut: CutDetailDto; onRefresh: () => Promise<unknown> }) {
  const talk = useTalk();
  const stop = useStopCut(cut.id);
  const cap = useSalaryCap();
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const { streaks } = cut;
  const confirmStop = () =>
    Alert.alert(`Stop tracking ${cut.name}?`, "History is kept.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Stop tracking",
        style: "destructive",
        onPress: () => stop.mutate(undefined, { onSuccess: () => router.back() }),
      },
    ]);

  return (
    <Screen
      eyebrow={talk.cuts}
      title={cut.name}
      subtitle={`Quit on ${shortDate(cut.startsOn)}, ${cut.startsOn.slice(0, 4)}`}
      onRefresh={onRefresh}
    >
      {editing ? (
        <CutForm
          cut={cut}
          today={cut.today}
          onDone={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          {cut.reason ? (
            <View style={styles.reason}>
              <Body style={{ fontSize: 18, lineHeight: 25 }}>{cut.reason}</Body>
            </View>
          ) : null}
          {cut.note && <SafetyNote text={cut.note} />}
        </>
      )}

      <StatGrid>
        <StatTile label="Days clean now" value={streaks.current} />
        <StatTile label="Longest streak" value={streaks.best} />
        <StatTile label="Clean days in all" value={`${streaks.clean}/${streaks.total}`} />
        <StatTile label={talk.blocks} value={cut.blocks} />
      </StatGrid>

      <View style={styles.wrap}>
        {CUT_MILESTONES.map((m) => {
          const reached = streaks.best >= m.days;
          return (
            <View
              key={m.days}
              accessible
              accessibilityLabel={`${m.label}, ${reached ? "reached" : "not reached yet"}`}
              style={[styles.milestone, reached && styles.reached]}
            >
              <Text style={{ color: reached ? colors.neon : colors.court300, fontSize: 14 }}>
                {reached ? "✓ " : ""}
                {m.label}
              </Text>
            </View>
          );
        })}
      </View>

      <Section title="Today">
        {cut.day.slipped && <Muted>A slip is logged today.</Muted>}
        <CutActions cut={cut} date={cut.today} today={cut.today} editable />
      </Section>

      {(cut.triggers.length > 0 || cut.pattern) && (
        <Section title="What sets it off">
          {cut.pattern && <Body>{cut.pattern}.</Body>}
          {cut.triggers.map((t) => (
            <View key={t.trigger} style={styles.row}>
              <Body style={{ flex: 1 }}>{t.trigger}</Body>
              <Muted>
                {talk.blocks.toLowerCase()}: {t.blocks} · slips: {t.slips}
              </Muted>
            </View>
          ))}
        </Section>
      )}

      <CutLog cut={cut} />
      <PhaseList phases={cut.before} />

      <ErrorNote error={stop.error} />
      {!editing && <Button title="Edit" variant="ghost" onPress={() => setEditing(true)} />}
      {cap.data &&
        (moving ? (
          <View style={{ gap: space.md }}>
            <Muted>
              For when some is fine again, within a weekly budget. This page&apos;s history is kept.
            </Muted>
            <CapHabitForm
              cut={cut}
              needsCap={cap.data.cap === null}
              onDone={() => setMoving(false)}
              onMoved={() => router.back()}
            />
          </View>
        ) : (
          <Button
            title={`Move to ${talk.salaryCap}`}
            variant="ghost"
            onPress={() => setMoving(true)}
          />
        ))}
      <Button title="Stop tracking" variant="danger" busy={stop.isPending} onPress={confirmStop} />
    </Screen>
  );
}

function CutLog({ cut }: { cut: CutDetailDto }) {
  const talk = useTalk();
  const [editing, setEditing] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const rows = [
    ...cut.events.map((event) => ({ key: event.id, date: event.date, event })),
    ...cut.otherSlips.map((date) => ({ key: date, date, event: null })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  if (!rows.length) return null;
  return (
    <Section title="Log">
      {(all ? rows : rows.slice(0, FIRST_ROWS)).map(({ key, date, event }) => {
        if (event && editing === key) {
          return <CutEventForm key={key} cut={cut} event={event} onDone={() => setEditing(null)} />;
        }
        const block = event?.kind === "block";
        const text = event ? cutEventText(event) : "";
        return (
          <View key={key} style={styles.row}>
            <Muted style={{ width: 56 }}>{shortDate(date)}</Muted>
            <View style={{ flex: 1 }}>
              <Muted style={{ color: block ? colors.neon : colors.flare }}>
                {block ? talk.blockAction : "Slip"}
              </Muted>
              {text ? <Muted>{text}</Muted> : null}
            </View>
            {event && isEditableDate(date, cut.today) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Edit ${block ? talk.blockAction : "slip"}, ${shortDate(date)}`}
                hitSlop={8}
                onPress={() => setEditing(key)}
              >
                <Muted style={{ color: colors.neon }}>Edit</Muted>
              </Pressable>
            )}
          </View>
        );
      })}
      {!all && rows.length > FIRST_ROWS && (
        <Button title={`Show all ${rows.length}`} variant="ghost" onPress={() => setAll(true)} />
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  reason: { borderLeftWidth: 2, borderLeftColor: colors.neon, paddingLeft: space.md },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  milestone: {
    borderWidth: 1,
    borderColor: colors.court700,
    borderRadius: 999,
    paddingHorizontal: space.md,
    paddingVertical: 6,
  },
  reached: { borderColor: colors.neon, backgroundColor: "rgba(60,242,200,0.12)" },
  row: { flexDirection: "row", alignItems: "baseline", gap: space.md },
});
