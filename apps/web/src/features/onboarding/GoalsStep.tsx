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
import { useAccount } from "../../api/account";
import { useSaveGoals } from "../../api/onboarding";
import { Button } from "../../components/Button";
import { compactFieldClass } from "../../components/form";
import { useTalk } from "../../lib/talk";
import { ErrorNote } from "./ErrorNote";

const PLACEHOLDERS: Record<GoalHorizon, string> = {
  long: "e.g. Own a home, or stay fit enough to hike at 70",
  short: "e.g. Run a 10k, or save $3,000",
};
const EMPTY: Omit<LifeGoal, "horizon"> = { text: "", area: null };

/** Step 2: the parts of life that matter, and goals for the long run and the next six months. */
export function GoalsStep({ state, onSaved }: { state: OnboardingStateDto; onSaved: () => void }) {
  const talk = useTalk();
  const { premium } = useAccount();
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
    if (!name) return;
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
  const submit = (body: { areas: string[]; goals: LifeGoal[] }) =>
    save.mutate(body, { onSuccess: onSaved });

  return (
    <form
      className="space-y-8"
      aria-label="Your goals"
      onSubmit={(e) => {
        e.preventDefault();
        submit({
          areas,
          goals: written.map((g) => ({
            ...g,
            area: g.area && areas.includes(g.area) ? g.area : null,
          })),
        });
      }}
    >
      <p className="max-w-2xl text-court-300">
        Your goals decide what gets measured and how much it counts. Setting one doesn't earn
        points; working toward it does.
      </p>

      <fieldset className="space-y-3">
        <legend className="font-display text-xl uppercase tracking-wider">
          Which parts of life matter most?
        </legend>
        <div className="flex flex-wrap gap-2">
          {choices.map((a) => {
            const on = areas.includes(a);
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                disabled={!on && full}
                onClick={() => toggle(a)}
                className={`rounded-full border px-4 py-1.5 text-sm transition disabled:opacity-50 ${on ? "border-neon bg-neon/10 text-neon" : "border-court-700 text-court-300 hover:border-court-500"}`}
              >
                {areaName(a)}
              </button>
            );
          })}
        </div>
        <div className="flex max-w-sm gap-2">
          <input
            aria-label="Another area"
            value={custom}
            maxLength={MAX_NODE_NAME_LENGTH}
            placeholder="Something else, e.g. Faith"
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              addCustom();
            }}
            className={`${compactFieldClass} min-w-0 flex-1`}
          />
          <Button disabled={!custom.trim() || full} onClick={addCustom}>
            Add
          </Button>
        </div>
      </fieldset>

      {GOAL_HORIZONS.map((horizon) => {
        const count = goals.filter((g) => g.horizon === horizon).length;
        return (
          <fieldset key={horizon} className="space-y-3">
            <legend className="font-display text-xl uppercase tracking-wider">
              {GOAL_HORIZON_LABELS[horizon]}
            </legend>
            <p className="text-sm text-court-500">{GOAL_HORIZON_DETAILS[horizon]}</p>
            {goals.map((g, i) => {
              if (g.horizon !== horizon) return null;
              const n = goals.slice(0, i + 1).filter((x) => x.horizon === horizon).length;
              const name = `${horizon === "long" ? "Long-term" : "Short-term"} goal ${n}`;
              const update = (changes: Partial<LifeGoal>) =>
                setGoals(goals.map((x, j) => (j === i ? { ...x, ...changes } : x)));
              return (
                <div key={i} className="flex flex-wrap gap-2">
                  <input
                    aria-label={name}
                    value={g.text}
                    maxLength={MAX_REPORT_LINE}
                    placeholder={PLACEHOLDERS[horizon]}
                    onChange={(e) => update({ text: e.target.value })}
                    className={`${compactFieldClass} min-w-0 flex-1 basis-64`}
                  />
                  {areas.length > 0 && (
                    <select
                      aria-label={`${name}: area`}
                      value={g.area && areas.includes(g.area) ? g.area : ""}
                      onChange={(e) => update({ area: e.target.value || null })}
                      className={compactFieldClass}
                    >
                      <option value="">No area</option>
                      {areas.map((a) => (
                        <option key={a} value={a}>
                          {areaName(a)}
                        </option>
                      ))}
                    </select>
                  )}
                  {count > 1 && (
                    <Button
                      variant="ghost"
                      aria-label={`Remove ${name.toLowerCase()}`}
                      onClick={() => setGoals(goals.filter((_, j) => j !== i))}
                    >
                      ✕
                    </Button>
                  )}
                </div>
              );
            })}
            {count < MAX_GOALS_PER_HORIZON && (
              <Button
                variant="ghost"
                className="px-0"
                onClick={() => setGoals([...goals, { ...EMPTY, horizon }])}
              >
                + Add another
              </Button>
            )}
          </fieldset>
        );
      })}

      <ErrorNote error={save.error} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-court-800 pt-4">
        <Button
          variant="ghost"
          disabled={save.isPending}
          onClick={() => submit({ areas: [], goals: [] })}
        >
          Skip for now
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="px-6 py-3 text-base"
          disabled={save.isPending || (!areas.length && !written.length)}
        >
          {save.isPending
            ? "Saving…"
            : premium
              ? `Next: talk to ${talk.scout}`
              : "Next: build your tree"}
        </Button>
      </div>
    </form>
  );
}
