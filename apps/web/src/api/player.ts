import type { PlayerProfileBody, PlayerProfileDto } from "@rlo/shared";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "./client";
import { queryKeys } from "./hooks";

export const playerProfileKey = ["player-profile"] as const;

/** Date of birth and background: only ever the signed-in player's own (DESIGN.md §5.10). */
export function usePlayerProfile() {
  return useQuery({
    queryKey: playerProfileKey,
    queryFn: () => api<PlayerProfileDto>("/me/profile"),
  });
}

/** A date of birth decides what the player can share, so /me and the social pages refetch. */
export async function profileSaved(queryClient: QueryClient, profile: PlayerProfileDto) {
  queryClient.setQueryData(playerProfileKey, profile);
  await Promise.all(
    [queryKeys.me, ["friends"], ["profile"], ["leaderboard"]].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );
}

export function useSavePlayerProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: PlayerProfileBody) =>
      api<PlayerProfileDto>("/me/profile", { method: "PATCH", body: JSON.stringify(changes) }),
    onSuccess: (profile) => profileSaved(queryClient, profile),
  });
}
