import { MAX_CUTS } from "@rlo/shared";
import { useState } from "react";
import { View } from "react-native";
import { useCuts } from "@/api/cuts";
import { useTalk } from "@/lib/talk";
import { space } from "@/lib/theme";
import { Button, ErrorNote, Muted, Section } from "../ui";
import { CutActions } from "./CutActions";
import { CutSummary } from "./CutCard";
import { CutForm } from "./CutForm";

/** The habits view's list of habits being quit. */
export function CutSection() {
  const talk = useTalk();
  const cuts = useCuts();
  const [adding, setAdding] = useState(false);
  if (cuts.isError) return <ErrorNote error={cuts.error} onRetry={() => void cuts.refetch()} />;
  if (!cuts.data) return null;
  const { today, date, editable, cuts: list } = cuts.data;
  return (
    <Section title={talk.cuts}>
      <Muted>
        {list.length
          ? "Bad habits you're quitting."
          : "For things you want none of. Write down why, log the urges you get through, and see " +
            "what sets them off. A slip never erases your clean days."}
      </Muted>
      {list.map((c) => (
        <View key={c.id} style={{ gap: space.md }}>
          <CutSummary cut={c} />
          <CutActions cut={c} date={date} today={today} editable={editable} />
        </View>
      ))}
      {adding ? (
        <CutForm today={today} onDone={() => setAdding(false)} onCancel={() => setAdding(false)} />
      ) : (
        list.length < MAX_CUTS && (
          <Button title="+ Cut a habit" variant="ghost" onPress={() => setAdding(true)} />
        )
      )}
    </Section>
  );
}
