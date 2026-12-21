import type { PlayerProfileDto } from "@rlo/shared";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PlayerForm } from "./PlayerForm";

const empty: PlayerProfileDto = {
  birthDate: null,
  workStatus: null,
  occupation: null,
  education: null,
  country: null,
  region: null,
};
const yearsAgo = (n: number) => `${new Date().getFullYear() - n}-01-01`;

function setup(profile = empty) {
  const onSave = vi.fn();
  render(
    <PlayerForm profile={profile} onSave={onSave} saving={false} error={null} submitLabel="Save" />,
  );
  const enter = (date: string) =>
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: date } });
  const submit = () => fireEvent.click(screen.getByRole("button"));
  return { onSave, enter, submit };
}

it("needs a date of birth of 13 or over, and nothing else", () => {
  const { onSave, enter, submit } = setup();
  submit();
  expect(screen.getByRole("alert")).toHaveTextContent("Enter your date of birth");
  enter(yearsAgo(12));
  submit();
  expect(screen.getByRole("alert")).toHaveTextContent("at least 13");
  expect(onSave).not.toHaveBeenCalled();
  enter(yearsAgo(30));
  submit();
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ birthDate: yearsAgo(30) }));
});

it("asks twice before saving an under-18 date, then locks it", () => {
  const { onSave, enter, submit } = setup();
  enter(yearsAgo(15));
  submit();
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("You're 15");
  submit();
  expect(onSave).toHaveBeenCalledOnce();
});

it("keeps a minor's date fixed but lets them edit the rest", () => {
  const { onSave, submit } = setup({ ...empty, birthDate: yearsAgo(15) });
  expect(screen.getByLabelText("Date of birth")).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Work or school/), { target: { value: "student" } });
  submit();
  expect(onSave).toHaveBeenCalledWith({ ...empty, birthDate: undefined, workStatus: "student" });
});
