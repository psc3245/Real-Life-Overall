import {
  CAP_IDEAS,
  CAP_KIND_LABELS,
  CAP_KINDS,
  capHabitProblem,
  capSafetyNote,
  DEFAULT_CAP,
  describeHit,
  MAX_CAP,
  MAX_CAP_HIT,
  MAX_CAPPED_HABITS,
  type CapHabitDto,
  type CapKind,
  type SalaryCapDto,
} from "@rlo/shared";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useMe } from "@/api/hooks";
import { useAddCapHabit, useRemoveCapHabit, useSetCap, useUpdateCapHabit } from "@/api/salaryCap";
import { useTalk } from "@/lib/talk";
import { colors, space } from "@/lib/theme";
import { Chip, FormRow, Segmented } from "../controls";
import { Body, Button, ErrorNote, Field, Muted } from "../ui";

const validCap = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_CAP;
const validHit = (n: number) => n >= 0.5 && n <= MAX_CAP_HIT && Number.isInteger(n * 2);
const KINDS = CAP_KINDS.map((k) => ({ value: k, label: CAP_KIND_LABELS[k] }));
/** Some regions' decimal pads type a comma. */
const toNumber = (text: string) => Number(text.replace(",", "."));

/** Sets the weekly cap and what counts against it (as on the web). */
export function CapEditor({ cap }: { cap: SalaryCapDto }) {
  /** "new", a habit id being edited, or null. */
  const [editing, setEditing] = useState<string | null>(cap.habits.length ? null : "new");
  return (
    <View style={{ gap: space.lg }}>
      {cap.cap !== null && <CapField key={cap.cap} cap={cap.cap} />}
      {cap.habits.map((h) =>
        editing === h.id ? (
          <HabitForm key={h.id} habit={h} needsCap={false} onDone={() => setEditing(null)} />
        ) : (
          <HabitRow key={h.id} habit={h} onEdit={() => setEditing(h.id)} />
        ),
      )}
      {editing === "new" ? (
        <HabitForm
          needsCap={cap.cap === null}
          onDone={() => setEditing(null)}
          taken={cap.habits.map((h) => h.name)}
          canCancel={cap.habits.length > 0}
        />
      ) : (
        cap.habits.length < MAX_CAPPED_HABITS && (
          <Button title="+ Add a habit" variant="ghost" onPress={() => setEditing("new")} />
        )
      )}
    </View>
  );
}

function CapField({ cap }: { cap: number }) {
  const save = useSetCap();
  const [value, setValue] = useState(String(cap));
  const next = Number(value);
  return (
    <FormRow label="Points a week">
      <View style={styles.inline}>
        <Field
          accessibilityLabel="Points a week"
          keyboardType="number-pad"
          value={value}
          onChangeText={setValue}
          style={{ width: 96 }}
        />
        {next !== cap && (
          <Button
            title="Save"
            busy={save.isPending}
            disabled={!validCap(next)}
            onPress={() => save.mutate(next)}
          />
        )}
      </View>
      <ErrorNote error={save.error} />
    </FormRow>
  );
}

function HabitRow({ habit: h, onEdit }: { habit: CapHabitDto; onEdit: () => void }) {
  const remove = useRemoveCapHabit();
  const confirm = () =>
    Alert.alert(`Remove ${h.name}?`, "What it used this week still counts.", [
      { text: "Keep", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate(h.id) },
    ]);
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.inline}>
        <View style={{ flex: 1 }}>
          <Body numberOfLines={1}>{h.name}</Body>
          <Muted style={{ fontSize: 13 }}>{describeHit(h.kind, h.hit)}</Muted>
        </View>
        <RowAction label="Edit" hint={h.name} color={colors.neon} onPress={onEdit} />
        <RowAction label="Remove" hint={h.name} color={colors.flare} onPress={confirm} />
      </View>
      {h.note && <SafetyNote text={h.note} />}
      <ErrorNote error={remove.error} />
    </View>
  );
}

