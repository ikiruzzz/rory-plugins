import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_ID = 'rory-external-starter'
const LOG_SCHEMA = 'rory.plugin-log.v1'
const ALLOWED_LEVELS = ['debug', 'info', 'warn', 'error']
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const starterAutomationRoot = path.join(pluginRoot, 'data', 'automation-records')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Math.floor(Number(ms) || 0))))
const nowIso = () => new Date().toISOString()

const clampInt = (value, fallback, min, max) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(Math.floor(num), max))
}

const normalizeText = (value) => String(value == null ? '' : value).trim()

const compactObject = (value) => {
  return Object.fromEntries(
    Object.entries(value || {}).filter(([, item]) => item !== undefined && item !== null && item !== '')
  )
}

const normalizeLevel = (value, fallback = 'info') => {
  const text = normalizeText(value).toLowerCase()
  return ALLOWED_LEVELS.includes(text) ? text : fallback
}

const asObject = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value
}

const normalizeStringArray = (value) => {
  if (!Array.isArray(value)) return []
  return value.map((item) => normalizeText(item)).filter(Boolean)
}

const normalizeStringRecord = (value) => {
  const source = asObject(value) || {}
  const next = {}
  Object.entries(source).forEach(([key, rawValue]) => {
    const normalizedKey = normalizeText(key)
    if (!normalizedKey) return
    next[normalizedKey] = String(rawValue ?? '')
  })
  return next
}

const sanitizeSlug = (value, fallback = 'starter-demo') => {
  const normalized = normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
  return normalized || fallback
}

const createRequestId = (ctx, args) => {
  const raw = normalizeText(args?.requestId)
  if (raw) return raw
  return ctx?.utils?.generateId?.() || `req-${Date.now()}`
}

const recordStarterEvent = (ctx, payload) => {
  ctx?.logger?.record?.({
    type: 'plugin',
    level: payload.level || 'info',
    title: payload.title,
    message: payload.message,
    duration: payload.durationMs,
    meta: {
      schema: LOG_SCHEMA,
      requestId: payload.requestId,
      runId: payload.runId,
      phase: payload.phase,
      eventType: payload.eventType,
      code: payload.code,
      durationMs: payload.durationMs,
      details: payload.details
    }
  })
}

const withRequestId = (result, requestId) => {
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    return {
      ...result,
      requestId
    }
  }
  return result
}

const buildStarterDetails = (ctx, args = {}, extra = {}) => {
  return compactObject({
    url: normalizeText(args.url) || undefined,
    pathRef: normalizeText(args.path) && ctx?.utils?.hash
      ? ctx.utils.hash(path.resolve(String(args.path)))
      : undefined,
    action: normalizeText(args.action) || undefined,
    jobName: normalizeText(args.jobName) || undefined,
    ...extra
  })
}

const runStarterOperation = async (args, ctx, meta, execute) => {
  const requestId = createRequestId(ctx, args)
  const runId = `${meta.name}-${Date.now()}`
  const startedAt = Date.now()
  const startDetails = buildStarterDetails(ctx, args, typeof meta.buildStartDetails === 'function'
    ? meta.buildStartDetails(args, ctx)
    : meta.startDetails)

  recordStarterEvent(ctx, {
    level: 'info',
    title: `${meta.title} started`,
    message: meta.startMessage || `${meta.title} started`,
    requestId,
    runId,
    phase: 'start',
    eventType: `plugin.${meta.name}.started`,
    code: `${PLUGIN_ID.replace(/-/g, '_').toUpperCase()}_${meta.codeKey}_STARTED`,
    details: startDetails
  })

  try {
    const rawResult = await execute({ requestId, runId })
    const result = withRequestId(rawResult, requestId)
    const durationMs = Date.now() - startedAt
    const successDetails = buildStarterDetails(ctx, args, typeof meta.buildSuccessDetails === 'function'
      ? meta.buildSuccessDetails(result, args, ctx)
      : meta.successDetails)
    recordStarterEvent(ctx, {
      level: 'success',
      title: `${meta.title} completed`,
      message: meta.successMessage || `${meta.title} completed`,
      requestId,
      runId,
      phase: 'finish',
      eventType: `plugin.${meta.name}.completed`,
      code: `${PLUGIN_ID.replace(/-/g, '_').toUpperCase()}_${meta.codeKey}_OK`,
      durationMs,
      details: successDetails
    })
    return result
  } catch (error) {
    const durationMs = Date.now() - startedAt
    recordStarterEvent(ctx, {
      level: 'error',
      title: `${meta.title} failed`,
      message: error?.message || String(error),
      requestId,
      runId,
      phase: 'error',
      eventType: `plugin.${meta.name}.failed`,
      code: `${PLUGIN_ID.replace(/-/g, '_').toUpperCase()}_${meta.codeKey}_FAILED`,
      durationMs,
      details: startDetails
    })
    throw error
  }
}

