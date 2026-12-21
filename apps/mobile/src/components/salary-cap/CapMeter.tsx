import { capRoom, dayOfWeek, formatPoints, WEEKDAY_LETTERS, type CapWeekDto } from "@rlo/shared";
import { StyleSheet, Text, View } from "react-native";
import { shortDate } from "@/lib/format";
import { useTalk } from "@/lib/talk";
import { colors, fonts, space } from "@/lib/theme";

const TONE = { under: colors.neon, over: "#fbbf24", tax: colors.flare } as const;

/** The week's total against the cap: how much room is left, or how far over. */
export function CapMeter({ week }: { week: CapWeekDto }) {
  const talk = useTalk();
  const { cap, total, status } = week;
  if (cap === null || status === null) {
    return <Text style={styles.total}>{formatPoints(total)} points</Text>;
  }
  return (
    <View
      style={{ gap: space.xs }}
      accessible
      accessibilityLabel={`${talk.salaryCap}: ${formatPoints(total)} of ${cap} points, ${capRoom(total, cap)}`}
    >
      <View style={styles.head}>
        <Text style={styles.total}>
          {formatPoints(total)}
          <Text style={{ color: colors.court500 }}>/{cap}</Text>
        </Text>
        <Text style={{ color: TONE[status], fontSize: 14 }}>
          {status === "tax" ? `${talk.luxuryTax} · ` : ""}
          {capRoom(total, cap)}
        </Text>
      </View>
      <View style={styles.meter}>
        <View
          style={[
            styles.fill,
            { width: `${Math.min(100, (100 * total) / cap)}%`, backgroundColor: TONE[status] },
          ]}
        />
      </View>
    </View>
  );
}

/** Each day of the week: its points, a check when clear, a "?" when nothing was reported. */
export function CapDays({ week, today }: { week: CapWeekDto; today: string }) {
  return (
    <View style={styles.days}>
      {week.days.map((d) => {
        const missing = !d.reported && !d.paused && !d.future && d.date !== today;
        const [mark, words] = d.paused
          ? ["–", "paused"]
          : d.points > 0
            ? [formatPoints(d.points), `${formatPoints(d.points)} points`]
            : d.reported
              ? ["✓", "nothing used"]
              : missing
                ? ["?", "not reported"]
                : ["·", "nothing yet"];
        return (
          <View
            key={d.date}
            accessible
            accessibilityLabel={`${shortDate(d.date)}: ${words}`}
            style={[
              styles.day,
              missing && { borderStyle: "dashed", borderColor: colors.court500 },
              d.date === today && { borderColor: colors.neon },
              d.future && { opacity: 0.4 },
            ]}
          >
            <Text style={styles.letter}>{WEEKDAY_LETTERS[dayOfWeek(d.date)]}</Text>
            <Text style={styles.mark} numberOfLines={1} adjustsFontSizeToFit>
              {mark}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: space.md },
  total: { color: colors.court100, fontFamily: fonts.heavy, fontSize: 30 },
  meter: { height: 6, borderRadius: 3, backgroundColor: colors.court700, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  days: { flexDirection: "row", gap: space.xs },
  day: {
    flex: 1,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.court700,
    borderRadius: 8,
    paddingVertical: 4,
  },
  letter: { color: colors.court500, fontSize: 11 },
  mark: { color: colors.court100, fontSize: 13 },
});
