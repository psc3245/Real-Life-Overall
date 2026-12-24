import type {
  LeaderboardDto,
  OnboardingStateDto,
  ProfileDto,
  RatingsDto,
  SeasonCardDto,
  SeasonSetupDto,
} from "@rlo/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ratingEvents, seasons, users } from "../src/db/schema";
import { createRatedApp, json } from "./flows";
import { createTestApp } from "./helpers";

const body = async <T>(res: Response) => (await res.json()) as T;

/** Only the app's clock: Postgres keeps the real one. */
const setToday = (date: string) => vi.setSystemTime(new Date(`${date}T12:00:00Z`));

describe("preseason", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A player rated on `date`, with the ledger dated to match. */
  async function ratedOn(date: string) {
    setToday(date);
    const t = await createRatedApp([], { keepPreseason: true });
    await t.db.update(ratingEvents).set({ createdAt: new Date(`${date}T12:00:00Z`) });
    return t;
  }
  type App = Awaited<ReturnType<typeof ratedOn>>;
  const ratings = async (t: App) => body<RatingsDto>(await t.request("/ratings"));
  const board = async (t: App, user = "tester") =>
    body<LeaderboardDto>(await t.request("/leaderboards?scope=friends", { user }));

  it("starts for players rated in the season's last 5 days, and not before", async () => {
    expect((await ratings(await ratedOn("2027-01-26"))).season.preseason).toBe(false);
    expect((await ratings(await ratedOn("2027-01-27"))).season).toMatchObject({
      label: "2027-01",
      preseason: true,
    });
  });

  it("follows the calendar until the player is rated", async () => {
    setToday("2027-01-26");
    const t = await createTestApp();
    const state = async () => body<OnboardingStateDto>(await t.request("/onboarding"));
    expect((await state()).season.preseason).toBe(false);
    setToday("2027-01-31");
    expect((await state()).season).toMatchObject({ label: "2027-01", preseason: true });
    setToday("2027-02-01");
    expect((await state()).season).toMatchObject({ label: "2027-02", preseason: false });
  });

  it("keeps the player off boards, and labels their card", async () => {
    const t = await ratedOn("2027-01-29");
    await ratings(t);
    const mine = await board(t);
    expect(mine).toMatchObject({ entries: [], me: null, preseasonEndsOn: "2027-01-31" });

    await t.request("/me", { user: "pal" });
    await t.request("/friends/pal", { method: "POST" });
    await t.request("/friends/tester", { user: "pal", method: "POST" });
    await t.request("/me", { method: "PATCH", ...json({ profileVisibility: "public" }) });
    expect(await board(t, "pal")).toMatchObject({ entries: [], preseasonEndsOn: null });
    const [me] = await t.db.select().from(users).where(eq(users.username, "tester"));
    const profile = await body<ProfileDto>(await t.request(`/profiles/${me!.username}`));
    expect(profile.card?.seasonLabel).toBe("Preseason");
  });

  it("rolls into a first full season with ratings kept, growth at 0 and no season card", async () => {
    const t = await ratedOn("2027-01-29");
    await t.db.update(seasons).set({ mode: "rating" });
    const before = await ratings(t);
    const cardio = before.nodes.find((n) => n.name === "Cardio")!;

    setToday("2027-02-01");
    const after = await ratings(t);
    expect(after.season).toMatchObject({ label: "2027-02", preseason: false, status: "active" });
    expect(after.nodes.find((n) => n.name === "Cardio")).toMatchObject({
      value: cardio.value,
      rationale: "Carried over from preseason.",
    });
    expect(await body<SeasonCardDto[]>(await t.request("/seasons"))).toEqual([]);
    expect(await body<SeasonSetupDto>(await t.request("/seasons/setup"))).toMatchObject({
      label: "2027-02",
      editable: true,
      first: true,
      previous: null,
    });
    const now = await board(t);
    expect(now.preseasonEndsOn).toBeNull();
    expect(now.entries.map((e) => e.username)).toEqual(["tester"]);
  });

  it("starts growth again from 0", async () => {
    const t = await ratedOn("2027-01-29");
    await t.db.update(seasons).set({ mode: "growth" });
    await t.db.insert(ratingEvents).values({
      nodeId: t.nodeId("Cardio"),
      seasonId: (await t.db.select().from(seasons))[0]!.id,
      delta: 2,
      source: "daily_recap",
      reason: "Ran.",
    });
    const cardio = (r: RatingsDto) => r.nodes.find((n) => n.name === "Cardio")!;
    const before = cardio(await ratings(t));
    expect(before.value).toBe(2);
    setToday("2027-02-01");
    expect(cardio(await ratings(t))).toMatchObject({ value: 0, rating: before.rating });
  });
});
