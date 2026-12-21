import { useEffect, useState } from "react";
import { useOnboarding, useSaveTree } from "../../api/onboarding";
import { useAccount } from "../../api/account";
import { DiscoveryChat } from "./DiscoveryChat";
import { ErrorNote } from "./ErrorNote";
import { nodesToDraft } from "./draft";
import { GoalsStep } from "./GoalsStep";
import { ProfileStep } from "./ProfileStep";
import { RevealStep } from "./RevealStep";
import { ScoutingStep } from "./ScoutingStep";
import { ONBOARDING_STEPS, StepIndicator, type StepKey } from "./StepIndicator";
import { TreeBuilder } from "./TreeBuilder";
import { WeightsStep } from "./WeightsStep";

const STAGE_TO_STEP: Record<string, StepKey> = {
  profile: "profile",
  goals: "goals",
  discovery: "discover",
  tree: "tree",
  weights: "weights",
  questionnaire: "questionnaire",
  followup: "questionnaire",
  rating: "reveal",
  complete: "reveal",
};
const STEP_ORDER = ONBOARDING_STEPS.map((s) => s.key);

export function OnboardingPage() {
  const onboarding = useOnboarding();
  const saveTree = useSaveTree();
  const { premium } = useAccount();
  /** Lets the user revisit an earlier step; null follows the server's stage. */
  const [viewing, setViewing] = useState<StepKey | null>(null);
  const stage = onboarding.data?.stage;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [viewing, stage]);

  if (onboarding.isPending) return <p className="pt-10 text-court-500">Loading…</p>;
  if (onboarding.isError) return <ErrorNote error={onboarding.error} />;

  const state = onboarding.data;
  const reached = STAGE_TO_STEP[state.stage] ?? "tree";
  // You, goals and discovery close when the tree is started, and once questions exist the build and weights lock too.
  const firstOpen = state.questionnaire
    ? STEP_ORDER.indexOf("questionnaire")
    : STEP_ORDER.indexOf(reached) <= STEP_ORDER.indexOf("discover")
      ? 0
      : STEP_ORDER.indexOf("tree");
  const reachable = STEP_ORDER.slice(firstOpen, STEP_ORDER.indexOf(reached) + 1);
  // The interview is Premium; free accounts go from goals to the tree.
  const steps = STEP_ORDER.filter((s) => s !== "discover" || premium || reached === s);
  const step = viewing && reachable.includes(viewing) ? viewing : reached;

  return (
    <div className="space-y-8 pt-4">
      <header className="space-y-4">
        <p className="text-sm uppercase tracking-[0.3em] text-neon">Season {state.season.label}</p>
        <h1 className="font-display text-4xl font-bold uppercase md:text-5xl">
          Create your player
        </h1>
        <StepIndicator steps={steps} current={step} reachable={reachable} onSelect={setViewing} />
      </header>

      {step === "profile" && <ProfileStep state={state} onSaved={() => setViewing(null)} />}
      {step === "goals" && <GoalsStep state={state} onSaved={() => setViewing(null)} />}
      {step === "discover" && <DiscoveryChat state={state} />}
      {step === "tree" && state.templateRationale && (
        <p className="rounded-xl border border-neon/30 bg-neon/5 p-4 text-sm text-court-300">
          <span className="font-display uppercase tracking-wider text-neon">Drafted for you. </span>
          {state.templateRationale} Rename, add or remove anything; weights come next.
        </p>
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
    </div>
  );
}
