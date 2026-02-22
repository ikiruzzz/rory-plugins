import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const starterAutomationRoot = path.join(pluginRoot, 'data', 'automation-records')
const jobs = new Map()

const normalizeText = (value) => String(value == null ? '' : value).trim()
const nowIso = () => new Date().toISOString()

const clampInt = (value, fallback, min, max) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(Math.floor(num), max))
}

const sanitizeSlug = (value, fallback = 'starter-persistent') => {
  const normalized = normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
  return normalized || fallback
}

const ensureAutomationRuntime = (ctx) => {
  const runtime = ctx?.runtime?.automationRecords
  if (!runtime) {
    throw new Error('ctx.runtime.automationRecords is unavailable in worker runtime')
  }
  return runtime
}

const buildRecordFiles = (args = {}) => {
  const jobName = normalizeText(args.jobName) || 'starter-persistent'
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
      notes: 'Starter persistent worker owns state and emits heartbeat progress entries.'
    }
  }
}

const serializeJob = (job) => {
  if (!job) return null
  return {
    jobName: job.jobName,
    baseDir: job.baseDir,
    intervalMs: job.intervalMs,
    startedAt: job.startedAt,
    stoppedAt: job.stoppedAt || '',
    status: job.status,
    heartbeatCount: job.heartbeatCount,
    lastHeartbeatAt: job.lastHeartbeatAt || '',
    lastError: job.lastError || '',
    recordFiles: job.recordFiles
  }
}

const writeState = async (runtime, job, extra = {}) => {
  await runtime.writeState({
    recordFiles: job.recordFiles,
    state: {
      taskName: job.jobName,
      status: job.status,
      summary: extra.summary || job.summary || '',
      startedAt: job.startedAt,
      updatedAt: nowIso(),
      ...(job.stoppedAt ? { finishedAt: job.stoppedAt } : {}),
      ...(job.lastError ? { lastError: job.lastError } : {}),
      meta: {
        mode: 'persistent-worker',
        intervalMs: job.intervalMs,
        heartbeatCount: job.heartbeatCount,
        lastHeartbeatAt: job.lastHeartbeatAt || ''
      }
    }
  })
}

const appendProgress = async (runtime, job, entry = {}) => {
  await runtime.appendProgress({
    recordFiles: job.recordFiles,
    entry: {
      ts: nowIso(),
      phase: entry.phase || 'heartbeat',
      percent: entry.percent,
      message: entry.message || '',
      details: {
        heartbeatCount: job.heartbeatCount,
        intervalMs: job.intervalMs,
        ...(entry.details || {})
      }
    }
  })
}

const stopJobInternal = async (runtime, job, reason = 'stopped by user') => {
  if (!job) return null
  if (job.timer) {
    clearInterval(job.timer)
    job.timer = null
  }
  job.status = 'canceled'
  job.stoppedAt = nowIso()
  job.summary = reason
  await appendProgress(runtime, job, {
    phase: 'stop',
    message: reason
  })
  await writeState(runtime, job, { summary: reason })
  return serializeJob(job)
}

const readBundle = async (runtime, recordFiles) => {
  return await runtime.readBundle({ recordFiles })
}

export async function controlPersistentAutomation(args = {}, ctx) {
  const action = normalizeText(args.action).toLowerCase() || 'status'
  if (!['start', 'status', 'stop', 'list'].includes(action)) {
    throw new Error('action must be one of: start, status, stop, list')
  }

  const runtime = ensureAutomationRuntime(ctx)
  if (action === 'list') {
    return {
      ok: true,
      action,
      jobs: Array.from(jobs.values()).map((job) => serializeJob(job))
    }
  }

  const { jobName, baseDir, recordFiles } = buildRecordFiles(args)
  const existing = jobs.get(jobName)

  if (action === 'status') {
    return {
      ok: true,
      action,
      job: serializeJob(existing),
      bundle: await readBundle(runtime, recordFiles)
    }
  }

  if (action === 'stop') {
    const stopped = await stopJobInternal(runtime, existing, normalizeText(args.message) || 'persistent worker stopped')
    jobs.delete(jobName)
    return {
      ok: true,
      action,
      jobName,
      baseDir,
      recordFiles,
      job: stopped,
      bundle: await readBundle(runtime, recordFiles)
    }
  }

  const intervalMs = clampInt(args.intervalMs, 5000, 1000, 60_000)
  if (existing?.status === 'running') {
    return {
      ok: true,
      action,
      alreadyRunning: true,
      job: serializeJob(existing),
      bundle: await readBundle(runtime, existing.recordFiles)
    }
  }

  await runtime.ensureFiles({ recordFiles })
  const startedAt = nowIso()
  await runtime.writeContext({
    recordFiles,
    context: {
      pluginId: ctx?.pluginId || 'rory-external-starter',
      jobName,
      baseDir,
      startedAt,
      workerMode: 'persistent',
      intervalMs,
      suggestedExecutionHub: {
        scheduleName: `Starter Heartbeat · ${jobName}`,
        cwd: pluginRoot,
        recordFiles
      }
    }
  })

  const job = {
    jobName,
    baseDir,
    recordFiles,
    intervalMs,
    startedAt,
    stoppedAt: '',
    status: 'running',
    heartbeatCount: 0,
    lastHeartbeatAt: '',
    lastError: '',
    summary: 'persistent worker running',
    timer: null,
    ticking: false
  }

  await appendProgress(runtime, job, {
    phase: 'start',
    percent: 0,
    message: 'persistent worker started'
  })
  await writeState(runtime, job, { summary: job.summary })

  job.timer = setInterval(async () => {
    if (job.ticking || job.status !== 'running') return
    job.ticking = true
    try {
      job.heartbeatCount += 1
      job.lastHeartbeatAt = nowIso()
      job.summary = `heartbeat #${job.heartbeatCount}`
      await appendProgress(runtime, job, {
        phase: 'heartbeat',
        message: job.summary
      })
      await writeState(runtime, job, { summary: job.summary })
    } catch (error) {
      job.lastError = error?.message || String(error)
      job.summary = `heartbeat failed: ${job.lastError}`
      await writeState(runtime, job, { summary: job.summary })
    } finally {
      job.ticking = false
    }
  }, intervalMs)

  jobs.set(jobName, job)
  return {
    ok: true,
    action,
    job: serializeJob(job),
    bundle: await readBundle(runtime, recordFiles)
  }
}
