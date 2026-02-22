import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const dataRoot = path.join(pluginRoot, 'data')
const stateRoot = path.join(dataRoot, 'states')
const screenshotRoot = path.join(dataRoot, 'screenshots')
const storePath = path.join(dataRoot, 'mywork.json')
const loginProviderDefaultsPath = path.join(pluginRoot, 'defaults', 'login-providers.json')

const activeLoginSessions = new Map()
const activeRehydrateRuns = new Map()
const activeTemplatePreviews = new Map()
const activeSsoAutomations = new Map()

const FORBIDDEN_HEADER_NAMES = new Set([
  'host',
  'content-length',
  'connection',
  'upgrade',
  'transfer-encoding',
  'proxy-connection'
])

const MAX_TIMEOUT_MS = 120000
const SOCKS_PROTOCOLS = new Set(['socks', 'socks4', 'socks4a', 'socks5', 'socks5h'])
const STORE_SCHEMA_VERSION = 'mywork.v2'
const LOGIN_PROVIDER_SCHEMA_VERSION = 'mywork.login-providers.v1'
const DEFAULT_LOGIN_AUTOMATION_LABEL = '默认站点登录器'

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

const escapeRegexLiteral = (value) => String(value == null ? '' : value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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

const sanitizeDomains = (value) => {
  const list = parseArrayInput(value)
    .map((item) => item.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/^\./, '').toLowerCase())
    .filter(Boolean)
  return Array.from(new Set(list))
}

const sanitizeTags = (value) => {
  const list = parseArrayInput(value).map((item) => item.toLowerCase())
  return Array.from(new Set(list))
}

const sanitizeHeaderName = (value) => toSafeString(value).toLowerCase()

const sanitizeHeaders = (headers) => {
  const raw = asObject(headers)
  const normalized = {}

  Object.keys(raw).forEach((key) => {
    const name = sanitizeHeaderName(key)
    if (!name) return
    if (!/^[a-z0-9-]+$/.test(name)) return
    if (name.startsWith('sec-') || name.startsWith(':')) return
    if (FORBIDDEN_HEADER_NAMES.has(name)) return
    const value = raw[key]
    if (value == null) return
    const text = String(value)
    if (!text.trim().length) return
    normalized[name] = text
  })

  return normalized
}

const parseHeadersInput = (value) => {
  if (!value) return {}
  if (typeof value === 'object' && !Array.isArray(value)) {
    return sanitizeHeaders(value)
  }
  const raw = toSafeString(value)
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return sanitizeHeaders(parsed)
  } catch {
    return {}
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

const proxyProtocol = (server) => {
  const raw = toSafeString(server).toLowerCase()
  const match = raw.match(/^([a-z][a-z0-9+.-]*):\/\//)
  return match ? match[1] : 'http'
}

const proxyServerHasInlineAuth = (server) => {
  const raw = toSafeString(server)
  if (!raw) return false
  try {
    const url = new URL(raw)
    return Boolean(url.username || url.password)
  } catch {
    return /:\/\/[^/]*@/.test(raw)
  }
}

const assertChromiumProxySupported = (proxy) => {
  const server = toSafeString(proxy?.server)
  if (!server) return
  const protocol = proxyProtocol(server)
  const hasAuth = Boolean(
    toSafeString(proxy?.username)
    || toSafeString(proxy?.password)
    || proxyServerHasInlineAuth(server)
  )
  if (SOCKS_PROTOCOLS.has(protocol) && hasAuth) {
    const error = new Error(
      `当前 Chromium 不支持 ${protocol} 用户名/密码认证。` +
      '请改用无认证 SOCKS5，或改用 HTTP/HTTPS 代理，或先在本机做一层代理转发。'
    )
    error.code = 'UNSUPPORTED_PROXY_AUTH'
    throw error
  }
}

const sanitizeGeolocation = (value) => {
  const source = asObject(value)
  const latitude = Number(source.latitude)
  const longitude = Number(source.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  return {
    latitude,
    longitude,
    accuracy: clampNumber(source.accuracy, 1, 10000, 100)
  }
}

const sanitizeLoginProviderSelectors = (value, fallbackValue = {}) => {
  const source = asObject(value)
  const fallback = asObject(fallbackValue)
  return {
    loginReady: toSafeString(source.loginReady || fallback.loginReady),
    username: toSafeString(source.username || fallback.username),
    password: toSafeString(source.password || fallback.password),
    captchaImage: toSafeString(source.captchaImage || fallback.captchaImage),
    captchaInput: toSafeString(source.captchaInput || fallback.captchaInput),
    requestSmsButton: toSafeString(source.requestSmsButton || fallback.requestSmsButton),
    smsInput: toSafeString(source.smsInput || fallback.smsInput),
    submitButton: toSafeString(source.submitButton || fallback.submitButton)
  }
}

const sanitizeLoginProviderRequests = (value, fallbackValue = {}) => {
  const source = asObject(value)
  const fallback = asObject(fallbackValue)
  return {
    smsRequestUrlPattern: toSafeString(source.smsRequestUrlPattern || fallback.smsRequestUrlPattern),
    loginRequestUrlPattern: toSafeString(source.loginRequestUrlPattern || fallback.loginRequestUrlPattern)
  }
}

const sanitizeLoginProviderNavigation = (value, fallbackValue = {}) => {
  const source = asObject(value)
  const fallback = asObject(fallbackValue)
  const fallbackModeRaw = toSafeString(source.fallbackMode || fallback.fallbackMode).toLowerCase()
  const fallbackMode = ['confluence-oauth-init', 'none'].includes(fallbackModeRaw)
    ? fallbackModeRaw
    : 'none'
  return {
    fallbackMode,
    authorizeUrlPattern: toSafeString(source.authorizeUrlPattern || fallback.authorizeUrlPattern)
  }
}

const sanitizeLoginProviderInput = (input, existing, store = {}) => {
  const source = asObject(input)
  const fallback = asObject(existing)
  const preserveUpdatedAt = source.__preserveUpdatedAt === true
  const id = existing?.id
    || toSafeString(source.id)
    || uniqueId(store.loginProviders, source.name || 'provider')
  const createdAt = existing?.createdAt || nowIso()
  const entryModeRaw = toSafeString(source.entryMode || fallback.entryMode || 'sso-init').toLowerCase()
  const entryMode = ['auto', 'sso-init', 'authorize'].includes(entryModeRaw)
    ? entryModeRaw
    : 'sso-init'

  return {
    id,
    name: toSafeString(source.name || fallback.name || id),
    description: toSafeString(source.description || fallback.description),
    targetUrl: toSafeString(source.targetUrl || fallback.targetUrl),
    entryMode,
    ssoInitUrl: toSafeString(source.ssoInitUrl || fallback.ssoInitUrl),
    authorizeUrl: toSafeString(source.authorizeUrl || fallback.authorizeUrl),
    providerLoginUrlPattern: toSafeString(source.providerLoginUrlPattern || fallback.providerLoginUrlPattern),
    successUrlPattern: toSafeString(source.successUrlPattern || fallback.successUrlPattern),
    username: toSafeString(source.username || fallback.username),
    password: toSafeString(source.password || fallback.password),
    selectors: sanitizeLoginProviderSelectors(source.selectors, fallback.selectors),
    requests: sanitizeLoginProviderRequests(source.requests, fallback.requests),
    navigation: sanitizeLoginProviderNavigation(source.navigation, fallback.navigation),
    tags: sanitizeTags(source.tags ?? fallback.tags),
    createdAt,
    updatedAt: preserveUpdatedAt
      ? (toSafeString(source.updatedAt || fallback.updatedAt) || nowIso())
      : nowIso()
  }
}

const normalizeLoginProviderCatalog = (value) => {
  const source = asObject(value)
  const rawProviders = Array.isArray(source.providers) ? source.providers : []
  const providers = []
  rawProviders.forEach((item) => {
    const normalized = sanitizeLoginProviderInput(item, null, { loginProviders: providers })
    providers.push(normalized)
  })
  const requestedDefaultId = toSafeString(source.defaultProviderId)
  const defaultProviderId = providers.some((item) => item.id === requestedDefaultId)
    ? requestedDefaultId
    : (providers[0]?.id || '')
  return {
    schemaVersion: LOGIN_PROVIDER_SCHEMA_VERSION,
    defaultProviderId,
    providers
  }
}

const readBundledLoginProviderCatalog = async () => {
  try {
    const raw = await fs.readFile(loginProviderDefaultsPath, 'utf-8')
    return normalizeLoginProviderCatalog(JSON.parse(raw))
  } catch {
    return normalizeLoginProviderCatalog({})
  }
}

const mergeLoginProviders = (storedProviders, bundledProviders) => {
  const merged = []
  const pushProvider = (item) => {
    if (!item?.id || merged.some((existing) => existing.id === item.id)) return
    merged.push(item)
  }
  storedProviders.forEach((item) => pushProvider(item))
  bundledProviders.forEach((item) => pushProvider(item))
  return merged
}

const findLoginProvider = (store, providerId) => {
  const id = toSafeString(providerId)
  if (!id) return null
  return (Array.isArray(store?.loginProviders) ? store.loginProviders : [])
    .find((item) => toSafeString(item?.id) === id) || null
}

const resolveDefaultLoginProviderId = (store) => {
  const requested = toSafeString(store?.defaultLoginProviderId)
  if (requested && findLoginProvider(store, requested)) return requested
  return Array.isArray(store?.loginProviders) && store.loginProviders[0]
    ? toSafeString(store.loginProviders[0].id)
    : ''
}

const resolveTemplateLoginProvider = (store, templateSource = {}, overrides = {}) => {
  const template = asObject(templateSource)
  const overrideSource = asObject(overrides)
  const templateAutomation = asObject(template.loginAutomation)
  const providerId = toSafeString(
    overrideSource.providerId
    || overrideSource.presetId
    || templateAutomation.providerId
    || templateAutomation.presetId
    || store?.defaultLoginProviderId
  )
  return findLoginProvider(store, providerId) || findLoginProvider(store, resolveDefaultLoginProviderId(store)) || null
}

const sanitizeLoginAutomationInput = (input, existing, templateSource = {}, store = {}) => {
  const source = asObject(input)
  const fallback = asObject(existing)
  const template = asObject(templateSource)
  const provider = resolveTemplateLoginProvider(store, templateSource, source)
  const entryModeRaw = toSafeString(source.entryMode || fallback.entryMode || 'sso-init').toLowerCase()
  const entryMode = ['auto', 'sso-init', 'authorize'].includes(entryModeRaw)
    ? entryModeRaw
    : 'sso-init'

  return {
    enabled: source.enabled == null ? Boolean(fallback.enabled) : source.enabled === true,
    presetId: toSafeString(
      source.presetId
      || source.providerId
      || fallback.presetId
      || fallback.providerId
      || provider?.id
      || resolveDefaultLoginProviderId(store)
    ),
    label: toSafeString(source.label || fallback.label || provider?.name || DEFAULT_LOGIN_AUTOMATION_LABEL),
    targetUrl: toSafeString(source.targetUrl || fallback.targetUrl || provider?.targetUrl || template.previewUrl),
    entryMode,
    ssoInitUrl: toSafeString(source.ssoInitUrl || fallback.ssoInitUrl || provider?.ssoInitUrl),
    authorizeUrl: toSafeString(source.authorizeUrl || fallback.authorizeUrl || provider?.authorizeUrl),
    providerLoginUrlPattern: toSafeString(
      source.providerLoginUrlPattern
      || fallback.providerLoginUrlPattern
      || provider?.providerLoginUrlPattern
    ),
    successUrlPattern: toSafeString(source.successUrlPattern || fallback.successUrlPattern || provider?.successUrlPattern),
    profileId: toSafeString(source.profileId || fallback.profileId),
    profileName: toSafeString(source.profileName || fallback.profileName),
    saveProfile: source.saveProfile == null ? fallback.saveProfile !== false : source.saveProfile === true,
    keepBrowserOpen: source.keepBrowserOpen === true ? true : fallback.keepBrowserOpen === true,
    notes: toSafeString(source.notes || fallback.notes)
  }
}

const resolveTemplateLoginAutomation = (template, overrides = {}) => {
  const templateSource = asObject(template)
  return sanitizeLoginAutomationInput(
    { ...asObject(templateSource.loginAutomation), ...asObject(overrides) },
    templateSource.loginAutomation,
    templateSource,
    templateSource.__store || {}
  )
}

const defaultStore = (catalog = {}) => ({
  schemaVersion: STORE_SCHEMA_VERSION,
  createdAt: nowIso(),
  updatedAt: nowIso(),
  defaultLoginProviderId: toSafeString(catalog.defaultProviderId),
  loginProviders: Array.isArray(catalog.providers) ? catalog.providers : [],
  profiles: [],
  templates: []
})

const normalizeStore = (value, catalog = {}) => {
  const source = asObject(value)
  const rawProfiles = Array.isArray(source.profiles) ? source.profiles : []
  const rawTemplates = Array.isArray(source.templates) ? source.templates : []
  const storedProviders = []
  ;(Array.isArray(source.loginProviders) ? source.loginProviders : []).forEach((item) => {
    const normalized = sanitizeLoginProviderInput(
      { ...asObject(item), __preserveUpdatedAt: true },
      item,
      { loginProviders: storedProviders }
    )
    storedProviders.push(normalized)
  })
  const loginProviders = mergeLoginProviders(storedProviders, Array.isArray(catalog.providers) ? catalog.providers : [])
  const storeShell = {
    schemaVersion: STORE_SCHEMA_VERSION,
    createdAt: toSafeString(source.createdAt) || nowIso(),
    updatedAt: toSafeString(source.updatedAt) || nowIso(),
    defaultLoginProviderId: toSafeString(source.defaultLoginProviderId || source.defaultProviderId || catalog.defaultProviderId),
    loginProviders,
    profiles: [],
    templates: []
  }
  storeShell.defaultLoginProviderId = resolveDefaultLoginProviderId(storeShell)
  storeShell.profiles = rawProfiles.map((item) => sanitizeProfileInput(
    { ...asObject(item), __preserveUpdatedAt: true },
    item,
    storeShell
  ))
  storeShell.templates = rawTemplates.map((item) => {
    const normalized = sanitizeTemplateInput(
      { ...asObject(item), __store: storeShell, __preserveUpdatedAt: true },
      item,
      storeShell
    )
    return normalized
  })
  return storeShell
}

const ensureStore = async () => {
  await fs.mkdir(stateRoot, { recursive: true })
  await fs.mkdir(screenshotRoot, { recursive: true })
  if (!fsSync.existsSync(storePath)) {
    const bundledCatalog = await readBundledLoginProviderCatalog()
    const data = defaultStore(bundledCatalog)
    await fs.writeFile(storePath, JSON.stringify(data, null, 2), 'utf-8')
  }
}

const readStore = async () => {
  await ensureStore()
  const raw = await fs.readFile(storePath, 'utf-8')
  const parsed = JSON.parse(raw)
  const bundledCatalog = await readBundledLoginProviderCatalog()
  return normalizeStore(parsed, bundledCatalog)
}

const writeStore = async (store) => {
  const bundledCatalog = await readBundledLoginProviderCatalog()
  const next = normalizeStore(
    {
      ...asObject(store),
      createdAt: toSafeString(store?.createdAt) || nowIso(),
      updatedAt: nowIso()
    },
    bundledCatalog
  )
  await fs.writeFile(storePath, JSON.stringify(next, null, 2), 'utf-8')
  return next
}

const relativeStateFile = (profileId, input) => {
  const raw = toSafeString(input)
  const fallback = `${slugify(profileId, 'session')}.json`
  if (!raw) return fallback
  if (path.isAbsolute(raw)) return raw
  const normalized = raw.replace(/^\/+/, '')
  if (normalized.includes('..')) return fallback
  return normalized
}

const resolveStatePath = (profile) => {
  const file = relativeStateFile(profile?.id, profile?.stateFile)
  if (path.isAbsolute(file)) return file
  return path.join(stateRoot, file)
}

const sanitizeProfileInput = (input, existing, store) => {
  const source = asObject(input)
  const preserveUpdatedAt = source.__preserveUpdatedAt === true
  const id = existing?.id
    || toSafeString(source.id)
    || uniqueId(store.profiles, source.name || 'session')
  const createdAt = existing?.createdAt || nowIso()

  const verifySource = asObject(source.verify)
  const fallbackVerify = asObject(existing?.verify)
  const verify = {
    url: toSafeString(verifySource.url || source.verifyUrl || fallbackVerify.url),
    selector: toSafeString(verifySource.selector || source.verifySelector || fallbackVerify.selector),
    timeoutMs: clampNumber(
      verifySource.timeoutMs || source.verifyTimeoutMs || fallbackVerify.timeoutMs,
      1000,
      MAX_TIMEOUT_MS,
      15000
    )
  }

  return {
    id,
    name: toSafeString(source.name || existing?.name),
    loginUrl: toSafeString(source.loginUrl || existing?.loginUrl),
    domains: sanitizeDomains(source.domains ?? existing?.domains ?? source.domainsText),
    tags: sanitizeTags(source.tags ?? existing?.tags ?? source.tagsText),
    notes: toSafeString(source.notes || existing?.notes),
    ttlHours: clampNumber(source.ttlHours ?? existing?.ttlHours, 1, 24 * 90, 24 * 7),
    defaultTemplateId: toSafeString(source.defaultTemplateId || existing?.defaultTemplateId),
    stateFile: relativeStateFile(id, source.stateFile || existing?.stateFile),
    verify,
    createdAt,
    updatedAt: preserveUpdatedAt
      ? (toSafeString(source.updatedAt || existing?.updatedAt) || nowIso())
      : nowIso(),
    lastCapturedAt: existing?.lastCapturedAt || null,
    lastVerifiedAt: existing?.lastVerifiedAt || null,
    lastVerifiedResult: existing?.lastVerifiedResult || null
  }
}

const sanitizeTemplateInput = (input, existing, store) => {
  const source = asObject(input)
  const preserveUpdatedAt = source.__preserveUpdatedAt === true
  const id = existing?.id
    || toSafeString(source.id)
    || uniqueId(store.templates, source.name || 'context')
  const createdAt = existing?.createdAt || nowIso()

  const viewportSource = asObject(source.viewport)
  const viewportWidth = clampNumber(viewportSource.width || source.viewportWidth, 320, 3840, 1280)
  const viewportHeight = clampNumber(viewportSource.height || source.viewportHeight, 200, 2160, 900)

  const proxy = sanitizeProxy(source.proxy || existing?.proxy)
  const geolocation = sanitizeGeolocation(source.geolocation || existing?.geolocation)
  const permissions = Array.from(new Set(parseArrayInput(source.permissions ?? existing?.permissions)))
  const headers = sanitizeHeaders({
    ...(existing?.extraHTTPHeaders || {}),
    ...parseHeadersInput(source.extraHTTPHeaders || source.headersJson)
  })

  const colorSchemeRaw = toSafeString(source.colorScheme || existing?.colorScheme).toLowerCase()
  const colorScheme = ['light', 'dark', 'no-preference'].includes(colorSchemeRaw)
    ? colorSchemeRaw
    : ''
  const launchModeRaw = toSafeString(source.launchMode || existing?.launchMode).toLowerCase()
  const launchMode = launchModeRaw === 'persistent-context'
    ? 'persistent-context'
    : 'browser-context'
  const templateSeed = {
    ...asObject(existing),
    ...source,
    previewUrl: toSafeString(source.previewUrl || existing?.previewUrl)
  }

  return {
    id,
    name: toSafeString(source.name || existing?.name),
    description: toSafeString(source.description || existing?.description),
    userAgent: toSafeString(source.userAgent || existing?.userAgent),
    locale: toSafeString(source.locale || existing?.locale),
    timezoneId: toSafeString(source.timezoneId || existing?.timezoneId),
    viewport: {
      width: viewportWidth,
      height: viewportHeight
    },
    colorScheme,
    launchMode,
    previewUrl: toSafeString(source.previewUrl || existing?.previewUrl),
    ignoreHTTPSErrors: Boolean(source.ignoreHTTPSErrors ?? existing?.ignoreHTTPSErrors),
    permissions,
    geolocation,
    proxy,
    extraHTTPHeaders: headers,
    loginAutomation: sanitizeLoginAutomationInput(
      source.loginAutomation,
      existing?.loginAutomation,
      templateSeed,
      store
    ),
    createdAt,
    updatedAt: preserveUpdatedAt
      ? (toSafeString(source.updatedAt || existing?.updatedAt) || nowIso())
      : nowIso()
  }
}

const summaryState = async (statePath) => {
  try {
    if (!statePath || !fsSync.existsSync(statePath)) {
      return {
        hasState: false,
        statePath,
        cookieCount: 0,
        originCount: 0,
        mtimeMs: 0
      }
    }
    const raw = await fs.readFile(statePath, 'utf-8')
    const parsed = JSON.parse(raw)
    const cookies = Array.isArray(parsed?.cookies) ? parsed.cookies : []
    const origins = Array.isArray(parsed?.origins) ? parsed.origins : []
    const stat = await fs.stat(statePath)
    return {
      hasState: true,
      statePath,
      cookieCount: cookies.length,
      originCount: origins.length,
      mtimeMs: Number(stat.mtimeMs || 0)
    }
  } catch {
    return {
      hasState: false,
      statePath,
      cookieCount: 0,
      originCount: 0,
      mtimeMs: 0
    }
  }
}

const maskSecretText = (value) => {
  const text = String(value == null ? '' : value)
  if (!text) return ''
  if (text.length <= 6) return '***'
  return `${text.slice(0, 2)}***${text.slice(-2)}`
}

const isSensitiveStorageKey = (key) => {
  const name = toSafeString(key).toLowerCase()
  if (!name) return false
  return (
    name.includes('token')
    || name.includes('auth')
    || name.includes('secret')
    || name.includes('session')
    || name.includes('cookie')
    || name.includes('jwt')
  )
}

const enrichProfile = async (profile, withStateStats = true) => {
  const statePath = resolveStatePath(profile)
  const state = withStateStats
    ? await summaryState(statePath)
    : {
      hasState: fsSync.existsSync(statePath),
      statePath
    }
  return {
    ...profile,
    statePath,
    state
  }
}

const findProfile = (store, profileId) => {
  const id = toSafeString(profileId)
  return store.profiles.find((item) => toSafeString(item?.id) === id) || null
}

const findTemplate = (store, templateId) => {
  const id = toSafeString(templateId)
  return store.templates.find((item) => toSafeString(item?.id) === id) || null
}

const getPlaywright = async (ctx) => {
  if (ctx?.playwright?.chromium) {
    return ctx.playwright
  }
  return await import('playwright')
}

const parseUrlOrigin = (input) => {
  const raw = toSafeString(input)
  if (!raw) return ''
  try {
    return new URL(raw).origin
  } catch {
    return ''
  }
}

const compileRegex = (pattern, fallbackPattern) => {
  const raw = toSafeString(pattern || fallbackPattern)
  if (!raw) return null
  try {
    return new RegExp(raw)
  } catch (error) {
    throw new Error(`invalid regex "${raw}": ${error?.message || String(error)}`)
  }
}

const resolveUrl = (urlOrPath, baseUrl = '') => {
  const raw = toSafeString(urlOrPath)
  if (!raw) return ''
  try {
    return new URL(raw).toString()
  } catch {
    if (!baseUrl) {
      throw new Error(`cannot resolve relative URL without base: ${raw}`)
    }
    return new URL(raw, baseUrl).toString()
  }
}

const normalizeCaptchaCode = (value) => (
  String(value == null ? '' : value)
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 8)
    .toLowerCase()
)

const isProviderLoginUrlForSso = (urlText, config) => {
  if (!config?.providerLoginRegex) return false
  return config.providerLoginRegex.test(toSafeString(urlText))
}

const isLoginSuccessUrlForSso = (urlText, config) => {
  const currentUrl = toSafeString(urlText)
  if (!currentUrl) return false
  if (config?.successUrlRegex) {
    return config.successUrlRegex.test(currentUrl)
  }
  if (!config?.targetUrl) return false
  try {
    const target = new URL(config.targetUrl)
    const current = new URL(currentUrl)
    const text = `${current.pathname}${current.search}`.toLowerCase()
    return current.host === target.host && !/oauth\/login|\/login\.html|signin|authorize/.test(text)
  } catch {
    return false
  }
}

const isLikelyLoggedInOnTargetHostForSso = (urlText, config) => {
  const currentUrl = toSafeString(urlText)
  if (!currentUrl || !config?.targetUrl) return false
  try {
    const target = new URL(config.targetUrl)
    const current = new URL(currentUrl)
    if (target.host !== current.host) return false
    const text = `${current.pathname}${current.search}`.toLowerCase()
    if (/oauth\/login|\/login\.html|signin|oauth\/oauth\/authorize/.test(text)) return false
    return true
  } catch {
    return false
  }
}

const waitForSsoCondition = async (check, timeoutMs, intervalMs = 500) => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await check()) return true
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  return false
}

