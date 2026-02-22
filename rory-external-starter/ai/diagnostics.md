# Rory External Starter Diagnostics

Recommended manifest contract:

- `diagnostics.healthCheck.tool = "rory-external-starter.healthCheck"`
- `diagnostics.debugSnapshot.tool = "rory-external-starter.debugSnapshot"`
- `diagnostics.logging.schema = "rory.plugin-log.v1"`

Recommended structured log meta fields:

- `requestId`
- `runId`
- `phase`
- `eventType`
- `code`
- `durationMs`
- `details`

Starter-specific guidance:

- Keep diagnostics read-only so the starter remains safe to run as a sample.
- Prefer logging hashed path references instead of raw local paths when possible.
- Reuse one `requestId` across health checks, debug snapshots, and any follow-up debugging.

Example:

```js
ctx.logger?.record?.({
  type: 'plugin',
  level: 'success',
  title: 'Starter health check completed',
  message: 'Starter health probe completed',
  meta: {
    schema: 'rory.plugin-log.v1',
    requestId: 'diag-001',
    runId: 'health-001',
    phase: 'finish',
    eventType: 'plugin.health_check.completed',
    code: 'RORY_EXTERNAL_STARTER_HEALTH_CHECK_OK',
    durationMs: 24,
    details: {
      localToolCount: 6
    }
  }
})
```
