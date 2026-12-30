# hermes-notify 计划

## 目标
- 解决 `pi-hermes-memory` 的后台 `console.info/warn/error` 提示直接写入 Pi TUI、覆盖输入框的问题。
- 仅截获来自 `pi-hermes-memory` 的日志，改由 `ctx.ui.notify` 显示在正常通知区；其他来源的日志原样放行。
- 独立成包，随 `pi-hermes-memory` 更新保持有效。

## 实现
- `src/index.ts`：安装 console 包装器，按调用栈（`pi-hermes-memory`）以及提示前缀兜底识别来源；会话启动前缓存，`session_start` 后通过 `ctx.ui.notify` 输出；`session_shutdown` 清空 UI 引用。
- `tests/shim.test.mjs`：验证拦截、级别映射、前缀清理、放行其他来源、会话前后队列行为。
- `package.json`：按 Pi 包格式声明 `pi.extensions`，可用 `pi install git:github.com/JiangXingChi/pi-hermes-notify` 安装。
- `README.md`：说明用途与安装方式。

## 验收
- `node tests/shim.test.mjs` 全部断言通过。
- 提交并推送到 GitHub `JiangXingChi/pi-hermes-notify`。
- 本机改用 git 包安装并移除重复的本地扩展文件，重启 Pi 生效。
