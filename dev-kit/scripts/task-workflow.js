import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { listProjects, listDeployProfiles, triggerDeployProfile } from './devops-hub.js'
import { listRequirements } from './requirements.js'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const dataRoot = path.join(pluginRoot, 'data')
const storePath = path.join(dataRoot, 'task-workflow.json')

const STORE_SCHEMA_VERSION = 'mywork.workflow.v1'
const MAX_TIMEOUT_MS = 30 * 60 * 1000
const DEFAULT_GIT_TIMEOUT_MS = 180000
const WORKSPACE_DIR_NAME = '.rory-bugfix-workspaces'
const DOCUMENT_SKILL_NAME = 'document-skills'
const DOCUMENT_SKILL_ALIAS = 'document'
const DOCUMENT_SKILL_PATH = (() => {
  const homeDir = os.homedir()
  const codexHome = toSafeString(process.env.CODEX_HOME)
  const candidates = [
    codexHome ? path.join(codexHome, 'skills', 'document-skills', 'SKILL.md') : '',
    path.join(homeDir, '.agents', 'skills', 'document-skills', 'SKILL.md'),
    path.join(homeDir, '.codex', 'skills', 'document-skills', 'SKILL.md')
  ].filter(Boolean)
  return candidates.find((candidate) => fsSync.existsSync(candidate)) || '/path/to/document-skills/SKILL.md'
})()
const FEATURE_ANALYSIS_DIR_NAME = 'feature-analysis'

const nowIso = () => new Date().toISOString()
const randomId = (prefix) => `${prefix}_${Date.now()}_${randomBytes(3).toString('hex')}`

const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
const asArray = (value) => (Array.isArray(value) ? value : [])
const toSafeString = (value) => String(value == null ? '' : value).trim()

const clampInt = (value, fallback, min, max) => {
  const normalized = Number(value)
  if (!Number.isFinite(normalized)) return fallback
  return Math.max(min, Math.min(Math.floor(normalized), max))
}

const parseJsonObject = (value, fallback = {}) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return JSON.parse(JSON.stringify(value))
  }
  const text = toSafeString(value)
  if (!text) return JSON.parse(JSON.stringify(fallback))
  try {
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed
    }
  } catch {
    // ignore parse errors and fall back below
  }
  return JSON.parse(JSON.stringify(fallback))
}

const parseStringArray = (value, fallback = []) => {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((item) => toSafeString(item)).filter(Boolean)))
  }
  const text = toSafeString(value)
  if (!text) return Array.isArray(fallback) ? fallback.slice() : []
  return Array.from(new Set(
    text
      .split(/[\n,]/g)
      .map((item) => item.trim())
      .filter(Boolean)
  ))
}

const sanitizeSlug = (value, fallback = 'task') => {
  const normalized = toSafeString(value)
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/\/{2,}/g, '/')
    .replace(/^-+|-+$/g, '')
    .replace(/^\/+|\/+$/g, '')
  return normalized || fallback
}

const sanitizeBranchSegment = (value, fallback = 'task') => {
  return sanitizeSlug(value, fallback).replace(/^\/+|\/+$/g, '')
}

const normalizeTaskStatus = (value) => {
  const normalized = toSafeString(value)
  if (
    normalized === 'draft'
    || normalized === 'queued'
    || normalized === 'running'
    || normalized === 'merging-source'
    || normalized === 'merging-target'
    || normalized === 'deploying'
    || normalized === 'completed'
    || normalized === 'failed'
    || normalized === 'canceled'
  ) {
    return normalized
  }
  return 'draft'
}

const normalizeExecutionTaskStatus = (value) => {
  const normalized = toSafeString(value)
  if (
    normalized === 'queued'
    || normalized === 'running'
    || normalized === 'succeeded'
    || normalized === 'failed'
    || normalized === 'canceled'
  ) {
    return normalized
  }
  return ''
}

const normalizeTaskType = (value) => {
  const normalized = toSafeString(value)
  if (normalized === 'bugfix' || normalized === 'feature-analysis') return normalized
  return 'bugfix'
}

const isBugfixTask = (task) => normalizeTaskType(task?.type) === 'bugfix'
const isFeatureAnalysisTask = (task) => normalizeTaskType(task?.type) === 'feature-analysis'

const derivePathDir = (targetPath) => {
  const input = toSafeString(targetPath)
  if (!input) return ''
  const normalized = input.replace(/[\\/]+$/g, '')
  if (!normalized) return ''
  try {
    if (fsSync.existsSync(normalized)) {
      const stat = fsSync.statSync(normalized)
      return stat.isDirectory() ? normalized : path.dirname(normalized)
    }
  } catch {
    // fall through to suffix heuristics
  }
  const baseName = path.basename(normalized)
  if (baseName.includes('.')) return path.dirname(normalized)
  return normalized
}

const buildFeatureAnalysisOutputDir = (requirementPath, projectName = '') => {
  const baseRoot = derivePathDir(requirementPath) || pluginRoot
  return path.join(
    baseRoot,
    'artifacts',
    FEATURE_ANALYSIS_DIR_NAME,
    sanitizeSlug(projectName || derivePathName(requirementPath) || 'default', 'default')
  )
}

const buildFeatureAnalysisArtifacts = (outputDir) => {
  const baseDir = toSafeString(outputDir)
  return {
    estimateDocPath: baseDir ? path.join(baseDir, 'feature-point-estimate.md') : '',
    outlineDesignDocPath: baseDir ? path.join(baseDir, 'outline-design.md') : ''
  }
}

const derivePathName = (value) => {
  const input = toSafeString(value)
  if (!input) return ''
  const normalized = input.replace(/[\\/]+$/g, '')
  return path.basename(normalized) || normalized
}

const defaultStore = () => ({
  schemaVersion: STORE_SCHEMA_VERSION,
  createdAt: nowIso(),
  updatedAt: nowIso(),
  tasks: []
})

const normalizeTaskEvent = (raw, index = 0) => {
  const source = asObject(raw)
  return {
    id: toSafeString(source.id) || `evt_${index + 1}`,
    at: toSafeString(source.at) || nowIso(),
    status: normalizeTaskStatus(source.status || 'draft'),
    title: toSafeString(source.title) || '任务更新',
    detail: toSafeString(source.detail),
    source: toSafeString(source.source || 'workflow')
  }
}

