import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "notify-shim-test-"));
const hermesDir = path.join(tmpRoot, "pi-hermes-memory", "src");
const otherDir = path.join(tmpRoot, "other", "src");
fs.mkdirSync(hermesDir, { recursive: true });
fs.mkdirSync(otherDir, { recursive: true });

fs.writeFileSync(
  path.join(hermesDir, "fake.mjs"),
  [
    'export function warnPrefixed() { console.warn("⚠️ Auto-consolidation failed for \'memory\': timeout"); }',
    'export function infoPrefixed() { console.info("🧠 Overflow consolidation for \'memory\' ran but freed no space"); }',
    'export function plainHermes() { console.warn("plain hermes message no emoji"); }',
    'export function hermesError() { console.error("hermes boom"); }',
  ].join("\n"),
);
fs.writeFileSync(
  path.join(otherDir, "fake.mjs"),
  [
    'export function otherWarn() { console.warn("other extension warning"); }',
    'export function otherLog() { console.log("other log line"); }',
  ].join("\n"),
);

const stdoutChunks = [];
const stderrChunks = [];
const realStdoutWrite = process.stdout.write.bind(process.stdout);
const realStderrWrite = process.stderr.write.bind(process.stderr);
process.stdout.write = (chunk) => {
  stdoutChunks.push(String(chunk));
  return true;
};
process.stderr.write = (chunk) => {
  stderrChunks.push(String(chunk));
  return true;
};

const failures = [];
function check(name, fn) {
  try {
    fn();
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const events = {};
const notifyCalls = [];
const fakePi = { on(name, handler) { events[name] = handler; } };

const ext = (await import(pathToFileURL(path.resolve("src/index.ts")).href)).default;
ext(fakePi);

const hermes = await import(pathToFileURL(path.join(hermesDir, "fake.mjs")).href);
const other = await import(pathToFileURL(path.join(otherDir, "fake.mjs")).href);

// Before session_start: hermes output must queue instead of hitting the terminal.
hermes.plainHermes();
check("pre-session message is queued (not notified yet)", () => {
  assert.deepEqual(notifyCalls, []);
});
check("pre-session message does not reach stdout/stderr", () => {
  assert.ok(!stderrChunks.join("").includes("plain hermes"));
});

await events.session_start({}, { ui: { notify: (message, level) => notifyCalls.push([level, message]) } });

check("queued message flushes on session_start", () => {
  assert.deepEqual(notifyCalls[0], ["warning", "plain hermes message no emoji"]);
});

hermes.warnPrefixed();
hermes.infoPrefixed();
hermes.plainHermes();
hermes.hermesError();
other.otherWarn();
other.otherLog();

check("hermes warn is redirected as warning without the leading emoji", () => {
  assert.ok(
    notifyCalls.some(([level, message]) => level === "warning" && message === "Auto-consolidation failed for 'memory': timeout"),
  );
});
check("hermes info is redirected as info", () => {
  assert.ok(
    notifyCalls.some(([level, message]) => level === "info" && message.includes("Overflow consolidation for 'memory'")),
  );
});
check("hermes error is redirected as error", () => {
  assert.ok(notifyCalls.some(([level, message]) => level === "error" && message === "hermes boom"));
});
check("other extensions' console output passes through", () => {
  const combined = stdoutChunks.join("") + stderrChunks.join("");
  assert.ok(combined.includes("other extension warning"));
  assert.ok(combined.includes("other log line"));
  assert.ok(!combined.includes("Auto-consolidation failed"));
  assert.ok(!combined.includes("hermes boom"));
  assert.ok(!notifyCalls.some(([, message]) => message.includes("other extension warning")));
});

const countBeforeShutdown = notifyCalls.length;
await events.session_shutdown({}, {});
hermes.plainHermes();
check("after session_shutdown messages queue silently", () => {
  assert.equal(notifyCalls.length, countBeforeShutdown);
  assert.ok(!stderrChunks.join("").includes("plain hermes"));
});

process.stdout.write = realStdoutWrite;
process.stderr.write = realStderrWrite;
fs.rmSync(tmpRoot, { recursive: true, force: true });

if (failures.length > 0) {
  realStderrWrite(`FAIL\n${failures.map((line) => `  - ${line}`).join("\n")}\n`);
  process.exit(1);
}
realStdoutWrite(`PASS (${notifyCalls.length} notifications checked)\n`);
