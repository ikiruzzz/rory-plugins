import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const dataRoot = path.join(pluginRoot, 'data')
const downloadsRoot = path.join(dataRoot, 'downloads')
const storePath = path.join(dataRoot, 'transfer.json')
const myworkStorePath = path.join(dataRoot, 'mywork.json')
const hostsStorePath = path.join(dataRoot, 'hosts.json')

const MAX_TIMEOUT_MS = 120000
const SOCKS_PROTOCOLS = new Set(['socks', 'socks4', 'socks4a', 'socks5', 'socks5h'])

const nowIso = () => new Date().toISOString()

const randomId = (prefix) => `${prefix}_${Date.now()}_${randomBytes(3).toString('hex')}`

const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})

const toSafeString = (value) => String(value == null ? '' : value).trim()
const toRawString = (value) => String(value == null ? '' : value)

const clampNumber = (value, min, max, fallback) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.max(min, Math.min(max, num))
}

const slugify = (value, fallback) => {
  const base = toSafeString(value).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || fallback
}

const uniqueId = (items, preferred) => {
  const exists = new Set((Array.isArray(items) ? items : []).map((item) => toSafeString(item?.id)).filter(Boolean))
  let next = slugify(preferred, 'item')
  if (!exists.has(next)) return next
  let idx = 2
  while (exists.has(`${next}-${idx}`)) {
    idx += 1
  }
  return `${next}-${idx}`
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

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key)

const resolveStringField = (argsObj, key, fallbackValue = '') => {
  if (hasOwn(argsObj, key)) {
    return toSafeString(argsObj[key])
  }
  return toSafeString(fallbackValue)
}

const resolveRawStringField = (argsObj, key, fallbackValue = '') => {
  if (hasOwn(argsObj, key)) {
    return toRawString(argsObj[key])
  }
  return toRawString(fallbackValue)
}

const resolveNumberField = (argsObj, key, fallbackValue, min, max, fallbackDefault) => {
  if (hasOwn(argsObj, key)) {
    return clampNumber(argsObj[key], min, max, fallbackDefault)
  }
  if (fallbackValue == null || fallbackValue === '') {
    return fallbackDefault
  }
  return clampNumber(fallbackValue, min, max, fallbackDefault)
}

const resolveBooleanField = (argsObj, key, fallbackValue, fallbackDefault) => {
  if (hasOwn(argsObj, key)) {
    return Boolean(argsObj[key])
  }
  if (fallbackValue == null || fallbackValue === '') {
    return fallbackDefault
  }
  return Boolean(fallbackValue)
}

const parseProxyServer = (serverRaw) => {
  const raw = toSafeString(serverRaw)
  if (!raw) return null
  let url = null
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`proxy.server invalid: ${raw}`)
  }
  const protocol = toSafeString(url.protocol).replace(/:$/, '').toLowerCase()
  const host = toSafeString(url.hostname)
  if (!host) {
    throw new Error(`proxy.server missing host: ${raw}`)
  }
  const defaultPort = SOCKS_PROTOCOLS.has(protocol) ? 1080 : 80
  const port = clampNumber(url.port || defaultPort, 1, 65535, defaultPort)
  return {
    protocol,
    host,
    port,
    username: decodeURIComponent(toSafeString(url.username)),
    password: decodeURIComponent(toSafeString(url.password))
  }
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

const normalizeSocksProxy = (proxyInput) => {
  const proxy = sanitizeProxy(proxyInput)
  if (!proxy?.server) return null
  const parsed = parseProxyServer(proxy.server)
  if (!parsed || !SOCKS_PROTOCOLS.has(parsed.protocol)) {
    throw new Error('SSH transfer only supports SOCKS proxy (e.g. socks5://host:port)')
  }
  if (parsed.protocol === 'socks4' || parsed.protocol === 'socks4a') {
    throw new Error(`Unsupported ${parsed.protocol}, please use socks5`)
  }
  return {
    server: proxy.server,
    protocol: parsed.protocol,
    host: parsed.host,
    port: parsed.port,
    username: toSafeString(proxy.username || parsed.username),
    password: toSafeString(proxy.password || parsed.password),
    bypass: toSafeString(proxy.bypass)
  }
}

const getSsh2Module = async () => {
  try {
    return await import('ssh2')
  } catch {
    const error = new Error('Missing dependency ssh2. Run: npm i ssh2')
    error.code = 'MISSING_SSH2'
    throw error
  }
}

const waitForSocketConnect = (socket, timeoutMs) => new Promise((resolve, reject) => {
  if (socket?.readyState === 'open') {
    resolve()
    return
  }
  let done = false
  const timer = setTimeout(() => {
    cleanup()
    reject(new Error('SOCKS5 connect timeout'))
  }, timeoutMs)

  const cleanup = () => {
    if (done) return
    done = true
    clearTimeout(timer)
    socket.off('connect', onConnect)
    socket.off('error', onError)
    socket.off('close', onClose)
  }

  const onConnect = () => {
    cleanup()
    resolve()
  }
  const onError = (error) => {
    cleanup()
    reject(error)
  }
  const onClose = () => {
    cleanup()
    reject(new Error('SOCKS5 connection closed'))
  }

  socket.on('connect', onConnect)
  socket.on('error', onError)
  socket.on('close', onClose)
})

const waitForSocketChunk = (socket, timeoutMs) => new Promise((resolve, reject) => {
  let done = false
  const timer = setTimeout(() => {
    cleanup()
    reject(new Error('SOCKS5 read timeout'))
  }, timeoutMs)

  const cleanup = () => {
    if (done) return
    done = true
    clearTimeout(timer)
    socket.off('data', onData)
    socket.off('error', onError)
    socket.off('close', onClose)
    socket.off('end', onEnd)
  }

  const onData = (chunk) => {
    cleanup()
    resolve(chunk)
  }
  const onError = (error) => {
    cleanup()
    reject(error)
  }
  const onClose = () => {
    cleanup()
    reject(new Error('SOCKS5 closed'))
  }
  const onEnd = () => {
    cleanup()
    reject(new Error('SOCKS5 ended'))
  }

  socket.on('data', onData)
  socket.on('error', onError)
  socket.on('close', onClose)
  socket.on('end', onEnd)
})

const createSocketReader = (socket) => {
  let stash = Buffer.alloc(0)
  return async (size, timeoutMs) => {
    while (stash.length < size) {
      const chunk = await waitForSocketChunk(socket, timeoutMs)
      stash = Buffer.concat([stash, chunk])
    }
    const out = stash.subarray(0, size)
    stash = stash.subarray(size)
    return out
  }
}

const socks5ReplyCodeMessage = (code) => {
  const map = {
    0x01: 'general SOCKS server failure',
    0x02: 'connection not allowed by ruleset',
    0x03: 'network unreachable',
    0x04: 'host unreachable',
    0x05: 'connection refused',
    0x06: 'TTL expired',
    0x07: 'command not supported',
    0x08: 'address type not supported'
  }
  return map[Number(code)] || `unknown(${Number(code)})`
}

