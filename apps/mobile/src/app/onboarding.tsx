import { seasonTitle } from "@rlo/shared";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text } from "react-native";
import { useOnboarding, useSaveTree } from "@/api/onboarding";
import { Chip } from "@/components/controls";
import type { GoalsFormMode } from "@/components/onboarding/GoalsForm";
import { GoalsStep } from "@/components/onboarding/GoalsStep";
import { ProfileStep } from "@/components/onboarding/ProfileStep";
import { RevealStep } from "@/components/onboarding/Reveal";
import { useTalk } from "@/lib/talk";
import { ScoutingStep } from "@/components/onboarding/Scouting";
import { TreeBuilder } from "@/components/onboarding/TreeBuilder";
import { WeightsStep } from "@/components/onboarding/WeightsStep";
import { Card, ErrorNote, Loading, Screen } from "@/components/ui";
import { nodesToDraft } from "@/lib/draft";
import { colors, fonts, space } from "@/lib/theme";

const STEPS = [
  { key: "profile", label: "You" },
  { key: "goals", label: "Goals" },
  { key: "tree", label: "Build" },
  { key: "weights", label: "Weights" },
  { key: "questionnaire", label: "Scouting" },
  { key: "reveal", label: "Reveal" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];
const STEP_ORDER = STEPS.map((s) => s.key);

const STAGE_TO_STEP: Record<string, StepKey> = {
  profile: "profile",
  goals: "goals",
  discovery: "goals",
  tree: "tree",
  weights: "weights",
  questionnaire: "questionnaire",
  followup: "questionnaire",
  rating: "reveal",
  complete: "reveal",
};

/** Create your player: you → goals → build → weights → scouting → reveal (as on the web). */
export default function OnboardingScreen() {
  const talk = useTalk();
  const onboarding = useOnboarding();
  const saveTree = useSaveTree();
  /** Lets the player revisit an earlier step; null follows the server's stage. */
  const [viewing, setViewing] = useState<StepKey | null>(null);
  const [goalsForm, setGoalsForm] = useState<GoalsFormMode | null>(null);

  if (onboarding.isPending) return <Loading />;
  if (onboarding.isError) {
    return (
      <Screen>
        <ErrorNote error={onboarding.error} onRetry={() => void onboarding.refetch()} />
      </Screen>
    );
  }

  const state = onboarding.data;
  const reached = STAGE_TO_STEP[state.stage] ?? "tree";
  // You and goals close when the tree is started, and once questions exist the build and weights lock too.
  const firstOpen = state.questionnaire
    ? STEP_ORDER.indexOf("questionnaire")
    : STEP_ORDER.indexOf(reached) <= STEP_ORDER.indexOf("goals")
      ? 0
      : STEP_ORDER.indexOf("tree");
  const reachable = STEP_ORDER.slice(firstOpen, STEP_ORDER.indexOf(reached) + 1);
  const step = viewing && reachable.includes(viewing) ? viewing : reached;

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={100}>
      <Screen
        key={step === "goals" ? `goals-${goalsForm}` : step}
        eyebrow={seasonTitle(state.season)}
        title="Create your player"
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.steps}
        >
          {STEPS.map((s, i) => (
            <Chip
              key={s.key}
              label={`${i + 1} ${s.key === "questionnaire" ? talk.scouting : s.key === "reveal" ? talk.reveal : s.label}`}
              selected={s.key === step}
              disabled={!reachable.includes(s.key) || s.key === step}
              onPress={() => setViewing(s.key)}
            />
          ))}
        </ScrollView>

        {step === "profile" && <ProfileStep state={state} onSaved={() => setViewing(null)} />}
        {step === "goals" && (
          <GoalsStep
            state={state}
            form={goalsForm}
            setForm={setGoalsForm}
            onDone={() => {
              setGoalsForm(null);
              setViewing(null);
            }}
          />
        )}
        {step === "tree" && state.templateRationale && (
          <Card style={styles.drafted}>
            <Text style={{ color: colors.court300, fontSize: 14, lineHeight: 20 }}>
              <Text style={styles.draftedLabel}>Drafted for you. </Text>
              {state.templateRationale} Rename, add or remove anything; weights come next.
            </Text>
          </Card>
        )}
        {step === "tree" && (
          <TreeBuilder
            // Remount when the saved tree changes so the draft starts from the server copy.
            key={state.nodes.map((n) => n.id).join()}
            initial={nodesToDraft(state.nodes)}
            saving={saveTree.isPending}
            saveError={saveTree.error}
            onSave={(draft) => saveTree.mutate(draft, { onSuccess: () => setViewing(null) })}
          />
        )}
        {step === "weights" && (
          <WeightsStep
            key={state.nodes.map((n) => `${n.id}:${n.weight}`).join()}
            state={state}
            onBack={() => setViewing("tree")}
            onSaved={() => setViewing(null)}
          />
        )}
        {step === "questionnaire" && (
          <ScoutingStep state={state} onEditBuild={() => setViewing("tree")} />
        )}
        {step === "reveal" && <RevealStep state={state} />}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  steps: { gap: space.sm },
  drafted: { borderColor: "rgba(60,242,200,0.3)", backgroundColor: "rgba(60,242,200,0.05)" },
  draftedLabel: {
    color: colors.neon,
    fontFamily: fonts.display,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
});
