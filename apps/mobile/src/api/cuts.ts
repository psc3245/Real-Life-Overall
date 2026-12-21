import type {
  CreateCutBody,
  CreateCutEventBody,
  CutDetailDto,
  CutEventResultDto,
  CutsDto,
  MoveToCapBody,
  MoveToCutBody,
  SalaryCapDto,
  UpdateCutBody,
  UpdateCutEventBody,
} from "@rlo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { HapticKind } from "@/lib/haptics";
import { api } from "./client";
import { habitsKey } from "./days";
import { salaryCapKey } from "./salaryCap";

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

function useCutMutation<TInput, TOutput>(
  request: (input: TInput) => Promise<TOutput>,
  haptic?: HapticKind | ((input: TInput) => HapticKind),
  /** A cut this archives. */
  goneId?: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { haptic },
    mutationFn: request,
    // Cut habits are habits underneath, so days, stats and goals that count them change too.
    onSuccess: () =>
      Promise.all(
        [cutsKey, salaryCapKey, ["day"], habitsKey, ["objectives"]].map((queryKey) =>
          queryClient.invalidateQueries({
            queryKey,
            // Its page is about to close, and asking for it again would only fail.
            predicate: (q) => !goneId || q.queryKey[2] !== goneId || q.queryKey[1] !== "one",
          }),
        ),
      ),
  });
}

const send = <T>(method: string, path: string, body?: unknown) =>
  api<T>(`/cuts${path}`, { method, ...(body !== undefined && { body: JSON.stringify(body) }) });

export function useCreateCut() {
  return useCutMutation((body: CreateCutBody) => send<CutDetailDto>("POST", "", body), "success");
}

export function useUpdateCut(id: string) {
  return useCutMutation(
    (body: UpdateCutBody) => send<CutDetailDto>("PATCH", `/${id}`, body),
    "success",
  );
}

export function useStopCut(id: string) {
  return useCutMutation(() => send<null>("DELETE", `/${id}`), "remove", id);
}

/** Takes a habit off the cap and starts quitting it today. */
export function useMoveToCut(cappedId: string) {
  return useCutMutation(
    (body: MoveToCutBody) =>
      api<CutDetailDto>(`/salary-cap/habits/${cappedId}/cut`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    "success",
  );
}

/** Stops quitting a habit and puts it back on the cap. */
export function useMoveToCap(cutId: string) {
  return useCutMutation(
    (body: MoveToCapBody) => send<SalaryCapDto>("POST", `/${cutId}/cap`, body),
    "success",
    cutId,
  );
}

export function useLogCutEvent(id: string) {
  return useCutMutation(
    (body: CreateCutEventBody) => send<CutEventResultDto>("POST", `/${id}/events`, body),
    // Getting through an urge should feel like something; a slip just registers.
    (body) => (body.kind === "block" ? "success" : "tap"),
  );
}

export function useUpdateCutEvent(eventId: string) {
  return useCutMutation((body: UpdateCutEventBody) =>
    send<CutDetailDto>("PATCH", `/events/${eventId}`, body),
  );
}

export function useRemoveCutEvent() {
  return useCutMutation(
    (eventId: string) => send<CutDetailDto>("DELETE", `/events/${eventId}`),
    "remove",
  );
}
