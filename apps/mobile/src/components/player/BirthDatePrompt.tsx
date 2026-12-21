import { usePathname } from "expo-router";
import { useState } from "react";
import { ScrollView } from "react-native";
import { useMe } from "@/api/hooks";
import { usePlayerProfile, useSavePlayerProfile } from "@/api/player";
import { useRatings } from "@/api/ratings";
import { Sheet } from "@/components/Sheet";
import { ErrorNote, Muted } from "@/components/ui";
import { space } from "@/lib/theme";
import { PlayerForm } from "./PlayerForm";

/**
 * Players from before onboarding asked get asked here, once per launch until they answer. Their
 * card stays private meanwhile (DESIGN.md §4.9).
 */
export function BirthDatePrompt() {
  const me = useMe();
  const ratings = useRatings();
  const pathname = usePathname();
  const [later, setLater] = useState(false);
  const open =
    me.data?.ageStatus === "unknown" && !!ratings.data && !later && pathname !== "/onboarding";
  return (
    <Sheet open={open} title="Your birthday" onClose={() => setLater(true)}>
      {open && <Ask />}
    </Sheet>
  );
}

function Ask() {
  const profile = usePlayerProfile();
  const save = useSavePlayerProfile();
  return (
    <ScrollView
      contentContainerStyle={{ gap: space.lg }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Muted>
        Ratings now compare you with people your age. Until you answer, your card stays private and
        off the leaderboards. Nobody else sees your date of birth.
      </Muted>
      <ErrorNote error={profile.error} onRetry={() => void profile.refetch()} />
      {profile.data && (
        <PlayerForm
          profile={profile.data}
          birthDateOnly
          submitLabel="Save"
          saving={save.isPending}
          error={save.error}
          onSave={(changes) => save.mutate(changes)}
        />
      )}
    </ScrollView>
  );
}
