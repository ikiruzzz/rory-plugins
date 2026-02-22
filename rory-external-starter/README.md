# Rory External Starter

A runnable external plugin starter for Rory with:

- multiple routed demo pages that automatically generate Rory top secondary navigation
- an `Execution Hub` integration demo page showing consumer-owned open/drag/stash flows
- one MCP Bridge WebUI page (`webui/dashboard/index.html`)
- Node runtime scripts (`scripts/tools.js`)
- IPC handlers (`openFolder`, `createFolder`)
- AI metadata (`ai/capabilities.md`, `ai/capability-map.json`, `ai/action-map.json`, `ai/diagnostics.md`)
- MCP tools (`rory-external-starter.echo`, `rory-external-starter.openUrl`, `rory-external-starter.emitLogs`, `rory-external-starter.automationRecordsDemo`, `rory-external-starter.persistentAutomation`)
- diagnostics MCP tools (`rory-external-starter.healthCheck`, `rory-external-starter.debugSnapshot`)
- orchestration demo MCP tools delegated to `workflow` plugin:
  - preferred: `rory-external-starter.orchestration.debug`
  - preferred: `rory-external-starter.orchestration.ai-assist`
  - legacy fallback: `rory-external-starter.workflow.debug`
  - legacy fallback: `rory-external-starter.workflow.ai-assist`

## Quick Start

1. Open Rory.
2. Go to Settings -> Plugin Manager.
3. Import this folder:
   - `/path/to/rory-external-plugins/rory-external-starter`
4. Enable the plugin.
5. Open sidebar -> Rory External Starter.
6. Use the top secondary nav (`概览 / 浏览器 / 文件 / 编排 / 模板服务 / AI`) and the top-right `设置` button to inspect the starter template style.
7. Open Settings -> MCP Bridge -> 基础配置, enable WebUI and apply.
8. Open Bridge WebUI and open page key:
   - `plugin:rory-external-starter:dashboard`

## What This Template Demonstrates

- Unified MCP `io` contract (`input/output/sideEffects/riskLevel/...`)
- Optional `io.streaming` and `io.callback` declarations
- Manifest `diagnostics` block + structured logging via `ctx.logger.record(...)`
- Callback URL delivery with retry/signature/timeout logic (in `emitLogsWithCallback`)
- Plugin-owned automation record files via `ctx.runtime.automationRecords`
- Persistent worker demo via `runtime: "worker"` + `worker.persistent: true`
- Consumer-side Execution Hub integration via `execution-hub.template-task-dialog`
- MCP-first integration model (no plugin-level orchestration block in this starter)

## Renderer Services

This starter does not provide its own renderer service by default, but it now demonstrates how an external plugin can consume `execution-hub.template-task-dialog` without handing its UX back to Execution Hub.

Use this pattern when your plugin needs:

- cross-plugin dialog/drawer/panel reuse
- shared renderer-only helpers
- integration with Execution Hub template/task UI

Recommended docs before adding it:

- `/path/to/rory/docs/PLUGIN_RENDERER_SERVICES.md`
- `/path/to/rory/PLUGIN_PACKAGE_SPEC.md`

Recommended pattern:

1. declare `rendererServices.provides` or `rendererServices.consumes` in `plugin.json`
2. use `rendererServices.setup` for deterministic registration
3. use `resolve(...)` for normal async calls
4. use `peek(...)` only for synchronous event boundaries like `dragstart`

### Execution Hub Recipe

The starter already declares:

```json
{
  "rendererServices": {
    "consumes": [
      {
        "serviceId": "execution-hub.template-task-dialog",
        "version": "^1.1.0",
        "optional": true,
        "reason": "Hand off context bundles to Execution Hub while keeping plugin-owned open/drag/stash/preview UX."
      }
    ]
  }
}
```

Recommended delivery modes:

1. `resolve(...) + openTemplateTask({ contextBundle })`
   - default choice for buttons, menus, or confirmed handoff flows
2. `peek(...) + beginTemplateContextDrag(...)`
   - only when the plugin truly needs native drag UX
3. plugin-owned stash / preview / clear
   - keep visibility and control in your own page, then later call `openTemplateTask({ contextBundle })`

The starter demo page implements all three in:

- `/path/to/rory-external-plugins/rory-external-starter/ui/DemoPage.js`

#### Direct Open

```ts
const bridge = window.__RORY_PLUGIN_SERVICES__
const service = await bridge?.resolve?.('execution-hub.template-task-dialog', {
  consumerPluginId: 'my-plugin'
})

await service?.openTemplateTask?.({
  templateId: 'feature-point-analysis-v1',
  contextBundle
})
```

