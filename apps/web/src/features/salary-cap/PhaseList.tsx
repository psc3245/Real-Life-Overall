import type { HabitPhaseDto } from "@rlo/shared";
import { shortDate } from "../../lib/format";
import { useTalk } from "../../lib/talk";

/** What a habit was before it moved between the cap and cut. */
export function PhaseList({ phases }: { phases: HabitPhaseDto[] }) {
  const talk = useTalk();
  if (!phases.length) return null;
  return (
    <div className="text-sm">
      <p className="text-xs uppercase tracking-wider text-court-500">Before this</p>
      <ul>
        {phases.map((p) => (
          <li key={p.id} className="flex flex-wrap gap-x-3 py-1 text-court-300">
            <span>{p.kind === "cap" ? talk.salaryCap : talk.cuts}</span>
            <span className="text-court-500">
              {shortDate(p.from)} – {shortDate(p.to)}, {p.to.slice(0, 4)}
            </span>
            <span>{p.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
