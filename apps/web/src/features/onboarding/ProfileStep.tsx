import type { OnboardingStateDto } from "@rlo/shared";
import { useSaveProfileStep } from "../../api/onboarding";
import { PlayerForm } from "../player/PlayerForm";

/** Step 1: who's playing. Only the date of birth is required (DESIGN.md §5.10). */
export function ProfileStep({
  state,
  onSaved,
}: {
  state: OnboardingStateDto;
  onSaved: () => void;
}) {
  const save = useSaveProfileStep();
  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-court-300">
        Your age sets who your ratings are compared with. The rest is optional: it helps us ask
        better questions and never raises or lowers a rating. Only you can see any of it.
      </p>
      <PlayerForm
        profile={state.profile}
        submitLabel="Next: your goals"
        saving={save.isPending}
        error={save.error}
        onSave={(profile) => save.mutate(profile, { onSuccess: onSaved })}
      />
    </div>
  );
}
