# pi-hermes-notify

Pi extension that redirects `pi-hermes-memory`'s background console output into Pi's normal notification area.

## Problem

`pi-hermes-memory` logs memory-maintenance messages (auto-consolidation failures, overflow sweeps, session pruning, etc.) with `console.info/warn/error`. In Pi's interactive TUI those raw terminal writes bypass the renderer and land on top of the input box, replacing the editor until the next redraw.

## Solution

`hermes-notify` patches `console.info/log/warn/error` and intercepts only calls that come from `pi-hermes-memory` (detected via the call stack, with message-prefix fallback). Those messages are re-emitted through `ctx.ui.notify`:

- `console.warn` → `warning` (leading `⚠️` stripped)
- `console.error` → `error`
- `console.info/log` → `info`

Everything else passes through unchanged. Messages emitted before the session starts are queued and flushed on `session_start`. Because this lives in a separate package, updating or reinstalling `pi-hermes-memory` cannot break it.

## Install

```sh
pi install git:github.com/JiangXingChi/pi-hermes-notify
```

Or copy `src/index.ts` to `~/.pi/agent/extensions/hermes-notify.ts`. Restart Pi after installing.

## Test

```sh
node tests/shim.test.mjs
```

## License

MIT
