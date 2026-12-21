import {
  cleanTotalText,
  CUT_TRIGGERS,
  MAX_CUT_NOTE,
  MAX_CUT_TRIGGER,
  type CutDto,
  type CutEventDto,
  type CutEventKind,
} from "@rlo/shared";
import { useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { useLogCutEvent, useRemoveCutEvent, useUpdateCutEvent } from "@/api/cuts";
import { haptics } from "@/lib/haptics";
import { useTalk } from "@/lib/talk";
import { colors, space } from "@/lib/theme";
import { Chip, FormRow } from "../controls";
import { TimeField } from "../TimeField";
import { Body, Button, ErrorNote, Field, Label, Muted, TextLink } from "../ui";

/** One tap logs an urge resisted or a slip; the details after that are optional. */
export function CutActions({
  cut,
  date,
  today,
  editable,
}: {
  cut: CutDto;
  date: string;
  today: string;
  editable: boolean;
}) {
  const talk = useTalk();
  const log = useLogCutEvent(cut.id);
  const [event, setEvent] = useState<CutEventDto | null>(null);
  if (!cut.day.started) return null;

  const add = (kind: CutEventKind) => {
    const now = new Date();
    // "Now" only means something on the day itself.
    const minutes = date === today ? now.getHours() * 60 + now.getMinutes() : null;
    log.mutate(
      { kind, date, minutes },
      {
        onSuccess: ({ eventId }) =>
          setEvent({ id: eventId, kind, date, minutes, trigger: null, note: null }),
      },
    );
  };

  return (
    <View style={{ gap: space.md }}>
      {event ? (
        <CutEventForm key={event.id} cut={cut} event={event} fresh onDone={() => setEvent(null)} />
      ) : (
        <View style={styles.buttons}>
          <View style={{ flex: 3 }}>
            <Button
              title={talk.blockAction}
              variant="ghost"
              disabled={!editable || log.isPending}
              onPress={() => add("block")}
            />
          </View>
          <View style={{ flex: 2 }}>
            <Button
              title="I slipped"
              variant="danger"
              disabled={!editable || log.isPending}
              onPress={() => add("slip")}
            />
          </View>
        </View>
      )}
      <ErrorNote error={log.error} />
    </View>
  );
}

/** What set it off, when, and a note. Everything is optional and saves as it's entered. */
export function CutEventForm({
  cut,
  event,
  fresh = false,
  onDone,
}: {
  cut: CutDto;
  event: CutEventDto;
  /** Just logged: show the reason, the replacement and Undo. */
  fresh?: boolean;
  onDone: () => void;
}) {
  const save = useUpdateCutEvent(event.id);
  const remove = useRemoveCutEvent();
  const [trigger, setTrigger] = useState(event.trigger ?? "");
  const [minutes, setMinutes] = useState(event.minutes);
  const [note, setNote] = useState(event.note ?? "");
  const preset = CUT_TRIGGERS.includes(trigger);
  const [other, setOther] = useState(preset ? "" : trigger);
  const total = cleanTotalText(cut.streaks);

  const pick = (value: string) => {
    if (value === trigger) return;
    setTrigger(value);
    save.mutate({ trigger: value || null });
  };
  /** Closing the keyboard saves the field being typed in, so let that happen before leaving. */
  const done = () => {
    Keyboard.dismiss();
    setTimeout(onDone, 100);
  };

  return (
    <View style={styles.form}>
      {fresh && (
        <>
          <Body>
            {event.kind === "block"
              ? "Logged. You got through that one."
              : `Logged. It's one day${total ? `: ${total} in all` : ""}.`}
          </Body>
          {cut.reason ? (
            <View style={styles.reason}>
              <Label>Why you&apos;re quitting</Label>
              <Body>{cut.reason}</Body>
            </View>
          ) : null}
          {cut.replacement && (
            <TextLink href="/log">Do this instead: {cut.replacement.name} →</TextLink>
          )}
        </>
      )}
      <FormRow label="What set it off? (optional)">
        <View style={styles.wrap}>
          {CUT_TRIGGERS.map((t) => (
            <Chip
              key={t}
              label={t}
              selected={trigger === t}
              onPress={() => {
                haptics.tap();
                setOther("");
                pick(trigger === t ? "" : t);
              }}
            />
          ))}
        </View>
        <Field
          accessibilityLabel="Something else"
          placeholder="Something else"
          value={other}
          maxLength={MAX_CUT_TRIGGER}
          onChangeText={setOther}
          onEndEditing={() => {
            const value = other.trim();
            if (value || !preset) pick(value);
          }}
        />
      </FormRow>
      <FormRow label="Time">
        <TimeField
          accessibilityLabel="Time"
          value={minutes}
          onChange={(m) => {
            setMinutes(m);
            save.mutate({ minutes: m });
          }}
        />
      </FormRow>
      <FormRow label="Note">
        <Field
          accessibilityLabel="Note"
          value={note}
          maxLength={MAX_CUT_NOTE}
          onChangeText={setNote}
          onEndEditing={() => note.trim() !== (event.note ?? "") && save.mutate({ note })}
        />
      </FormRow>
      <ErrorNote error={save.error ?? remove.error} />
      <View style={styles.buttons}>
        <View style={{ flex: 1 }}>
          <Button title="Done" onPress={done} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title={fresh ? "Undo" : "Remove"}
            variant="ghost"
            busy={remove.isPending}
            onPress={() => remove.mutate(event.id, { onSuccess: onDone })}
          />
        </View>
      </View>
    </View>
  );
}

export function SafetyNote({ text }: { text: string }) {
  return (
    <View style={styles.note}>
      <Muted>{text}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: "row", gap: space.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, paddingBottom: space.xs },
  form: {
    gap: space.md,
    borderWidth: 1,
    borderColor: colors.court700,
    borderRadius: 12,
    padding: space.md,
    backgroundColor: colors.court950,
  },
  reason: { borderLeftWidth: 2, borderLeftColor: colors.neon, paddingLeft: space.md, gap: 2 },
  note: { borderWidth: 1, borderColor: colors.court500, borderRadius: 10, padding: space.md },
});
