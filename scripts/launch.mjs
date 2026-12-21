#!/usr/bin/env node
/**
 * One menu for the everyday jobs: `npm run launch`.
 * It only starts the other npm scripts, so their own checks and questions still apply.
 */
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";

const root = fileURLToPath(new URL("..", import.meta.url));

const SERVERS = {
  api: { label: "api", color: 36, port: 8787, script: "dev:api" },
  web: { label: "web", color: 35, port: 5173, script: "dev:web" },
  // Builds and opens the app in the Simulator, then serves it.
  mobile: { label: "ios", color: 33, port: 8081, script: "ios" },
  bundler: { label: "ios", color: 33, port: 8081, script: "dev:mobile" },
};
const { api, web, mobile, bundler } = SERVERS;

const MENU = {
  title: "Real Life Overall",
  items: [
    {
      label: "Run locally (API, web, mobile)",
      items: [
        { label: "Everything: API, web and iPhone Simulator", run: () => serve(api, web, mobile) },
        { label: "API and web", run: () => serve(api, web) },
        { label: "API and iPhone Simulator", run: () => serve(api, mobile) },
        { label: "API only", run: () => serve(api) },
        { label: "Web only", run: () => serve(web) },
        { label: "iPhone Simulator only (builds the app)", run: () => serve(mobile) },
        { label: "Mobile bundler only (app already installed)", run: () => serve(bundler) },
      ],
    },
    {
      label: "Put the app on my plugged-in iPhone",
      items: [
        { label: "Dev database, through this Mac's API", run: () => npm("phone") },
        { label: "Staging, works without this Mac", run: () => npm("phone", "--staging") },
        { label: "Production (getovr.dev)", run: () => npm("phone", "--prod") },
        { label: "Build only, don't install", run: () => npm("phone", "--build-only") },
      ],
    },
    {
      label: "Reset the dev database",
      items: [
        { label: "Clear players' data, keep logins", run: () => npm("db:reset:dev") },
        {
          label: "Delete everything, logins too (keeps the admin account)",
          run: () => npm("db:reset:dev", "--everything"),
        },
        {
          label: "Delete everything, then seed demo data and test accounts",
          run: () => npm("db:reset:dev", "--everything", "--seed"),
        },
      ],
    },
    {
      label: "Seed a database",
      items: [
        { label: "Dev: demo data and test accounts", run: () => seedDemoAndAccounts() },
        { label: "Dev: demo players and rivals", run: () => npm("seed:demo") },
        { label: "Dev: one test account per type", run: () => npm("seed:accounts") },
        { label: "Dev: admin account (new password)", run: () => npm("seed:admin") },
        {
          label: "PRODUCTION: admin account (new password)",
          run: async () =>
            /^y(es)?$/.test(await ask("This changes the production database. Continue? [y/N] ")) &&
            npm("seed:admin:prod"),
        },
      ],
    },
  ],
};

/** Accounts go second: they also set the demo player's and rivals' account types. */
const seedDemoAndAccounts = async () => (await npm("seed:demo")) && (await npm("seed:accounts"));

const paint = (code, text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);

/** One answer, trimmed and lowercase. Ctrl-C or Ctrl-D at a question quits. */
async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const quit = () => {
    console.log();
    process.exit(0);
  };
  rl.on("SIGINT", quit);
  rl.on("close", quit);
  const answer = await rl.question(question);
  rl.off("close", quit);
  rl.close();
  return answer.trim().toLowerCase();
}

/** Runs an npm script in this terminal, so it can ask its own questions. True if it succeeded. */
async function npm(script, ...args) {
  console.log(
    paint(2, `\n$ npm run ${[script, ...(args.length ? ["--"] : []), ...args].join(" ")}`),
  );
  // Ctrl-C reaches the script too; let it stop while the menu stays.
  const ignore = () => {};
  process.on("SIGINT", ignore);
  const code = await new Promise((resolve) => {
    const child = spawn("npm", ["run", "-s", script, ...(args.length ? ["--", ...args] : [])], {
      cwd: root,
      stdio: "inherit",
    });
    child.on("error", () => resolve(1));
    child.on("exit", (exitCode) => resolve(exitCode ?? 130));
  });
  process.off("SIGINT", ignore);
  if (code !== 0 && code !== 130) console.log(paint(31, `✖ ${script} failed (exit ${code})`));
  return code === 0;
}

const listening = (port, host) =>
  new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(500, () => done(false));
  });
const inUse = async (port) =>
  (await Promise.all([listening(port, "127.0.0.1"), listening(port, "::1")])).some(Boolean);

/** Runs servers side by side with labelled output until Ctrl-C, then stops all of them. */
async function serve(...servers) {
  const running = new Map();
  const signal = (name) => {
    for (const child of running.values()) {
      try {
        process.kill(-child.pid, name); // the whole group: npm, then the server under it
      } catch {
        // Already gone.
      }
    }
  };
  let stopping = false;
  const stop = () => {
    if (stopping) return signal("SIGKILL");
    stopping = true;
    console.log("\nStopping…");
    signal("SIGTERM");
    setTimeout(() => signal("SIGKILL"), 5000).unref();
  };
  // Closing the terminal must not leave servers behind.
  const hangup = () => {
    signal("SIGTERM");
    process.exit(1);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", hangup);
  process.on("SIGHUP", hangup);

  const exits = [];
  for (const server of servers) {
    const tag = paint(server.color, server.label.padEnd(3));
    if (await inUse(server.port)) {
      console.log(`${tag} already running on port ${server.port}; leaving that one alone`);
      continue;
    }
    if (stopping) break;
    const child = spawn("npm", ["run", "-s", server.script], {
      cwd: root,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...(process.stdout.isTTY ? { FORCE_COLOR: "1" } : {}) },
    });
    running.set(server, child);
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on("line", (line) => console.log(`${tag} ${line}`));
    }
    exits.push(
      new Promise((resolve) => {
        const ended = (why) => {
          running.delete(server);
          if (!stopping) console.log(`${tag} ${paint(31, `stopped (${why})`)}`);
          resolve();
        };
        child.once("error", (error) => ended(error.message));
        child.once("exit", (code) => ended(`exit ${code}`));
      }),
    );
  }
  if (exits.length) console.log(paint(2, "Ctrl-C stops everything started here.\n"));
  await Promise.all(exits);
  process.off("SIGINT", stop);
  process.off("SIGTERM", hangup);
  process.off("SIGHUP", hangup);
}

/** Shows a menu until the user goes back. */
async function show(menu, top = false) {
  for (;;) {
    console.log(`\n${paint(1, menu.title ?? menu.label)}`);
    menu.items.forEach((item, i) => console.log(`  ${i + 1}. ${item.label}`));
    console.log(`  0. ${top ? "Quit" : "Back"}`);
    const answer = await ask("> ");
    if (answer === "0" || answer === "q") return;
    const item = /^\d+$/.test(answer) ? menu.items[Number(answer) - 1] : undefined;
    if (!item) console.log(`Type a number from 0 to ${menu.items.length}.`);
    else if (item.items) await show(item);
    else await item.run();
  }
}

await show(MENU, true);
