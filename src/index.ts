// SPDX-License-Identifier: MIT
//
// Redirects pi-hermes-memory's background console output into Pi's normal
// notification area.
//
// pi-hermes-memory logs memory-maintenance messages with console.info/warn/error.
// In Pi's interactive TUI those raw terminal writes bypass the renderer and land
// on top of the input box. This extension intercepts only calls that originate
// from pi-hermes-memory and re-emits them through ctx.ui.notify, so they show up
// as ordinary status/warning lines in the transcript and never corrupt the editor.
//
// Kept as a separate extension so pi-hermes-memory can be updated freely.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { format } from "node:util";

type NotifyLevel = "info" | "warning" | "error";
type NotifyFn = (message: string, type?: NotifyLevel) => void;

interface PendingNotice {
  message: string;
  level: NotifyLevel;
}

interface ShimState {
  ui: NotifyFn | null;
  pending: PendingNotice[];
}

const HERMES_MARKER = "pi-hermes-memory";
const MAX_PENDING = 100;
const ANSI_RE = /\x1b\[[0-9;]*m/g;
// Fallback for environments where the stack does not expose the caller path.
const FALLBACK_RE = /^(?:⚠️?|🧠|⏳|\[pi-hermes-memory\])/u;

const STATE_KEY = Symbol.for("pi.hermes-notify.state");
const INSTALLED_KEY = Symbol.for("pi.hermes-notify.installed");

// Bind the real console methods once so our own diagnostics never recurse.
const realInfo = console.info.bind(console);
const realWarn = console.warn.bind(console);
const realError = console.error.bind(console);

function getState(): ShimState {
  const g = globalThis as Record<symbol, unknown>;
  let state = g[STATE_KEY] as ShimState | undefined;
  if (!state) {
    state = { ui: null, pending: [] };
    g[STATE_KEY] = state;
  }
  return state;
}

function logOwnError(action: string, err: unknown): void {
  try {
    realError(`[hermes-notify] ${action}: ${err instanceof Error ? err.message : String(err)}`);
  } catch {
    // Never let logging break Pi.
  }
}

function normalize(args: unknown[]): string {
  let text: string;
  try {
    text = format(...args);
  } catch {
    try {
      text = args.map((arg) => String(arg)).join(" ");
    } catch {
      text = "";
    }
  }
  return text.replace(ANSI_RE, "").trimEnd();
}

function isHermesCall(): boolean {
  try {
    return (new Error().stack ?? "").includes(HERMES_MARKER);
  } catch {
    return false;
  }
}

function shouldRedirect(text: string): boolean {
  if (text.length === 0) return false;
  return isHermesCall() || FALLBACK_RE.test(text);
}

function stripWarningPrefix(text: string): string {
  return text.replace(/^⚠️?\s*/u, "");
}

function emit(level: NotifyLevel, message: string): void {
  const state = getState();
  if (!state.ui) {
    if (state.pending.length >= MAX_PENDING) state.pending.shift();
    state.pending.push({ message, level });
    return;
  }
  try {
    state.ui(message, level);
  } catch (err) {
    logOwnError("notify failed", err);
  }
}

function flush(): void {
  const state = getState();
  if (!state.ui || state.pending.length === 0) return;
  const pending = state.pending.splice(0);
  for (const notice of pending) {
    try {
      state.ui(notice.message, notice.level);
    } catch (err) {
      logOwnError("flush notify failed", err);
    }
  }
}

function installShim(): void {
  const g = globalThis as Record<symbol, unknown>;
  if (g[INSTALLED_KEY]) return;
  g[INSTALLED_KEY] = true;

  const patch = (method: "info" | "log" | "warn" | "error", level: NotifyLevel): void => {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      try {
        const text = normalize(args);
        if (shouldRedirect(text)) {
          const message = level === "warning" ? stripWarningPrefix(text) : text;
          if (message.length > 0) {
            emit(level, message);
            return;
          }
        }
      } catch (err) {
        logOwnError(`intercept ${method} failed`, err);
      }
      original(...args);
    };
  };

  try {
    patch("info", "info");
    patch("log", "info");
    patch("warn", "warning");
    patch("error", "error");
  } catch (err) {
    logOwnError("install failed", err);
  }
}

installShim();

export default function (pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    try {
      const ui = ctx?.ui;
      if (ui && typeof ui.notify === "function") {
        const state = getState();
        state.ui = (message, level) => ui.notify(message, level);
        flush();
      }
    } catch (err) {
      logOwnError("session_start failed", err);
    }
  });

  pi.on("session_shutdown", async () => {
    try {
      const state = getState();
      state.ui = null;
    } catch (err) {
      logOwnError("session_shutdown failed", err);
    }
  });
}
