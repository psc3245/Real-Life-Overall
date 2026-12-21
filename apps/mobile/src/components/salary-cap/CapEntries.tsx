import {
  CAP_STEP,
  capEntryText,
  limitText,
  MAX_CAP_AMOUNT,
  type CapHabitDto,
  type SalaryCapDto,
} from "@rlo/shared";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSaveCapEntry, useSetCapClear } from "@/api/salaryCap";
import { haptics } from "@/lib/haptics";
import { colors, space } from "@/lib/theme";
import { Chip } from "../controls";
import { Body, ErrorNote, Field, Muted } from "../ui";

const DEBOUNCE_MS = 500;

/** What each capped habit used on a day, plus "Nothing today" when none of them did. */
export function CapEntries({ cap }: { cap: SalaryCapDto }) {
  const { day, habits, today } = cap;
  const clear = useSetCapClear(day.date);
  const spent = Object.keys(day.amounts).length > 0;
  return (
    <View style={{ gap: space.md }}>
      {habits.map((h) => (
        <CapEntryRow
          key={`${day.date}-${h.id}`}
          habit={h}
          date={day.date}
          saved={day.amounts[h.id] ?? 0}
          disabled={!day.editable}
        />
      ))}
      {!spent && (
        <View style={{ alignItems: "flex-start" }}>
          <Chip
            label={`${day.clear ? "✓ " : ""}${day.date === today ? "Nothing today" : "Nothing this day"}`}
            selected={day.clear}
            disabled={!day.editable || clear.isPending}
            onPress={() => {
              if (day.clear) haptics.tap();
              else haptics.impact();
              clear.mutate(!day.clear);
            }}
          />
        </View>
      )}
      <ErrorNote error={clear.error} />
    </View>
  );
}

function CapEntryRow({
  habit: h,
  date,
  saved,
  disabled,
}: {
  habit: CapHabitDto;
  date: string;
  saved: number;
  disabled: boolean;
}) {
  const save = useSaveCapEntry(date, h.id);
  const [amount, setAmount] = useState(saved);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { mutate } = save;
  const flush = useRef(() => {});
  useEffect(() => {
    flush.current = () => {
      clearTimeout(timer.current);
      if (pending.current === null) return;
      const value = pending.current;
      pending.current = null;
      mutate(value);
    };
  }, [mutate]);
  // Leaving the screen mid-tap still saves.
  useEffect(() => () => flush.current(), []);
  // Changed elsewhere (another device, a failed save) while nothing here is waiting to be sent.
  useEffect(() => {
    if (pending.current === null && !save.isPending) setAmount(saved);
  }, [saved, save.isPending]);

  const change = (next: number) => {
    const value = Math.min(MAX_CAP_AMOUNT[h.kind], Math.max(0, Math.round(next) || 0));
    setAmount(value);
    pending.current = value;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush.current(), DEBOUNCE_MS);
  };
  const tap = (next: number) => {
    haptics.tap();
    change(next);
  };
  // From the pending amount, so taps faster than a render all count.
  const step = (by: 1 | -1) => tap((pending.current ?? amount) + by * CAP_STEP[h.kind]);

  return (
    <View style={{ gap: space.xs }}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Body numberOfLines={1}>{h.name}</Body>
          <Muted style={{ fontSize: 13 }}>
            {capEntryText(h, amount)}
            {/* What's being tapped in counts before it's saved. */}
            {h.limit ? ` · ${limitText(h, h.limit.used + amount - saved)}` : ""}
          </Muted>
        </View>
        {h.kind === "check" ? (
          <Chip
            label={amount > 0 ? "Yes" : "No"}
            selected={amount > 0}
            disabled={disabled}
            onPress={() => tap(amount > 0 ? 0 : 1)}
          />
        ) : (
          <>
            <Step
              label={`Less ${h.name}`}
              sign="−"
              disabled={disabled || amount === 0}
              onPress={() => step(-1)}
            />
            <Field
              accessibilityLabel={`${h.name}, ${h.kind === "time" ? "minutes" : (h.unit ?? "times")}`}
              keyboardType="number-pad"
              value={amount === 0 ? "" : String(amount)}
              placeholder="0"
              editable={!disabled}
              onChangeText={(t) => change(Number(t))}
              style={styles.input}
            />
            {h.kind === "time" && <Muted style={{ fontSize: 13 }}>min</Muted>}
            <Step label={`More ${h.name}`} sign="+" disabled={disabled} onPress={() => step(1)} />
          </>
        )}
      </View>
      <ErrorNote error={save.error} />
    </View>
  );
}

function Step({
  label,
  sign,
  disabled,
  onPress,
}: {
  label: string;
  sign: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={[styles.step, disabled && { opacity: 0.4 }]}
    >
      <Text style={{ color: colors.court100, fontSize: 20 }}>{sign}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  input: { width: 60, textAlign: "center", paddingHorizontal: 4, paddingVertical: 8 },
  step: {
    width: 38,
    height: 38,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.court700,
    alignItems: "center",
    justifyContent: "center",
  },
});