const createSocks5Tunnel = async ({
  proxy,
  targetHost,
  targetPort,
  timeoutMs
}) => {
  const socket = net.createConnection({
    host: proxy.host,
    port: proxy.port
  })
  socket.setNoDelay(true)
  socket.setKeepAlive(true, 10000)

  try {
    await waitForSocketConnect(socket, timeoutMs)
    const readBytes = createSocketReader(socket)

    const methods = [0x00]
    const proxyUser = toSafeString(proxy.username)
    const proxyPassword = toSafeString(proxy.password)
    if (proxyUser || proxyPassword) {
      methods.push(0x02)
    }
    socket.write(Buffer.from([0x05, methods.length, ...methods]))
    const hello = await readBytes(2, timeoutMs)
    if (hello[0] !== 0x05 || hello[1] === 0xff) {
      throw new Error('SOCKS5 handshake failed')
    }

    if (hello[1] === 0x02) {
      const userBuf = Buffer.from(proxyUser)
      const passBuf = Buffer.from(proxyPassword)
      if (userBuf.length > 255 || passBuf.length > 255) {
        throw new Error('SOCKS5 username/password too long')
      }
      socket.write(Buffer.concat([
        Buffer.from([0x01, userBuf.length]),
        userBuf,
        Buffer.from([passBuf.length]),
        passBuf
      ]))
      const authResp = await readBytes(2, timeoutMs)
      if (authResp[0] !== 0x01 || authResp[1] !== 0x00) {
        throw new Error('SOCKS5 auth failed')
      }
    }

    const host = toSafeString(targetHost)
    if (!host) {
      throw new Error('target host required')
    }
    const ipType = net.isIP(host)
    let atyp = 0x03
    let addrBuf = null
    if (ipType === 4) {
      atyp = 0x01
      addrBuf = Buffer.from(host.split('.').map((item) => clampNumber(item, 0, 255, 0)))
    } else {
      const hostBuf = Buffer.from(host)
      if (hostBuf.length > 255) {
        throw new Error('target host too long')
      }
      addrBuf = Buffer.concat([Buffer.from([hostBuf.length]), hostBuf])
    }

    const portBuf = Buffer.alloc(2)
    portBuf.writeUInt16BE(clampNumber(targetPort, 1, 65535, 22), 0)
    socket.write(Buffer.concat([
      Buffer.from([0x05, 0x01, 0x00, atyp]),
      addrBuf,
      portBuf
    ]))

    const reply = await readBytes(4, timeoutMs)
    if (reply[0] !== 0x05) {
      throw new Error('SOCKS5 protocol error')
    }
    if (reply[1] !== 0x00) {
      throw new Error(`SOCKS5 connect failed: ${socks5ReplyCodeMessage(reply[1])}`)
    }
    const repAtyp = reply[3]
    if (repAtyp === 0x01) {
      await readBytes(6, timeoutMs)
    } else if (repAtyp === 0x03) {
      const lenBuf = await readBytes(1, timeoutMs)
      await readBytes(Number(lenBuf[0] || 0) + 2, timeoutMs)
    } else if (repAtyp === 0x04) {
      await readBytes(18, timeoutMs)
    }

    return socket
  } catch (error) {
    try {
      socket.destroy()
    } catch {
      // ignore
    }
    throw error
  }
}

const defaultStore = () => ({
  schemaVersion: 'resource-transfer.v1',
  createdAt: nowIso(),
  updatedAt: nowIso(),
  profiles: []
})

const ensureStore = async () => {
  await fs.mkdir(dataRoot, { recursive: true })
  await fs.mkdir(downloadsRoot, { recursive: true })
  if (!fsSync.existsSync(storePath)) {
    await fs.writeFile(storePath, JSON.stringify(defaultStore(), null, 2), 'utf-8')
  }
}

const readStore = async () => {
  await ensureStore()
  const raw = await fs.readFile(storePath, 'utf-8')
  const parsed = asObject(JSON.parse(raw))
  return {
    schemaVersion: toSafeString(parsed.schemaVersion) || 'resource-transfer.v1',
    createdAt: toSafeString(parsed.createdAt) || nowIso(),
    updatedAt: toSafeString(parsed.updatedAt) || nowIso(),
    profiles: Array.isArray(parsed.profiles) ? parsed.profiles : []
  }
}

const writeStore = async (store) => {
  const next = {
    schemaVersion: 'resource-transfer.v1',
    createdAt: toSafeString(store?.createdAt) || nowIso(),
    updatedAt: nowIso(),
    profiles: Array.isArray(store?.profiles) ? store.profiles : []
  }
  await fs.writeFile(storePath, JSON.stringify(next, null, 2), 'utf-8')
  return next
}

const findProfile = (store, profileId) => {
  const id = toSafeString(profileId)
  return store.profiles.find((item) => toSafeString(item?.id) === id) || null
}

const readHostsStore = async () => {
  try {
    if (!fsSync.existsSync(hostsStorePath)) {
      return { hosts: [] }
    }
    const raw = await fs.readFile(hostsStorePath, 'utf-8')
    const parsed = asObject(JSON.parse(raw))
    return {
      hosts: Array.isArray(parsed.hosts) ? parsed.hosts : []
    }
  } catch {
    return { hosts: [] }
  }
}

const findHost = async (hostId) => {
  const hostsStore = await readHostsStore()
  const id = toSafeString(hostId)
  return hostsStore.hosts.find((item) => toSafeString(item?.id) === id) || null
}

const findProfileOrHost = async (store, profileId) => {
  const profile = findProfile(store, profileId)
  if (profile) return profile
  return await findHost(profileId)
}

const defaultSessionHubStorePath = () => myworkStorePath

const resolveLegacyStorePath = (inputPath = '') => {
  const raw = toSafeString(inputPath)
  if (raw) {
    return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw)
  }
  return defaultSessionHubStorePath()
}

const resolveLocalDirectoryPath = (inputPath = '') => {
  const raw = toSafeString(inputPath)
  if (!raw) {
    throw new Error('dirPath required')
  }
  return path.isAbsolute(raw) ? path.normalize(raw) : path.resolve(process.cwd(), raw)
}