const normalizeTaskRecord = (raw, index = 0) => {
  const source = asObject(raw)
  const id = toSafeString(source.id) || `wf_${index + 1}`
  const createdAt = toSafeString(source.createdAt) || nowIso()
  const updatedAt = toSafeString(source.updatedAt) || createdAt
  const type = normalizeTaskType(source.type)
  const projectId = toSafeString(source.projectId)
  const projectName = toSafeString(source.projectName)
  const projectPath = toSafeString(source.projectPath)
  const sourceBranch = toSafeString(source.sourceBranch)
  const targetBranch = toSafeString(source.targetBranch)
  const deployProfileId = toSafeString(source.deployProfileId)
  const deployProfileName = toSafeString(source.deployProfileName)
  const cliTemplateId = toSafeString(source.cliTemplateId)
  const cliTemplateTitle = toSafeString(source.cliTemplateTitle)
  const bugfixBranch = toSafeString(source.bugfixBranch)
  const workspacePath = toSafeString(source.workspacePath)
  const requirementId = toSafeString(source.requirementId)
  const requirementTitle = toSafeString(source.requirementTitle)
  const requirementPath = toSafeString(source.requirementPath)
  const outputDir = toSafeString(source.outputDir)
  const estimateDocPath = toSafeString(source.estimateDocPath)
  const outlineDesignDocPath = toSafeString(source.outlineDesignDocPath)
  const executionTaskId = toSafeString(source.executionTaskId)
  const executionTaskStatus = normalizeExecutionTaskStatus(source.executionTaskStatus)
  return {
    id,
    type,
    name: toSafeString(source.name) || (type === 'feature-analysis' ? '功能点分析任务' : 'Bug 修复任务'),
    description: toSafeString(source.description),
    projectId,
    projectName,
    projectPath,
    sourceBranch,
    targetBranch,
    deployProfileId,
    deployProfileName,
    cliTemplateId,
    cliTemplateTitle,
    templateValues: parseJsonObject(source.templateValues, {}),
    bugfixBranch,
    workspacePath,
    requirementId,
    requirementTitle,
    requirementPath,
    resourcePaths: parseStringArray(source.resourcePaths, []),
    outputDir,
    estimateDocPath,
    outlineDesignDocPath,
    executionTaskId,
    executionTaskStatus,
    executionTaskPrompt: toSafeString(source.executionTaskPrompt),
    status: normalizeTaskStatus(source.status),
    latestSummary: toSafeString(source.latestSummary),
    lastError: toSafeString(source.lastError),
    startedAt: toSafeString(source.startedAt),
    finishedAt: toSafeString(source.finishedAt),
    createdAt,
    updatedAt,
    runCount: clampInt(source.runCount, 0, 0, 9999),
    events: asArray(source.events).map((item, eventIndex) => normalizeTaskEvent(item, eventIndex)).slice(-80),
    deployResult: source.deployResult && typeof source.deployResult === 'object'
      ? JSON.parse(JSON.stringify(source.deployResult))
      : undefined
  }
}

const ensureStoreDir = async () => {
  await fs.mkdir(dataRoot, { recursive: true })
}

const readStore = async () => {
  await ensureStoreDir()
  try {
    const raw = await fs.readFile(storePath, 'utf8')
    const parsed = JSON.parse(raw)
    const source = asObject(parsed)
    return {
      schemaVersion: STORE_SCHEMA_VERSION,
      createdAt: toSafeString(source.createdAt) || nowIso(),
      updatedAt: toSafeString(source.updatedAt) || nowIso(),
      tasks: asArray(source.tasks)
        .map((item, index) => normalizeTaskRecord(item, index))
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    }
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return defaultStore()
    }
    throw error
  }
}

