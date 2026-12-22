import { MIN_DISCOVERY_ANSWERS, type OnboardingStateDto } from "@rlo/shared";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useDiscovery, useDraftTemplate } from "@/api/onboarding";
import { Button, ErrorNote, Muted } from "@/components/ui";
import { useTalk } from "@/lib/talk";
import { colors, space } from "@/lib/theme";
import { Chat } from "./Chat";
import type { GoalsFormMode } from "./GoalsForm";
import { GoalsList } from "./GoalsList";

const DRAFTING = [
  "Reading your conversation…",
  "Choosing your categories…",
  "Weighing what matters…",
];

/** The scout asks what they want and why, keeps a list of it, then drafts their rating tree. */
export function GoalsChat({
  state,
  onForm,
  onDrafted,
}: {
  state: OnboardingStateDto;
  /** Opens the form: to correct the list, or to build by hand instead. */
  onForm: (mode: GoalsFormMode) => void;
  onDrafted: () => void;
}) {
  const talk = useTalk();
  const chat = useDiscovery();
  const draft = useDraftTemplate();
  const [line, setLine] = useState(0);
  const opened = useRef(false);
  const { messages, done } = state.discovery;
  const answers = messages.filter((m) => m.role === "user").length;
  const busy = chat.isPending || draft.isPending;

  // Open the conversation once.
  useEffect(() => {
    if (messages.length === 0 && !opened.current) {
      opened.current = true;
      chat.mutate(undefined);
    }
  }, [messages.length, chat]);

  useEffect(() => {
    if (!draft.isPending) return;
    const timer = setInterval(() => setLine((l) => (l + 1) % DRAFTING.length), 3500);
    return () => clearInterval(timer);
  }, [draft.isPending]);

  return (
    <View style={{ gap: space.lg }}>
      <Muted>
        Tell {talk.scout} what you want, long term and in the next six months. Your goals decide
        what gets measured and how much it counts. Then it drafts your rating tree for you to edit.
      </Muted>
      {done ? (
        <View style={{ gap: space.sm }}>
          {messages.map((m, i) => (
            <Muted key={i} style={m.role === "user" ? { color: colors.court100 } : undefined}>
              {m.content}
            </Muted>
          ))}
        </View>
      ) : (
        <Chat
          messages={messages}
          pendingReply={chat.isPending ? chat.variables : undefined}
          waiting={chat.isPending}
          disabled={messages.length === 0 || draft.isPending}
          onSend={(message, restore) => chat.mutate(message, { onError: restore })}
        />
      )}
      <ErrorNote error={chat.error} />
      {chat.isError && messages.length === 0 && (
        <Button title="Try again" variant="ghost" onPress={() => chat.mutate(undefined)} />
      )}

      <GoalsList goals={state.goals} disabled={busy} onEdit={() => onForm("edit")} />

      {answers < MIN_DISCOVERY_ANSWERS && (
        <Muted style={{ color: colors.court500 }}>
          Answer {MIN_DISCOVERY_ANSWERS - answers} more to draft your tree.
        </Muted>
      )}
      <Button
        title={draft.isPending ? DRAFTING[line]! : "Draft my tree"}
        variant={done ? "primary" : "ghost"}
        disabled={answers < MIN_DISCOVERY_ANSWERS || busy}
        onPress={() => draft.mutate(undefined, { onSuccess: onDrafted })}
      />
      {draft.isPending && <Muted>This can take up to a minute.</Muted>}
      <Button
        title="I'll do it myself"
        variant="ghost"
        disabled={busy}
        onPress={() => onForm("build")}
      />
      <ErrorNote error={draft.error} />
    </View>
  );
}
