import {
  canCut,
  capSafetyNote,
  CUT_IDEAS,
  cutHabitProblem,
  isAvoid,
  type CapHabitDto,
  MAX_CUT_REASON,
  type CutDetailDto,
} from "@rlo/shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useCreateCut, useMoveToCut, useUpdateCut } from "@/api/cuts";
import { useHabits } from "@/api/days";
import { colors, space } from "@/lib/theme";
import { Chip, FormRow } from "../controls";
import { DateField } from "../DateField";
import { Button, ErrorNote, Field, Muted } from "../ui";
import { SafetyNote } from "./CutActions";

/**
 * Starts quitting a habit, edits one, or moves one here from the cap (from today, under the same
 * name). `today` bounds the quit date.
 */
export function CutForm({
  cut,
  capped,
  today = "",
  onDone,
  onCancel,
}: {
  cut?: CutDetailDto;
  capped?: CapHabitDto;
  today?: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const create = useCreateCut();
  const update = useUpdateCut(cut?.id ?? "");
  const move = useMoveToCut(capped?.id ?? "");
  const habits = useHabits().data ?? [];
  const [habitId, setHabitId] = useState<string | null>(null);
  const [name, setName] = useState(cut?.name ?? capped?.name ?? "");
  const [reason, setReason] = useState(cut?.reason ?? "");
  const [startsOn, setStartsOn] = useState<string | null>(cut?.startsOn ?? today);
  const [replacementId, setReplacementId] = useState(cut?.replacement?.id ?? null);

  const avoided = cut ? [] : habits.filter(canCut);
  const others = habits.filter((h) => !isAvoid(h.config));
  const problem = name.trim() ? cutHabitProblem(name) : null;
  const note = problem ? null : capSafetyNote(name);
  const dateProblem =
    !capped && (!startsOn || startsOn > today) ? "Use a real date, up to today" : null;

  const submit = () => {
    if (capped) return move.mutate({ reason, replacementId }, { onSuccess: onDone });
    if (!startsOn) return;
    const body = { name: name.trim(), reason, startsOn, replacementId };
    if (cut) update.mutate(body, { onSuccess: onDone });
    else create.mutate({ ...body, ...(habitId && { habitId }) }, { onSuccess: onDone });
  };

  return (
    <View style={styles.form}>
      {capped && (
        <Muted>
          Quitting {capped.name} starts today, and any amount after that is a slip. It comes off the
          cap, and its history is kept.
        </Muted>
      )}
      {!cut && !capped && (
        <View style={styles.wrap}>
          {avoided.map((h) => (
            <Chip
              key={h.id}
              label={`${h.name} (avoiding now)`}
              selected={habitId === h.id}
              onPress={() => {
                setHabitId(h.id);
                setName(h.name);
                setStartsOn(h.startsOn);
              }}
            />
          ))}
          {CUT_IDEAS.map((idea) => (
            <Chip
              key={idea}
              label={idea}
              selected={!habitId && name === idea}
              onPress={() => {
                if (habitId) setStartsOn(today);
                setHabitId(null);
                setName(idea);
              }}
            />
          ))}
        </View>
      )}
      {!capped && (
        <FormRow label="What are you quitting?">
          <Field
            accessibilityLabel="What are you quitting?"
            value={name}
            maxLength={60}
            placeholder="e.g. Smoking"
            onChangeText={setName}
          />
        </FormRow>
      )}
      <FormRow label="Why? You'll see this when it's hard">
        <Field
          accessibilityLabel="Why"
          value={reason}
          multiline
          maxLength={MAX_CUT_REASON}
          onChangeText={setReason}
          style={{ minHeight: 72 }}
        />
      </FormRow>
      {!capped && (
        <FormRow label="Quit on">
          <DateField key={habitId ?? "new"} name="Quit" value={startsOn} onChange={setStartsOn} />
        </FormRow>
      )}
      {dateProblem && <Muted style={{ color: colors.flare }}>{dateProblem}.</Muted>}
      {others.length > 0 && (
        <FormRow label="Do this instead (optional)">
          <View style={styles.wrap}>
            {others.map((h) => (
              <Chip
                key={h.id}
                label={h.name}
                selected={replacementId === h.id}
                onPress={() => setReplacementId(replacementId === h.id ? null : h.id)}
              />
            ))}
          </View>
        </FormRow>
      )}
      {problem && <Muted style={{ color: colors.flare }}>{problem}.</Muted>}
      {note && <SafetyNote text={note} />}
      <ErrorNote error={create.error ?? update.error ?? move.error} />
      <Button
        title={cut ? "Save" : "Cut it"}
        busy={create.isPending || update.isPending || move.isPending}
        disabled={!name.trim() || Boolean(problem ?? dateProblem)}
        onPress={submit}
      />
      <Button title="Cancel" variant="ghost" onPress={onCancel} />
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
