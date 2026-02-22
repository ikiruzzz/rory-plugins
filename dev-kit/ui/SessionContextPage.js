const Vue = window.__VUE__

function safeStringify(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function collectOptionValues(...groups) {
  const values = new Set()
  groups.forEach((group) => {
    if (!Array.isArray(group)) return
    group.forEach((item) => {
      const value = String(item || '').trim()
      if (value) values.add(value)
    })
  })
  return Array.from(values)
}

function summarizeInlineText(value, maxLength = 120) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  if (text.length <= maxLength) return text
  return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`
}

const INFO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 10v6"></path><path d="M12 7.25h.01"></path></svg>'

function renderInfoButton(open, onClick, label = '查看说明') {
  return Vue.h('button', {
    class: ['info-toggle', open ? 'active' : ''],
    type: 'button',
    title: label,
    'aria-label': label,
    onClick
  }, [
    Vue.h('span', { class: 'info-toggle-icon', innerHTML: INFO_ICON })
  ])
}

function renderInfoPanel(title, items = []) {
  return Vue.h('section', { class: 'info-panel' }, [
    Vue.h('div', { class: 'info-panel-title' }, title),
    Vue.h('ul', { class: 'info-panel-list' }, (items || []).map((item) => Vue.h('li', {}, item)))
  ])
}

function renderModalInBody(node) {
  if (!node || !Vue?.Teleport) return node
  return Vue.h(Vue.Teleport, { to: 'body' }, [node])
}

function normalizeLoginProvider(provider = {}) {
  return {
    id: String(provider?.id || '').trim(),
    name: String(provider?.name || '').trim(),
    description: String(provider?.description || '').trim(),
    targetUrl: String(provider?.targetUrl || '').trim(),
    entryMode: ['sso-init', 'authorize', 'auto'].includes(String(provider?.entryMode || '').trim())
      ? String(provider.entryMode)
      : 'sso-init',
    ssoInitUrl: String(provider?.ssoInitUrl || '').trim(),
    authorizeUrl: String(provider?.authorizeUrl || '').trim(),
    providerLoginUrlPattern: String(provider?.providerLoginUrlPattern || '').trim(),
    successUrlPattern: String(provider?.successUrlPattern || '').trim(),
    username: String(provider?.username || '').trim(),
    password: String(provider?.password || '').trim(),
    selectors: provider?.selectors && typeof provider.selectors === 'object' ? provider.selectors : {},
    requests: provider?.requests && typeof provider.requests === 'object' ? provider.requests : {},
    navigation: provider?.navigation && typeof provider.navigation === 'object' ? provider.navigation : {},
    tags: Array.isArray(provider?.tags)
      ? provider.tags.map((item) => String(item || '').trim().toLowerCase()).filter(Boolean)
      : []
  }
}

function toLoginProviderIdSegment(value, fallback = 'provider') {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
  return normalized || fallback
}

function hasLoginProviderTag(provider = {}, tag = '') {
  const wanted = String(tag || '').trim().toLowerCase()
  if (!wanted) return false
  return normalizeLoginProvider(provider).tags.includes(wanted)
}

function resolveLoginProvider(providers = [], providerId = '', defaultProviderId = '') {
  const normalizedProviders = Array.isArray(providers) ? providers.map((item) => normalizeLoginProvider(item)) : []
  const requestedId = String(providerId || '').trim()
  if (requestedId) {
    const requested = normalizedProviders.find((item) => item.id === requestedId)
    if (requested) return requested
  }
  const fallbackId = String(defaultProviderId || '').trim()
  if (fallbackId) {
    const fallback = normalizedProviders.find((item) => item.id === fallbackId)
    if (fallback) return fallback
  }
  return normalizedProviders[0] || normalizeLoginProvider({})
}

function buildDefaultLoginAutomation(template = {}, provider = {}, defaultProviderId = '') {
  const resolvedProvider = normalizeLoginProvider(provider)
  return {
    enabled: false,
    presetId: String(resolvedProvider.id || defaultProviderId || ''),
    label: String(resolvedProvider.name || '默认站点登录器'),
    targetUrl: String(resolvedProvider.targetUrl || template?.previewUrl || ''),
    entryMode: resolvedProvider.entryMode || 'sso-init',
    ssoInitUrl: String(resolvedProvider.ssoInitUrl || ''),
    authorizeUrl: String(resolvedProvider.authorizeUrl || ''),
    providerLoginUrlPattern: String(resolvedProvider.providerLoginUrlPattern || ''),
    successUrlPattern: String(resolvedProvider.successUrlPattern || ''),
    profileId: '',
    profileName: '',
    saveProfile: true,
    keepBrowserOpen: false,
    notes: ''
  }
}

function resolveLoginAutomation(template = {}, providers = [], defaultProviderId = '') {
  const saved = template?.loginAutomation && typeof template.loginAutomation === 'object'
    ? template.loginAutomation
    : {}
  const provider = resolveLoginProvider(
    providers,
    saved?.presetId || saved?.providerId,
    defaultProviderId
  )
  const fallback = buildDefaultLoginAutomation(template, provider, defaultProviderId)
  return {
    ...fallback,
    ...saved,
    presetId: String(saved?.presetId || saved?.providerId || fallback.presetId || ''),
    label: String(saved?.label || provider?.name || fallback.label || '默认站点登录器'),
    targetUrl: String(saved?.targetUrl || fallback.targetUrl || ''),
    providerLoginUrlPattern: String(saved?.providerLoginUrlPattern || fallback.providerLoginUrlPattern || ''),
    entryMode: ['sso-init', 'authorize', 'auto'].includes(String(saved?.entryMode || fallback.entryMode || '').trim())
      ? String(saved?.entryMode || fallback.entryMode)
      : 'sso-init',
    enabled: saved?.enabled === true,
    saveProfile: saved?.saveProfile !== false,
    keepBrowserOpen: saved?.keepBrowserOpen === true
  }
}

function sanitizeImportedLoginAutomation(text, template = {}, providers = [], defaultProviderId = '') {
  const raw = JSON.parse(String(text || '{}'))
  const provider = resolveLoginProvider(
    providers,
    raw?.presetId || raw?.providerId,
    defaultProviderId
  )
  const merged = {
    ...buildDefaultLoginAutomation(template, provider, defaultProviderId),
    ...(raw && typeof raw === 'object' ? raw : {})
  }
  return {
    enabled: merged.enabled === true,
    presetId: String(merged.presetId || merged.providerId || provider?.id || defaultProviderId || ''),
    label: String(merged.label || provider?.name || '默认站点登录器'),
    targetUrl: String(merged.targetUrl || template?.previewUrl || ''),
    entryMode: ['sso-init', 'authorize', 'auto'].includes(String(merged.entryMode || '').trim())
      ? String(merged.entryMode)
      : 'sso-init',
    ssoInitUrl: String(merged.ssoInitUrl || ''),
    authorizeUrl: String(merged.authorizeUrl || ''),
    providerLoginUrlPattern: String(merged.providerLoginUrlPattern || provider?.providerLoginUrlPattern || ''),
    successUrlPattern: String(merged.successUrlPattern || ''),
    profileId: String(merged.profileId || ''),
    profileName: String(merged.profileName || ''),
    saveProfile: merged.saveProfile !== false,
    keepBrowserOpen: merged.keepBrowserOpen === true,
    notes: String(merged.notes || '')
  }
}

function looksLikeLoginProviderPayload(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const providerKeys = ['id', 'name', 'description', 'username', 'password', 'selectors', 'requests', 'navigation', 'tags']
  return providerKeys.some((key) => Object.prototype.hasOwnProperty.call(value, key))
}

function extractImportedSsoBundle(text) {
  const raw = JSON.parse(String(text || '{}'))
  const root = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const providerRaw = root?.provider && typeof root.provider === 'object' && !Array.isArray(root.provider)
    ? root.provider
    : (looksLikeLoginProviderPayload(root) ? root : null)
  const automationRaw = root?.loginAutomation && typeof root.loginAutomation === 'object' && !Array.isArray(root.loginAutomation)
    ? root.loginAutomation
    : (providerRaw ? null : root)
  return {
    provider: providerRaw ? normalizeLoginProvider(providerRaw) : null,
    loginAutomation: automationRaw && typeof automationRaw === 'object' && !Array.isArray(automationRaw)
      ? automationRaw
      : null
  }
}

function isBuiltinLoginProviderId(providers = [], providerId = '') {
  const wanted = String(providerId || '').trim()
  if (!wanted) return false
  return (Array.isArray(providers) ? providers : []).some((provider) => (
    String(provider?.id || '').trim() === wanted && hasLoginProviderTag(provider, 'builtin')
  ))
}

function createEmptyProviderSelectors() {
  return {
    loginReady: '',
    username: '',
    password: '',
    captchaImage: '',
    captchaInput: '',
    requestSmsButton: '',
    smsInput: '',
    submitButton: ''
  }
}

function createEmptyProviderRequests() {
  return {
    smsRequestUrlPattern: '',
    loginRequestUrlPattern: ''
  }
}

function createEmptyProviderNavigation() {
  return {
    fallbackMode: 'none',
    authorizeUrlPattern: ''
  }
}

export default {
  name: 'SessionContextPage',
  setup() {
    const loading = Vue.ref(false)
    const savingTemplate = Vue.ref(false)
    const busyTemplateId = Vue.ref('')
    const busyTemplateInjectId = Vue.ref('')
    const savingInjectedSession = Vue.ref(false)
    const testingTemplate = Vue.ref(false)
    const closingAllRuntimes = Vue.ref(false)
    const errorText = Vue.ref('')
    const statusText = Vue.ref('就绪')
    const outputText = Vue.ref('')

    const profiles = Vue.ref([])
    const templates = Vue.ref([])
    const loginProviders = Vue.ref([])
    const loginSessions = Vue.ref([])
    const defaultLoginProviderId = Vue.ref('')

    const contextEditorMode = Vue.ref('hidden')
    const contextSearch = Vue.ref('')

    const selectedTemplateId = Vue.ref('')
    const latestTemplatePreviewId = Vue.ref('')
    const templatePreviewByTemplateId = Vue.ref({})
    const injectedSessionModalVisible = Vue.ref(false)
    const editingTemplateId = Vue.ref('')
    const pageInfoVisible = Vue.ref(false)
    const ssoInfoVisible = Vue.ref(false)
    const templateInfoVisibleById = Vue.ref({})
    const actionMenuState = Vue.reactive({
      templateId: '',
      top: 0,
      left: 0,
      minWidth: 188
    })

    const templateForm = Vue.reactive({
      id: '',
      name: '',
      locale: '',
      timezoneId: '',
      viewportWidth: 1280,
      viewportHeight: 900,
      colorScheme: '',
      launchMode: 'browser-context',
      previewUrl: '',
      proxyServer: ''
    })

    const injectedSessionForm = Vue.reactive({
      templateId: '',
      templateName: '',
      profileName: ''
    })

    const ssoModalVisible = Vue.ref(false)
    const ssoConfigDraft = Vue.ref('')
    const ssoStarting = Vue.ref(false)
    const ssoSubmittingCaptcha = Vue.ref(false)
    const ssoSubmittingSms = Vue.ref(false)
    const ssoCancelling = Vue.ref(false)
    const ssoGeneratingAi = Vue.ref(false)
    const ssoOptimizingAi = Vue.ref(false)
    const ssoDeletingProvider = Vue.ref(false)
    const ssoInspectingCurrentPage = Vue.ref(false)
    const ssoRunId = Vue.ref('')
    const ssoStage = Vue.ref('config')
    const ssoCaptchaInput = Vue.ref('')
    const ssoSmsInput = Vue.ref('')
    const ssoCaptchaDataUrl = Vue.ref('')
    const ssoCaptchaImagePath = Vue.ref('')
    const ssoResultText = Vue.ref('')

    const ssoForm = Vue.reactive({
      templateId: '',
      templateName: '',
      enabled: false,
      presetId: '',
      label: '默认站点登录器',
      proxyServer: '',
      targetUrl: '',
      entryMode: 'sso-init',
      ssoInitUrl: '',
      authorizeUrl: '',
      providerLoginUrlPattern: '',
      successUrlPattern: '',
      username: '',
      password: '',
      profileId: '',
      profileName: '',
      saveProfile: true,
      keepBrowserOpen: false,
      notes: ''
    })

    const providerManagerVisible = Vue.ref(false)
    const providerSearch = Vue.ref('')
    const providerEditorMode = Vue.ref('hidden')
    const editingProviderId = Vue.ref('')
    const savingProviderForm = Vue.ref(false)
    const deletingProviderId = Vue.ref('')
    const providerForm = Vue.reactive({
      id: '',
      name: '',
      description: '',
      targetUrl: '',
      entryMode: 'sso-init',
      ssoInitUrl: '',
      authorizeUrl: '',
      providerLoginUrlPattern: '',
      successUrlPattern: '',
      username: '',
      password: '',
      tagsText: '',
      selectorsJson: JSON.stringify(createEmptyProviderSelectors(), null, 2),
      requestsJson: JSON.stringify(createEmptyProviderRequests(), null, 2),
      navigationJson: JSON.stringify(createEmptyProviderNavigation(), null, 2)
    })

    const sanitizeIpcPayload = (value) => {
      if (value == null) return {}
      if (typeof value !== 'object') return value
      try {
        return JSON.parse(JSON.stringify(value))
      } catch {
        return {}
      }
    }

    const invokePlugin = async (pluginId, handler, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        throw new Error('IPC 通道不可用')
      }
      return await ipc.invoke(`plugin:${pluginId}:${handler}`, sanitizeIpcPayload(payload))
    }

    const invoke = async (handler, payload = {}) => await invokePlugin('mywork', handler, payload)

    const focusInputLater = (selector) => {
      window.setTimeout(() => {
        try {
          const el = document.querySelector(selector)
          el?.focus?.()
        } catch {
          // ignore dom errors
        }
      }, 60)
    }

    const setOutput = (value) => {
      outputText.value = safeStringify(value)
    }

    const toPlainObject = (value) => {
      try {
        return JSON.parse(JSON.stringify(value == null ? {} : value))
      } catch {
        return {}
      }
    }

    const parseObjectText = (text, label, fallbackFactory = () => ({})) => {
      const raw = String(text || '').trim()
      if (!raw) return fallbackFactory()
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch (error) {
        throw new Error(`${label} 不是合法 JSON: ${error?.message || String(error)}`)
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`${label} 必须是 JSON 对象`)
      }
      return parsed
    }

    const extractAiReplyText = (value) => {
      const visit = (input) => {
        if (typeof input === 'string') {
          const text = input.trim()
          return text || ''
        }
        if (Array.isArray(input)) {
          for (let idx = input.length - 1; idx >= 0; idx -= 1) {
            const text = visit(input[idx])
            if (text) return text
          }
          return ''
        }
        if (!input || typeof input !== 'object') return ''

        const directKeys = ['text', 'reply', 'content', 'message']
        for (const key of directKeys) {
          const text = visit(input[key])
          if (text) return text
        }
        const partText = visit(input.parts)
        if (partText) return partText

        const branchKeys = ['data', 'output', 'result', 'messages']
        for (const key of branchKeys) {
          const text = visit(input[key])
          if (text) return text
        }
        return ''
      }
      return visit(value)
    }

    const extractJsonBlock = (text) => {
      const raw = String(text || '').trim()
      if (!raw) return ''
      if (raw.startsWith('{')) return raw
      const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
      if (fenced?.[1]) return String(fenced[1]).trim()
      const start = raw.indexOf('{')
      const end = raw.lastIndexOf('}')
      if (start >= 0 && end > start) {
        return raw.slice(start, end + 1).trim()
      }
      return raw
    }

    const getTemplatePreviewId = (templateId) => {
      const key = String(templateId || '')
      if (!key) return ''
      return String(templatePreviewByTemplateId.value?.[key] || '')
    }

    const bindTemplatePreview = (templateId, previewId) => {
      const key = String(templateId || '')
      const val = String(previewId || '')
      if (!key || !val) return
      templatePreviewByTemplateId.value = {
        ...(templatePreviewByTemplateId.value || {}),
        [key]: val
      }
    }

    const unbindTemplatePreviewByIds = (previewIds) => {
      if (!Array.isArray(previewIds) || !previewIds.length) return
      const removed = new Set(previewIds.map((id) => String(id || '')).filter(Boolean))
      const next = {}
      Object.entries(templatePreviewByTemplateId.value || {}).forEach(([templateId, previewId]) => {
        if (!removed.has(String(previewId || ''))) {
          next[templateId] = previewId
        }
      })
      templatePreviewByTemplateId.value = next
    }

    const unbindTemplatePreviewByTemplateId = (templateId) => {
      const key = String(templateId || '')
      if (!key) return
      const next = { ...(templatePreviewByTemplateId.value || {}) }
      delete next[key]
      templatePreviewByTemplateId.value = next
    }

    const toggleTemplateInfo = (templateId) => {
      const key = String(templateId || '').trim()
      if (!key) return
      templateInfoVisibleById.value = {
        ...(templateInfoVisibleById.value || {}),
        [key]: !Boolean(templateInfoVisibleById.value?.[key])
      }
    }

    const isTemplateInfoVisible = (templateId) => Boolean(templateInfoVisibleById.value?.[String(templateId || '').trim()])

    const isTemplateActionMenuOpen = (templateId) => actionMenuState.templateId === String(templateId || '').trim()

    const openTemplateActionMenu = (templateId, event) => {
      const key = String(templateId || '').trim()
      const trigger = event?.currentTarget
      if (!key || !trigger?.getBoundingClientRect) return
      const rect = trigger.getBoundingClientRect()
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1280
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800
      const estimatedMenuHeight = 324
      const minWidth = Math.max(188, Math.round(rect.width + 68))
      const nextLeft = Math.min(
        Math.max(12, rect.right - minWidth),
        Math.max(12, viewportWidth - minWidth - 12)
      )
      const fitsBelow = rect.bottom + 8 + estimatedMenuHeight <= viewportHeight - 12
      actionMenuState.templateId = key
      actionMenuState.left = nextLeft
      actionMenuState.top = fitsBelow
        ? Math.max(12, rect.bottom + 8)
        : Math.max(12, rect.top - estimatedMenuHeight - 8)
      actionMenuState.minWidth = minWidth
    }

    const toggleTemplateActionMenu = (templateId, event) => {
      const key = String(templateId || '').trim()
      if (!key) return
      if (actionMenuState.templateId === key) {
        closeTemplateActionMenu(key)
        return
      }
      openTemplateActionMenu(key, event)
    }

    const closeTemplateActionMenu = (templateId = '') => {
      const key = String(templateId || '').trim()
      if (!key || actionMenuState.templateId === key) {
        actionMenuState.templateId = ''
      }
    }

    const resetTemplateForm = () => {
      templateForm.id = ''
      templateForm.name = ''
      templateForm.locale = ''
      templateForm.timezoneId = ''
      templateForm.viewportWidth = 1280
      templateForm.viewportHeight = 900
      templateForm.colorScheme = ''
      templateForm.launchMode = 'browser-context'
      templateForm.previewUrl = ''
      templateForm.proxyServer = ''
      editingTemplateId.value = ''
    }

    const hideContextEditor = () => {
      contextEditorMode.value = 'hidden'
      resetTemplateForm()
    }

    const openNewContextEditor = () => {
      hideContextEditor()
      contextEditorMode.value = 'create'
      statusText.value = '新建浏览器方案'
      focusInputLater('.template-name-input')
    }

    const profileByDefaultTemplateId = Vue.computed(() => {
      const map = new Map()
      ;(profiles.value || [])
        .slice()
        .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
        .forEach((item) => {
          const templateId = String(item?.defaultTemplateId || '')
          if (!templateId || map.has(templateId)) return
          map.set(templateId, item)
        })
      return map
    })
    const boundTemplateCount = Vue.computed(() => (
      (templates.value || []).filter((item) => profileByDefaultTemplateId.value.has(String(item?.id || ''))).length
    ))

    const targetUrlOptions = Vue.computed(() => collectOptionValues(
      (profiles.value || []).map((item) => item?.loginUrl),
      (profiles.value || []).map((item) => item?.verify?.url),
      (templates.value || []).map((item) => item?.previewUrl),
      ['about:blank']
    ))

    const localeOptions = Vue.computed(() => collectOptionValues(
      (templates.value || []).map((item) => item?.locale),
      ['zh-CN', 'en-US', 'ja-JP']
    ))

    const timezoneOptions = Vue.computed(() => collectOptionValues(
      (templates.value || []).map((item) => item?.timezoneId),
      ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'America/Los_Angeles']
    ))

    const proxyServerOptions = Vue.computed(() => collectOptionValues(
      (templates.value || []).map((item) => item?.proxy?.server),
      ['http://127.0.0.1:7890', 'socks5://127.0.0.1:1080']
    ))

    const viewportWidthOptions = Vue.computed(() => collectOptionValues(
      (templates.value || []).map((item) => item?.viewport?.width),
      [375, 414, 768, 1024, 1280, 1366, 1440, 1920]
    ))

    const viewportHeightOptions = Vue.computed(() => collectOptionValues(
      (templates.value || []).map((item) => item?.viewport?.height),
      [667, 736, 812, 900, 1024, 1080]
    ))

    const profileIdOptions = Vue.computed(() => collectOptionValues(
      (profiles.value || []).map((item) => item?.id)
    ))

    const ssoTargetUrlOptions = Vue.computed(() => collectOptionValues(
      targetUrlOptions.value,
      (loginProviders.value || []).map((item) => item?.targetUrl)
    ))

    const selectedLoginProvider = Vue.computed(() => resolveLoginProvider(
      loginProviders.value,
      ssoForm.presetId,
      defaultLoginProviderId.value
    ))
    const selectedLoginProviderIsBuiltin = Vue.computed(() => hasLoginProviderTag(
      selectedLoginProvider.value,
      'builtin'
    ))
    const ssoAiBusy = Vue.computed(() => ssoGeneratingAi.value || ssoOptimizingAi.value)
    const ssoProviderBusy = Vue.computed(() => (
      ssoAiBusy.value || ssoDeletingProvider.value || ssoInspectingCurrentPage.value
    ))
    const filteredLoginProviders = Vue.computed(() => {
      const keyword = String(providerSearch.value || '').trim().toLowerCase()
      if (!keyword) return loginProviders.value || []
      return (loginProviders.value || []).filter((provider) => {
        const normalized = normalizeLoginProvider(provider)
        const haystack = [
          normalized.id,
          normalized.name,
          normalized.description,
          normalized.targetUrl,
          normalized.entryMode,
          ...(normalized.tags || [])
        ].filter(Boolean).join(' ').toLowerCase()
        return haystack.includes(keyword)
      })
    })


    const filteredTemplates = Vue.computed(() => {
      const keyword = String(contextSearch.value || '').trim().toLowerCase()
      if (!keyword) return templates.value || []
      return (templates.value || []).filter((template) => {
        const templateId = String(template?.id || '')
        const proxyServer = String(template?.proxy?.server || '').trim()
        const pieces = [
          templateId,
          template?.name,
          template?.description,
          template?.launchMode,
          proxyServer || '直连',
          template?.previewUrl
        ]
        const haystack = pieces.filter(Boolean).join(' ').toLowerCase()
        return haystack.includes(keyword)
      })
    })

    const selectedTemplate = Vue.computed(() => {
      const selectedId = String(selectedTemplateId.value || '').trim()
      if (!selectedId) return null
      return (templates.value || []).find((item) => String(item?.id || '') === selectedId) || null
    })

    const configuredLoginTemplateCount = Vue.computed(() => (
      (templates.value || []).filter((item) => item?.loginAutomation?.enabled === true).length
    ))

    const previewConfiguredCount = Vue.computed(() => (
      (templates.value || []).filter((item) => String(item?.previewUrl || '').trim()).length
    ))

    const contextOverviewCards = Vue.computed(() => ([
      {
        label: '浏览器方案',
        value: String((templates.value || []).length),
        detail: `当前可见 ${(filteredTemplates.value || []).length} 条`
      },
      {
        label: '已配登录器',
        value: String(configuredLoginTemplateCount.value),
        detail: `${boundTemplateCount.value} 条已绑定默认凭据`
      },
      {
        label: '活跃登录',
        value: String((loginSessions.value || []).length),
        detail: previewConfiguredCount.value ? `${previewConfiguredCount.value} 条带测试地址` : '还没有配置测试地址'
      },
      {
        label: '当前方案',
        value: String(selectedTemplate.value?.name || '未选择'),
        detail: summarizeInlineText(
          selectedTemplate.value?.previewUrl
            ? `${launchModeLabel(selectedTemplate.value?.launchMode || 'browser-context')} · ${selectedTemplate.value.previewUrl}`
            : `${launchModeLabel(selectedTemplate.value?.launchMode || 'browser-context')} · 默认空白页`,
          80
        )
      }
    ]))

    const loadProfiles = async () => {
      const res = await invoke('listProfiles', { withStateStats: true })
      profiles.value = Array.isArray(res?.profiles) ? res.profiles : []
      loginSessions.value = Array.isArray(res?.activeLoginSessions) ? res.activeLoginSessions : []
    }

    const loadTemplates = async () => {
      const res = await invoke('listTemplates', {})
      loginProviders.value = Array.isArray(res?.loginProviders) ? res.loginProviders : []
      defaultLoginProviderId.value = String(
        res?.defaultLoginProviderId
        || loginProviders.value?.[0]?.id
        || ''
      )
      templates.value = Array.isArray(res?.templates) ? res.templates : []

      if (!selectedTemplateId.value && templates.value.length) {
        selectedTemplateId.value = String(templates.value[0].id || '')
      } else if (selectedTemplateId.value && !templates.value.find((item) => item.id === selectedTemplateId.value)) {
        selectedTemplateId.value = templates.value[0] ? String(templates.value[0].id || '') : ''
      }

    }

    const refreshAll = async () => {
      loading.value = true
      errorText.value = ''
      try {
        await Promise.all([loadProfiles(), loadTemplates()])
        statusText.value = `模板 ${templates.value.length} · 已绑定凭据 ${boundTemplateCount.value} · 活跃登录 ${loginSessions.value.length}`
      } catch (error) {
        errorText.value = error?.message || String(error)
        statusText.value = '刷新失败'
      } finally {
        loading.value = false
      }
    }

    const resetProviderForm = () => {
      providerForm.id = ''
      providerForm.name = ''
      providerForm.description = ''
      providerForm.targetUrl = ''
      providerForm.entryMode = 'sso-init'
      providerForm.ssoInitUrl = ''
      providerForm.authorizeUrl = ''
      providerForm.providerLoginUrlPattern = ''
      providerForm.successUrlPattern = ''
      providerForm.username = ''
      providerForm.password = ''
      providerForm.tagsText = ''
      providerForm.selectorsJson = JSON.stringify(createEmptyProviderSelectors(), null, 2)
      providerForm.requestsJson = JSON.stringify(createEmptyProviderRequests(), null, 2)
      providerForm.navigationJson = JSON.stringify(createEmptyProviderNavigation(), null, 2)
      editingProviderId.value = ''
    }

    const fillProviderForm = (provider, asCopy = false) => {
      const normalized = normalizeLoginProvider(provider)
      providerForm.id = asCopy ? '' : normalized.id
      providerForm.name = asCopy && normalized.name ? `${normalized.name} 自定义方案` : normalized.name
      providerForm.description = normalized.description
      providerForm.targetUrl = normalized.targetUrl
      providerForm.entryMode = normalized.entryMode || 'sso-init'
      providerForm.ssoInitUrl = normalized.ssoInitUrl
      providerForm.authorizeUrl = normalized.authorizeUrl
      providerForm.providerLoginUrlPattern = normalized.providerLoginUrlPattern
      providerForm.successUrlPattern = normalized.successUrlPattern
      providerForm.username = normalized.username
      providerForm.password = normalized.password
      providerForm.tagsText = (normalized.tags || [])
        .filter((item) => item !== 'builtin')
        .join(', ')
      providerForm.selectorsJson = JSON.stringify(
        { ...createEmptyProviderSelectors(), ...(normalized.selectors || {}) },
        null,
        2
      )
      providerForm.requestsJson = JSON.stringify(
        { ...createEmptyProviderRequests(), ...(normalized.requests || {}) },
        null,
        2
      )
      providerForm.navigationJson = JSON.stringify(
        { ...createEmptyProviderNavigation(), ...(normalized.navigation || {}) },
        null,
        2
      )
      editingProviderId.value = asCopy ? '' : normalized.id
    }

    const closeProviderManager = () => {
      providerManagerVisible.value = false
      providerEditorMode.value = 'hidden'
      providerSearch.value = ''
      resetProviderForm()
    }

    const openProviderManager = () => {
      providerManagerVisible.value = true
      providerEditorMode.value = 'hidden'
      resetProviderForm()
      errorText.value = ''
      statusText.value = '查看站点方案列表'
    }

    const openCreateProvider = () => {
      providerEditorMode.value = 'create'
      resetProviderForm()
      errorText.value = ''
      statusText.value = '新建站点方案'
      focusInputLater('.provider-name-input')
    }

    const openEditProvider = (provider) => {
      if (hasLoginProviderTag(provider, 'builtin')) {
        errorText.value = '内置方案不能直接编辑，可复制为自定义方案后再编辑'
        return
      }
      fillProviderForm(provider, false)
      providerEditorMode.value = 'edit'
      errorText.value = ''
      statusText.value = `编辑站点方案: ${provider?.name || provider?.id || '未命名'}`
      focusInputLater('.provider-name-input')
    }

    const copyProvider = (provider) => {
      fillProviderForm(provider, true)
      providerEditorMode.value = 'create'
      errorText.value = ''
      statusText.value = `复制站点方案: ${provider?.name || provider?.id || '未命名'}`
      focusInputLater('.provider-name-input')
    }

    const chooseProvider = (provider) => {
      const providerId = String(provider?.id || '').trim()
      if (!providerId) return
      applyLoginProviderToSsoForm(providerId)
      statusText.value = `已选择站点方案: ${provider?.name || providerId}`
      errorText.value = ''
      closeProviderManager()
    }

    const saveProviderForm = async () => {
      const name = String(providerForm.name || '').trim()
      if (!name) {
        errorText.value = '站点方案名称必填'
        return
      }
      const rawId = String(providerForm.id || '').trim()
      if (rawId.startsWith('builtin-')) {
        errorText.value = '站点方案 id 不能以 builtin- 开头'
        return
      }

      savingProviderForm.value = true
      errorText.value = ''
      try {
        const payload = {
          ...(providerEditorMode.value === 'edit' && editingProviderId.value
            ? { id: editingProviderId.value }
            : (rawId ? { id: rawId } : {})),
          name,
          description: String(providerForm.description || '').trim(),
          targetUrl: String(providerForm.targetUrl || '').trim(),
          entryMode: String(providerForm.entryMode || 'sso-init').trim() || 'sso-init',
          ssoInitUrl: String(providerForm.ssoInitUrl || '').trim(),
          authorizeUrl: String(providerForm.authorizeUrl || '').trim(),
          providerLoginUrlPattern: String(providerForm.providerLoginUrlPattern || '').trim(),
          successUrlPattern: String(providerForm.successUrlPattern || '').trim(),
          username: String(providerForm.username || ''),
          password: String(providerForm.password || ''),
          tags: String(providerForm.tagsText || '')
            .split(/[\n,]/g)
            .map((item) => String(item || '').trim().toLowerCase())
            .filter(Boolean)
            .filter((item) => item !== 'builtin'),
          selectors: parseObjectText(providerForm.selectorsJson, 'selectors', createEmptyProviderSelectors),
          requests: parseObjectText(providerForm.requestsJson, 'requests', createEmptyProviderRequests),
          navigation: parseObjectText(providerForm.navigationJson, 'navigation', createEmptyProviderNavigation)
        }
        const res = await invoke('saveLoginProvider', payload)
        await loadTemplates()
        const savedProvider = res?.loginProvider
          || resolveLoginProvider(loginProviders.value, payload.id, defaultLoginProviderId.value)
          || payload
        applyLoginProviderToSsoForm(String(savedProvider?.id || ''))
        const exportedProvider = {
          ...normalizeLoginProvider(savedProvider),
          username: '',
          password: ''
        }
        ssoConfigDraft.value = JSON.stringify({
          provider: exportedProvider,
          loginAutomation: buildSsoTemplateConfigPayload()
        }, null, 2)
        setOutput({ saveLoginProvider: res })
        statusText.value = providerEditorMode.value === 'edit'
          ? `站点方案已更新: ${savedProvider?.name || savedProvider?.id || name}`
          : `站点方案已创建: ${savedProvider?.name || savedProvider?.id || name}`
        providerManagerVisible.value = false
        providerEditorMode.value = 'hidden'
        resetProviderForm()
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        savingProviderForm.value = false
      }
    }

    const deleteProviderFromManager = async (provider) => {
      const providerId = String(provider?.id || '').trim()
      const providerName = String(provider?.name || providerId || '未命名方案')
      if (!providerId) return
      if (hasLoginProviderTag(provider, 'builtin')) {
        errorText.value = '内置方案不能删除，可复制为自定义方案后再处理'
        return
      }
      if (!window.confirm(`确认删除站点方案“${providerName}”吗？引用它的模板会回退到默认方案。`)) return

      deletingProviderId.value = providerId
      errorText.value = ''
      try {
        const res = await invoke('deleteLoginProvider', { id: providerId })
        await loadTemplates()
        const template = (templates.value || []).find((item) => String(item?.id || '') === String(ssoForm.templateId || '')) || selectedTemplate.value || {}
        const automation = resolveLoginAutomation(template, loginProviders.value, defaultLoginProviderId.value)
        applySsoAutomationToForm(template, automation, { preserveSecrets: true })
        ssoConfigDraft.value = JSON.stringify(buildSsoTemplateConfigPayload(), null, 2)
        if (editingProviderId.value === providerId) {
          providerEditorMode.value = 'hidden'
          resetProviderForm()
        }
        setOutput({ deleteLoginProvider: res })
        statusText.value = `已删除站点方案: ${providerName}`
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        deletingProviderId.value = ''
      }
    }

    const renderStatCard = (item) => Vue.h('div', { class: 'stat-card' }, [
      Vue.h('div', { class: 'stat-label' }, String(item?.label || '-')),
      Vue.h('div', { class: 'stat-value', title: String(item?.value || '-') }, String(item?.value || '-')),
      Vue.h('div', { class: 'stat-detail', title: String(item?.detail || '') }, String(item?.detail || ''))
    ])

    const buildProxyPayload = () => {
      const server = String(templateForm.proxyServer || '').trim()
      if (!server) return undefined
      return { server }
    }

    const saveTemplate = async () => {
      if (!String(templateForm.name || '').trim()) {
        errorText.value = '方案名称必填'
        return
      }
      savingTemplate.value = true
      errorText.value = ''
      try {
        const payload = {
          id: templateForm.id || undefined,
          name: templateForm.name,
          locale: templateForm.locale,
          timezoneId: templateForm.timezoneId,
          viewportWidth: Number(templateForm.viewportWidth || 1280),
          viewportHeight: Number(templateForm.viewportHeight || 900),
          colorScheme: templateForm.colorScheme || undefined,
          launchMode: templateForm.launchMode || 'browser-context',
          previewUrl: templateForm.previewUrl || undefined,
          proxy: buildProxyPayload()
        }
        const res = await invoke('saveTemplate', payload)
        setOutput(res)
        selectedTemplateId.value = String(res?.template?.id || selectedTemplateId.value || '')
        statusText.value = templateForm.id ? '浏览器方案已更新' : '浏览器方案已创建'
        hideContextEditor()
        await Promise.all([loadTemplates(), loadProfiles()])
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        savingTemplate.value = false
      }
    }

    const fillTemplateFormFromTemplate = (template, asCopy = false) => {
      const templateId = String(template?.id || '')
      templateForm.id = asCopy ? '' : templateId
      templateForm.name = template?.name || ''
      if (asCopy && templateForm.name) {
        templateForm.name = `${templateForm.name}（副本）`
      }
      templateForm.locale = template?.locale || ''
      templateForm.timezoneId = template?.timezoneId || ''
      templateForm.viewportWidth = Number(template?.viewport?.width || 1280)
      templateForm.viewportHeight = Number(template?.viewport?.height || 900)
      templateForm.colorScheme = template?.colorScheme || ''
      templateForm.launchMode = template?.launchMode || 'browser-context'
      templateForm.previewUrl = template?.previewUrl || ''
      templateForm.proxyServer = template?.proxy?.server || ''
      editingTemplateId.value = asCopy ? '' : templateId
    }

    const editTemplate = (template) => {
      fillTemplateFormFromTemplate(template, false)
      selectedTemplateId.value = template?.id || ''
      contextEditorMode.value = 'edit'
      errorText.value = ''
      statusText.value = `编辑浏览器方案: ${template.name || template.id}`
      focusInputLater('.template-name-input')
    }

    const copyTemplate = (template) => {
      fillTemplateFormFromTemplate(template, true)
      contextEditorMode.value = 'create'
      errorText.value = ''
      statusText.value = `复制浏览器方案: ${template?.name || template?.id}`
      focusInputLater('.template-name-input')
    }

    const removeTemplate = async (template) => {
      if (!window.confirm(`确认删除浏览器方案 ${template?.name || template?.id} ?`)) return
      busyTemplateId.value = String(template?.id || '')
      try {
        const res = await invoke('deleteTemplate', { templateId: template?.id })
        setOutput(res)
        unbindTemplatePreviewByTemplateId(template?.id)
        statusText.value = '浏览器方案已删除'
        await Promise.all([loadTemplates(), loadProfiles()])
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        busyTemplateId.value = ''
      }
    }

    const testContextFromEditor = async () => {
      testingTemplate.value = true
      errorText.value = ''
      try {
        const payload = {
          id: templateForm.id || undefined,
          name: templateForm.name || 'context-preview',
          locale: templateForm.locale,
          timezoneId: templateForm.timezoneId,
          viewportWidth: Number(templateForm.viewportWidth || 1280),
          viewportHeight: Number(templateForm.viewportHeight || 900),
          colorScheme: templateForm.colorScheme || undefined,
          launchMode: templateForm.launchMode || 'browser-context',
          previewUrl: templateForm.previewUrl || undefined,
          proxy: buildProxyPayload()
        }
        const profileId = resolveProfileIdByTemplateId(templateForm.id || selectedTemplateId.value)
        const res = await invoke('previewTemplate', {
          template: payload,
          profileId: profileId || undefined,
          targetUrl: payload.previewUrl || undefined
        })
        latestTemplatePreviewId.value = String(res?.previewId || '')
        setOutput(res)
        const profileHint = res?.profileId ? `，会话: ${res?.profileName || res?.profileId}` : '，未应用会话'
        statusText.value = `测试窗口已打开（${launchModeLabel(res?.launchMode || '-')}${profileHint}）`
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        testingTemplate.value = false
      }
    }

    const closeContextPreview = async () => {
      const previewId = String(latestTemplatePreviewId.value || '').trim()
      if (!previewId) {
        errorText.value = '没有可关闭的测试窗口'
        return
      }
      errorText.value = ''
      try {
        const res = await invoke('closeTemplatePreview', { previewId })
        setOutput(res)
        if (Array.isArray(res?.closedPreviewIds)) {
          unbindTemplatePreviewByIds(res.closedPreviewIds)
        }
        if (Array.isArray(res?.closedPreviewIds) && res.closedPreviewIds.includes(previewId)) {
          latestTemplatePreviewId.value = ''
        }
        statusText.value = '测试窗口已关闭'
      } catch (error) {
        errorText.value = error?.message || String(error)
      }
    }

    const openTemplateInjectPreview = async (template) => {
      const templateId = String(template?.id || '')
      if (!templateId) return
      selectedTemplateId.value = templateId
      busyTemplateInjectId.value = templateId
      errorText.value = ''
      try {
        const profileId = resolveProfileIdByTemplateId(templateId)
        const res = await invoke('previewTemplate', {
          templateId,
          profileId: profileId || undefined,
          targetUrl: template?.previewUrl || undefined
        })
        const previewId = String(res?.previewId || '')
        latestTemplatePreviewId.value = previewId
        bindTemplatePreview(templateId, previewId)
        setOutput(res)
        const profileHint = res?.profileId ? ` · 会话: ${res?.profileName || res?.profileId}` : ' · 无会话'
        statusText.value = `窗口已打开（${template?.name || templateId} · ${launchModeLabel(res?.launchMode || '-')}${profileHint}），可直接测试或登录；登录完成后点击“保存登录状态”`
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        busyTemplateInjectId.value = ''
      }
    }

    const openSaveInjectedSessionModal = (template) => {
      const templateId = String(template?.id || '')
      if (!templateId) return
      const previewId = getTemplatePreviewId(templateId)
      if (!previewId) {
        errorText.value = '请先点击“打开窗口”打开登录页'
        return
      }
      injectedSessionForm.templateId = templateId
      injectedSessionForm.templateName = String(template?.name || templateId)
      injectedSessionForm.profileName = `${injectedSessionForm.templateName}-会话`
      injectedSessionModalVisible.value = true
      errorText.value = ''
      focusInputLater('.inject-session-name-input')
    }

    const closeSaveInjectedSessionModal = () => {
      injectedSessionModalVisible.value = false
      injectedSessionForm.templateId = ''
      injectedSessionForm.templateName = ''
      injectedSessionForm.profileName = ''
    }

    const confirmSaveInjectedSession = async () => {
      const templateId = String(injectedSessionForm.templateId || '')
      if (!templateId) {
        errorText.value = '未选择模板'
        return
      }
      const profileName = String(injectedSessionForm.profileName || '').trim()
      if (!profileName) {
        errorText.value = '会话名称不能为空'
        return
      }
      const previewId = getTemplatePreviewId(templateId)
      if (!previewId) {
        unbindTemplatePreviewByTemplateId(templateId)
        errorText.value = '窗口已失效，请重新点击“打开窗口”后再保存'
        return
      }

      busyTemplateInjectId.value = templateId
      savingInjectedSession.value = true
      errorText.value = ''
      try {
        const res = await invoke('captureTemplatePreviewState', {
          previewId,
          templateId,
          profileName,
          defaultTemplateId: templateId,
          closeAfterCapture: false
        })
        setOutput(res)
        selectedTemplateId.value = templateId
        statusText.value = `已保存注入会话: ${res?.profile?.name || profileName}`
        closeSaveInjectedSessionModal()
        await loadProfiles()
      } catch (error) {
        const message = error?.message || String(error)
        if (message.includes('active template preview not found')) {
          unbindTemplatePreviewByTemplateId(templateId)
          errorText.value = '窗口已失效，请重新点击“打开窗口”后再保存'
        } else {
          errorText.value = message
        }
      } finally {
        savingInjectedSession.value = false
        busyTemplateInjectId.value = ''
      }
    }

    const closeAllBrowsers = async () => {
      closingAllRuntimes.value = true
      errorText.value = ''
      try {
        const res = await invoke('closeAllRuntimes', {})
        setOutput(res)
        latestTemplatePreviewId.value = ''
        if (Array.isArray(res?.closedPreviewIds)) {
          unbindTemplatePreviewByIds(res.closedPreviewIds)
        }
        const loginCount = Array.isArray(res?.closedLoginSessionIds) ? res.closedLoginSessionIds.length : 0
        const runCount = Array.isArray(res?.closedRunIds) ? res.closedRunIds.length : 0
        const previewCount = Array.isArray(res?.closedPreviewIds) ? res.closedPreviewIds.length : 0
        statusText.value = `已关闭浏览器运行实例：登录 ${loginCount} · 运行 ${runCount} · 预览 ${previewCount}`
        await loadProfiles()
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        closingAllRuntimes.value = false
      }
    }

    const resetSsoFlow = () => {
      ssoRunId.value = ''
      ssoStage.value = 'config'
      ssoCaptchaInput.value = ''
      ssoSmsInput.value = ''
      ssoCaptchaDataUrl.value = ''
      ssoCaptchaImagePath.value = ''
      ssoResultText.value = ''
      ssoStarting.value = false
      ssoSubmittingCaptcha.value = false
      ssoSubmittingSms.value = false
      ssoCancelling.value = false
    }

    const applySsoAutomationToForm = (template, automation, options = {}) => {
      const preserveSecrets = options.preserveSecrets === true
      const resolved = automation || buildDefaultLoginAutomation(template, selectedLoginProvider.value, defaultLoginProviderId.value)
      const resolvedProvider = resolveLoginProvider(
        loginProviders.value,
        resolved?.presetId || resolved?.providerId,
        defaultLoginProviderId.value
      )
      const nextUsername = String(resolved?.username || resolvedProvider?.username || '')
      const nextPassword = String(resolved?.password || resolvedProvider?.password || '')
      ssoForm.enabled = resolved.enabled === true
      ssoForm.presetId = String(resolved.presetId || defaultLoginProviderId.value || '')
      ssoForm.label = String(resolved.label || selectedLoginProvider.value?.name || '默认站点登录器')
      ssoForm.proxyServer = String(template?.proxy?.server || '')
      ssoForm.targetUrl = String(resolved.targetUrl || template?.previewUrl || '')
      ssoForm.entryMode = resolved.entryMode || 'sso-init'
      ssoForm.ssoInitUrl = resolved.ssoInitUrl || ''
      ssoForm.authorizeUrl = resolved.authorizeUrl || ''
      ssoForm.providerLoginUrlPattern = resolved.providerLoginUrlPattern || ''
      ssoForm.successUrlPattern = resolved.successUrlPattern || ''
      ssoForm.username = preserveSecrets && !nextUsername ? ssoForm.username : nextUsername
      ssoForm.password = preserveSecrets && !nextPassword ? ssoForm.password : nextPassword
      ssoForm.profileId = resolved.profileId || ''
      ssoForm.profileName = resolved.profileName || ''
      ssoForm.saveProfile = resolved.saveProfile !== false
      ssoForm.keepBrowserOpen = resolved.keepBrowserOpen === true
      ssoForm.notes = resolved.notes || ''
    }

    const applyLoginProviderToSsoForm = (providerId) => {
      const template = (templates.value || []).find((item) => String(item?.id || '') === String(ssoForm.templateId || '')) || selectedTemplate.value
      const provider = resolveLoginProvider(loginProviders.value, providerId, defaultLoginProviderId.value)
      const providerAutomation = buildDefaultLoginAutomation(template || {}, provider, defaultLoginProviderId.value)
      applySsoAutomationToForm(template || {}, {
        ...providerAutomation,
        enabled: ssoForm.enabled === true,
        profileId: ssoForm.profileId,
        profileName: ssoForm.profileName,
        saveProfile: ssoForm.saveProfile,
        keepBrowserOpen: ssoForm.keepBrowserOpen,
        notes: ssoForm.notes
      }, { preserveSecrets: true })
      ssoConfigDraft.value = JSON.stringify(buildSsoTemplateConfigPayload(), null, 2)
    }

    const openSsoModal = () => {
      const selected = selectedTemplate.value
      const automation = resolveLoginAutomation(selected || {}, loginProviders.value, defaultLoginProviderId.value)
      ssoForm.templateId = String(selected?.id || selectedTemplateId.value || '')
      ssoForm.templateName = String(selected?.name || ssoForm.templateId || '')
      applySsoAutomationToForm(selected || {}, automation, { preserveSecrets: false })
      ssoConfigDraft.value = JSON.stringify(automation, null, 2)
      resetSsoFlow()
      ssoInfoVisible.value = false
      ssoModalVisible.value = true
      errorText.value = ''
      statusText.value = `准备配置登录器: ${ssoForm.templateName || ssoForm.templateId || '未命名模板'}`
      focusInputLater('.sso-target-url-input')
    }

    const openTemplateSsoModal = (template) => {
      if (!template?.id) return
      selectedTemplateId.value = String(template.id)
      openSsoModal()
    }

    const buildSsoTemplateConfigPayload = () => ({
      enabled: ssoForm.enabled === true,
      presetId: ssoForm.presetId || defaultLoginProviderId.value || undefined,
      label: ssoForm.label || selectedLoginProvider.value?.name || '默认站点登录器',
      targetUrl: ssoForm.targetUrl || undefined,
      entryMode: ssoForm.entryMode || 'sso-init',
      ssoInitUrl: ssoForm.ssoInitUrl || undefined,
      authorizeUrl: ssoForm.authorizeUrl || undefined,
      providerLoginUrlPattern: ssoForm.providerLoginUrlPattern || selectedLoginProvider.value?.providerLoginUrlPattern || undefined,
      successUrlPattern: ssoForm.successUrlPattern || undefined,
      profileId: ssoForm.profileId || undefined,
      profileName: ssoForm.profileName || undefined,
      saveProfile: ssoForm.saveProfile === true,
      keepBrowserOpen: ssoForm.keepBrowserOpen === true,
      notes: ssoForm.notes || undefined
    })

    const buildPersistedLoginProviderPayload = (template) => {
      const resolvedTemplate = template && typeof template === 'object' ? template : {}
      const currentProvider = selectedLoginProvider.value || {}
      const currentProviderId = String(currentProvider?.id || ssoForm.presetId || '').trim()
      const reuseCurrentProvider = currentProviderId && !selectedLoginProviderIsBuiltin.value
      const templateIdSegment = toLoginProviderIdSegment(
        resolvedTemplate?.id || ssoForm.templateId || resolvedTemplate?.name || 'template',
        'template'
      )
      const providerName = String(
        currentProvider?.name
        || ssoForm.label
        || resolvedTemplate?.name
        || resolvedTemplate?.id
        || '站点登录器'
      ).trim()
      return {
        id: reuseCurrentProvider ? currentProviderId : `template-${templateIdSegment}-login`,
        name: providerName,
        description: String(
          currentProvider?.description
          || `${String(resolvedTemplate?.name || resolvedTemplate?.id || '当前模板')} 登录器`
        ).trim(),
        targetUrl: ssoForm.targetUrl || currentProvider?.targetUrl || undefined,
        entryMode: ssoForm.entryMode || currentProvider?.entryMode || 'sso-init',
        ssoInitUrl: ssoForm.ssoInitUrl || currentProvider?.ssoInitUrl || undefined,
        authorizeUrl: ssoForm.authorizeUrl || currentProvider?.authorizeUrl || undefined,
        providerLoginUrlPattern: ssoForm.providerLoginUrlPattern || currentProvider?.providerLoginUrlPattern || undefined,
        successUrlPattern: ssoForm.successUrlPattern || currentProvider?.successUrlPattern || undefined,
        username: String(ssoForm.username || ''),
        password: String(ssoForm.password || ''),
        selectors: currentProvider?.selectors || undefined,
        requests: currentProvider?.requests || undefined,
        navigation: currentProvider?.navigation || undefined,
        tags: Array.isArray(currentProvider?.tags)
          ? currentProvider.tags.filter((item) => String(item || '').trim().toLowerCase() !== 'builtin')
          : undefined
      }
    }

    const saveSsoTemplateConfig = async () => {
      const templateId = String(ssoForm.templateId || '').trim()
      const template = (templates.value || []).find((item) => String(item?.id || '') === templateId) || null
      if (!template) {
        errorText.value = '请先选择浏览器模板'
        return
      }
      savingTemplate.value = true
      errorText.value = ''
      try {
        const providerPayload = buildPersistedLoginProviderPayload(template)
        const shouldPersistProvider = Boolean(
          String(providerPayload?.username || '').trim()
          || String(providerPayload?.password || '').trim()
          || !selectedLoginProviderIsBuiltin.value
        )
        let saveProviderRes = null
        if (shouldPersistProvider) {
          saveProviderRes = await invoke('saveLoginProvider', providerPayload)
          await loadTemplates()
        }
        const savedProvider = saveProviderRes?.loginProvider || null
        const templatePayload = toPlainObject(template)
        const payload = {
          ...templatePayload,
          loginAutomation: {
            ...buildSsoTemplateConfigPayload(),
            presetId: String(savedProvider?.id || ssoForm.presetId || defaultLoginProviderId.value || ''),
            label: String(savedProvider?.name || ssoForm.label || selectedLoginProvider.value?.name || '默认站点登录器')
          }
        }
        const res = await invoke('saveTemplate', payload)
        setOutput(saveProviderRes ? { saveLoginProvider: saveProviderRes, saveTemplate: res } : res)
        await loadTemplates()
        const refreshedTemplate = (templates.value || []).find((item) => String(item?.id || '') === templateId) || res?.template || payload
        const refreshedAutomation = resolveLoginAutomation(
          refreshedTemplate,
          loginProviders.value,
          defaultLoginProviderId.value
        )
        applySsoAutomationToForm(refreshedTemplate, refreshedAutomation, { preserveSecrets: false })
        ssoConfigDraft.value = JSON.stringify(refreshedAutomation, null, 2)
        statusText.value = shouldPersistProvider
          ? `登录器配置已保存: ${template?.name || templateId}（账号密码已写入当前方案）`
          : `登录器配置已保存: ${template?.name || templateId}`
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        savingTemplate.value = false
      }
    }

    const importSsoTemplateConfig = async () => {
      const template = (templates.value || []).find((item) => String(item?.id || '') === String(ssoForm.templateId || '')) || null
      try {
        const bundle = extractImportedSsoBundle(ssoConfigDraft.value)
        const importedProvider = bundle?.provider || null
        const importedAutomationRaw = bundle?.loginAutomation || null
        const hasImportedProvider = Boolean(importedProvider && (
          importedProvider.id
          || importedProvider.name
          || importedProvider.description
          || importedProvider.targetUrl
          || importedProvider.ssoInitUrl
          || importedProvider.authorizeUrl
          || importedProvider.providerLoginUrlPattern
          || importedProvider.successUrlPattern
          || Object.keys(importedProvider.selectors || {}).length
          || Object.keys(importedProvider.requests || {}).length
          || Object.keys(importedProvider.navigation || {}).length
          || (importedProvider.tags || []).length
        ))
        const hasImportedAutomation = Boolean(
          importedAutomationRaw
          && typeof importedAutomationRaw === 'object'
          && !Array.isArray(importedAutomationRaw)
          && Object.keys(importedAutomationRaw).length
        )

        if (!hasImportedProvider && !hasImportedAutomation) {
          throw new Error('未识别到可导入的站点方案或登录器配置')
        }

        let saveProviderRes = null
        let savedProvider = null
        if (hasImportedProvider) {
          const importedProviderId = String(importedProvider.id || '').trim()
          if (
            importedProviderId.startsWith('builtin-')
            || isBuiltinLoginProviderId(loginProviders.value, importedProviderId)
          ) {
            throw new Error('导入的 provider.id 不能使用内置方案编号，请改成自定义 id')
          }
          const providerPayload = {
            ...importedProvider,
            tags: Array.isArray(importedProvider.tags)
              ? importedProvider.tags.filter((item) => String(item || '').trim().toLowerCase() !== 'builtin')
              : undefined
          }
          saveProviderRes = await invoke('saveLoginProvider', providerPayload)
          savedProvider = saveProviderRes?.loginProvider || providerPayload
          await loadTemplates()
        }

        let importedAutomation = null
        if (hasImportedAutomation || savedProvider) {
          const nextAutomation = sanitizeImportedLoginAutomation(
            JSON.stringify({
              ...(hasImportedAutomation ? importedAutomationRaw : {}),
              ...(savedProvider?.id
                ? {
                    presetId: String(savedProvider.id),
                    providerId: String(savedProvider.id),
                    label: String(savedProvider.name || importedAutomationRaw?.label || '默认站点登录器')
                  }
                : {})
            }),
            template || {},
            loginProviders.value,
            defaultLoginProviderId.value
          )
          importedAutomation = nextAutomation
          applySsoAutomationToForm(template || {}, nextAutomation, { preserveSecrets: true })
          ssoConfigDraft.value = JSON.stringify(
            savedProvider
              ? { provider: savedProvider, loginAutomation: nextAutomation }
              : nextAutomation,
            null,
            2
          )
        }

        setOutput(
          saveProviderRes
            ? { saveLoginProvider: saveProviderRes, importedLoginAutomation: importedAutomation }
            : importedAutomation || bundle
        )
        statusText.value = savedProvider && importedAutomation
          ? '已导入站点方案与登录器配置'
          : savedProvider
            ? '已导入站点方案'
            : '已导入登录器配置草稿'
        errorText.value = ''
      } catch (error) {
        errorText.value = `导入失败: ${error?.message || String(error)}`
      }
    }

    const exportSsoTemplateConfig = () => {
      const template = (templates.value || []).find((item) => String(item?.id || '') === String(ssoForm.templateId || '')) || selectedTemplate.value || {}
      const providerPayload = buildPersistedLoginProviderPayload(template || {})
      const exportedProvider = {
        ...providerPayload,
        username: '',
        password: ''
      }
      const exportedAutomation = {
        ...buildSsoTemplateConfigPayload(),
        presetId: String(exportedProvider.id || ssoForm.presetId || defaultLoginProviderId.value || ''),
        providerId: String(exportedProvider.id || ssoForm.presetId || defaultLoginProviderId.value || ''),
        label: String(exportedProvider.name || ssoForm.label || selectedLoginProvider.value?.name || '默认站点登录器')
      }
      const exported = {
        provider: exportedProvider,
        loginAutomation: exportedAutomation
      }
      ssoConfigDraft.value = JSON.stringify(exported, null, 2)
      setOutput(exported)
      statusText.value = '已导出方案包 JSON（不含账号密码）'
    }

    const buildAiProviderPrompt = (mode, userRequest, pageInspection = null) => {
      const normalizedMode = mode === 'update' ? 'update' : 'create'
      const template = (templates.value || []).find((item) => String(item?.id || '') === String(ssoForm.templateId || '')) || selectedTemplate.value || {}
      const currentProvider = selectedLoginProvider.value || {}
      const contextPayload = {
        template: {
          id: String(template?.id || ''),
          name: String(template?.name || ''),
          previewUrl: String(template?.previewUrl || ''),
          proxyServer: String(template?.proxy?.server || '')
        },
        currentProvider,
        currentLoginAutomation: buildSsoTemplateConfigPayload(),
        aiMode: normalizedMode,
        currentProviderIsBuiltin: selectedLoginProviderIsBuiltin.value
      }
      if (pageInspection && typeof pageInspection === 'object') {
        contextPayload.currentPageInspection = pageInspection
      }
      const modeGuidance = normalizedMode === 'update'
        ? selectedLoginProviderIsBuiltin.value
          ? [
              '这是一次基于内置方案的优化请求，不要复用内置 provider.id，请输出新的自定义 provider.id。',
              '新 provider.id 不要以 builtin- 开头。'
            ]
          : [
              '这是一次更新当前方案的请求，provider.id 必须保持为当前 provider.id。',
              `当前 provider.id: ${String(currentProvider?.id || '').trim()}`
            ]
        : [
            '这是一次创建新方案的请求，请输出新的自定义 provider.id。',
            'provider.id 使用短横线命名，不要以 builtin- 开头。'
          ]

      return [
        '你是 MyWork 登录方案生成器。',
        '根据用户描述和当前上下文，输出严格 JSON，不要 Markdown，不要解释，不要代码块。',
        '返回格式必须是：',
        '{',
        '  "provider": {',
        '    "id": "",',
        '    "name": "",',
        '    "description": "",',
        '    "targetUrl": "",',
        '    "entryMode": "sso-init",',
        '    "ssoInitUrl": "",',
        '    "authorizeUrl": "",',
        '    "providerLoginUrlPattern": "",',
        '    "successUrlPattern": "",',
        '    "tags": [],',
        '    "selectors": {',
        '      "loginReady": "",',
        '      "username": "",',
        '      "password": "",',
        '      "captchaImage": "",',
        '      "captchaInput": "",',
        '      "requestSmsButton": "",',
        '      "smsInput": "",',
        '      "submitButton": ""',
        '    },',
        '    "requests": {',
        '      "smsRequestUrlPattern": "",',
        '      "loginRequestUrlPattern": ""',
        '    },',
        '    "navigation": {',
        '      "fallbackMode": "none",',
        '      "authorizeUrlPattern": ""',
        '    }',
        '  },',
        '  "loginAutomation": {',
        '    "enabled": true,',
        '    "presetId": "",',
        '    "label": "",',
        '    "targetUrl": "",',
        '    "entryMode": "sso-init",',
        '    "ssoInitUrl": "",',
        '    "authorizeUrl": "",',
        '    "providerLoginUrlPattern": "",',
        '    "successUrlPattern": "",',
        '    "profileId": "",',
        '    "profileName": "",',
        '    "saveProfile": true,',
        '    "keepBrowserOpen": false,',
        '    "notes": ""',
        '  }',
        '}',
        '要求：',
        '1. 尽量复用已知上下文，不要编造不合理域名。',
        '2. 不确定的字段填空字符串。',
        '3. selectors/requests/navigation 对象必须始终返回完整键。',
        '4. fallbackMode 只能是 "none" 或 "confluence-oauth-init"。',
        '5. tags 用短标签数组表达站点特征，例如 ["oauth", "captcha", "sms"]。',
        '6. 如果 currentPageInspection.selectorHints 存在，优先复用这些 selector；如果 actionHints 存在，可谨慎推断请求 URL pattern。',
        ...modeGuidance,
        '',
        `用户描述：${String(userRequest || '').trim()}`,
        '',
        `当前上下文：${JSON.stringify(contextPayload, null, 2)}`
      ].join('\n')
    }

    const runSsoProviderWithAi = async (mode = 'create', options = {}) => {
      const normalizedMode = mode === 'update' ? 'update' : 'create'
      const optimizingCurrent = normalizedMode === 'update'
      const currentProvider = selectedLoginProvider.value || {}
      const currentProviderId = String(currentProvider?.id || '').trim()
      const deriveFromBuiltin = optimizingCurrent && selectedLoginProviderIsBuiltin.value
      const pageInspection = options?.pageInspection && typeof options.pageInspection === 'object'
        ? options.pageInspection
        : null
      const promptSeed = [
        ssoForm.targetUrl ? `目标地址：${ssoForm.targetUrl}` : '',
        ssoForm.ssoInitUrl ? `ssoInitUrl：${ssoForm.ssoInitUrl}` : '',
        ssoForm.authorizeUrl ? `authorizeUrl：${ssoForm.authorizeUrl}` : '',
        optimizingCurrent
          ? `当前方案：${currentProvider?.name || currentProviderId || '未命名'}${deriveFromBuiltin ? '（内置，优化时会派生新方案）' : ''}`
          : '',
        optimizingCurrent
          ? '请描述要优化的部分，例如：补全选择器、修正接口匹配、调整成功规则、切换 entryMode。'
          : '请描述登录页 URL、已知输入框/按钮选择器、图形码图片选择器、短信发送接口和登录提交接口。'
      ].filter(Boolean).join('\n')
      const presetUserRequest = String(options?.userRequest || '').trim()
      const userRequest = presetUserRequest || window.prompt(
        optimizingCurrent
          ? (deriveFromBuiltin
              ? '描述要优化的方向。当前是内置方案，AI 会基于它派生一个新的自定义 provider，并回填当前模板配置。'
              : '描述要优化的方向。AI 会直接优化当前 provider，并回填当前模板配置。')
          : '描述要生成的站点方案。AI 会创建一个新的 provider 并回填当前模板配置。',
        promptSeed
      )
      if (!String(userRequest || '').trim()) return

      if (optimizingCurrent && !currentProviderId) {
        errorText.value = '当前没有可优化的站点方案'
        return
      }

      if (optimizingCurrent) {
        ssoOptimizingAi.value = true
      } else {
        ssoGeneratingAi.value = true
      }
      errorText.value = ''
      let sessionId = ''
      try {
        const createRes = await invokePlugin('agent', 'createSession', {
          title: `MyWork Provider ${optimizingCurrent ? 'Optimizer' : 'Generator'} ${new Date().toLocaleString()}`
        })
        if (createRes?.success !== true) {
          throw new Error(createRes?.message || 'AI 会话创建失败')
        }
        sessionId = String(createRes?.data?.sessionId || createRes?.data?.id || '').trim()
        if (!sessionId) {
          throw new Error('AI 会话创建失败')
        }

        const promptRes = await invokePlugin('agent', 'promptSession', {
          sessionId,
          text: buildAiProviderPrompt(normalizedMode, userRequest, pageInspection)
        })
        if (promptRes?.success !== true) {
          throw new Error(promptRes?.message || 'AI 生成失败')
        }

        const aiReply = extractAiReplyText(promptRes)
        const jsonText = extractJsonBlock(aiReply)
        const parsed = JSON.parse(jsonText)
        const providerPayload = parsed?.provider && typeof parsed.provider === 'object'
          ? parsed.provider
          : parsed
        const loginAutomationPayload = parsed?.loginAutomation && typeof parsed.loginAutomation === 'object'
          ? parsed.loginAutomation
          : {}

        if (!providerPayload || typeof providerPayload !== 'object') {
          throw new Error('AI 未返回可用的 provider 配置')
        }

        const providerSavePayload = { ...providerPayload }
        if (optimizingCurrent && currentProviderId && !deriveFromBuiltin) {
          providerSavePayload.id = currentProviderId
        }
        if ((!optimizingCurrent || deriveFromBuiltin) && String(providerSavePayload.id || '').trim().startsWith('builtin-')) {
          delete providerSavePayload.id
        }
        if (deriveFromBuiltin && !String(providerSavePayload.name || '').trim()) {
          providerSavePayload.name = `${currentProvider?.name || 'MyWork SSO'} 自定义方案`
        }

        const saveProviderRes = await invoke('saveLoginProvider', providerSavePayload)
        const savedProvider = saveProviderRes?.loginProvider || providerPayload
        await loadTemplates()

        const template = (templates.value || []).find((item) => String(item?.id || '') === String(ssoForm.templateId || '')) || selectedTemplate.value || {}
        const mergedAutomation = sanitizeImportedLoginAutomation(
          JSON.stringify({
            ...loginAutomationPayload,
            presetId: String(saveProviderRes?.loginProvider?.id || providerPayload?.id || loginAutomationPayload?.presetId || ''),
            label: String(loginAutomationPayload?.label || saveProviderRes?.loginProvider?.name || providerPayload?.name || 'AI 生成方案')
          }),
          template,
          loginProviders.value,
          defaultLoginProviderId.value
        )
        applySsoAutomationToForm(template, mergedAutomation, { preserveSecrets: true })
        ssoConfigDraft.value = JSON.stringify(buildSsoTemplateConfigPayload(), null, 2)
        setOutput({
          aiMode: normalizedMode,
          pageInspection,
          aiReply,
          saveLoginProvider: saveProviderRes
        })
        statusText.value = optimizingCurrent
          ? `AI 已${deriveFromBuiltin ? '派生' : '优化'}站点方案: ${savedProvider?.name || savedProvider?.id || '未命名'}`
          : `AI 已生成站点方案: ${savedProvider?.name || savedProvider?.id || '未命名'}`
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        if (sessionId) {
          try {
            await invokePlugin('agent', 'deleteSession', { sessionId })
          } catch {
            // ignore cleanup error
          }
        }
        if (optimizingCurrent) {
          ssoOptimizingAi.value = false
        } else {
          ssoGeneratingAi.value = false
        }
      }
    }

    const generateSsoProviderWithAi = async () => {
      await runSsoProviderWithAi('create')
    }

    const optimizeSsoProviderWithAi = async () => {
      await runSsoProviderWithAi('update')
    }

    const detectSsoProviderFromCurrentPage = async () => {
      const templateId = String(ssoForm.templateId || '').trim()
      if (!templateId) {
        errorText.value = '请先选择浏览器模板'
        return
      }

      ssoInspectingCurrentPage.value = true
      errorText.value = ''
      try {
        const inspection = await invoke('inspectLoginSurface', {
          previewId: getTemplatePreviewId(templateId) || undefined,
          templateId
        })
        setOutput({ inspectLoginSurface: inspection })
        await runSsoProviderWithAi('update', {
          userRequest: '请根据当前页面自动识别并补全当前站点登录方案，尽量生成当前模板可直接使用的 provider 与 loginAutomation，减少手动编辑。',
          pageInspection: inspection
        })
      } catch (error) {
        const message = error?.message || String(error)
        if (/inspectable page not found/i.test(message)) {
          errorText.value = '请先点击“打开窗口”打开目标登录页，再点“识别当前页面”'
        } else {
          errorText.value = message
        }
      } finally {
        ssoInspectingCurrentPage.value = false
      }
    }

    const deleteSelectedLoginProvider = async () => {
      const provider = selectedLoginProvider.value || {}
      const providerId = String(provider?.id || ssoForm.presetId || '').trim()
      const providerName = String(provider?.name || providerId || '未命名方案')
      if (!providerId) {
        errorText.value = '当前没有可删除的站点方案'
        return
      }
      if (selectedLoginProviderIsBuiltin.value) {
        errorText.value = '内置方案不能删除。可使用“AI 优化当前方案”派生一个自定义方案。'
        return
      }
      const confirmed = window.confirm(`确认删除站点方案“${providerName}”吗？引用它的模板会回退到默认方案。`)
      if (!confirmed) return

      ssoDeletingProvider.value = true
      errorText.value = ''
      try {
        const res = await invoke('deleteLoginProvider', { id: providerId })
        await loadTemplates()
        const template = (templates.value || []).find((item) => String(item?.id || '') === String(ssoForm.templateId || '')) || selectedTemplate.value || {}
        const automation = resolveLoginAutomation(template, loginProviders.value, defaultLoginProviderId.value)
        applySsoAutomationToForm(template, automation, { preserveSecrets: true })
        ssoConfigDraft.value = JSON.stringify(buildSsoTemplateConfigPayload(), null, 2)
        setOutput({ deleteLoginProvider: res })
        statusText.value = `已删除站点方案: ${providerName}`
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        ssoDeletingProvider.value = false
      }
    }

    const closeSsoModal = async () => {
      if (ssoCancelling.value) return
      const runId = String(ssoRunId.value || '').trim()
      if (runId) {
        ssoCancelling.value = true
        try {
          await invoke('cancelSsoAutomation', { runId })
        } catch {
          // ignore close error
        } finally {
          ssoCancelling.value = false
        }
      }
      ssoModalVisible.value = false
      resetSsoFlow()
    }

    const startSsoFlow = async () => {
      if (!String(ssoForm.targetUrl || '').trim() && !String(ssoForm.successUrlPattern || '').trim()) {
        errorText.value = '目标地址或成功地址匹配至少填写一个'
        return
      }
      if (!String(ssoForm.username || '').trim() || !String(ssoForm.password || '').trim()) {
        errorText.value = '账号和密码必填'
        return
      }
      if (ssoForm.entryMode === 'sso-init' && !String(ssoForm.ssoInitUrl || '').trim()) {
        errorText.value = 'entryMode=sso-init 时必须填写 ssoInitUrl'
        return
      }
      if (ssoForm.entryMode === 'authorize' && !String(ssoForm.authorizeUrl || '').trim()) {
        errorText.value = 'entryMode=authorize 时必须填写 authorizeUrl'
        return
      }

      ssoStarting.value = true
      errorText.value = ''
      try {
        const payload = {
          templateId: ssoForm.templateId || undefined,
          loginAutomation: buildSsoTemplateConfigPayload(),
          proxyServer: ssoForm.proxyServer || undefined,
          targetUrl: ssoForm.targetUrl || undefined,
          entryMode: ssoForm.entryMode || 'sso-init',
          ssoInitUrl: ssoForm.ssoInitUrl || undefined,
          authorizeUrl: ssoForm.authorizeUrl || undefined,
          providerLoginUrlPattern: ssoForm.providerLoginUrlPattern || selectedLoginProvider.value?.providerLoginUrlPattern || undefined,
          successUrlPattern: ssoForm.successUrlPattern || undefined,
          username: ssoForm.username,
          password: ssoForm.password,
          profileId: ssoForm.profileId || undefined,
          profileName: ssoForm.profileName || undefined,
          saveProfile: ssoForm.saveProfile === true,
          keepBrowserOpen: ssoForm.keepBrowserOpen === true
        }
        const res = await invoke('startSsoAutomation', payload)
        setOutput(res)
        if (res?.stage === 'completed') {
          ssoStage.value = 'completed'
          ssoResultText.value = safeStringify(res)
          statusText.value = 'SSO 已完成（无需验证码）'
          await refreshAll()
          return
        }
        ssoRunId.value = String(res?.runId || '')
        ssoStage.value = 'captcha'
        ssoCaptchaDataUrl.value = String(res?.captchaDataUrl || '')
        ssoCaptchaImagePath.value = String(res?.captchaImagePath || '')
        ssoResultText.value = ''
        statusText.value = '请输入图形验证码'
        focusInputLater('.sso-captcha-input')
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        ssoStarting.value = false
      }
    }

    const submitSsoCaptchaStep = async () => {
      const runId = String(ssoRunId.value || '').trim()
      if (!runId) {
        errorText.value = '缺少 runId，请重新开始'
        return
      }
      const imageCode = String(ssoCaptchaInput.value || '').trim()
      if (!imageCode) {
        errorText.value = '请输入图形验证码'
        return
      }

      ssoSubmittingCaptcha.value = true
      errorText.value = ''
      try {
        const res = await invoke('submitSsoCaptcha', {
          runId,
          imageCode
        })
        setOutput(res)
        ssoStage.value = 'sms'
        ssoResultText.value = safeStringify(res?.codeRequest || res)
        statusText.value = '图形验证码提交成功，请输入短信验证码'
        focusInputLater('.sso-sms-input')
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        ssoSubmittingCaptcha.value = false
      }
    }

    const submitSsoSmsStep = async () => {
      const runId = String(ssoRunId.value || '').trim()
      const smsCode = String(ssoSmsInput.value || '').trim()
      if (!runId) {
        errorText.value = '缺少 runId，请重新开始'
        return
      }
      if (!smsCode) {
        errorText.value = '请输入短信验证码'
        return
      }

      ssoSubmittingSms.value = true
      errorText.value = ''
      try {
        const res = await invoke('submitSsoSms', { runId, smsCode })
        setOutput(res)
        ssoStage.value = 'completed'
        ssoResultText.value = safeStringify(res)
        statusText.value = 'SSO 登录成功，状态已回写到 sessionContext'
        await refreshAll()
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        ssoSubmittingSms.value = false
      }
    }

    const cancelSsoFlow = async () => {
      const runId = String(ssoRunId.value || '').trim()
      if (!runId) {
        await closeSsoModal()
        return
      }
      ssoCancelling.value = true
      errorText.value = ''
      try {
        const res = await invoke('cancelSsoAutomation', { runId })
        setOutput(res)
        statusText.value = '登录流程已取消'
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        ssoCancelling.value = false
        ssoModalVisible.value = false
        resetSsoFlow()
      }
    }

    const launchModeLabel = (value) => {
      if (value === 'persistent-context') return '常驻窗口'
      if (value === 'browser-context') return '临时窗口'
      return value || '-'
    }

    const resolveProfileIdByTemplateId = (templateId) => {
      const key = String(templateId || '')
      if (!key) return ''
      return String(profileByDefaultTemplateId.value.get(key)?.id || '')
    }

    const handleGlobalPointerDown = (event) => {
      const target = event?.target
      if (target?.closest?.('.context-action-menu-dropdown')) return
      if (target?.closest?.('.context-action-menu-trigger')) return
      closeTemplateActionMenu()
    }

    const handleGlobalEscape = (event) => {
      if (event?.key === 'Escape') closeTemplateActionMenu()
    }

    const handleGlobalViewportShift = () => {
      closeTemplateActionMenu()
    }

    Vue.onMounted(() => {
      void refreshAll()
      document.addEventListener('pointerdown', handleGlobalPointerDown, true)
      document.addEventListener('keydown', handleGlobalEscape)
      window.addEventListener('resize', handleGlobalViewportShift)
      window.addEventListener('scroll', handleGlobalViewportShift, true)
    })

    Vue.onBeforeUnmount(() => {
      document.removeEventListener('pointerdown', handleGlobalPointerDown, true)
      document.removeEventListener('keydown', handleGlobalEscape)
      window.removeEventListener('resize', handleGlobalViewportShift)
      window.removeEventListener('scroll', handleGlobalViewportShift, true)
    })

    const renderTextInput = (value, onInput, placeholder = '', className = '', type = 'text') => Vue.h('input', {
      class: ['input', className],
      type,
      value,
      placeholder,
      onInput: (event) => onInput(event?.target?.value ?? '')
    })

    const renderOptionInput = (
      value,
      onInput,
      options = [],
      placeholder = '',
      listKey = '',
      className = '',
      type = 'text'
    ) => {
      const key = String(listKey || 'default')
      const listId = `mywork-options-${key}`
      const values = collectOptionValues(options)
      return Vue.h('div', { class: 'option-input' }, [
        Vue.h('input', {
          class: ['input', className],
          type,
          value,
          placeholder,
          list: listId,
          onInput: (event) => onInput(event?.target?.value ?? '')
        }),
        Vue.h('datalist', { id: listId }, values.map((item) => Vue.h('option', { value: item }, item)))
      ])
    }

    const renderTextareaInput = (value, onInput, placeholder = '', className = '') => Vue.h('textarea', {
      class: ['input', 'textarea-input', className],
      value,
      placeholder,
      onInput: (event) => onInput(event?.target?.value ?? '')
    })

    const renderModalShell = (title, onClose, bodyChildren, footerChildren, wide = false) => renderModalInBody(Vue.h('div', {
      class: 'modal-overlay',
      onClick: (event) => {
        if (event?.target === event?.currentTarget) onClose()
      }
    }, [
      Vue.h('section', {
        class: ['modal-card', wide ? 'wide' : ''],
        onClick: (event) => { event.stopPropagation() }
      }, [
        Vue.h('div', { class: 'modal-head' }, [
          Vue.h('div', { class: 'panel-title' }, title),
          Vue.h('button', { class: 'btn', onClick: onClose }, '关闭')
        ]),
        Vue.h('div', { class: 'modal-body' }, bodyChildren),
        Vue.h('div', { class: 'modal-foot row-actions' }, footerChildren)
      ])
    ]))

    const renderContextMenuItem = (label, onClick, options = {}) => Vue.h('button', {
      class: [
        'context-menu-item',
        options?.accent ? 'accent' : '',
        options?.danger ? 'danger' : '',
        options?.active ? 'active' : ''
      ].filter(Boolean),
      type: 'button',
      disabled: options?.disabled === true,
      onClick
    }, label)

    const renderContextActionMenu = (template, templateId, loginConfigured) => {
      if (!isTemplateActionMenuOpen(templateId)) return null
      return renderModalInBody(Vue.h('div', {
        class: 'context-action-menu-dropdown',
        style: {
          top: `${actionMenuState.top}px`,
          left: `${actionMenuState.left}px`,
          minWidth: `${actionMenuState.minWidth}px`
        },
        role: 'menu',
        onClick: (event) => { event.stopPropagation() }
      }, [
        Vue.h('div', { class: 'context-action-menu-title', title: String(template?.name || templateId || '') }, String(template?.name || templateId || '')),
        Vue.h('div', { class: 'context-action-menu-meta' }, loginConfigured ? '已配置默认登录器' : '未配置登录器'),
        Vue.h('div', { class: 'context-action-menu-list' }, [
          renderContextMenuItem(
            loginConfigured ? '登录器配置' : '配置登录器',
            () => {
              closeTemplateActionMenu(templateId)
              openTemplateSsoModal(template)
            },
            { accent: loginConfigured }
          ),
          renderContextMenuItem(
            busyTemplateInjectId.value === templateId ? '保存状态中...' : '保存状态',
            () => {
              closeTemplateActionMenu(templateId)
              openSaveInjectedSessionModal(template)
            },
            { disabled: busyTemplateInjectId.value === templateId || !getTemplatePreviewId(templateId) }
          )
        ]),
        Vue.h('div', { class: 'context-action-menu-divider' }),
        Vue.h('div', { class: 'context-action-menu-list' }, [
          renderContextMenuItem('编辑', () => {
            closeTemplateActionMenu(templateId)
            editTemplate(template)
          }),
          renderContextMenuItem('复制', () => {
            closeTemplateActionMenu(templateId)
            copyTemplate(template)
          }),
          renderContextMenuItem(
            isTemplateInfoVisible(templateId) ? '收起说明' : '查看说明',
            () => {
              closeTemplateActionMenu(templateId)
              toggleTemplateInfo(templateId)
            },
            { active: isTemplateInfoVisible(templateId) }
          )
        ]),
        Vue.h('div', { class: 'context-action-menu-divider' }),
        Vue.h('div', { class: 'context-action-menu-list' }, [
          renderContextMenuItem(
            '删除',
            () => {
              closeTemplateActionMenu(templateId)
              removeTemplate(template)
            },
            { danger: true, disabled: busyTemplateId.value === templateId }
          )
        ])
      ]))
    }

    const renderContextEditor = () => {
      if (contextEditorMode.value === 'hidden') return null
      return renderModalShell(
        contextEditorMode.value === 'edit' ? '编辑浏览器方案' : '新建浏览器方案',
        hideContextEditor,
        [
          editingTemplateId.value
            ? Vue.h('div', { class: 'edit-badge' }, `编辑中: ${editingTemplateId.value}`)
            : null,
          Vue.h('div', { class: 'form-grid' }, [
            renderTextInput(templateForm.name, (v) => { templateForm.name = v }, '方案名称（必填）', 'template-name-input'),
            renderOptionInput(
              templateForm.locale,
              (v) => { templateForm.locale = v },
              localeOptions.value,
              '语言（可选，如 zh-CN）',
              'template-locale'
            ),
            renderOptionInput(
              templateForm.timezoneId,
              (v) => { templateForm.timezoneId = v },
              timezoneOptions.value,
              '时区（可选，如 Asia/Shanghai）',
              'template-timezone'
            ),
            Vue.h('select', {
              class: 'input',
              value: templateForm.colorScheme,
              onChange: (event) => { templateForm.colorScheme = event?.target?.value || '' }
            }, [
              Vue.h('option', { value: '' }, '颜色方案（可空）'),
              Vue.h('option', { value: 'light' }, '浅色'),
              Vue.h('option', { value: 'dark' }, '深色'),
              Vue.h('option', { value: 'no-preference' }, '无偏好')
            ]),
            Vue.h('select', {
              class: 'input',
              value: templateForm.launchMode,
              onChange: (event) => { templateForm.launchMode = event?.target?.value || 'browser-context' }
            }, [
              Vue.h('option', { value: 'browser-context' }, '运行方式：临时窗口'),
              Vue.h('option', { value: 'persistent-context' }, '运行方式：常驻窗口')
            ]),
            renderOptionInput(
              templateForm.viewportWidth,
              (v) => { templateForm.viewportWidth = v },
              viewportWidthOptions.value,
              '窗口宽度（可选）',
              'template-viewport-width',
              '',
              'number'
            ),
            renderOptionInput(
              templateForm.viewportHeight,
              (v) => { templateForm.viewportHeight = v },
              viewportHeightOptions.value,
              '窗口高度（可选）',
              'template-viewport-height',
              '',
              'number'
            ),
            renderOptionInput(
              templateForm.previewUrl,
              (v) => { templateForm.previewUrl = v },
              targetUrlOptions.value,
              '打开地址（可选，默认空白页）',
              'template-preview-url'
            ),
            renderOptionInput(
              templateForm.proxyServer,
              (v) => { templateForm.proxyServer = v },
              proxyServerOptions.value,
              '代理地址（可选）',
              'template-proxy-server'
            )
          ]),
          Vue.h('div', { class: 'helper-text' }, '测试时会自动带上已保存的登录状态。')
        ],
        [
          Vue.h('button', {
            class: 'btn primary',
            disabled: savingTemplate.value,
            onClick: saveTemplate
          }, savingTemplate.value ? '保存中...' : (templateForm.id ? '更新方案' : '创建方案')),
          Vue.h('button', {
            class: 'btn',
            disabled: testingTemplate.value,
            onClick: testContextFromEditor
          }, testingTemplate.value ? '测试中...' : '打开测试窗口'),
          latestTemplatePreviewId.value
            ? Vue.h('button', { class: 'btn', onClick: closeContextPreview }, '关闭测试窗口')
            : null,
          Vue.h('button', { class: 'btn', onClick: hideContextEditor }, '取消')
        ],
        true
      )
    }

    const renderInjectedSessionSaveModal = () => {
      if (!injectedSessionModalVisible.value) return null
      return renderModalShell(
        '保存注入会话',
        () => {
          if (!savingInjectedSession.value) {
            closeSaveInjectedSessionModal()
          }
        },
        [
          Vue.h('div', { class: 'helper-text' }, `方案: ${injectedSessionForm.templateName || injectedSessionForm.templateId}`),
          renderTextInput(
            injectedSessionForm.profileName,
            (v) => { injectedSessionForm.profileName = v },
            '登录状态名称（必填）',
            'inject-session-name-input'
          ),
          Vue.h('div', { class: 'helper-text' }, '会把当前窗口里的登录状态保存起来，后面可直接复用。')
        ],
        [
          Vue.h('button', {
            class: 'btn primary',
            disabled: savingInjectedSession.value,
            onClick: confirmSaveInjectedSession
          }, savingInjectedSession.value ? '保存中...' : '确认保存'),
          Vue.h('button', {
            class: 'btn',
            disabled: savingInjectedSession.value,
            onClick: closeSaveInjectedSessionModal
          }, '取消')
        ]
      )
    }

    const renderProviderManager = () => {
      if (!providerManagerVisible.value) return null

      const activeProviderId = String(selectedLoginProvider.value?.id || ssoForm.presetId || '').trim()
      const editorVisible = providerEditorMode.value === 'create' || providerEditorMode.value === 'edit'

      const body = [
        Vue.h('div', { class: 'provider-manager-toolbar' }, [
          renderTextInput(
            providerSearch.value,
            (v) => { providerSearch.value = v },
            '搜索站点方案（名称 / 编号 / 标签）',
            'provider-search-input'
          ),
          Vue.h('div', { class: 'row-actions compact' }, [
            Vue.h('button', {
              class: 'btn mini primary',
              type: 'button',
              disabled: savingProviderForm.value,
              onClick: openCreateProvider
            }, '新建方案'),
            editorVisible
              ? Vue.h('button', {
                class: 'btn mini',
                type: 'button',
                disabled: savingProviderForm.value,
                onClick: () => {
                  providerEditorMode.value = 'hidden'
                  resetProviderForm()
                }
              }, '收起编辑')
              : null
          ].filter(Boolean))
        ]),
        Vue.h('div', { class: 'provider-manager-grid' }, [
          Vue.h('section', { class: 'panel provider-list-panel' }, [
            Vue.h('div', { class: 'panel-head' }, [
              Vue.h('div', { class: 'panel-title' }, `站点方案 (${(loginProviders.value || []).length})`)
            ]),
            Vue.h('div', { class: 'provider-list' }, [
              ...(filteredLoginProviders.value || []).map((provider) => {
                const normalized = normalizeLoginProvider(provider)
                const providerId = String(normalized.id || '')
                const builtin = hasLoginProviderTag(normalized, 'builtin')
                const active = activeProviderId === providerId
                const editing = editingProviderId.value === providerId && providerEditorMode.value === 'edit'
                return Vue.h('div', {
                  class: [
                    'provider-list-row',
                    active ? 'active' : '',
                    editing ? 'editing' : ''
                  ].filter(Boolean)
                }, [
                  Vue.h('div', { class: 'provider-list-main' }, [
                    Vue.h('div', { class: 'provider-list-title-row' }, [
                      Vue.h('strong', { class: 'provider-list-title', title: normalized.name || providerId }, normalized.name || providerId || '未命名'),
                      builtin
                        ? Vue.h('span', { class: 'provider-badge builtin' }, '内置')
                        : Vue.h('span', { class: 'provider-badge custom' }, '自定义')
                    ]),
                    Vue.h('div', { class: 'provider-list-meta' }, `#${providerId || '-'}`),
                    normalized.description
                      ? Vue.h('div', { class: 'provider-list-desc', title: normalized.description }, normalized.description)
                      : null,
                    Vue.h('div', { class: 'provider-list-tags' }, [
                      Vue.h('span', { class: 'provider-tag' }, normalized.entryMode || 'sso-init'),
                      ...(normalized.tags || [])
                        .filter((tag) => tag && tag !== 'builtin')
                        .slice(0, 4)
                        .map((tag) => Vue.h('span', { class: 'provider-tag subtle' }, tag))
                    ])
                  ]),
                  Vue.h('div', { class: 'provider-row-actions' }, [
                    Vue.h('button', {
                      class: ['btn', 'mini', active ? 'primary' : ''].filter(Boolean),
                      type: 'button',
                      disabled: savingProviderForm.value || deletingProviderId.value === providerId,
                      onClick: () => chooseProvider(normalized)
                    }, active ? '当前使用' : '使用'),
                    Vue.h('button', {
                      class: 'btn mini',
                      type: 'button',
                      disabled: savingProviderForm.value || deletingProviderId.value === providerId,
                      onClick: () => {
                        if (builtin) {
                          copyProvider(normalized)
                        } else {
                          openEditProvider(normalized)
                        }
                      }
                    }, builtin ? '复制' : '编辑'),
                    builtin
                      ? null
                      : Vue.h('button', {
                        class: 'btn mini danger',
                        type: 'button',
                        disabled: savingProviderForm.value || deletingProviderId.value === providerId,
                        onClick: () => { void deleteProviderFromManager(normalized) }
                      }, deletingProviderId.value === providerId ? '删除中...' : '删除')
                  ].filter(Boolean))
                ])
              }),
              (filteredLoginProviders.value || []).length
                ? null
                : Vue.h('div', { class: 'empty-row' }, '暂无匹配的站点方案')
            ])
          ]),
          Vue.h('section', { class: 'panel provider-editor-panel' }, [
            Vue.h('div', { class: 'panel-head' }, [
              Vue.h('div', { class: 'panel-title' }, editorVisible
                ? (providerEditorMode.value === 'edit' ? `编辑站点方案 · ${editingProviderId.value || '-'}` : '新建站点方案')
                : '站点方案编辑器')
            ]),
            editorVisible
              ? Vue.h('div', { class: 'form-grid provider-editor-grid' }, [
                Vue.h('input', {
                  class: ['input', 'provider-id-input'],
                  value: providerForm.id,
                  placeholder: '方案编号（创建时可留空，自动按名称生成）',
                  disabled: providerEditorMode.value === 'edit',
                  onInput: (event) => { providerForm.id = event?.target?.value ?? '' }
                }),
                renderTextInput(
                  providerForm.name,
                  (v) => { providerForm.name = v },
                  '方案名称（必填）',
                  'provider-name-input'
                ),
                renderTextInput(
                  providerForm.description,
                  (v) => { providerForm.description = v },
                  '方案说明（可选）',
                  'span-2'
                ),
                renderTextInput(
                  providerForm.targetUrl,
                  (v) => { providerForm.targetUrl = v },
                  '目标地址（可选）'
                ),
                Vue.h('select', {
                  class: 'input',
                  value: providerForm.entryMode,
                  onChange: (event) => { providerForm.entryMode = event?.target?.value || 'sso-init' }
                }, [
                  Vue.h('option', { value: 'sso-init' }, '入口模式：sso-init'),
                  Vue.h('option', { value: 'authorize' }, '入口模式：authorize'),
                  Vue.h('option', { value: 'auto' }, '入口模式：auto')
                ]),
                renderTextInput(
                  providerForm.ssoInitUrl,
                  (v) => { providerForm.ssoInitUrl = v },
                  'ssoInitUrl'
                ),
                renderTextInput(
                  providerForm.authorizeUrl,
                  (v) => { providerForm.authorizeUrl = v },
                  'authorizeUrl'
                ),
                renderTextInput(
                  providerForm.providerLoginUrlPattern,
                  (v) => { providerForm.providerLoginUrlPattern = v },
                  'Provider 登录地址正则'
                ),
                renderTextInput(
                  providerForm.successUrlPattern,
                  (v) => { providerForm.successUrlPattern = v },
                  '成功 URL 正则'
                ),
                renderTextInput(
                  providerForm.tagsText,
                  (v) => { providerForm.tagsText = v },
                  '标签（逗号分隔，如 oauth, captcha, sms）'
                ),
                renderTextInput(
                  providerForm.username,
                  (v) => { providerForm.username = v },
                  '默认账号（可选）'
                ),
                renderTextInput(
                  providerForm.password,
                  (v) => { providerForm.password = v },
                  '默认密码（可选）',
                  '',
                  'password'
                ),
                Vue.h('div', { class: 'provider-json-block span-2' }, [
                  Vue.h('div', { class: 'helper-text strong' }, 'selectors JSON'),
                  renderTextareaInput(
                    providerForm.selectorsJson,
                    (v) => { providerForm.selectorsJson = v },
                    '登录页选择器 JSON',
                    'provider-json-textarea'
                  )
                ]),
                Vue.h('div', { class: 'provider-json-block' }, [
                  Vue.h('div', { class: 'helper-text strong' }, 'requests JSON'),
                  renderTextareaInput(
                    providerForm.requestsJson,
                    (v) => { providerForm.requestsJson = v },
                    '请求匹配 JSON',
                    'provider-json-textarea'
                  )
                ]),
                Vue.h('div', { class: 'provider-json-block' }, [
                  Vue.h('div', { class: 'helper-text strong' }, 'navigation JSON'),
                  renderTextareaInput(
                    providerForm.navigationJson,
                    (v) => { providerForm.navigationJson = v },
                    '导航回退 JSON',
                    'provider-json-textarea'
                  )
                ])
              ])
              : Vue.h('div', { class: 'provider-editor-empty' }, [
                Vue.h('div', { class: 'helper-text' }, '左侧可以直接切换当前站点方案，也可以新建、复制或编辑自定义方案。'),
                Vue.h('div', { class: 'helper-text' }, '内置方案不能直接删除或修改；如果要改，先复制成自定义方案。')
              ])
          ])
        ])
      ]

      const footer = [
        editorVisible
          ? Vue.h('button', {
            class: 'btn primary',
            disabled: savingProviderForm.value || deletingProviderId.value !== '',
            onClick: saveProviderForm
          }, savingProviderForm.value ? '保存中...' : (providerEditorMode.value === 'edit' ? '更新站点方案' : '创建站点方案'))
          : null,
        editorVisible
          ? Vue.h('button', {
            class: 'btn',
            disabled: savingProviderForm.value,
            onClick: () => {
              providerEditorMode.value = 'hidden'
              resetProviderForm()
            }
          }, '取消编辑')
          : null,
        Vue.h('button', {
          class: 'btn',
          disabled: savingProviderForm.value || deletingProviderId.value !== '',
          onClick: closeProviderManager
        }, '关闭')
      ].filter(Boolean)

      return renderModalShell(
        '站点方案管理',
        () => {
          if (!savingProviderForm.value && !deletingProviderId.value) {
            closeProviderManager()
          }
        },
        body,
        footer,
        true
      )
    }

    const renderSsoModal = () => {
      if (!ssoModalVisible.value) return null

      const renderStageConfig = () => Vue.h('div', { class: 'form-grid sso-grid' }, [
        Vue.h('label', { class: 'checkbox span-2' }, [
          Vue.h('input', {
            type: 'checkbox',
            checked: ssoForm.enabled === true,
            onChange: (event) => { ssoForm.enabled = event?.target?.checked === true }
          }),
          '为当前模板启用登录器默认配置'
        ]),
        Vue.h('select', {
          class: 'input',
          value: ssoForm.presetId,
          onChange: (event) => {
            applyLoginProviderToSsoForm(event?.target?.value || defaultLoginProviderId.value || '')
          }
        }, (loginProviders.value || []).map((provider) => Vue.h(
          'option',
          { value: String(provider?.id || '') },
          `站点方案：${provider?.name || provider?.id || '未命名'}${hasLoginProviderTag(provider, 'builtin') ? '（内置）' : ''}`
        ))),
        selectedLoginProvider.value?.description
          ? Vue.h('div', { class: 'helper-text span-2' }, selectedLoginProvider.value.description)
          : null,
        renderOptionInput(
          ssoForm.proxyServer,
          (v) => { ssoForm.proxyServer = v },
          proxyServerOptions.value,
          '代理地址（可选）',
          'sso-proxy-server'
        ),
        renderOptionInput(
          ssoForm.targetUrl,
          (v) => { ssoForm.targetUrl = v },
          ssoTargetUrlOptions.value,
          '目标地址（必填）',
          'sso-target-url',
          'sso-target-url-input'
        ),
        Vue.h('select', {
          class: 'input',
          value: ssoForm.entryMode,
          onChange: (event) => { ssoForm.entryMode = event?.target?.value || 'sso-init' }
        }, [
          Vue.h('option', { value: 'sso-init' }, '入口模式：sso-init（推荐）'),
          Vue.h('option', { value: 'authorize' }, '入口模式：authorize'),
          Vue.h('option', { value: 'auto' }, '入口模式：auto')
        ]),
        renderTextInput(
          ssoForm.ssoInitUrl,
          (v) => { ssoForm.ssoInitUrl = v },
          'ssoInitUrl（entryMode=sso-init 时必填）'
        ),
        renderTextInput(
          ssoForm.authorizeUrl,
          (v) => { ssoForm.authorizeUrl = v },
          'authorizeUrl（entryMode=authorize 时必填）'
        ),
        renderTextInput(
          ssoForm.providerLoginUrlPattern,
          (v) => { ssoForm.providerLoginUrlPattern = v },
          'Provider 登录地址正则',
          ''
        ),
        renderTextInput(
          ssoForm.successUrlPattern,
          (v) => { ssoForm.successUrlPattern = v },
          '成功 URL 正则（可选）',
          ''
        ),
        renderTextInput(
          ssoForm.notes,
          (v) => { ssoForm.notes = v },
          '备注（可选，仅给当前模板使用）'
        ),
        renderTextInput(
          ssoForm.username,
          (v) => { ssoForm.username = v },
          '账号（必填）'
        ),
        renderTextInput(
          ssoForm.password,
          (v) => { ssoForm.password = v },
          '密码（必填）',
          '',
          'password'
        ),
        renderOptionInput(
          ssoForm.profileId,
          (v) => { ssoForm.profileId = v },
          profileIdOptions.value,
          '回写 profileId（可选）',
          'sso-profile-id'
        ),
        renderTextInput(
          ssoForm.profileName,
          (v) => { ssoForm.profileName = v },
          '保存名称（可选）'
        ),
        Vue.h('label', { class: 'checkbox' }, [
          Vue.h('input', {
            type: 'checkbox',
            checked: ssoForm.saveProfile === true,
            onChange: (event) => { ssoForm.saveProfile = event?.target?.checked === true }
          }),
          '登录后自动保存登录状态'
        ]),
        Vue.h('label', { class: 'checkbox' }, [
          Vue.h('input', {
            type: 'checkbox',
            checked: ssoForm.keepBrowserOpen === true,
            onChange: (event) => { ssoForm.keepBrowserOpen = event?.target?.checked === true }
          }),
          '成功后保留浏览器窗口'
        ]),
        Vue.h('div', { class: 'config-draft span-2' }, [
          Vue.h('div', { class: 'helper-row' }, [
            Vue.h('div', { class: ['helper-text', 'strong'] }, '导入 / 导出配置'),
            Vue.h('div', { class: 'row-actions compact' }, [
              Vue.h('button', {
                class: 'btn mini',
                type: 'button',
                disabled: ssoProviderBusy.value,
                onClick: openProviderManager
              }, '管理站点方案'),
              Vue.h('button', {
                class: 'btn mini',
                type: 'button',
                disabled: ssoProviderBusy.value,
                title: '先点击“打开窗口”到登录页，再用当前页面自动识别方案',
                onClick: detectSsoProviderFromCurrentPage
              }, ssoInspectingCurrentPage.value ? '识别中...' : '识别当前页面'),
              Vue.h('button', {
                class: 'btn mini',
                type: 'button',
                disabled: ssoProviderBusy.value,
                onClick: generateSsoProviderWithAi
              }, ssoGeneratingAi.value ? 'AI 生成中...' : 'AI 生成方案'),
              Vue.h('button', {
                class: 'btn mini',
                type: 'button',
                disabled: ssoProviderBusy.value || !selectedLoginProvider.value?.id,
                title: selectedLoginProviderIsBuiltin.value
                  ? '当前是内置方案，优化时会自动派生自定义方案'
                  : 'AI 会直接优化当前选中的站点方案',
                onClick: optimizeSsoProviderWithAi
              }, ssoOptimizingAi.value ? 'AI 优化中...' : 'AI 优化当前方案'),
              Vue.h('button', {
                class: 'btn mini danger',
                type: 'button',
                disabled: ssoProviderBusy.value || selectedLoginProviderIsBuiltin.value || !selectedLoginProvider.value?.id,
                title: selectedLoginProviderIsBuiltin.value
                  ? '内置方案不能删除，可先派生自定义方案'
                  : '删除当前选中的自定义站点方案',
                onClick: deleteSelectedLoginProvider
              }, ssoDeletingProvider.value ? '删除中...' : '删除站点方案'),
              Vue.h('button', { class: 'btn mini', type: 'button', onClick: exportSsoTemplateConfig }, '导出方案包'),
              Vue.h('button', { class: 'btn mini', type: 'button', onClick: importSsoTemplateConfig }, '导入方案/草稿')
            ])
          ]),
          Vue.h('textarea', {
            class: 'config-draft-input',
            value: ssoConfigDraft.value,
            placeholder: '可粘贴登录器草稿 JSON、站点方案 JSON，或完整的 { provider, loginAutomation } JSON。',
            onInput: (event) => { ssoConfigDraft.value = event?.target?.value ?? '' }
          })
        ])
      ])

      const renderStageCaptcha = () => Vue.h('div', { class: 'sso-stage-body' }, [
        Vue.h('div', { class: 'helper-text' }, '已自动填充账号和密码。请查看图形验证码并输入。'),
        ssoCaptchaDataUrl.value
          ? Vue.h('img', {
            class: 'sso-captcha-image',
            src: ssoCaptchaDataUrl.value,
            alt: 'captcha'
          })
          : Vue.h('div', { class: 'helper-text' }, '未获取到验证码图片，请取消后重试'),
        ssoCaptchaImagePath.value
          ? Vue.h('div', { class: 'status-line' }, `验证码图片路径: ${ssoCaptchaImagePath.value}`)
          : null,
        renderTextInput(
          ssoCaptchaInput.value,
          (v) => { ssoCaptchaInput.value = v },
          '输入图形验证码',
          'sso-captcha-input'
        )
      ])

      const renderStageSms = () => Vue.h('div', { class: 'sso-stage-body' }, [
        Vue.h('div', { class: 'helper-text' }, '图形码已提交。请输入短信验证码并继续。'),
        renderTextInput(
          ssoSmsInput.value,
          (v) => { ssoSmsInput.value = v },
          '输入短信验证码',
          'sso-sms-input'
        ),
        ssoResultText.value
          ? Vue.h('pre', { class: 'result-box' }, ssoResultText.value)
          : null
      ])

      const renderStageCompleted = () => Vue.h('div', { class: 'sso-stage-body' }, [
        Vue.h('div', { class: 'helper-text' }, '登录流程完成。可关闭弹窗，或复制结果用于排查。'),
        ssoResultText.value
          ? Vue.h('pre', { class: 'result-box' }, ssoResultText.value)
          : null
      ])

      const body = [
        ssoInfoVisible.value
          ? renderInfoPanel('登录器说明', [
            '“保存配置”会把当前模板的默认登录方式保存下来，后续可直接复用。',
            '“保存配置”会把账号密码写入当前站点方案；如果当前是内置方案，会自动派生一条自定义方案再保存。',
            '“开始登录”仍然只使用当前表单里的账号密码执行流程。',
            '最省事的路径是先点模板上的“打开窗口”打开真实登录页，再在这里点“识别当前页面”。',
            '导入支持三种格式：纯登录器草稿、纯站点方案，或完整的 { provider, loginAutomation }。',
            '删除站点方案只对自定义 provider 生效；被引用的模板会自动回退到默认方案。',
            '“AI 生成方案”会创建新的 provider；“AI 优化当前方案”会优先更新当前方案，遇到内置方案则自动派生自定义方案。',
            '导出方案包会优先生成完整 { provider, loginAutomation }，并默认去掉账号密码。'
          ])
          : null,
        Vue.h('div', { class: 'status-line' }, `阶段: ${ssoStage.value}`),
        ssoStage.value === 'config'
          ? renderStageConfig()
          : ssoStage.value === 'captcha'
            ? renderStageCaptcha()
            : ssoStage.value === 'sms'
              ? renderStageSms()
              : renderStageCompleted()
      ]

      const footer = [
        ssoStage.value === 'config'
          ? Vue.h('button', {
            class: 'btn',
            disabled: savingTemplate.value,
            onClick: saveSsoTemplateConfig
          }, savingTemplate.value ? '保存中...' : '保存配置')
          : null,
        ssoStage.value === 'config'
          ? Vue.h('button', {
            class: 'btn primary',
            disabled: ssoStarting.value,
            onClick: startSsoFlow
          }, ssoStarting.value ? '启动中...' : '开始登录')
          : null,
        ssoStage.value === 'captcha'
          ? Vue.h('button', {
            class: 'btn primary',
            disabled: ssoSubmittingCaptcha.value,
            onClick: submitSsoCaptchaStep
          }, ssoSubmittingCaptcha.value ? '提交中...' : '提交图形码')
          : null,
        ssoStage.value === 'sms'
          ? Vue.h('button', {
            class: 'btn primary',
            disabled: ssoSubmittingSms.value,
            onClick: submitSsoSmsStep
          }, ssoSubmittingSms.value ? '登录中...' : '提交短信码')
          : null,
        ssoStage.value === 'completed'
          ? Vue.h('button', {
            class: 'btn primary',
            onClick: closeSsoModal
          }, '完成')
          : null,
        ssoStage.value !== 'completed'
          ? Vue.h('button', {
            class: 'btn danger',
            disabled: ssoCancelling.value,
            onClick: cancelSsoFlow
          }, ssoCancelling.value ? '取消中...' : '取消流程')
          : null,
        Vue.h('button', { class: 'btn', onClick: closeSsoModal }, '关闭')
      ].filter(Boolean)

      return renderModalShell(
        [
          Vue.h('span', {}, `登录器配置 · ${ssoForm.templateName || ssoForm.templateId || '未命名模板'}`),
          renderInfoButton(
            ssoInfoVisible.value,
            () => { ssoInfoVisible.value = !ssoInfoVisible.value },
            ssoInfoVisible.value ? '收起登录器说明' : '查看登录器说明'
          )
        ],
        closeSsoModal,
        body,
        footer,
        true
      )
    }

    const renderContextTab = () => Vue.h('div', { class: 'tab-pane' }, [
      Vue.h('section', { class: 'panel' }, [
        Vue.h('div', { class: 'panel-head' }, [
          Vue.h('div', { class: 'panel-title' }, `浏览器方案 (${templates.value.length})`)
        ]),
        Vue.h('div', { class: 'toolbar-row' }, [
          renderTextInput(contextSearch.value, (v) => { contextSearch.value = v }, '搜索方案（名称 / 编号 / 模式 / 代理）', 'search-input')
        ]),
        Vue.h('div', { class: 'table-wrap' }, [
          Vue.h('div', { class: 'table-grid table-head context-table' }, [
            Vue.h('div', { class: 'cell name' }, '浏览器方案'),
            Vue.h('div', { class: 'cell mode' }, '模式'),
            Vue.h('div', { class: 'cell state' }, '测试地址'),
            Vue.h('div', { class: 'cell actions' }, '操作')
          ]),
          ...(filteredTemplates.value || []).map((template) => {
            const templateId = String(template?.id || '')
            const loginConfigured = template?.loginAutomation?.enabled === true
            const previewText = summarizeInlineText(template?.previewUrl || '默认空白页', 84)
            const modeNote = summarizeInlineText([
              loginConfigured ? '已配登录器' : '未配登录器',
              template?.proxyServer ? `代理 ${template.proxyServer}` : '直连'
            ].join(' · '), 72)
            return Vue.h('div', {
              class: [
                'table-grid',
                'table-row',
                'context-table',
                selectedTemplateId.value === templateId ? 'selected' : ''
              ]
            }, [
              Vue.h('div', { class: 'cell name' }, [
                Vue.h('strong', { class: 'row-title', title: `${template.name || template.id}` }, `${template.name || template.id}`),
                Vue.h('div', { class: 'row-sub', title: `#${templateId}` }, `#${templateId}`)
              ]),
              Vue.h('div', { class: 'cell mode' }, [
                Vue.h('div', { class: 'cell-main' }, launchModeLabel(template.launchMode || 'browser-context')),
                Vue.h('div', { class: 'row-sub', title: modeNote }, modeNote)
              ]),
              Vue.h('div', { class: 'cell state' }, [
                Vue.h('div', { class: 'cell-main', title: previewText }, previewText),
                Vue.h('div', { class: 'row-sub' }, template?.persistStorageState ? '保留登录态' : '按默认上下文启动')
              ]),
              Vue.h('div', { class: 'cell actions' }, [
                Vue.h('div', { class: 'context-action-bar' }, [
                  Vue.h('button', {
                    class: 'btn mini primary',
                    disabled: busyTemplateInjectId.value === templateId,
                    onClick: () => {
                      closeTemplateActionMenu(templateId)
                      openTemplateInjectPreview(template)
                    }
                  }, busyTemplateInjectId.value === templateId ? '打开中...' : '打开窗口'),
                  Vue.h('div', { class: 'context-action-menu' }, [
                    Vue.h('button', {
                      class: ['btn', 'mini', 'context-action-menu-trigger', isTemplateActionMenuOpen(templateId) ? 'active' : ''].filter(Boolean),
                      type: 'button',
                      'aria-expanded': isTemplateActionMenuOpen(templateId) ? 'true' : 'false',
                      onClick: (event) => toggleTemplateActionMenu(templateId, event)
                    }, '更多')
                  ])
                ]),
                renderContextActionMenu(template, templateId, loginConfigured),
                isTemplateInfoVisible(templateId)
                  ? renderInfoPanel(
                    loginConfigured ? '已配置登录器' : '如何使用登录器',
                    loginConfigured
                      ? [
                        '这个模板已经保存了默认登录方式，点“打开窗口”可直接测试或登录，点“登录器配置”可继续修改。',
                        '实际运行时只要传 templateId 和账号密码，就会优先使用模板里保存的默认项。'
                      ]
                      : [
                        '如果这个模板需要自动完成 SSO 登录，先点“登录器”补齐入口地址和成功规则。',
                        '配置完成后，后续可直接复用模板默认登录方式，不用每次重填参数。'
                      ]
                  )
                  : null
              ])
            ])
          }),
          (filteredTemplates.value || []).length
            ? null
            : Vue.h('div', { class: 'empty-row' }, '暂无匹配的模板')
        ])
      ])
    ])

    return () => Vue.h('div', { class: 'mywork-page' }, [
      Vue.h('div', { class: 'topbar' }, [
        Vue.h('div', { class: 'title-wrap' }, [
          Vue.h('div', { class: 'title-row' }, [
            Vue.h('h2', { class: 'title' }, '上下文窗口'),
            renderInfoButton(
              pageInfoVisible.value,
              () => { pageInfoVisible.value = !pageInfoVisible.value },
              pageInfoVisible.value ? '收起说明' : '查看说明'
            )
          ]),
          Vue.h('div', { class: 'title-subline' }, '统一管理浏览器上下文模板、登录器和登录态，把测试和登录都收进一套可复用方案。')
        ]),
        Vue.h('div', { class: 'top-actions' }, [
          Vue.h('button', {
            class: 'btn primary',
            disabled: loading.value,
            onClick: openNewContextEditor
          }, '新增方案'),
          Vue.h('button', {
            class: 'btn',
            disabled: loading.value || closingAllRuntimes.value,
            onClick: closeAllBrowsers
          }, closingAllRuntimes.value ? '关闭中...' : '关闭全部浏览器'),
          Vue.h('button', {
            class: 'btn',
            disabled: loading.value,
            onClick: refreshAll
          }, loading.value ? '刷新中...' : '刷新')
        ])
      ]),

      pageInfoVisible.value
        ? renderInfoPanel('上下文窗口使用说明', [
          '先保存常用浏览器方案，再按需要点击“打开窗口”进入真实浏览器。',
          '需要复用登录状态时，登录完成后点击“保存登录状态”即可。',
          '需要自动完成 SSO 登录时，请在对应模板里打开“登录器”配置并运行。'
        ])
        : null,

      errorText.value ? Vue.h('div', { class: 'error-banner' }, errorText.value) : null,

      Vue.h('div', { class: 'stats-strip' }, contextOverviewCards.value.map((item) => renderStatCard(item))),

      renderContextTab(),

      renderContextEditor(),
      renderInjectedSessionSaveModal(),
      renderSsoModal(),
      renderProviderManager(),

      Vue.h('style', {
        innerHTML: `
          .mywork-page {
            --bg-deep: #060d18;
            --bg-mid: #0a1628;
            --surface: rgba(14, 31, 54, 0.95);
            --surface-raised: rgba(18, 38, 64, 0.9);
            --line: rgba(78, 140, 180, 0.35);
            --line-strong: rgba(96, 168, 210, 0.55);
            --text: #f0f7ff;
            --text-muted: #8eb0d0;
            --accent-cyan: #22d3ee;
            --accent-teal: #2dd4bf;
            --accent-amber: #fbbf24;
            --accent-rose: #fb7185;
            --accent-violet: #a78bfa;
            display: flex;
            flex-direction: column;
            gap: 14px;
            padding: 14px 16px 20px;
            min-height: calc(100vh - 84px);
            color: var(--text);
            font-family: var(--font-body, "IBM Plex Sans", system-ui, -apple-system, sans-serif);
            background: var(--bg-deep);
            position: relative;
            overflow: hidden;
          }

          .mywork-page::before {
            content: '';
            position: absolute;
            top: -50%;
            left: -30%;
            width: 80%;
            height: 80%;
            background: radial-gradient(ellipse, rgba(34, 211, 238, 0.06) 0%, transparent 55%);
            pointer-events: none;
          }

          .mywork-page::after {
            content: '';
            position: absolute;
            bottom: -40%;
            right: -20%;
            width: 70%;
            height: 70%;
            background: radial-gradient(ellipse, rgba(167, 139, 250, 0.04) 0%, transparent 50%);
            pointer-events: none;
          }

          .topbar,
          .panel {
            position: relative;
            z-index: 2;
            border: 1px solid var(--line);
            border-radius: 18px;
            background: linear-gradient(145deg, var(--surface), rgba(10, 22, 40, 0.9));
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
            overflow: hidden;
          }

          .topbar::before,
          .panel::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 1px;
            background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.15), transparent);
          }

          .topbar {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
            padding: 12px 14px;
            flex-wrap: wrap;
          }

          .title-wrap {
            display: grid;
            gap: 6px;
            min-width: 0;
            flex: 1 1 280px;
          }

          .title-row {
            display: flex;
            align-items: center;
            gap: 10px;
          }

          .title {
            margin: 0;
            background: linear-gradient(135deg, #f0f7ff 0%, #a5d8ff 50%, #22d3ee 100%);
            background-clip: text;
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            font-family: var(--font-display, "Sora", "IBM Plex Sans", system-ui, sans-serif);
            font-size: 22px;
            font-weight: 700;
            letter-spacing: -0.02em;
            line-height: 1.2;
          }

          .title-subline {
            color: var(--text-muted);
            font-size: 12px;
            line-height: 1.6;
            max-width: 760px;
          }

          .info-toggle {
            width: 36px;
            height: 36px;
            border-radius: 12px;
            border: 1px solid var(--line);
            background: rgba(14, 31, 54, 0.8);
            color: var(--accent-cyan);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.2s ease;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
          }

          .info-toggle:hover {
            transform: translateY(-2px);
            border-color: var(--accent-cyan);
            background: rgba(34, 211, 238, 0.1);
            box-shadow: 0 4px 12px rgba(34, 211, 238, 0.15);
          }

          .info-toggle.active {
            background: rgba(34, 211, 238, 0.15);
            border-color: var(--accent-cyan);
          }

          .info-toggle-icon {
            width: 18px;
            height: 18px;
            display: inline-flex;
          }

          .info-toggle-icon svg {
            width: 18px;
            height: 18px;
          }

          .info-panel {
            border: 1px solid var(--line);
            border-radius: 14px;
            padding: 14px 16px;
            background:
              linear-gradient(135deg, rgba(14, 31, 54, 0.9), rgba(10, 22, 40, 0.85)),
              repeating-linear-gradient(
                45deg,
                transparent,
                transparent 8px,
                rgba(34, 211, 238, 0.02) 8px,
                rgba(34, 211, 238, 0.02) 9px
              );
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
          }

          .stats-strip {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 12px;
          }

          .stat-card {
            position: relative;
            border: 1px solid rgba(100, 150, 190, 0.3);
            border-radius: 16px;
            padding: 12px 14px;
            min-height: 72px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            background: linear-gradient(145deg, rgba(14, 32, 52, 0.95), rgba(10, 24, 40, 0.9));
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
            transition: all 0.25s ease;
            overflow: hidden;
          }

          .stat-card:nth-child(1) { --card-accent: var(--accent-cyan); --card-glow: rgba(34, 211, 238, 0.15); }
          .stat-card:nth-child(2) { --card-accent: var(--accent-teal); --card-glow: rgba(45, 212, 191, 0.15); }
          .stat-card:nth-child(3) { --card-accent: var(--accent-amber); --card-glow: rgba(251, 191, 36, 0.12); }
          .stat-card:nth-child(4) { --card-accent: var(--accent-rose); --card-glow: rgba(251, 113, 133, 0.12); }

          .stat-card::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 2px;
            background: linear-gradient(90deg, transparent, var(--card-accent), transparent);
            opacity: 0.6;
            transition: opacity 0.25s ease;
          }

          .stat-card::after {
            content: '';
            position: absolute;
            top: -50%;
            right: -50%;
            width: 100%;
            height: 100%;
            background: radial-gradient(circle, var(--card-glow), transparent 60%);
            pointer-events: none;
          }

          .stat-card:hover {
            transform: translateY(-3px);
            border-color: rgba(120, 170, 210, 0.4);
            box-shadow:
              0 12px 28px rgba(0, 0, 0, 0.35),
              0 0 0 1px var(--card-glow);
          }

          .stat-card:hover::before {
            opacity: 1;
          }

          .stat-label {
            position: relative;
            z-index: 1;
            font-size: 10px;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: var(--text-muted);
            font-family: var(--font-mono, "JetBrains Mono", monospace);
            font-weight: 500;
          }

          .stat-value {
            position: relative;
            z-index: 1;
            color: var(--text);
            font-family: var(--font-display, "Sora", "IBM Plex Sans", system-ui, sans-serif);
            font-size: 20px;
            font-weight: 600;
            letter-spacing: -0.02em;
            line-height: 1.2;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .stat-detail {
            color: #8fb2cf;
            font-size: 11px;
            line-height: 1.45;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .info-panel-title {
            font-size: 12px;
            font-weight: 700;
            margin-bottom: 8px;
          }

          .info-panel-list {
            margin: 0;
            padding-left: 18px;
            color: var(--sc-text-muted);
            font-size: 12px;
            line-height: 1.7;
          }

          .top-actions {
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
            align-items: center;
            justify-content: flex-end;
            margin-left: auto;
            max-width: min(100%, 720px);
            padding: 8px 10px;
            border: 1px solid rgba(86, 128, 164, 0.52);
            border-radius: 14px;
            background: linear-gradient(160deg, rgba(12, 31, 48, 0.82), rgba(8, 23, 37, 0.74));
            box-shadow: inset 0 1px 0 rgba(191, 221, 244, 0.06);
          }

          .top-actions .btn {
            flex: 0 0 auto;
            min-width: 96px;
            white-space: nowrap;
            word-break: keep-all;
          }

          .top-actions .btn:first-child {
            border-color: rgba(230, 154, 69, 0.72);
            background: linear-gradient(150deg, rgba(111, 71, 16, 0.72), rgba(90, 56, 12, 0.7));
            color: #ffe3bb;
          }

          .top-actions .btn:first-child:hover:not(:disabled) {
            border-color: rgba(247, 191, 113, 0.9);
            background: linear-gradient(150deg, rgba(130, 82, 19, 0.82), rgba(102, 64, 14, 0.8));
            color: #ffefd4;
          }

          .error-banner {
            border: 1px solid rgba(239, 68, 68, 0.55);
            background: rgba(127, 29, 29, 0.42);
            border-radius: 10px;
            color: #fecaca;
            padding: 8px 10px;
            font-size: 12px;
          }

          .tab-pane {
            display: flex;
            flex-direction: column;
            gap: 10px;
          }

          .panel {
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            min-height: 0;
          }

          .panel-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
          }

          .panel-title {
            color: #e8f4ff;
            font-size: 13px;
            font-weight: 700;
          }

          .toolbar-row {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
            gap: 10px;
            align-items: center;
            padding: 10px 12px;
            border: 1px solid rgba(84, 126, 160, 0.34);
            border-radius: 14px;
            background: rgba(8, 24, 40, 0.56);
          }

          .search-input,
          .option-input {
            min-width: 0;
            width: 100%;
          }

          .helper-text {
            border: 1px dashed rgba(87, 130, 167, 0.58);
            border-radius: 8px;
            background: rgba(15, 39, 62, 0.4);
            color: #bfdbf4;
            padding: 6px 8px;
            font-size: 11px;
            line-height: 1.6;
          }

          .form-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }

          .edit-badge {
            display: inline-flex;
            align-items: center;
            width: fit-content;
            border: 1px solid rgba(59, 130, 246, 0.62);
            background: rgba(30, 64, 175, 0.24);
            color: #bfdbfe;
            border-radius: 999px;
            padding: 2px 8px;
            font-size: 11px;
          }

          .input {
            width: 100%;
            min-height: 40px;
            box-sizing: border-box;
            border: 1px solid var(--line);
            border-radius: 10px;
            padding: 8px 12px;
            background: linear-gradient(165deg, rgba(10, 28, 48, 0.96), rgba(8, 22, 38, 0.94));
            color: var(--text);
            font-size: 12px;
            outline: none;
            transition: all 0.2s ease;
          }

          .input::placeholder {
            color: var(--text-muted);
          }

          .input:focus {
            border-color: var(--accent-cyan);
            box-shadow:
              0 0 0 1px rgba(34, 211, 238, 0.35),
              0 0 0 3px rgba(34, 211, 238, 0.15);
          }

          .btn {
            min-height: 40px;
            border: 1px solid var(--line);
            border-radius: 10px;
            padding: 8px 14px;
            background: linear-gradient(135deg, rgba(18, 42, 66, 0.95), rgba(14, 34, 54, 0.9));
            color: var(--text);
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.2s ease;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
          }

          .btn:hover:not(:disabled) {
            border-color: var(--line-strong);
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
          }

          .btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
          }

          .btn:focus-visible {
            outline: none;
            box-shadow: 0 0 0 3px rgba(34, 211, 238, 0.2);
          }

          .btn.primary {
            border-color: rgba(34, 211, 238, 0.4);
            background: linear-gradient(135deg, rgba(14, 52, 68, 0.95), rgba(10, 40, 54, 0.9));
            color: var(--accent-cyan);
            font-weight: 600;
          }

          .btn.primary:hover:not(:disabled) {
            border-color: var(--accent-cyan);
            background: linear-gradient(135deg, rgba(18, 64, 82, 0.98), rgba(14, 52, 68, 0.95));
            box-shadow: 0 4px 16px rgba(34, 211, 238, 0.2);
          }

          .btn.mini {
            min-height: 34px;
            padding: 5px 10px;
            font-size: 11px;
          }

          .btn.accent {
            border-color: rgba(251, 191, 36, 0.4);
            background: linear-gradient(135deg, rgba(80, 50, 12, 0.8), rgba(60, 38, 10, 0.75));
            color: var(--accent-amber);
          }

          .btn.accent:hover:not(:disabled) {
            border-color: var(--accent-amber);
            background: linear-gradient(135deg, rgba(100, 64, 16, 0.9), rgba(80, 50, 12, 0.85));
          }

          .btn.danger {
            border-color: rgba(251, 113, 133, 0.5);
            color: #fecdd3;
            background: linear-gradient(135deg, rgba(100, 36, 48, 0.85), rgba(72, 24, 32, 0.8));
          }

          .btn.danger:hover:not(:disabled) {
            border-color: rgba(251, 113, 133, 0.7);
            background: linear-gradient(135deg, rgba(120, 44, 56, 0.95), rgba(92, 32, 42, 0.88));
          }

          .row-actions {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
          }

          .table-row .row-actions {
            gap: 8px;
            flex-wrap: nowrap;
            overflow-x: auto;
            padding-bottom: 2px;
          }

          .table-row .row-actions .btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .row-actions.compact {
            gap: 6px;
          }

          .context-action-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: nowrap;
            overflow: visible;
            padding-bottom: 0;
          }

          .context-action-bar .btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .context-action-bar .btn.primary {
            min-width: 64px;
          }

          .context-action-menu {
            flex: 0 0 auto;
          }

          .context-action-menu-trigger {
            min-width: 60px;
          }

          .context-action-menu-trigger.active {
            border-color: rgba(115, 178, 230, 0.84);
            background: linear-gradient(150deg, rgba(21, 49, 76, 0.96), rgba(15, 38, 61, 0.96));
            color: #edf7ff;
          }

          .context-action-menu-dropdown {
            position: fixed;
            z-index: 80;
            padding: 8px;
            border: 1px solid rgba(88, 135, 173, 0.84);
            border-radius: 16px;
            background:
              linear-gradient(180deg, rgba(13, 31, 48, 0.985), rgba(7, 19, 33, 0.985)),
              radial-gradient(circle at top right, rgba(62, 143, 215, 0.18), transparent 42%);
            box-shadow:
              0 18px 48px rgba(2, 9, 18, 0.5),
              0 0 0 1px rgba(154, 203, 242, 0.06),
              inset 0 1px 0 rgba(212, 231, 247, 0.07);
            backdrop-filter: blur(14px);
            animation: mywork-context-menu-in 140ms ease-out both;
          }

          .context-action-menu-title {
            padding: 3px 8px 0;
            color: #eff8ff;
            font-size: 12px;
            font-weight: 700;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .context-action-menu-meta {
            padding: 0 8px 6px;
            color: #8fb1ca;
            font-size: 10px;
            letter-spacing: 0.05em;
            text-transform: uppercase;
          }

          .context-action-menu-list {
            display: grid;
            gap: 2px;
          }

          .context-action-menu-divider {
            height: 1px;
            margin: 6px 2px;
            background: linear-gradient(90deg, transparent, rgba(86, 125, 158, 0.62), transparent);
          }

          .context-menu-item {
            min-height: 34px;
            border: 0;
            border-radius: 10px;
            padding: 0 10px;
            background: transparent;
            color: #d8ebfb;
            font-size: 12px;
            font-weight: 600;
            text-align: left;
            cursor: pointer;
            transition:
              background var(--sc-motion-fast),
              color var(--sc-motion-fast),
              transform var(--sc-motion-fast);
          }

          .context-menu-item:hover:not(:disabled),
          .context-menu-item.active {
            background: linear-gradient(90deg, rgba(30, 83, 124, 0.46), rgba(17, 48, 76, 0.22));
            color: #f3faff;
            transform: translateX(1px);
          }

          .context-menu-item.accent {
            color: #ffd9a0;
          }

          .context-menu-item.accent:hover:not(:disabled),
          .context-menu-item.accent.active {
            background: linear-gradient(90deg, rgba(132, 84, 17, 0.42), rgba(79, 49, 12, 0.18));
            color: #ffedcd;
          }

          .context-menu-item.danger {
            color: #ffb6b6;
          }

          .context-menu-item.danger:hover:not(:disabled),
          .context-menu-item.danger.active {
            background: linear-gradient(90deg, rgba(133, 34, 34, 0.44), rgba(82, 18, 18, 0.18));
            color: #ffe0e0;
          }

          .context-menu-item:disabled {
            opacity: 0.48;
            cursor: not-allowed;
          }

          @keyframes mywork-context-menu-in {
            from {
              opacity: 0;
              transform: translateY(4px) scale(0.985);
            }
            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }

          .checkbox {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 12px;
            color: #d8e8f7;
          }

          .span-2 {
            grid-column: span 2;
          }

          .status-line {
            font-size: 12px;
            line-height: 1.45;
            color: #d9ebfb;
            word-break: break-word;
          }

          .sso-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .helper-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
          }

          .helper-text.strong {
            font-weight: 700;
          }

          .config-draft {
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 10px;
            border: 1px solid rgba(88, 126, 160, 0.52);
            border-radius: 10px;
            background: rgba(10, 24, 39, 0.56);
          }

          .config-draft-input {
            min-height: 180px;
            resize: vertical;
            border: 1px solid rgba(88, 126, 160, 0.68);
            border-radius: 8px;
            padding: 10px 11px;
            background: rgba(7, 19, 31, 0.92);
            color: #d7ecff;
            font-size: 11px;
            line-height: 1.55;
            font-family: var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace);
          }

          .config-draft-input:focus {
            outline: none;
            border-color: var(--sc-border-strong);
            box-shadow:
              0 0 0 1px rgba(122, 186, 237, 0.56),
              0 0 0 3px rgba(61, 166, 255, 0.16);
          }

          .sso-stage-body {
            display: flex;
            flex-direction: column;
            gap: 8px;
          }

          .sso-captcha-image {
            width: 180px;
            max-width: 100%;
            border: 1px solid rgba(88, 126, 160, 0.68);
            border-radius: 8px;
            background: #fff;
            padding: 4px;
          }

          .result-box {
            margin: 0;
            white-space: pre-wrap;
            word-break: break-word;
            border: 1px solid rgba(84, 118, 149, 0.62);
            border-radius: 8px;
            padding: 8px;
            background: rgba(8, 20, 33, 0.72);
            color: #cfe3f6;
            font-size: 11px;
            line-height: 1.45;
            font-family: var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace);
            max-height: 180px;
            overflow: auto;
          }

          .table-wrap {
            border: 1px solid rgba(92, 138, 176, 0.56);
            border-radius: 14px;
            overflow: hidden;
            background: linear-gradient(175deg, rgba(8, 22, 38, 0.72), rgba(6, 18, 30, 0.68));
            max-height: 56vh;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
          }

          .table-grid {
            width: 100%;
            display: grid;
            grid-template-columns: 220px 170px minmax(0, 1fr) 248px;
            gap: 0;
          }

          .table-head {
            position: sticky;
            top: 0;
            z-index: 2;
            background: linear-gradient(180deg, rgba(12, 28, 44, 0.98), rgba(8, 22, 36, 0.96));
            border-bottom: 1px solid rgba(80, 140, 180, 0.45);
          }

          .table-row {
            border-top: 1px solid rgba(60, 100, 140, 0.25);
            transition: all 0.2s ease;
          }

          .table-wrap .table-row:nth-child(odd) {
            background: rgba(8, 18, 32, 0.6);
          }

          .table-wrap .table-row:nth-child(even) {
            background: rgba(10, 22, 38, 0.4);
          }

          .table-row:hover {
            background: linear-gradient(90deg, rgba(34, 211, 238, 0.08), rgba(45, 212, 191, 0.04));
            box-shadow: inset 0 0 0 1px rgba(34, 211, 238, 0.15);
          }

          .table-row.selected {
            background: linear-gradient(90deg, rgba(34, 211, 238, 0.12), rgba(45, 212, 191, 0.06));
            box-shadow: inset 0 0 0 1px rgba(34, 211, 238, 0.25);
          }

          .cell {
            min-width: 0;
            padding: 10px 12px;
            font-size: 12px;
            line-height: 1.35;
            color: var(--text);
            border-right: 1px solid rgba(60, 100, 140, 0.2);
            word-break: normal;
          }

          .cell:last-child {
            border-right: none;
          }

          .cell.actions {
            display: flex;
            align-items: center;
            gap: 0;
            overflow: visible;
          }

          .table-head .cell {
            color: var(--accent-cyan);
            font-size: 10px;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            font-weight: 600;
          }

          .cell.name {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 6px;
          }

          .row-title {
            max-width: 100%;
            color: var(--text);
            font-size: 12px;
            font-weight: 600;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .cell-main,
          .row-sub {
            max-width: 100%;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .empty-row {
            border-top: 1px dashed rgba(80, 112, 142, 0.56);
            background: rgba(13, 29, 46, 0.56);
            padding: 14px 12px;
            font-size: 12px;
            color: #94a3b8;
          }

          .textarea-input {
            min-height: 120px;
            resize: vertical;
            font-family: var(--font-mono, "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace);
            line-height: 1.45;
          }

          .provider-manager-toolbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
          }

          .provider-manager-toolbar > .input,
          .provider-manager-toolbar > .option-input,
          .provider-manager-toolbar > .provider-search-input {
            flex: 1 1 280px;
          }

          .provider-manager-grid {
            display: grid;
            grid-template-columns: minmax(300px, 360px) minmax(0, 1fr);
            gap: 12px;
            align-items: start;
          }

          .provider-list-panel,
          .provider-editor-panel {
            min-height: 100%;
          }

          .provider-list {
            display: flex;
            flex-direction: column;
            gap: 10px;
          }

          .provider-list-row {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            gap: 10px;
            padding: 10px 12px;
            border-radius: 16px;
            border: 1px solid rgba(79, 113, 143, 0.5);
            background: rgba(11, 23, 38, 0.72);
          }

          .provider-list-row.active {
            border-color: rgba(99, 179, 237, 0.72);
            background: linear-gradient(150deg, rgba(27, 69, 104, 0.42), rgba(17, 48, 77, 0.38));
          }

          .provider-list-row.editing {
            box-shadow: inset 0 0 0 1px rgba(129, 197, 255, 0.2);
          }

          .provider-list-main {
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 6px;
          }

          .provider-list-title-row {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
          }

          .provider-list-title {
            min-width: 0;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .provider-list-meta,
          .provider-list-desc {
            font-size: 12px;
            color: #9fbad2;
            line-height: 1.4;
          }

          .provider-list-desc {
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
          }

          .provider-list-tags {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }

          .provider-tag,
          .provider-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 2px 8px;
            border-radius: 999px;
            font-size: 11px;
            line-height: 1.4;
            letter-spacing: 0.02em;
          }

          .provider-tag {
            color: #d5ebff;
            background: rgba(34, 78, 116, 0.52);
            border: 1px solid rgba(88, 138, 185, 0.42);
          }

          .provider-tag.subtle {
            color: #bcd5ea;
            background: rgba(24, 49, 76, 0.52);
          }

          .provider-badge.builtin {
            color: #f7d794;
            background: rgba(122, 79, 18, 0.32);
            border: 1px solid rgba(215, 170, 89, 0.42);
          }

          .provider-badge.custom {
            color: #9ce0bf;
            background: rgba(18, 96, 69, 0.28);
            border: 1px solid rgba(70, 170, 128, 0.42);
          }

          .provider-row-actions {
            display: flex;
            flex-direction: column;
            justify-content: center;
            gap: 6px;
          }

          .provider-editor-grid {
            align-items: start;
          }

          .provider-id-input:disabled {
            opacity: 0.72;
            cursor: not-allowed;
          }

          .provider-json-block {
            display: flex;
            flex-direction: column;
            gap: 6px;
            min-width: 0;
          }

          .provider-json-textarea {
            min-height: 156px;
          }

          .provider-editor-empty {
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 12px;
            border-radius: 16px;
            border: 1px dashed rgba(84, 122, 155, 0.52);
            background: rgba(10, 23, 37, 0.5);
          }

          .modal-overlay {
            position: fixed;
            inset: 0;
            z-index: 60;
            background: rgba(2, 6, 23, 0.68);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 18px;
            overflow: auto;
            overscroll-behavior: contain;
          }

          .modal-card {
            width: min(940px, 100%);
            max-height: calc(100vh - 50px);
            border-radius: 20px;
            border: 1px solid rgba(95, 136, 171, 0.76);
            background: linear-gradient(165deg, rgba(10, 24, 40, 0.985), rgba(7, 18, 30, 0.985));
            box-shadow: 0 28px 64px rgba(2, 8, 16, 0.62);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            animation: mywork-modal-in var(--sc-motion-normal) both;
          }

          .modal-card.wide {
            width: min(1140px, 100%);
          }

          .modal-head,
          .modal-foot {
            border-color: rgba(79, 113, 143, 0.66);
            background: linear-gradient(180deg, rgba(14, 32, 50, 0.94), rgba(10, 24, 39, 0.92));
            backdrop-filter: blur(8px);
          }

          .modal-head {
            position: sticky;
            top: 0;
            z-index: 3;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            padding: 12px 14px;
            border-bottom: 1px solid rgba(79, 113, 143, 0.66);
            backdrop-filter: blur(6px);
          }

          .modal-body {
            padding: 13px 14px 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            overflow: auto;
          }

          .modal-foot {
            position: sticky;
            bottom: 0;
            z-index: 3;
            display: flex;
            justify-content: flex-end;
            gap: 8px;
            padding: 12px 14px;
            border-top: 1px solid rgba(79, 113, 143, 0.66);
            backdrop-filter: blur(6px);
          }

          @keyframes mywork-modal-in {
            from {
              opacity: 0;
              transform: translateY(8px) scale(0.988);
            }
            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }

          @media (max-width: 1080px) {
            .form-grid {
              grid-template-columns: 1fr;
            }
            .span-2 {
              grid-column: span 1;
            }
            .panel-head {
              flex-direction: column;
              align-items: flex-start;
            }
            .provider-manager-grid {
              grid-template-columns: 1fr;
            }
          }

          @media (max-width: 900px) {
            .table-wrap {
              max-height: none;
            }
            .modal-head,
            .modal-foot {
              position: static;
            }
          }

          @media (max-width: 760px) {
            .mywork-page {
              padding: 10px 10px 14px;
            }
            .topbar {
              flex-direction: column;
              align-items: flex-start;
            }
            .top-actions {
              width: 100%;
            }
            .top-actions .btn {
              flex: 1;
              min-width: 0;
            }
            .modal-overlay {
              padding: 10px;
            }
            .provider-list-row {
              grid-template-columns: 1fr;
            }
            .provider-row-actions {
              flex-direction: row;
              flex-wrap: wrap;
            }
          }

          @media (max-width: 640px) {
            .summary-strip {
              grid-template-columns: 1fr;
            }
          }

          @media (prefers-reduced-motion: reduce) {
            .btn,
            .table-row,
            .modal-card {
              transition: none;
              animation: none;
            }
          }
        `
      })
    ])
  }
}