const writeStore = async (store) => {
  await ensureStoreDir()
  const tasks = asArray(store?.tasks)
    .map((item, index) => normalizeTaskRecord(item, index))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
  const next = {
    schemaVersion: STORE_SCHEMA_VERSION,
    createdAt: toSafeString(store?.createdAt) || nowIso(),
    updatedAt: nowIso(),
    tasks
  }
  await fs.writeFile(storePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

const addTaskEvent = (task, input) => {
  const event = normalizeTaskEvent({
    id: randomId('evt'),
    at: nowIso(),
    status: input.status || task.status,
    title: input.title,
    detail: input.detail,
    source: input.source || 'workflow'
  })
  const nextEvents = [...asArray(task.events), event].slice(-80)
  return {
    ...task,
    status: normalizeTaskStatus(input.status || task.status),
    updatedAt: nowIso(),
    events: nextEvents
  }
}

const patchTaskRecord = (store, taskId, patch, event) => {
  let changed = false
  store.tasks = store.tasks.map((item) => {
    if (item.id !== taskId) return item
    changed = true
    const next = normalizeTaskRecord({
      ...item,
      ...patch,
      updatedAt: nowIso()
    })
    return event ? addTaskEvent(next, event) : next
  })
  if (!changed) {
    throw new Error(`workflow task not found: ${taskId}`)
  }
  return store
}

const findTask = (store, taskId) => {
  const id = toSafeString(taskId)
  if (!id) return null
  return asArray(store?.tasks).find((item) => item.id === id) || null
}

const ensureBusyStatus = (status) => {
  return (
    status === 'queued'
    || status === 'running'
    || status === 'merging-source'
    || status === 'merging-target'
    || status === 'deploying'
  )
}

const resolveProjectCatalog = async () => {
  const result = await listProjects({ limit: 500 })
  return asArray(result?.projects)
}

const resolveDeployProfileCatalog = async () => {
  const result = await listDeployProfiles({ limit: 500 })
  return asArray(result?.profiles)
}

const resolveRequirementCatalog = async () => {
  const result = await listRequirements()
  return asArray(result?.requirements)
}

const resolveTemplateCatalog = async (context) => {
  const call = context?.mcp?.call
  if (typeof call !== 'function') return []
  const result = await call('executionHub.listTemplates', { includeDisabled: true })
  return asArray(result?.templates)
}

const resolveTaskLookups = async (context) => {
  const [projects, deployProfiles, templates, requirements] = await Promise.all([
    resolveProjectCatalog(),
    resolveDeployProfileCatalog(),
    resolveTemplateCatalog(context).catch(() => []),
    resolveRequirementCatalog().catch(() => [])
  ])
  return { projects, deployProfiles, templates, requirements }
}

const findProjectById = (projects, projectId) => {
  const id = toSafeString(projectId)
  return projects.find((item) => toSafeString(item?.id) === id) || null
}

const buildFallbackProjectFromTask = (task) => {
  const localPath = toSafeString(task?.projectPath || task?.workspacePath)
  if (!localPath) return null
  try {
    if (!fsSync.existsSync(localPath) || !fsSync.statSync(localPath).isDirectory()) {
      return null
    }
  } catch {
    return null
  }
  return {
    id: toSafeString(task?.projectId) || randomId('proj'),
    name: toSafeString(task?.projectName) || path.basename(localPath),
    localPath
  }
}

const resolveProjectRecordForTask = (task, projects) => {
  return findProjectById(projects, task?.projectId) || buildFallbackProjectFromTask(task)
}

const findDeployProfileById = (profiles, profileId) => {
  const id = toSafeString(profileId)
  return profiles.find((item) => toSafeString(item?.id) === id) || null
}

const findTemplateById = (templates, templateId) => {
  const id = toSafeString(templateId)
  return templates.find((item) => toSafeString(item?.id) === id) || null
}

const findRequirementById = (requirements, requirementId) => {
  const id = toSafeString(requirementId)
  return requirements.find((item) => toSafeString(item?.id) === id) || null
}

const buildTaskName = (input, projectName = '', requirementTitle = '') => {
  const explicit = toSafeString(input?.name)
  if (explicit) return explicit
  const projectLabel = toSafeString(projectName || input?.projectName)
  const requirementLabel = toSafeString(requirementTitle || input?.requirementTitle)
  if (normalizeTaskType(input?.type) === 'feature-analysis') {
    if (projectLabel) return `功能点分析 · ${projectLabel}`
    if (requirementLabel) return `功能点分析 · ${requirementLabel}`
    return '功能点分析任务'
  }
  if (projectLabel) return `Bug 修复 · ${projectLabel}`
  return 'Bug 修复任务'
}

const buildBugfixBranchName = (task, runIndex) => {
  const fromInput = toSafeString(task?.bugfixBranch)
  if (fromInput) return sanitizeBranchSegment(fromInput, `bugfix/${task.id}`)
  const base = sanitizeBranchSegment(task?.sourceBranch || 'main', 'main').replace(/\//g, '-')
  const name = sanitizeBranchSegment(task?.name || task?.id, task?.id)
  return `bugfix/${base}/${name}-${runIndex}`
}

const buildWorkspacePath = (projectPath, taskId, runIndex) => {
  const baseName = path.basename(projectPath || 'repo')
  return path.join(
    path.dirname(projectPath || pluginRoot),
    WORKSPACE_DIR_NAME,
    sanitizeSlug(baseName, 'repo'),
    `${sanitizeSlug(taskId, 'task')}-run-${runIndex}`
  )
}

const spawnGit = async ({ cwd, args, timeoutMs = DEFAULT_GIT_TIMEOUT_MS }) => {
  const effectiveTimeoutMs = clampInt(timeoutMs, DEFAULT_GIT_TIMEOUT_MS, 1000, MAX_TIMEOUT_MS)
  return await new Promise((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false

    const child = spawn('git', args, {
      cwd,
      env: process.env,
      stdio: 'pipe'
    })

    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGTERM')
    }, effectiveTimeoutMs)

    const finalize = (handler, payload) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      handler(payload)
    }

    child.stdout.on('data', (chunk) => {
      stdout += String(chunk || '')
    })
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk || '')
    })
    child.on('error', (error) => {
      finalize(reject, error)
    })
    child.on('close', (code) => {
      const result = {
        ok: code === 0,
        code,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        timedOut,
        args
      }
      if (code === 0) {
        finalize(resolve, result)
        return
      }
      const message = [
        `git ${args.join(' ')} failed`,
        timedOut ? `timeout ${effectiveTimeoutMs}ms` : `exit ${code}`,
        result.stderr || result.stdout
      ].filter(Boolean).join(': ')
      const error = new Error(message)
      error.result = result
      finalize(reject, error)
    })
  })
}

const resolveGitRoot = async (projectPath) => {
  const cwd = toSafeString(projectPath)
  if (!cwd) throw new Error('project path required')
  if (!fsSync.existsSync(cwd)) throw new Error(`project path not found: ${cwd}`)
  const result = await spawnGit({
    cwd,
    args: ['rev-parse', '--show-toplevel']
  })
  return toSafeString(result.stdout)
}

const ensureCleanWorkspace = async (workspacePath) => {
  const status = await spawnGit({
    cwd: workspacePath,
    args: ['status', '--porcelain']
  })
  if (toSafeString(status.stdout)) {
    throw new Error('bugfix workspace still has uncommitted changes; CLI stage must commit or clean the workspace before merge')
  }
}

const ensureBranchHasCommits = async (workspacePath, sourceBranch, bugfixBranch) => {
  await spawnGit({
    cwd: workspacePath,
    args: ['fetch', 'origin', sourceBranch, bugfixBranch]
  })
  const result = await spawnGit({
    cwd: workspacePath,
    args: ['rev-list', '--count', `origin/${sourceBranch}..${bugfixBranch}`]
  })
  const count = Number(result.stdout || 0)
  if (!Number.isFinite(count) || count <= 0) {
    throw new Error('bugfix branch has no new commits compared with source branch')
  }
  return count
}

const resolveOriginUrl = async (projectPath) => {
  const result = await spawnGit({
    cwd: projectPath,
    args: ['remote', 'get-url', 'origin']
  })
  const originUrl = toSafeString(result.stdout)
  if (!originUrl) throw new Error('origin remote not configured for this project')
  return originUrl
}

const ensureParentDir = async (targetPath) => {
  await fs.mkdir(path.dirname(targetPath), { recursive: true })
}

const cloneWorkspace = async ({ projectPath, workspacePath, originUrl }) => {
  if (fsSync.existsSync(workspacePath)) {
    await fs.rm(workspacePath, { recursive: true, force: true })
  }
  await ensureParentDir(workspacePath)
  await spawnGit({
    cwd: path.dirname(workspacePath),
    args: ['clone', projectPath, workspacePath],
    timeoutMs: MAX_TIMEOUT_MS
  })
  await spawnGit({
    cwd: workspacePath,
    args: ['remote', 'set-url', 'origin', originUrl]
  })
}

const prepareBugfixWorkspace = async ({ projectPath, sourceBranch, bugfixBranch, workspacePath }) => {
  const originUrl = await resolveOriginUrl(projectPath)
  await cloneWorkspace({ projectPath, workspacePath, originUrl })
  await spawnGit({
    cwd: workspacePath,
    args: ['fetch', 'origin', sourceBranch]
  })
  await spawnGit({
    cwd: workspacePath,
    args: ['checkout', '-B', bugfixBranch, `origin/${sourceBranch}`]
  })
  return {
    workspacePath,
    originUrl
  }
}

const pushBranch = async (workspacePath, branch) => {
  await spawnGit({
    cwd: workspacePath,
    args: ['push', '-u', 'origin', branch]
  })
}

