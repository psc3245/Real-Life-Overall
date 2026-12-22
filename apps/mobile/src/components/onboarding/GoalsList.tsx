import { areaName, GOAL_HORIZON_LABELS, GOAL_HORIZONS, type LifeGoals } from "@rlo/shared";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Body, Card, Muted } from "@/components/ui";
import { colors, fonts, space } from "@/lib/theme";

/** What the scout has heard so far, with a way to correct it. */
export function GoalsList({
  goals,
  disabled,
  onEdit,
}: {
  goals: LifeGoals | null;
  disabled: boolean;
  onEdit: () => void;
}) {
  const empty = !goals?.areas.length && !goals?.goals.length;
  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          Your goals so far
        </Text>
        {!empty && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit your goals"
            disabled={disabled}
            hitSlop={12}
            onPress={onEdit}
          >
            <Text style={[styles.link, disabled && { opacity: 0.4 }]}>Edit</Text>
          </Pressable>
        )}
      </View>
      {empty ? (
        <Muted>
          Your areas and goals show up here as you talk. You can fix anything that&apos;s off.
        </Muted>
      ) : (
        <>
          {goals.areas.length > 0 && (
            <View style={styles.areas}>
              {goals.areas.map((a) => (
                <Text key={a} style={styles.area}>
                  {areaName(a)}
                </Text>
              ))}
            </View>
          )}
          {GOAL_HORIZONS.map((h) => {
            const mine = goals.goals.filter((g) => g.horizon === h);
            if (!mine.length) return null;
            return (
              <View key={h} style={{ gap: space.xs }}>
                <Muted style={{ fontSize: 13 }}>{GOAL_HORIZON_LABELS[h]}</Muted>
                {mine.map((g) => (
                  <Body key={g.text}>{g.text}</Body>
                ))}
              </View>
            );
          })}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: {
    color: colors.court100,
    fontFamily: fonts.display,
    fontSize: 18,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  link: { color: colors.neon, fontSize: 15 },
  areas: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  area: {
    color: colors.court100,
    fontSize: 14,
    borderColor: colors.court700,
    borderWidth: 1,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: space.md,
    paddingVertical: 4,
  },
});