const ensureAutomationRuntime = (ctx) => {
  const runtime = ctx?.runtime?.automationRecords
  if (!runtime) {
    throw new Error('ctx.runtime.automationRecords is unavailable; grant filesystem permission first')
  }
  return runtime
}

const buildStarterAutomationRecordFiles = (args = {}) => {
  const jobName = normalizeText(args.jobName) || 'starter-demo'
  const baseDir = normalizeText(args.baseDir) || path.join(starterAutomationRoot, sanitizeSlug(jobName))
  return {
    jobName,
    baseDir,
    recordFiles: {
      mode: 'plugin-files',
      contextPath: path.join(baseDir, 'context.json'),
      statePath: path.join(baseDir, 'state.json'),
      progressPath: path.join(baseDir, 'progress.jsonl'),
      artifactDir: path.join(baseDir, 'artifacts'),
      notes: 'Starter demo record contract: plugin owns context/state, AI appends progress and writes artifacts.'
    }
  }
}

const normalizeExecutionHubDraft = (value) => {
  const source = asObject(value)
  if (!source) return null

  const runMode = normalizeText(source.runMode) === 'scheduled' ? 'scheduled' : 'once'
  const scheduleEnabled = source.scheduleEnabled === undefined ? true : source.scheduleEnabled !== false

  return {
    runMode,
    engineId: normalizeText(source.engineId) || undefined,
    templateId: normalizeText(source.templateId) || undefined,
    templateTitle: normalizeText(source.templateTitle) || undefined,
    prompt: normalizeText(source.prompt) || undefined,
    cwd: normalizeText(source.cwd) || undefined,
    timeoutSec: clampInt(source.timeoutSec, 900, 1, 3600),
    scheduleName: normalizeText(source.scheduleName) || undefined,
    scheduleEnabled,
    scheduleIntervalMinutes: clampInt(source.scheduleIntervalMinutes, 60, 1, 10080),
    retryCount: clampInt(source.retryCount, 0, 0, 10),
    retryDelaySeconds: clampInt(source.retryDelaySeconds, 30, 1, 3600),
    args: normalizeStringArray(source.args),
    env: normalizeStringRecord(source.env)
  }
}

const buildStarterExecutionHubSuggestion = (jobName, recordFiles, executionHubDraft = null) => {
  const draft = normalizeExecutionHubDraft(executionHubDraft)
  const prompt = normalizeText(draft?.prompt)
  return {
    scheduleName: normalizeText(draft?.scheduleName) || `Starter · ${jobName}`,
    cwd: normalizeText(draft?.cwd) || pluginRoot,
    prompt: prompt || [
      'Read the starter plugin context and state files before acting.',
      'Append JSONL progress updates to progress.jsonl as work advances.',
      'Write deliverables into the artifact directory.',
      'Do not overwrite state.json unless the task explicitly requires it.'
    ].join('\n'),
    recordFiles
  }
}