const checkoutRemoteBranch = async (workspacePath, branch) => {
  await spawnGit({
    cwd: workspacePath,
    args: ['fetch', 'origin', branch]
  })
  await spawnGit({
    cwd: workspacePath,
    args: ['checkout', '-B', branch, `origin/${branch}`]
  })
}

const mergeBranchIntoCurrent = async (workspacePath, branch, message) => {
  const args = ['merge', '--no-ff', branch]
  const commitMessage = toSafeString(message)
  if (commitMessage) {
    args.push('-m', commitMessage)
  }
  await spawnGit({
    cwd: workspacePath,
    args
  })
}

const buildBugfixExecutionPrompt = (task, runIndex) => {
  return [
    `你正在执行 Rory 的 Bug 修复工作流，第 ${runIndex} 次运行。`,
    '',
    '上下文：',
    `- 项目：${task.projectName || task.projectId}`,
    `- 当前工作目录：${task.workspacePath}`,
    `- 当前修复分支：${task.bugfixBranch}`,
    `- 源分支：${task.sourceBranch}`,
    `- 目标分支：${task.targetBranch}`,
    `- 部署模板：${task.deployProfileName || task.deployProfileId || '未配置'}`,
    '',
    '任务说明：',
    task.description || '请修复当前缺陷，并给出必要验证。',
    '',
    '强约束：',
    '1. 只在当前 bugfix 分支工作，不要自行 merge 或切换到源分支/目标分支。',
    '2. 必须执行必要验证，并在最终总结里写清验证结果与剩余风险。',
    '3. 在结束前确保当前工作区没有未提交变更。',
    '4. 必须至少创建一个 git commit，后续 merge 由工作流自动完成。',
    '5. 如果发现阻塞，请明确写出阻塞点，不要伪造完成结果。',
    '',
    '最终回复请包含：',
    '- 修复摘要',
    '- 验证结果',
    '- commit 摘要或 commit hash',
    '- 风险提示'
  ].join('\n')
}

const buildFeatureAnalysisExecutionPrompt = (task, runIndex) => {
  const resourceLines = asArray(task.resourcePaths).map((item) => `- ${item}`)
  return [
    `你正在执行 Rory 的功能点分析工作流，第 ${runIndex} 次运行。`,
    '',
    `请优先参考并使用 document 文档 skill（本地 skill 为 [$${DOCUMENT_SKILL_NAME}](${DOCUMENT_SKILL_PATH})）来组织文档结构和内容编排。`,
    `如果当前 CLI 环境直接暴露为 ${DOCUMENT_SKILL_ALIAS}，优先调用它；如果需要更细的文档生成步骤，可以继续使用该技能中的子技能。`,
    '默认最终至少保留 Markdown 文档。',
    '',
    '上下文：',
    `- 项目：${task.projectName || task.projectId}`,
    `- 项目目录：${task.projectPath}`,
    `- 需求资源：${task.requirementTitle || task.requirementId || '未绑定资源实例'}`,
    `- 需求文档目录/文件：${task.requirementPath}`,
    `- 输出目录：${task.outputDir}`,
    `- 功能点评估文档：${task.estimateDocPath}`,
    `- 概要设计文档：${task.outlineDesignDocPath}`,
    '',
    '相关资源：',
    ...(resourceLines.length ? resourceLines : ['- 未额外提供，请自行从项目目录和需求目录中识别相关上下文']),
    '',
    '补充要求：',
    task.description || '请结合项目现状输出功能点拆解、工作量评估和概要设计，明确假设与风险。',
    '',
    '强约束：',
    '1. 这是分析任务，不要修改业务代码、不要创建 git commit、不要触发部署。',
    '2. 必须阅读需求目录与项目代码基线后再输出结论，不要只凭标题猜测。',
    '3. 若信息不足，明确写出缺失信息、假设前提和需要补充确认的问题。',
    '4. 最终至少产出两个 Markdown 文件到指定输出路径，文件名必须分别是 feature-point-estimate.md 和 outline-design.md。',
    '',
    '文档要求：',
    '1. feature-point-estimate.md 至少包含：背景与范围、功能点拆解、复杂度判断、工作量评估、依赖与风险、待确认事项。',
    '2. outline-design.md 至少包含：目标与范围、现状理解、模块/页面/接口影响、核心流程设计、数据与状态变更、测试与发布考虑、开放问题。',
    '3. 文档内容需要明确引用使用了哪些需求文件和相关资源。',
    '',
    '最终回复请包含：',
    '- 输出文档路径',
    '- 核心分析摘要',
    '- 关键风险或待确认事项'
  ].join('\n')
}

const buildExecutionPrompt = (task, runIndex) => {
  if (isFeatureAnalysisTask(task)) return buildFeatureAnalysisExecutionPrompt(task, runIndex)
  return buildBugfixExecutionPrompt(task, runIndex)
}

const requireMcpContext = (context) => {
  const call = context?.mcp?.call
  if (typeof call !== 'function') {
    throw new Error('workflow runtime MCP adapter unavailable')
  }
  return context.mcp
}

const normalizeExecutionTask = (raw) => {
  const source = asObject(raw)
  const task = asObject(source.task) || source
  const id = toSafeString(task.id || source.id)
  if (!id) {
    throw new Error('execution hub task not returned')
  }
  return task
}

const listExecutionTasksViaMcp = async (context, payload = {}) => {
  const mcp = requireMcpContext(context)
  const result = await mcp.call('executionHub.listTasks', payload)
  return asArray(result?.tasks)
}

const getExecutionTaskViaMcp = async (context, taskId) => {
  const mcp = requireMcpContext(context)
  const result = await mcp.call('executionHub.getTask', { taskId })
  return asObject(result?.task)
}

const listExecutionTaskLogsViaMcp = async (context, taskId, limit = 30) => {
  const mcp = requireMcpContext(context)
  const result = await mcp.call('executionHub.listTaskLogs', {
    taskId,
    limit: clampInt(limit, 30, 1, 200)
  })
  return asArray(result?.logs)
}

const createExecutionTaskFromTemplateViaMcp = async (context, payload) => {
  const mcp = requireMcpContext(context)
  const result = await mcp.call('executionHub.createTaskFromTemplate', payload)
  return normalizeExecutionTask(result)
}

const buildLatestSummary = (logs, task) => {
  const sorted = asArray(logs)
    .slice()
    .sort((a, b) => Number(b?.id || 0) - Number(a?.id || 0))
  const hit = sorted.find((entry) => toSafeString(entry?.summary || entry?.content))
  if (hit) return toSafeString(hit.summary || hit.content)
  return toSafeString(task?.lastError || task?.stdout || task?.stderr)
}