function RowAction({
  label,
  hint,
  color,
  onPress,
}: {
  label: string;
  hint: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${hint}`}
      hitSlop={8}
      onPress={onPress}
      style={{ padding: space.xs }}
    >
      <Text style={{ color, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

function SafetyNote({ text }: { text: string }) {
  return (
    <View style={styles.note}>
      <Muted>{text}</Muted>
    </View>
  );
}

function HabitForm({
  habit,
  needsCap,
  onDone,
  taken = [],
  canCancel = true,
}: {
  habit?: CapHabitDto;
  /** No cap yet: ask for it with the first habit. */
  needsCap: boolean;
  onDone: () => void;
  taken?: string[];
  canCancel?: boolean;
}) {
  const talk = useTalk();
  const minor = useMe().data?.ageStatus === "minor";
  const add = useAddCapHabit();
  const update = useUpdateCapHabit();
  const [name, setName] = useState(habit?.name ?? "");
  const [kind, setKind] = useState<CapKind>(habit?.kind ?? "count");
  const [unit, setUnit] = useState(habit?.unit ?? "");
  const [hit, setHit] = useState(String(habit?.hit ?? 2));
  const [cap, setCap] = useState(String(DEFAULT_CAP));

  const names = new Set(taken.map((n) => n.toLowerCase()));
  const ideas = habit
    ? []
    : CAP_IDEAS.filter((i) => !names.has(i.name.toLowerCase()) && !capHabitProblem(i, minor));
  const countUnit = kind === "count" ? unit.trim() || null : null;
  const problem = name.trim() ? capHabitProblem({ name, unit: countUnit }, minor) : null;
  const note = problem ? null : capSafetyNote(name, countUnit);
  const valid =
    Boolean(name.trim()) &&
    validHit(toNumber(hit)) &&
    (!needsCap || validCap(Number(cap))) &&
    !problem;

  const submit = () => {
    const body = { name: name.trim(), unit: countUnit, hit: toNumber(hit) };
    if (habit) update.mutate({ id: habit.id, ...body }, { onSuccess: onDone });
    else {
      add.mutate({ ...body, kind, ...(needsCap && { cap: Number(cap) }) }, { onSuccess: onDone });
    }
  };

  return (
    <View style={styles.form}>
      {ideas.length > 0 && (
        <View style={styles.wrap}>
          {ideas.map((i) => (
            <Chip
              key={i.name}
              label={i.name}
              selected={i.name === name}
              onPress={() => {
                setName(i.name);
                setKind(i.kind);
                setUnit(i.unit ?? "");
                setHit(String(i.hit));
              }}
            />
          ))}
        </View>
      )}
      <FormRow label="Bad habit">
        <Field
          accessibilityLabel="Bad habit"
          value={name}
          maxLength={60}
          placeholder="e.g. Fast food"
          onChangeText={setName}
        />
      </FormRow>
      {/* Fixed once it has been logged: it decides what past amounts mean. */}
      {!habit && (
        <FormRow label="Logged as">
          <Segmented label="Logged as" options={KINDS} value={kind} onChange={setKind} />
        </FormRow>
      )}
      {kind === "count" && (
        <FormRow label="Unit">
          <Field
            accessibilityLabel="Unit"
            value={unit}
            maxLength={20}
            placeholder="times"
            autoCapitalize="none"
            onChangeText={setUnit}
          />
        </FormRow>
      )}
      <FormRow
        label={`${talk.capHit}, points ${{ check: "a day", count: "each", time: "an hour" }[kind]}`}
      >
        <Field
          accessibilityLabel={talk.capHit}
          keyboardType="decimal-pad"
          value={hit}
          onChangeText={setHit}
          style={{ width: 96 }}
        />
      </FormRow>
      {needsCap && (
        <FormRow label={`${talk.salaryCap}, points a week`}>
          <Field
            accessibilityLabel={talk.salaryCap}
            keyboardType="number-pad"
            value={cap}
            onChangeText={setCap}
            style={{ width: 96 }}
          />
        </FormRow>
      )}
      {problem && <Muted style={{ color: colors.flare }}>{problem}.</Muted>}
      {note && <SafetyNote text={note} />}
      <ErrorNote error={add.error ?? update.error} />
      <Button
        title={habit ? "Save" : "Add"}
        busy={add.isPending || update.isPending}
        disabled={!valid}
        onPress={submit}
      />
      {canCancel && <Button title="Cancel" variant="ghost" onPress={onDone} />}
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: "row", alignItems: "center", gap: space.md },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  note: {
    borderWidth: 1,
    borderColor: colors.court500,
    borderRadius: 10,
    padding: space.md,
  },
  form: {
    gap: space.md,
    borderWidth: 1,
    borderColor: colors.court700,
    borderRadius: 12,
    padding: space.md,
    backgroundColor: colors.court950,
  },
});