const readStarterAutomationBundle = async (runtime, recordFiles) => {
  return await runtime.readBundle({ recordFiles })
}

const createCallbackConfig = (raw) => {
  const callback = asObject(raw)
  if (!callback) return null
  const url = String(callback.url || '').trim()
  if (!url) return null
  const parsed = new URL(url)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('callback.url must be http/https')
  }

  const retry = asObject(callback.retry) || {}
  return {
    url: parsed.toString(),
    secret: String(callback.secret || '').trim(),
    timeoutMs: clampInt(callback.timeoutMs, 5000, 100, 60000),
    signatureHeader: String(callback.signatureHeader || 'x-rory-signature').trim() || 'x-rory-signature',
    timestampHeader: String(callback.timestampHeader || 'x-rory-timestamp').trim() || 'x-rory-timestamp',
    retry: {
      maxAttempts: clampInt(retry.maxAttempts, 3, 1, 10),
      delayMs: clampInt(retry.delayMs, 300, 1, 30000),
      backoff: Number(retry.backoff) >= 1 ? Number(retry.backoff) : 2
    }
  }
}

const signBody = async (secret, timestamp, body) => {
  if (!secret) return ''
  const crypto = await import('crypto')
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${body}`, 'utf8')
    .digest('hex')
}

const postJson = async (url, body, timeoutMs, headers = {}) => {
  if (typeof fetch !== 'function') {
    throw new Error('global fetch is unavailable')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...headers
      },
      body,
      signal: controller.signal
    })
    return { ok: res.ok, status: res.status }
  } finally {
    clearTimeout(timer)
  }
}

const sendCallbackEvent = async (cfg, eventName, payload) => {
  if (!cfg) {
    return {
      attempted: false,
      delivered: false,
      attempts: 0,
      lastStatus: 0,
      lastError: ''
    }
  }

  const { maxAttempts, delayMs, backoff } = cfg.retry
  let attempts = 0
  let nextDelay = delayMs
  let lastStatus = 0
  let lastError = ''

  while (attempts < maxAttempts) {
    attempts += 1
    const timestamp = new Date().toISOString()
    const callbackPayload = {
      event: eventName,
      timestamp,
      ...payload
    }
    const body = JSON.stringify(callbackPayload)
    const headers = {}

    if (cfg.secret) {
      const signature = await signBody(cfg.secret, timestamp, body)
      headers[cfg.signatureHeader] = signature
      headers[cfg.timestampHeader] = timestamp
    }

    try {
      const result = await postJson(cfg.url, body, cfg.timeoutMs, headers)
      lastStatus = result.status
      if (result.ok) {
        return {
          attempted: true,
          delivered: true,
          attempts,
          lastStatus,
          lastError: ''
        }
      }
      lastError = `http_${result.status}`
    } catch (error) {
      lastError = error?.message || String(error)
    }

    if (attempts < maxAttempts) {
      await sleep(nextDelay)
      nextDelay = Math.max(1, Math.floor(nextDelay * backoff))
    }
  }

  return {
    attempted: true,
    delivered: false,
    attempts,
    lastStatus,
    lastError
  }
}

export async function handle(args, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'echo',
    title: 'Starter echo',
    codeKey: 'ECHO',
    successMessage: 'Starter echo completed',
    buildSuccessDetails: (result) => ({
      toolCount: Array.isArray(result.tools) ? result.tools.length : 0
    })
  }, async () => {
    const text = args?.text ?? ''
    const tools = await ctx.mcp?.listTools()
    let gitStatus = null

    if (args?.projectPath && ctx.mcp) {
      gitStatus = await ctx.mcp.call('git.status', { projectPath: args.projectPath })
    }

    return {
      ok: true,
      echo: text,
      tools: tools?.map((t) => t.name) ?? [],
      gitStatus
    }
  })
}

export async function openUrl(args, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'open_url',
    title: 'Starter open URL',
    codeKey: 'OPEN_URL',
    successMessage: 'Starter browser.run call completed',
    buildSuccessDetails: (_result, currentArgs) => ({
      headless: typeof currentArgs?.headless === 'boolean' ? currentArgs.headless : false
    })
  }, async () => {
    const url = args?.url ? String(args.url) : ''
    if (!url) {
      throw new Error('url is required')
    }
    if (!ctx?.mcp) {
      throw new Error('MCP is unavailable')
    }

    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('only http/https URLs are allowed')
    }

    const headless = typeof args?.headless === 'boolean' ? args.headless : false

    return await ctx.mcp.call('browser.run', {
      headless,
      actions: [{ type: 'goto', url }]
    })
  })
}

export async function openFolder(args, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'open_folder',
    title: 'Starter open folder',
    codeKey: 'OPEN_FOLDER',
    successMessage: 'Starter folder open completed'
  }, async () => {
    const fs = await import('fs')
    const path = await import('path')
    const { shell } = await import('electron')

    const target = args?.path ? String(args.path) : ''
    if (!target) {
      throw new Error('path is required')
    }

    const normalized = path.resolve(target)
    if (!fs.existsSync(normalized)) {
      throw new Error(`path does not exist: ${normalized}`)
    }

    const result = await shell.openPath(normalized)
    if (result) {
      throw new Error(result)
    }

    return { success: true, path: normalized }
  })
}

export async function createFolder(args, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'create_folder',
    title: 'Starter create folder',
    codeKey: 'CREATE_FOLDER',
    successMessage: 'Starter folder creation completed'
  }, async () => {
    const fs = await import('fs')
    const path = await import('path')

    const target = args?.path ? String(args.path) : ''
    if (!target) {
      throw new Error('path is required')
    }

    const normalized = path.resolve(target)
    fs.mkdirSync(normalized, { recursive: true })
    return { success: true, path: normalized }
  })
}

export async function healthCheck(args = {}, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'health_check',
    title: 'Starter health check',
    codeKey: 'HEALTH_CHECK',
    successMessage: 'Starter health check completed',
    buildSuccessDetails: (result) => ({
      localToolCount: Array.isArray(result.localTools) ? result.localTools.length : 0,
      storageAvailable: result.storageAvailable
    })
  }, async ({ requestId }) => {
    const visibleTools = await ctx?.mcp?.listTools?.()
    const localTools = (visibleTools || [])
      .map((tool) => tool.name)
      .filter((name) => name.startsWith(`${PLUGIN_ID}.`))

    return {
      status: 'ok',
      pluginId: ctx?.pluginId || PLUGIN_ID,
      version: ctx?.version || 'unknown',
      requestId,
      generatedAt: nowIso(),
      pluginRootExists: true,
      storageAvailable: typeof ctx?.storage?.keys === 'function',
      localTools
    }
  })
}

export async function debugSnapshot(args = {}, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'debug_snapshot',
    title: 'Starter debug snapshot',
    codeKey: 'DEBUG_SNAPSHOT',
    successMessage: 'Starter debug snapshot captured',
    buildSuccessDetails: (result) => ({
      storageKeyCount: Array.isArray(result.snapshot?.storageKeys) ? result.snapshot.storageKeys.length : 0
    })
  }, async ({ requestId }) => {
    const includeStorageKeys = args.includeStorageKeys !== false
    const storageKeys = includeStorageKeys && typeof ctx?.storage?.keys === 'function'
      ? await ctx.storage.keys()
      : []
    const visibleTools = await ctx?.mcp?.listTools?.()

    return {
      status: 'ok',
      requestId,
      snapshot: {
        pluginId: ctx?.pluginId || PLUGIN_ID,
        version: ctx?.version || 'unknown',
        generatedAt: nowIso(),
        pluginRoot,
        scriptDir,
        starterAutomationRoot,
        webUiEntry: path.join(pluginRoot, 'webui', 'dashboard', 'index.html'),
        demoPageEntry: path.join(pluginRoot, 'ui', 'DemoPage.js'),
        localTools: (visibleTools || [])
          .map((tool) => tool.name)
          .filter((name) => name.startsWith(`${PLUGIN_ID}.`)),
        storageKeys
      }
    }
  })
}

export async function emitLogsWithCallback(args = {}, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'emit_logs',
    title: 'Starter emit logs',
    codeKey: 'EMIT_LOGS',
    successMessage: 'Starter log emission completed',
    buildSuccessDetails: (result, currentArgs) => ({
      repeat: clampInt(currentArgs.repeat, 5, 1, 50),
      callbackAttempted: Boolean(result.callback?.attempted),
      callbackDelivered: Boolean(result.callback?.delivered)
    })
  }, async () => {
    const message = String(args.message || '').trim() || 'starter progress'
    const level = normalizeLevel(args.level, 'info')
    const repeat = clampInt(args.repeat, 5, 1, 50)
    const intervalMs = clampInt(args.intervalMs, 200, 0, 10000)
    const streamId = `stream_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const callbackCfg = createCallbackConfig(args.callback)
    const lines = []

    const callbackStats = {
      attempted: false,
      delivered: true,
      attempts: 0,
      lastStatus: 0,
      lastError: ''
    }

    const mergeCallbackStats = (next) => {
      callbackStats.attempted = callbackStats.attempted || Boolean(next?.attempted)
      callbackStats.delivered = callbackStats.delivered && Boolean(next?.delivered ?? true)
      callbackStats.attempts += Number(next?.attempts || 0)
      callbackStats.lastStatus = Number(next?.lastStatus || callbackStats.lastStatus || 0)
      callbackStats.lastError = String(next?.lastError || callbackStats.lastError || '')
    }

    const opened = await sendCallbackEvent(callbackCfg, 'stream_opened', {
      streamId,
      level,
      repeat
    })
    mergeCallbackStats(opened)

    for (let i = 0; i < repeat; i += 1) {
      if (intervalMs > 0 && i > 0) {
        await sleep(intervalMs)
      }
      const seq = i + 1
      const line = `[${level.toUpperCase()}][${seq}/${repeat}] ${message}`
      lines.push(line)

      const chunk = await sendCallbackEvent(callbackCfg, 'stream_chunk', {
        streamId,
        seq,
        line
      })
      mergeCallbackStats(chunk)
    }

    const closed = await sendCallbackEvent(callbackCfg, 'stream_closed', {
      streamId,
      total: repeat
    })
    mergeCallbackStats(closed)

    return {
      ok: true,
      streamId,
      lines,
      callback: callbackStats
    }
  })
}

