import {
  cutHabitProblem,
  limitInput,
  limitProblem,
  limitText,
  limitUnit,
  parseLimitInput,
  TAPER_EVERY,
  TAPER_EVERY_LABELS,
  taperLength,
  weeklyAmount,
  type CapHabitDto,
} from "@rlo/shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSetCapLimit } from "@/api/salaryCap";
import { shortDate } from "@/lib/format";
import { colors, space } from "@/lib/theme";
import { Chip, FormRow } from "../controls";
import { SafetyNote } from "../cuts/CutActions";
import { CutForm } from "../cuts/CutForm";
import { Body, Button, ErrorNote, Field, Muted } from "../ui";

/** Habits with their own weekly limit: where each stands, its next step down, and cutting at zero. */
export function CapLimits({ habits }: { habits: CapHabitDto[] }) {
  return habits.filter((h) => h.limit).map((h) => <LimitRow key={h.id} habit={h} />);
}

function LimitRow({ habit: h }: { habit: CapHabitDto }) {
  const save = useSetCapLimit(h.id);
  const [open, setOpen] = useState<"limit" | "cut" | null>(null);
  const close = () => setOpen(null);
  const { weekly, next } = h.limit!;
  const canCut = weekly === 0 && !cutHabitProblem(h.name);
  return (
    <View style={{ gap: space.sm }}>
      <View>
        <Body>{h.name}</Body>
        <Muted>{limitText(h)}</Muted>
        {next && (
          <Muted>
            Goes down to {weeklyAmount(h.kind, h.unit, next.weekly)} on {shortDate(next.start)}
          </Muted>
        )}
        {canCut && <Muted>Want to quit it for good?</Muted>}
      </View>
      {!open && (
        <View style={styles.wrap}>
          {canCut && <Chip label="Cut it" selected onPress={() => setOpen("cut")} />}
          {next && (
            <Chip
              label="Hold here"
              selected={false}
              disabled={save.isPending}
              onPress={() => save.mutate({ weekly })}
            />
          )}
          <Chip label="Change limit" selected={false} onPress={() => setOpen("limit")} />
        </View>
      )}
      {open === "limit" && <LimitForm habit={h} onDone={close} />}
      {open === "cut" && <CutForm capped={h} onDone={close} onCancel={close} />}
      <ErrorNote error={save.error} />
    </View>
  );
}

/** Sets a habit's weekly limit, and optionally lowers it over time. Every number is the player's. */
export function LimitForm({ habit: h, onDone }: { habit: CapHabitDto; onDone: () => void }) {
  const save = useSetCapLimit(h.id);
  const [weekly, setWeekly] = useState(h.limit ? limitInput(h.kind, h.limit.weekly) : "");
  const [lower, setLower] = useState(Boolean(h.limit?.step));
  const [step, setStep] = useState(h.limit?.step ? limitInput(h.kind, h.limit.step) : "");
  const [every, setEvery] = useState<(typeof TAPER_EVERY)[number]>(
    TAPER_EVERY.find((n) => n === h.limit?.everyWeeks) ?? 1,
  );
  const amount = parseLimitInput(h.kind, weekly);
  const by = lower ? parseLimitInput(h.kind, step) : null;
  const typed =
    Number.isInteger(amount) && amount >= 0 && (by === null || (Number.isInteger(by) && by > 0));
  const problem = typed ? limitProblem(h.kind, { weekly: amount, step: by }) : null;
  const pad = h.kind === "time" ? "decimal-pad" : "number-pad";

  return (
    <View style={styles.form}>
      <FormRow label={`Limit, ${limitUnit(h.kind, h.unit)}`}>
        <Field
          accessibilityLabel="Weekly limit"
          keyboardType={pad}
          value={weekly}
          onChangeText={setWeekly}
          style={{ width: 96 }}
        />
      </FormRow>
      <View style={styles.wrap}>
        <Chip label="Keep it there" selected={!lower} onPress={() => setLower(false)} />
        <Chip label="Lower it over time" selected={lower} onPress={() => setLower(true)} />
      </View>
      {lower && (
        <>
          <FormRow label="Lower it by">
            <Field
              accessibilityLabel="Lower it by"
              keyboardType={pad}
              value={step}
              onChangeText={setStep}
              style={{ width: 96 }}
            />
          </FormRow>
          <FormRow label="How often">
            <View style={styles.wrap}>
              {TAPER_EVERY.map((n) => (
                <Chip
                  key={n}
                  label={TAPER_EVERY_LABELS[n]!}
                  selected={every === n}
                  onPress={() => setEvery(n)}
                />
              ))}
            </View>
          </FormRow>
        </>
      )}
      {problem ? (
        <Muted style={{ color: colors.flare }}>{problem}.</Muted>
      ) : typed && by ? (
        <Muted>{taperLength(amount, by, every)}</Muted>
      ) : null}
      {h.note && <SafetyNote text={h.note} />}
      <ErrorNote error={save.error} />
      <Button
        title="Save limit"
        busy={save.isPending}
        disabled={!typed || Boolean(problem)}
        onPress={() =>
          save.mutate(
            { weekly: amount, step: by, everyWeeks: by === null ? null : every },
            { onSuccess: onDone },
          )
        }
      />
      <Button title="Cancel" variant="ghost" onPress={onDone} />
      {h.limit && (
        <Button
          title="Remove limit"
          variant="danger"
          disabled={save.isPending}
          onPress={() => save.mutate({ weekly: null }, { onSuccess: onDone })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  form: {
    gap: space.md,
    borderWidth: 1,
    borderColor: colors.court700,
    borderRadius: 12,
    padding: space.md,
    backgroundColor: colors.court950,
  },
});