const buildTemplateValues = (task) => {
  if (isFeatureAnalysisTask(task)) {
    return {
      workspacePath: task.projectPath,
      projectPath: task.projectPath,
      projectName: task.projectName,
      requirementTitle: task.requirementTitle,
      requirementPath: task.requirementPath,
      resourcePaths: asArray(task.resourcePaths),
      resourcePathsText: asArray(task.resourcePaths).join('\n'),
      outputDir: task.outputDir,
      estimateDocPath: task.estimateDocPath,
      outlineDesignDocPath: task.outlineDesignDocPath,
      taskDescription: task.description,
      documentSkillName: DOCUMENT_SKILL_NAME,
      documentSkillAlias: DOCUMENT_SKILL_ALIAS,
      documentSkillPath: DOCUMENT_SKILL_PATH,
      documentSkillHint: '优先使用 document 文档 skill（本地为 document-skills）整理功能点评估与概要设计文档结构',
      workflowSummary: `分析 ${task.projectName || task.projectId} 的需求功能点并生成概要设计文档`,
      ...(parseJsonObject(task.templateValues, {}))
    }
  }
  return {
    workspacePath: task.workspacePath,
    projectPath: task.projectPath,
    projectName: task.projectName,
    sourceBranch: task.sourceBranch,
    targetBranch: task.targetBranch,
    bugfixBranch: task.bugfixBranch,
    bugDescription: task.description,
    taskDescription: task.description,
    workflowSummary: `修复 ${task.projectName || task.projectId} 的缺陷，并在 ${task.bugfixBranch} 分支完成提交`,
    deployProfileName: task.deployProfileName || '',
    ...(parseJsonObject(task.templateValues, {}))
  }
}

const resolveTemplateForTask = (task, lookups) => {
  const project = resolveProjectRecordForTask(task, lookups.projects)
  if (!project) throw new Error(`project not found: ${task.projectId}`)
  if (!toSafeString(project?.localPath)) throw new Error(`project localPath missing: ${task.projectId}`)

  const template = findTemplateById(lookups.templates, task.cliTemplateId)
  if ((lookups.templates || []).length > 0 && !template) {
    throw new Error(`execution hub template not found: ${task.cliTemplateId}`)
  }

  return { project, template }
}

const validateBugfixTaskPayload = (task, lookups) => {
  if (!task.projectId) throw new Error('projectId required')
  if (!task.sourceBranch) throw new Error('sourceBranch required')
  if (!task.targetBranch) throw new Error('targetBranch required')
  if (!task.description) throw new Error('description required')
  if (!task.cliTemplateId) throw new Error('cliTemplateId required')

  const { project, template } = resolveTemplateForTask(task, lookups)
  const deployProfile = task.deployProfileId
    ? findDeployProfileById(lookups.deployProfiles, task.deployProfileId)
    : null
  if (task.deployProfileId && !deployProfile) {
    throw new Error(`deploy profile not found: ${task.deployProfileId}`)
  }

  return { project, deployProfile, template }
}

const buildRequirementResourcePaths = (requirement) => {
  if (!requirement || typeof requirement !== 'object') return []
  const displayFieldPaths = asArray(requirement.displayFields)
    .filter((field) => toSafeString(field?.type) === 'path')
    .filter((field) => toSafeString(field?.id) !== 'requirementPath')
    .map((field) => field?.value)
  return parseStringArray([
    requirement.uiPath,
    requirement.remotePath,
    ...displayFieldPaths
  ].filter(Boolean))
}

const validateFeatureAnalysisTaskPayload = (task, lookups) => {
  if (!task.projectId) throw new Error('projectId required')
  if (!task.cliTemplateId) throw new Error('cliTemplateId required')

  const { project, template } = resolveTemplateForTask(task, lookups)
  const requirement = task.requirementId
    ? findRequirementById(lookups.requirements, task.requirementId)
    : null
  if (task.requirementId && !requirement) {
    throw new Error(`requirement resource not found: ${task.requirementId}`)
  }

  const requirementPath = toSafeString(task.requirementPath || requirement?.requirementPath)
  if (!requirementPath) throw new Error('requirementPath required')
  if (!fsSync.existsSync(requirementPath)) {
    throw new Error(`requirementPath not found: ${requirementPath}`)
  }

  const outputDir = toSafeString(task.outputDir || buildFeatureAnalysisOutputDir(requirementPath, project?.name || task.projectName))
  if (!outputDir) throw new Error('outputDir required')

  const resourcePaths = parseStringArray(task.resourcePaths, buildRequirementResourcePaths(requirement))
  const artifactPaths = buildFeatureAnalysisArtifacts(outputDir)

  return {
    project,
    template,
    requirement,
    requirementPath,
    resourcePaths,
    outputDir,
    ...artifactPaths
  }
}

const validateTaskPayload = (task, lookups) => {
  if (isBugfixTask(task)) {
    return validateBugfixTaskPayload(task, lookups)
  }
  if (isFeatureAnalysisTask(task)) {
    return validateFeatureAnalysisTaskPayload(task, lookups)
  }
  throw new Error(`unsupported task type: ${task.type}`)
}

const updateResolvedFields = (task, resolved) => {
  return normalizeTaskRecord({
    ...task,
    name: buildTaskName(
      task,
      resolved?.project?.name || task.projectName,
      resolved?.requirement?.title || task.requirementTitle
    ),
    projectName: toSafeString(resolved?.project?.name || task.projectName),
    projectPath: toSafeString(resolved?.project?.localPath || task.projectPath),
    deployProfileName: toSafeString(resolved?.deployProfile?.name || task.deployProfileName),
    cliTemplateTitle: toSafeString(resolved?.template?.title || task.cliTemplateTitle),
    requirementTitle: toSafeString(resolved?.requirement?.title || task.requirementTitle),
    requirementPath: toSafeString(resolved?.requirementPath || resolved?.requirement?.requirementPath || task.requirementPath),
    resourcePaths: parseStringArray(
      asArray(task.resourcePaths).length ? task.resourcePaths : (resolved?.resourcePaths || []),
      []
    ),
    outputDir: toSafeString(resolved?.outputDir || task.outputDir),
    estimateDocPath: toSafeString(resolved?.estimateDocPath || task.estimateDocPath),
    outlineDesignDocPath: toSafeString(resolved?.outlineDesignDocPath || task.outlineDesignDocPath)
  })
}

const persistTaskUpdate = async (store, taskId, patch, event) => {
  patchTaskRecord(store, taskId, patch, event)
  return await writeStore(store)
}

