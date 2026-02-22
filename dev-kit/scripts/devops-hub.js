import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const dataRoot = path.join(pluginRoot, 'data')
const storePath = path.join(dataRoot, 'devops-hub.json') // legacy JSON backup for migration
const sqlitePath = path.join(dataRoot, 'devops-hub.sqlite')
const myworkStorePath = path.join(dataRoot, 'mywork.json')
const sessionStateRoot = path.join(dataRoot, 'states')
let dbInstance = null

const MAX_TIMEOUT_MS = 180000

const nowIso = () => new Date().toISOString()
const randomId = (prefix) => `${prefix}_${Date.now()}_${randomBytes(3).toString('hex')}`

const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
const toSafeString = (value) => String(value == null ? '' : value).trim()
const pickDefined = (value, fallback) => (value == null ? fallback : value)
const parseUrlSafe = (value) => {
  const raw = toSafeString(value)
  if (!raw) return null
  try {
    return new URL(raw)
  } catch {
    return null
  }
}

const parseArrayInput = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => toSafeString(item)).filter(Boolean)
  }
  return toSafeString(value)
    .split(/[\n,]/g)
    .map((item) => item.trim())
    .filter(Boolean)
}

const uniqueArray = (items) => Array.from(new Set(parseArrayInput(items)))

const isPathLikeValue = (value) => {
  const raw = toSafeString(value)
  if (!raw) return false
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return false
  if (/^[a-z][a-z0-9+.-]*@[a-z0-9.-]+:/i.test(raw)) return false
  return raw.includes('/') || raw.includes('\\')
}

const resolveDirectoryHint = (value) => {
  const raw = toSafeString(value)
  if (!isPathLikeValue(raw)) return ''
  if (!path.isAbsolute(raw)) return ''

  const normalized = path.normalize(raw)
  try {
    const stat = fsSync.statSync(normalized)
    if (stat.isDirectory()) return normalized
    if (stat.isFile()) return path.dirname(normalized)
    return ''
  } catch {
    if (path.extname(normalized)) {
      return path.dirname(normalized)
    }
    return normalized
  }
}

const collectDirectoryHints = (sourceInput) => {
  const source = asObject(sourceInput)
  const queue = [source]
  const visited = new Set()
  const hints = new Set()

  const pushHint = (value) => {
    const hint = resolveDirectoryHint(value)
    if (hint) hints.add(hint)
  }

  pushHint(source.workspace)
  pushHint(source.requirementsRoot)
  pushHint(source.localConfigPath)

  while (queue.length > 0) {
    const current = queue.shift()
    if (!current || typeof current !== 'object') continue
    if (visited.has(current)) continue
    visited.add(current)

    if (Array.isArray(current)) {
      current.forEach((item) => {
        if (typeof item === 'string') pushHint(item)
        else if (item && typeof item === 'object') queue.push(item)
      })
      continue
    }

    Object.keys(current).forEach((rawKey) => {
      const key = toSafeString(rawKey).toLowerCase()
      const value = current[rawKey]
      if (typeof value === 'string') {
        if (/(path|dir|directory|workspace|root)/.test(key)) {
          pushHint(value)
        }
        return
      }
      if (Array.isArray(value) || (value && typeof value === 'object')) {
        queue.push(value)
      }
    })
  }

  return Array.from(hints)
}

const normalizeBaseUrl = (value) => toSafeString(value).replace(/\/+$/g, '')

const defaultStore = () => ({
  schemaVersion: 'devops-hub.v1',
  createdAt: nowIso(),
  updatedAt: nowIso(),
  projects: [],
  deployProfiles: [],
  jenkinsTargets: [],
  jenkinsAccounts: [],
  defaultJenkinsAccountId: '',
  workspaceHints: [],
  requirementsHints: [],
  commonDirectoryHints: [],
  lastDevImportAt: ''
})

const parseJsonSafe = (value, fallback) => {
  try {
    return JSON.parse(String(value || ''))
  } catch {
    return fallback
  }
}

const mapProjectRow = (row) => ({
  id: toSafeString(row?.id),
  name: toSafeString(row?.name),
  repoUrl: toSafeString(row?.repo_url),
  localPath: toSafeString(row?.local_path),
  defaultBranch: toSafeString(row?.default_branch || 'main') || 'main',
  keywords: uniqueArray(parseJsonSafe(row?.keywords_json, [])),
  jenkinsTargetId: toSafeString(row?.jenkins_target_id),
  defaultDeployProfileId: toSafeString(row?.default_deploy_profile_id),
  notes: toSafeString(row?.notes),
  createdAt: toSafeString(row?.created_at),
  updatedAt: toSafeString(row?.updated_at),
  lastUsedAt: toSafeString(row?.last_used_at),
  lastGitActionAt: toSafeString(row?.last_git_action_at),
  lastGitAction: toSafeString(row?.last_git_action)
})

const normalizeDeployParameterDefinitions = (value) => {
  const items = Array.isArray(value) ? value : parseJsonSafe(value, [])
  return items
    .map((item) => asObject(item))
    .map((item) => {
      const name = toSafeString(item?.name)
      if (!name) return null
      const next = {
        name,
        type: toSafeString(item?.type || 'string'),
        description: toSafeString(item?.description)
      }
      const choices = uniqueArray(item?.choices)
      if (choices.length > 0) {
        next.choices = choices
      }
      if (Object.prototype.hasOwnProperty.call(item, 'defaultValue')) {
        next.defaultValue = item.defaultValue
      }
      return next
    })
    .filter(Boolean)
}

const normalizeDeployParameterValues = (value) => {
  const source = typeof value === 'string' ? parseJsonSafe(value, {}) : asObject(value)
  const next = {}
  Object.entries(asObject(source)).forEach(([rawKey, rawValue]) => {
    const key = toSafeString(rawKey)
    if (!key) return
    if (typeof rawValue === 'boolean' || typeof rawValue === 'number') {
      next[key] = rawValue
      return
    }
    next[key] = String(rawValue == null ? '' : rawValue)
  })
  return next
}

const normalizeDeployParamMode = (value) => {
  const mode = toSafeString(value || 'none').toLowerCase()
  if (mode === 'quick' || mode === 'job') return mode
  return 'none'
}

const normalizeArtifactDownloadMode = (value) => {
  const mode = toSafeString(value || 'off').toLowerCase()
  if (mode === 'manual' || mode === 'auto') return mode
  return 'off'
}

const normalizeArtifactDownloadType = (value) => {
  const type = toSafeString(value || 'jenkinsArchive').replace(/[\s_-]+/g, '').toLowerCase()
  if (!type || type === 'jenkinsarchive' || type === 'archive') return 'jenkinsArchive'
  if (
    type === 'jenkinspathfile'
    || type === 'jenkinspath'
    || type === 'workspacefile'
    || type === 'jenkinsworkspacefile'
  ) return 'jenkinsPathFile'
  return 'jenkinsArchive'
}

const normalizeArtifactDownloadConfig = (value) => {
  const source = typeof value === 'string' ? parseJsonSafe(value, {}) : asObject(value)
  return {
    type: normalizeArtifactDownloadType(source.type || source.downloadType || source.sourceType || source.method),
    mode: normalizeArtifactDownloadMode(source.mode),
    outputDir: toSafeString(source.outputDir),
    pathTemplate: toSafeString(
      source.pathTemplate
      || source.urlTemplate
      || source.sourcePath
      || source.sourceUrl
      || source.locationTemplate
    )
  }
}

const buildDeployParameterSignature = (definitions = []) => normalizeDeployParameterDefinitions(definitions)
  .map((item) => {
    const choices = Array.isArray(item?.choices) ? item.choices.join('|') : ''
    return `${toSafeString(item?.name)}:${toSafeString(item?.type)}:${choices}`
  })
  .filter(Boolean)
  .join('||')

const getDeployParameterDefaultValue = (definition) => {
  const source = asObject(definition)
  if (Object.prototype.hasOwnProperty.call(source, 'defaultValue')) {
    return source.defaultValue
  }
  const choices = uniqueArray(source.choices)
  if (choices.length > 0) {
    return choices[0]
  }
  const type = toSafeString(source.type).toLowerCase()
  if (type.includes('boolean')) {
    return false
  }
  return ''
}

const isDeployParameterValueCompatible = (definition, value) => {
  const source = asObject(definition)
  const type = toSafeString(source.type).toLowerCase()
  const choices = uniqueArray(source.choices)
  if (choices.length > 0) {
    return choices.includes(String(value == null ? '' : value))
  }
  if (type.includes('boolean')) {
    return typeof value === 'boolean'
      || ['true', 'false', '1', '0', 'yes', 'no', 'on', 'off', '是', '否'].includes(String(value == null ? '' : value).trim().toLowerCase())
  }
  return true
}

const syncDeployParameterValues = (definitions = [], values = {}) => {
  const source = normalizeDeployParameterValues(values)
  const next = {}
  const invalidated = []

  normalizeDeployParameterDefinitions(definitions).forEach((definition) => {
    const name = toSafeString(definition?.name)
    if (!name) return
    if (Object.prototype.hasOwnProperty.call(source, name) && isDeployParameterValueCompatible(definition, source[name])) {
      next[name] = source[name]
      return
    }
    if (Object.prototype.hasOwnProperty.call(source, name)) {
      invalidated.push(name)
    }
    next[name] = getDeployParameterDefaultValue(definition)
  })

  return {
    values: next,
    invalidated
  }
}

const mapDeployProfileRow = (row) => ({
  id: toSafeString(row?.id),
  name: toSafeString(row?.name),
  projectId: toSafeString(row?.project_id),
  jenkinsTargetId: toSafeString(row?.jenkins_target_id),
  jenkinsAccountId: toSafeString(row?.jenkins_account_id),
  sessionTemplateId: toSafeString(row?.session_template_id),
  baseUrl: normalizeBaseUrl(row?.base_url),
  jobUrl: toSafeString(row?.job_url),
  jobName: toSafeString(row?.job_name),
  paramMode: normalizeDeployParamMode(row?.param_mode),
  artifactDownload: normalizeArtifactDownloadConfig(row?.artifact_download_json),
  parameterDefinitions: normalizeDeployParameterDefinitions(row?.parameter_definitions_json),
  parameterValues: normalizeDeployParameterValues(row?.parameter_values_json),
  lastOverrideValues: normalizeDeployParameterValues(row?.last_override_values_json),
  parameterSignature: toSafeString(row?.parameter_signature) || buildDeployParameterSignature(row?.parameter_definitions_json),
  timeoutMs: Math.max(1000, Math.min(Number(row?.timeout_ms || 45000), MAX_TIMEOUT_MS)),
  buildSelector: toSafeString(row?.build_selector || 'lastBuild') || 'lastBuild',
  notes: toSafeString(row?.notes),
  createdAt: toSafeString(row?.created_at),
  updatedAt: toSafeString(row?.updated_at),
  lastSyncedAt: toSafeString(row?.last_synced_at),
  lastOverrideAt: toSafeString(row?.last_override_at),
  lastDeployedAt: toSafeString(row?.last_deployed_at)
})

const mapJenkinsRow = (row) => ({
  id: toSafeString(row?.id),
  name: toSafeString(row?.name),
  baseUrl: normalizeBaseUrl(row?.base_url),
  sessionProfileId: toSafeString(row?.session_profile_id),
  sessionTemplateId: toSafeString(row?.session_template_id),
  username: toSafeString(row?.username),
  token: String(row?.token == null ? '' : row.token),
  rememberAuth: Boolean(Number(row?.remember_auth || 0)),
  defaultJobName: toSafeString(row?.default_job_name),
  notes: toSafeString(row?.notes),
  createdAt: toSafeString(row?.created_at),
  updatedAt: toSafeString(row?.updated_at),
  lastTriggeredAt: toSafeString(row?.last_triggered_at),
  lastBuildUrl: toSafeString(row?.last_build_url)
})

const readHintsByKind = (db, kind) => {
  const rows = db.prepare(`
    SELECT value
    FROM devops_hub_hints
    WHERE kind = ?
    ORDER BY value ASC
  `).all(kind)
  return uniqueArray(rows.map((row) => toSafeString(row?.value)).filter(Boolean))
}

