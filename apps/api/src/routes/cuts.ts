import {
  createCutBodySchema,
  createCutEventBodySchema,
  dateParamSchema,
  moveToCapBodySchema,
  updateCutBodySchema,
  updateCutEventBodySchema,
} from "@rlo/shared";
import { Hono } from "hono";
import type { AppEnv } from "../context";
import * as cuts from "../services/cut-service";
import { moveToCap } from "../services/habit-move-service";
import { idParam, parseJson } from "../validation";

/** Bad habits the player is quitting (DESIGN.md §7.17). */
export const cutRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const date = dateParamSchema.optional().parse(c.req.query("date"));
    return c.json(await cuts.listCuts(c.get("db"), c.get("userId"), date));
  })
  .post("/", async (c) => {
    const body = await parseJson(c, createCutBodySchema);
    return c.json(await cuts.createCut(c.get("db"), c.get("userId"), body), 201);
  })
  .patch("/events/:id", async (c) => {
    const body = await parseJson(c, updateCutEventBodySchema);
    const id = idParam(c, "id", "Entry");
    return c.json(await cuts.updateCutEvent(c.get("db"), c.get("userId"), id, body));
  })
  .delete("/events/:id", async (c) => {
    const id = idParam(c, "id", "Entry");
    return c.json(await cuts.removeCutEvent(c.get("db"), c.get("userId"), id));
  })
  .get("/:id", async (c) =>
    c.json(await cuts.getCut(c.get("db"), c.get("userId"), idParam(c, "id", "Habit"))),
  )
  .patch("/:id", async (c) => {
    const body = await parseJson(c, updateCutBodySchema);
    return c.json(
      await cuts.updateCut(c.get("db"), c.get("userId"), idParam(c, "id", "Habit"), body),
    );
  })
  .delete("/:id", async (c) => {
    await cuts.stopCut(c.get("db"), c.get("userId"), idParam(c, "id", "Habit"));
    return c.body(null, 204);
  })
  .post("/:id/cap", async (c) => {
    const body = await parseJson(c, moveToCapBodySchema);
    const id = idParam(c, "id", "Habit");
    return c.json(await moveToCap(c.get("db"), c.get("userId"), id, body), 201);
  })
  .post("/:id/events", async (c) => {
    const body = await parseJson(c, createCutEventBodySchema);
    const id = idParam(c, "id", "Habit");
    return c.json(await cuts.logCutEvent(c.get("db"), c.get("userId"), id, body), 201);
  });
