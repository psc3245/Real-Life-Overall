import type { OnboardingStateDto } from "@rlo/shared";
import { useEffect, useState } from "react";
import { GoalsChat } from "./GoalsChat";
import { GoalsForm, type GoalsFormMode } from "./GoalsForm";

/**
 * Step 2 (DESIGN.md §5.1): talk goals through with the scout, who then drafts the rating tree. The
 * form corrects what the scout heard, or replaces the chat for players who'd rather do it by hand.
 */
export function GoalsStep({ state, onDone }: { state: OnboardingStateDto; onDone: () => void }) {
  const [form, setForm] = useState<GoalsFormMode | null>(null);
  useEffect(() => {
    if (form) window.scrollTo({ top: 0 });
  }, [form]);
  if (!form) return <GoalsChat state={state} onForm={setForm} onDrafted={onDone} />;
  return (
    <GoalsForm
      state={state}
      mode={form}
      onBack={() => setForm(null)}
      onSaved={() => (form === "build" ? onDone() : setForm(null))}
    />
  );
}