const finalizeBugfixWorkflow = async (context, store, task) => {
  const runIndex = Math.max(1, clampInt(task.runCount || 1, 1, 1, 9999))
  await persistTaskUpdate(store, task.id, {}, {
    status: 'merging-source',
    title: '开始合并修复分支',
    detail: `${task.bugfixBranch} -> ${task.sourceBranch}`
  })

  await ensureCleanWorkspace(task.workspacePath)
  const commitCount = await ensureBranchHasCommits(task.workspacePath, task.sourceBranch, task.bugfixBranch)

  await pushBranch(task.workspacePath, task.bugfixBranch)
  await persistTaskUpdate(store, task.id, {
    latestSummary: `已推送 bugfix 分支，新增 ${commitCount} 个 commit`,
    lastError: ''
  }, {
    status: 'merging-source',
    title: '已推送修复分支',
    detail: `${task.bugfixBranch} 已推送到 origin`
  })

  await checkoutRemoteBranch(task.workspacePath, task.sourceBranch)
  await spawnGit({
    cwd: task.workspacePath,
    args: ['pull', 'origin', task.sourceBranch]
  })
  await mergeBranchIntoCurrent(
    task.workspacePath,
    task.bugfixBranch,
    `Merge branch '${task.bugfixBranch}' into ${task.sourceBranch}`
  )
  await pushBranch(task.workspacePath, task.sourceBranch)

  if (task.targetBranch && task.targetBranch !== task.sourceBranch) {
    await persistTaskUpdate(store, task.id, {}, {
      status: 'merging-target',
      title: '开始合并到目标分支',
      detail: `${task.sourceBranch} -> ${task.targetBranch}`
    })
    await checkoutRemoteBranch(task.workspacePath, task.targetBranch)
    await spawnGit({
      cwd: task.workspacePath,
      args: ['pull', 'origin', task.targetBranch]
    })
    await mergeBranchIntoCurrent(
      task.workspacePath,
      task.sourceBranch,
      `Merge branch '${task.sourceBranch}' into ${task.targetBranch}`
    )
    await pushBranch(task.workspacePath, task.targetBranch)
  }

  let deployResult = task.deployResult
  if (task.deployProfileId) {
    await persistTaskUpdate(store, task.id, {}, {
      status: 'deploying',
      title: '开始触发部署',
      detail: task.deployProfileName || task.deployProfileId
    })
    deployResult = await triggerDeployProfile({ profileId: task.deployProfileId })
  }

  await persistTaskUpdate(store, task.id, {
    status: 'completed',
    latestSummary: `第 ${runIndex} 次运行完成，修复分支已合并并${task.deployProfileId ? '触发部署' : '完成分支推进'}`,
    lastError: '',
    finishedAt: nowIso(),
    deployResult
  }, {
    status: 'completed',
    title: '工作流完成',
    detail: task.deployProfileId
      ? `已完成分支合并并触发部署 ${task.deployProfileName || task.deployProfileId}`
      : '已完成分支合并'
  })
}

const collectFeatureAnalysisMissingArtifacts = (task) => {
  return [
    { label: '功能点评估', artifactPath: toSafeString(task.estimateDocPath) },
    { label: '概要设计', artifactPath: toSafeString(task.outlineDesignDocPath) }
  ].filter((item) => item.artifactPath && !fsSync.existsSync(item.artifactPath))
}

const finalizeFeatureAnalysisWorkflow = async (store, task) => {
  const missingArtifacts = collectFeatureAnalysisMissingArtifacts(task)
  if (missingArtifacts.length) {
    throw new Error(`analysis artifacts missing: ${missingArtifacts.map((item) => item.label).join(', ')}`)
  }

  await persistTaskUpdate(store, task.id, {
    status: 'completed',
    latestSummary: `分析文档已生成：${derivePathName(task.estimateDocPath)} / ${derivePathName(task.outlineDesignDocPath)}`,
    lastError: '',
    finishedAt: nowIso()
  }, {
    status: 'completed',
    title: '分析产物已生成',
    detail: task.outputDir || derivePathDir(task.estimateDocPath) || task.projectPath
  })
}

export async function workflowLoadDashboard(_args = {}, context = {}) {
  const store = await readStore()
  const lookups = await resolveTaskLookups(context)
  const tasks = store.tasks.map((task) => updateResolvedFields(task, {
    project: resolveProjectRecordForTask(task, lookups.projects),
    deployProfile: findDeployProfileById(lookups.deployProfiles, task.deployProfileId),
    template: findTemplateById(lookups.templates, task.cliTemplateId),
    requirement: findRequirementById(lookups.requirements, task.requirementId)
  }))
  return {
    ok: true,
    statePath: storePath,
    tasks,
    projects: lookups.projects,
    deployProfiles: lookups.deployProfiles,
    templates: lookups.templates,
    requirements: lookups.requirements
  }
}

export async function workflowListTasks(_args = {}, context = {}) {
  const dashboard = await workflowLoadDashboard({}, context)
  return {
    ok: true,
    tasks: dashboard.tasks,
    total: asArray(dashboard.tasks).length,
    statePath: storePath
  }
}

