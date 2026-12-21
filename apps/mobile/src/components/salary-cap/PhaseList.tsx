import type { HabitPhaseDto } from "@rlo/shared";
import { View } from "react-native";
import { shortDate } from "@/lib/format";
import { useTalk } from "@/lib/talk";
import { Label, Muted } from "../ui";

/** What a habit was before it moved between the cap and cut. */
export function PhaseList({ phases }: { phases: HabitPhaseDto[] }) {
  const talk = useTalk();
  if (!phases.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Label>Before this</Label>
      {phases.map((p) => (
        <Muted key={p.id}>
          {p.kind === "cap" ? talk.salaryCap : talk.cuts}, {shortDate(p.from)} – {shortDate(p.to)},{" "}
          {p.to.slice(0, 4)} · {p.detail}
        </Muted>
      ))}
    </View>
  );
}
