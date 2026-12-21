import {
  createCapHabitBodySchema,
  dateParamSchema,
  saveCapClearBodySchema,
  saveCapEntryBodySchema,
  moveToCutBodySchema,
  setCapBodySchema,
  setCapLimitBodySchema,
  updateCapHabitBodySchema,
} from "@rlo/shared";
import { Hono } from "hono";
import type { AppEnv } from "../context";
import { moveToCut } from "../services/habit-move-service";
import * as cap from "../services/salary-cap-service";
import { idParam, parseJson } from "../validation";

/** The Salary Cap: a weekly budget for bad habits (DESIGN.md §7.17). */
export const salaryCapRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const date = dateParamSchema.optional().parse(c.req.query("date"));
    return c.json(await cap.getSalaryCap(c.get("db"), c.get("userId"), date));
  })
  .put("/", async (c) => {
    const body = await parseJson(c, setCapBodySchema);
    return c.json(await cap.setCap(c.get("db"), c.get("userId"), body.cap));
  })
  .post("/habits", async (c) => {
    const body = await parseJson(c, createCapHabitBodySchema);
    return c.json(await cap.createCapHabit(c.get("db"), c.get("userId"), body), 201);
  })
  .patch("/habits/:id", async (c) => {
    const body = await parseJson(c, updateCapHabitBodySchema);
    return c.json(
      await cap.updateCapHabit(c.get("db"), c.get("userId"), idParam(c, "id", "Habit"), body),
    );
  })
  .delete("/habits/:id", async (c) => {
    await cap.removeCapHabit(c.get("db"), c.get("userId"), idParam(c, "id", "Habit"));
    return c.body(null, 204);
  })
  .put("/habits/:id/limit", async (c) => {
    const body = await parseJson(c, setCapLimitBodySchema);
    const id = idParam(c, "id", "Habit");
    return c.json(await cap.setCapLimit(c.get("db"), c.get("userId"), id, body));
  })
  .post("/habits/:id/cut", async (c) => {
    const body = await parseJson(c, moveToCutBodySchema);
    const id = idParam(c, "id", "Habit");
    return c.json(await moveToCut(c.get("db"), c.get("userId"), id, body), 201);
  })
  .put("/days/:date/habits/:id", async (c) => {
    const date = dateParamSchema.parse(c.req.param("date"));
    const { amount } = await parseJson(c, saveCapEntryBodySchema);
    const id = idParam(c, "id", "Habit");
    return c.json(await cap.saveCapEntry(c.get("db"), c.get("userId"), date, id, amount));
  })
  .put("/days/:date/clear", async (c) => {
    const date = dateParamSchema.parse(c.req.param("date"));
    const { clear } = await parseJson(c, saveCapClearBodySchema);
    return c.json(await cap.setCapClear(c.get("db"), c.get("userId"), date, clear));
  });