const sanitizeProfileInput = (input, existing, store) => {
  const source = asObject(input)
  const id = existing?.id
    || toSafeString(source.id)
    || uniqueId(store.profiles, source.name || source.host || 'transfer')
  const createdAt = existing?.createdAt || nowIso()
  const rememberPassword = Boolean(source.rememberPassword ?? existing?.rememberPassword)
  const passwordRaw = hasOwn(source, 'password') ? toRawString(source.password) : toRawString(existing?.password)
  const password = rememberPassword ? passwordRaw : ''

  const downloadRemotePaths = Array.from(new Set(parseArrayInput(
    source.downloadRemotePaths
      ?? source.downloadRemotePathsText
      ?? source.downloadRemotePath
      ?? existing?.downloadRemotePaths
      ?? existing?.downloadRemotePath
  )))
  const uploadLocalPaths = Array.from(new Set(parseArrayInput(
    source.uploadLocalPaths
      ?? source.uploadLocalPathsText
      ?? source.uploadLocalPath
      ?? existing?.uploadLocalPaths
      ?? existing?.uploadLocalPath
  )))
  const uploadRemotePaths = Array.from(new Set(parseArrayInput(
    source.uploadRemotePaths
      ?? source.uploadRemotePathsText
      ?? source.uploadRemotePath
      ?? existing?.uploadRemotePaths
      ?? existing?.uploadRemotePath
  )))

  const downloadLocalFileNameRaw = toSafeString(source.downloadLocalFileName || existing?.downloadLocalFileName)
  const downloadLocalFileName = downloadRemotePaths.length > 1 ? '' : downloadLocalFileNameRaw

  return {
    id,
    name: toSafeString(source.name || existing?.name),
    hostEntryId: toSafeString(source.hostEntryId || existing?.hostEntryId),
    host: toSafeString(source.host || existing?.host),
    port: clampNumber(source.port ?? existing?.port, 1, 65535, 22),
    username: toSafeString(source.username || existing?.username),
    password,
    rememberPassword,
    proxy: sanitizeProxy(source.proxy || existing?.proxy),
    timeoutMs: clampNumber(source.timeoutMs ?? existing?.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000),
    overwrite: Boolean(source.overwrite ?? existing?.overwrite ?? true),
    writeMd5Txt: Boolean(source.writeMd5Txt ?? existing?.writeMd5Txt ?? true),
    downloadRemotePaths,
    downloadRemotePath: toSafeString(downloadRemotePaths[0]),
    downloadLocalDir: toSafeString(source.downloadLocalDir || existing?.downloadLocalDir),
    downloadLocalFileName,
    uploadLocalPaths,
    uploadRemoteDir: toSafeString(source.uploadRemoteDir || existing?.uploadRemoteDir),
    uploadRemotePaths,
    confluenceBaseUrl: toSafeString(source.confluenceBaseUrl || existing?.confluenceBaseUrl),
    confluencePageId: toSafeString(source.confluencePageId || existing?.confluencePageId),
    confluenceUploadUrl: toSafeString(source.confluenceUploadUrl || existing?.confluenceUploadUrl),
    confluencePathPrefix: toSafeString(source.confluencePathPrefix || existing?.confluencePathPrefix || '/wiki'),
    confluenceTemplateId: toSafeString(source.confluenceTemplateId || existing?.confluenceTemplateId),
    confluenceTargetDir: toSafeString(source.confluenceTargetDir || existing?.confluenceTargetDir),
    confluenceComment: toSafeString(source.confluenceComment || existing?.confluenceComment),
    confluenceMinorEdit: Boolean(source.confluenceMinorEdit ?? existing?.confluenceMinorEdit ?? true),
    notes: toSafeString(source.notes || existing?.notes),
    createdAt,
    updatedAt: nowIso(),
    lastRunAt: existing?.lastRunAt || '',
    lastRunMode: existing?.lastRunMode || '',
    lastFileCount: Number(existing?.lastFileCount || 0),
    lastTotalBytes: Number(existing?.lastTotalBytes || 0),
    lastDownloadDir: existing?.lastDownloadDir || '',
    lastMd5TxtPath: existing?.lastMd5TxtPath || '',
    lastError: existing?.lastError || ''
  }
}

const computeFileMd5 = async (filePath) => {
  const hash = createHash('md5')
  await new Promise((resolve, reject) => {
    const stream = fsSync.createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve())
    stream.on('error', (error) => reject(error))
  })
  return hash.digest('hex')
}

const resolveDownloadRemotePaths = (args, profile) => {
  if (hasOwn(args, 'remotePaths')) return Array.from(new Set(parseArrayInput(args.remotePaths)))
  if (hasOwn(args, 'remotePath')) return Array.from(new Set(parseArrayInput(args.remotePath)))
  if (Array.isArray(profile?.downloadRemotePaths) && profile.downloadRemotePaths.length > 0) {
    return Array.from(new Set(parseArrayInput(profile.downloadRemotePaths)))
  }
  return Array.from(new Set(parseArrayInput(profile?.downloadRemotePath)))
}

const resolveUploadLocalPaths = (args, profile) => {
  if (hasOwn(args, 'localPaths')) return Array.from(new Set(parseArrayInput(args.localPaths)))
  if (hasOwn(args, 'localPath')) return Array.from(new Set(parseArrayInput(args.localPath)))
  if (Array.isArray(profile?.uploadLocalPaths) && profile.uploadLocalPaths.length > 0) {
    return Array.from(new Set(parseArrayInput(profile.uploadLocalPaths)))
  }
  return Array.from(new Set(parseArrayInput(profile?.uploadLocalPath)))
}

const resolveUploadRemotePaths = (args, profile) => {
  if (hasOwn(args, 'remotePaths')) return Array.from(new Set(parseArrayInput(args.remotePaths)))
  if (hasOwn(args, 'remotePath')) return Array.from(new Set(parseArrayInput(args.remotePath)))
  if (Array.isArray(profile?.uploadRemotePaths) && profile.uploadRemotePaths.length > 0) {
    return Array.from(new Set(parseArrayInput(profile.uploadRemotePaths)))
  }
  return Array.from(new Set(parseArrayInput(profile?.uploadRemotePath)))
}

const resolveDownloadDir = async (dirRaw) => {
  const dirText = toSafeString(dirRaw)
  let localDir = downloadsRoot
  if (dirText) {
    if (path.isAbsolute(dirText)) {
      localDir = dirText
    } else {
      const normalized = dirText.replace(/^\/+/, '')
      if (normalized.includes('..')) {
        throw new Error('downloadLocalDir cannot include ".."')
      }
      localDir = path.join(downloadsRoot, normalized)
    }
  }
  await fs.mkdir(localDir, { recursive: true })
  return localDir
}

const resolveLocalInputPaths = async (localPathsInput) => {
  const result = []
  for (const item of localPathsInput) {
    const raw = toSafeString(item)
    if (!raw) continue
    const resolved = path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw)
    let stat = null
    try {
      stat = await fs.stat(resolved)
    } catch {
      throw new Error(`local file not found: ${resolved}`)
    }
    if (!stat.isFile()) {
      throw new Error(`local path is not file: ${resolved}`)
    }
    result.push(resolved)
  }
  return result
}

const resolveSessionHubPath = (inputPath = '') => {
  const raw = toSafeString(inputPath)
  if (!raw) return defaultSessionHubStorePath()
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw)
}

