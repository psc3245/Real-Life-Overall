import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Database } from "../db/client";
import {
  authAccounts,
  authRateLimits,
  authSessions,
  authUsers,
  authVerifications,
} from "../db/schema";
import type { Env } from "../env";
import { createMailer, passwordResetEmail, verificationEmail, type Mailer } from "./email";
import { passwordHasher } from "./password";

export const MIN_PASSWORD_LENGTH = 8;
/** The iOS app's URL scheme (apps/mobile/app.json); trusted as an origin for its requests. */
export const MOBILE_ORIGIN = "rlo://";

/** Links asked for by the iOS app land on the page that opens it again (DESIGN.md §8.5). */
function confirmationLink(url: string, publicUrl: string, request?: Request): string {
  if (!request?.headers.has("expo-origin")) return url;
  const link = new URL(url);
  link.searchParams.set("callbackURL", new URL("/confirmed", publicUrl).href);
  return link.href;
}

/** Better Auth instance for one request (Workers bindings and DB pool are per request). */
export function createAuth(env: Env, db: Database, mailer: Mailer = createMailer(env)) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {};
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        rateLimit: authRateLimits,
      },
    }),
    // Better Auth's defaults (3 sign-ins per 10s, 3 emails per minute, per IP), counted in the
    // database because each Worker isolate has its own memory.
    rateLimit: { enabled: env.APP_ENV === "production", storage: "database" },
    // Set by Cloudflare at the edge; x-forwarded-for (the default) can be set by the client.
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.PUBLIC_URL,
    basePath: "/api/auth",
    trustedOrigins: [
      env.PUBLIC_URL,
      MOBILE_ORIGIN,
      ...env.CORS_ORIGINS.split(",").map((o) => o.trim()),
    ],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      autoSignIn: true,
      // No session until the email is confirmed; signing in unverified re-sends the link.
      requireEmailVerification: true,
      password: passwordHasher(env.PASSWORD_HASH_ITERATIONS),
      sendResetPassword: ({ user, url }) => mailer(passwordResetEmail(user, url)),
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
    },
    emailVerification: {
      sendVerificationEmail: ({ user, url }, request) =>
        mailer(verificationEmail(user, confirmationLink(url, env.PUBLIC_URL, request))),
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 24 * 60 * 60,
    },
    socialProviders: google,
    // Lets the mobile app send its origin in a header and keep its session cookie in SecureStore.
    plugins: [expo()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
