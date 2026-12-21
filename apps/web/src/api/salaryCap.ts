import type {
  CreateCapHabitBody,
  SalaryCapDto,
  SetCapLimitBody,
  UpdateCapHabitBody,
} from "@rlo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";

export const salaryCapKey = ["salary-cap"] as const;

/** The Salary Cap for a day and its week; `date` null is the user's today. */
export function useSalaryCap(date: string | null = null) {
  return useQuery({
    queryKey: [...salaryCapKey, date ?? "today"],
    queryFn: () => api<SalaryCapDto>(`/salary-cap${date ? `?date=${date}` : ""}`),
  });
}

function useCapMutation<TInput, TOutput>(request: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: salaryCapKey }),
        // Spending on a recapped day makes its recap out of date.
        queryClient.invalidateQueries({ queryKey: ["day"] }),
      ]),
  });
}

const put = (path: string, body: unknown) =>
  api<SalaryCapDto>(`/salary-cap${path}`, { method: "PUT", body: JSON.stringify(body) });

export function useSetCap() {
  return useCapMutation((cap: number) => put("", { cap }));
}

/** Adds a habit; the first one sets the cap along with it. */
export function useAddCapHabit() {
  return useCapMutation(async ({ cap, ...habit }: CreateCapHabitBody & { cap?: number }) => {
    const dto = await api<SalaryCapDto>("/salary-cap/habits", {
      method: "POST",
      body: JSON.stringify(habit),
    });
    return cap === undefined ? dto : put("", { cap });
  });
}

export function useUpdateCapHabit() {
  return useCapMutation(({ id, ...changes }: UpdateCapHabitBody & { id: string }) =>
    api<SalaryCapDto>(`/salary-cap/habits/${id}`, {
      method: "PATCH",
      body: JSON.stringify(changes),
    }),
  );
}

export function useSetCapLimit(id: string) {
  return useCapMutation((body: SetCapLimitBody) => put(`/habits/${id}/limit`, body));
}

export function useRemoveCapHabit() {
  return useCapMutation((id: string) =>
    api<null>(`/salary-cap/habits/${id}`, { method: "DELETE" }),
  );
}

export function useSaveCapEntry(date: string, habitId: string) {
  return useCapMutation((amount: number) => put(`/days/${date}/habits/${habitId}`, { amount }));
}

export function useSetCapClear(date: string) {
  return useCapMutation((clear: boolean) => put(`/days/${date}/clear`, { clear }));
}