const readSessionHubStore = async (inputPath = '') => {
  const resolved = resolveSessionHubPath(inputPath)
  if (!fsSync.existsSync(resolved)) {
    throw new Error(`MyWork store not found: ${resolved}`)
  }
  const raw = await fs.readFile(resolved, 'utf-8')
  const parsed = asObject(JSON.parse(raw))
  return {
    path: resolved,
    profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
    templates: Array.isArray(parsed.templates) ? parsed.templates : []
  }
}

const resolveSessionStatePath = (sessionHubPath, profile) => {
  const source = asObject(profile)
  const stateFile = toSafeString(source.stateFile)
  if (!stateFile) {
    throw new Error('session profile stateFile missing')
  }
  if (path.isAbsolute(stateFile)) return stateFile
  return path.join(path.dirname(sessionHubPath), 'states', stateFile)
}

const findSessionProfileAndTemplate = async (args = {}) => {
  const sessionTemplateId = toSafeString(args.templateId || args.sessionTemplateId)
  if (!sessionTemplateId) {
    throw new Error('sessionTemplateId required')
  }
  const hub = await readSessionHubStore(args.sessionHubStorePath)

  const templateId = toSafeString(sessionTemplateId)
  const template = templateId
    ? (hub.templates.find((item) => toSafeString(item?.id) === templateId) || null)
    : null
  if (templateId && !template) {
    throw new Error(`session template not found: ${templateId}`)
  }

  const matched = hub.profiles
    .filter((item) => toSafeString(item?.defaultTemplateId) === templateId)
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
  const profile = matched[0] || null
  if (!profile) {
    throw new Error(`no session profile bound to template: ${templateId}`)
  }

  const statePath = resolveSessionStatePath(hub.path, profile)
  if (!fsSync.existsSync(statePath)) {
    throw new Error(`session storageState not found: ${statePath}`)
  }
  return {
    sessionHubPath: hub.path,
    profile,
    template,
    statePath
  }
}

const buildConfluenceUploadUrl = (args = {}) => {
  const explicit = toSafeString(args.uploadUrl)
  if (explicit) return explicit
  const baseUrl = toSafeString(args.baseUrl).replace(/\/+$/, '')
  const pageId = toSafeString(args.pageId)
  if (!baseUrl || !pageId) {
    throw new Error('uploadUrl or (baseUrl + pageId) required')
  }
  const pathPrefix = toSafeString(args.pathPrefix || '/wiki')
  return `${baseUrl}${pathPrefix}/rest/api/content/${encodeURIComponent(pageId)}/child/attachment`
}

const getPlaywrightRequest = async () => {
  try {
    const playwright = await import('playwright')
    if (playwright?.request?.newContext) return playwright.request
    if (playwright?.default?.request?.newContext) return playwright.default.request
  } catch {
    // continue to throw below
  }
  throw new Error('Missing dependency playwright for Confluence upload')
}

const normalizeRemotePath = (value) => {
  const raw = toSafeString(value).replace(/\\/g, '/')
  if (!raw) return ''
  return raw
}

const normalizeRemoteDir = (value) => {
  const raw = normalizeRemotePath(value)
  if (!raw) return ''
  return raw.replace(/\/+$/, '')
}

const remoteExists = (sftp, remotePath) => new Promise((resolve) => {
  sftp.stat(remotePath, (error) => {
    resolve(!error)
  })
})

const ensureRemoteDir = async (sftp, remoteDir) => {
  const dir = normalizeRemoteDir(remoteDir)
  if (!dir || dir === '.' || dir === '/') return
  const isAbsolute = dir.startsWith('/')
  const parts = dir.split('/').filter(Boolean)
  let current = isAbsolute ? '/' : ''
  for (const part of parts) {
    current = current === '/' ? `/${part}` : (current ? `${current}/${part}` : part)
    const exists = await remoteExists(sftp, current)
    if (exists) continue
    await new Promise((resolve, reject) => {
      sftp.mkdir(current, (error) => {
        if (!error) {
          resolve()
          return
        }
        const message = error?.message || ''
        if (/exist/i.test(message)) {
          resolve()
          return
        }
        reject(error)
      })
    })
  }
}

const mapNetworkError = (error) => {
  const message = error?.message || String(error)
  if (/All configured authentication methods failed/i.test(message)) {
    const wrapped = new Error('SSH auth failed: check username/password or key; password + keyboard-interactive were attempted')
    wrapped.code = 'SSH_AUTH_FAILED'
    return wrapped
  }
  if (/ECONNRESET/i.test(message)) {
    const wrapped = new Error('Network connection reset (ECONNRESET): proxy or SSH server closed the connection')
    wrapped.code = 'SSH_CONN_RESET'
    return wrapped
  }
  if (/ETIMEDOUT|timed out|timeout/i.test(message)) {
    const wrapped = new Error('Network timeout: check SOCKS proxy reachability, SSH connectivity, or increase timeoutMs')
    wrapped.code = 'SSH_TIMEOUT'
    return wrapped
  }
  if (/ECONNREFUSED|Connection refused/i.test(message)) {
    const wrapped = new Error('Connection refused: target host or proxy port is not open')
    wrapped.code = 'SSH_CONN_REFUSED'
    return wrapped
  }
  return error
}

const withSftpConnection = async (config, runner) => {
  const ssh2 = await getSsh2Module()
  const ClientCtor = ssh2?.Client || ssh2?.default?.Client
  if (typeof ClientCtor !== 'function') {
    throw new Error('ssh2 Client unavailable')
  }

  let tunnelSocket = null
  let tunnelSocketError = null
  const client = new ClientCtor()
  let lastClientError = null
  const onClientRuntimeError = (error) => {
    lastClientError = error || lastClientError
  }
  client.on('error', onClientRuntimeError)

  try {
    if (config.proxy) {
      tunnelSocket = await createSocks5Tunnel({
        proxy: config.proxy,
        targetHost: config.host,
        targetPort: config.port,
        timeoutMs: config.timeoutMs
      })
      tunnelSocket.on('error', (error) => {
        tunnelSocketError = error || tunnelSocketError
      })
    }

    const connectOptions = {
      host: config.host,
      port: config.port,
      username: config.username,
      readyTimeout: config.timeoutMs,
      keepaliveInterval: 10000,
      keepaliveCountMax: 3,
      tryKeyboard: Boolean(config.password)
    }
    if (tunnelSocket) {
      connectOptions.sock = tunnelSocket
    }
    if (config.password) {
      connectOptions.password = config.password
    } else if (config.privateKeyText) {
      connectOptions.privateKey = config.privateKeyText
    } else if (config.privateKeyPath) {
      connectOptions.privateKey = await fs.readFile(config.privateKeyPath, 'utf-8')
    }

    await new Promise((resolve, reject) => {
      let done = false
      const cleanup = () => {
        if (done) return
        done = true
        client.off('ready', onReady)
        client.off('error', onError)
        client.off('keyboard-interactive', onKeyboardInteractive)
      }
      const onReady = () => {
        cleanup()
        resolve()
      }
      const onError = (error) => {
        cleanup()
        reject(error)
      }
      const onKeyboardInteractive = (_name, _instructions, _lang, prompts, finish) => {
        if (!config.password) {
          finish([])
          return
        }
        const responses = Array.isArray(prompts) && prompts.length
          ? prompts.map(() => config.password)
          : [config.password]
        finish(responses)
      }
      client.on('ready', onReady)
      client.on('error', onError)
      client.on('keyboard-interactive', onKeyboardInteractive)
      client.connect(connectOptions)
    })

    const sftp = await new Promise((resolve, reject) => {
      client.sftp((error, channel) => {
        if (error) {
          reject(error)
          return
        }
        resolve(channel)
      })
    })

    return await runner({ client, sftp })
  } catch (error) {
    const rootError = lastClientError || tunnelSocketError || error
    throw mapNetworkError(rootError)
  } finally {
    try {
      client.off('error', onClientRuntimeError)
    } catch {
      // ignore
    }
    try {
      client.end()
    } catch {
      // ignore
    }
    try {
      tunnelSocket?.destroy?.()
    } catch {
      // ignore
    }
  }
}