const parseApiResponse = (text) => {
  if (!toSafeString(text)) return null
  try {
    const parsed = JSON.parse(text)
    const success = parsed?.success === true || parsed?.code === 0 || parsed?.code === '0'
    return {
      success,
      code: parsed?.code,
      msg: toSafeString(parsed?.msg || parsed?.message),
      data: parsed?.data
    }
  } catch {
    return null
  }
}

const parseLoginResponse = (loginBody, pageUrl) => {
  const parsed = parseApiResponse(loginBody)
  if (!parsed) {
    return {
      ok: false,
      message: 'invalid login response body',
      authorizeUrl: ''
    }
  }
  const next = typeof parsed.data === 'string' ? toSafeString(parsed.data) : ''
  let authorizeUrl = ''
  if (next) {
    try {
      authorizeUrl = resolveUrl(next, pageUrl)
    } catch {
      authorizeUrl = ''
    }
  }
  return {
    ok: Boolean(parsed.success),
    message: parsed.msg || '',
    authorizeUrl
  }
}

const resolveSsoSelector = (config, key) => toSafeString(config?.selectors?.[key])

const requireSsoSelector = (config, key, label) => {
  const selector = resolveSsoSelector(config, key)
  if (!selector) {
    throw new Error(`${label} selector not configured for provider ${toSafeString(config?.providerId || 'default')}`)
  }
  return selector
}

const waitForSsoLoginReady = async (page, config) => {
  const readySelector = (
    resolveSsoSelector(config, 'loginReady')
    || resolveSsoSelector(config, 'username')
    || resolveSsoSelector(config, 'password')
  )
  if (!readySelector) {
    throw new Error(`loginReady selector not configured for provider ${toSafeString(config?.providerId || 'default')}`)
  }
  await page.waitForSelector(readySelector, { timeout: 120000 })
}

const buildConfluenceFallbackFromCurrent = (currentUrl, targetUrl) => {
  const current = new URL(currentUrl)
  const target = new URL(targetUrl)
  const osDestination = current.searchParams.get('os_destination') || `${target.pathname}${target.search}`
  const returnTo = osDestination.startsWith('/') ? osDestination : `/${osDestination}`
  return `${current.origin}/plugins/servlet/oauth/auth?return_to=${encodeURIComponent(returnTo)}`
}

const waitForProviderOrSuccessForSso = async (page, config, timeoutMs = 120000) => {
  return await waitForSsoCondition(
    async () => {
      const current = toSafeString(page?.url?.())
      return isProviderLoginUrlForSso(current, config) || isLoginSuccessUrlForSso(current, config)
    },
    timeoutMs,
    500
  )
}

