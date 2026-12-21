import { useState } from "react";
import { useLocation } from "react-router";
import { useMe } from "../../api/hooks";
import { usePlayerProfile, useSavePlayerProfile } from "../../api/player";
import { useRatings } from "../../api/ratings";
import { Button } from "../../components/Button";
import { Modal } from "../../components/Modal";
import { PlayerForm } from "./PlayerForm";

/**
 * Players from before onboarding asked get asked here, once per visit until they answer. Their
 * card stays private meanwhile (DESIGN.md §4.9).
 */
export function BirthDatePrompt() {
  const me = useMe();
  const ratings = useRatings();
  const { pathname } = useLocation();
  const [later, setLater] = useState(false);
  const open =
    me.data?.ageStatus === "unknown" && !!ratings.data && !later && pathname !== "/onboarding";
  return (
    <Modal open={open} onClose={() => setLater(true)} label="Your date of birth">
      <Ask onLater={() => setLater(true)} />
    </Modal>
  );
}

function Ask({ onLater }: { onLater: () => void }) {
  const profile = usePlayerProfile();
  const save = useSavePlayerProfile();
  if (!profile.data) return <p className="text-court-500">Loading…</p>;
  return (
    <div className="space-y-4">
      <h2 className="font-display text-2xl font-bold uppercase">When were you born?</h2>
      <p className="text-sm text-court-300">
        Ratings now compare you with people your age. Until you answer, your card stays private and
        off the leaderboards. Nobody else sees your date of birth.
      </p>
      <PlayerForm
        profile={profile.data}
        birthDateOnly
        submitLabel="Save"
        saving={save.isPending}
        error={save.error}
        onSave={(changes) => save.mutate(changes)}
      >
        <Button variant="ghost" onClick={onLater}>
          Not now
        </Button>
      </PlayerForm>
    </div>
  );
}