#### Optional Drag Transport

```ts
const bridge = window.__RORY_PLUGIN_SERVICES__
const service = bridge?.peek?.('execution-hub.template-task-dialog', {
  consumerPluginId: 'my-plugin'
})

element.addEventListener('dragstart', (event) => {
  service?.beginTemplateContextDrag?.(event, contextBundle, {
    summaryText: 'My Plugin context bundle'
  })
})
```

#### Bundle Field Placement

Keep the bundle opinionated and explicit:

- `hints.templateIds`
  - preferred template ids in priority order
- `hints.prefillValues`
  - stable template variables such as `requirementFile`, `projectPath`, `projectName`
- `resources`
  - visible primary files/directories/URLs the user should recognize
- `entities`
  - larger plugin-owned structured state that should survive handoff
- `title` / `summary`
  - short user-facing context labels for preview, stash, and auditability

Recommended default:

- use direct open first
- add drag only when drag is truly part of the product interaction
- keep drop targets, stash, preview, and clear in the consumer plugin

### Why This Boundary Exists

Execution Hub should stay responsible for:

- the `ExecutionHubTemplateContextBundle` contract
- the template-task dialog target service
- normalizing and consuming the bundle
- optional drag transport helpers

The consumer plugin should stay responsible for:

- where the context comes from
- whether users click, drag, stash, preview, or clear
- where a drop lands
- when to finally call `openTemplateTask({ contextBundle })`

## IPC Channels

- `plugin:rory-external-starter:openFolder`
- `plugin:rory-external-starter:createFolder`

## MCP Tools

- `rory-external-starter.echo`
- `rory-external-starter.openUrl`
- `rory-external-starter.emitLogs`
- `rory-external-starter.automationRecordsDemo`
- `rory-external-starter.persistentAutomation`
- `rory-external-starter.healthCheck`
- `rory-external-starter.debugSnapshot`
- `rory-external-starter.orchestration.debug` (preferred, provided by `workflow` plugin)
- `rory-external-starter.orchestration.ai-assist` (preferred, provided by `workflow` plugin)
- `rory-external-starter.workflow.debug` (legacy fallback)
- `rory-external-starter.workflow.ai-assist` (legacy fallback)

## Recommended Channel Aliases

- orchestration debug: `/starter-debug`, `/starter-orchestration` (legacy: `/starter.workflow`)
- orchestration ai assist: `/starter-ai`, `/starter-orchestration-ai` (legacy: `/starter.ai`)

## Customize

- Update manifest: `plugin.json`
- Implement MCP/IPC logic: `scripts/tools.js`
- Build UI: `ui/DemoPage.js` (the current version demonstrates secondary nav routing plus an Execution Hub integration page)
- Build WebUI: `webui/dashboard/index.html` (served by MCP Bridge)

## Smoke Test

1. In Starter Demo, call `echo` and `openUrl`.
2. Open the `模板服务` page and verify:
   - `Open template task` opens Execution Hub with `contextBundle`
   - `Drag current bundle` can be dropped into the local starter drop zone
   - `Stash current bundle` / `Use stashed bundle` / `Clear stash` stay inside starter-owned UX
3. Ensure orchestration external plugin (plugin id: `workflow`) is enabled.
4. Call `rory-external-starter.orchestration.debug` through MCP (or legacy `rory-external-starter.workflow.debug`).
5. Call `rory-external-starter.orchestration.ai-assist` (with or without `sessionId`) through MCP (or legacy `rory-external-starter.workflow.ai-assist`).
6. Call `rory-external-starter.emitLogs` with callback:

```json
{
  "message": "hello callback",
  "repeat": 3,
  "intervalMs": 100,
  "callback": {
    "url": "https://example.com/hooks/rory",
    "secret": "demo-secret",
    "timeoutMs": 5000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 300,
      "backoff": 2
    }
  }
}
```

7. Call `rory-external-starter.automationRecordsDemo` with:

```json
{
  "action": "prepare",
  "jobName": "starter-demo"
}
```

It will create starter-owned `context.json`, `state.json`, `progress.jsonl`, `artifacts/` and return `recordFiles` plus a suggested Execution Hub payload.

You can optionally pass `executionHubDraft` to let the plugin persist the current Execution Hub composer state into `context.json`, for example the selected engine, rendered prompt, cwd and schedule interval.

8. Call `rory-external-starter.persistentAutomation` with:

```json
{
  "action": "start",
  "jobName": "starter-persistent",
  "intervalMs": 5000
}
```

This starts a persistent worker that keeps appending heartbeat progress into the same record-file contract until you call `stop`.