const fastGetWithTimeout = (sftp, remotePath, localPath, timeoutMs) => new Promise((resolve, reject) => {
  let done = false
  const timer = setTimeout(() => {
    if (done) return
    done = true
    reject(new Error(`Download timeout: ${remotePath}`))
  }, timeoutMs)
  sftp.fastGet(remotePath, localPath, {}, (error) => {
    if (done) return
    done = true
    clearTimeout(timer)
    if (error) {
      reject(error)
      return
    }
    resolve()
  })
})

const fastPutWithTimeout = (sftp, localPath, remotePath, timeoutMs) => new Promise((resolve, reject) => {
  let done = false
  const timer = setTimeout(() => {
    if (done) return
    done = true
    reject(new Error(`Upload timeout: ${localPath}`))
  }, timeoutMs)
  sftp.fastPut(localPath, remotePath, {}, (error) => {
    if (done) return
    done = true
    clearTimeout(timer)
    if (error) {
      reject(error)
      return
    }
    resolve()
  })
})

const updateProfileRunResult = async (profileId, patch) => {
  const id = toSafeString(profileId)
  if (!id) return
  const store = await readStore()
  const idx = store.profiles.findIndex((item) => toSafeString(item?.id) === id)
  if (idx < 0) return
  store.profiles.splice(idx, 1, {
    ...store.profiles[idx],
    ...patch,
    updatedAt: nowIso()
  })
  await writeStore(store)
}

export async function listProfiles() {
  const store = await readStore()
  const profiles = store.profiles
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
    .map((item) => ({
      ...item,
      hasPassword: Boolean(toSafeString(item?.password)),
      downloadRemotePaths: Array.from(new Set(parseArrayInput(item?.downloadRemotePaths ?? item?.downloadRemotePath))),
      uploadLocalPaths: Array.from(new Set(parseArrayInput(item?.uploadLocalPaths ?? item?.uploadLocalPath))),
      uploadRemotePaths: Array.from(new Set(parseArrayInput(item?.uploadRemotePaths ?? item?.uploadRemotePath))),
      lastFileCount: Number(item?.lastFileCount || 0),
      lastTotalBytes: Number(item?.lastTotalBytes || 0)
    }))
  return {
    ok: true,
    profiles
  }
}

export async function saveProfile(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args?.id)
  const existingIndex = rawId
    ? store.profiles.findIndex((item) => toSafeString(item?.id) === rawId)
    : -1
  const existing = existingIndex >= 0 ? store.profiles[existingIndex] : null
  const normalized = sanitizeProfileInput(args, existing, store)

  if (!normalized.name) {
    throw new Error('profile.name required')
  }
  if (!normalized.host) {
    throw new Error('profile.host required')
  }
  if (!normalized.username) {
    throw new Error('profile.username required')
  }
  if (normalized.downloadLocalFileName && normalized.downloadLocalFileName.includes('/')) {
    throw new Error('downloadLocalFileName invalid')
  }

  if (!existing && store.profiles.some((item) => toSafeString(item?.id) === normalized.id)) {
    normalized.id = uniqueId(store.profiles, normalized.id)
  }

  if (existingIndex >= 0) {
    store.profiles.splice(existingIndex, 1, normalized)
  } else {
    store.profiles.push(normalized)
  }

  await writeStore(store)
  return {
    ok: true,
    profile: {
      ...normalized,
      hasPassword: Boolean(toSafeString(normalized.password))
    }
  }
}

export async function deleteProfile(args = {}) {
  const profileId = toSafeString(args?.profileId || args?.id)
  if (!profileId) {
    throw new Error('profileId required')
  }
  const store = await readStore()
  const idx = store.profiles.findIndex((item) => toSafeString(item?.id) === profileId)
  if (idx < 0) {
    throw new Error(`profile or host not found: ${profileId}`)
  }
  store.profiles.splice(idx, 1)
  await writeStore(store)
  return {
    ok: true,
    profileId
  }
}

export async function importLegacyProfiles(args = {}) {
  const legacyPath = resolveLegacyStorePath(args?.legacyPath)
  const skipExistingByName = Boolean(args?.skipExistingByName ?? true)

  if (!fsSync.existsSync(legacyPath)) {
    throw new Error(`legacy MyWork store not found: ${legacyPath}`)
  }

  const raw = await fs.readFile(legacyPath, 'utf-8')
  const parsed = asObject(JSON.parse(raw))
  const legacyProfiles = Array.isArray(parsed.downloadProfiles) ? parsed.downloadProfiles : []

  const store = await readStore()
  const existingNames = new Set(
    store.profiles.map((item) => toSafeString(item?.name).toLowerCase()).filter(Boolean)
  )

  const imported = []
  const skipped = []

  for (const item of legacyProfiles) {
    const source = asObject(item)
    const name = toSafeString(source.name || source.id || source.host || '')
    if (!name) {
      skipped.push({ reason: 'missing-name', sourceId: toSafeString(source.id) })
      continue
    }

    const nameKey = name.toLowerCase()
    if (skipExistingByName && existingNames.has(nameKey)) {
      skipped.push({ reason: 'name-exists', name })
      continue
    }

    const mappedInput = {
      id: '',
      name,
      host: toSafeString(source.host),
      port: clampNumber(source.port, 1, 65535, 22),
      username: toSafeString(source.username),
      password: toRawString(source.password),
      rememberPassword: Boolean(source.rememberPassword),
      timeoutMs: clampNumber(source.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000),
      overwrite: Boolean(source.overwrite ?? true),
      writeMd5Txt: Boolean(source.writeMd5Txt ?? true),
      downloadRemotePaths: parseArrayInput(source.remotePaths ?? source.remotePath),
      downloadLocalDir: toSafeString(source.localDir),
      downloadLocalFileName: toSafeString(source.localFileName),
      notes: toSafeString(source.notes || ''),
      lastRunAt: toSafeString(source.lastDownloadedAt),
      lastRunMode: 'download',
      lastFileCount: Number(source.lastDownloadedCount || 0),
      lastTotalBytes: Number(source.lastTotalBytes || 0),
      lastDownloadDir: toSafeString(source.localDir),
      lastMd5TxtPath: toSafeString(source.lastMd5TxtPath || '')
    }

    if (!mappedInput.host || !mappedInput.username || mappedInput.downloadRemotePaths.length === 0) {
      skipped.push({ reason: 'missing-required-fields', name })
      continue
    }

    const normalized = sanitizeProfileInput(mappedInput, null, store)
    normalized.id = uniqueId(store.profiles, toSafeString(source.id) || normalized.id)
    normalized.createdAt = toSafeString(source.createdAt) || normalized.createdAt
    normalized.updatedAt = nowIso()
    normalized.lastRunAt = mappedInput.lastRunAt || normalized.lastRunAt
    normalized.lastRunMode = 'download'
    normalized.lastFileCount = mappedInput.lastFileCount
    normalized.lastTotalBytes = mappedInput.lastTotalBytes
    normalized.lastDownloadDir = mappedInput.lastDownloadDir || normalized.lastDownloadDir
    normalized.lastMd5TxtPath = mappedInput.lastMd5TxtPath || normalized.lastMd5TxtPath

    store.profiles.push(normalized)
    existingNames.add(nameKey)
    imported.push({
      id: normalized.id,
      name: normalized.name
    })
  }

  if (imported.length > 0) {
    await writeStore(store)
  }

  return {
    ok: true,
    legacyPath,
    total: legacyProfiles.length,
    importedCount: imported.length,
    skippedCount: skipped.length,
    imported,
    skipped
  }
}

