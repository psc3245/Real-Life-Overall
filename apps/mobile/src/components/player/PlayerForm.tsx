import {
  ageStatus,
  birthDateNotice,
  COUNTRIES,
  countryName,
  EDUCATION_LABELS,
  EDUCATION_LEVELS,
  isValidDate,
  localDateIn,
  MAX_OCCUPATION,
  MAX_REGION,
  WORK_STATUS_LABELS,
  WORK_STATUSES,
  type PlayerProfileBody,
  type PlayerProfileDto,
} from "@rlo/shared";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { Chip, FormRow } from "@/components/controls";
import { Sheet } from "@/components/Sheet";
import { Body, Button, Card, ErrorNote, Field, Muted } from "@/components/ui";
import { colors, space } from "@/lib/theme";

const today = () => localDateIn(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");

/**
 * Date of birth and optional background (DESIGN.md §5.10), as on the web: onboarding, settings and
 * the prompt for earlier players. An under-18 date asks for a second tap.
 */
export function PlayerForm({
  profile,
  onSave,
  saving,
  error,
  submitLabel,
  birthDateOnly = false,
  requireChange = false,
}: {
  profile: PlayerProfileDto;
  onSave: (changes: PlayerProfileBody) => void;
  saving: boolean;
  error: unknown;
  submitLabel: string;
  birthDateOnly?: boolean;
  /** Only allow saving once something changed (settings). */
  requireChange?: boolean;
}) {
  const [draft, setDraft] = useState(profile);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const set = (changes: Partial<PlayerProfileDto>) => setDraft((d) => ({ ...d, ...changes }));
  const locked = ageStatus(profile.birthDate, today()) === "minor";
  const dirty = (Object.keys(draft) as (keyof PlayerProfileDto)[]).some(
    (k) => (draft[k] || null) !== profile[k],
  );

  const submit = () => {
    const { birthDate, ...background } = draft;
    const notice = birthDateNotice(birthDate, profile.birthDate, today());
    setProblem(notice.error);
    if (notice.error) return;
    if (notice.confirm && !confirming) return setConfirming(notice.confirm);
    setConfirming(null);
    onSave({
      ...(birthDate !== profile.birthDate && birthDate && { birthDate }),
      ...(!birthDateOnly && background),
    });
  };

  return (
    <View style={{ gap: space.lg }}>
      <FormRow label="Date of birth">
        <BirthDateField
          value={draft.birthDate}
          disabled={locked}
          onChange={(birthDate) => {
            set({ birthDate });
            setProblem(null);
            setConfirming(null);
          }}
        />
      </FormRow>
      {!birthDateOnly && (
        <>
          <FormRow label="Work or school (optional)">
            <Chips
              options={WORK_STATUSES.map((s) => [s, WORK_STATUS_LABELS[s]] as const)}
              value={draft.workStatus}
              onChange={(workStatus) => set({ workStatus })}
            />
          </FormRow>
          <FormRow label="Job or field of study (optional)">
            <Field
              accessibilityLabel="Job or field of study"
              value={draft.occupation ?? ""}
              maxLength={MAX_OCCUPATION}
              placeholder="e.g. Nurse, or computer science"
              onChangeText={(occupation) => set({ occupation })}
            />
          </FormRow>
          <FormRow label="Education (optional)">
            <Chips
              options={EDUCATION_LEVELS.map((l) => [l, EDUCATION_LABELS[l]] as const)}
              value={draft.education}
              onChange={(education) => set({ education })}
            />
          </FormRow>
          <FormRow label="Country (optional)">
            <CountryField value={draft.country} onChange={(country) => set({ country })} />
          </FormRow>
          <FormRow label="State or region (optional)">
            <Field
              accessibilityLabel="State or region"
              value={draft.region ?? ""}
              maxLength={MAX_REGION}
              onChangeText={(region) => set({ region })}
            />
          </FormRow>
        </>
      )}
      {confirming && (
        <Card style={{ borderColor: colors.neonDim }}>
          <Body accessibilityRole="alert">{confirming}</Body>
        </Card>
      )}
      {problem && (
        <Text accessibilityRole="alert" style={{ color: colors.flare }}>
          {problem}
        </Text>
      )}
      <ErrorNote error={error} />
      <Button
        title={saving ? "Saving…" : confirming ? "That's right, save it" : submitLabel}
        disabled={saving || (requireChange && !dirty)}
        onPress={submit}
      />
    </View>
  );
}

/** Month, day and year as numbers; null until they make a real date. */
function BirthDateField({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (date: string | null) => void;
  disabled: boolean;
}) {
  const [parts, setParts] = useState(() => {
    const [year = "", month = "", day = ""] = value?.split("-") ?? [];
    return { month, day, year };
  });
  const edit = (key: keyof typeof parts, text: string) => {
    const next = { ...parts, [key]: text.replace(/\D/g, "") };
    setParts(next);
    const date = `${next.year}-${next.month.padStart(2, "0")}-${next.day.padStart(2, "0")}`;
    onChange(isValidDate(date) ? date : null);
  };
  return (
    <View style={{ flexDirection: "row", gap: space.sm }}>
      {(["month", "day", "year"] as const).map((key) => (
        <Field
          key={key}
          accessibilityLabel={`Birth ${key}`}
          value={parts[key]}
          editable={!disabled}
          placeholder={key[0]!.toUpperCase() + key.slice(1)}
          keyboardType="number-pad"
          maxLength={key === "year" ? 4 : 2}
          onChangeText={(t) => edit(key, t)}
          style={{ flex: key === "year" ? 1.4 : 1, opacity: disabled ? 0.5 : 1 }}
        />
      ))}
    </View>
  );
}

/** One choice, or none: tapping the selected one clears it. */
function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly (readonly [T, string])[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map(([v, label]) => (
        <Chip
          key={v}
          label={label}
          selected={v === value}
          onPress={() => onChange(v === value ? null : v)}
        />
      ))}
    </View>
  );
}

function CountryField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (code: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const pick = (code: string | null) => {
    onChange(code);
    setOpen(false);
    setQuery("");
  };
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.select}>
        <Text style={{ color: value ? colors.court100 : colors.court500, fontSize: 16 }}>
          {(value && countryName(value)) ?? "Choose a country"}
        </Text>
      </Pressable>
      <Sheet
        open={open}
        title="Country"
        onClose={() => setOpen(false)}
        action={value ? { label: "Clear", onPress: () => pick(null) } : undefined}
      >
        <Field
          accessibilityLabel="Search countries"
          value={query}
          placeholder="Search"
          autoCorrect={false}
          onChangeText={setQuery}
        />
        <FlatList
          data={COUNTRIES.filter(([, name]) => name.toLowerCase().includes(q))}
          keyExtractor={([code]) => code}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item: [code, name] }) => (
            <Pressable accessibilityRole="button" onPress={() => pick(code)} style={styles.country}>
              <Body style={code === value ? { color: colors.neon } : undefined}>{name}</Body>
            </Pressable>
          )}
          ListEmptyComponent={<Muted>No match.</Muted>}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  select: {
    borderWidth: 1,
    borderColor: colors.court700,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: 12,
  },
  country: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.court800,
  },
});
