import type { OnboardingStateDto } from "@rlo/shared";
import { View } from "react-native";
import { useSaveProfileStep } from "@/api/onboarding";
import { PlayerForm } from "@/components/player/PlayerForm";
import { Muted } from "@/components/ui";
import { space } from "@/lib/theme";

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
    <View style={{ gap: space.lg }}>
      <Muted>
        Your age sets who your ratings are compared with. The rest is optional: it helps us ask
        better questions and never raises or lowers a rating. Only you can see any of it.
      </Muted>
      <PlayerForm
        profile={state.profile}
        submitLabel="Next: your goals"
        saving={save.isPending}
        error={save.error}
        onSave={(profile) => save.mutate(profile, { onSuccess: onSaved })}
      />
    </View>
  );
}