export async function listLocalEntries(args = {}) {
  const dirPath = resolveLocalDirectoryPath(args?.dirPath || args?.path)
  const recursive = Boolean(args?.recursive)
  const includeHidden = Boolean(args?.includeHidden)
  const includeDirectories = Boolean(args?.includeDirectories ?? false)
  const maxEntries = clampNumber(args?.maxEntries, 10, 5000, 800)

  let rootStat = null
  try {
    rootStat = await fs.stat(dirPath)
  } catch {
    throw new Error(`local directory not found: ${dirPath}`)
  }
  if (!rootStat?.isDirectory?.()) {
    throw new Error(`path is not directory: ${dirPath}`)
  }

  const allEntries = []
  const pendingDirs = [dirPath]

  while (pendingDirs.length > 0) {
    const currentDir = pendingDirs.shift()
    if (!currentDir) break

    let dirents = []
    try {
      dirents = await fs.readdir(currentDir, { withFileTypes: true })
    } catch (error) {
      throw new Error(`read directory failed: ${currentDir} (${error?.message || String(error)})`)
    }

    dirents.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))

    for (const dirent of dirents) {
      const name = toSafeString(dirent?.name)
      if (!name) continue
      if (!includeHidden && name.startsWith('.')) continue

      const fullPath = path.join(currentDir, name)
      const relativePath = toSafeString(path.relative(dirPath, fullPath)) || name
      const isDirectory = Boolean(dirent?.isDirectory?.())

      if (isDirectory) {
        if (recursive) pendingDirs.push(fullPath)
        if (includeDirectories) {
          allEntries.push({
            name,
            path: fullPath,
            relativePath,
            isDirectory: true,
            sizeBytes: 0,
            mtimeMs: 0
          })
        }
        continue
      }

      let stat = null
      try {
        stat = await fs.stat(fullPath)
      } catch {
        stat = null
      }

      allEntries.push({
        name,
        path: fullPath,
        relativePath,
        isDirectory: false,
        sizeBytes: Number(stat?.size || 0),
        mtimeMs: Number(stat?.mtimeMs || 0)
      })
    }
  }

  const truncated = allEntries.length > maxEntries
  const entries = truncated ? allEntries.slice(0, maxEntries) : allEntries

  return {
    ok: true,
    dirPath,
    recursive,
    includeHidden,
    includeDirectories,
    totalCount: allEntries.length,
    returnedCount: entries.length,
    truncated,
    entries
  }
}

export async function listRemoteEntries(args = {}) {
  const store = await readStore()
  const profileId = toSafeString(args?.profileId || args?.id)
  const profile = profileId ? await findProfileOrHost(store, profileId) : null
  if (profileId && !profile) {
    throw new Error(`profile or host not found: ${profileId}`)
  }

  const host = resolveStringField(args, 'host', profile?.host)
  if (!host) throw new Error('host required')
  const port = resolveNumberField(args, 'port', profile?.port, 1, 65535, 22)
  const username = resolveStringField(args, 'username', profile?.username)
  if (!username) throw new Error('username required')
  const password = resolveRawStringField(args, 'password', profile?.password)
  const privateKeyText = resolveRawStringField(args, 'privateKey', '')
  const privateKeyPath = resolveStringField(args, 'privateKeyPath', '')
  if (!password && !privateKeyText && !privateKeyPath) {
    throw new Error('password or privateKey/privateKeyPath required')
  }

  const remotePath = resolveStringField(args, 'remotePath', profile?.homeDir || '/')
  const timeoutMs = resolveNumberField(args, 'timeoutMs', profile?.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000)

  const proxyInput = hasOwn(args, 'proxy') ? args.proxy : profile?.proxy
  const proxy = normalizeSocksProxy(proxyInput)

  return withSftpConnection(
    {
      host,
      port,
      username,
      password,
      privateKeyText,
      privateKeyPath,
      proxy,
      timeoutMs
    },
    async ({ sftp }) => {
      const entries = await new Promise((resolve, reject) => {
        sftp.readdir(remotePath, (error, list) => {
          if (error) {
            reject(error)
            return
          }
          const items = (list || []).map((item) => ({
            name: toSafeString(item?.filename),
            isDirectory: Boolean(item?.longname?.startsWith('d')),
            sizeBytes: Number(item?.attrs?.size || 0),
            mtimeMs: Number(item?.attrs?.mtime || 0) * 1000
          })).sort((a, b) => {
            // Directories first, then by name
            if (a.isDirectory !== b.isDirectory) {
              return a.isDirectory ? -1 : 1
            }
            return (a.name || '').localeCompare(b.name || '', 'zh-CN')
          })
          resolve(items)
        })
      })

      return {
        ok: true,
        remotePath,
        entries,
        totalCount: entries.length,
        returnedCount: entries.length
      }
    }
  )
}

