import type {
  AnswerValue,
  AttributeSuggestionDto,
  LifeGoalsBody,
  OnboardingMethod,
  OnboardingStateDto,
  PlayerProfileBody,
  SeasonMode,
  TreeDraftNode,
  WeightSuggestionDto,
} from "@rlo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import { profileSaved } from "./player";

export const onboardingKey = ["onboarding"] as const;

export function useOnboarding() {
  return useQuery({
    queryKey: onboardingKey,
    queryFn: () => api<OnboardingStateDto>("/onboarding"),
  });
}

function useStateMutation<TInput>(request: (input: TInput) => Promise<OnboardingStateDto>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (state) => queryClient.setQueryData(onboardingKey, state),
  });
}

/** Step 1: date of birth and background. */
export function useSaveProfileStep() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profile: PlayerProfileBody) =>
      api<OnboardingStateDto>("/onboarding/profile", {
        method: "PUT",
        body: JSON.stringify(profile),
      }),
    onSuccess: (state) => {
      queryClient.setQueryData(onboardingKey, state);
      return profileSaved(queryClient, state.profile);
    },
  });
}

/** Step 2: life areas and goals. Empty lists skip it. */
export function useSaveGoals() {
  return useStateMutation((goals: LifeGoalsBody) =>
    api<OnboardingStateDto>("/onboarding/goals", { method: "PUT", body: JSON.stringify(goals) }),
  );
}

export function useSaveTree() {
  return useStateMutation((nodes: TreeDraftNode[]) =>
    api<OnboardingStateDto>("/onboarding/tree", {
      method: "PUT",
      body: JSON.stringify({ nodes }),
    }),
  );
}

export function useSaveWeights() {
  return useStateMutation((weights: { nodeId: string; weight: number }[]) =>
    api<OnboardingStateDto>("/onboarding/weights", {
      method: "PUT",
      body: JSON.stringify({ weights }),
    }),
  );
}

export function useSuggestWeights() {
  return useMutation({
    mutationFn: (priorities: string) =>
      api<WeightSuggestionDto>("/onboarding/weights/suggest", {
        method: "POST",
        body: JSON.stringify({ priorities }),
      }),
  });
}

export function useSuggestAttributes() {
  return useMutation({
    mutationFn: (input: { name: string; description: string; existing: string[] }) =>
      api<AttributeSuggestionDto[]>("/onboarding/attributes/suggest", {
        method: "POST",
        body: JSON.stringify(input),
      }),
  });
}

const post = (path: string, body?: unknown) => () =>
  api<OnboardingStateDto>(path, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** The scout's questions (Premium) or the Combine's standard ones (DESIGN.md §5.1). */
export function useGenerateQuestionnaire() {
  return useStateMutation((method: OnboardingMethod) =>
    post("/onboarding/questionnaire", { method })(),
  );
}

export function useSaveAnswers() {
  return useStateMutation((answers: Record<string, AnswerValue | null>) =>
    api<OnboardingStateDto>("/onboarding/answers", {
      method: "PUT",
      body: JSON.stringify({ answers }),
    }),
  );
}

export function useSubmitQuestionnaire() {
  return useStateMutation(() => post("/onboarding/questionnaire/submit")());
}

/** No message opens the conversation; afterwards each call sends the user's reply. */
export function useFollowup() {
  return useStateMutation((message: string | undefined) =>
    post("/onboarding/followup", message === undefined ? undefined : { message })(),
  );
}

export function useFinishFollowup() {
  return useStateMutation(() => post("/onboarding/followup/finish")());
}

/** No message opens the discovery conversation; afterwards each call sends the user's reply. */
export function useDiscovery() {
  return useStateMutation((message: string | undefined) =>
    post("/onboarding/discovery", message === undefined ? undefined : { message })(),
  );
}

export function useSkipDiscovery() {
  return useStateMutation(() => post("/onboarding/discovery/skip")());
}

export function useDraftTemplate() {
  return useStateMutation(() => post("/onboarding/template")());
}

/** The first season's mode (DESIGN.md §4.6); open until onboarding is complete. */
export function useSetOnboardingMode() {
  return useStateMutation((mode: SeasonMode) =>
    api<OnboardingStateDto>("/onboarding/mode", {
      method: "PUT",
      body: JSON.stringify({ mode }),
    }),
  );
}
