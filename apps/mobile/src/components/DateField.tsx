import { isValidDate } from "@rlo/shared";
import { useState } from "react";
import { View } from "react-native";
import { space } from "@/lib/theme";
import { Field } from "./ui";

/** Month, day and year as numbers; null until they make a real date. */
export function DateField({
  name,
  value,
  onChange,
  disabled = false,
}: {
  /** Which date this is, for screen readers: "Birth", "Quit". */
  name: string;
  value: string | null;
  onChange: (date: string | null) => void;
  disabled?: boolean;
}) {
  const [parts, setParts] = useState(() => {
    const [year = "", month = "", day = ""] = value?.split("-") ?? [];
    return { month, day, year };
  });
  const edit = (key: keyof typeof parts, text: string) => {
    const next = { ...parts, [key]: text.replace(/\D/g, "") };
    setParts(next);
    const date = `${next.year}-${next.month.padStart(2, "0")}-${next.day.padStart(2, "0")}`;
    onChange(isValidDate(date) ? date : null);
  };
  return (
    <View style={{ flexDirection: "row", gap: space.sm }}>
      {(["month", "day", "year"] as const).map((key) => (
        <Field
          key={key}
          accessibilityLabel={`${name} ${key}`}
          value={parts[key]}
          editable={!disabled}
          placeholder={key[0]!.toUpperCase() + key.slice(1)}
          keyboardType="number-pad"
          maxLength={key === "year" ? 4 : 2}
          onChangeText={(t) => edit(key, t)}
          style={{ flex: key === "year" ? 1.4 : 1, opacity: disabled ? 0.5 : 1 }}
        />
      ))}
    </View>
  );
}