export async function workflowSaveTask(args = {}, context = {}) {
  const store = await readStore()
  const taskId = toSafeString(args.id)
  const current = taskId ? findTask(store, taskId) : null
  if (current && ensureBusyStatus(current.status)) {
    throw new Error('cannot edit task while workflow is running')
  }

  const taskType = normalizeTaskType(args.type || current?.type)
  const templateValues = parseJsonObject(args.templateValues ?? args.templateValuesText, current?.templateValues || {})
  const resourcePaths = parseStringArray(args.resourcePaths ?? args.resourcePathsText, current?.resourcePaths || [])

  const rawTask = {
    id: current?.id || randomId('wf'),
    type: taskType,
    name: buildTaskName({
      ...args,
      type: taskType,
      projectName: current?.projectName,
      requirementTitle: current?.requirementTitle
    }, current?.projectName, current?.requirementTitle),
    description: toSafeString(args.description),
    projectId: toSafeString(args.projectId),
    projectName: toSafeString(current?.projectName),
    projectPath: toSafeString(current?.projectPath),
    cliTemplateId: toSafeString(args.cliTemplateId),
    cliTemplateTitle: toSafeString(current?.cliTemplateTitle),
    templateValues,
    sourceBranch: taskType === 'bugfix' ? toSafeString(args.sourceBranch) : '',
    targetBranch: taskType === 'bugfix' ? toSafeString(args.targetBranch) : '',
    deployProfileId: taskType === 'bugfix' ? toSafeString(args.deployProfileId) : '',
    deployProfileName: taskType === 'bugfix' ? toSafeString(current?.deployProfileName) : '',
    requirementId: taskType === 'feature-analysis' ? toSafeString(args.requirementId) : '',
    requirementTitle: taskType === 'feature-analysis' ? toSafeString(current?.requirementTitle) : '',
    requirementPath: taskType === 'feature-analysis' ? toSafeString(args.requirementPath) : '',
    resourcePaths: taskType === 'feature-analysis' ? resourcePaths : [],
    outputDir: taskType === 'feature-analysis' ? toSafeString(args.outputDir) : '',
    estimateDocPath: taskType === 'feature-analysis' ? toSafeString(current?.estimateDocPath) : '',
    outlineDesignDocPath: taskType === 'feature-analysis' ? toSafeString(current?.outlineDesignDocPath) : '',
    bugfixBranch: taskType === 'bugfix' ? toSafeString(current?.bugfixBranch) : '',
    workspacePath: taskType === 'bugfix' ? toSafeString(current?.workspacePath) : '',
    updatedAt: nowIso(),
    createdAt: current?.createdAt || nowIso(),
    status: current?.status || 'draft',
    lastError: current?.lastError || '',
    latestSummary: current?.latestSummary || '',
    runCount: current?.runCount || 0,
    events: current?.events || [],
    executionTaskId: current?.executionTaskId || '',
    executionTaskStatus: current?.executionTaskStatus || '',
    executionTaskPrompt: current?.executionTaskPrompt || '',
    startedAt: current?.startedAt || '',
    finishedAt: current?.finishedAt || '',
    deployResult: current?.deployResult
  }

  const lookups = await resolveTaskLookups(context)
  const resolved = validateTaskPayload(rawTask, lookups)
  const nextTask = updateResolvedFields(rawTask, resolved)

  const nextTasks = current
    ? store.tasks.map((item) => (item.id === current.id ? nextTask : item))
    : [nextTask, ...store.tasks]

  const savedStore = await writeStore({
    ...store,
    tasks: nextTasks
  })
  return {
    ok: true,
    task: findTask(savedStore, nextTask.id),
    tasks: savedStore.tasks
  }
}

export async function workflowDeleteTask(args = {}) {
  const taskId = toSafeString(args.taskId || args.id)
  if (!taskId) throw new Error('taskId required')

  const store = await readStore()
  const current = findTask(store, taskId)
  if (!current) throw new Error(`workflow task not found: ${taskId}`)
  if (ensureBusyStatus(current.status)) {
    throw new Error('cannot delete task while workflow is running')
  }

  const nextTasks = store.tasks.filter((item) => item.id !== taskId)
  const savedStore = await writeStore({
    ...store,
    tasks: nextTasks
  })
  return {
    ok: true,
    taskId,
    total: savedStore.tasks.length
  }
}

export async function workflowStartTask(args = {}, context = {}) {
  const taskId = toSafeString(args.taskId || args.id)
  if (!taskId) throw new Error('taskId required')

  const store = await readStore()
  const current = findTask(store, taskId)
  if (!current) throw new Error(`workflow task not found: ${taskId}`)
  if (ensureBusyStatus(current.status)) {
    throw new Error('workflow is already running')
  }

  const templateIdOverride = toSafeString(args.cliTemplateId)
  const templateValuesOverride = parseJsonObject(args.templateValues, {})
  const mergedTemplateValues = {
    ...parseJsonObject(current.templateValues, {}),
    ...templateValuesOverride
  }
  const executionTaskPromptOverride = toSafeString(args.executionTaskPrompt || args.prompt)
  const injectedExecutionTaskRaw = asObject(args.executionTask)
  const injectedExecutionTaskId = toSafeString(injectedExecutionTaskRaw.id || injectedExecutionTaskRaw.taskId)

  const taskCandidate = normalizeTaskRecord({
    ...current,
    cliTemplateId: templateIdOverride || current.cliTemplateId,
    templateValues: mergedTemplateValues
  })

  const lookups = await resolveTaskLookups(context)
  const resolved = validateTaskPayload(taskCandidate, lookups)
  let task = updateResolvedFields(taskCandidate, resolved)
  const runIndex = Math.max(1, clampInt((task.runCount || 0) + 1, 1, 1, 9999))
  const projectPath = isBugfixTask(task)
    ? await resolveGitRoot(resolved.project.localPath)
    : toSafeString(resolved.project?.localPath || task.projectPath)
  const bugfixBranch = isBugfixTask(task) ? buildBugfixBranchName(task, runIndex) : ''
  const workspacePath = isBugfixTask(task)
    ? buildWorkspacePath(projectPath, task.id, runIndex)
    : projectPath

  task = normalizeTaskRecord({
    ...task,
    projectPath,
    bugfixBranch,
    workspacePath,
    outputDir: toSafeString(resolved?.outputDir || task.outputDir),
    estimateDocPath: toSafeString(resolved?.estimateDocPath || task.estimateDocPath),
    outlineDesignDocPath: toSafeString(resolved?.outlineDesignDocPath || task.outlineDesignDocPath),
    requirementPath: toSafeString(resolved?.requirementPath || task.requirementPath),
    resourcePaths: parseStringArray(task.resourcePaths, resolved?.resourcePaths || []),
    runCount: runIndex,
    executionTaskId: '',
    executionTaskStatus: '',
    executionTaskPrompt: '',
    startedAt: nowIso(),
    finishedAt: '',
    status: 'running',
    latestSummary: isBugfixTask(task) ? '正在准备 bugfix 工作区' : '正在准备功能点分析任务',
    lastError: '',
    deployResult: undefined
  })

  store.tasks = store.tasks.map((item) => (item.id === task.id ? task : item))
  await writeStore(store)

  try {
    if (isBugfixTask(task)) {
      await persistTaskUpdate(store, task.id, {}, {
        status: 'running',
        title: '创建隔离工作区',
        detail: workspacePath
      })

      await prepareBugfixWorkspace({
        projectPath,
        sourceBranch: task.sourceBranch,
        bugfixBranch,
        workspacePath
      })
    } else {
      await fs.mkdir(task.outputDir, { recursive: true })
      await persistTaskUpdate(store, task.id, {}, {
        status: 'running',
        title: '准备分析上下文',
        detail: `${task.requirementPath} -> ${task.outputDir}`
      })
    }

    const prompt = executionTaskPromptOverride || buildExecutionPrompt(task, runIndex)
    const executionTask = injectedExecutionTaskId
      ? normalizeExecutionTask(injectedExecutionTaskRaw)
      : await createExecutionTaskFromTemplateViaMcp(context, {
        templateId: task.cliTemplateId,
        values: buildTemplateValues(task),
        cwd: workspacePath,
        prompt,
        metadata: {
          pluginId: 'mywork',
          action: isBugfixTask(task) ? 'bugfix-workflow' : 'feature-analysis-workflow',
          workflowTaskId: task.id,
          workflowTaskType: task.type,
          workflowRunCount: runIndex,
          projectId: task.projectId,
          projectName: task.projectName,
          sourceBranch: task.sourceBranch,
          targetBranch: task.targetBranch,
          bugfixBranch,
          deployProfileId: task.deployProfileId,
          deployProfileName: task.deployProfileName,
          requirementId: task.requirementId,
          requirementTitle: task.requirementTitle,
          requirementPath: task.requirementPath,
          outputDir: task.outputDir,
          estimateDocPath: task.estimateDocPath,
          outlineDesignDocPath: task.outlineDesignDocPath
        }
      })

    const savedStore = await persistTaskUpdate(store, task.id, {
      status: 'queued',
      executionTaskId: toSafeString(executionTask.id),
      executionTaskStatus: normalizeExecutionTaskStatus(executionTask.status || 'queued'),
      executionTaskPrompt: prompt,
      latestSummary: isBugfixTask(task)
        ? 'Execution Hub 任务已创建，等待执行'
        : 'Execution Hub 分析任务已创建，等待执行'
    }, {
      status: 'queued',
      title: isBugfixTask(task) ? '已创建 CLI 修复任务' : '已创建 CLI 分析任务',
      detail: toSafeString(executionTask.id)
    })

    return {
      ok: true,
      task: findTask(savedStore, task.id),
      executionTask
    }
  } catch (error) {
    const message = toSafeString(error?.message || error) || 'workflow start failed'
    const failedStore = await persistTaskUpdate(store, task.id, {
      status: 'failed',
      latestSummary: message,
      lastError: message,
      finishedAt: nowIso()
    }, {
      status: 'failed',
      title: '启动失败',
      detail: message
    })
    return {
      ok: false,
      message,
      task: findTask(failedStore, task.id)
    }
  }
}