const navigateToProviderLoginForSso = async (page, config) => {
  const hasTarget = Boolean(config.targetUrl)
  const targetOrigin = hasTarget ? parseUrlOrigin(config.targetUrl) : ''

  const ensureReached = async (label) => {
    const ok = await waitForProviderOrSuccessForSso(page, config, 120000)
    if (!ok) {
      throw new Error(`${label} did not reach provider-login/success. current url: ${toSafeString(page?.url?.())}`)
    }
  }

  if (config.entryMode === 'authorize') {
    await page.goto(config.authorizeUrl, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await ensureReached('authorize-url')
    return
  }

  if (config.entryMode === 'sso-init') {
    const initUrl = resolveUrl(config.ssoInitUrl, targetOrigin)
    await page.goto(initUrl, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await ensureReached('sso-init-url')
    return
  }

  if (hasTarget) {
    await page.goto(config.targetUrl, { waitUntil: 'domcontentloaded', timeout: 120000 })
    const current = toSafeString(page?.url?.())
    if (isProviderLoginUrlForSso(current, config) || isLoginSuccessUrlForSso(current, config)) {
      return
    }
  }

  if (config.ssoInitUrl) {
    const initUrl = resolveUrl(config.ssoInitUrl, targetOrigin)
    await page.goto(initUrl, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await ensureReached('sso-init-url(auto)')
    return
  }

  if (config.authorizeUrl) {
    await page.goto(config.authorizeUrl, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await ensureReached('authorize-url(auto)')
    return
  }

  if (
    hasTarget
    && config?.navigation?.fallbackMode === 'confluence-oauth-init'
    && /\/login\.action/i.test(toSafeString(page?.url?.()))
  ) {
    const fallback = buildConfluenceFallbackFromCurrent(toSafeString(page?.url?.()), config.targetUrl)
    await page.goto(fallback, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await ensureReached('confluence-fallback')
    return
  }

  throw new Error('unable to reach provider login automatically, provide ssoInitUrl/authorizeUrl')
}

const waitForSsoPostLoginLanding = async (page, config, timeoutMs) => {
  return await waitForSsoCondition(
    async () => {
      const current = toSafeString(page?.url?.())
      return isLoginSuccessUrlForSso(current, config) || isLikelyLoggedInOnTargetHostForSso(current, config)
    },
    timeoutMs,
    700
  )
}

const waitForSsoSuccessUrl = async (page, config, timeoutMs) => {
  return await waitForSsoCondition(
    async () => isLoginSuccessUrlForSso(toSafeString(page?.url?.()), config),
    timeoutMs,
    700
  )
}

const captureCaptchaImage = async (page, outputPath = '', config = {}) => {
  const captchaImageSelector = requireSsoSelector(config, 'captchaImage', 'captchaImage')
  const locator = page.locator(captchaImageSelector).first()
  await locator.waitFor({ state: 'visible', timeout: 30000 })
  const filePath = outputPath || path.join(screenshotRoot, `sso-captcha-${Date.now()}.png`)
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await locator.screenshot({ path: filePath })
  let captchaDataUrl = ''
  try {
    const bytes = await fs.readFile(filePath)
    captchaDataUrl = `data:image/png;base64,${bytes.toString('base64')}`
  } catch {
    captchaDataUrl = ''
  }
  return { filePath, captchaDataUrl }
}

const requestSsoSmsCode = async (page, imageCode, config) => {
  const captchaCode = normalizeCaptchaCode(imageCode)
  if (!captchaCode) {
    throw new Error('image captcha required')
  }
  const captchaInput = page.locator(requireSsoSelector(config, 'captchaInput', 'captchaInput'))
  const getCodeButton = page.locator(requireSsoSelector(config, 'requestSmsButton', 'requestSmsButton'))
  await captchaInput.waitFor({ state: 'visible', timeout: 30000 })
  await getCodeButton.waitFor({ state: 'visible', timeout: 30000 })
  await captchaInput.click()
  await captchaInput.fill('')
  await captchaInput.type(captchaCode, { delay: 90 })
  const value = normalizeCaptchaCode(await captchaInput.inputValue())
  if (value !== captchaCode) {
    throw new Error('captcha input mismatch, please retry')
  }
  await captchaInput.blur()
  await page.waitForTimeout(240)

  const smsRequestRegex = compileRegex(config?.requests?.smsRequestUrlPattern, '')
  const codeRespPromise = smsRequestRegex
    ? page
      .waitForResponse(
        (resp) => {
          const method = resp.request().method()
          return smsRequestRegex.test(resp.url()) && (method === 'POST' || method === 'GET')
        },
        { timeout: 20000 }
      )
      .catch(() => null)
    : Promise.resolve(null)

  await getCodeButton.click()
  const codeResp = await codeRespPromise
  if (!codeResp) {
    return {
      status: 0,
      url: '',
      body: '',
      parsed: null
    }
  }
  let body = ''
  try {
    body = await codeResp.text()
  } catch {
    body = ''
  }
  return {
    status: Number(codeResp.status() || 0),
    url: toSafeString(codeResp.url()),
    body,
    parsed: parseApiResponse(body)
  }
}

const hasVisibleSsoSelector = async (page, selector, timeoutMs = 800) => {
  const rawSelector = toSafeString(selector)
  if (!rawSelector) return false
  try {
    return await page.locator(rawSelector).first().isVisible({ timeout: timeoutMs })
  } catch {
    return false
  }
}

const submitPasswordOnlySso = async (page, config) => {
  const submitButton = page.locator(requireSsoSelector(config, 'submitButton', 'submitButton')).first()
  await submitButton.waitFor({ state: 'visible', timeout: 30000 })

  const loginRequestRegex = compileRegex(config?.requests?.loginRequestUrlPattern, '')
  const loginRespPromise = loginRequestRegex
    ? page.waitForResponse(
      (resp) => {
        const method = resp.request().method()
        return loginRequestRegex.test(resp.url()) && (method === 'POST' || method === 'GET')
      },
      { timeout: 30000 }
    ).catch(() => null)
    : Promise.resolve(null)

  await submitButton.click()

  const loginResp = await loginRespPromise
  if (loginResp) {
    const loginBody = await loginResp.text().catch(() => '')
    const parsed = parseLoginResponse(loginBody, toSafeString(page.url()))
    if (!parsed.ok) {
      throw new Error(`login rejected: ${parsed.message || 'unknown error'}`)
    }
  }

  const landed = await waitForSsoPostLoginLanding(page, config, config.timeoutMs)
  if (!landed) {
    throw new Error(`login not completed, current url: ${toSafeString(page.url())}`)
  }

  if (
    isLikelyLoggedInOnTargetHostForSso(toSafeString(page.url()), config)
    && !isLoginSuccessUrlForSso(toSafeString(page.url()), config)
    && config.targetUrl
  ) {
    try {
      await page.goto(config.targetUrl, { waitUntil: 'domcontentloaded', timeout: 120000 })
    } catch {
      // ignore navigation race
    }
  }

  const matchedSuccessUrl = await waitForSsoSuccessUrl(page, config, 10000)
  if (!matchedSuccessUrl && !isLikelyLoggedInOnTargetHostForSso(toSafeString(page.url()), config)) {
    throw new Error(`login not completed, current url: ${toSafeString(page.url())}`)
  }

  return {
    finalUrl: toSafeString(page.url()),
    matchedSuccessUrl
  }
}

const buildContextOptions = async (template, options = {}) => {
  const contextOptions = {}
  if (template?.userAgent) contextOptions.userAgent = template.userAgent
  if (template?.locale) contextOptions.locale = template.locale
  if (template?.timezoneId) contextOptions.timezoneId = template.timezoneId
  if (template?.viewport?.width && template?.viewport?.height) {
    contextOptions.viewport = {
      width: clampNumber(template.viewport.width, 320, 3840, 1280),
      height: clampNumber(template.viewport.height, 200, 2160, 900)
    }
  }
  if (template?.colorScheme) {
    contextOptions.colorScheme = template.colorScheme
  }
  if (template?.ignoreHTTPSErrors) {
    contextOptions.ignoreHTTPSErrors = true
  }
  if (template?.geolocation?.latitude != null && template?.geolocation?.longitude != null) {
    contextOptions.geolocation = {
      latitude: Number(template.geolocation.latitude),
      longitude: Number(template.geolocation.longitude),
      accuracy: clampNumber(template.geolocation.accuracy, 1, 10000, 100)
    }
  }

  const mergedHeaders = sanitizeHeaders({
    ...(template?.extraHTTPHeaders || {}),
    ...(parseHeadersInput(options.extraHTTPHeaders) || {})
  })
  if (Object.keys(mergedHeaders).length) {
    contextOptions.extraHTTPHeaders = mergedHeaders
  }

  const statePath = toSafeString(options.storageStatePath)
  if (statePath && fsSync.existsSync(statePath)) {
    contextOptions.storageState = statePath
  }

  return contextOptions
}

const buildLaunchOptions = (template, headless) => {
  const launchOptions = { headless: Boolean(headless) }
  if (template?.proxy?.server) {
    assertChromiumProxySupported(template.proxy)
    launchOptions.proxy = {
      server: template.proxy.server,
      username: template.proxy.username || undefined,
      password: template.proxy.password || undefined,
      bypass: template.proxy.bypass || undefined
    }
  }
  return launchOptions
}

const resolveLaunchMode = (template) => {
  return toSafeString(template?.launchMode) === 'persistent-context'
    ? 'persistent-context'
    : 'browser-context'
}

const createRuntime = async ({
  playwright,
  template,
  contextOptions,
  headless,
  runtimeKey
}) => {
  const launchMode = resolveLaunchMode(template)
  const launchOptions = buildLaunchOptions(template, headless)

  if (launchMode === 'persistent-context') {
    const runtimeDir = path.join(
      dataRoot,
      'persistent',
      `${slugify(runtimeKey, 'runtime')}-${Date.now()}-${randomBytes(3).toString('hex')}`
    )
    await fs.mkdir(runtimeDir, { recursive: true })

    try {
      const context = await playwright.chromium.launchPersistentContext(runtimeDir, {
        ...launchOptions,
        ...contextOptions
      })
      const cleanupRuntimeDir = async () => {
        await fs.rm(runtimeDir, { recursive: true, force: true })
      }
      try {
        context.on('close', () => {
          void cleanupRuntimeDir()
        })
      } catch {
        // ignore event binding errors
      }
      const page = context.pages()[0] || await context.newPage()
      return {
        launchMode: 'persistent-context',
        requestedLaunchMode: 'persistent-context',
        downgraded: false,
        browser: context.browser?.() || null,
        context,
        page,
        runtimeDir,
        close: async () => {
          try {
            await context.close()
          } finally {
            await cleanupRuntimeDir()
          }
        }
      }
    } catch (error) {
      const browser = await playwright.chromium.launch(launchOptions)
      const context = await browser.newContext(contextOptions)
      const page = await context.newPage()
      return {
        launchMode: 'browser-context',
        requestedLaunchMode: 'persistent-context',
        downgraded: true,
        downgradeReason: error?.message || String(error),
        browser,
        context,
        page,
        runtimeDir: '',
        close: async () => {
          await browser.close()
        }
      }
    }
  }

  const browser = await playwright.chromium.launch(launchOptions)
  const context = await browser.newContext(contextOptions)
  const page = await context.newPage()
  return {
    launchMode: 'browser-context',
    requestedLaunchMode: 'browser-context',
    downgraded: false,
    browser,
    context,
    page,
    runtimeDir: '',
    close: async () => {
      await browser.close()
    }
  }
}

const stopRuntimeAutoCleanup = (runtimeRecord) => {
  try {
    runtimeRecord?.stopAutoCleanup?.()
  } catch {
    // ignore cleanup stop errors
  }
}

const closeLoginInternal = async (loginSessionId) => {
  const id = toSafeString(loginSessionId)
  const session = activeLoginSessions.get(id)
  if (!session) return false
  activeLoginSessions.delete(id)
  stopRuntimeAutoCleanup(session)
  try {
    if (typeof session.close === 'function') {
      await session.close()
    } else if (session.browser?.close) {
      await session.browser.close()
    } else if (session.context?.close) {
      await session.context.close()
    }
  } catch {
    // ignore close errors
  }
  return true
}

const closeRehydrateRunInternal = async (runId) => {
  const id = toSafeString(runId)
  const run = activeRehydrateRuns.get(id)
  if (!run) return false
  activeRehydrateRuns.delete(id)
  stopRuntimeAutoCleanup(run)
  try {
    if (typeof run.close === 'function') {
      await run.close()
    } else if (run.browser?.close) {
      await run.browser.close()
    } else if (run.context?.close) {
      await run.context.close()
    }
  } catch {
    // ignore close errors
  }
  return true
}

const closeTemplatePreviewInternal = async (previewId) => {
  const id = toSafeString(previewId)
  const preview = activeTemplatePreviews.get(id)
  if (!preview) return false
  activeTemplatePreviews.delete(id)
  stopRuntimeAutoCleanup(preview)
  try {
    if (typeof preview.close === 'function') {
      await preview.close()
    } else if (preview.browser?.close) {
      await preview.browser.close()
    } else if (preview.context?.close) {
      await preview.context.close()
    }
  } catch {
    // ignore close errors
  }
  return true
}

const closeSsoAutomationInternal = async (runId) => {
  const id = toSafeString(runId)
  const run = activeSsoAutomations.get(id)
  if (!run) return false
  activeSsoAutomations.delete(id)
  stopRuntimeAutoCleanup(run)
  try {
    if (typeof run.close === 'function') {
      await run.close()
    } else if (run.browser?.close) {
      await run.browser.close()
    } else if (run.context?.close) {
      await run.context.close()
    }
  } catch {
    // ignore close errors
  }
  return true
}

const closeWhenNoPages = (context, closeFn) => {
  try {
    const pages = context?.pages?.()
    if (!Array.isArray(pages) || pages.length > 0) return
  } catch {
    // ignore page read errors
  }
  void closeFn()
}

const bindAutoCloseOnPageClose = (context, closeFn) => {
  const attach = (page) => {
    if (!page?.on) return
    try {
      page.on('close', () => {
        closeWhenNoPages(context, closeFn)
      })
    } catch {
      // ignore listener errors
    }
  }

  try {
    const pages = context?.pages?.() || []
    pages.forEach((page) => attach(page))
  } catch {
    // ignore page read errors
  }

  try {
    context?.on?.('page', (page) => attach(page))
  } catch {
    // ignore listener errors
  }
}

const bindRuntimeAutoCleanup = (context, closeFn) => {
  bindAutoCloseOnPageClose(context, closeFn)
  let stopped = false
  let checking = false

  const checkNoPages = async () => {
    if (stopped || checking) return
    checking = true
    try {
      const pages = context?.pages?.()
      if (Array.isArray(pages) && pages.length === 0) {
        await closeFn()
      }
    } catch {
      // ignore page read errors
    } finally {
      checking = false
    }
  }

  const timer = setInterval(() => {
    void checkNoPages()
  }, 1200)
  if (typeof timer?.unref === 'function') {
    timer.unref()
  }

  const stop = () => {
    if (stopped) return
    stopped = true
    clearInterval(timer)
  }

  try {
    context?.on?.('close', stop)
  } catch {
    // ignore listener errors
  }

  return stop
}

const resolveVerifyInput = (args, profile) => {
  const verifyArg = asObject(args.verify)
  const profileVerify = asObject(profile?.verify)
  return {
    urlIncludes: toSafeString(verifyArg.urlIncludes || verifyArg.url || profileVerify.url),
    selector: toSafeString(verifyArg.selector || profileVerify.selector),
    timeoutMs: clampNumber(
      verifyArg.timeoutMs || profileVerify.timeoutMs,
      1000,
      MAX_TIMEOUT_MS,
      15000
    )
  }
}

const runVerify = async (page, verifyInput) => {
  const result = {
    ok: true,
    checks: [],
    finalUrl: toSafeString(page?.url?.())
  }

  const selector = toSafeString(verifyInput.selector)
  if (selector) {
    try {
      await page.waitForSelector(selector, { timeout: verifyInput.timeoutMs })
      result.checks.push({ type: 'selector', ok: true, selector })
    } catch (error) {
      result.ok = false
      result.checks.push({
        type: 'selector',
        ok: false,
        selector,
        message: error?.message || String(error)
      })
    }
  }

  const urlIncludes = toSafeString(verifyInput.urlIncludes)
  if (urlIncludes) {
    const url = toSafeString(page?.url?.())
    const ok = url.includes(urlIncludes)
    if (!ok) result.ok = false
    result.checks.push({
      type: 'urlIncludes',
      ok,
      expected: urlIncludes,
      actual: url
    })
  }

  result.finalUrl = toSafeString(page?.url?.())
  return result
}

const saveContextStateAsProfile = async ({
  context,
  store,
  profileId,
  profileName,
  loginUrl,
  templateId,
  tags = [],
  notes = ''
}) => {
  if (!context) {
    throw new Error('context required for saving profile state')
  }
  const existing = profileId ? findProfile(store, profileId) : null
  if (profileId && !existing) {
    throw new Error(`profile not found: ${profileId}`)
  }
  const finalLoginUrl = toSafeString(loginUrl)
  const origin = parseUrlOrigin(finalLoginUrl)
  const normalized = sanitizeProfileInput(
    {
      id: profileId || undefined,
      name: toSafeString(profileName || existing?.name || 'sso-session'),
      loginUrl: finalLoginUrl || existing?.loginUrl,
      domains: origin ? [origin] : (existing?.domains || []),
      tags: Array.isArray(tags) ? tags : [],
      notes: toSafeString(notes || existing?.notes || ''),
      ttlHours: existing?.ttlHours || (24 * 7),
      defaultTemplateId: toSafeString(templateId || existing?.defaultTemplateId || ''),
      verify: {
        ...(asObject(existing?.verify)),
        url: finalLoginUrl || toSafeString(existing?.verify?.url || existing?.loginUrl),
        selector: toSafeString(existing?.verify?.selector)
      }
    },
    existing,
    store
  )

  const statePath = resolveStatePath(normalized)
  await fs.mkdir(path.dirname(statePath), { recursive: true })
  await context.storageState({ path: statePath })
  const stateStat = await summaryState(statePath)
  normalized.lastCapturedAt = nowIso()
  normalized.updatedAt = nowIso()

  const index = store.profiles.findIndex((item) => toSafeString(item?.id) === normalized.id)
  if (index >= 0) {
    store.profiles.splice(index, 1, normalized)
  } else {
    store.profiles.push(normalized)
  }
  await writeStore(store)
  return {
    profile: await enrichProfile(normalized, true),
    statePath,
    cookieCount: Number(stateStat.cookieCount || 0),
    originCount: Number(stateStat.originCount || 0)
  }
}

export async function listProfiles(args = {}) {
  const withStateStats = args?.withStateStats !== false
  const store = await readStore()
  const profiles = await Promise.all(
    store.profiles
      .slice()
      .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
      .map((item) => enrichProfile(item, withStateStats))
  )
  return {
    ok: true,
    profiles,
    activeLoginSessions: Array.from(activeLoginSessions.values()).map((item) => ({
      loginSessionId: item.loginSessionId,
      profileId: item.profileId,
      loginUrl: item.loginUrl,
      currentUrl: toSafeString(item.page?.url?.()),
      startedAt: item.startedAt
    }))
  }
}

export async function readState(args = {}) {
  const profileId = toSafeString(args?.profileId || args?.id)
  if (!profileId) {
    throw new Error('profileId required')
  }
  const store = await readStore()
  const profile = findProfile(store, profileId)
  if (!profile) {
    throw new Error(`profile not found: ${profileId}`)
  }

  const statePath = resolveStatePath(profile)
  if (!fsSync.existsSync(statePath)) {
    throw new Error(`state file not found: ${statePath}`)
  }

  const raw = await fs.readFile(statePath, 'utf-8')
  const parsed = JSON.parse(raw)
  const maskSensitive = args?.maskSensitive !== false
  const maxCookies = clampNumber(args?.maxCookies, 1, 500, 50)
  const maxOrigins = clampNumber(args?.maxOrigins, 1, 200, 20)
  const maxEntriesPerOrigin = clampNumber(args?.maxEntriesPerOrigin, 1, 200, 40)
  const maxRawChars = clampNumber(args?.maxRawChars, 1000, 500000, 120000)

  const cookiesRaw = Array.isArray(parsed?.cookies) ? parsed.cookies : []
  const originsRaw = Array.isArray(parsed?.origins) ? parsed.origins : []

  const cookiesPreview = cookiesRaw.slice(0, maxCookies).map((item) => {
    const cookie = asObject(item)
    const value = toSafeString(cookie.value)
    return {
      name: toSafeString(cookie.name),
      domain: toSafeString(cookie.domain),
      path: toSafeString(cookie.path),
      value: maskSensitive ? maskSecretText(value) : value,
      expires: cookie.expires,
      httpOnly: Boolean(cookie.httpOnly),
      secure: Boolean(cookie.secure),
      sameSite: toSafeString(cookie.sameSite)
    }
  })

  const originsPreview = originsRaw.slice(0, maxOrigins).map((originItem) => {
    const originObj = asObject(originItem)
    const entries = Array.isArray(originObj.localStorage) ? originObj.localStorage : []
    return {
      origin: toSafeString(originObj.origin),
      localStorage: entries.slice(0, maxEntriesPerOrigin).map((entry) => {
        const item = asObject(entry)
        const key = toSafeString(item.name)
        const rawValue = toSafeString(item.value)
        const value = (maskSensitive && isSensitiveStorageKey(key))
          ? maskSecretText(rawValue)
          : rawValue
        return { name: key, value }
      })
    }
  })

  let rawPreviewText = raw
  if (rawPreviewText.length > maxRawChars) {
    rawPreviewText = `${rawPreviewText.slice(0, maxRawChars)}\n...<truncated>`
  }

  return {
    ok: true,
    profileId,
    statePath,
    cookieCount: cookiesRaw.length,
    originCount: originsRaw.length,
    cookiesPreview,
    originsPreview,
    rawPreviewText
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

  if (!existing && store.profiles.some((item) => toSafeString(item?.id) === normalized.id)) {
    normalized.id = uniqueId(store.profiles, normalized.id)
    normalized.stateFile = relativeStateFile(normalized.id, normalized.stateFile)
  }

  if (existingIndex >= 0) {
    store.profiles.splice(existingIndex, 1, normalized)
  } else {
    store.profiles.push(normalized)
  }
  await writeStore(store)
  return {
    ok: true,
    profile: await enrichProfile(normalized, true)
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
    throw new Error(`profile not found: ${profileId}`)
  }
  const profile = store.profiles[idx]
  store.profiles.splice(idx, 1)
  await writeStore(store)

  const sessionsToClose = Array.from(activeLoginSessions.values())
    .filter((session) => session.profileId === profileId)
    .map((session) => session.loginSessionId)
  await Promise.all(sessionsToClose.map((id) => closeLoginInternal(id)))

  const removeStateFile = args?.removeStateFile === true
  const statePath = resolveStatePath(profile)
  if (removeStateFile && statePath && fsSync.existsSync(statePath)) {
    try {
      await fs.unlink(statePath)
    } catch {
      // ignore unlink errors
    }
  }

  return {
    ok: true,
    profileId,
    removedStateFile: removeStateFile
  }
}

export async function listTemplates() {
  const store = await readStore()
  const templates = store.templates
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
  return {
    ok: true,
    defaultLoginProviderId: resolveDefaultLoginProviderId(store),
    loginProviders: store.loginProviders.slice(),
    templates: templates.map((item) => ({
      ...item,
      loginAutomation: resolveTemplateLoginAutomation({ ...item, __store: store })
    }))
  }
}

export async function saveLoginProvider(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args?.id)
  const existingIndex = rawId
    ? store.loginProviders.findIndex((item) => toSafeString(item?.id) === rawId)
    : -1
  const existing = existingIndex >= 0 ? store.loginProviders[existingIndex] : null
  const normalized = sanitizeLoginProviderInput(args, existing, store)
  if (!normalized.name) {
    throw new Error('loginProvider.name required')
  }

  if (!existing && store.loginProviders.some((item) => toSafeString(item?.id) === normalized.id)) {
    normalized.id = uniqueId(store.loginProviders, normalized.id)
  }

  if (existingIndex >= 0) {
    store.loginProviders.splice(existingIndex, 1, normalized)
  } else {
    store.loginProviders.push(normalized)
  }

  if (args?.makeDefault === true || !resolveDefaultLoginProviderId(store)) {
    store.defaultLoginProviderId = normalized.id
  }

  const nextStore = await writeStore(store)
  return {
    ok: true,
    defaultLoginProviderId: resolveDefaultLoginProviderId(nextStore),
    loginProvider: findLoginProvider(nextStore, normalized.id)
  }
}

export async function deleteLoginProvider(args = {}) {
  const loginProviderId = toSafeString(args?.id || args?.loginProviderId || args?.providerId)
  if (!loginProviderId) {
    throw new Error('loginProviderId required')
  }

  const bundledCatalog = await readBundledLoginProviderCatalog()
  if ((bundledCatalog.providers || []).some((item) => toSafeString(item?.id) === loginProviderId)) {
    throw new Error(`builtin login provider cannot be deleted: ${loginProviderId}`)
  }

  const store = await readStore()
  const existingIndex = store.loginProviders.findIndex((item) => toSafeString(item?.id) === loginProviderId)
  if (existingIndex < 0) {
    throw new Error(`login provider not found: ${loginProviderId}`)
  }

  store.loginProviders.splice(existingIndex, 1)
  store.defaultLoginProviderId = resolveDefaultLoginProviderId(store)
  const replacementProviderId = resolveDefaultLoginProviderId(store)

  store.templates = store.templates.map((template) => {
    const currentAutomation = asObject(template?.loginAutomation)
    const currentProviderId = toSafeString(currentAutomation.presetId || currentAutomation.providerId)
    if (currentProviderId !== loginProviderId) return template
    return sanitizeTemplateInput(
      {
        ...asObject(template),
        loginAutomation: {
          ...currentAutomation,
          presetId: replacementProviderId || undefined,
          providerId: replacementProviderId || undefined,
          label: '',
          targetUrl: currentAutomation.targetUrl || template?.previewUrl || '',
          entryMode: currentAutomation.entryMode || '',
          ssoInitUrl: currentAutomation.ssoInitUrl || '',
          authorizeUrl: currentAutomation.authorizeUrl || '',
          providerLoginUrlPattern: '',
          successUrlPattern: currentAutomation.successUrlPattern || '',
          notes: currentAutomation.notes || ''
        }
      },
      template,
      store
    )
  })

  const nextStore = await writeStore(store)
  return {
    ok: true,
    loginProviderId,
    defaultLoginProviderId: resolveDefaultLoginProviderId(nextStore)
  }
}

export async function createJenkinsLoginProvider(args = {}) {
  const sessionTemplateId = toSafeString(args?.sessionTemplateId || args?.templateId)
  const baseUrl = toSafeString(args?.baseUrl).replace(/\/+$/g, '')
  if (!sessionTemplateId) {
    throw new Error('sessionTemplateId required')
  }
  if (!baseUrl) {
    throw new Error('baseUrl required')
  }

  const parsedBaseUrl = (() => {
    try {
      return new URL(baseUrl)
    } catch {
      return null
    }
  })()
  if (!parsedBaseUrl) {
    throw new Error(`invalid Jenkins baseUrl: ${baseUrl}`)
  }

  const store = await readStore()
  const template = findTemplate(store, sessionTemplateId)
  if (!template) {
    throw new Error(`template not found: ${sessionTemplateId}`)
  }

  const targetName = toSafeString(args?.targetName || args?.name || parsedBaseUrl.hostname || 'Jenkins')
  const targetUrl = `${baseUrl}/`
  const loginBasePattern = escapeRegexLiteral(baseUrl)
  const existingId = toSafeString(args?.providerId)
  const providerId = existingId || `jenkins-${slugify(args?.targetId || targetName || parsedBaseUrl.hostname, 'login')}`
  const existingProvider = findLoginProvider(store, providerId)

  const provider = sanitizeLoginProviderInput({
    id: providerId,
    name: `${targetName} Jenkins 登录`,
    description: '由 Jenkins 部署入口自动生成的登录器，适用于标准账号密码登录页。',
    targetUrl,
    entryMode: 'auto',
    providerLoginUrlPattern: `${loginBasePattern}/login(?:[/?#].*)?$`,
    successUrlPattern: `${loginBasePattern}(?!/login(?:[/?#]|$)).*`,
    selectors: {
      loginReady: 'input[name="j_username"], #j_username, input[name="username"]',
      username: 'input[name="j_username"], #j_username, input[name="username"]',
      password: 'input[name="j_password"], #j_password, input[type="password"]',
      captchaImage: '',
      captchaInput: '',
      requestSmsButton: '',
      smsInput: '',
      submitButton: 'button[type="submit"], form button[type="submit"], input[type="submit"]'
    },
    requests: {
      smsRequestUrlPattern: '',
      loginRequestUrlPattern: ''
    },
    navigation: {
      fallbackMode: 'none',
      authorizeUrlPattern: ''
    },
    tags: ['jenkins', 'password']
  }, existingProvider, store)

  if (existingProvider) {
    const providerIndex = store.loginProviders.findIndex((item) => toSafeString(item?.id) === provider.id)
    if (providerIndex >= 0) {
      store.loginProviders.splice(providerIndex, 1, provider)
    }
  } else {
    store.loginProviders.push(provider)
  }

  const templateIndex = store.templates.findIndex((item) => toSafeString(item?.id) === sessionTemplateId)
  const currentAutomation = resolveTemplateLoginAutomation({ ...template, __store: store })
  const nextAutomation = sanitizeLoginAutomationInput(
    {
      ...currentAutomation,
      enabled: true,
      presetId: provider.id,
      providerId: provider.id,
      label: provider.name,
      targetUrl,
      entryMode: provider.entryMode,
      ssoInitUrl: '',
      authorizeUrl: '',
      providerLoginUrlPattern: provider.providerLoginUrlPattern,
      successUrlPattern: provider.successUrlPattern,
      notes: toSafeString(currentAutomation.notes) || `Generated from Jenkins target ${targetName}`
    },
    template?.loginAutomation,
    template,
    store
  )

  if (templateIndex >= 0) {
    store.templates.splice(templateIndex, 1, sanitizeTemplateInput(
      {
        ...template,
        loginAutomation: nextAutomation
      },
      template,
      store
    ))
  }

  const nextStore = await writeStore(store)
  return {
    ok: true,
    targetName,
    loginProvider: findLoginProvider(nextStore, provider.id),
    template: {
      ...findTemplate(nextStore, sessionTemplateId),
      loginAutomation: resolveTemplateLoginAutomation({
        ...findTemplate(nextStore, sessionTemplateId),
        __store: nextStore
      })
    }
  }
}

export async function getTemplate(args = {}) {
  const templateId = toSafeString(args?.templateId || args?.id)
  if (!templateId) {
    throw new Error('templateId required')
  }
  const store = await readStore()
  const template = findTemplate(store, templateId)
  if (!template) {
    throw new Error(`template not found: ${templateId}`)
  }
  return {
    ok: true,
    defaultLoginProviderId: resolveDefaultLoginProviderId(store),
    loginProviders: store.loginProviders.slice(),
    template: {
      ...template,
      loginAutomation: resolveTemplateLoginAutomation({ ...template, __store: store })
    }
  }
}

export async function saveTemplate(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args?.id)
  const existingIndex = rawId
    ? store.templates.findIndex((item) => toSafeString(item?.id) === rawId)
    : -1
  const existing = existingIndex >= 0 ? store.templates[existingIndex] : null
  const normalized = sanitizeTemplateInput(args, existing, store)
  if (!normalized.name) {
    throw new Error('template.name required')
  }

  if (!existing && store.templates.some((item) => toSafeString(item?.id) === normalized.id)) {
    normalized.id = uniqueId(store.templates, normalized.id)
  }

  if (existingIndex >= 0) {
    store.templates.splice(existingIndex, 1, normalized)
  } else {
    store.templates.push(normalized)
  }

  const hasApplyProfileIds = Array.isArray(args?.applyProfileIds)
  if (hasApplyProfileIds) {
    const bindSet = new Set(
      args.applyProfileIds
        .map((item) => toSafeString(item))
        .filter(Boolean)
    )
    store.profiles = store.profiles.map((profile) => {
      const profileId = toSafeString(profile?.id)
      const currentTemplateId = toSafeString(profile?.defaultTemplateId)
      const shouldBind = bindSet.has(profileId)
      const isBoundToThis = currentTemplateId === normalized.id
      if (shouldBind && !isBoundToThis) {
        return {
          ...profile,
          defaultTemplateId: normalized.id,
          updatedAt: nowIso()
        }
      }
      if (!shouldBind && isBoundToThis) {
        return {
          ...profile,
          defaultTemplateId: '',
          updatedAt: nowIso()
        }
      }
      return profile
    })
  }

  await writeStore(store)
  const boundProfileIds = store.profiles
    .filter((profile) => toSafeString(profile?.defaultTemplateId) === normalized.id)
    .map((profile) => toSafeString(profile?.id))
    .filter(Boolean)
  return {
    ok: true,
    template: normalized,
    boundProfileIds
  }
}

export async function deleteTemplate(args = {}) {
  const templateId = toSafeString(args?.templateId || args?.id)
  if (!templateId) {
    throw new Error('templateId required')
  }
  const store = await readStore()
  const idx = store.templates.findIndex((item) => toSafeString(item?.id) === templateId)
  if (idx < 0) {
    throw new Error(`template not found: ${templateId}`)
  }
  store.templates.splice(idx, 1)
  store.profiles = store.profiles.map((profile) => {
    if (toSafeString(profile?.defaultTemplateId) !== templateId) return profile
    return {
      ...profile,
      defaultTemplateId: '',
      updatedAt: nowIso()
    }
  })
  await writeStore(store)
  return {
    ok: true,
    templateId
  }
}

export async function listActiveLoginSessions() {
  return {
    ok: true,
    sessions: Array.from(activeLoginSessions.values()).map((item) => ({
      loginSessionId: item.loginSessionId,
      profileId: item.profileId,
      templateId: item.templateId || '',
      launchMode: item.launchMode || 'browser-context',
      loginUrl: item.loginUrl,
      currentUrl: toSafeString(item.page?.url?.()),
      startedAt: item.startedAt
    }))
  }
}

export async function beginLoginSession(args = {}, ctx = {}) {
  const profileId = toSafeString(args?.profileId)
  if (!profileId) {
    throw new Error('profileId required')
  }

  const store = await readStore()
  const profile = findProfile(store, profileId)
  if (!profile) {
    throw new Error(`profile not found: ${profileId}`)
  }
  const templateIdInput = toSafeString(args?.templateId)
  const useProfileDefaultTemplate = args?.useProfileDefaultTemplate === true
  const templateId = templateIdInput || (useProfileDefaultTemplate ? toSafeString(profile.defaultTemplateId) : '')
  const template = templateId ? findTemplate(store, templateId) : null
  if (templateId && !template) {
    throw new Error(`template not found: ${templateId}`)
  }

  const loginUrl = toSafeString(args?.loginUrl || profile.loginUrl)
  if (!loginUrl) {
    throw new Error('loginUrl required (profile.loginUrl is empty)')
  }

  const existing = Array.from(activeLoginSessions.values()).find((item) => item.profileId === profileId)
  if (existing) {
    await closeLoginInternal(existing.loginSessionId)
  }

  const playwright = await getPlaywright(ctx)
  const contextOptions = await buildContextOptions(template, {})
  const runtime = await createRuntime({
    playwright,
    template,
    contextOptions,
    headless: false,
    runtimeKey: `login-${profileId}`
  })
  const browser = runtime.browser
  const context = runtime.context
  const page = runtime.page
  await page.goto(loginUrl, { waitUntil: 'domcontentloaded' })

  const loginSessionId = randomId('login')
  const sessionRecord = {
    loginSessionId,
    profileId,
    templateId: template?.id || '',
    loginUrl,
    launchMode: runtime.launchMode,
    requestedLaunchMode: runtime.requestedLaunchMode,
    downgraded: Boolean(runtime.downgraded),
    downgradeReason: runtime.downgradeReason || '',
    runtimeDir: runtime.runtimeDir || '',
    browser,
    context,
    page,
    close: runtime.close,
    stopAutoCleanup: null,
    startedAt: nowIso()
  }
  activeLoginSessions.set(loginSessionId, sessionRecord)
  sessionRecord.stopAutoCleanup = bindRuntimeAutoCleanup(context, async () => {
    await closeLoginInternal(loginSessionId)
  })

  const clearSession = () => {
    stopRuntimeAutoCleanup(sessionRecord)
    activeLoginSessions.delete(loginSessionId)
  }
  try {
    context.on('close', clearSession)
  } catch {
    // ignore event binding errors
  }
  if (browser?.on) {
    browser.on('disconnected', clearSession)
  }

  return {
    ok: true,
    loginSession: {
      loginSessionId,
      profileId,
      templateId: template?.id || '',
      launchMode: runtime.launchMode,
      requestedLaunchMode: runtime.requestedLaunchMode,
      downgraded: Boolean(runtime.downgraded),
      downgradeReason: runtime.downgradeReason || '',
      loginUrl,
      currentUrl: toSafeString(page.url()),
      startedAt: sessionRecord.startedAt
    }
  }
}

export async function captureLoginState(args = {}) {
  const loginSessionId = toSafeString(args?.loginSessionId)
  const profileId = toSafeString(args?.profileId)
  let session = null
  if (loginSessionId) {
    session = activeLoginSessions.get(loginSessionId) || null
  }
  if (!session && profileId) {
    session = Array.from(activeLoginSessions.values()).find((item) => item.profileId === profileId) || null
  }
  if (!session) {
    throw new Error('active login session not found (provide loginSessionId or profileId)')
  }

  const store = await readStore()
  const profile = findProfile(store, session.profileId)
  if (!profile) {
    throw new Error(`profile not found: ${session.profileId}`)
  }

  const statePath = resolveStatePath(profile)
  await fs.mkdir(path.dirname(statePath), { recursive: true })
  await session.context.storageState({ path: statePath })
  const stateStat = await summaryState(statePath)

  const idx = store.profiles.findIndex((item) => toSafeString(item?.id) === profile.id)
  const updatedProfile = {
    ...profile,
    stateFile: relativeStateFile(profile.id, profile.stateFile),
    updatedAt: nowIso(),
    lastCapturedAt: nowIso()
  }
  if (idx >= 0) {
    store.profiles.splice(idx, 1, updatedProfile)
    await writeStore(store)
  }

  if (args?.closeAfterCapture === true) {
    await closeLoginInternal(session.loginSessionId)
  }

  return {
    ok: true,
    profileId: profile.id,
    loginSessionId: session.loginSessionId,
    statePath,
    cookieCount: Number(stateStat.cookieCount || 0),
    originCount: Number(stateStat.originCount || 0),
    currentUrl: toSafeString(session.page?.url?.())
  }
}

export async function closeLoginSession(args = {}) {
  const loginSessionId = toSafeString(args?.loginSessionId)
  const profileId = toSafeString(args?.profileId)
  if (!loginSessionId && !profileId) {
    throw new Error('loginSessionId or profileId required')
  }
  let ids = []
  if (loginSessionId) {
    ids = [loginSessionId]
  } else {
    ids = Array.from(activeLoginSessions.values())
      .filter((item) => item.profileId === profileId)
      .map((item) => item.loginSessionId)
  }

  const closed = []
  for (const id of ids) {
    const ok = await closeLoginInternal(id)
    if (ok) closed.push(id)
  }

  return {
    ok: true,
    closedLoginSessionIds: closed
  }
}

export async function rehydrateSession(args = {}, ctx = {}) {
  const profileId = toSafeString(args?.profileId)
  if (!profileId) {
    throw new Error('profileId required')
  }
  const store = await readStore()
  const profile = findProfile(store, profileId)
  if (!profile) {
    throw new Error(`profile not found: ${profileId}`)
  }
  const statePath = resolveStatePath(profile)
  if (!fsSync.existsSync(statePath)) {
    const error = new Error(`state file not found: ${statePath}`)
    error.code = 'STATE_NOT_FOUND'
    throw error
  }

  const templateId = toSafeString(args?.templateId || profile.defaultTemplateId)
  const template = templateId ? findTemplate(store, templateId) : null
  if (templateId && !template) {
    throw new Error(`template not found: ${templateId}`)
  }

  const playwright = await getPlaywright(ctx)
  const headless = args?.headless !== false
  const keepOpen = args?.keepOpen === true && headless === false
  const timeoutMs = clampNumber(args?.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000)

  const launchOptions = { headless }
  const contextOptions = await buildContextOptions(template, {
    storageStatePath: statePath,
    extraHTTPHeaders: args?.extraHTTPHeaders
  })
  const runtime = await createRuntime({
    playwright,
    template,
    contextOptions,
    headless: launchOptions.headless,
    runtimeKey: `rehydrate-${profileId}`
  })
  const browser = runtime.browser
  const context = runtime.context
  const page = runtime.page

  const targetUrl = toSafeString(args?.targetUrl || profile.verify?.url || profile.loginUrl)
  const targetOrigin = parseUrlOrigin(targetUrl)
  if (template?.permissions?.length && targetOrigin) {
    await context.grantPermissions(template.permissions, { origin: targetOrigin })
  }

  if (targetUrl) {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
  }

  const verifyInput = resolveVerifyInput(args, profile)
  const verifyResult = await runVerify(page, verifyInput)

  let screenshotPath = ''
  if (args?.captureScreenshot === true) {
    const fileName = `${profileId}-${Date.now()}.png`
    const customPath = toSafeString(args?.screenshotPath)
    screenshotPath = customPath || path.join(screenshotRoot, fileName)
    await fs.mkdir(path.dirname(screenshotPath), { recursive: true })
    await page.screenshot({
      path: screenshotPath,
      fullPage: args?.screenshotFullPage !== false
    })
  }

  const profileIndex = store.profiles.findIndex((item) => toSafeString(item?.id) === profileId)
  if (profileIndex >= 0) {
    const current = store.profiles[profileIndex]
    store.profiles.splice(profileIndex, 1, {
      ...current,
      updatedAt: nowIso(),
      lastVerifiedAt: nowIso(),
      lastVerifiedResult: {
        ok: verifyResult.ok,
        checks: verifyResult.checks,
        finalUrl: verifyResult.finalUrl
      }
    })
    await writeStore(store)
  }

  let runId = ''
  if (keepOpen) {
    runId = randomId('run')
    const runRecord = {
      runId,
      profileId,
      templateId: template?.id || '',
      launchMode: runtime.launchMode,
      requestedLaunchMode: runtime.requestedLaunchMode,
      downgraded: Boolean(runtime.downgraded),
      downgradeReason: runtime.downgradeReason || '',
      runtimeDir: runtime.runtimeDir || '',
      browser,
      context,
      page,
      close: runtime.close,
      stopAutoCleanup: null,
      startedAt: nowIso()
    }
    activeRehydrateRuns.set(runId, runRecord)
    runRecord.stopAutoCleanup = bindRuntimeAutoCleanup(context, async () => {
      await closeRehydrateRunInternal(runId)
    })
    const clearRun = () => {
      stopRuntimeAutoCleanup(runRecord)
      activeRehydrateRuns.delete(runId)
    }
    try {
      context.on('close', clearRun)
    } catch {
      // ignore event binding errors
    }
    if (browser?.on) {
      browser.on('disconnected', clearRun)
    }
  } else {
    await runtime.close()
  }

  return {
    ok: true,
    profileId,
    templateId: template?.id || '',
    launchMode: runtime.launchMode,
    requestedLaunchMode: runtime.requestedLaunchMode,
    downgraded: Boolean(runtime.downgraded),
    downgradeReason: runtime.downgradeReason || '',
    verified: Boolean(verifyResult.ok),
    verify: verifyResult,
    finalUrl: verifyResult.finalUrl,
    runId,
    keepOpen,
    screenshotPath,
    statePath
  }
}

export async function previewTemplate(args = {}, ctx = {}) {
  const store = await readStore()
  const rawTemplateId = toSafeString(args?.templateId)
  let template = rawTemplateId ? findTemplate(store, rawTemplateId) : null
  if (rawTemplateId && !template) {
    throw new Error(`template not found: ${rawTemplateId}`)
  }
  if (!template) {
    const templateDraft = asObject(args?.template)
    if (!Object.keys(templateDraft).length) {
      throw new Error('templateId or template required')
    }
    template = sanitizeTemplateInput(templateDraft, null, { templates: [] })
  }

  let profile = null
  const rawProfileId = toSafeString(args?.profileId)
  if (rawProfileId) {
    profile = findProfile(store, rawProfileId)
    if (!profile) {
      throw new Error(`profile not found: ${rawProfileId}`)
    }
  } else if (rawTemplateId) {
    const linked = store.profiles.filter(
      (item) => toSafeString(item?.defaultTemplateId) === toSafeString(template?.id)
    )
    if (linked.length === 1) {
      profile = linked[0]
    }
  }

  const statePath = profile ? resolveStatePath(profile) : ''
  if (profile && statePath && !fsSync.existsSync(statePath)) {
    const error = new Error(`state file not found: ${statePath}`)
    error.code = 'STATE_NOT_FOUND'
    throw error
  }

  const targetUrl = toSafeString(args?.targetUrl || template?.previewUrl || 'about:blank')
  const timeoutMs = clampNumber(args?.timeoutMs, 1000, MAX_TIMEOUT_MS, 30000)
  const playwright = await getPlaywright(ctx)
  const contextOptions = await buildContextOptions(template, {
    storageStatePath: statePath || undefined,
    extraHTTPHeaders: args?.extraHTTPHeaders
  })
  const runtime = await createRuntime({
    playwright,
    template,
    contextOptions,
    headless: false,
    runtimeKey: `preview-${template?.id || template?.name || 'context'}`
  })

  const page = runtime.page
  if (targetUrl) {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
  }

  const previewId = randomId('preview')
  const previewRecord = {
    previewId,
    templateId: template?.id || '',
    templateName: template?.name || '',
    launchMode: runtime.launchMode,
    requestedLaunchMode: runtime.requestedLaunchMode,
    downgraded: Boolean(runtime.downgraded),
    downgradeReason: runtime.downgradeReason || '',
    runtimeDir: runtime.runtimeDir || '',
    browser: runtime.browser,
    context: runtime.context,
    page,
    close: runtime.close,
    stopAutoCleanup: null,
    startedAt: nowIso()
  }
  activeTemplatePreviews.set(previewId, previewRecord)
  previewRecord.stopAutoCleanup = bindRuntimeAutoCleanup(runtime.context, async () => {
    await closeTemplatePreviewInternal(previewId)
  })

  const clearPreview = () => {
    stopRuntimeAutoCleanup(previewRecord)
    activeTemplatePreviews.delete(previewId)
  }
  try {
    runtime.context?.on?.('close', clearPreview)
  } catch {
    // ignore event binding errors
  }
  if (runtime.browser?.on) {
    runtime.browser.on('disconnected', clearPreview)
  }

  return {
    ok: true,
    previewId,
    templateId: previewRecord.templateId,
    templateName: previewRecord.templateName,
    profileId: toSafeString(profile?.id),
    profileName: toSafeString(profile?.name),
    statePath: statePath || '',
    launchMode: previewRecord.launchMode,
    requestedLaunchMode: previewRecord.requestedLaunchMode,
    downgraded: previewRecord.downgraded,
    downgradeReason: previewRecord.downgradeReason,
    runtimeDir: previewRecord.runtimeDir,
    targetUrl: toSafeString(page.url()),
    startedAt: previewRecord.startedAt
  }
}

export async function captureTemplatePreviewState(args = {}) {
  const previewIdInput = toSafeString(args?.previewId)
  const templateIdInput = toSafeString(args?.templateId)
  let preview = null
  if (previewIdInput) {
    preview = activeTemplatePreviews.get(previewIdInput) || null
  }
  if (!preview && templateIdInput) {
    preview = Array.from(activeTemplatePreviews.values())
      .filter((item) => toSafeString(item?.templateId) === templateIdInput)
      .sort((a, b) => Number(new Date(b?.startedAt || 0)) - Number(new Date(a?.startedAt || 0)))[0] || null
  }
  if (!preview) {
    throw new Error('active template preview not found (provide previewId or templateId)')
  }

  const store = await readStore()
  const profileIdInput = toSafeString(args?.profileId)
  const existingProfile = profileIdInput ? findProfile(store, profileIdInput) : null
  if (profileIdInput && !existingProfile) {
    throw new Error(`profile not found: ${profileIdInput}`)
  }

  const defaultTemplateId = toSafeString(args?.defaultTemplateId || preview.templateId || templateIdInput)
  if (defaultTemplateId && !findTemplate(store, defaultTemplateId)) {
    throw new Error(`template not found: ${defaultTemplateId}`)
  }

  const currentUrl = toSafeString(preview.page?.url?.())
  const loginUrl = toSafeString(args?.loginUrl || currentUrl || existingProfile?.loginUrl)
  const parsedOrigin = parseUrlOrigin(loginUrl)
  const profileName = toSafeString(
    args?.profileName
      || existingProfile?.name
      || `${toSafeString(preview.templateName) || toSafeString(preview.templateId) || 'template'}-session`
  )

  const normalized = sanitizeProfileInput(
    {
      id: profileIdInput || undefined,
      name: profileName,
      loginUrl,
      domains: args?.domains ?? (parsedOrigin ? [parsedOrigin] : (existingProfile?.domains || [])),
      tags: args?.tags ?? existingProfile?.tags ?? [],
      ttlHours: args?.ttlHours ?? existingProfile?.ttlHours ?? (24 * 7),
      defaultTemplateId: defaultTemplateId || existingProfile?.defaultTemplateId || '',
      notes: args?.notes ?? existingProfile?.notes ?? '',
      verify: {
        ...(asObject(existingProfile?.verify)),
        url: toSafeString(args?.verifyUrl || existingProfile?.verify?.url || loginUrl),
        selector: toSafeString(args?.verifySelector || existingProfile?.verify?.selector)
      }
    },
    existingProfile,
    store
  )

  const statePath = resolveStatePath(normalized)
  await fs.mkdir(path.dirname(statePath), { recursive: true })
  await preview.context.storageState({ path: statePath })
  const stateStat = await summaryState(statePath)

  normalized.updatedAt = nowIso()
  normalized.lastCapturedAt = nowIso()

  const existingIndex = store.profiles.findIndex((item) => toSafeString(item?.id) === normalized.id)
  if (existingIndex >= 0) {
    store.profiles.splice(existingIndex, 1, normalized)
  } else {
    store.profiles.push(normalized)
  }
  await writeStore(store)

  const closeAfterCapture = args?.closeAfterCapture === true
  let closedPreview = false
  if (closeAfterCapture) {
    closedPreview = await closeTemplatePreviewInternal(preview.previewId)
  }

  return {
    ok: true,
    previewId: preview.previewId,
    profile: await enrichProfile(normalized, true),
    launchMode: preview.launchMode,
    targetUrl: currentUrl,
    cookieCount: Number(stateStat.cookieCount || 0),
    originCount: Number(stateStat.originCount || 0),
    closedPreview
  }
}

export async function closeTemplatePreview(args = {}) {
  const previewId = toSafeString(args?.previewId)
  if (previewId) {
    const closed = await closeTemplatePreviewInternal(previewId)
    return {
      ok: true,
      closedPreviewIds: closed ? [previewId] : []
    }
  }

  const ids = Array.from(activeTemplatePreviews.keys())
  const closedPreviewIds = []
  for (const id of ids) {
    const closed = await closeTemplatePreviewInternal(id)
    if (closed) closedPreviewIds.push(id)
  }
  return {
    ok: true,
    closedPreviewIds
  }
}

const findLatestPreviewRecord = (templateId) => (
  Array.from(activeTemplatePreviews.values())
    .filter((item) => toSafeString(item?.templateId) === toSafeString(templateId))
    .sort((a, b) => Number(new Date(b?.startedAt || 0)) - Number(new Date(a?.startedAt || 0)))[0] || null
)

const findLatestLoginSessionRecord = (profileId) => (
  Array.from(activeLoginSessions.values())
    .filter((item) => toSafeString(item?.profileId) === toSafeString(profileId))
    .sort((a, b) => Number(new Date(b?.startedAt || 0)) - Number(new Date(a?.startedAt || 0)))[0] || null
)

const resolveInspectableRuntime = (args = {}) => {
  const previewId = toSafeString(args?.previewId)
  if (previewId) {
    const preview = activeTemplatePreviews.get(previewId) || null
    if (preview) {
      return { sourceType: 'template-preview', previewId, templateId: toSafeString(preview.templateId), record: preview }
    }
  }

  const templateId = toSafeString(args?.templateId)
  if (templateId) {
    const preview = findLatestPreviewRecord(templateId)
    if (preview) {
      return {
        sourceType: 'template-preview',
        previewId: toSafeString(preview.previewId),
        templateId,
        record: preview
      }
    }
  }

  const loginSessionId = toSafeString(args?.loginSessionId)
  if (loginSessionId) {
    const session = activeLoginSessions.get(loginSessionId) || null
    if (session) {
      return {
        sourceType: 'login-session',
        loginSessionId,
        profileId: toSafeString(session.profileId),
        templateId: toSafeString(session.templateId),
        record: session
      }
    }
  }

  const profileId = toSafeString(args?.profileId)
  if (profileId) {
    const session = findLatestLoginSessionRecord(profileId)
    if (session) {
      return {
        sourceType: 'login-session',
        loginSessionId: toSafeString(session.loginSessionId),
        profileId,
        templateId: toSafeString(session.templateId),
        record: session
      }
    }
  }

  const runId = toSafeString(args?.runId)
  if (runId) {
    const run = activeSsoAutomations.get(runId) || null
    if (run) {
      return {
        sourceType: 'sso-run',
        runId,
        templateId: toSafeString(run.templateId),
        providerId: toSafeString(run.config?.providerId),
        record: run
      }
    }
  }

  return null
}

// Extract a compact DOM summary so AI can propose a provider without asking the user to handwrite selectors.
const inspectLoginSurfaceFromPage = async (page) => {
  const currentUrl = toSafeString(page?.url?.())
  const pageTitle = await page.title().catch(() => '')
  const surface = await page.evaluate(() => {
    const normalizeText = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim()
    const escapeCss = (value) => {
      try {
        return CSS.escape(String(value))
      } catch {
        return String(value).replace(/["\\]/g, '\\$&')
      }
    }
    const isVisible = (element) => {
      if (!(element instanceof Element)) return false
      const rect = element.getBoundingClientRect()
      const style = window.getComputedStyle(element)
      return (
        rect.width > 0
        && rect.height > 0
        && style.display !== 'none'
        && style.visibility !== 'hidden'
        && style.opacity !== '0'
      )
    }
    const uniqueSelector = (candidates) => {
      for (const selector of candidates) {
        if (!selector) continue
        try {
          if (document.querySelectorAll(selector).length === 1) return selector
        } catch {
          // ignore invalid selector
        }
      }
      return candidates.find(Boolean) || ''
    }
    const buildSelector = (element) => {
      const tag = normalizeText(element?.tagName).toLowerCase() || '*'
      const candidates = []
      const push = (selector) => {
        const value = normalizeText(selector)
        if (value && !candidates.includes(value)) candidates.push(value)
      }

      if (element?.id) push(`#${escapeCss(element.id)}`)
      ;['data-testid', 'data-testid', 'data-qa', 'data-cy'].forEach((attr) => {
        const value = normalizeText(element?.getAttribute?.(attr))
        if (value) push(`${tag}[${attr}="${escapeCss(value)}"]`)
      })
      const name = normalizeText(element?.getAttribute?.('name'))
      if (name) push(`${tag}[name="${escapeCss(name)}"]`)
      const autocomplete = normalizeText(element?.getAttribute?.('autocomplete'))
      if (autocomplete) push(`${tag}[autocomplete="${escapeCss(autocomplete)}"]`)
      const placeholder = normalizeText(element?.getAttribute?.('placeholder'))
      if (placeholder) push(`${tag}[placeholder="${escapeCss(placeholder)}"]`)
      const type = normalizeText(element?.getAttribute?.('type'))
      if (type) push(`${tag}[type="${escapeCss(type)}"]`)
      const role = normalizeText(element?.getAttribute?.('role'))
      if (role) push(`${tag}[role="${escapeCss(role)}"]`)
      const classNames = Array.from(element?.classList || [])
        .map((item) => normalizeText(item))
        .filter((item) => /^[a-zA-Z0-9_-]+$/.test(item))
        .slice(0, 2)
      if (classNames.length) {
        push(`${tag}.${classNames.map((item) => escapeCss(item)).join('.')}`)
      }
      if (tag !== '*') push(tag)

      return uniqueSelector(candidates)
    }
    const collectText = (nodes, limit = 8) => (
      Array.from(nodes || [])
        .map((node) => normalizeText(node?.innerText || node?.textContent || ''))
        .filter(Boolean)
        .slice(0, limit)
    )
    const buildHaystack = (item = {}) => [
      item.selector,
      item.name,
      item.id,
      item.type,
      item.placeholder,
      item.autocomplete,
      item.ariaLabel,
      item.text,
      item.src,
      item.alt,
      item.action,
      item.method
    ].map((part) => normalizeText(part).toLowerCase()).filter(Boolean).join(' | ')
    const scoreByKeywords = (haystack, keywords = [], baseScore = 0) => (
      keywords.reduce((score, keyword) => (haystack.includes(keyword) ? score + 3 : score), baseScore)
    )
    const pickBest = (items, scoreFn) => {
      let best = null
      let bestScore = -1
      ;(items || []).forEach((item) => {
        const score = Number(scoreFn(item) || 0)
        if (score > bestScore) {
          best = item
          bestScore = score
        }
      })
      return bestScore > 0 ? best : null
    }

    const forms = Array.from(document.querySelectorAll('form'))
      .filter((form) => isVisible(form) || form.querySelector('input, textarea, button'))
      .map((form) => ({
        selector: buildSelector(form),
        action: normalizeText(form.getAttribute('action') || form.action || ''),
        method: normalizeText(form.getAttribute('method') || form.method || 'GET').toUpperCase(),
        inputNames: Array.from(form.querySelectorAll('input, textarea'))
          .map((field) => normalizeText(field.getAttribute('name') || field.id || field.getAttribute('placeholder') || field.type))
          .filter(Boolean)
          .slice(0, 8)
      }))
      .slice(0, 6)

    const inputs = Array.from(document.querySelectorAll('input, textarea'))
      .filter((field) => {
        const type = normalizeText(field.getAttribute('type')).toLowerCase()
        if (type === 'hidden') return false
        return isVisible(field)
      })
      .map((field) => ({
        tag: normalizeText(field.tagName).toLowerCase(),
        selector: buildSelector(field),
        type: normalizeText(field.getAttribute('type') || '').toLowerCase() || 'text',
        name: normalizeText(field.getAttribute('name') || ''),
        id: normalizeText(field.id || ''),
        placeholder: normalizeText(field.getAttribute('placeholder') || ''),
        autocomplete: normalizeText(field.getAttribute('autocomplete') || ''),
        ariaLabel: normalizeText(field.getAttribute('aria-label') || ''),
        formAction: normalizeText(field.form?.action || ''),
        formMethod: normalizeText(field.form?.method || '').toUpperCase()
      }))
      .slice(0, 14)

    const buttons = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], a[role="button"]'))
      .filter((button) => isVisible(button))
      .map((button) => ({
        tag: normalizeText(button.tagName).toLowerCase(),
        selector: buildSelector(button),
        text: normalizeText(button.innerText || button.textContent || button.getAttribute('value') || ''),
        type: normalizeText(button.getAttribute('type') || ''),
        id: normalizeText(button.id || ''),
        name: normalizeText(button.getAttribute('name') || ''),
        ariaLabel: normalizeText(button.getAttribute('aria-label') || ''),
        formAction: normalizeText(button.formAction || button.form?.action || ''),
        href: normalizeText(button.getAttribute('href') || ''),
        onclick: normalizeText(button.getAttribute('onclick') || '')
      }))
      .slice(0, 12)

    const images = Array.from(document.querySelectorAll('img'))
      .filter((img) => isVisible(img))
      .map((img) => ({
        selector: buildSelector(img),
        src: normalizeText(img.getAttribute('src') || img.currentSrc || ''),
        alt: normalizeText(img.getAttribute('alt') || ''),
        id: normalizeText(img.id || ''),
        className: normalizeText(img.className || '')
      }))
      .slice(0, 8)

    const usernameInput = pickBest(inputs, (item) => {
      const haystack = buildHaystack(item)
      let score = scoreByKeywords(haystack, ['username', 'account', 'login', 'email', 'mobile', 'phone', 'user', '账号', '用户名', '邮箱', '手机'])
      if (item.autocomplete === 'username') score += 10
      if (item.type === 'email') score += 6
      if (item.type === 'text' || item.type === 'tel') score += 3
      if (item.type === 'password') score -= 12
      return score
    })
    const passwordInput = pickBest(inputs, (item) => {
      const haystack = buildHaystack(item)
      let score = scoreByKeywords(haystack, ['password', 'passwd', 'pwd', 'pass', '密码'])
      if (item.type === 'password') score += 12
      return score
    })
    const captchaInput = pickBest(inputs, (item) => {
      const haystack = buildHaystack(item)
      let score = scoreByKeywords(haystack, ['captcha', 'imagecode', 'verifycode', 'verification', '图形', '验证码', '校验码'])
      if (haystack.includes('sms') || haystack.includes('otp') || haystack.includes('短信')) score -= 6
      return score
    })
    const smsInput = pickBest(inputs, (item) => {
      const haystack = buildHaystack(item)
      return scoreByKeywords(haystack, ['sms', 'otp', 'mfa', '2fa', 'dynamic', 'mobilecode', 'phonecode', '短信', '动态码', '手机验证码', '短信验证码'])
    })
    const captchaImage = pickBest(images, (item) => scoreByKeywords(
      buildHaystack(item),
      ['captcha', 'verify', 'imagecode', '验证码', '校验码']
    ))
    const requestSmsButton = pickBest(buttons, (item) => {
      const haystack = buildHaystack(item)
      let score = scoreByKeywords(haystack, ['sms', 'otp', 'code', 'message', 'send', '获取验证码', '发送验证码', '短信', '动态码'])
      if (haystack.includes('login') || haystack.includes('登录')) score -= 4
      return score
    })
    const submitButton = pickBest(buttons, (item) => {
      const haystack = buildHaystack(item)
      let score = scoreByKeywords(haystack, ['login', 'sign in', 'submit', 'continue', 'next', '确认', '登录', '提交'])
      if (item.type === 'submit') score += 6
      return score
    })

    const loginForm = pickBest(forms, (item) => {
      const haystack = buildHaystack(item)
      return scoreByKeywords(haystack, ['login', 'oauth', 'auth', 'signin', '登录', '认证'])
    })

    return {
      documentTitle: normalizeText(document.title || ''),
      locationHref: normalizeText(window.location.href || ''),
      forms,
      inputs,
      buttons,
      images,
      textHints: [
        ...collectText(document.querySelectorAll('h1, h2, h3, [role="heading"]'), 4),
        ...collectText(document.querySelectorAll('label'), 8),
        ...buttons.map((item) => item.text).filter(Boolean).slice(0, 8)
      ].slice(0, 18),
      selectorHints: {
        loginReady: normalizeText(
          usernameInput?.selector
          || passwordInput?.selector
          || loginForm?.selector
          || submitButton?.selector
        ),
        username: normalizeText(usernameInput?.selector),
        password: normalizeText(passwordInput?.selector),
        captchaImage: normalizeText(captchaImage?.selector),
        captchaInput: normalizeText(captchaInput?.selector),
        requestSmsButton: normalizeText(requestSmsButton?.selector),
        smsInput: normalizeText(smsInput?.selector),
        submitButton: normalizeText(submitButton?.selector)
      },
      actionHints: {
        loginFormAction: normalizeText(loginForm?.action || submitButton?.formAction || passwordInput?.formAction || ''),
        loginFormMethod: normalizeText(loginForm?.method || submitButton?.type || passwordInput?.formMethod || ''),
        smsAction: normalizeText(requestSmsButton?.formAction || requestSmsButton?.href || requestSmsButton?.onclick || ''),
        captchaImageSrc: normalizeText(captchaImage?.src || '')
      }
    }
  })

  return {
    inspectedAt: nowIso(),
    currentUrl,
    pageTitle: toSafeString(pageTitle || surface?.documentTitle),
    ...surface
  }
}

export async function inspectLoginSurface(args = {}) {
  const resolved = resolveInspectableRuntime(args)
  if (!resolved?.record?.page) {
    throw new Error('inspectable page not found, open a login window or preview first')
  }

  const inspection = await inspectLoginSurfaceFromPage(resolved.record.page)
  return {
    ok: true,
    sourceType: resolved.sourceType,
    previewId: toSafeString(resolved.previewId),
    loginSessionId: toSafeString(resolved.loginSessionId),
    runId: toSafeString(resolved.runId),
    templateId: toSafeString(resolved.templateId),
    profileId: toSafeString(resolved.profileId),
    providerId: toSafeString(resolved.providerId),
    ...inspection
  }
}

const buildSsoRuntimeConfig = (store, template, source = {}) => {
  const input = asObject(source)
  const templateSource = {
    ...(template || {}),
    __store: store
  }
  const templateLoginAutomation = resolveTemplateLoginAutomation(templateSource, input.loginAutomation)
  const provider = resolveTemplateLoginProvider(
    store,
    templateSource,
    {
      ...templateLoginAutomation,
      ...input,
      ...asObject(input.loginAutomation)
    }
  )

  if (!provider) {
    throw new Error('no login provider configured for this template')
  }

  const entryModeRaw = toSafeString(input.entryMode || templateLoginAutomation.entryMode || provider.entryMode || 'sso-init').toLowerCase()
  const entryMode = ['auto', 'sso-init', 'authorize'].includes(entryModeRaw)
    ? entryModeRaw
    : 'sso-init'

  return {
    providerId: provider.id,
    providerName: provider.name,
    label: toSafeString(templateLoginAutomation.label || provider.name || DEFAULT_LOGIN_AUTOMATION_LABEL),
    targetUrl: toSafeString(input.targetUrl || templateLoginAutomation.targetUrl || provider.targetUrl),
    entryMode,
    ssoInitUrl: toSafeString(input.ssoInitUrl || templateLoginAutomation.ssoInitUrl || provider.ssoInitUrl),
    authorizeUrl: toSafeString(input.authorizeUrl || templateLoginAutomation.authorizeUrl || provider.authorizeUrl),
    providerLoginRegex: compileRegex(
      input.providerLoginUrlPattern || templateLoginAutomation.providerLoginUrlPattern || provider.providerLoginUrlPattern,
      ''
    ),
    successUrlRegex: compileRegex(
      input.successUrlPattern || templateLoginAutomation.successUrlPattern || provider.successUrlPattern,
      ''
    ),
    selectors: sanitizeLoginProviderSelectors(provider.selectors, provider.selectors),
    requests: sanitizeLoginProviderRequests(provider.requests, provider.requests),
    navigation: sanitizeLoginProviderNavigation(provider.navigation, provider.navigation),
    username: toSafeString(input.username),
    password: toRawString(input.password),
    timeoutMs: clampNumber(input.timeoutMs, 10000, 600000, 240000),
    saveProfile: input.saveProfile == null ? templateLoginAutomation.saveProfile !== false : input.saveProfile !== false,
    profileId: toSafeString(input.profileId || templateLoginAutomation.profileId),
    profileName: toSafeString(input.profileName || templateLoginAutomation.profileName),
    keepBrowserOpen: input.keepBrowserOpen == null
      ? templateLoginAutomation.keepBrowserOpen === true
      : input.keepBrowserOpen === true
  }
}

export async function listActiveSsoAutomations() {
  return {
    ok: true,
    runs: Array.from(activeSsoAutomations.values()).map((run) => ({
      runId: run.runId,
      stage: run.stage,
      providerId: run.config?.providerId || '',
      providerName: run.config?.providerName || '',
      templateId: run.templateId || '',
      targetUrl: run.config?.targetUrl || '',
      currentUrl: toSafeString(run.page?.url?.()),
      startedAt: run.startedAt,
      lastUpdatedAt: run.lastUpdatedAt || run.startedAt
    }))
  }
}

export async function startSsoAutomation(args = {}, ctx = {}) {
  const source = asObject(args)
  const store = await readStore()
  const templateId = toSafeString(source.templateId)
  const template = templateId ? findTemplate(store, templateId) : null
  if (templateId && !template) {
    throw new Error(`template not found: ${templateId}`)
  }

  const proxyServer = toSafeString(source.proxyServer)
  const runtimeTemplate = {
    ...(template || {})
  }
  if (proxyServer) {
    runtimeTemplate.proxy = {
      ...(asObject(runtimeTemplate.proxy)),
      server: proxyServer
    }
  }
  if (source.ignoreHTTPSErrors === true) {
    runtimeTemplate.ignoreHTTPSErrors = true
  }
  const config = buildSsoRuntimeConfig(store, template, source)

  if (!config.targetUrl && !config.successUrlRegex) {
    throw new Error('targetUrl/successUrlPattern required')
  }
  if (!config.username) throw new Error('username required')
  if (!config.password) throw new Error('password required')
  if (config.entryMode === 'sso-init' && !config.ssoInitUrl) {
    throw new Error('entryMode=sso-init requires ssoInitUrl')
  }
  if (config.entryMode === 'authorize' && !config.authorizeUrl) {
    throw new Error('entryMode=authorize requires authorizeUrl')
  }

  if (config.profileId && !findProfile(store, config.profileId)) {
    throw new Error(`profile not found: ${config.profileId}`)
  }

  const playwright = await getPlaywright(ctx)
  const contextOptions = await buildContextOptions(runtimeTemplate, {})
  const runtime = await createRuntime({
    playwright,
    template: runtimeTemplate,
    contextOptions,
    headless: source.headless === true,
    runtimeKey: `sso-automation-${slugify(config.username || 'user', 'user')}`
  })
  const page = runtime.page

  try {
    await navigateToProviderLoginForSso(page, config)

    if (isLoginSuccessUrlForSso(toSafeString(page.url()), config)) {
      const title = await page.title()
      let saved = null
      if (config.saveProfile) {
        const savedRes = await saveContextStateAsProfile({
          context: runtime.context,
          store,
          profileId: config.profileId,
          profileName: config.profileName || `${config.username}-session`,
          loginUrl: config.targetUrl || toSafeString(page.url()),
          templateId
        })
        saved = savedRes.profile
      }
      await runtime.close()
      return {
        ok: true,
        alreadyLoggedIn: true,
        stage: 'completed',
        providerId: config.providerId,
        providerName: config.providerName,
        finalUrl: toSafeString(page.url()),
        pageTitle: title,
        profile: saved
      }
    }

    await waitForSsoLoginReady(page, config)
    await page.fill(requireSsoSelector(config, 'username', 'username'), config.username)
    await page.fill(requireSsoSelector(config, 'password', 'password'), config.password)

    const hasCaptchaStep = (
      Boolean(resolveSsoSelector(config, 'captchaInput'))
      && await hasVisibleSsoSelector(page, resolveSsoSelector(config, 'captchaImage'))
    )
    if (!hasCaptchaStep) {
      const directLogin = await submitPasswordOnlySso(page, config)
      const title = await page.title()
      let saved = null
      if (config.saveProfile) {
        const savedRes = await saveContextStateAsProfile({
          context: runtime.context,
          store,
          profileId: config.profileId,
          profileName: config.profileName || `${config.username}-session`,
          loginUrl: config.targetUrl || directLogin.finalUrl,
          templateId
        })
        saved = savedRes.profile
      }
      await runtime.close()
      return {
        ok: true,
        stage: 'completed',
        providerId: config.providerId,
        providerName: config.providerName,
        finalUrl: directLogin.finalUrl,
        matchedSuccessUrl: directLogin.matchedSuccessUrl,
        pageTitle: title,
        profile: saved
      }
    }

    const captcha = await captureCaptchaImage(page, toSafeString(source.captchaImagePath), config)
    const runId = randomId('sso')
    const runRecord = {
      runId,
      stage: 'await-captcha',
      templateId: templateId || '',
      browser: runtime.browser,
      context: runtime.context,
      page: runtime.page,
      close: runtime.close,
      stopAutoCleanup: null,
      config,
      startedAt: nowIso(),
      lastUpdatedAt: nowIso()
    }
    activeSsoAutomations.set(runId, runRecord)
    runRecord.stopAutoCleanup = bindRuntimeAutoCleanup(runtime.context, async () => {
      await closeSsoAutomationInternal(runId)
    })
    const clearRun = () => {
      stopRuntimeAutoCleanup(runRecord)
      activeSsoAutomations.delete(runId)
    }
    try {
      runtime.context?.on?.('close', clearRun)
    } catch {
      // ignore event binding errors
    }
    if (runtime.browser?.on) {
      runtime.browser.on('disconnected', clearRun)
    }

    return {
      ok: true,
      runId,
      providerId: config.providerId,
      providerName: config.providerName,
      stage: runRecord.stage,
      currentUrl: toSafeString(page.url()),
      captchaImagePath: captcha.filePath,
      captchaDataUrl: captcha.captchaDataUrl,
      startedAt: runRecord.startedAt
    }
  } catch (error) {
    await runtime.close()
    throw error
  }
}

export async function submitSsoCaptcha(args = {}) {
  const runId = toSafeString(args?.runId)
  if (!runId) throw new Error('runId required')
  const imageCode = normalizeCaptchaCode(args?.imageCode || args?.captchaCode)
  if (!imageCode) throw new Error('imageCode required')

  const run = activeSsoAutomations.get(runId)
  if (!run) throw new Error(`sso run not found: ${runId}`)
  if (run.stage !== 'await-captcha') {
    throw new Error(`run ${runId} is not waiting captcha, current stage=${run.stage}`)
  }

  const codeRequest = await requestSsoSmsCode(run.page, imageCode, run.config)
  if (codeRequest?.parsed && codeRequest.parsed.success === false) {
    throw new Error(
      `captcha rejected: code=${String(codeRequest.parsed.code)} msg=${codeRequest.parsed.msg || 'unknown'}`
    )
  }

  run.stage = 'await-sms'
  run.lastUpdatedAt = nowIso()

  return {
    ok: true,
    runId,
    providerId: run.config?.providerId || '',
    stage: run.stage,
    currentUrl: toSafeString(run.page?.url?.()),
    codeRequest: {
      status: codeRequest.status,
      url: codeRequest.url,
      preview: toSafeString(codeRequest.body).replace(/\s+/g, ' ').slice(0, 280),
      parsed: codeRequest.parsed
    }
  }
}

export async function submitSsoSms(args = {}) {
  const runId = toSafeString(args?.runId)
  const smsCode = toSafeString(args?.smsCode)
  if (!runId) throw new Error('runId required')
  if (!smsCode) throw new Error('smsCode required')

  const run = activeSsoAutomations.get(runId)
  if (!run) throw new Error(`sso run not found: ${runId}`)
  if (run.stage !== 'await-sms') {
    throw new Error(`run ${runId} is not waiting sms code, current stage=${run.stage}`)
  }

  const smsInput = run.page.locator(requireSsoSelector(run.config, 'smsInput', 'smsInput'))
  const loginButton = run.page.locator(requireSsoSelector(run.config, 'submitButton', 'submitButton'))
  await smsInput.waitFor({ state: 'visible', timeout: 30000 })
  await loginButton.waitFor({ state: 'visible', timeout: 30000 })
  await smsInput.fill(smsCode)

  const loginRequestRegex = compileRegex(run.config?.requests?.loginRequestUrlPattern, '')
  const loginRespPromise = loginRequestRegex
    ? run.page.waitForResponse(
      (resp) => loginRequestRegex.test(resp.url()) && resp.request().method() === 'POST',
      { timeout: 30000 }
    )
    : Promise.resolve(null)
  await loginButton.click()

  const loginResp = await loginRespPromise
  if (loginResp) {
    const loginBody = await loginResp.text()
    const parsed = parseLoginResponse(loginBody, toSafeString(run.page.url()))
    if (!parsed.ok) {
      throw new Error(`login rejected: ${parsed.message || 'unknown error'}`)
    }

    const authorizeUrlPattern = compileRegex(run.config?.navigation?.authorizeUrlPattern, '')
    if (
      parsed.authorizeUrl
      && (
        (authorizeUrlPattern && authorizeUrlPattern.test(parsed.authorizeUrl))
        || /oauth\/authorize/i.test(parsed.authorizeUrl)
      )
    ) {
      try {
        await run.page.goto(parsed.authorizeUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
      } catch {
        // some redirects abort due to browser navigation race, continue polling page url
      }
    }
  }

  const landed = await waitForSsoPostLoginLanding(run.page, run.config, run.config.timeoutMs)
  if (!landed) {
    throw new Error(`post-login redirect timeout, current url: ${toSafeString(run.page.url())}`)
  }

  if (
    isLikelyLoggedInOnTargetHostForSso(toSafeString(run.page.url()), run.config)
    && !isLoginSuccessUrlForSso(toSafeString(run.page.url()), run.config)
    && run.config.targetUrl
  ) {
    try {
      await run.page.goto(run.config.targetUrl, { waitUntil: 'domcontentloaded', timeout: 120000 })
    } catch {
      // ignore navigation race
    }
  }

  const matchedSuccessUrl = await waitForSsoSuccessUrl(run.page, run.config, 60000)
  if (!matchedSuccessUrl && !isLikelyLoggedInOnTargetHostForSso(toSafeString(run.page.url()), run.config)) {
    throw new Error(`login not completed, current url: ${toSafeString(run.page.url())}`)
  }

  const finalUrl = toSafeString(run.page.url())
  const pageTitle = await run.page.title()
  const cookies = await run.context.cookies()
  const cookieNames = cookies.map((item) => `${item.domain}:${item.name}`)

  let savedProfile = null
  if (run.config.saveProfile) {
    const store = await readStore()
    const saved = await saveContextStateAsProfile({
      context: run.context,
      store,
      profileId: run.config.profileId,
      profileName: run.config.profileName || `${run.config.username}-session`,
      loginUrl: run.config.targetUrl || finalUrl,
      templateId: run.templateId,
      tags: ['sso', 'auto'],
      notes: 'Created by MyWork SSO automation'
    })
    savedProfile = saved.profile
  }

  run.stage = 'completed'
  run.lastUpdatedAt = nowIso()
  const keepBrowserOpen = run.config.keepBrowserOpen === true
  if (!keepBrowserOpen) {
    await closeSsoAutomationInternal(runId)
  }

  return {
    ok: true,
    runId,
    providerId: run.config?.providerId || '',
    providerName: run.config?.providerName || '',
    stage: 'completed',
    finalUrl,
    pageTitle,
    cookieNames,
    matchedSuccessUrl,
    keepBrowserOpen,
    profile: savedProfile
  }
}

export async function cancelSsoAutomation(args = {}) {
  const runId = toSafeString(args?.runId)
  if (runId) {
    const closed = await closeSsoAutomationInternal(runId)
    return {
      ok: true,
      closedRunIds: closed ? [runId] : []
    }
  }
  const ids = Array.from(activeSsoAutomations.keys())
  const closedRunIds = []
  for (const id of ids) {
    const closed = await closeSsoAutomationInternal(id)
    if (closed) closedRunIds.push(id)
  }
  return {
    ok: true,
    closedRunIds
  }
}

export async function closeAllRuntimes() {
  const loginIds = Array.from(activeLoginSessions.keys())
  const runIds = Array.from(activeRehydrateRuns.keys())
  const previewIds = Array.from(activeTemplatePreviews.keys())
  const ssoRunIds = Array.from(activeSsoAutomations.keys())

  const closedLoginSessionIds = []
  for (const id of loginIds) {
    const closed = await closeLoginInternal(id)
    if (closed) closedLoginSessionIds.push(id)
  }

  const closedRunIds = []
  for (const id of runIds) {
    const closed = await closeRehydrateRunInternal(id)
    if (closed) closedRunIds.push(id)
  }

  const closedPreviewIds = []
  for (const id of previewIds) {
    const closed = await closeTemplatePreviewInternal(id)
    if (closed) closedPreviewIds.push(id)
  }

  const closedSsoRunIds = []
  for (const id of ssoRunIds) {
    const closed = await closeSsoAutomationInternal(id)
    if (closed) closedSsoRunIds.push(id)
  }

  return {
    ok: true,
    closedLoginSessionIds,
    closedRunIds,
    closedPreviewIds,
    closedSsoRunIds,
    closedCount:
      closedLoginSessionIds.length
      + closedRunIds.length
      + closedPreviewIds.length
      + closedSsoRunIds.length
  }
}

export async function verifySession(args = {}, ctx = {}) {
  return await rehydrateSession(
    {
      ...args,
      headless: true,
      keepOpen: false
    },
    ctx
  )
}

export async function closeRehydrateRun(args = {}) {
  const runId = toSafeString(args?.runId)
  if (!runId) {
    throw new Error('runId required')
  }
  const closed = await closeRehydrateRunInternal(runId)
  return {
    ok: true,
    runId,
    closed
  }
}

export const handlers = {
  listProfiles,
  readState,
  saveProfile,
  deleteProfile,
  listTemplates,
  saveLoginProvider,
  deleteLoginProvider,
  createJenkinsLoginProvider,
  inspectLoginSurface,
  getTemplate,
  saveTemplate,
  deleteTemplate,
  beginLoginSession,
  captureLoginState,
  closeLoginSession,
  listActiveLoginSessions,
  rehydrateSession,
  verifySession,
  closeRehydrateRun,
  previewTemplate,
  captureTemplatePreviewState,
  closeTemplatePreview,
  listActiveSsoAutomations,
  startSsoAutomation,
  submitSsoCaptcha,
  submitSsoSms,
  cancelSsoAutomation,
  closeAllRuntimes
}