const setMetaValue = (db, key, value) => {
  db.prepare(`
    INSERT INTO devops_hub_meta (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(String(key), String(value == null ? '' : value))
}

const getMetaValue = (db, key, fallback = '') => {
  const row = db.prepare(`
    SELECT value
    FROM devops_hub_meta
    WHERE key = ?
    LIMIT 1
  `).get(String(key))
  return toSafeString(row?.value || fallback)
}

const normalizeStoreRecord = (store) => ({
  // Account secrets are persisted locally for Jenkins token/basic-auth use.
  // This plugin runs in trusted local environment only.
  schemaVersion: 'devops-hub.v1',
  createdAt: toSafeString(store?.createdAt) || nowIso(),
  updatedAt: nowIso(),
  projects: Array.isArray(store?.projects) ? store.projects : [],
  deployProfiles: Array.isArray(store?.deployProfiles) ? store.deployProfiles : [],
  jenkinsTargets: Array.isArray(store?.jenkinsTargets) ? store.jenkinsTargets : [],
  jenkinsAccounts: (Array.isArray(store?.jenkinsAccounts) ? store.jenkinsAccounts : [])
    .map((item) => asObject(item))
    .map((item) => ({
      id: toSafeString(item.id) || randomId('jacc'),
      name: toSafeString(item.name || item.username || item.id),
      username: toSafeString(item.username),
      token: String(item.token == null ? '' : item.token),
      createdAt: toSafeString(item.createdAt) || nowIso(),
      updatedAt: toSafeString(item.updatedAt) || nowIso()
    }))
    .filter((item) => item.username),
  defaultJenkinsAccountId: toSafeString(store?.defaultJenkinsAccountId),
  workspaceHints: uniqueArray(store?.workspaceHints),
  requirementsHints: uniqueArray(store?.requirementsHints),
  commonDirectoryHints: uniqueArray(store?.commonDirectoryHints),
  lastDevImportAt: toSafeString(store?.lastDevImportAt)
})

const readStoreFromDb = (db) => {
  const projects = db.prepare(`
    SELECT *
    FROM devops_hub_projects
    ORDER BY updated_at DESC
  `).all().map(mapProjectRow)

  const deployProfiles = db.prepare(`
    SELECT *
    FROM devops_hub_deploy_profiles
    ORDER BY updated_at DESC
  `).all().map(mapDeployProfileRow)

  const jenkinsTargets = db.prepare(`
    SELECT *
    FROM devops_hub_jenkins_targets
    ORDER BY updated_at DESC
  `).all().map(mapJenkinsRow)
  const jenkinsAccounts = parseJsonSafe(getMetaValue(db, 'jenkinsAccountsJson', '[]'), [])
    .map((item) => asObject(item))
    .map((item) => ({
      id: toSafeString(item.id) || randomId('jacc'),
      name: toSafeString(item.name || item.username || item.id),
      username: toSafeString(item.username),
      token: String(item.token == null ? '' : item.token),
      createdAt: toSafeString(item.createdAt) || nowIso(),
      updatedAt: toSafeString(item.updatedAt) || nowIso()
    }))
    .filter((item) => item.username)
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
  let defaultJenkinsAccountId = toSafeString(getMetaValue(db, 'defaultJenkinsAccountId', ''))
  if (defaultJenkinsAccountId && !jenkinsAccounts.find((item) => item.id === defaultJenkinsAccountId)) {
    defaultJenkinsAccountId = ''
  }
  if (!defaultJenkinsAccountId && jenkinsAccounts.length > 0) {
    defaultJenkinsAccountId = jenkinsAccounts[0].id
  }

  return {
    schemaVersion: getMetaValue(db, 'schemaVersion', 'devops-hub.v1') || 'devops-hub.v1',
    createdAt: getMetaValue(db, 'createdAt', nowIso()) || nowIso(),
    updatedAt: getMetaValue(db, 'updatedAt', nowIso()) || nowIso(),
    projects,
    deployProfiles,
    jenkinsTargets,
    jenkinsAccounts,
    defaultJenkinsAccountId,
    workspaceHints: readHintsByKind(db, 'workspace'),
    requirementsHints: readHintsByKind(db, 'requirements'),
    commonDirectoryHints: readHintsByKind(db, 'common'),
    lastDevImportAt: getMetaValue(db, 'lastDevImportAt', '')
  }
}

const writeStoreToDb = (db, store) => {
  const next = normalizeStoreRecord(store)
  const hasDefaultAccount = next.jenkinsAccounts.some((item) => toSafeString(item?.id) === toSafeString(next.defaultJenkinsAccountId))
  if (!hasDefaultAccount) {
    next.defaultJenkinsAccountId = toSafeString(next.jenkinsAccounts[0]?.id)
  }
  const tx = db.transaction(() => {
    setMetaValue(db, 'schemaVersion', next.schemaVersion)
    setMetaValue(db, 'createdAt', next.createdAt)
    setMetaValue(db, 'updatedAt', next.updatedAt)
    setMetaValue(db, 'lastDevImportAt', next.lastDevImportAt)
    setMetaValue(db, 'defaultJenkinsAccountId', next.defaultJenkinsAccountId)
    setMetaValue(db, 'jenkinsAccountsJson', JSON.stringify(next.jenkinsAccounts || []))

    db.prepare(`DELETE FROM devops_hub_projects`).run()
    const insertProject = db.prepare(`
      INSERT INTO devops_hub_projects (
        id, name, repo_url, local_path, default_branch,
        keywords_json, jenkins_target_id, default_deploy_profile_id, notes,
        created_at, updated_at, last_used_at, last_git_action_at, last_git_action
      ) VALUES (
        @id, @name, @repo_url, @local_path, @default_branch,
        @keywords_json, @jenkins_target_id, @default_deploy_profile_id, @notes,
        @created_at, @updated_at, @last_used_at, @last_git_action_at, @last_git_action
      )
    `)
    next.projects.forEach((project) => {
      insertProject.run({
        id: toSafeString(project?.id),
        name: toSafeString(project?.name),
        repo_url: toSafeString(project?.repoUrl),
        local_path: toSafeString(project?.localPath),
        default_branch: toSafeString(project?.defaultBranch || 'main') || 'main',
        keywords_json: JSON.stringify(uniqueArray(project?.keywords)),
        jenkins_target_id: toSafeString(project?.jenkinsTargetId),
        default_deploy_profile_id: toSafeString(project?.defaultDeployProfileId),
        notes: toSafeString(project?.notes),
        created_at: toSafeString(project?.createdAt) || nowIso(),
        updated_at: toSafeString(project?.updatedAt) || nowIso(),
        last_used_at: toSafeString(project?.lastUsedAt),
        last_git_action_at: toSafeString(project?.lastGitActionAt),
        last_git_action: toSafeString(project?.lastGitAction)
      })
    })

    db.prepare(`DELETE FROM devops_hub_deploy_profiles`).run()
    const insertDeployProfile = db.prepare(`
      INSERT INTO devops_hub_deploy_profiles (
        id, name, project_id, jenkins_target_id, jenkins_account_id, session_template_id,
        base_url, job_url, job_name, param_mode, artifact_download_json, parameter_definitions_json, parameter_values_json, last_override_values_json,
        parameter_signature, timeout_ms, build_selector, notes,
        created_at, updated_at, last_synced_at, last_override_at, last_deployed_at
      ) VALUES (
        @id, @name, @project_id, @jenkins_target_id, @jenkins_account_id, @session_template_id,
        @base_url, @job_url, @job_name, @param_mode, @artifact_download_json, @parameter_definitions_json, @parameter_values_json, @last_override_values_json,
        @parameter_signature, @timeout_ms, @build_selector, @notes,
        @created_at, @updated_at, @last_synced_at, @last_override_at, @last_deployed_at
      )
    `)
    next.deployProfiles.forEach((profile) => {
      const parameterDefinitions = normalizeDeployParameterDefinitions(profile?.parameterDefinitions)
      const parameterValues = normalizeDeployParameterValues(profile?.parameterValues)
      const lastOverrideValues = normalizeDeployParameterValues(profile?.lastOverrideValues)
      const artifactDownload = normalizeArtifactDownloadConfig(profile?.artifactDownload)
      insertDeployProfile.run({
        id: toSafeString(profile?.id),
        name: toSafeString(profile?.name),
        project_id: toSafeString(profile?.projectId),
        jenkins_target_id: toSafeString(profile?.jenkinsTargetId),
        jenkins_account_id: toSafeString(profile?.jenkinsAccountId),
        session_template_id: toSafeString(profile?.sessionTemplateId),
        base_url: normalizeBaseUrl(profile?.baseUrl),
        job_url: toSafeString(profile?.jobUrl),
        job_name: toSafeString(profile?.jobName),
        param_mode: normalizeDeployParamMode(profile?.paramMode),
        artifact_download_json: JSON.stringify(artifactDownload),
        parameter_definitions_json: JSON.stringify(parameterDefinitions),
        parameter_values_json: JSON.stringify(parameterValues),
        last_override_values_json: JSON.stringify(lastOverrideValues),
        parameter_signature: toSafeString(profile?.parameterSignature) || buildDeployParameterSignature(parameterDefinitions),
        timeout_ms: Math.max(1000, Math.min(Number(profile?.timeoutMs || 45000), MAX_TIMEOUT_MS)),
        build_selector: toSafeString(profile?.buildSelector || 'lastBuild') || 'lastBuild',
        notes: toSafeString(profile?.notes),
        created_at: toSafeString(profile?.createdAt) || nowIso(),
        updated_at: toSafeString(profile?.updatedAt) || nowIso(),
        last_synced_at: toSafeString(profile?.lastSyncedAt),
        last_override_at: toSafeString(profile?.lastOverrideAt),
        last_deployed_at: toSafeString(profile?.lastDeployedAt)
      })
    })

    db.prepare(`DELETE FROM devops_hub_jenkins_targets`).run()
    const insertTarget = db.prepare(`
      INSERT INTO devops_hub_jenkins_targets (
        id, name, base_url, session_profile_id, session_template_id, username, token, remember_auth,
        default_job_name, notes, created_at, updated_at, last_triggered_at, last_build_url
      ) VALUES (
        @id, @name, @base_url, @session_profile_id, @session_template_id, @username, @token, @remember_auth,
        @default_job_name, @notes, @created_at, @updated_at, @last_triggered_at, @last_build_url
      )
    `)
    next.jenkinsTargets.forEach((target) => {
      insertTarget.run({
        id: toSafeString(target?.id),
        name: toSafeString(target?.name),
        base_url: normalizeBaseUrl(target?.baseUrl),
        session_profile_id: toSafeString(target?.sessionProfileId),
        session_template_id: toSafeString(target?.sessionTemplateId),
        username: toSafeString(target?.username),
        token: String(target?.token == null ? '' : target.token),
        remember_auth: target?.rememberAuth ? 1 : 0,
        default_job_name: toSafeString(target?.defaultJobName),
        notes: toSafeString(target?.notes),
        created_at: toSafeString(target?.createdAt) || nowIso(),
        updated_at: toSafeString(target?.updatedAt) || nowIso(),
        last_triggered_at: toSafeString(target?.lastTriggeredAt),
        last_build_url: toSafeString(target?.lastBuildUrl)
      })
    })

    db.prepare(`DELETE FROM devops_hub_hints`).run()
    const insertHint = db.prepare(`
      INSERT INTO devops_hub_hints (kind, value)
      VALUES (?, ?)
      ON CONFLICT(kind, value) DO NOTHING
    `)
    next.workspaceHints.forEach((value) => insertHint.run('workspace', value))
    next.requirementsHints.forEach((value) => insertHint.run('requirements', value))
    next.commonDirectoryHints.forEach((value) => insertHint.run('common', value))
  })
  tx()
  return next
}

const migrateLegacyJsonToDbIfNeeded = (db) => {
  const projectCount = Number(db.prepare(`SELECT COUNT(1) AS count FROM devops_hub_projects`).get()?.count || 0)
  const targetCount = Number(db.prepare(`SELECT COUNT(1) AS count FROM devops_hub_jenkins_targets`).get()?.count || 0)
  const deployProfileCount = Number(db.prepare(`SELECT COUNT(1) AS count FROM devops_hub_deploy_profiles`).get()?.count || 0)
  if (projectCount > 0 || targetCount > 0 || deployProfileCount > 0) {
    return
  }
  if (!fsSync.existsSync(storePath)) {
    return
  }
  try {
    const raw = fsSync.readFileSync(storePath, 'utf-8')
    const parsed = asObject(parseJsonSafe(raw, {}))
    const legacyStore = {
      schemaVersion: toSafeString(parsed.schemaVersion) || 'devops-hub.v1',
      createdAt: toSafeString(parsed.createdAt) || nowIso(),
      updatedAt: toSafeString(parsed.updatedAt) || nowIso(),
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      deployProfiles: Array.isArray(parsed.deployProfiles) ? parsed.deployProfiles : [],
      jenkinsTargets: Array.isArray(parsed.jenkinsTargets) ? parsed.jenkinsTargets : [],
      jenkinsAccounts: Array.isArray(parsed.jenkinsAccounts) ? parsed.jenkinsAccounts : [],
      defaultJenkinsAccountId: toSafeString(parsed.defaultJenkinsAccountId),
      workspaceHints: Array.isArray(parsed.workspaceHints) ? parsed.workspaceHints : [],
      requirementsHints: Array.isArray(parsed.requirementsHints) ? parsed.requirementsHints : [],
      commonDirectoryHints: Array.isArray(parsed.commonDirectoryHints) ? parsed.commonDirectoryHints : [],
      lastDevImportAt: toSafeString(parsed.lastDevImportAt)
    }
    writeStoreToDb(db, legacyStore)
  } catch {
    // ignore legacy migration failures
  }
}

const applyDbSchema = (db) => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS devops_hub_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devops_hub_projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      repo_url TEXT NOT NULL DEFAULT '',
      local_path TEXT NOT NULL,
      default_branch TEXT NOT NULL DEFAULT 'main',
      keywords_json TEXT NOT NULL DEFAULT '[]',
      jenkins_target_id TEXT NOT NULL DEFAULT '',
      default_deploy_profile_id TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL DEFAULT '',
      last_git_action_at TEXT NOT NULL DEFAULT '',
      last_git_action TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS devops_hub_jenkins_targets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      session_profile_id TEXT NOT NULL DEFAULT '',
      session_template_id TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL DEFAULT '',
      token TEXT NOT NULL DEFAULT '',
      remember_auth INTEGER NOT NULL DEFAULT 1,
      default_job_name TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_triggered_at TEXT NOT NULL DEFAULT '',
      last_build_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS devops_hub_deploy_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      project_id TEXT NOT NULL DEFAULT '',
      jenkins_target_id TEXT NOT NULL DEFAULT '',
      jenkins_account_id TEXT NOT NULL DEFAULT '',
      session_template_id TEXT NOT NULL DEFAULT '',
      base_url TEXT NOT NULL DEFAULT '',
      job_url TEXT NOT NULL DEFAULT '',
      job_name TEXT NOT NULL DEFAULT '',
      param_mode TEXT NOT NULL DEFAULT 'none',
      artifact_download_json TEXT NOT NULL DEFAULT '{}',
      parameter_definitions_json TEXT NOT NULL DEFAULT '[]',
      parameter_values_json TEXT NOT NULL DEFAULT '{}',
      last_override_values_json TEXT NOT NULL DEFAULT '{}',
      parameter_signature TEXT NOT NULL DEFAULT '',
      timeout_ms INTEGER NOT NULL DEFAULT 45000,
      build_selector TEXT NOT NULL DEFAULT 'lastBuild',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_synced_at TEXT NOT NULL DEFAULT '',
      last_override_at TEXT NOT NULL DEFAULT '',
      last_deployed_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS devops_hub_hints (
      kind TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (kind, value)
    );
  `)
  try {
    db.exec(`ALTER TABLE devops_hub_projects ADD COLUMN default_deploy_profile_id TEXT NOT NULL DEFAULT ''`)
  } catch {
    // ignore when column already exists
  }
  try {
    db.exec(`ALTER TABLE devops_hub_jenkins_targets ADD COLUMN session_profile_id TEXT NOT NULL DEFAULT ''`)
  } catch {
    // ignore when column already exists
  }
  try {
    db.exec(`ALTER TABLE devops_hub_jenkins_targets ADD COLUMN session_template_id TEXT NOT NULL DEFAULT ''`)
  } catch {
    // ignore when column already exists
  }
  try {
    db.exec(`ALTER TABLE devops_hub_deploy_profiles ADD COLUMN artifact_download_json TEXT NOT NULL DEFAULT '{}'`)
  } catch {
    // ignore when column already exists
  }
  try {
    db.exec(`ALTER TABLE devops_hub_deploy_profiles ADD COLUMN last_override_values_json TEXT NOT NULL DEFAULT '{}'`)
  } catch {
    // ignore when column already exists
  }
  try {
    db.exec(`ALTER TABLE devops_hub_deploy_profiles ADD COLUMN last_override_at TEXT NOT NULL DEFAULT ''`)
  } catch {
    // ignore when column already exists
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_devops_hub_projects_local_path
      ON devops_hub_projects(local_path);
    CREATE INDEX IF NOT EXISTS idx_devops_hub_projects_repo_url
      ON devops_hub_projects(repo_url);
    CREATE INDEX IF NOT EXISTS idx_devops_hub_projects_updated_at
      ON devops_hub_projects(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_devops_hub_projects_default_deploy_profile_id
      ON devops_hub_projects(default_deploy_profile_id);
    CREATE INDEX IF NOT EXISTS idx_devops_hub_targets_updated_at
      ON devops_hub_jenkins_targets(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_devops_hub_deploy_profiles_project_id
      ON devops_hub_deploy_profiles(project_id);
    CREATE INDEX IF NOT EXISTS idx_devops_hub_deploy_profiles_updated_at
      ON devops_hub_deploy_profiles(updated_at DESC);
  `)
  migrateLegacyJsonToDbIfNeeded(db)

  const schemaVersion = getMetaValue(db, 'schemaVersion')
  if (!schemaVersion) {
    const initial = defaultStore()
    writeStoreToDb(db, initial)
  }
}

const getDb = () => {
  fsSync.mkdirSync(dataRoot, { recursive: true })
  if (!dbInstance) {
    dbInstance = new Database(sqlitePath)
    dbInstance.pragma('journal_mode = WAL')
    dbInstance.pragma('busy_timeout = 3000')
  }
  applyDbSchema(dbInstance)

  return dbInstance
}

const ensureStore = async () => {
  getDb()
}

const readStore = async () => {
  await ensureStore()
  return readStoreFromDb(getDb())
}

const writeStore = async (store) => {
  await ensureStore()
  const next = writeStoreToDb(getDb(), store)
  return next
}

const findProject = (store, id) => {
  const projectId = toSafeString(id)
  if (!projectId) return null
  return store.projects.find((item) => toSafeString(item?.id) === projectId) || null
}

const findDeployProfile = (store, id) => {
  const profileId = toSafeString(id)
  if (!profileId) return null
  return (store.deployProfiles || []).find((item) => toSafeString(item?.id) === profileId) || null
}

const findJenkinsTarget = (store, id) => {
  const targetId = toSafeString(id)
  if (!targetId) return null
  return store.jenkinsTargets.find((item) => toSafeString(item?.id) === targetId) || null
}

const findJenkinsAccount = (store, id) => {
  const accountId = toSafeString(id)
  if (!accountId) return null
  return (store.jenkinsAccounts || []).find((item) => toSafeString(item?.id) === accountId) || null
}

const sanitizeProjectInput = (input, existing) => {
  const source = asObject(input)
  const id = toSafeString(existing?.id || source.id) || randomId('proj')
  const createdAt = toSafeString(existing?.createdAt) || nowIso()
  return {
    id,
    name: toSafeString(pickDefined(source.name, existing?.name)),
    repoUrl: toSafeString(pickDefined(source.repoUrl, existing?.repoUrl)),
    localPath: toSafeString(pickDefined(source.localPath, existing?.localPath)),
    defaultBranch: toSafeString(pickDefined(source.defaultBranch, existing?.defaultBranch || 'main')),
    keywords: uniqueArray(source.keywords ?? existing?.keywords ?? source.keywordsText),
    jenkinsTargetId: toSafeString(pickDefined(source.jenkinsTargetId, existing?.jenkinsTargetId)),
    defaultDeployProfileId: toSafeString(pickDefined(source.defaultDeployProfileId, existing?.defaultDeployProfileId)),
    notes: toSafeString(pickDefined(source.notes, existing?.notes)),
    createdAt,
    updatedAt: nowIso(),
    lastUsedAt: toSafeString(existing?.lastUsedAt),
    lastGitActionAt: toSafeString(existing?.lastGitActionAt),
    lastGitAction: toSafeString(existing?.lastGitAction)
  }
}

const sanitizeDeployProfileInput = (input, existing) => {
  const source = asObject(input)
  const id = toSafeString(existing?.id || source.id) || randomId('deploy')
  const createdAt = toSafeString(existing?.createdAt) || nowIso()
  const hasParameterDefinitions = Object.prototype.hasOwnProperty.call(source, 'parameterDefinitions')
  const hasParameterValues = Object.prototype.hasOwnProperty.call(source, 'parameterValues')
  const hasLastOverrideValues = Object.prototype.hasOwnProperty.call(source, 'lastOverrideValues')
  const hasArtifactDownload = Object.prototype.hasOwnProperty.call(source, 'artifactDownload')
  const parameterDefinitions = hasParameterDefinitions
    ? normalizeDeployParameterDefinitions(source.parameterDefinitions)
    : normalizeDeployParameterDefinitions(existing?.parameterDefinitions)
  const parameterValues = hasParameterValues
    ? normalizeDeployParameterValues(source.parameterValues)
    : normalizeDeployParameterValues(existing?.parameterValues)
  const lastOverrideValues = hasLastOverrideValues
    ? normalizeDeployParameterValues(source.lastOverrideValues)
    : normalizeDeployParameterValues(existing?.lastOverrideValues)
  const paramMode = normalizeDeployParamMode(source.paramMode || existing?.paramMode || 'none')
  const artifactDownload = hasArtifactDownload
    ? normalizeArtifactDownloadConfig(source.artifactDownload)
    : normalizeArtifactDownloadConfig(existing?.artifactDownload)
  return {
    id,
    name: toSafeString(pickDefined(source.name, existing?.name)),
    projectId: toSafeString(pickDefined(source.projectId, existing?.projectId)),
    jenkinsTargetId: toSafeString(pickDefined(source.jenkinsTargetId, existing?.jenkinsTargetId)),
    jenkinsAccountId: toSafeString(pickDefined(source.jenkinsAccountId, existing?.jenkinsAccountId)),
    sessionTemplateId: toSafeString(pickDefined(source.sessionTemplateId, existing?.sessionTemplateId)),
    baseUrl: normalizeBaseUrl(pickDefined(source.baseUrl, existing?.baseUrl)),
    jobUrl: toSafeString(pickDefined(source.jobUrl, existing?.jobUrl)),
    jobName: toSafeString(pickDefined(source.jobName, existing?.jobName)),
    paramMode,
    artifactDownload,
    parameterDefinitions: paramMode === 'job' ? parameterDefinitions : [],
    parameterValues: paramMode === 'none' ? {} : parameterValues,
    lastOverrideValues: paramMode === 'none' ? {} : lastOverrideValues,
    parameterSignature: buildDeployParameterSignature(paramMode === 'job' ? parameterDefinitions : []),
    timeoutMs: Math.max(1000, Math.min(Number(source.timeoutMs || existing?.timeoutMs || 45000), MAX_TIMEOUT_MS)),
    buildSelector: toSafeString(pickDefined(source.buildSelector, existing?.buildSelector || 'lastBuild')) || 'lastBuild',
    notes: toSafeString(pickDefined(source.notes, existing?.notes)),
    createdAt,
    updatedAt: nowIso(),
    lastSyncedAt: hasParameterDefinitions
      ? nowIso()
      : toSafeString(source.lastSyncedAt || existing?.lastSyncedAt),
    lastOverrideAt: toSafeString(source.lastOverrideAt || existing?.lastOverrideAt),
    lastDeployedAt: toSafeString(source.lastDeployedAt || existing?.lastDeployedAt)
  }
}

const sanitizeJenkinsInput = (input, existing) => {
  const source = asObject(input)
  const id = toSafeString(existing?.id || source.id) || randomId('jenkins')
  const createdAt = toSafeString(existing?.createdAt) || nowIso()
  const rememberAuth = source.rememberAuth == null ? Boolean(existing?.rememberAuth ?? false) : Boolean(source.rememberAuth)
  return {
    id,
    name: toSafeString(source.name || existing?.name),
    baseUrl: normalizeBaseUrl(source.baseUrl || existing?.baseUrl),
    sessionProfileId: toSafeString(source.sessionProfileId || existing?.sessionProfileId),
    sessionTemplateId: toSafeString(source.sessionTemplateId || existing?.sessionTemplateId),
    username: toSafeString(source.username || existing?.username),
    token: rememberAuth ? String(source.token ?? existing?.token ?? '') : '',
    rememberAuth,
    defaultJobName: toSafeString(source.defaultJobName || existing?.defaultJobName),
    notes: toSafeString(source.notes || existing?.notes),
    createdAt,
    updatedAt: nowIso(),
    lastTriggeredAt: toSafeString(existing?.lastTriggeredAt),
    lastBuildUrl: toSafeString(existing?.lastBuildUrl)
  }
}

const sanitizeJenkinsAccountInput = (input, existing) => {
  const source = asObject(input)
  const id = toSafeString(existing?.id || source.id) || randomId('jacc')
  const createdAt = toSafeString(existing?.createdAt) || nowIso()
  return {
    id,
    name: toSafeString(source.name || existing?.name || source.username),
    username: toSafeString(source.username || existing?.username),
    token: String(source.token ?? existing?.token ?? ''),
    createdAt,
    updatedAt: nowIso()
  }
}

const withTimeout = (promise, timeoutMs, label = 'operation') => new Promise((resolve, reject) => {
  const timer = setTimeout(() => {
    reject(new Error(`${label} timeout (${timeoutMs}ms)`))
  }, timeoutMs)
  promise
    .then((value) => {
      clearTimeout(timer)
      resolve(value)
    })
    .catch((error) => {
      clearTimeout(timer)
      reject(error)
    })
})

const runGitCommand = async ({ args, cwd, timeoutMs }) => {
  const runTimeout = Math.max(1000, Math.min(Number(timeoutMs || 60000), MAX_TIMEOUT_MS))
  return await withTimeout(new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd,
      shell: false,
      env: process.env
    })

    let stdout = ''
    let stderr = ''

    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk)
    })
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk)
    })

    child.on('error', (error) => {
      reject(error)
    })

    child.on('close', (code) => {
      const exitCode = Number(code || 0)
      if (exitCode !== 0) {
        const err = new Error(stderr || stdout || `git exit code ${exitCode}`)
        err.code = 'GIT_FAILED'
        err.details = { exitCode, stdout, stderr, args, cwd }
        reject(err)
        return
      }
      resolve({
        ok: true,
        exitCode,
        stdout,
        stderr,
        args,
        cwd
      })
    })
  }), runTimeout, 'git')
}

const ensureGitRepo = async (repoPath) => {
  const fullPath = toSafeString(repoPath)
  if (!fullPath) {
    throw new Error('projectPath required')
  }
  const resolved = path.isAbsolute(fullPath) ? fullPath : path.resolve(process.cwd(), fullPath)
  let stat = null
  try {
    stat = await fs.stat(resolved)
  } catch {
    throw new Error(`project path not found: ${resolved}`)
  }
  if (!stat.isDirectory()) {
    throw new Error(`project path is not directory: ${resolved}`)
  }
  const gitDir = path.join(resolved, '.git')
  if (!fsSync.existsSync(gitDir)) {
    throw new Error(`not a git repository: ${resolved}`)
  }
  return resolved
}

const normalizeGitBranchName = (value) => {
  const text = toSafeString(value).replace(/^\*\s+/, '').trim()
  if (!text || text.includes(' -> ')) return ''
  return text.replace(/^remotes\/[^/]+\//, '')
}

const resolveCurrentGitBranch = async ({ cwd, timeoutMs }) => {
  try {
    const currentBranchResult = await runGitCommand({
      args: ['branch', '--show-current'],
      cwd,
      timeoutMs
    })
    return toSafeString(currentBranchResult?.stdout).trim()
  } catch {
    try {
      const fallbackBranchResult = await runGitCommand({
        args: ['symbolic-ref', '--short', 'HEAD'],
        cwd,
        timeoutMs
      })
      return toSafeString(fallbackBranchResult?.stdout).trim()
    } catch {
      return ''
    }
  }
}

const parseGitWorktreeList = (value) => {
  const lines = String(value || '').split(/\r?\n/g)
  const items = []
  let current = null

  const pushCurrent = () => {
    if (!current?.path) return
    items.push({
      path: current.path,
      head: current.head || '',
      branch: current.branch || '',
      detached: Boolean(current.detached)
    })
  }

  lines.forEach((line) => {
    if (!line.trim()) {
      pushCurrent()
      current = null
      return
    }
    if (!current) current = { path: '', head: '', branch: '', detached: false }
    if (line.startsWith('worktree ')) {
      current.path = toSafeString(line.slice('worktree '.length))
      return
    }
    if (line.startsWith('HEAD ')) {
      current.head = toSafeString(line.slice('HEAD '.length))
      return
    }
    if (line.startsWith('branch ')) {
      current.branch = toSafeString(line.slice('branch '.length)).replace(/^refs\/heads\//, '')
      return
    }
    if (line === 'detached') {
      current.detached = true
    }
  })
  pushCurrent()

  return items
}

const listGitWorktrees = async ({ cwd, timeoutMs }) => {
  const result = await runGitCommand({
    args: ['worktree', 'list', '--porcelain'],
    cwd,
    timeoutMs
  })
  return parseGitWorktreeList(result?.stdout)
}

const toWorktreePathSegment = (value, fallback = 'branch') => {
  const normalized = toSafeString(value)
    .replace(/[\\/]+/g, '-')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
  return normalized || fallback
}

const toArtifactPathSegment = (value, fallback = 'artifact') => {
  const normalized = toSafeString(value)
    .replace(/[\\/]+/g, '-')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
  return normalized || fallback
}

const buildDefaultWorktreePath = (repoPath, branchName) => {
  const repoName = toWorktreePathSegment(path.basename(repoPath), 'repo')
  const branch = toWorktreePathSegment(branchName, 'branch')
  return path.join(path.dirname(repoPath), 'worktrees', `${repoName}-${branch}`)
}

const scoreProject = (project, contextText) => {
  const context = toSafeString(contextText).toLowerCase()
  if (!context) return 0
  const name = toSafeString(project?.name).toLowerCase()
  const repoUrl = toSafeString(project?.repoUrl).toLowerCase()
  const localPath = toSafeString(project?.localPath).toLowerCase()
  const keywords = Array.isArray(project?.keywords) ? project.keywords.map((item) => toSafeString(item).toLowerCase()) : []

  let score = 0
  if (name === context) score += 100
  if (name.includes(context)) score += 50
  if (repoUrl.includes(context)) score += 36
  if (localPath.includes(context)) score += 32
  keywords.forEach((kw) => {
    if (!kw) return
    if (kw === context) score += 28
    else if (kw.includes(context)) score += 18
  })

  const tokens = context.split(/[\s\-_/]+/g).filter(Boolean)
  tokens.forEach((token) => {
    if (token.length < 2) return
    if (name.includes(token)) score += 8
    if (repoUrl.includes(token)) score += 7
    if (localPath.includes(token)) score += 6
    if (keywords.some((kw) => kw.includes(token))) score += 6
  })

  return score
}

const deriveJenkinsBaseUrlFromLoginUrl = (loginUrl) => {
  const parsed = parseUrlSafe(loginUrl)
  if (!parsed) return ''
  let pathname = toSafeString(parsed.pathname).replace(/\/+$/g, '')
  const jobIndex = pathname.indexOf('/job/')
  if (jobIndex >= 0) {
    pathname = pathname.slice(0, jobIndex)
  }
  pathname = pathname.replace(/\/(login|signin)$/i, '')
  pathname = pathname.replace(/\/user\/login$/i, '')
  pathname = pathname.replace(/\/auth\/login$/i, '')
  pathname = pathname.replace(/\/+$/g, '')
  return `${parsed.origin}${pathname}`
}

const resolveSessionHubStorePath = () => myworkStorePath

const readSessionHubStore = async () => {
  const resolvedPath = resolveSessionHubStorePath()
  if (!fsSync.existsSync(resolvedPath)) {
    throw new Error(`MyWork store not found: ${resolvedPath}`)
  }
  const raw = await fs.readFile(resolvedPath, 'utf-8')
  const parsed = asObject(JSON.parse(raw))
  return {
    profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
    templates: Array.isArray(parsed.templates) ? parsed.templates : []
  }
}

const findJenkinsTargetByBaseUrl = (store, baseUrl) => {
  const normalized = normalizeBaseUrl(baseUrl)
  if (!normalized) return null
  return (store?.jenkinsTargets || []).find((item) => (
    normalizeBaseUrl(item?.baseUrl) === normalized
  )) || null
}

const inferSessionTemplateIdFromBaseUrl = async (baseUrl) => {
  const normalized = normalizeBaseUrl(baseUrl)
  if (!normalized) return ''

  const sessionHub = await readSessionHubStore()
  const templates = Array.isArray(sessionHub?.templates) ? sessionHub.templates : []

  const matchedTemplate = templates.find((item) => {
    const preview = parseUrlSafe(item?.previewUrl)
    if (!preview) return false
    const previewOrigin = normalizeBaseUrl(preview.origin)
    const previewFull = normalizeBaseUrl(`${preview.origin}${preview.pathname || ''}`)
    return previewOrigin === normalized || previewFull.startsWith(`${normalized}/`)
  })
  if (matchedTemplate?.id) {
    return toSafeString(matchedTemplate.id)
  }

  const exactJenkinsTemplate = templates.find((item) => {
    const id = toSafeString(item?.id).toLowerCase()
    const name = toSafeString(item?.name).toLowerCase()
    return id === 'jenkins' || name === 'jenkins'
  })
  return toSafeString(exactJenkinsTemplate?.id)
}

const resolveSessionStatePath = (profile) => {
  const stateFile = toSafeString(profile?.stateFile)
  if (!stateFile) {
    throw new Error('session profile stateFile missing')
  }
  if (path.isAbsolute(stateFile)) return stateFile
  return path.join(sessionStateRoot, stateFile)
}

const cookieDomainMatches = (host, cookieDomainRaw) => {
  const cookieDomain = toSafeString(cookieDomainRaw).toLowerCase()
  const targetHost = toSafeString(host).toLowerCase()
  if (!cookieDomain || !targetHost) return false
  const normalized = cookieDomain.startsWith('.') ? cookieDomain.slice(1) : cookieDomain
  if (targetHost === normalized) return true
  return targetHost.endsWith(`.${normalized}`)
}

const cookiePathMatches = (requestPathRaw, cookiePathRaw) => {
  const requestPath = toSafeString(requestPathRaw) || '/'
  const cookiePath = toSafeString(cookiePathRaw) || '/'
  if (cookiePath === '/') return true
  return requestPath.startsWith(cookiePath.endsWith('/') ? cookiePath : `${cookiePath}/`) || requestPath === cookiePath
}

const buildCookieHeaderFromState = (state, targetUrl) => {
  const parsed = parseUrlSafe(targetUrl)
  if (!parsed) return ''
  const now = Math.floor(Date.now() / 1000)
  const cookies = Array.isArray(state?.cookies) ? state.cookies : []
  const validCookies = cookies.filter((cookie) => {
    const item = asObject(cookie)
    const name = toSafeString(item.name)
    if (!name) return false
    const value = String(item.value ?? '')
    if (!value) return false
    const expires = Number(item.expires)
    if (Number.isFinite(expires) && expires > 0 && expires <= now) return false
    if (Boolean(item.secure) && parsed.protocol !== 'https:') return false
    if (!cookieDomainMatches(parsed.hostname, item.domain)) return false
    if (!cookiePathMatches(parsed.pathname, item.path)) return false
    return true
  })

  if (!validCookies.length) return ''
  return validCookies
    .map((item) => `${toSafeString(item.name)}=${String(item.value ?? '')}`)
    .join('; ')
}

const parseResponseBody = (text) => {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return text
  }
}

const getResponseStatus = (response) => Number(
  typeof response?.status === 'function'
    ? response.status()
    : (response?.status || 0)
)

const getResponseOk = (response) => (
  typeof response?.ok === 'function'
    ? response.ok()
    : Boolean(response?.ok)
)

const getResponseHeader = (response, name) => {
  const headerName = toSafeString(name)
  if (!headerName) return ''
  if (typeof response?.headers?.get === 'function') {
    return toSafeString(response.headers.get(headerName))
  }
  if (typeof response?.headers === 'function') {
    const headers = asObject(response.headers())
    const direct = headers[headerName]
    if (direct != null) return toSafeString(direct)
    const lower = headers[headerName.toLowerCase()]
    if (lower != null) return toSafeString(lower)
  }
  return ''
}

const readResponsePayload = async (response) => {
  const text = await response.text()
  return {
    response,
    text,
    body: parseResponseBody(text)
  }
}

const readResponseBufferPayload = async (response) => {
  if (typeof response?.body === 'function') {
    return {
      response,
      buffer: Buffer.from(await response.body())
    }
  }
  if (typeof response?.arrayBuffer === 'function') {
    return {
      response,
      buffer: Buffer.from(await response.arrayBuffer())
    }
  }
  return {
    response,
    buffer: Buffer.from(await response.text())
  }
}

const sanitizeRequestHeaders = (headersInput) => {
  const source = asObject(headersInput)
  const headers = {}
  Object.keys(source).forEach((key) => {
    const name = toSafeString(key)
    if (!name || source[key] == null) return
    headers[name] = String(source[key])
  })
  return headers
}

const getPlaywrightRequest = async () => {
  try {
    const playwright = await import('playwright')
    if (playwright?.request?.newContext) return playwright.request
    if (playwright?.default?.request?.newContext) return playwright.default.request
  } catch {
    // continue to throw below
  }
  throw new Error('Missing dependency playwright for Jenkins MyWork requests')
}

const resolveJenkinsSessionContext = async (sessionTemplateId, { requireState = false } = {}) => {
  const templateIdInput = toSafeString(sessionTemplateId)
  if (!templateIdInput) {
    throw new Error('target.sessionTemplateId required')
  }

  const store = await readSessionHubStore()

  const template = store.templates.find((item) => toSafeString(item?.id) === templateIdInput) || null
  if (!template) {
    throw new Error(`session template not found: ${templateIdInput}`)
  }

  const matchedProfiles = store.profiles
    .filter((item) => toSafeString(item?.defaultTemplateId) === templateIdInput)
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
  const profile = matchedProfiles[0] || null
  if (!profile && requireState) {
    throw new Error(`no session profile bound to template: ${templateIdInput}`)
  }

  const profileId = toSafeString(profile?.id)
  const templateId = toSafeString(template?.id || profile?.defaultTemplateId)

  const loginUrl = toSafeString(profile?.loginUrl || profile?.verify?.url || template?.previewUrl)
  const baseUrl = deriveJenkinsBaseUrlFromLoginUrl(loginUrl)
  if (!baseUrl) {
    throw new Error(`cannot derive Jenkins baseUrl from session template/profile: ${templateIdInput}`)
  }

  const statePath = profile ? resolveSessionStatePath(profile) : ''
  if (requireState && (!statePath || !fsSync.existsSync(statePath))) {
    throw new Error(`session storageState not found: ${statePath}`)
  }

  let cookieHeader = ''
  if (statePath && fsSync.existsSync(statePath)) {
    try {
      const raw = await fs.readFile(statePath, 'utf-8')
      const parsedState = asObject(JSON.parse(raw))
      cookieHeader = buildCookieHeaderFromState(parsedState, baseUrl)
    } catch {
      cookieHeader = ''
    }
  }

  if (requireState && !cookieHeader) {
    throw new Error(`no valid session cookies for Jenkins baseUrl, please recapture session profile: ${profileId}`)
  }

  return {
    profileId,
    templateId,
    template,
    loginUrl,
    baseUrl,
    cookieHeader,
    statePath
  }
}

const jobPathFromName = (jobName) => {
  const raw = toSafeString(jobName)
  if (!raw) return ''
  const segments = raw.split('/').map((item) => toSafeString(item)).filter(Boolean)
  if (!segments.length) return ''
  return `/job/${segments.map((item) => encodeURIComponent(item)).join('/job/')}`
}

const buildJenkinsJobBuildUrl = (baseUrl, jobName) => {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl)
  const jobPath = jobPathFromName(jobName)
  if (!normalizedBaseUrl || !jobPath) return ''
  return `${normalizedBaseUrl}${jobPath}/build`
}

const encodeJenkinsArtifactPath = (value) => toSafeString(value)
  .split('/')
  .map((segment) => encodeURIComponent(segment))
  .join('/')

const resolveJenkinsResourceUrl = (baseUrl, value) => {
  const raw = toSafeString(value)
  if (!raw) return ''
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl)
  try {
    const resolved = new URL(raw, normalizedBaseUrl ? `${normalizedBaseUrl}/` : undefined)
    if (normalizedBaseUrl) {
      const base = new URL(normalizedBaseUrl)
      const normalizedHostname = toSafeString(resolved.hostname).toLowerCase()
      if (normalizedHostname === '0.0.0.0') {
        resolved.protocol = base.protocol
        resolved.username = base.username
        resolved.password = base.password
        resolved.host = base.host
      }
    }
    return resolved.toString()
  } catch {
    return raw
  }
}

const normalizeJenkinsBuildRef = (baseUrl, value) => {
  const source = asObject(value)
  if (Object.keys(source).length === 0) return source
  return {
    ...source,
    ...(Object.prototype.hasOwnProperty.call(source, 'url')
      ? { url: resolveJenkinsResourceUrl(baseUrl, source.url) }
      : {})
  }
}

const collectJenkinsBuildArtifacts = (baseUrl, buildPayload) => {
  const source = asObject(buildPayload)
  const buildUrl = resolveJenkinsResourceUrl(baseUrl, source.url)
  const rawArtifacts = Array.isArray(source.artifacts) ? source.artifacts : []
  return rawArtifacts
    .map((item) => {
      const artifact = asObject(item)
      const relativePath = toSafeString(artifact.relativePath || artifact.fileName)
      if (!relativePath) return null
      const fileName = toSafeString(artifact.fileName || path.basename(relativePath))
      const displayPath = toSafeString(artifact.displayPath || relativePath)
      const url = buildUrl
        ? `${buildUrl.replace(/\/+$/g, '')}/artifact/${encodeJenkinsArtifactPath(relativePath)}`
        : ''
      return {
        fileName,
        relativePath,
        displayPath,
        url
      }
    })
    .filter(Boolean)
}

const normalizeJenkinsBuildPayload = (baseUrl, value) => {
  const source = asObject(value)
  if (Object.keys(source).length === 0) return source
  const artifacts = collectJenkinsBuildArtifacts(baseUrl, source)
  return {
    ...source,
    ...(Object.prototype.hasOwnProperty.call(source, 'url')
      ? { url: resolveJenkinsResourceUrl(baseUrl, source.url) }
      : {}),
    ...(source.previousBuild ? { previousBuild: normalizeJenkinsBuildRef(baseUrl, source.previousBuild) } : {}),
    ...(source.nextBuild ? { nextBuild: normalizeJenkinsBuildRef(baseUrl, source.nextBuild) } : {}),
    artifacts,
    artifactCount: artifacts.length
  }
}

const trimConsoleOutput = (value, maxChars) => {
  const text = String(value || '')
  const limit = Math.max(1000, Math.min(Number(maxChars || 12000), 200000))
  if (text.length <= limit) {
    return {
      text,
      truncated: false,
      totalChars: text.length
    }
  }
  return {
    text: `...[omitted ${text.length - limit} chars]\n${text.slice(-limit)}`,
    truncated: true,
    totalChars: text.length
  }
}

const toQueryString = (params) => {
  const source = asObject(params)
  const entries = []
  Object.keys(source).forEach((key) => {
    const name = toSafeString(key)
    if (!name) return
    const value = source[key]
    if (value == null) return
    entries.push([name, String(value)])
  })
  const qs = new URLSearchParams(entries)
  return qs.toString()
}

const fetchJson = async (url, options, timeoutMs, label) => {
  const response = await performFetch(url, options, timeoutMs, label)
  const text = await response.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  return { response, body, text }
}

const describeFetchError = (error, url, label = 'request') => {
  const parts = [`${label} failed`]
  const code = toSafeString(error?.cause?.code || error?.code)
  const causeMessage = toSafeString(error?.cause?.message)
  const errorMessage = toSafeString(error?.message)

  if (code) parts.push(code)
  if (causeMessage) parts.push(causeMessage)
  else if (errorMessage && errorMessage !== 'fetch failed') parts.push(errorMessage)

  const targetUrl = toSafeString(url)
  if (targetUrl) parts.push(targetUrl)
  return parts.join(': ')
}

const performFetch = async (url, options, timeoutMs, label) => {
  try {
    return await withTimeout(fetch(url, options), timeoutMs, label)
  } catch (error) {
    throw new Error(describeFetchError(error, url, label))
  }
}

const shouldFallbackToFetch = (error) => {
  const message = toSafeString(error?.message || error)
  if (!message) return false
  const normalized = message.toLowerCase()
  return (
    normalized.includes('socket closed')
    || normalized.includes('fetch failed')
    || normalized.includes('econnreset')
    || normalized.includes('ecconnreset')
    || normalized.includes('epipe')
    || normalized.includes('socket hang up')
    || normalized.includes('target closed')
  )
}

const withSessionCookieHeader = (sessionContext, headersInput) => {
  const headers = sanitizeRequestHeaders(headersInput)
  if (!headers.Cookie && !headers.cookie) {
    const cookieHeader = toSafeString(sessionContext?.cookieHeader)
    if (cookieHeader) {
      headers.Cookie = cookieHeader
    }
  }
  return headers
}

const buildJenkinsRequestContextOptions = (sessionContext, timeoutMs) => {
  const template = asObject(sessionContext?.template)
  const options = {
    timeout: timeoutMs,
    ignoreHTTPSErrors: Boolean(template?.ignoreHTTPSErrors)
  }
  if (toSafeString(template?.userAgent)) {
    options.userAgent = toSafeString(template.userAgent)
  }
  const extraHTTPHeaders = sanitizeRequestHeaders(template?.extraHTTPHeaders)
  if (Object.keys(extraHTTPHeaders).length > 0) {
    options.extraHTTPHeaders = extraHTTPHeaders
  }
  const proxy = asObject(template?.proxy)
  if (toSafeString(proxy?.server)) {
    options.proxy = {
      server: toSafeString(proxy.server),
      username: toSafeString(proxy.username) || undefined,
      password: toSafeString(proxy.password) || undefined,
      bypass: toSafeString(proxy.bypass) || undefined
    }
  }
  const statePath = toSafeString(sessionContext?.statePath)
  if (statePath && fsSync.existsSync(statePath)) {
    options.storageState = statePath
  }
  return options
}

const buildJenkinsRequestFallbackError = (label, primaryError, fallbackError) => {
  const parts = [`${label} failed`]
  const primaryMessage = toSafeString(primaryError?.message || primaryError)
  const fallbackMessage = toSafeString(fallbackError?.message || fallbackError)
  if (primaryMessage) {
    parts.push(`playwright=${primaryMessage}`)
  }
  if (fallbackMessage) {
    parts.push(`fetch=${fallbackMessage}`)
  }
  return new Error(parts.join('; '))
}

const formatJenkinsUserError = (error) => {
  const raw = toSafeString(error?.message || error)
  if (!raw) return 'Jenkins 暂时不可用，请稍后重试。'

  if (
    raw.includes('UND_ERR_SOCKET')
    || raw.toLowerCase().includes('socket hang up')
    || raw.toLowerCase().includes('fetch failed')
    || raw.toLowerCase().includes('econnreset')
    || raw.toLowerCase().includes('epipe')
  ) {
    return '无法连接 Jenkins，请检查网络、VPN 或 Jenkins 地址后重试。'
  }
  if (raw.includes('session template not found')) {
    return '找不到对应的 Chromium 登录方案，请重新选择部署入口。'
  }
  if (raw.includes('no session profile bound to template')) {
    return '当前登录方案还没有可用登录态，请先到 Chromium 页面完成登录采集。'
  }
  if (raw.includes('session storageState not found') || raw.includes('no valid session cookies')) {
    return '当前 Chromium 登录态已失效，请先重新采集登录状态。'
  }
  if (raw.includes('cannot derive Jenkins baseUrl from session template/profile')) {
    return '当前部署入口缺少可用的 Jenkins 地址，请检查部署入口配置。'
  }
  if (raw.includes('jenkins target not found')) {
    return '没有找到对应的部署入口，请刷新后重新选择。'
  }
  if (raw.includes('jenkins account not found') || raw.includes('jenkins account required')) {
    return '没有找到可用的 Jenkins 账号，请先检查账号配置。'
  }
  if (raw.includes('jenkins baseUrl required') || raw.includes('target.baseUrl required')) {
    return '缺少 Jenkins 地址，请先补充部署入口。'
  }
  if (raw.includes('jenkins jobName required') || raw.includes('invalid jobName')) {
    return '缺少可用的 Job 信息，请检查 Job 地址或名称。'
  }
  if (raw.includes('current build has no artifacts')) {
    return '当前构建还没有可下载的产物。'
  }
  if (raw.includes('artifact download pathTemplate required')) {
    return '请先填写 Jenkins 产物路径模板。'
  }
  if (raw.includes('artifact download pathTemplate has unresolved placeholders')) {
    return '产物路径模板里还有未替换的变量，请检查后重试。'
  }
  if (raw.includes('artifact download pathTemplate cannot include')) {
    return '产物路径模板不能包含 ..，请改成当前构建目录下的相对路径。'
  }
  if (raw.includes('artifact download buildUrl required')) {
    return '当前构建缺少可用的 buildUrl，暂时无法按路径下载产物。'
  }
  if (raw.includes('artifact download type not supported')) {
    return '当前产物下载方式暂不支持。'
  }
  if (raw.includes('download artifact failed')) {
    return '构建产物下载失败，请稍后重试。'
  }
  if (raw.includes('Missing dependency playwright')) {
    return '当前环境暂时无法读取 Chromium 登录态，请稍后重试。'
  }

  const statusMatch = raw.match(/HTTP\s+(\d{3})/)
  const status = Number(statusMatch?.[1] || 0)
  if (status === 401 || status === 403) {
    return 'Jenkins 认证失败，请检查账号或重新登录后重试。'
  }
  if (status === 404) {
    return '没有找到对应的 Jenkins Job，请检查 Job 地址或名称。'
  }
  if (status >= 500 && status < 600) {
    return 'Jenkins 服务暂时不可用，请稍后重试。'
  }

  return raw
}

const rethrowJenkinsUserError = (error) => {
  throw new Error(formatJenkinsUserError(error))
}

const withJenkinsRequestClient = async (resolved, timeoutMs, run) => {
  const sessionContext = resolved?.sessionContext
  const template = asObject(sessionContext?.template)
  const requiresTemplateRequestContext = Boolean(
    toSafeString(template?.proxy?.server)
    || toSafeString(template?.userAgent)
    || Object.keys(sanitizeRequestHeaders(template?.extraHTTPHeaders)).length > 0
  )
  const preferDirectFetch = !sessionContext?.templateId
    || (
      toSafeString(resolved?.basicAuthHeader)
      && !toSafeString(sessionContext?.profileId)
      && !toSafeString(sessionContext?.cookieHeader)
      && !requiresTemplateRequestContext
    )
  if (preferDirectFetch) {
    const client = {
      mode: 'fetch',
      getJson: async (url, label, headers = {}) => await fetchJson(url, { headers: sanitizeRequestHeaders(headers) }, timeoutMs, label),
      getText: async (url, label, headers = {}) => {
        const response = await performFetch(url, { headers: sanitizeRequestHeaders(headers) }, timeoutMs, label)
        return await readResponsePayload(response)
      },
      getBuffer: async (url, label, headers = {}) => {
        const response = await performFetch(url, { headers: sanitizeRequestHeaders(headers) }, timeoutMs, label)
        return await readResponseBufferPayload(response)
      },
      postForm: async (url, label, form = {}, headers = {}) => {
        const response = await performFetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            ...sanitizeRequestHeaders(headers)
          },
          body: toQueryString(form)
        }, timeoutMs, label)
        return await readResponsePayload(response)
      }
    }
    return await run(client)
  }

  const requestApi = await getPlaywrightRequest()
  const api = await requestApi.newContext(buildJenkinsRequestContextOptions(sessionContext, timeoutMs))
  const client = {
    mode: 'playwright',
    getJson: async (url, label, headers = {}) => {
      const safeHeaders = sanitizeRequestHeaders(headers)
      try {
        const response = await api.get(url, {
          headers: safeHeaders,
          failOnStatusCode: false
        })
        return await readResponsePayload(response)
      } catch (error) {
        if (!shouldFallbackToFetch(error)) throw error
        try {
          const response = await performFetch(url, {
            method: 'GET',
            headers: withSessionCookieHeader(sessionContext, safeHeaders)
          }, timeoutMs, `${label}:fetch-fallback`)
          return await readResponsePayload(response)
        } catch (fallbackError) {
          throw buildJenkinsRequestFallbackError(label, error, fallbackError)
        }
      }
    },
    getText: async (url, label, headers = {}) => {
      const safeHeaders = sanitizeRequestHeaders(headers)
      try {
        const response = await api.get(url, {
          headers: safeHeaders,
          failOnStatusCode: false
        })
        return await readResponsePayload(response)
      } catch (error) {
        if (!shouldFallbackToFetch(error)) throw error
        try {
          const response = await performFetch(url, {
            method: 'GET',
            headers: withSessionCookieHeader(sessionContext, safeHeaders)
          }, timeoutMs, `${label}:fetch-fallback`)
          return await readResponsePayload(response)
        } catch (fallbackError) {
          throw buildJenkinsRequestFallbackError(label, error, fallbackError)
        }
      }
    },
    getBuffer: async (url, label, headers = {}) => {
      const safeHeaders = sanitizeRequestHeaders(headers)
      try {
        const response = await api.get(url, {
          headers: safeHeaders,
          failOnStatusCode: false
        })
        return await readResponseBufferPayload(response)
      } catch (error) {
        if (!shouldFallbackToFetch(error)) throw error
        try {
          const response = await performFetch(url, {
            method: 'GET',
            headers: withSessionCookieHeader(sessionContext, safeHeaders)
          }, timeoutMs, `${label}:fetch-fallback`)
          return await readResponseBufferPayload(response)
        } catch (fallbackError) {
          throw buildJenkinsRequestFallbackError(label, error, fallbackError)
        }
      }
    },
    postForm: async (url, label, form = {}, headers = {}) => {
      const safeHeaders = sanitizeRequestHeaders(headers)
      try {
        const response = await api.post(url, {
          headers: safeHeaders,
          form,
          failOnStatusCode: false
        })
        return await readResponsePayload(response)
      } catch (error) {
        if (!shouldFallbackToFetch(error)) throw error
        try {
          const response = await performFetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              ...withSessionCookieHeader(sessionContext, safeHeaders)
            },
            body: toQueryString(form)
          }, timeoutMs, `${label}:fetch-fallback`)
          return await readResponsePayload(response)
        } catch (fallbackError) {
          throw buildJenkinsRequestFallbackError(label, error, fallbackError)
        }
      }
    }
  }

  try {
    return await run(client)
  } finally {
    await api.dispose()
  }
}

const normalizeJenkinsParamType = (definition) => {
  const source = asObject(definition)
  const hint = toSafeString(
    source.type
    || source._class
    || source.$class
    || source['stapler-class']
    || source['stapler-class-bag']
  ).toLowerCase()
  if (!hint) return 'string'
  if (hint.includes('choice')) return 'choice'
  if (hint.includes('boolean')) return 'boolean'
  if (hint.includes('password')) return 'password'
  if (hint.includes('text')) return 'text'
  if (hint.includes('run')) return 'run'
  if (hint.includes('file')) return 'file'
  if (hint.includes('credentials')) return 'credentials'
  if (hint.includes('string')) return 'string'
  return hint.split('.').pop() || 'string'
}

const normalizeJenkinsChoices = (choicesInput) => {
  if (!Array.isArray(choicesInput)) return []
  return uniqueArray(
    choicesInput.map((item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const source = asObject(item)
        return toSafeString(source.value || source.name || source.label)
      }
      return toSafeString(item)
    }).filter(Boolean)
  )
}

const pickJenkinsParamDefaultValue = (definition) => {
  const source = asObject(definition)
  const defaultObj = asObject(source.defaultParameterValue)
  if (Object.prototype.hasOwnProperty.call(defaultObj, 'value')) {
    return defaultObj.value
  }
  if (Object.prototype.hasOwnProperty.call(source, 'defaultValue')) {
    return source.defaultValue
  }
  if (Object.prototype.hasOwnProperty.call(source, 'default')) {
    return source.default
  }
  return undefined
}

const collectJenkinsParameterDefinitions = (jobPayload) => {
  const source = asObject(jobPayload)
  const rawDefinitions = []

  const collect = (container) => {
    const obj = asObject(container)
    if (!Array.isArray(obj.parameterDefinitions)) return
    obj.parameterDefinitions.forEach((item) => {
      rawDefinitions.push(asObject(item))
    })
  }

  const actions = Array.isArray(source.actions) ? source.actions : []
  const properties = Array.isArray(source.property) ? source.property : []
  actions.forEach(collect)
  properties.forEach(collect)

  const seen = new Set()
  const definitions = []
  rawDefinitions.forEach((item) => {
    const name = toSafeString(item.name)
    if (!name || seen.has(name)) return
    seen.add(name)

    const choices = normalizeJenkinsChoices(item.choices)
    const definition = {
      name,
      type: normalizeJenkinsParamType(item),
      description: toSafeString(item.description)
    }
    if (choices.length > 0) {
      definition.choices = choices
    }
    const defaultValue = pickJenkinsParamDefaultValue(item)
    if (defaultValue !== undefined) {
      definition.defaultValue = defaultValue
    }
    definitions.push(definition)
  })

  return definitions
}

const detectGitRepos = async ({ workspacePath, maxDepth = 2, maxRepos = 200 }) => {
  const root = path.isAbsolute(workspacePath) ? workspacePath : path.resolve(process.cwd(), workspacePath)
  if (!fsSync.existsSync(root)) {
    throw new Error(`workspace not found: ${root}`)
  }

  const repos = []

  const walk = async (currentPath, depth) => {
    if (repos.length >= maxRepos) return
    if (depth > maxDepth) return

    let dirents = []
    try {
      dirents = await fs.readdir(currentPath, { withFileTypes: true })
    } catch {
      return
    }

    const hasGit = dirents.some((dirent) => dirent.isDirectory() && dirent.name === '.git')
    if (hasGit) {
      repos.push({
        name: path.basename(currentPath),
        path: currentPath
      })
      return
    }

    for (const dirent of dirents) {
      if (!dirent.isDirectory()) continue
      const name = toSafeString(dirent.name)
      if (!name || name === '.git' || name === 'node_modules' || name.startsWith('.')) continue
      await walk(path.join(currentPath, name), depth + 1)
      if (repos.length >= maxRepos) break
    }
  }

  await walk(root, 0)
  return {
    root,
    repos
  }
}

const parseGitlabConfigProjects = (config, workspacePath = '') => {
  const parsed = asObject(config)
  const groups = asObject(parsed.groups)
  const projects = []

  Object.keys(groups).forEach((groupKey) => {
    const group = asObject(groups[groupKey])
    const groupProjects = asObject(group.projects)
    Object.keys(groupProjects).forEach((projectKey) => {
      const project = asObject(groupProjects[projectKey])
      const name = toSafeString(project.en_name || projectKey)
      if (!name) return

      const repoUrl = toSafeString(project.http_url)
      const localPath = workspacePath ? path.join(workspacePath, name) : ''
      const keywords = uniqueArray([
        name,
        toSafeString(groupKey),
        toSafeString(group.en_name),
        toSafeString(group.cn_name),
        toSafeString(project.cn_name)
      ])

      projects.push({
        name,
        repoUrl,
        localPath,
        defaultBranch: 'main',
        keywords,
        notes: 'Imported from gitlab_config.json'
      })
    })
  })

  return projects
}

export async function listProjects(args = {}) {
  const store = await readStore()
  const query = toSafeString(args.query).toLowerCase()
  const limit = Math.max(1, Math.min(Number(args.limit || 200), 500))

  let projects = store.projects
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))

  if (query) {
    projects = projects
      .map((project) => ({
        project,
        score: scoreProject(project, query)
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.project)
  }

  return {
    ok: true,
    total: projects.length,
    projects: projects.slice(0, limit),
    workspaceHints: uniqueArray(store.workspaceHints),
    requirementsHints: uniqueArray(store.requirementsHints),
    commonDirectoryHints: uniqueArray(store.commonDirectoryHints),
    lastDevImportAt: toSafeString(store.lastDevImportAt)
  }
}

export async function saveProject(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args.id)
  const idx = rawId ? store.projects.findIndex((item) => toSafeString(item?.id) === rawId) : -1
  const existing = idx >= 0 ? store.projects[idx] : null
  const defaultDeployProfileId = toSafeString(pickDefined(args.defaultDeployProfileId, existing?.defaultDeployProfileId))
  if (defaultDeployProfileId && !findDeployProfile(store, defaultDeployProfileId)) {
    throw new Error(`deploy profile not found: ${defaultDeployProfileId}`)
  }
  const normalized = sanitizeProjectInput(args, existing)

  if (!normalized.name) throw new Error('project.name required')
  if (!normalized.localPath) throw new Error('project.localPath required')

  if (idx >= 0) {
    store.projects.splice(idx, 1, normalized)
  } else {
    store.projects.push(normalized)
  }

  await writeStore(store)
  return {
    ok: true,
    project: normalized
  }
}

export async function listDeployProfiles(args = {}) {
  const store = await readStore()
  const query = toSafeString(args.query).toLowerCase()
  const projectId = toSafeString(args.projectId || args.boundProjectId)
  const limit = Math.max(1, Math.min(Number(args.limit || 200), 500))

  let profiles = (store.deployProfiles || [])
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))

  if (projectId) {
    profiles = profiles.filter((item) => toSafeString(item?.projectId) === projectId)
  }
  if (query) {
    profiles = profiles.filter((item) => {
      const fields = [
        item?.name,
        item?.jobName,
        item?.jobUrl,
        item?.baseUrl,
        item?.projectId,
        item?.jenkinsTargetId
      ].map((value) => toSafeString(value).toLowerCase())
      return fields.some((value) => value.includes(query))
    })
  }

  return {
    ok: true,
    total: profiles.length,
    profiles: profiles.slice(0, limit)
  }
}

export async function saveDeployProfile(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args.id)
  const idx = rawId ? (store.deployProfiles || []).findIndex((item) => toSafeString(item?.id) === rawId) : -1
  const existing = idx >= 0 ? store.deployProfiles[idx] : null
  const normalized = sanitizeDeployProfileInput(args, existing)

  if (!normalized.name) throw new Error('deployProfile.name required')
  if (!normalized.jobName) throw new Error('deployProfile.jobName required')
  if (!normalized.jenkinsTargetId && !normalized.baseUrl) {
    throw new Error('deployProfile.targetId or deployProfile.baseUrl required')
  }
  if (normalized.projectId && !findProject(store, normalized.projectId)) {
    throw new Error(`project not found: ${normalized.projectId}`)
  }
  if (normalized.jenkinsTargetId && !findJenkinsTarget(store, normalized.jenkinsTargetId) && !normalized.baseUrl) {
    throw new Error(`jenkins target not found: ${normalized.jenkinsTargetId}`)
  }
  if (normalized.jenkinsAccountId && !findJenkinsAccount(store, normalized.jenkinsAccountId)) {
    throw new Error(`jenkins account not found: ${normalized.jenkinsAccountId}`)
  }

  if (idx >= 0) {
    store.deployProfiles.splice(idx, 1, normalized)
  } else {
    store.deployProfiles.push(normalized)
  }

  if (normalized.projectId && Boolean(args.setAsProjectDefault)) {
    const projectIdx = store.projects.findIndex((item) => toSafeString(item?.id) === normalized.projectId)
    if (projectIdx >= 0) {
      store.projects.splice(projectIdx, 1, {
        ...store.projects[projectIdx],
        defaultDeployProfileId: normalized.id,
        updatedAt: nowIso()
      })
    }
  }

  await writeStore(store)
  return {
    ok: true,
    profile: normalized
  }
}

export async function deleteDeployProfile(args = {}) {
  const profileId = toSafeString(args.profileId || args.id)
  if (!profileId) throw new Error('profileId required')

  const store = await readStore()
  const idx = (store.deployProfiles || []).findIndex((item) => toSafeString(item?.id) === profileId)
  if (idx < 0) throw new Error(`deploy profile not found: ${profileId}`)

  store.deployProfiles.splice(idx, 1)
  store.projects = store.projects.map((item) => (
    toSafeString(item?.defaultDeployProfileId) === profileId
      ? { ...item, defaultDeployProfileId: '', updatedAt: nowIso() }
      : item
  ))

  await writeStore(store)
  return {
    ok: true,
    profileId
  }
}

export async function syncDeployProfileParams(args = {}) {
  const profileId = toSafeString(args.profileId || args.id)
  if (!profileId) throw new Error('profileId required')

  const store = await readStore()
  const idx = (store.deployProfiles || []).findIndex((item) => toSafeString(item?.id) === profileId)
  if (idx < 0) throw new Error(`deploy profile not found: ${profileId}`)

  const profile = store.deployProfiles[idx]
  const describeResult = await describeJenkinsJob({
    targetId: toSafeString(args.targetId || profile.jenkinsTargetId),
    baseUrl: normalizeBaseUrl(args.baseUrl || profile.baseUrl),
    sessionTemplateId: toSafeString(args.sessionTemplateId || profile.sessionTemplateId),
    jobName: toSafeString(args.jobName || profile.jobName),
    jenkinsAccountId: toSafeString(args.jenkinsAccountId || profile.jenkinsAccountId),
    timeoutMs: Math.max(1000, Math.min(Number(args.timeoutMs || profile.timeoutMs || 45000), MAX_TIMEOUT_MS))
  })

  const parameterDefinitions = normalizeDeployParameterDefinitions(describeResult.parameters)
  const signatureBefore = toSafeString(profile.parameterSignature)
  const { values: parameterValues, invalidated } = syncDeployParameterValues(
    parameterDefinitions,
    Object.prototype.hasOwnProperty.call(args, 'parameterValues')
      ? args.parameterValues
      : profile.parameterValues
  )
  const { values: lastOverrideValues } = syncDeployParameterValues(
    parameterDefinitions,
    profile.lastOverrideValues
  )
  const baseUrl = normalizeBaseUrl(args.baseUrl || describeResult.baseUrl || profile.baseUrl)
  const jobName = toSafeString(args.jobName || describeResult.jobName || profile.jobName)
  const normalized = sanitizeDeployProfileInput({
    ...profile,
    jenkinsTargetId: toSafeString(args.targetId || describeResult.targetId || profile.jenkinsTargetId),
    jenkinsAccountId: toSafeString(args.jenkinsAccountId || describeResult.accountId || profile.jenkinsAccountId),
    sessionTemplateId: toSafeString(args.sessionTemplateId || profile.sessionTemplateId),
    baseUrl,
    jobUrl: buildJenkinsJobBuildUrl(baseUrl, jobName) || toSafeString(profile.jobUrl),
    jobName,
    paramMode: parameterDefinitions.length > 0 ? 'job' : 'none',
    parameterDefinitions,
    parameterValues: parameterDefinitions.length > 0 ? parameterValues : {},
    lastOverrideValues: parameterDefinitions.length > 0 ? lastOverrideValues : {},
    timeoutMs: Math.max(1000, Math.min(Number(args.timeoutMs || profile.timeoutMs || 45000), MAX_TIMEOUT_MS))
  }, profile)

  store.deployProfiles.splice(idx, 1, normalized)
  await writeStore(store)

  return {
    ok: true,
    profile: normalized,
    profileId: normalized.id,
    parameterCount: parameterDefinitions.length,
    parameters: parameterDefinitions,
    invalidatedParameters: invalidated,
    signatureChanged: signatureBefore !== normalized.parameterSignature,
    targetId: toSafeString(describeResult.targetId),
    accountId: toSafeString(describeResult.accountId),
    accountName: toSafeString(describeResult.accountName),
    syncedAt: toSafeString(normalized.lastSyncedAt || normalized.updatedAt)
  }
}

export async function deleteProject(args = {}) {
  const projectId = toSafeString(args.projectId || args.id)
  if (!projectId) throw new Error('projectId required')

  const store = await readStore()
  const idx = store.projects.findIndex((item) => toSafeString(item?.id) === projectId)
  if (idx < 0) throw new Error(`project not found: ${projectId}`)

  store.projects.splice(idx, 1)
  store.deployProfiles = (store.deployProfiles || []).map((item) => (
    toSafeString(item?.projectId) === projectId
      ? { ...item, projectId: '', updatedAt: nowIso() }
      : item
  ))
  await writeStore(store)
  return {
    ok: true,
    projectId
  }
}

export async function matchProject(args = {}) {
  const context = toSafeString(args.context || args.query)
  if (!context) throw new Error('context required')
  const topK = Math.max(1, Math.min(Number(args.topK || 5), 20))

  const store = await readStore()
  const matches = store.projects
    .map((project) => ({
      project,
      score: scoreProject(project, context)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((item) => ({
      score: item.score,
      project: item.project
    }))

  return {
    ok: true,
    context,
    count: matches.length,
    matches
  }
}

export async function scanGitRepos(args = {}) {
  const workspacePath = toSafeString(args.workspacePath || args.path || process.cwd())
  const maxDepth = Math.max(1, Math.min(Number(args.maxDepth || 2), 4))
  const maxRepos = Math.max(1, Math.min(Number(args.maxRepos || 200), 1000))
  const scanned = await detectGitRepos({ workspacePath, maxDepth, maxRepos })

  return {
    ok: true,
    workspacePath: scanned.root,
    total: scanned.repos.length,
    repos: scanned.repos
  }
}

export async function importDevSettings(args = {}) {
  const store = await readStore()
  let devSettings = asObject(args.devSettings || args.settings)

  if (!Object.keys(devSettings).length) {
    const devSettingsPath = toSafeString(args.devSettingsPath)
    if (devSettingsPath) {
      const resolved = path.isAbsolute(devSettingsPath) ? devSettingsPath : path.resolve(process.cwd(), devSettingsPath)
      if (!fsSync.existsSync(resolved)) {
        throw new Error(`dev settings file not found: ${resolved}`)
      }
      const raw = await fs.readFile(resolved, 'utf-8')
      devSettings = asObject(JSON.parse(raw))
    }
  }

  const workspace = toSafeString(devSettings.workspace || args.workspacePath)
  if (!Object.keys(devSettings).length && workspace) {
    const candidate = path.join(workspace, '.project-manager-settings.json')
    if (fsSync.existsSync(candidate)) {
      const raw = await fs.readFile(candidate, 'utf-8')
      devSettings = asObject(JSON.parse(raw))
    }
  }

  if (!Object.keys(devSettings).length) {
    throw new Error('no dev settings provided')
  }

  const requirementsRoot = toSafeString(devSettings.requirementsRoot)
  const importedDirectoryHints = collectDirectoryHints(devSettings)
  if (importedDirectoryHints.length > 0) {
    store.commonDirectoryHints = uniqueArray([...(store.commonDirectoryHints || []), ...importedDirectoryHints])
  }
  if (workspace) {
    store.workspaceHints = uniqueArray([...(store.workspaceHints || []), workspace])
  }
  if (requirementsRoot) {
    store.requirementsHints = uniqueArray([...(store.requirementsHints || []), requirementsRoot])
  }

  let importedProjects = 0
  let updatedProjects = 0
  let importedJenkinsTargets = 0
  let updatedJenkinsTargets = 0
  let importedJenkinsAccounts = 0
  let updatedJenkinsAccounts = 0
  let importedDefaultJenkinsAccountId = ''

  const upsertProject = (projectInput) => {
    const incoming = asObject(projectInput)
    const localPath = toSafeString(incoming.localPath).toLowerCase()
    const repoUrl = toSafeString(incoming.repoUrl).toLowerCase()
    const name = toSafeString(incoming.name)
    const idx = store.projects.findIndex((item) => {
      const itemPath = toSafeString(item?.localPath).toLowerCase()
      const itemRepo = toSafeString(item?.repoUrl).toLowerCase()
      if (localPath && itemPath && localPath === itemPath) return true
      if (repoUrl && itemRepo && repoUrl === itemRepo) return true
      if (name && workspace && toSafeString(item?.name) === name && toSafeString(item?.localPath).startsWith(workspace)) return true
      return false
    })

    if (idx >= 0) {
      const existing = store.projects[idx]
      const merged = sanitizeProjectInput({
        ...existing,
        ...incoming,
        id: existing.id
      }, existing)
      store.projects.splice(idx, 1, merged)
      updatedProjects += 1
      return merged
    }

    const created = sanitizeProjectInput(incoming, null)
    store.projects.push(created)
    importedProjects += 1
    return created
  }

  let importedTargetId = ''
  const devJenkins = asObject(devSettings.jenkins)
  const devJenkinsUrl = normalizeBaseUrl(devJenkins.url)
  const devJenkinsUsername = toSafeString(devJenkins.username)
  const devJenkinsToken = String(devJenkins.password ?? devJenkins.token ?? '')
  if (devJenkinsUsername && devJenkinsToken) {
    const accountInput = {
      name: toSafeString(args.jenkinsAccountName || devJenkins.accountName || devJenkinsUsername),
      username: devJenkinsUsername,
      token: devJenkinsToken
    }
    const accountIdx = (store.jenkinsAccounts || []).findIndex((item) => (
      toSafeString(item?.username).toLowerCase() === accountInput.username.toLowerCase()
    ))

    if (accountIdx >= 0) {
      const existing = store.jenkinsAccounts[accountIdx]
      const merged = sanitizeJenkinsAccountInput({
        ...existing,
        ...accountInput,
        id: existing.id
      }, existing)
      store.jenkinsAccounts.splice(accountIdx, 1, merged)
      importedDefaultJenkinsAccountId = merged.id
      updatedJenkinsAccounts += 1
    } else {
      const created = sanitizeJenkinsAccountInput(accountInput, null)
      store.jenkinsAccounts.push(created)
      importedDefaultJenkinsAccountId = created.id
      importedJenkinsAccounts += 1
    }

    const shouldSetDefaultAccount = args.setDefaultJenkinsAccount == null
      ? !toSafeString(store.defaultJenkinsAccountId)
      : Boolean(args.setDefaultJenkinsAccount)
    if (shouldSetDefaultAccount && importedDefaultJenkinsAccountId) {
      store.defaultJenkinsAccountId = importedDefaultJenkinsAccountId
    }
  }

  if (devJenkinsUrl) {
    const importedSessionTemplateId = toSafeString(args.sessionTemplateId || '')
    const targetInput = {
      name: toSafeString(args.jenkinsName || 'dev-default'),
      baseUrl: devJenkinsUrl,
      sessionProfileId: '',
      sessionTemplateId: importedSessionTemplateId,
      username: devJenkinsUsername,
      token: devJenkinsToken,
      rememberAuth: Boolean(devJenkinsToken),
      defaultJobName: toSafeString(args.defaultJobName || ''),
      notes: importedSessionTemplateId
        ? 'Imported from dev settings (context template bound)'
        : 'Imported from dev settings (context template required)'
    }

    const idx = store.jenkinsTargets.findIndex((item) => (
      normalizeBaseUrl(item?.baseUrl) === targetInput.baseUrl
      && toSafeString(item?.username) === targetInput.username
    ))

    if (idx >= 0) {
      const existing = store.jenkinsTargets[idx]
      const merged = sanitizeJenkinsInput({
        ...existing,
        ...targetInput,
        id: existing.id
      }, existing)
      store.jenkinsTargets.splice(idx, 1, merged)
      importedTargetId = merged.id
      updatedJenkinsTargets += 1
    } else {
      const created = sanitizeJenkinsInput(targetInput, null)
      store.jenkinsTargets.push(created)
      importedTargetId = created.id
      importedJenkinsTargets += 1
    }
  }

  let configPath = ''
  let gitlabConfigImported = 0
  if (args.importGitlabConfig !== false) {
    const localConfigPath = toSafeString(devSettings.localConfigPath)
    const candidates = []
    if (localConfigPath) {
      candidates.push(path.isAbsolute(localConfigPath) ? localConfigPath : path.resolve(process.cwd(), localConfigPath))
    }
    if (workspace) {
      candidates.push(path.join(workspace, 'gitlab_config.json'))
    }

    const found = candidates.find((item) => item && fsSync.existsSync(item))
    if (found) {
      configPath = found
      try {
        const raw = await fs.readFile(found, 'utf-8')
        const parsed = asObject(JSON.parse(raw))
        const imported = parseGitlabConfigProjects(parsed, workspace)
        imported.forEach((item) => {
          const payload = {
            ...item,
            jenkinsTargetId: toSafeString(item.jenkinsTargetId || importedTargetId)
          }
          upsertProject(payload)
          gitlabConfigImported += 1
        })
      } catch (error) {
        throw new Error(`read gitlab config failed: ${error?.message || String(error)}`)
      }
    }
  }

  let scannedRepos = []
  let scannedAdded = 0
  if (workspace && args.scanWorkspace !== false) {
    const maxDepth = Math.max(1, Math.min(Number(args.maxDepth || 2), 4))
    const maxRepos = Math.max(1, Math.min(Number(args.maxRepos || 300), 1000))
    const scanned = await detectGitRepos({ workspacePath: workspace, maxDepth, maxRepos })
    scannedRepos = scanned.repos
    scanned.repos.forEach((repo) => {
      const beforeCount = importedProjects + updatedProjects
      upsertProject({
        name: toSafeString(repo?.name) || path.basename(toSafeString(repo?.path)),
        repoUrl: '',
        localPath: toSafeString(repo?.path),
        defaultBranch: 'main',
        keywords: [toSafeString(repo?.name)],
        jenkinsTargetId: importedTargetId || undefined,
        notes: 'Imported from workspace scan'
      })
      const afterCount = importedProjects + updatedProjects
      if (afterCount > beforeCount) scannedAdded += 1
    })
  }

  store.lastDevImportAt = nowIso()
  await writeStore(store)

  return {
    ok: true,
    workspace,
    requirementsRoot,
    importedTargetId,
    configPath,
    importedProjects,
    updatedProjects,
    importedJenkinsTargets,
    updatedJenkinsTargets,
    importedJenkinsAccounts,
    updatedJenkinsAccounts,
    defaultJenkinsAccountId: toSafeString(store.defaultJenkinsAccountId),
    gitlabConfigImported,
    scannedRepoCount: scannedRepos.length,
    scannedAdded,
    workspaceHints: uniqueArray(store.workspaceHints),
    requirementsHints: uniqueArray(store.requirementsHints),
    commonDirectoryHints: uniqueArray(store.commonDirectoryHints),
    importedDirectoryHintCount: importedDirectoryHints.length,
    importedDirectoryHints,
    importedAt: store.lastDevImportAt
  }
}

export async function runGit(args = {}) {
  const action = toSafeString(args.action || 'status').toLowerCase()
  const allowedActions = new Set([
    'status',
    'fetch',
    'pull',
    'checkout',
    'push',
    'branches',
    'merge',
    'worktrees',
    'remove-worktree',
    'prune-worktrees'
  ])
  if (!allowedActions.has(action)) {
    throw new Error(`unsupported git action: ${action}`)
  }

  const store = await readStore()
  const projectId = toSafeString(args.projectId)
  const project = projectId ? findProject(store, projectId) : null
  if (projectId && !project) throw new Error(`project not found: ${projectId}`)

  const targetPath = toSafeString(args.projectPath || project?.localPath)
  const cwd = await ensureGitRepo(targetPath)
  const branch = toSafeString(args.branch)
  const targetBranch = toSafeString(args.targetBranch)
  const remote = toSafeString(args.remote || 'origin')
  const pullBeforeMerge = args.pullBeforeMerge !== false
  const deleteBranch = args.deleteBranch === true
  const useWorktree = args.useWorktree === true
  const requestedWorktreePath = toSafeString(args.worktreePath)
  const timeoutMs = Math.max(1000, Math.min(Number(args.timeoutMs || 60000), MAX_TIMEOUT_MS))

  const gitRefExists = async (ref) => {
    if (!ref) return false
    try {
      await runGitCommand({
        args: ['show-ref', '--verify', '--quiet', ref],
        cwd,
        timeoutMs
      })
      return true
    } catch {
      return false
    }
  }

  const resolveExecutionPath = async (branchName) => {
    const normalizedBranch = toSafeString(branchName)
    if (!normalizedBranch) {
      throw new Error('branch required for worktree mode')
    }

    const worktrees = await listGitWorktrees({ cwd, timeoutMs })
    const existingForBranch = worktrees.find((item) => toSafeString(item?.branch) === normalizedBranch)
    const resolvedRequestedPath = requestedWorktreePath
      ? (path.isAbsolute(requestedWorktreePath) ? path.normalize(requestedWorktreePath) : path.resolve(cwd, requestedWorktreePath))
      : buildDefaultWorktreePath(cwd, normalizedBranch)

    if (existingForBranch?.path) {
      const existingPath = path.normalize(existingForBranch.path)
      if (requestedWorktreePath && existingPath !== resolvedRequestedPath) {
        throw new Error(`branch already checked out in another worktree: ${existingPath}`)
      }
      if (existingPath === cwd) {
        throw new Error(`branch already checked out in main worktree: ${normalizedBranch}`)
      }
      return {
        cwd: existingPath,
        path: existingPath,
        created: false,
        reused: true,
        branch: normalizedBranch
      }
    }

    const existingForPath = worktrees.find((item) => path.normalize(toSafeString(item?.path)) === resolvedRequestedPath)
    if (existingForPath?.path) {
      throw new Error(`worktree path already registered for branch: ${toSafeString(existingForPath.branch) || existingForPath.path}`)
    }
    if (fsSync.existsSync(resolvedRequestedPath)) {
      throw new Error(`worktree path already exists: ${resolvedRequestedPath}`)
    }

    await fs.mkdir(path.dirname(resolvedRequestedPath), { recursive: true })

    const localRef = `refs/heads/${normalizedBranch}`
    const remoteRef = remote ? `refs/remotes/${remote}/${normalizedBranch}` : ''
    let worktreeArgs = null
    if (await gitRefExists(localRef)) {
      worktreeArgs = ['worktree', 'add', resolvedRequestedPath, normalizedBranch]
    } else if (remoteRef && await gitRefExists(remoteRef)) {
      worktreeArgs = ['worktree', 'add', '-b', normalizedBranch, resolvedRequestedPath, `${remote}/${normalizedBranch}`]
    } else {
      throw new Error(`branch not found for worktree: ${normalizedBranch}`)
    }

    await runGitCommand({
      args: worktreeArgs,
      cwd,
      timeoutMs
    })

    return {
      cwd: resolvedRequestedPath,
      path: resolvedRequestedPath,
      created: true,
      reused: false,
      branch: normalizedBranch
    }
  }

  const checkoutBranch = async (name) => {
    const localRef = `refs/heads/${name}`
    const remoteRef = remote ? `refs/remotes/${remote}/${name}` : ''
    if (await gitRefExists(localRef)) {
      return await runGitCommand({
        args: ['checkout', name],
        cwd,
        timeoutMs
      })
    }
    if (remoteRef && await gitRefExists(remoteRef)) {
      return await runGitCommand({
        args: ['checkout', '-b', name, `${remote}/${name}`],
        cwd,
        timeoutMs
      })
    }
    return await runGitCommand({
      args: ['checkout', name],
      cwd,
      timeoutMs
    })
  }

  const resolveMergeSourceRef = async (name) => {
    const localRef = `refs/heads/${name}`
    const remoteRef = remote ? `refs/remotes/${remote}/${name}` : ''
    if (await gitRefExists(localRef)) return name
    if (remoteRef && await gitRefExists(remoteRef)) return `${remote}/${name}`
    return name
  }

  const buildWorktreeItems = async () => {
    const mainPath = path.normalize(cwd)
    return (await listGitWorktrees({ cwd, timeoutMs })).map((item) => ({
      path: toSafeString(item?.path),
      head: toSafeString(item?.head),
      branch: toSafeString(item?.branch),
      detached: Boolean(item?.detached),
      isMainWorktree: path.normalize(toSafeString(item?.path)) === mainPath
    }))
  }

  const resolveManagedWorktree = async () => {
    const requestedBranch = toSafeString(args.branch)
    if (!requestedWorktreePath && !requestedBranch) {
      throw new Error('worktreePath or branch required for remove-worktree')
    }
    const items = await buildWorktreeItems()
    const normalizedRequestedPath = requestedWorktreePath
      ? path.normalize(path.isAbsolute(requestedWorktreePath) ? requestedWorktreePath : path.resolve(cwd, requestedWorktreePath))
      : ''
    const matched = items.find((item) => {
      if (normalizedRequestedPath && path.normalize(toSafeString(item?.path)) === normalizedRequestedPath) return true
      if (requestedBranch && toSafeString(item?.branch) === requestedBranch) return true
      return false
    })
    if (!matched?.path) {
      throw new Error(`worktree not found: ${requestedWorktreePath || requestedBranch}`)
    }
    if (matched.isMainWorktree) {
      throw new Error(`cannot remove main worktree: ${matched.path}`)
    }
    return matched
  }

  let result = null
  let branches = []
  let worktrees = []
  let currentBranch = ''
  let executionPath = cwd
  let worktreePath = ''
  let worktreeBranch = ''
  let worktreeCreated = false
  let worktreeReused = false
  let removedWorktreePath = ''
  let removedWorktreeBranch = ''
  let branchDeleted = false
  let branchDeleteError = ''
  if (action === 'status') {
    result = await runGitCommand({
      args: ['status', '--short', '--branch'],
      cwd,
      timeoutMs
    })
  } else if (action === 'fetch') {
    result = await runGitCommand({
      args: ['fetch', remote],
      cwd,
      timeoutMs
    })
  } else if (action === 'pull') {
    if (useWorktree) {
      if (!branch) throw new Error('branch required for worktree pull')
      const worktreeContext = await resolveExecutionPath(branch)
      executionPath = worktreeContext.cwd
      worktreePath = worktreeContext.path
      worktreeBranch = worktreeContext.branch
      worktreeCreated = worktreeContext.created
      worktreeReused = worktreeContext.reused
    }
    result = await runGitCommand({
      args: branch ? ['pull', remote, branch] : ['pull'],
      cwd: executionPath,
      timeoutMs
    })
    currentBranch = branch || await resolveCurrentGitBranch({ cwd: executionPath, timeoutMs })
  } else if (action === 'checkout') {
    if (!branch) throw new Error('branch required for checkout')
    result = await checkoutBranch(branch)
    currentBranch = branch
  } else if (action === 'push') {
    result = await runGitCommand({
      args: branch ? ['push', remote, branch] : ['push'],
      cwd,
      timeoutMs
    })
  } else if (action === 'branches') {
    result = await runGitCommand({
      args: ['branch', '-a'],
      cwd,
      timeoutMs
    })
    currentBranch = await resolveCurrentGitBranch({ cwd, timeoutMs })
    branches = uniqueArray(
      String(result?.stdout || '')
        .split(/\r?\n/g)
        .map(normalizeGitBranchName)
        .filter(Boolean)
    )
  } else if (action === 'worktrees') {
    currentBranch = await resolveCurrentGitBranch({ cwd, timeoutMs })
    worktrees = await buildWorktreeItems()
    result = { ok: true, exitCode: 0, stdout: '', stderr: '', args: ['worktree', 'list', '--porcelain'], cwd }
  } else if (action === 'prune-worktrees') {
    result = await runGitCommand({
      args: ['worktree', 'prune'],
      cwd,
      timeoutMs
    })
    currentBranch = await resolveCurrentGitBranch({ cwd, timeoutMs })
    worktrees = await buildWorktreeItems()
  } else if (action === 'remove-worktree') {
    const managedWorktree = await resolveManagedWorktree()
    result = await runGitCommand({
      args: ['worktree', 'remove', managedWorktree.path],
      cwd,
      timeoutMs
    })
    removedWorktreePath = managedWorktree.path
    removedWorktreeBranch = managedWorktree.branch
    if (deleteBranch && removedWorktreeBranch) {
      try {
        await runGitCommand({
          args: ['branch', '-d', removedWorktreeBranch],
          cwd,
          timeoutMs
        })
        branchDeleted = true
      } catch (error) {
        branchDeleteError = toSafeString(error?.message || error)
      }
    }
    currentBranch = await resolveCurrentGitBranch({ cwd, timeoutMs })
    worktrees = await buildWorktreeItems()
  } else if (action === 'merge') {
    if (!branch) throw new Error('branch required for merge')
    if (!targetBranch) throw new Error('targetBranch required for merge')
    if (branch === targetBranch) throw new Error('branch and targetBranch cannot be the same for merge')

    if (useWorktree) {
      const worktreeContext = await resolveExecutionPath(targetBranch)
      executionPath = worktreeContext.cwd
      worktreePath = worktreeContext.path
      worktreeBranch = worktreeContext.branch
      worktreeCreated = worktreeContext.created
      worktreeReused = worktreeContext.reused
    } else {
      await checkoutBranch(targetBranch)
    }
    if (pullBeforeMerge) {
      await runGitCommand({
        args: ['pull', remote, targetBranch],
        cwd: executionPath,
        timeoutMs
      })
    }
    const mergeSourceRef = await resolveMergeSourceRef(branch)
    result = await runGitCommand({
      args: ['merge', mergeSourceRef],
      cwd: executionPath,
      timeoutMs
    })
    currentBranch = targetBranch
  }

  if (project) {
    const idx = store.projects.findIndex((item) => toSafeString(item?.id) === project.id)
    if (idx >= 0) {
      store.projects.splice(idx, 1, {
        ...store.projects[idx],
        lastUsedAt: nowIso(),
        lastGitActionAt: nowIso(),
        lastGitAction: action,
        updatedAt: nowIso()
      })
      await writeStore(store)
    }
  }

  return {
    ok: true,
    action,
    projectId: project?.id || '',
    projectPath: cwd,
    executionPath,
    branch: branch || undefined,
    targetBranch: targetBranch || undefined,
    pullBeforeMerge: action === 'merge' ? pullBeforeMerge : undefined,
    currentBranch: currentBranch || undefined,
    usedWorktree: useWorktree || undefined,
    worktreePath: worktreePath || undefined,
    worktreeBranch: worktreeBranch || undefined,
    worktreeCreated: useWorktree ? worktreeCreated : undefined,
    worktreeReused: useWorktree ? worktreeReused : undefined,
    deleteBranch: action === 'remove-worktree' ? deleteBranch : undefined,
    branchDeleted: action === 'remove-worktree' && deleteBranch ? branchDeleted : undefined,
    branchDeleteError: branchDeleteError || undefined,
    removedWorktreePath: removedWorktreePath || undefined,
    removedWorktreeBranch: removedWorktreeBranch || undefined,
    branches,
    worktrees,
    ...result
  }
}

export async function listJenkinsTargets(args = {}) {
  const store = await readStore()
  const query = toSafeString(args.query).toLowerCase()

  let targets = store.jenkinsTargets
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))

  if (query) {
    targets = targets.filter((item) => {
      const name = toSafeString(item?.name).toLowerCase()
      const url = toSafeString(item?.baseUrl).toLowerCase()
      const job = toSafeString(item?.defaultJobName).toLowerCase()
      const sessionTemplateId = toSafeString(item?.sessionTemplateId).toLowerCase()
      return (
        name.includes(query)
        || url.includes(query)
        || job.includes(query)
        || sessionTemplateId.includes(query)
      )
    })
  }

  return {
    ok: true,
    total: targets.length,
    targets: targets.map((item) => ({
      ...item,
      token: item?.rememberAuth ? String(item?.token || '') : '',
      hasToken: Boolean(item?.token),
      authMode: 'mywork'
    }))
  }
}

export async function listJenkinsAccounts(args = {}) {
  const store = await readStore()
  const query = toSafeString(args.query).toLowerCase()

  let accounts = (store.jenkinsAccounts || [])
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))

  if (query) {
    accounts = accounts.filter((item) => {
      const name = toSafeString(item?.name).toLowerCase()
      const username = toSafeString(item?.username).toLowerCase()
      return name.includes(query) || username.includes(query)
    })
  }

  return {
    ok: true,
    total: accounts.length,
    defaultJenkinsAccountId: toSafeString(store.defaultJenkinsAccountId),
    accounts: accounts.map((item) => ({
      ...item,
      token: String(item?.token || ''),
      hasToken: Boolean(item?.token),
      isDefault: toSafeString(item?.id) === toSafeString(store.defaultJenkinsAccountId)
    }))
  }
}

export async function saveJenkinsAccount(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args.id)
  const idx = rawId ? (store.jenkinsAccounts || []).findIndex((item) => toSafeString(item?.id) === rawId) : -1
  const existing = idx >= 0 ? store.jenkinsAccounts[idx] : null
  const normalized = sanitizeJenkinsAccountInput(args, existing)

  if (!normalized.name) throw new Error('jenkinsAccount.name required')
  if (!normalized.username) throw new Error('jenkinsAccount.username required')
  if (!normalized.token) throw new Error('jenkinsAccount.token required')

  if (idx >= 0) {
    store.jenkinsAccounts.splice(idx, 1, normalized)
  } else {
    store.jenkinsAccounts.push(normalized)
  }

  const setAsDefault = args.setAsDefault == null ? !toSafeString(store.defaultJenkinsAccountId) : Boolean(args.setAsDefault)
  if (setAsDefault) {
    store.defaultJenkinsAccountId = normalized.id
  }
  if (!toSafeString(store.defaultJenkinsAccountId) && store.jenkinsAccounts.length > 0) {
    store.defaultJenkinsAccountId = toSafeString(store.jenkinsAccounts[0]?.id)
  }

  await writeStore(store)
  return {
    ok: true,
    defaultJenkinsAccountId: toSafeString(store.defaultJenkinsAccountId),
    account: {
      ...normalized,
      hasToken: Boolean(normalized.token),
      isDefault: normalized.id === toSafeString(store.defaultJenkinsAccountId)
    }
  }
}

export async function deleteJenkinsAccount(args = {}) {
  const accountId = toSafeString(args.accountId || args.id)
  if (!accountId) throw new Error('accountId required')

  const store = await readStore()
  const idx = (store.jenkinsAccounts || []).findIndex((item) => toSafeString(item?.id) === accountId)
  if (idx < 0) throw new Error(`jenkins account not found: ${accountId}`)

  store.jenkinsAccounts.splice(idx, 1)
  if (toSafeString(store.defaultJenkinsAccountId) === accountId) {
    store.defaultJenkinsAccountId = toSafeString(store.jenkinsAccounts[0]?.id)
  }
  store.deployProfiles = (store.deployProfiles || []).map((item) => (
    toSafeString(item?.jenkinsAccountId) === accountId
      ? { ...item, jenkinsAccountId: '', updatedAt: nowIso() }
      : item
  ))

  await writeStore(store)
  return {
    ok: true,
    accountId,
    defaultJenkinsAccountId: toSafeString(store.defaultJenkinsAccountId)
  }
}

export async function setDefaultJenkinsAccount(args = {}) {
  const accountId = toSafeString(args.accountId || args.id)
  if (!accountId) throw new Error('accountId required')

  const store = await readStore()
  const account = findJenkinsAccount(store, accountId)
  if (!account) throw new Error(`jenkins account not found: ${accountId}`)

  store.defaultJenkinsAccountId = accountId
  await writeStore(store)
  return {
    ok: true,
    defaultJenkinsAccountId: accountId
  }
}

export async function saveJenkinsTarget(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args.id)
  const idx = rawId ? store.jenkinsTargets.findIndex((item) => toSafeString(item?.id) === rawId) : -1
  const existing = idx >= 0 ? store.jenkinsTargets[idx] : null
  const sessionTemplateId = toSafeString(args.sessionTemplateId || existing?.sessionTemplateId)
  if (!sessionTemplateId) {
    throw new Error('target.sessionTemplateId required')
  }

  const resolved = await resolveJenkinsSessionContext(sessionTemplateId, { requireState: false })
  const normalized = sanitizeJenkinsInput({
    ...args,
    sessionProfileId: resolved.profileId,
    sessionTemplateId: resolved.templateId,
    baseUrl: resolved.baseUrl,
    username: '',
    token: '',
    rememberAuth: false
  }, existing)

  if (!normalized.name) throw new Error('target.name required')
  if (!normalized.baseUrl) throw new Error('target.baseUrl required (derived from context template session)')

  if (idx >= 0) {
    store.jenkinsTargets.splice(idx, 1, normalized)
  } else {
    store.jenkinsTargets.push(normalized)
  }

  await writeStore(store)
  return {
    ok: true,
    target: {
      ...normalized,
      hasToken: Boolean(normalized.token)
    }
  }
}

export async function deleteJenkinsTarget(args = {}) {
  const targetId = toSafeString(args.targetId || args.id)
  if (!targetId) throw new Error('targetId required')

  const store = await readStore()
  const idx = store.jenkinsTargets.findIndex((item) => toSafeString(item?.id) === targetId)
  if (idx < 0) throw new Error(`jenkins target not found: ${targetId}`)

  store.jenkinsTargets.splice(idx, 1)
  store.projects = store.projects.map((item) => (
    toSafeString(item?.jenkinsTargetId) === targetId
      ? { ...item, jenkinsTargetId: '', updatedAt: nowIso() }
      : item
  ))
  store.deployProfiles = (store.deployProfiles || []).map((item) => (
    toSafeString(item?.jenkinsTargetId) === targetId
      ? { ...item, jenkinsTargetId: '', updatedAt: nowIso() }
      : item
  ))
  await writeStore(store)
  return {
    ok: true,
    targetId
  }
}

const resolveJenkinsTarget = async (args = {}) => {
  const store = await readStore()
  const targetId = toSafeString(args.targetId)
  const explicitBaseUrl = normalizeBaseUrl(args.baseUrl)
  const target = targetId
    ? findJenkinsTarget(store, targetId)
    : findJenkinsTargetByBaseUrl(store, explicitBaseUrl)
  if (targetId && !target) throw new Error(`jenkins target not found: ${targetId}`)

  const accountId = toSafeString(args.jenkinsAccountId || args.accountId || store.defaultJenkinsAccountId)
  const account = accountId ? findJenkinsAccount(store, accountId) : null
  if (accountId && !account) throw new Error(`jenkins account not found: ${accountId}`)
  const username = toSafeString(args.username || account?.username || target?.username)
  const token = String(args.token ?? account?.token ?? target?.token ?? '')
  const basicAuthHeader = username && token
    ? `Basic ${Buffer.from(`${username}:${token}`).toString('base64')}`
    : ''

  const inferredSessionTemplateId = (!toSafeString(args.sessionTemplateId) && !toSafeString(target?.sessionTemplateId) && explicitBaseUrl)
    ? await inferSessionTemplateIdFromBaseUrl(explicitBaseUrl)
    : ''
  const sessionTemplateId = toSafeString(args.sessionTemplateId || target?.sessionTemplateId || inferredSessionTemplateId)
  const defaultJobName = toSafeString(args.jobName || target?.defaultJobName)
  const resolvedBaseUrl = normalizeBaseUrl(explicitBaseUrl || target?.baseUrl)
  const buildDirectTargetResolution = ({ retainedSessionTemplateId = '' } = {}) => {
    if (!resolvedBaseUrl) throw new Error('jenkins baseUrl required')
    if (!defaultJobName) throw new Error('jenkins jobName required')
    if (!basicAuthHeader) {
      throw new Error('jenkins account required for direct URL mode')
    }
    return {
      store,
      target,
      baseUrl: resolvedBaseUrl,
      sessionContext: null,
      sessionProfileId: '',
      sessionTemplateId: toSafeString(retainedSessionTemplateId),
      cookieHeader: '',
      basicAuthHeader,
      accountId: toSafeString(account?.id || ''),
      accountName: toSafeString(account?.name || ''),
      jobName: defaultJobName
    }
  }

  if (!sessionTemplateId) {
    return buildDirectTargetResolution()
  }

  let sessionContext = null
  try {
    sessionContext = await resolveJenkinsSessionContext(sessionTemplateId, { requireState: !basicAuthHeader })
  } catch (error) {
    if (!basicAuthHeader || !resolvedBaseUrl) {
      throw error
    }
    return buildDirectTargetResolution({ retainedSessionTemplateId: sessionTemplateId })
  }
  const baseUrl = normalizeBaseUrl(resolvedBaseUrl || sessionContext.baseUrl)

  if (!baseUrl) throw new Error('jenkins baseUrl required')
  if (!defaultJobName) throw new Error('jenkins jobName required')

  return {
    store,
    target,
    baseUrl,
    sessionContext,
    sessionProfileId: sessionContext.profileId,
    sessionTemplateId: sessionContext.templateId,
    cookieHeader: sessionContext.cookieHeader,
    basicAuthHeader,
    accountId: toSafeString(account?.id || ''),
    accountName: toSafeString(account?.name || ''),
    jobName: defaultJobName
  }
}

export async function triggerJenkinsBuild(args = {}) {
  try {
    const timeoutMs = Math.max(1000, Math.min(Number(args.timeoutMs || 45000), MAX_TIMEOUT_MS))
    const params = asObject(args.params)
    const useParams = Object.keys(params).length > 0

    const resolved = await resolveJenkinsTarget(args)
    const { store, target, baseUrl, jobName, cookieHeader, basicAuthHeader, accountId, accountName } = resolved
    const jobPath = jobPathFromName(jobName)
    if (!jobPath) throw new Error('invalid jobName')

    const { status, queueLocation, endpoint } = await withJenkinsRequestClient(resolved, timeoutMs, async (client) => {
      const crumbPath = toSafeString(args.crumbPath || '/crumbIssuer/api/json')
      const headers = {}
      if (client.mode === 'fetch' && cookieHeader) headers.Cookie = cookieHeader
      if (basicAuthHeader) headers.Authorization = basicAuthHeader

      if (crumbPath) {
        const crumbUrl = `${baseUrl}${crumbPath.startsWith('/') ? crumbPath : `/${crumbPath}`}`
        try {
          const { response, body } = await client.getJson(crumbUrl, 'jenkins-crumb', headers)
          if (getResponseOk(response) && body && typeof body === 'object' && body.crumb && body.crumbRequestField) {
            headers[String(body.crumbRequestField)] = String(body.crumb)
          }
        } catch {
          // Jenkins may not enable CSRF crumb API.
        }
      }

      const endpoint = useParams ? `${jobPath}/buildWithParameters` : `${jobPath}/build`
      const buildUrl = `${baseUrl}${endpoint}`
      const { response, text } = await client.postForm(buildUrl, 'jenkins-build', params, headers)
      const status = getResponseStatus(response)
      const queueLocation = getResponseHeader(response, 'location')
      const ok = status === 200 || status === 201 || status === 202 || status === 302
      if (!ok) {
        throw new Error(`trigger build failed: HTTP ${status} ${String(text).slice(0, 180)}`)
      }
      return { status, queueLocation, endpoint }
    })

    if (target) {
      const idx = store.jenkinsTargets.findIndex((item) => toSafeString(item?.id) === target.id)
      if (idx >= 0) {
        store.jenkinsTargets.splice(idx, 1, {
          ...store.jenkinsTargets[idx],
          lastTriggeredAt: nowIso(),
          lastBuildUrl: queueLocation || `${baseUrl}${jobPath}`,
          updatedAt: nowIso()
        })
        await writeStore(store)
      }
    }

    return {
      ok: true,
      targetId: target?.id || '',
      baseUrl,
      jobName,
      endpoint,
      status,
      queueLocation,
      accountId,
      accountName,
      triggeredAt: nowIso()
    }
  } catch (error) {
    rethrowJenkinsUserError(error)
  }
}

export async function triggerDeployProfile(args = {}) {
  const store = await readStore()
  const profileId = toSafeString(args.profileId || args.id)
  if (!profileId) throw new Error('profileId required')

  const profile = findDeployProfile(store, profileId)
  if (!profile) throw new Error(`deploy profile not found: ${profileId}`)

  const overrideParams = normalizeDeployParameterValues(args.parameterValues ?? args.params)
  const hasExplicitOverrideParams = Object.prototype.hasOwnProperty.call(args, 'parameterValues')
    || Object.prototype.hasOwnProperty.call(args, 'params')
  const params = Object.keys(overrideParams).length > 0
    ? overrideParams
    : normalizeDeployParameterValues(profile.parameterValues)
  const payload = {
    ...(toSafeString(args.targetId || profile.jenkinsTargetId) ? { targetId: toSafeString(args.targetId || profile.jenkinsTargetId) } : {}),
    ...(normalizeBaseUrl(args.baseUrl || profile.baseUrl) ? { baseUrl: normalizeBaseUrl(args.baseUrl || profile.baseUrl) } : {}),
    ...(toSafeString(args.sessionTemplateId || profile.sessionTemplateId) ? { sessionTemplateId: toSafeString(args.sessionTemplateId || profile.sessionTemplateId) } : {}),
    jobName: toSafeString(args.jobName || profile.jobName),
    jenkinsAccountId: toSafeString(args.jenkinsAccountId || profile.jenkinsAccountId),
    params,
    timeoutMs: Math.max(1000, Math.min(Number(args.timeoutMs || profile.timeoutMs || 45000), MAX_TIMEOUT_MS))
  }

  const result = await triggerJenkinsBuild(payload)
  const nextStore = await readStore()
  const nextIdx = (nextStore.deployProfiles || []).findIndex((item) => toSafeString(item?.id) === profileId)
  if (nextIdx >= 0) {
    const currentProfile = nextStore.deployProfiles[nextIdx]
    nextStore.deployProfiles.splice(nextIdx, 1, {
      ...currentProfile,
      ...(hasExplicitOverrideParams ? {
        lastOverrideValues: params,
        lastOverrideAt: nowIso()
      } : {}),
      lastDeployedAt: nowIso(),
      updatedAt: nowIso()
    })
    await writeStore(nextStore)
  }

  return {
    ...result,
    profileId,
    profileName: toSafeString(profile.name),
    projectId: toSafeString(profile.projectId)
  }
}

export async function describeJenkinsJob(args = {}) {
  try {
    const timeoutMs = Math.max(1000, Math.min(Number(args.timeoutMs || 45000), MAX_TIMEOUT_MS))
    const includeRaw = Boolean(args.includeRaw)
    const defaultTree = 'name,fullName,url,buildable,inQueue,nextBuildNumber,lastBuild[number,url,result,building],property[parameterDefinitions[*]],actions[parameterDefinitions[*]]'
    const tree = toSafeString(args.tree || defaultTree)

    const resolved = await resolveJenkinsTarget(args)
    const { target, baseUrl, jobName, cookieHeader, basicAuthHeader, accountId, accountName } = resolved
    const jobPath = jobPathFromName(jobName)
    if (!jobPath) throw new Error('invalid jobName')

    const query = tree ? `?tree=${encodeURIComponent(tree)}` : ''
    const jobApiUrl = `${baseUrl}${jobPath}/api/json${query}`
    const { body } = await withJenkinsRequestClient(resolved, timeoutMs, async (client) => {
      const headers = {}
      if (client.mode === 'fetch' && cookieHeader) headers.Cookie = cookieHeader
      if (basicAuthHeader) headers.Authorization = basicAuthHeader
      const { response, body, text } = await client.getJson(jobApiUrl, 'jenkins-job-describe', headers)
      if (!getResponseOk(response)) {
        throw new Error(`query job failed: HTTP ${getResponseStatus(response)} ${String(text).slice(0, 180)}`)
      }
      return { body }
    })

    const job = asObject(body)
    const parameters = collectJenkinsParameterDefinitions(job)
    const result = {
      ok: true,
      targetId: target?.id || '',
      accountId,
      accountName,
      baseUrl,
      jobName,
      job: {
        name: toSafeString(job.name || job.fullName || jobName),
        fullName: toSafeString(job.fullName || job.name || jobName),
        url: resolveJenkinsResourceUrl(baseUrl, job.url),
        buildable: typeof job.buildable === 'boolean' ? job.buildable : Boolean(job.buildable),
        inQueue: typeof job.inQueue === 'boolean' ? job.inQueue : Boolean(job.inQueue),
        nextBuildNumber: Number.isFinite(Number(job.nextBuildNumber)) ? Number(job.nextBuildNumber) : null,
        lastBuild: normalizeJenkinsBuildRef(baseUrl, job.lastBuild)
      },
      parameterCount: parameters.length,
      parameters
    }
    if (includeRaw) {
      result.raw = job
    }
    return result
  } catch (error) {
    rethrowJenkinsUserError(error)
  }
}

const resolveJenkinsBuildApiUrl = ({ baseUrl, jobPath, buildSelector, buildUrl, buildNumber }) => {
  const resolvedBuildUrl = resolveJenkinsResourceUrl(baseUrl, buildUrl)
  if (resolvedBuildUrl) {
    return `${resolvedBuildUrl.replace(/\/+$/g, '')}/api/json`
  }
  if (Number.isFinite(Number(buildNumber)) && Number(buildNumber) > 0) {
    return `${baseUrl}${jobPath}/${Number(buildNumber)}/api/json`
  }
  const selector = toSafeString(buildSelector || 'lastBuild') || 'lastBuild'
  return `${baseUrl}${jobPath}/${selector}/api/json`
}

const fetchJenkinsBuildPayload = async (resolved, args = {}, timeoutMs = 45000) => {
  const { baseUrl, jobName, cookieHeader, basicAuthHeader } = resolved
  const jobPath = jobPathFromName(jobName)
  if (!jobPath) throw new Error('invalid jobName')
  const buildApiUrl = resolveJenkinsBuildApiUrl({
    baseUrl,
    jobPath,
    buildSelector: args.buildSelector,
    buildUrl: args.buildUrl,
    buildNumber: args.buildNumber
  })
  const { body } = await withJenkinsRequestClient(resolved, timeoutMs, async (client) => {
    const headers = {}
    if (client.mode === 'fetch' && cookieHeader) headers.Cookie = cookieHeader
    if (basicAuthHeader) headers.Authorization = basicAuthHeader
    const { response, body, text } = await client.getJson(buildApiUrl, 'jenkins-build-status', headers)
    if (!getResponseOk(response)) {
      throw new Error(`query build failed: HTTP ${getResponseStatus(response)} ${String(text).slice(0, 180)}`)
    }
    return { body }
  })
  return normalizeJenkinsBuildPayload(baseUrl, body)
}

export async function getJenkinsBuild(args = {}) {
  try {
    const timeoutMs = Math.max(1000, Math.min(Number(args.timeoutMs || 45000), MAX_TIMEOUT_MS))
    const buildSelector = toSafeString(args.buildSelector || 'lastBuild')

    const resolved = await resolveJenkinsTarget(args)
    const { target, baseUrl, jobName, accountId, accountName } = resolved
    const build = await fetchJenkinsBuildPayload(resolved, { buildSelector }, timeoutMs)

    return {
      ok: true,
      targetId: target?.id || '',
      accountId,
      accountName,
      baseUrl,
      jobName,
      buildSelector,
      build
    }
  } catch (error) {
    rethrowJenkinsUserError(error)
  }
}

export async function getJenkinsBuildProgress(args = {}) {
  try {
    const timeoutMs = Math.max(1000, Math.min(Number(args.timeoutMs || 45000), MAX_TIMEOUT_MS))
    const includeConsole = args.includeConsole !== false
    const maxConsoleChars = Math.max(1000, Math.min(Number(args.maxConsoleChars || 12000), 200000))
    const queueLocationInput = toSafeString(args.queueLocation)
    const buildUrlInput = toSafeString(args.buildUrl)
    const buildNumberInput = Number(args.buildNumber || 0)

    const resolved = await resolveJenkinsTarget(args)
    const { target, baseUrl, jobName, cookieHeader, basicAuthHeader, accountId, accountName } = resolved
    const jobPath = jobPathFromName(jobName)
    if (!jobPath) throw new Error('invalid jobName')

    const queueUrl = resolveJenkinsResourceUrl(baseUrl, queueLocationInput)
    let buildUrl = resolveJenkinsResourceUrl(baseUrl, buildUrlInput)
    let buildNumber = Number.isFinite(buildNumberInput) && buildNumberInput > 0 ? buildNumberInput : null

    const result = {
      ok: true,
      targetId: target?.id || '',
      accountId,
      accountName,
      baseUrl,
      jobName,
      queueLocation: queueUrl,
      phase: 'unknown',
      status: 'unknown',
      queue: null,
      build: null,
      console: {
        text: '',
        truncated: false,
        totalChars: 0,
        url: ''
      }
    }

    await withJenkinsRequestClient(resolved, timeoutMs, async (client) => {
      const headers = {}
      if (client.mode === 'fetch' && cookieHeader) headers.Cookie = cookieHeader
      if (basicAuthHeader) headers.Authorization = basicAuthHeader

      if (queueUrl) {
        const queueApiUrl = `${queueUrl.replace(/\/+$/g, '')}/api/json`
        const { response, body, text } = await client.getJson(queueApiUrl, 'jenkins-queue-item', headers)
        const queueStatus = getResponseStatus(response)
        if (queueStatus !== 404) {
          if (!getResponseOk(response)) {
            throw new Error(`query queue failed: HTTP ${queueStatus} ${String(text).slice(0, 180)}`)
          }
          const queue = asObject(body)
          result.queue = {
            id: Number.isFinite(Number(queue.id)) ? Number(queue.id) : null,
            blocked: Boolean(queue.blocked),
            buildable: Boolean(queue.buildable),
            cancelled: Boolean(queue.cancelled),
            stuck: Boolean(queue.stuck),
            why: toSafeString(queue.why),
            taskName: toSafeString(queue?.task?.name),
            taskUrl: resolveJenkinsResourceUrl(baseUrl, queue?.task?.url),
            queuedAt: Number.isFinite(Number(queue.inQueueSince)) ? Number(queue.inQueueSince) : null
          }
          const executable = asObject(queue.executable)
          const executableUrl = resolveJenkinsResourceUrl(baseUrl, executable.url)
          if (executableUrl) buildUrl = executableUrl
          if (Number.isFinite(Number(executable.number)) && Number(executable.number) > 0) {
            buildNumber = Number(executable.number)
          }
          if (result.queue.cancelled) {
            result.phase = 'finished'
            result.status = 'canceled'
            return
          }
          if (!buildUrl && !buildNumber) {
            result.phase = 'queue'
            result.status = 'queued'
            return
          }
        }
      }

      if (!buildUrl && buildNumber) {
        buildUrl = `${normalizeBaseUrl(baseUrl)}${jobPath}/${buildNumber}/`
      }
      if (!buildUrl) {
        result.phase = 'queue'
        result.status = 'queued'
        return
      }

      const normalizedBuildUrl = `${buildUrl.replace(/\/+$/g, '')}/`
      const buildApiUrl = `${normalizedBuildUrl}api/json`
      const { response, body, text } = await client.getJson(buildApiUrl, 'jenkins-build-progress', headers)
      if (!getResponseOk(response)) {
        throw new Error(`query build failed: HTTP ${getResponseStatus(response)} ${String(text).slice(0, 180)}`)
      }
      const build = normalizeJenkinsBuildPayload(baseUrl, body)
      const buildResult = toSafeString(build.result).toUpperCase()
      const building = Boolean(build.building)
      const derivedBuildNumber = Number.isFinite(Number(build.number)) ? Number(build.number) : buildNumber
      buildNumber = derivedBuildNumber
      result.build = {
        number: derivedBuildNumber,
        url: resolveJenkinsResourceUrl(baseUrl, build.url || normalizedBuildUrl),
        displayName: toSafeString(build.fullDisplayName || build.displayName),
        result: buildResult,
        building,
        duration: Number.isFinite(Number(build.duration)) ? Number(build.duration) : null,
        estimatedDuration: Number.isFinite(Number(build.estimatedDuration)) ? Number(build.estimatedDuration) : null,
        timestamp: Number.isFinite(Number(build.timestamp)) ? Number(build.timestamp) : null,
        description: toSafeString(build.description),
        artifacts: Array.isArray(build.artifacts) ? build.artifacts : [],
        artifactCount: Number.isFinite(Number(build.artifactCount))
          ? Number(build.artifactCount)
          : Number(Array.isArray(build.artifacts) ? build.artifacts.length : 0)
      }
      result.phase = building ? 'build' : 'finished'
      if (building) {
        result.status = 'running'
      } else if (buildResult === 'SUCCESS') {
        result.status = 'succeeded'
      } else if (buildResult === 'ABORTED') {
        result.status = 'canceled'
      } else if (buildResult) {
        result.status = 'failed'
      } else {
        result.status = 'unknown'
      }

      if (includeConsole) {
        const consoleUrl = `${normalizedBuildUrl}consoleText`
        const { response: consoleResponse, text: consoleText } = await client.getText(consoleUrl, 'jenkins-build-console', headers)
        if (getResponseOk(consoleResponse)) {
          result.console = {
            ...trimConsoleOutput(consoleText, maxConsoleChars),
            url: consoleUrl
          }
        } else {
          result.console = {
            text: '',
            truncated: false,
            totalChars: 0,
            url: consoleUrl
          }
        }
      }
    })

    return result
  } catch (error) {
    rethrowJenkinsUserError(error)
  }
}

const resolveArtifactDownloadRootDir = ({ store, profile, outputDir }) => {
  const requested = toSafeString(outputDir || profile?.artifactDownload?.outputDir)
  const project = findProject(store, profile?.projectId)
  if (!requested) {
    const profileSegment = toArtifactPathSegment(profile?.name || profile?.id, 'deploy')
    return project?.localPath
      ? path.join(project.localPath, 'artifacts', 'jenkins', profileSegment)
      : path.join(dataRoot, 'downloads', 'jenkins', profileSegment)
  }
  if (path.isAbsolute(requested)) {
    return path.normalize(requested)
  }
  const normalized = path.normalize(requested).replace(/^([/\\])+/, '')
  if (normalized === '..' || normalized.startsWith(`..${path.sep}`)) {
    throw new Error('artifact download outputDir cannot include ".."')
  }
  const baseRoot = project?.localPath
    ? path.resolve(project.localPath)
    : path.join(dataRoot, 'downloads')
  return path.join(baseRoot, normalized)
}

const buildArtifactDownloadDir = ({ store, profile, build, outputDir }) => {
  const rootDir = resolveArtifactDownloadRootDir({ store, profile, outputDir })
  const buildSegment = Number.isFinite(Number(build?.number)) && Number(build.number) > 0
    ? `build-${Number(build.number)}`
    : `build-${Date.now()}`
  return path.join(rootDir, toArtifactPathSegment(buildSegment, 'build'))
}

const renderArtifactDownloadTemplate = (template, context = {}) => {
  const raw = toSafeString(template)
  if (!raw) {
    throw new Error('artifact download pathTemplate required')
  }
  const rendered = raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (token, key) => {
    if (!Object.prototype.hasOwnProperty.call(context, key)) return token
    return toSafeString(context[key])
  })
  if (/\{[a-zA-Z0-9_]+\}/.test(rendered)) {
    throw new Error(`artifact download pathTemplate has unresolved placeholders: ${rendered}`)
  }
  return rendered
}

const resolveJenkinsPathArtifactUrl = ({ artifactDownload, baseUrl, build, jobName }) => {
  const buildUrl = toSafeString(build?.url)
  const rendered = renderArtifactDownloadTemplate(artifactDownload?.pathTemplate, {
    baseUrl: normalizeBaseUrl(baseUrl),
    buildUrl,
    buildNumber: Number.isFinite(Number(build?.number)) ? String(Number(build.number)) : '',
    jobName: toSafeString(jobName)
  }).trim()

  if (/^https?:\/\//i.test(rendered)) {
    return resolveJenkinsResourceUrl(baseUrl, rendered)
  }

  if (!buildUrl) {
    throw new Error('artifact download buildUrl required')
  }

  const normalizedPath = rendered.replace(/\\/g, '/')
  const relativeSegments = normalizedPath
    .replace(/^\.?\/*/, '')
    .split('/')
    .map((segment) => toSafeString(segment))
    .filter(Boolean)

  if (!relativeSegments.length || relativeSegments.some((segment) => segment === '..')) {
    throw new Error(`artifact download pathTemplate cannot include "..": ${rendered}`)
  }

  return resolveJenkinsResourceUrl(buildUrl, relativeSegments.join('/'))
}

const downloadJenkinsArchivedArtifacts = async ({ resolved, store, profile, build, artifactDownload, timeoutMs }) => {
  const artifacts = Array.isArray(build?.artifacts) ? build.artifacts : []
  if (!artifacts.length) {
    throw new Error('current build has no artifacts')
  }

  const { cookieHeader, basicAuthHeader } = resolved
  const downloadDir = buildArtifactDownloadDir({
    store,
    profile,
    build,
    outputDir: artifactDownload.outputDir
  })
  await fs.mkdir(downloadDir, { recursive: true })

  const downloadedFiles = []
  await withJenkinsRequestClient(resolved, timeoutMs, async (client) => {
    const headers = {}
    if (client.mode === 'fetch' && cookieHeader) headers.Cookie = cookieHeader
    if (basicAuthHeader) headers.Authorization = basicAuthHeader
    for (const artifact of artifacts) {
      const relativeSegments = toSafeString(artifact.relativePath)
        .replace(/\\/g, '/')
        .split('/')
        .map((segment) => toSafeString(segment))
        .filter(Boolean)
      if (!relativeSegments.length || relativeSegments.some((segment) => segment === '..')) {
        throw new Error(`download artifact failed: invalid relativePath ${toSafeString(artifact.relativePath)}`)
      }
      const targetPath = path.join(downloadDir, ...relativeSegments)
      await fs.mkdir(path.dirname(targetPath), { recursive: true })
      const { response, buffer } = await client.getBuffer(artifact.url, `jenkins-artifact:${artifact.relativePath}`, headers)
      if (!getResponseOk(response)) {
        throw new Error(`download artifact failed: HTTP ${getResponseStatus(response)} ${artifact.relativePath}`)
      }
      await fs.writeFile(targetPath, buffer)
      const stat = await fs.stat(targetPath)
      downloadedFiles.push({
        ...artifact,
        localPath: targetPath,
        sizeBytes: Number(stat.size || 0)
      })
    }
  })

  return {
    artifactCount: artifacts.length,
    downloadDir,
    files: downloadedFiles
  }
}

const downloadJenkinsPathFileArtifact = async ({ resolved, store, profile, build, artifactDownload, timeoutMs }) => {
  const { baseUrl, cookieHeader, basicAuthHeader, jobName } = resolved
  const artifactUrl = resolveJenkinsPathArtifactUrl({
    artifactDownload,
    baseUrl,
    build,
    jobName
  })
  const parsed = parseUrlSafe(artifactUrl)
  const artifactFileName = toArtifactPathSegment(path.basename(toSafeString(parsed?.pathname || artifactUrl)), 'artifact.bin')
  const downloadDir = buildArtifactDownloadDir({
    store,
    profile,
    build,
    outputDir: artifactDownload.outputDir
  })
  await fs.mkdir(downloadDir, { recursive: true })
  const targetPath = path.join(downloadDir, artifactFileName)

  await withJenkinsRequestClient(resolved, timeoutMs, async (client) => {
    const headers = {}
    if (client.mode === 'fetch' && cookieHeader) headers.Cookie = cookieHeader
    if (basicAuthHeader) headers.Authorization = basicAuthHeader
    const { response, buffer } = await client.getBuffer(artifactUrl, `jenkins-path-artifact:${artifactFileName}`, headers)
    if (!getResponseOk(response)) {
      throw new Error(`download artifact failed: HTTP ${getResponseStatus(response)} ${artifactFileName}`)
    }
    await fs.writeFile(targetPath, buffer)
  })

  const stat = await fs.stat(targetPath)
  return {
    artifactCount: 1,
    downloadDir,
    files: [{
      fileName: artifactFileName,
      relativePath: artifactFileName,
      displayPath: toSafeString(artifactDownload.pathTemplate || artifactUrl),
      url: artifactUrl,
      localPath: targetPath,
      sizeBytes: Number(stat.size || 0)
    }]
  }
}

export async function downloadJenkinsArtifacts(args = {}) {
  try {
    const timeoutMs = Math.max(1000, Math.min(Number(args.timeoutMs || 45000), MAX_TIMEOUT_MS))
    const store = await readStore()
    const profileId = toSafeString(args.profileId || args.id)
    const profile = profileId ? findDeployProfile(store, profileId) : null
    if (profileId && !profile) {
      throw new Error(`deploy profile not found: ${profileId}`)
    }
    const artifactDownload = normalizeArtifactDownloadConfig({
      type: args.artifactDownloadType || args.downloadType || args.artifactType || profile?.artifactDownload?.type,
      mode: args.mode || profile?.artifactDownload?.mode,
      outputDir: args.outputDir || profile?.artifactDownload?.outputDir,
      pathTemplate: args.pathTemplate || args.urlTemplate || profile?.artifactDownload?.pathTemplate
    })
    if (artifactDownload.type !== 'jenkinsArchive' && artifactDownload.type !== 'jenkinsPathFile') {
      throw new Error(`artifact download type not supported: ${artifactDownload.type}`)
    }

    const resolved = await resolveJenkinsTarget({
      ...(toSafeString(args.targetId || profile?.jenkinsTargetId) ? { targetId: toSafeString(args.targetId || profile?.jenkinsTargetId) } : {}),
      ...(normalizeBaseUrl(args.baseUrl || profile?.baseUrl) ? { baseUrl: normalizeBaseUrl(args.baseUrl || profile?.baseUrl) } : {}),
      ...(toSafeString(args.sessionTemplateId || profile?.sessionTemplateId) ? { sessionTemplateId: toSafeString(args.sessionTemplateId || profile?.sessionTemplateId) } : {}),
      ...(toSafeString(args.jenkinsAccountId || profile?.jenkinsAccountId) ? { jenkinsAccountId: toSafeString(args.jenkinsAccountId || profile?.jenkinsAccountId) } : {}),
      jobName: toSafeString(args.jobName || profile?.jobName),
      timeoutMs
    })
    const build = await fetchJenkinsBuildPayload(resolved, {
      buildUrl: toSafeString(args.buildUrl),
      buildNumber: Number(args.buildNumber || 0),
      buildSelector: toSafeString(args.buildSelector || profile?.buildSelector || 'lastBuild') || 'lastBuild'
    }, timeoutMs)
    const { baseUrl, target, accountId, accountName, jobName } = resolved
    const downloadResult = artifactDownload.type === 'jenkinsArchive'
      ? await downloadJenkinsArchivedArtifacts({ resolved, store, profile, build, artifactDownload, timeoutMs })
      : await downloadJenkinsPathFileArtifact({ resolved, store, profile, build, artifactDownload, timeoutMs })

    return {
      ok: true,
      profileId: toSafeString(profile?.id),
      profileName: toSafeString(profile?.name),
      targetId: target?.id || '',
      accountId,
      accountName,
      baseUrl,
      jobName,
      buildNumber: Number.isFinite(Number(build?.number)) ? Number(build.number) : null,
      buildUrl: toSafeString(build?.url),
      artifactDownloadType: artifactDownload.type,
      artifactPathTemplate: toSafeString(artifactDownload.pathTemplate),
      artifactCount: Number(downloadResult.artifactCount || 0),
      downloadDir: toSafeString(downloadResult.downloadDir),
      files: Array.isArray(downloadResult.files) ? downloadResult.files : [],
      downloadedAt: nowIso()
    }
  } catch (error) {
    rethrowJenkinsUserError(error)
  }
}

export const handlers = {
  listProjects,
  saveProject,
  deleteProject,
  matchProject,
  listDeployProfiles,
  saveDeployProfile,
  deleteDeployProfile,
  syncDeployProfileParams,
  scanGitRepos,
  importDevSettings,
  runGit,
  listJenkinsTargets,
  listJenkinsAccounts,
  saveJenkinsAccount,
  deleteJenkinsAccount,
  setDefaultJenkinsAccount,
  saveJenkinsTarget,
  deleteJenkinsTarget,
  triggerDeployProfile,
  triggerJenkinsBuild,
  describeJenkinsJob,
  getJenkinsBuild,
  getJenkinsBuildProgress,
  downloadJenkinsArtifacts
}
