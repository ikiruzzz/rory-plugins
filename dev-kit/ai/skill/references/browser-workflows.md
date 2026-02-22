# Browser Workflows

Use this reference for template previews, login-state capture, and saved-session rehydration.

## Discovery

List saved session profiles:

```bash
/call {"channel":"mcp","name":"mywork.listProfiles","args":{}}
```

List saved context templates:

```bash
/call {"channel":"mcp","name":"mywork.listTemplates","args":{}}
```

## Visible Template Preview

Use preview when the user wants a visible retained browser tied to a template:

```bash
/call {"channel":"mcp","name":"mywork.previewTemplate","args":{"templateId":"<templateId>"}}
```

If you need a different target page:

```bash
/call {"channel":"mcp","name":"mywork.previewTemplate","args":{"templateId":"<templateId>","targetUrl":"https://example.com"}}
```

What to report back:

- `previewId`
- `templateId`
- `profileId`
- `launchMode`, `requestedLaunchMode`, `downgraded`

Close one retained preview through plugin IPC:

```bash
/call {"channel":"ipc","plugin":"mywork","name":"closeTemplatePreview","args":{"previewId":"<previewId>"}}
```

## Manual Login Capture

Open a manual login window:

```bash
/call {"channel":"mcp","name":"mywork.beginLogin","args":{"profileId":"<profileId>"}}
```

Persist the resulting session state:

```bash
/call {"channel":"mcp","name":"mywork.captureState","args":{"loginSessionId":"<loginSessionId>","closeAfterCapture":true}}
```

You can also close an abandoned login session through plugin IPC:

```bash
/call {"channel":"ipc","plugin":"mywork","name":"closeLoginSession","args":{"loginSessionId":"<loginSessionId>"}}
```

## Rehydrate Saved State

Headless verification flow:

```bash
/call {"channel":"mcp","name":"mywork.rehydrate","args":{"profileId":"<profileId>","targetUrl":"https://example.com","verify":{"selector":".user-avatar"}}}
```

Visible retained rehydrate flow:

```bash
/call {"channel":"mcp","name":"mywork.rehydrate","args":{"profileId":"<profileId>","headless":false,"keepOpen":true}}
```

When a visible retained run is created, report:

- `runId`
- `launchMode`, `requestedLaunchMode`, `downgraded`
- `finalUrl`
- whether verification succeeded

Close one retained rehydrate run through plugin IPC:

```bash
/call {"channel":"ipc","plugin":"mywork","name":"closeRehydrateRun","args":{"runId":"<runId>"}}
```

## Gotchas

- `previewTemplate` uses `templateId`; `rehydrate` uses `profileId`.
- If the user says "open a window", prefer `previewTemplate` unless they explicitly want an existing saved session state.
- If the user says "refresh login" or "save current login", prefer `beginLogin` then `captureState`.
- If schema snippets and runtime behavior disagree on retained rehydrate details, prefer the live returned payload and call out the discrepancy.