export async function downloadFiles(args = {}) {
  const store = await readStore()
  const profileId = toSafeString(args?.profileId || args?.id)
  const profile = profileId ? await findProfileOrHost(store, profileId) : null
  if (profileId && !profile) {
    throw new Error(`profile or host not found: ${profileId}`)
  }

  const host = resolveStringField(args, 'host', profile?.host)
  if (!host) throw new Error('host required')
  const port = resolveNumberField(args, 'port', profile?.port, 1, 65535, 22)
  const username = resolveStringField(args, 'username', profile?.username)
  if (!username) throw new Error('username required')
  const password = resolveRawStringField(args, 'password', profile?.password)
  const privateKeyText = resolveRawStringField(args, 'privateKey', '')
  const privateKeyPath = resolveStringField(args, 'privateKeyPath', '')
  if (!password && !privateKeyText && !privateKeyPath) {
    throw new Error('password or privateKey/privateKeyPath required')
  }

  const remotePaths = resolveDownloadRemotePaths(args, profile)
  if (!remotePaths.length) {
    throw new Error('remotePaths required')
  }
  const timeoutMs = resolveNumberField(args, 'timeoutMs', profile?.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000)
  const overwrite = resolveBooleanField(args, 'overwrite', profile?.overwrite, true)
  const writeMd5Txt = resolveBooleanField(args, 'writeMd5Txt', profile?.writeMd5Txt, true)

  const proxyInput = hasOwn(args, 'proxy') ? args.proxy : profile?.proxy
  const proxy = normalizeSocksProxy(proxyInput)

  const localDirRaw = resolveStringField(args, 'localDir', profile?.downloadLocalDir)
  const localDir = await resolveDownloadDir(localDirRaw)
  const singleLocalFileNameInput = resolveStringField(args, 'localFileName', profile?.downloadLocalFileName)
  if (remotePaths.length > 1 && singleLocalFileNameInput) {
    throw new Error('localFileName is only allowed for single-file download')
  }

  try {
    const result = await withSftpConnection(
      {
        host,
        port,
        username,
        password,
        privateKeyText,
        privateKeyPath,
        proxy,
        timeoutMs
      },
      async ({ sftp }) => {
        const downloadedFiles = []
        const md5Lines = []
        const usedLocalNames = new Set()

        for (let index = 0; index < remotePaths.length; index += 1) {
          const remotePath = normalizeRemotePath(remotePaths[index])
          if (!remotePath) continue
          const remoteName = toSafeString(path.basename(remotePath)) || `artifact-${Date.now()}-${index + 1}.bin`
          const localFileName = remotePaths.length === 1
            ? (singleLocalFileNameInput || remoteName)
            : remoteName

          if (!localFileName || localFileName.includes('/') || localFileName.includes('\\')) {
            throw new Error(`localFileName invalid: ${localFileName}`)
          }
          if (usedLocalNames.has(localFileName)) {
            throw new Error(`duplicate local file name: ${localFileName}`)
          }
          usedLocalNames.add(localFileName)

          const localPath = path.join(localDir, localFileName)
          if (!overwrite && fsSync.existsSync(localPath)) {
            throw new Error(`local file exists: ${localPath}`)
          }

          await fastGetWithTimeout(sftp, remotePath, localPath, timeoutMs)

          const md5 = await computeFileMd5(localPath)
          md5Lines.push(`${path.basename(localPath)} ${md5}`)
          const stat = await fs.stat(localPath)
          downloadedFiles.push({
            index: index + 1,
            remotePath,
            localFileName,
            localPath,
            sizeBytes: Number(stat.size || 0),
            md5,
            md5TxtPath: ''
          })
        }

        if (!downloadedFiles.length) {
          throw new Error('remotePaths required')
        }

        const totalBytes = downloadedFiles.reduce((sum, item) => sum + Number(item.sizeBytes || 0), 0)
        const firstFile = downloadedFiles[0]
        let md5TxtPath = ''
        if (writeMd5Txt) {
          md5TxtPath = downloadedFiles.length === 1
            ? `${firstFile.localPath}.md5.txt`
            : path.join(localDir, `checksums-${Date.now()}.md5.txt`)
          await fs.writeFile(md5TxtPath, `${md5Lines.join('\n')}\n`, 'utf-8')
          downloadedFiles.forEach((item) => {
            item.md5TxtPath = md5TxtPath
          })
        }

        return {
          ok: true,
          mode: 'download',
          host,
          port,
          username,
          proxyUsed: proxy
            ? {
              server: proxy.server,
              host: proxy.host,
              port: proxy.port,
              hasAuth: Boolean(proxy.username || proxy.password)
            }
            : null,
          remotePaths: downloadedFiles.map((item) => item.remotePath),
          fileCount: downloadedFiles.length,
          totalBytes,
          downloadDir: localDir,
          files: downloadedFiles,
          localPath: firstFile.localPath,
          md5TxtPath,
          writeMd5Txt,
          finishedAt: nowIso()
        }
      }
    )

    if (profile) {
      await updateProfileRunResult(profile.id, {
        host,
        port,
        username,
        proxy: proxy || null,
        timeoutMs,
        overwrite,
        writeMd5Txt,
        downloadRemotePaths: result.remotePaths,
        downloadRemotePath: toSafeString(result.remotePaths?.[0]),
        downloadLocalDir: localDirRaw,
        downloadLocalFileName: result.fileCount > 1 ? '' : singleLocalFileNameInput,
        lastRunAt: nowIso(),
        lastRunMode: 'download',
        lastFileCount: result.fileCount,
        lastTotalBytes: result.totalBytes,
        lastDownloadDir: result.downloadDir,
        lastMd5TxtPath: result.md5TxtPath,
        lastError: ''
      })
    }

    return {
      ...result,
      profileId: profile?.id || ''
    }
  } catch (error) {
    if (profile) {
      await updateProfileRunResult(profile.id, {
        lastRunAt: nowIso(),
        lastRunMode: 'download',
        lastError: error?.message || String(error)
      })
    }
    throw error
  }
}

