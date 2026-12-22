import type { OnboardingStateDto } from "@rlo/shared";
import { GoalsChat } from "./GoalsChat";
import { GoalsForm, type GoalsFormMode } from "./GoalsForm";

/**
 * Step 2 (DESIGN.md §5.1): talk goals through with the scout, who then drafts the rating tree. The
 * form corrects what the scout heard, or replaces the chat for players who'd rather do it by hand.
 */
export function GoalsStep({
  state,
  form,
  setForm,
  onDone,
}: {
  state: OnboardingStateDto;
  /** The open form, if any; the page keeps it so each view starts at the top. */
  form: GoalsFormMode | null;
  setForm: (form: GoalsFormMode | null) => void;
  onDone: () => void;
}) {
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
