import {
  areaName,
  CATEGORY_TEMPLATES,
  GOAL_HORIZON_DETAILS,
  GOAL_HORIZON_LABELS,
  GOAL_HORIZONS,
  MAX_GOALS_PER_HORIZON,
  MAX_LIFE_AREAS,
  MAX_NODE_NAME_LENGTH,
  MAX_REPORT_LINE,
  type GoalHorizon,
  type LifeGoal,
  type OnboardingStateDto,
} from "@rlo/shared";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSaveGoals } from "@/api/onboarding";
import { Chip, FormRow } from "@/components/controls";
import { Button, Card, ErrorNote, Field, Muted } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { colors, space } from "@/lib/theme";

const PLACEHOLDERS: Record<GoalHorizon, string> = {
  long: "e.g. Own a home",
  short: "e.g. Run a 10k",
};
const EMPTY: Omit<LifeGoal, "horizon"> = { text: "", area: null };

/** `edit` corrects the scout's list and returns to the chat; `build` starts the tree by hand. */
export type GoalsFormMode = "edit" | "build";

/** The parts of life that matter, and goals for the long run and the next six months. */
export function GoalsForm({
  state,
  mode,
  onBack,
  onSaved,
}: {
  state: OnboardingStateDto;
  mode: GoalsFormMode;
  onBack: () => void;
  onSaved: () => void;
}) {
  const save = useSaveGoals();
  const [areas, setAreas] = useState<string[]>(state.goals?.areas ?? []);
  const [custom, setCustom] = useState("");
  const [goals, setGoals] = useState<LifeGoal[]>(() =>
    GOAL_HORIZONS.flatMap((horizon) => {
      const saved = state.goals?.goals.filter((g) => g.horizon === horizon) ?? [];
      return saved.length ? saved : [{ ...EMPTY, horizon }];
    }),
  );

  const toggle = (area: string) =>
    setAreas((a) => (a.includes(area) ? a.filter((x) => x !== area) : [...a, area]));
  const addCustom = () => {
    const name = custom.trim();
    if (!name || full) return;
    if (!areas.some((a) => areaName(a).toLowerCase() === name.toLowerCase())) {
      setAreas([...areas, name]);
    }
    setCustom("");
  };
  const full = areas.length >= MAX_LIFE_AREAS;
  const choices = [
    ...CATEGORY_TEMPLATES.map((t) => t.key),
    ...areas.filter((a) => !CATEGORY_TEMPLATES.some((t) => t.key === a)),
  ];
  const written = goals.filter((g) => g.text.trim());

  return (
    <View style={{ gap: space.lg }}>
      <Muted>
        Your goals decide what gets measured and how much it counts. Setting one doesn&apos;t earn
        points; working toward it does.
        {mode === "build" && " Each area you pick starts your tree with its usual attributes."}
      </Muted>

      <FormRow label="Which parts of life matter most?">
        <View style={styles.chips}>
          {choices.map((a) => (
            <Chip
              key={a}
              label={areaName(a)}
              selected={areas.includes(a)}
              disabled={full && !areas.includes(a)}
              onPress={() => toggle(a)}
            />
          ))}
        </View>
        <View style={styles.line}>
          <Field
            accessibilityLabel="Another area"
            value={custom}
            maxLength={MAX_NODE_NAME_LENGTH}
            placeholder="Something else, e.g. Faith"
            returnKeyType="done"
            onChangeText={setCustom}
            onSubmitEditing={addCustom}
            style={{ flex: 1 }}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!custom.trim() || full}
            onPress={addCustom}
            hitSlop={8}
          >
            <Text style={[styles.link, (!custom.trim() || full) && { opacity: 0.4 }]}>Add</Text>
          </Pressable>
        </View>
      </FormRow>

      {GOAL_HORIZONS.map((horizon) => {
        const count = goals.filter((g) => g.horizon === horizon).length;
        return (
          <FormRow key={horizon} label={GOAL_HORIZON_LABELS[horizon]}>
            <Muted style={{ fontSize: 13 }}>{GOAL_HORIZON_DETAILS[horizon]}</Muted>
            {goals.map((g, i) => {
              if (g.horizon !== horizon) return null;
              const n = goals.slice(0, i + 1).filter((x) => x.horizon === horizon).length;
              const name = `${horizon === "long" ? "Long-term" : "Short-term"} goal ${n}`;
              const update = (changes: Partial<LifeGoal>) =>
                setGoals(goals.map((x, j) => (j === i ? { ...x, ...changes } : x)));
              return (
                <Card key={i} style={{ gap: space.sm }}>
                  <View style={styles.line}>
                    <Field
                      accessibilityLabel={name}
                      value={g.text}
                      maxLength={MAX_REPORT_LINE}
                      placeholder={PLACEHOLDERS[horizon]}
                      onChangeText={(text) => update({ text })}
                      style={{ flex: 1 }}
                    />
                    {count > 1 && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${name.toLowerCase()}`}
                        hitSlop={8}
                        onPress={() => {
                          haptics.remove();
                          setGoals(goals.filter((_, j) => j !== i));
                        }}
                      >
                        <Text style={{ color: colors.flare, fontSize: 18 }}>✕</Text>
                      </Pressable>
                    )}
                  </View>
                  {g.text.trim() !== "" && areas.length > 0 && (
                    <View style={styles.chips}>
                      {areas.map((a) => (
                        <Chip
                          key={a}
                          label={areaName(a)}
                          selected={g.area === a}
                          onPress={() => update({ area: g.area === a ? null : a })}
                        />
                      ))}
                    </View>
                  )}
                </Card>
              );
            })}
            {count < MAX_GOALS_PER_HORIZON && (
              <Pressable
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => setGoals([...goals, { ...EMPTY, horizon }])}
              >
                <Text style={styles.link}>+ Add another</Text>
              </Pressable>
            )}
          </FormRow>
        );
      })}

      <ErrorNote error={save.error} />
      <Button
        title={
          save.isPending ? "Saving…" : mode === "build" ? "Next: build your tree" : "Save goals"
        }
        disabled={save.isPending}
        onPress={() =>
          save.mutate(
            {
              areas,
              goals: written.map((g) => ({
                ...g,
                area: g.area && areas.includes(g.area) ? g.area : null,
              })),
              build: mode === "build",
            },
            { onSuccess: onSaved },
          )
        }
      />
      <Button title="Back to the chat" variant="ghost" disabled={save.isPending} onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  line: { flexDirection: "row", alignItems: "center", gap: space.sm },
  link: { color: colors.neon, fontSize: 15 },
});
