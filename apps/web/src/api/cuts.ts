import type {
  CreateCutBody,
  CreateCutEventBody,
  CutDetailDto,
  CutEventResultDto,
  CutsDto,
  UpdateCutBody,
  UpdateCutEventBody,
} from "@rlo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import { habitsKey } from "./days";

export const cutsKey = ["cuts"] as const;

/** Habits being quit, with what was logged on `date` (null is the user's today). */
export function useCuts(date: string | null = null) {
  return useQuery({
    queryKey: [...cutsKey, "list", date ?? "today"],
    queryFn: () => api<CutsDto>(`/cuts${date ? `?date=${date}` : ""}`),
  });
}

export function useCut(id: string) {
  return useQuery({
    queryKey: [...cutsKey, "one", id],
    queryFn: () => api<CutDetailDto>(`/cuts/${id}`),
  });
}

function useCutMutation<TInput, TOutput>(request: (input: TInput) => Promise<TOutput>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    // Cut habits are habits underneath, so days, stats and goals that count them change too.
    onSuccess: () =>
      Promise.all(
        [cutsKey, ["day"], habitsKey, ["objectives"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

const send = <T>(method: string, path: string, body?: unknown) =>
  api<T>(`/cuts${path}`, { method, ...(body !== undefined && { body: JSON.stringify(body) }) });

export function useCreateCut() {
  return useCutMutation((body: CreateCutBody) => send<CutDetailDto>("POST", "", body));
}

export function useUpdateCut(id: string) {
  return useCutMutation((body: UpdateCutBody) => send<CutDetailDto>("PATCH", `/${id}`, body));
}

export function useStopCut() {
  return useCutMutation((id: string) => send<null>("DELETE", `/${id}`));
}

export function useLogCutEvent(id: string) {
  return useCutMutation((body: CreateCutEventBody) =>
    send<CutEventResultDto>("POST", `/${id}/events`, body),
  );
}

export function useUpdateCutEvent(eventId: string) {
  return useCutMutation((body: UpdateCutEventBody) =>
    send<CutDetailDto>("PATCH", `/events/${eventId}`, body),
  );
}

export function useRemoveCutEvent() {
  return useCutMutation((eventId: string) => send<CutDetailDto>("DELETE", `/events/${eventId}`));
}