export async function workflowSyncTaskWriteback(args = {}, context = {}) {
  const store = await readStore()
  const linkedTasks = store.tasks.filter((item) => toSafeString(item.executionTaskId))
  if (!linkedTasks.length) {
    return {
      ok: true,
      changed: false,
      total: store.tasks.length,
      tasks: store.tasks
    }
  }

  const activeTaskIds = new Set(linkedTasks.map((item) => toSafeString(item.executionTaskId)).filter(Boolean))
  const listed = await listExecutionTasksViaMcp(context, {
    limit: clampInt(args.limit, 300, 1, 1000)
  }).catch(() => [])
  const executionTaskMap = new Map(
    listed
      .map((item) => [toSafeString(item?.id), item])
      .filter(([taskId]) => taskId && activeTaskIds.has(taskId))
  )

  let changed = false

  for (const workflow of linkedTasks) {
    const executionTaskId = toSafeString(workflow.executionTaskId)
    if (!executionTaskId) continue

    let executionTask = executionTaskMap.get(executionTaskId) || null
    if (!executionTask || !toSafeString(executionTask.id)) {
      executionTask = await getExecutionTaskViaMcp(context, executionTaskId).catch(() => null)
    }
    if (!executionTask || !toSafeString(executionTask.id)) continue

    const executionStatus = normalizeExecutionTaskStatus(executionTask.status)
    const logs = ['running', 'succeeded', 'failed', 'canceled'].includes(executionStatus)
      ? await listExecutionTaskLogsViaMcp(context, executionTaskId, 40).catch(() => [])
      : []
    const latestSummary = buildLatestSummary(logs, executionTask)

    const before = findTask(store, workflow.id)
    if (!before) continue

    if (
      before.executionTaskStatus !== executionStatus
      || before.latestSummary !== latestSummary
      || (executionStatus === 'failed' && before.lastError !== latestSummary)
    ) {
      changed = true
      patchTaskRecord(store, workflow.id, {
        executionTaskStatus: executionStatus,
        latestSummary,
        lastError: executionStatus === 'failed' || executionStatus === 'canceled'
          ? (latestSummary || toSafeString(executionTask?.lastError))
          : before.lastError
      })
      await writeStore(store)
    }

    const current = findTask(store, workflow.id)
    if (!current) continue

    if (executionStatus === 'queued' && current.status !== 'queued') {
      changed = true
      await persistTaskUpdate(store, current.id, {
        status: 'queued'
      }, {
        status: 'queued',
        title: 'CLI 队列中',
        detail: latestSummary || executionTaskId
      })
      continue
    }

    if (executionStatus === 'running' && current.status !== 'running') {
      changed = true
      await persistTaskUpdate(store, current.id, {
        status: 'running'
      }, {
        status: 'running',
        title: 'CLI 执行中',
        detail: latestSummary || executionTaskId
      })
      continue
    }

    if (executionStatus === 'failed' || executionStatus === 'canceled') {
      if (current.status !== 'failed' && current.status !== 'canceled') {
        changed = true
        await persistTaskUpdate(store, current.id, {
          status: executionStatus === 'canceled' ? 'canceled' : 'failed',
          latestSummary: latestSummary || toSafeString(executionTask?.lastError),
          lastError: latestSummary || toSafeString(executionTask?.lastError),
          finishedAt: nowIso()
        }, {
          status: executionStatus === 'canceled' ? 'canceled' : 'failed',
          title: executionStatus === 'canceled' ? 'CLI 任务已取消' : 'CLI 任务失败',
          detail: latestSummary || toSafeString(executionTask?.lastError)
        })
      }
      continue
    }

    if (
      executionStatus === 'succeeded'
      && current.status !== 'completed'
      && current.status !== 'failed'
      && current.status !== 'canceled'
    ) {
      try {
        changed = true
        if (isFeatureAnalysisTask(current)) {
          await finalizeFeatureAnalysisWorkflow(store, current)
        } else {
          await finalizeBugfixWorkflow(context, store, current)
        }
      } catch (error) {
        const message = toSafeString(error?.message || error) || 'post process failed'
        await persistTaskUpdate(store, current.id, {
          status: 'failed',
          latestSummary: message,
          lastError: message,
          finishedAt: nowIso()
        }, {
          status: 'failed',
          title: '后处理失败',
          detail: message
        })
      }
    }
  }

  const finalStore = await readStore()
  return {
    ok: true,
    changed,
    total: finalStore.tasks.length,
    tasks: finalStore.tasks
  }
}

export const handlers = {
  workflowLoadDashboard,
  workflowListTasks,
  workflowSaveTask,
  workflowDeleteTask,
  workflowStartTask,
  workflowSyncTaskWriteback
}
