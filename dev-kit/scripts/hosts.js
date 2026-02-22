import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const dataRoot = path.join(pluginRoot, 'data')
const storePath = path.join(dataRoot, 'hosts.json')

const nowIso = () => new Date().toISOString()

const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
const toSafeString = (value) => String(value == null ? '' : value).trim()
const toRawString = (value) => String(value == null ? '' : value)
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key)

const clampNumber = (value, min, max, fallback) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(max, num))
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

const slugify = (value, fallback) => {
  const base = toSafeString(value).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || fallback
}

const uniqueId = (items, preferred) => {
  const exists = new Set((Array.isArray(items) ? items : []).map((item) => toSafeString(item?.id)).filter(Boolean))
  let next = slugify(preferred, 'host')
  if (!exists.has(next)) return next
  let idx = 2
  while (exists.has(`${next}-${idx}`)) {
    idx += 1
  }
  return `${next}-${idx}`
}

const sanitizeProxy = (value) => {
  const source = asObject(value)
  const server = toSafeString(source.server)
  if (!server) return null
  return {
    server,
    username: toSafeString(source.username),
    password: toSafeString(source.password),
    bypass: toSafeString(source.bypass)
  }
}

const defaultStore = () => ({
  schemaVersion: 'hosts.v1',
  createdAt: nowIso(),
  updatedAt: nowIso(),
  hosts: []
})

const ensureStore = async () => {
  await fs.mkdir(dataRoot, { recursive: true })
  if (!fsSync.existsSync(storePath)) {
    await fs.writeFile(storePath, JSON.stringify(defaultStore(), null, 2), 'utf-8')
  }
}

const readStore = async () => {
  await ensureStore()
  const raw = await fs.readFile(storePath, 'utf-8')
  const parsed = asObject(JSON.parse(raw))
  return {
    schemaVersion: toSafeString(parsed.schemaVersion) || 'hosts.v1',
    createdAt: toSafeString(parsed.createdAt) || nowIso(),
    updatedAt: toSafeString(parsed.updatedAt) || nowIso(),
    hosts: Array.isArray(parsed.hosts) ? parsed.hosts : []
  }
}

const writeStore = async (store) => {
  const next = {
    schemaVersion: 'hosts.v1',
    createdAt: toSafeString(store?.createdAt) || nowIso(),
    updatedAt: nowIso(),
    hosts: Array.isArray(store?.hosts) ? store.hosts : []
  }
  await fs.writeFile(storePath, JSON.stringify(next, null, 2), 'utf-8')
  return next
}

const sanitizeHostInput = (input, existing, store) => {
  const source = asObject(input)
  const id = existing?.id
    || toSafeString(source.id)
    || uniqueId(store.hosts, source.name || source.host || `host-${randomBytes(2).toString('hex')}`)
  const createdAt = existing?.createdAt || nowIso()
  const rememberPassword = Boolean(source.rememberPassword ?? existing?.rememberPassword)
  const passwordRaw = hasOwn(source, 'password') ? toRawString(source.password) : toRawString(existing?.password)
  const password = rememberPassword ? passwordRaw : ''

  const tags = Array.from(new Set(parseArrayInput(
    source.tags
      ?? source.tagsText
      ?? existing?.tags
  )))

  return {
    id,
    name: toSafeString(source.name || existing?.name),
    host: toSafeString(source.host || existing?.host),
    port: clampNumber(source.port ?? existing?.port, 1, 65535, 22),
    username: toSafeString(source.username || existing?.username),
    password,
    rememberPassword,
    proxy: sanitizeProxy(source.proxy || existing?.proxy),
    tags,
    notes: toSafeString(source.notes || existing?.notes),
    createdAt,
    updatedAt: nowIso(),
    lastUsedAt: toSafeString(existing?.lastUsedAt)
  }
}

export async function listHosts() {
  const store = await readStore()
  const hosts = store.hosts
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
    .map((item) => ({
      ...item,
      tags: Array.from(new Set(parseArrayInput(item?.tags))),
      hasPassword: Boolean(toSafeString(item?.password))
    }))
  return {
    ok: true,
    hosts
  }
}

export async function saveHost(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args?.id)
  const existingIndex = rawId
    ? store.hosts.findIndex((item) => toSafeString(item?.id) === rawId)
    : -1
  const existing = existingIndex >= 0 ? store.hosts[existingIndex] : null

  const normalized = sanitizeHostInput(args, existing, store)
  if (!normalized.name) {
    throw new Error('host.name required')
  }
  if (!normalized.host) {
    throw new Error('host.host required')
  }
  if (!normalized.username) {
    throw new Error('host.username required')
  }

  if (!existing && store.hosts.some((item) => toSafeString(item?.id) === normalized.id)) {
    normalized.id = uniqueId(store.hosts, normalized.id)
  }

  if (existingIndex >= 0) {
    store.hosts.splice(existingIndex, 1, normalized)
  } else {
    store.hosts.push(normalized)
  }

  await writeStore(store)
  return {
    ok: true,
    host: {
      ...normalized,
      hasPassword: Boolean(toSafeString(normalized.password))
    }
  }
}

export async function deleteHost(args = {}) {
  const hostId = toSafeString(args?.hostId || args?.id)
  if (!hostId) {
    throw new Error('hostId required')
  }
  const store = await readStore()
  const idx = store.hosts.findIndex((item) => toSafeString(item?.id) === hostId)
  if (idx < 0) {
    throw new Error(`host not found: ${hostId}`)
  }
  const removed = store.hosts.splice(idx, 1)[0] || null
  await writeStore(store)
  return {
    ok: true,
    hostId,
    removed
  }
}

export const handlers = {
  listHosts,
  saveHost,
  deleteHost
}
