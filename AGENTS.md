# AGENTS.md

- 在改动前先更新 `PLAN.md`；实现后运行 `node tests/shim.test.mjs` 验证。
- 本仓库是 Pi 扩展包：源码在 `src/index.ts`，`package.json` 通过 `pi.extensions` 暴露入口。
- 不要修改 `pi-hermes-memory` 本体；兼容性通过独立的 console 拦截层实现。
- 提交信息用简洁英文，一行说明改动。