export async function automationRecordsDemo(args = {}, ctx) {
  return runStarterOperation(args, ctx, {
    name: 'automation_records_demo',
    title: 'Starter automation records demo',
    codeKey: 'AUTOMATION_RECORDS_DEMO',
    successMessage: 'Starter automation records demo completed',
    buildSuccessDetails: (result) => ({
      action: result.action,
      jobName: result.jobName
    })
  }, async () => {
    const action = normalizeText(args.action).toLowerCase() || 'prepare'
    if (!['prepare', 'progress', 'complete', 'read'].includes(action)) {
      throw new Error('action must be one of: prepare, progress, complete, read')
    }

    const runtime = ensureAutomationRuntime(ctx)
    const { jobName, baseDir, recordFiles } = buildStarterAutomationRecordFiles(args)
    await runtime.ensureFiles({ recordFiles })

    if (action === 'prepare') {
      const preparedAt = nowIso()
      const executionHubDraft = normalizeExecutionHubDraft(args.executionHubDraft)
      const suggestedExecutionHub = buildStarterExecutionHubSuggestion(jobName, recordFiles, executionHubDraft)
      const prepareSummary = executionHubDraft
        ? 'starter automation demo prepared from Execution Hub draft'
        : 'starter automation demo prepared'
      await runtime.writeContext({
        recordFiles,
        context: {
          pluginId: ctx?.pluginId || PLUGIN_ID,
          jobName,
          baseDir,
          preparedAt,
          suggestedExecutionHub,
          ...(executionHubDraft ? { requestedExecutionHubDraft: executionHubDraft } : {})
        }
      })
      await runtime.writeState({
        recordFiles,
        state: {
          taskName: jobName,
          status: 'queued',
          summary: prepareSummary,
          updatedAt: preparedAt,
          ...(executionHubDraft?.engineId ? { engineId: executionHubDraft.engineId } : {}),
          ...(executionHubDraft ? {
            meta: {
              source: 'execution-hub-draft',
              runMode: executionHubDraft.runMode,
              scheduleEnabled: executionHubDraft.scheduleEnabled,
              scheduleIntervalMinutes: executionHubDraft.scheduleIntervalMinutes,
              executionCwd: executionHubDraft.cwd || '',
              templateTitle: executionHubDraft.templateTitle || '',
              argCount: executionHubDraft.args.length,
              envCount: Object.keys(executionHubDraft.env || {}).length
            }
          } : {})
        }
      })
      await runtime.appendProgress({
        recordFiles,
        entry: {
          ts: preparedAt,
          phase: 'prepare',
          percent: 0,
          message: prepareSummary,
          ...(executionHubDraft ? {
            details: {
              engineId: executionHubDraft.engineId || '',
              runMode: executionHubDraft.runMode,
              scheduleIntervalMinutes: executionHubDraft.scheduleIntervalMinutes
            }
          } : {})
        }
      })
    }

    if (action === 'progress' || action === 'complete') {
      const bundle = await readStarterAutomationBundle(runtime, recordFiles)
      const state = bundle.state || {}
      const artifactName = normalizeText(args.artifactName)
      const message = normalizeText(args.message) || (action === 'complete' ? 'starter automation demo completed' : 'starter automation demo advanced')
      const phase = normalizeText(args.phase) || (action === 'complete' ? 'complete' : 'progress')
      const percent = action === 'complete'
        ? 100
        : clampInt(args.percent, 50, 0, 99)
      let artifactPath = ''
      const nextArtifacts = Array.isArray(state.artifacts) ? [...state.artifacts] : []

      if (artifactName && ctx?.fs?.writeFile) {
        artifactPath = path.join(recordFiles.artifactDir, `${sanitizeSlug(artifactName, 'artifact')}.md`)
        await ctx.fs.writeFile(
          artifactPath,
          `# ${artifactName}\n\n${message}\n\nGenerated at ${nowIso()} by Rory External Starter.\n`
        )
        if (!nextArtifacts.includes(artifactPath)) {
          nextArtifacts.push(artifactPath)
        }
      }

      await runtime.appendProgress({
        recordFiles,
        entry: {
          phase,
          percent,
          message,
          ...(artifactPath ? { artifactPath } : {})
        }
      })
      await runtime.writeState({
        recordFiles,
        state: {
          ...state,
          taskName: jobName,
          status: action === 'complete' ? 'success' : 'running',
          summary: message,
          updatedAt: nowIso(),
          ...(action === 'complete' ? { finishedAt: nowIso() } : {}),
          ...(nextArtifacts.length ? { artifacts: nextArtifacts } : {})
        }
      })
    }

    const bundle = await readStarterAutomationBundle(runtime, recordFiles)
    return {
      ok: true,
      action,
      jobName,
      baseDir,
      recordFiles,
      suggestedExecutionHub: buildStarterExecutionHubSuggestion(jobName, recordFiles, args.executionHubDraft),
      bundle
    }
  })
}