export async function uploadFiles(args = {}) {
  const store = await readStore()
  const profileId = toSafeString(args?.profileId || args?.id)
  const profile = profileId ? await findProfileOrHost(store, profileId) : null
  if (profileId && !profile) {
    throw new Error(`profile or host not found: ${profileId}`)
  }

  const host = resolveStringField(args, 'host', profile?.host)
  if (!host) throw new Error('host required')
  const port = resolveNumberField(args, 'port', profile?.port, 1, 65535, 22)
  const username = resolveStringField(args, 'username', profile?.username)
  if (!username) throw new Error('username required')
  const password = resolveRawStringField(args, 'password', profile?.password)
  const privateKeyText = resolveRawStringField(args, 'privateKey', '')
  const privateKeyPath = resolveStringField(args, 'privateKeyPath', '')
  if (!password && !privateKeyText && !privateKeyPath) {
    throw new Error('password or privateKey/privateKeyPath required')
  }

  const localPathsInput = resolveUploadLocalPaths(args, profile)
  if (!localPathsInput.length) {
    throw new Error('localPaths required')
  }
  const localPaths = await resolveLocalInputPaths(localPathsInput)

  const explicitRemotePaths = resolveUploadRemotePaths(args, profile)
  const remoteDir = resolveStringField(args, 'remoteDir', profile?.uploadRemoteDir)
  let remotePaths = []
  if (explicitRemotePaths.length > 0) {
    if (explicitRemotePaths.length !== localPaths.length) {
      throw new Error('remotePaths count must equal localPaths count')
    }
    remotePaths = explicitRemotePaths.map((item) => normalizeRemotePath(item))
  } else {
    const normalizedRemoteDir = normalizeRemoteDir(remoteDir)
    if (!normalizedRemoteDir) {
      throw new Error('remoteDir required when remotePaths is empty')
    }
    remotePaths = localPaths.map((localPath) => path.posix.join(normalizedRemoteDir, path.basename(localPath)))
  }

  const timeoutMs = resolveNumberField(args, 'timeoutMs', profile?.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000)
  const overwrite = resolveBooleanField(args, 'overwrite', profile?.overwrite, true)
  const proxyInput = hasOwn(args, 'proxy') ? args.proxy : profile?.proxy
  const proxy = normalizeSocksProxy(proxyInput)

  try {
    const result = await withSftpConnection(
      {
        host,
        port,
        username,
        password,
        privateKeyText,
        privateKeyPath,
        proxy,
        timeoutMs
      },
      async ({ sftp }) => {
        const uploadedFiles = []
        for (let index = 0; index < localPaths.length; index += 1) {
          const localPath = localPaths[index]
          const remotePath = normalizeRemotePath(remotePaths[index])
          if (!remotePath) {
            throw new Error(`remotePath missing for index ${index + 1}`)
          }

          await ensureRemoteDir(sftp, path.posix.dirname(remotePath))

          if (!overwrite) {
            const exists = await remoteExists(sftp, remotePath)
            if (exists) {
              throw new Error(`remote file exists: ${remotePath}`)
            }
          }

          await fastPutWithTimeout(sftp, localPath, remotePath, timeoutMs)

          const stat = await fs.stat(localPath)
          const md5 = await computeFileMd5(localPath)
          uploadedFiles.push({
            index: index + 1,
            localPath,
            remotePath,
            sizeBytes: Number(stat.size || 0),
            md5
          })
        }

        const totalBytes = uploadedFiles.reduce((sum, item) => sum + Number(item.sizeBytes || 0), 0)
        return {
          ok: true,
          mode: 'upload',
          host,
          port,
          username,
          proxyUsed: proxy
            ? {
              server: proxy.server,
              host: proxy.host,
              port: proxy.port,
              hasAuth: Boolean(proxy.username || proxy.password)
            }
            : null,
          fileCount: uploadedFiles.length,
          totalBytes,
          remoteDir: remoteDir || path.posix.dirname(uploadedFiles[0]?.remotePath || ''),
          files: uploadedFiles,
          finishedAt: nowIso()
        }
      }
    )

    if (profile) {
      await updateProfileRunResult(profile.id, {
        host,
        port,
        username,
        proxy: proxy || null,
        timeoutMs,
        overwrite,
        uploadLocalPaths: localPaths,
        uploadRemoteDir: remoteDir,
        uploadRemotePaths: remotePaths,
        lastRunAt: nowIso(),
        lastRunMode: 'upload',
        lastFileCount: result.fileCount,
        lastTotalBytes: result.totalBytes,
        lastError: ''
      })
    }

    return {
      ...result,
      profileId: profile?.id || ''
    }
  } catch (error) {
    if (profile) {
      await updateProfileRunResult(profile.id, {
        lastRunAt: nowIso(),
        lastRunMode: 'upload',
        lastError: error?.message || String(error)
      })
    }
    throw error
  }
}

export async function uploadToConfluence(args = {}) {
  const localPathsInput = parseArrayInput(args.localPaths || args.localPath)
  if (!localPathsInput.length) {
    throw new Error('localPaths required')
  }
  const localPaths = await resolveLocalInputPaths(localPathsInput)

  const { profile, template, statePath, sessionHubPath } = await findSessionProfileAndTemplate(args)
  const uploadUrl = buildConfluenceUploadUrl(args)
  const timeoutMs = clampNumber(args.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000)
  const targetDir = toSafeString(args.targetDir)
  const comment = toSafeString(args.comment)
  const minorEdit = args.minorEdit == null ? true : Boolean(args.minorEdit)

  const requestApi = await getPlaywrightRequest()
  const contextOptions = {
    storageState: statePath,
    timeout: timeoutMs,
    ignoreHTTPSErrors: Boolean(template?.ignoreHTTPSErrors)
  }
  if (template?.userAgent) contextOptions.userAgent = toSafeString(template.userAgent)
  if (template?.extraHTTPHeaders && typeof template.extraHTTPHeaders === 'object') {
    contextOptions.extraHTTPHeaders = { ...template.extraHTTPHeaders }
  }
  if (template?.proxy?.server) {
    contextOptions.proxy = {
      server: toSafeString(template.proxy.server),
      username: toSafeString(template.proxy.username),
      password: toSafeString(template.proxy.password),
      bypass: toSafeString(template.proxy.bypass)
    }
  }

  const api = await requestApi.newContext(contextOptions)
  const uploaded = []
  try {
    for (let index = 0; index < localPaths.length; index += 1) {
      const localPath = localPaths[index]
      const fileBuffer = await fs.readFile(localPath)
      const fileName = targetDir
        ? `${targetDir.replace(/\/+$/g, '')}/${path.basename(localPath)}`
        : path.basename(localPath)

      const multipart = {
        file: {
          name: fileName,
          mimeType: 'application/octet-stream',
          buffer: fileBuffer
        },
        minorEdit: minorEdit ? 'true' : 'false'
      }
      if (comment) {
        multipart.comment = comment
      }

      const response = await api.post(uploadUrl, {
        headers: {
          'X-Atlassian-Token': 'no-check'
        },
        multipart
      })
      if (!response.ok()) {
        const text = await response.text()
        throw new Error(`Confluence upload failed (${response.status()}): ${text.slice(0, 300)}`)
      }
      let body = null
      try {
        body = await response.json()
      } catch {
        body = null
      }
      const stat = await fs.stat(localPath)
      uploaded.push({
        index: index + 1,
        localPath,
        fileName,
        sizeBytes: Number(stat.size || 0),
        status: response.status(),
        result: body
      })
    }
  } finally {
    await api.dispose()
  }

  const totalBytes = uploaded.reduce((sum, item) => sum + Number(item.sizeBytes || 0), 0)
  return {
    ok: true,
    mode: 'confluence-upload',
    uploadUrl,
    sessionHubPath,
    resolvedProfileId: toSafeString(profile?.id),
    sessionTemplateId: toSafeString(template?.id),
    statePath,
    fileCount: uploaded.length,
    totalBytes,
    files: uploaded,
    finishedAt: nowIso()
  }
}

export const handlers = {
  listProfiles,
  saveProfile,
  deleteProfile,
  importLegacyProfiles,
  listLocalEntries,
  listRemoteEntries,
  downloadFiles,
  uploadFiles,
  uploadToConfluence
}
