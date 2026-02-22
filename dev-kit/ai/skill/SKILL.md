---
name: rory-mywork
description: Use when the task involves the Rory mywork plugin for browser session templates, manual login capture, saved-state rehydration, retained visible browser windows, transfer profiles/files, or DevOps Git/Jenkins/deploy actions. Use when the user asks to open a MyWork browser window, reuse or refresh SSO state, upload/download files through mywork, or run mywork project and Jenkins workflows.
---

# Rory MyWork

Follow `$CODEX_HOME/skills/useRory/SKILL.md` first for platform-wide Rory rules.

Use this skill only for MyWork-specific workflow and lifecycle guidance.

## Workflow

1. Classify the request:
   - template/profile discovery
   - visible preview window
   - manual login capture
   - saved session rehydrate/verify
   - transfer profile or file operation
   - DevOps project, git, Jenkins, or deploy action
2. Read only the focused reference you need:
   - `references/browser-workflows.md` for template, login, preview, and rehydrate flows
   - `references/devops-transfer.md` for transfer, project, git, Jenkins, and deploy flows
3. Prefer saved ids over ad-hoc raw parameters:
   - `templateId`, `profileId`, `projectId`, `targetId`, `deployProfileId`
4. When a visible or retained browser matters, report the returned handle and lifecycle fields:
   - `previewId` or `runId`
   - `launchMode`, `requestedLaunchMode`, `downgraded`
5. For cleanup, use the matching close path if a retained runtime was opened.

## Hard Rules

- `mywork.previewTemplate` expects `templateId` and is the preferred visible retained preview path.
- `mywork.beginLogin` expects `profileId`; persist the resulting human login with `mywork.captureState`.
- `mywork.rehydrate` expects `profileId`, not `templateId`.
- Rehydrate is verification-oriented by default. For a visible retained window, current runtime behavior uses `headless:false` plus `keepOpen:true`; report the returned `runId`.
- If the user asks to close retained MyWork runtimes, use the plugin IPC close handlers when no MCP close tool is exposed.
- Prefer `mywork` over `browser.run` whenever session reuse, saved auth, or SSO state matters.

## Direct Use

- When the user asks how to perform a MyWork action, provide a copy-pasteable `/call`.
- When the user asks to directly use MyWork, move from capability discovery to a concrete `mywork.*` call or a matching IPC close call.
