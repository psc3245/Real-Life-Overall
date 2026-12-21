/**
 * Creates the admin-only account, or gives it a new password if it exists:
 *   npm run seed:admin        (dev, from apps/api/.env)
 *   npm run seed:admin:prod   (production, from .env.local)
 *
 * The password is generated and shown once, so it's never in the repo. See admin-account.ts.
 */
import { randomBytes } from "node:crypto";
import { createNeonDb } from "../src/db/client";
import { ADMIN_EMAIL, saveAdminAccount } from "./admin-account";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const { db, dispose } = createNeonDb(url);
try {
  const password = randomBytes(18).toString("base64url");
  const { created } = await saveAdminAccount(db, password);
  console.log(
    `${created ? "Created" : "New password for"} the admin account on ${new URL(url).hostname}`,
  );
  console.log(`  Email:    ${ADMIN_EMAIL}`);
  console.log(`  Password: ${password}`);
  console.log("Save the password now: it isn't shown again. Rerun this to get a new one.");
} finally {
  await dispose();
}
