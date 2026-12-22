import { areaName, GOAL_HORIZON_LABELS, GOAL_HORIZONS, type LifeGoals } from "@rlo/shared";
import { Button } from "../../components/Button";

/** What the scout has heard so far, with a way to correct it. */
export function GoalsList({
  goals,
  disabled,
  onEdit,
}: {
  goals: LifeGoals | null;
  disabled: boolean;
  onEdit: () => void;
}) {
  const empty = !goals?.areas.length && !goals?.goals.length;
  return (
    <section
      aria-label="Your goals so far"
      className="space-y-4 rounded-xl border border-court-700 bg-court-900/70 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg uppercase tracking-wider">Your goals so far</h2>
        {!empty && (
          <Button variant="ghost" className="px-0" disabled={disabled} onClick={onEdit}>
            Edit
          </Button>
        )}
      </div>
      {empty ? (
        <p className="text-sm text-court-500">
          Your areas and goals show up here as you talk. You can fix anything that's off.
        </p>
      ) : (
        <>
          {goals.areas.length > 0 && (
            <ul aria-label="Areas" className="flex flex-wrap gap-2">
              {goals.areas.map((a) => (
                <li key={a} className="rounded-full border border-court-700 px-3 py-1 text-sm">
                  {areaName(a)}
                </li>
              ))}
            </ul>
          )}
          {GOAL_HORIZONS.map((h) => {
            const mine = goals.goals.filter((g) => g.horizon === h);
            if (!mine.length) return null;
            return (
              <div key={h}>
                <h3 className="text-sm text-court-500">{GOAL_HORIZON_LABELS[h]}</h3>
                <ul className="mt-1 space-y-1">
                  {mine.map((g) => (
                    <li key={g.text} className="break-words">
                      {g.text}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
