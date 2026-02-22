const Vue = window.__VUE__

const ORCHESTRATION_DEBUG_TOOL_NAMES = [
  'rory-external-starter.orchestration.debug',
  'rory-external-starter.workflow.debug'
]

const ORCHESTRATION_AI_TOOL_NAMES = [
  'rory-external-starter.orchestration.ai-assist',
  'rory-external-starter.workflow.ai-assist'
]

const EXECUTION_HUB_TEMPLATE_TASK_DIALOG_SERVICE_ID = 'execution-hub.template-task-dialog'
const EXECUTION_HUB_TEMPLATE_CONTEXT_SCHEMA = 'rory.template-context.v1'
const EXECUTION_HUB_TEMPLATE_CONTEXT_REF_MIME = 'application/x-rory-execution-context-ref'
const EXECUTION_HUB_TEMPLATE_CONTEXT_JSON_MIME = 'application/x-rory-execution-context-json'
const EXECUTION_HUB_TEMPLATE_CONTEXT_TEXT_REF_MIME = 'text/x-rory-execution-context-ref'
const EXECUTION_HUB_TEMPLATE_CONTEXT_TEXT_JSON_MIME = 'text/x-rory-execution-context-json'

const STARTER_ROUTE_PREFIX = '/plugins/rory-external-starter/'
const STARTER_SECTIONS = ['overview', 'browser', 'files', 'workflow', 'execution-hub', 'ai', 'settings']

const stringifyResult = (value) => {
  try {
    return JSON.stringify(value, null, 2)
  } catch (error) {
    return String(value)
  }
}

const isToolNotFoundError = (error) => {
  const message = String(error?.message || error || '').toLowerCase()
  if (!message) return false
  return (
    message.includes('tool not found') ||
    message.includes('unknown tool') ||
    message.includes('not found') ||
    message.includes('no such tool') ||
    message.includes('工具不存在') ||
    message.includes('未找到')
  )
}

const normalizeHashPath = (hashValue) => {
  const hash = String(hashValue || window.location.hash || '')
  const withoutHash = hash.startsWith('#') ? hash.slice(1) : hash
  return withoutHash.split('?')[0] || '/'
}

const getPluginServicesBridge = () => {
  return window.__RORY_PLUGIN_SERVICES__ || null
}

const normalizeExecutionHubBundle = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const bundle = value
  const pluginId = String(bundle?.source?.pluginId || '').trim()
  if (!pluginId) return null
  return bundle
}

const readExecutionHubBundleFromDrop = (eventLike, resolveBundleByRef) => {
  const dataTransfer = eventLike?.dataTransfer || null
  if (!dataTransfer) return null
  const refMimes = [
    EXECUTION_HUB_TEMPLATE_CONTEXT_REF_MIME,
    EXECUTION_HUB_TEMPLATE_CONTEXT_TEXT_REF_MIME
  ]
  for (const mime of refMimes) {
    const refId = String(dataTransfer.getData(mime) || '').trim()
    if (!refId || typeof resolveBundleByRef !== 'function') continue
    const bundle = normalizeExecutionHubBundle(resolveBundleByRef(refId))
    if (bundle) return bundle
  }
  const jsonMimes = [
    EXECUTION_HUB_TEMPLATE_CONTEXT_JSON_MIME,
    EXECUTION_HUB_TEMPLATE_CONTEXT_TEXT_JSON_MIME
  ]
  for (const mime of jsonMimes) {
    const raw = String(dataTransfer.getData(mime) || '').trim()
    if (!raw) continue
    try {
      const bundle = normalizeExecutionHubBundle(JSON.parse(raw))
      if (bundle) return bundle
    } catch {}
  }
  return null
}

const resolveStarterSection = () => {
  const path = normalizeHashPath()
  const match = path.match(/^\/plugins\/rory-external-starter\/([^/?#]+)/)
  const routeId = String(match?.[1] || '').trim().toLowerCase()
  if (!routeId || routeId === 'demo') return 'overview'
  return STARTER_SECTIONS.includes(routeId) ? routeId : 'overview'
}

const starterSectionMeta = {
  overview: {
    eyebrow: 'Starter Overview',
    title: '用多路由插件直接生成 Rory 顶部二级菜单。',
    description: '这个模板现在默认带概览、浏览器、文件、编排、模板服务、AI 和设置子页面，用来示范如何通过 manifest 生成 App 级的二级导航。'
  },
  browser: {
    eyebrow: 'Browser Capability',
    title: '浏览器类能力单独落一个子页面。',
    description: '用 `ChromeFilled` / `浏览器` 作为菜单语义，让顶部二级菜单自动得到更贴切的 icon 和激活态。'
  },
  files: {
    eyebrow: 'File Actions',
    title: '文件与目录动作也独立成二级菜单页。',
    description: '模板里保留 IPC 示例，并把文件操作从其他演示卡片里分离出来，结构更接近真实插件。'
  },
  workflow: {
    eyebrow: 'Workflow / Callback',
    title: '编排与日志回调复用同一组工作流页面。',
    description: '这里集中放 orchestration、callback，以及插件维护的 automation record files 演示，作为“业务型子页面”模版。'
  },
  'execution-hub': {
    eyebrow: 'Execution Hub Integration',
    title: 'Execution Hub 只负责协议和目标服务。',
    description: '这个子页演示外部插件如何自己掌控打开、拖拽、暂存和预览，再把 bundle 交给 Execution Hub 模板服务。'
  },
  ai: {
    eyebrow: 'AI Assist',
    title: 'AI 场景也适合作为独立二级入口。',
    description: '模板用单独的 AI 子页承接 sessionId、context JSON 和 orchestration assist，避免主页面过长。'
  },
  settings: {
    eyebrow: 'Starter Settings',
    title: '设置子页是触发 Rory 顶部二级菜单的关键一环。',
    description: '只要插件 manifest 里存在 `设置` 菜单项，Rory 壳层就会把它抽到右上角设置按钮，其余菜单留在顶部二级导航。'
  }
}

const buildSettingsSnippet = () => stringifyResult({
  uiComponents: [
    {
      id: 'overview',
      type: 'page',
      component: 'ui/DemoPage.js',
      route: '/plugins/my-plugin/overview',
      icon: 'DataLine',
      menu: { location: 'sidebar', label: '概览', order: 10 }
    },
    {
      id: 'browser',
      type: 'page',
      component: 'ui/DemoPage.js',
      route: '/plugins/my-plugin/browser',
      icon: 'ChromeFilled',
      menu: { location: 'sidebar', label: '浏览器', order: 20 }
    },
    {
      id: 'execution-hub',
      type: 'page',
      component: 'ui/DemoPage.js',
      route: '/plugins/my-plugin/execution-hub',
      icon: 'Connection',
      menu: { location: 'sidebar', label: '模板服务', order: 45 }
    },
    {
      id: 'settings',
      type: 'page',
      component: 'ui/DemoPage.js',
      route: '/plugins/my-plugin/settings',
      icon: 'Setting',
      menu: { location: 'sidebar', label: '设置', order: 90 }
    }
  ]
})

export default {
  name: 'RoryExternalStarterPage',
  setup() {
    const activeSection = Vue.ref(resolveStarterSection())

    const text = Vue.ref('hello from starter')
    const echoResult = Vue.ref('')

    const url = Vue.ref('https://example.com')
    const headless = Vue.ref(false)
    const browserResult = Vue.ref('')

    const folderPath = Vue.ref('')
    const newFolderPath = Vue.ref('')
    const fsResult = Vue.ref('')

    const orchestrationMessage = Vue.ref('starter hello')
    const orchestrationRepeat = Vue.ref(1)
    const orchestrationWaitMs = Vue.ref(0)
    const orchestrationResult = Vue.ref('')

    const aiGoal = Vue.ref('生成一份发布前检查计划')
    const aiContextText = Vue.ref('{\n  "env": "staging",\n  "owner": "ops"\n}')
    const aiSessionId = Vue.ref('')
    const aiResult = Vue.ref('')

    const executionHubTemplateId = Vue.ref('feature-point-analysis-v1')
    const executionHubTitle = Vue.ref('Starter Execution Hub 集成示例')
    const executionHubSummary = Vue.ref('从外部插件把结构化上下文交给 Execution Hub 模板服务')
    const executionHubRequirementFile = Vue.ref('/absolute/path/to/requirement.md')
    const executionHubProjectPath = Vue.ref('/absolute/path/to/project')
    const executionHubResult = Vue.ref('')
    const executionHubStashedBundle = Vue.ref(null)
    const executionHubLastDraggedBundle = Vue.ref(null)

    const logMessage = Vue.ref('callback log line')
    const logRepeat = Vue.ref(3)
    const logIntervalMs = Vue.ref(100)
    const logCallbackUrl = Vue.ref('')
    const logCallbackSecret = Vue.ref('')
    const logResult = Vue.ref('')

    const automationJobName = Vue.ref('starter-demo')
    const automationBaseDir = Vue.ref('')
    const automationPhase = Vue.ref('analyze')
    const automationPercent = Vue.ref(35)
    const automationMessage = Vue.ref('collecting context')
    const automationArtifactName = Vue.ref('starter-summary')
    const automationResult = Vue.ref('')

    const persistentJobName = Vue.ref('starter-persistent')
    const persistentBaseDir = Vue.ref('')
    const persistentIntervalMs = Vue.ref(5000)
    const persistentStopMessage = Vue.ref('persistent worker stopped')
    const persistentResult = Vue.ref('')

    const getExecutionHubTemplateId = () => {
      return String(executionHubTemplateId.value || '').trim() || 'feature-point-analysis-v1'
    }

    const buildExecutionHubContextBundle = () => {
      const requirementFile = String(executionHubRequirementFile.value || '').trim()
      const projectPath = String(executionHubProjectPath.value || '').trim()
      const projectName = projectPath.split('/').filter(Boolean).pop() || 'starter-demo'
      const templateId = getExecutionHubTemplateId()
      const resources = [
        requirementFile
          ? { label: '需求文件', path: requirementFile, type: 'file' }
          : null,
        projectPath
          ? { label: '项目目录', path: projectPath, type: 'dir' }
          : null
      ].filter(Boolean)
      const prefillValues = {}
      if (requirementFile) prefillValues.requirementFile = requirementFile
      if (projectPath) {
        prefillValues.projectPath = projectPath
        prefillValues.projectName = projectName
      }
      return {
        schema: EXECUTION_HUB_TEMPLATE_CONTEXT_SCHEMA,
        source: {
          pluginId: 'rory-external-starter',
          module: 'demo',
          action: 'execution-hub-integration',
          label: 'Starter Execution Hub Demo'
        },
        title: String(executionHubTitle.value || '').trim() || 'Starter Execution Hub 集成示例',
        summary: String(executionHubSummary.value || '').trim() || '从外部插件把结构化上下文交给 Execution Hub 模板服务',
        resources: resources.length ? resources : undefined,
        goals: [
          '演示外部插件如何通过 context bundle 把结构化信息交给 Execution Hub',
          '保留消费插件自有的打开、拖拽、暂存和预览交互'
        ],
        constraints: [
          'Execution Hub 只负责 bundle 协议和模板任务目标服务',
          '用户可见交互由消费插件自己定义'
        ],
        hints: {
          templateIds: [templateId],
          prefillValues: Object.keys(prefillValues).length ? prefillValues : undefined,
          resourcePath: requirementFile || projectPath || undefined,
          prompt: '请基于当前上下文给出外部插件接入 Execution Hub 模板服务的建议。'
        },
        entities: {
          starterDemo: {
            section: 'execution-hub',
            recommendedFlows: ['click-open', 'local-drag', 'plugin-stash'],
            projectName
          }
        },
        metadata: {
          source: 'rory-external-starter',
          route: `${STARTER_ROUTE_PREFIX}execution-hub`
        }
      }
    }

    const executionHubPreviewText = Vue.computed(() => {
      return stringifyResult(buildExecutionHubContextBundle())
    })

    const executionHubStashedPreviewText = Vue.computed(() => {
      return executionHubStashedBundle.value
        ? stringifyResult(executionHubStashedBundle.value)
        : 'No stashed bundle yet'
    })

    const currentSectionMeta = Vue.computed(() => {
      return starterSectionMeta[activeSection.value] || starterSectionMeta.overview
    })

    const handleHashChange = () => {
      activeSection.value = resolveStarterSection()
    }

    Vue.onMounted(() => {
      window.addEventListener('hashchange', handleHashChange)
    })

    Vue.onBeforeUnmount(() => {
      window.removeEventListener('hashchange', handleHashChange)
    })

    const goToSection = (section) => {
      const normalized = STARTER_SECTIONS.includes(section) ? section : 'overview'
      window.location.hash = `#${STARTER_ROUTE_PREFIX}${normalized}`
    }

    const resolveExecutionHubTemplateTaskDialogService = async () => {
      const bridge = getPluginServicesBridge()
      if (!bridge?.resolve) {
        throw new Error('Renderer service bridge is unavailable')
      }
      const service = await bridge.resolve(EXECUTION_HUB_TEMPLATE_TASK_DIALOG_SERVICE_ID, {
        consumerPluginId: 'rory-external-starter'
      })
      if (!service?.openTemplateTask) {
        throw new Error('Execution Hub template task dialog service is unavailable')
      }
      return service
    }

    const peekExecutionHubTemplateTaskDialogService = () => {
      const bridge = getPluginServicesBridge()
      return bridge?.peek?.(EXECUTION_HUB_TEMPLATE_TASK_DIALOG_SERVICE_ID, {
        consumerPluginId: 'rory-external-starter'
      }) || null
    }

    const callMcpWithFallback = async (toolNames, args) => {
      let lastError = null
      for (const toolName of toolNames) {
        try {
          const data = await window.mcp.call(toolName, args)
          return { toolName, data }
        } catch (error) {
          lastError = error
          if (isToolNotFoundError(error)) {
            continue
          }
          throw error
        }
      }
      throw lastError || new Error('No available MCP tool')
    }

    const callEcho = async () => {
      echoResult.value = ''
      if (!window.mcp?.call) {
        echoResult.value = 'MCP is unavailable'
        return
      }
      try {
        const res = await window.mcp.call('rory-external-starter.echo', {
          text: text.value
        })
        echoResult.value = stringifyResult(res)
      } catch (error) {
        echoResult.value = error?.message || String(error)
      }
    }

    const callOpenUrl = async () => {
      browserResult.value = ''
      if (!window.mcp?.call) {
        browserResult.value = 'MCP is unavailable'
        return
      }
      try {
        const res = await window.mcp.call('rory-external-starter.openUrl', {
          url: url.value,
          headless: headless.value
        })
        browserResult.value = stringifyResult(res)
      } catch (error) {
        browserResult.value = error?.message || String(error)
      }
    }

    const callOpenFolder = async () => {
      fsResult.value = ''
      if (!window.electron?.ipcRenderer?.invoke) {
        fsResult.value = 'IPC is unavailable'
        return
      }
      try {
        const res = await window.electron.ipcRenderer.invoke(
          'plugin:rory-external-starter:openFolder',
          { path: folderPath.value }
        )
        fsResult.value = stringifyResult(res)
      } catch (error) {
        fsResult.value = error?.message || String(error)
      }
    }

    const callCreateFolder = async () => {
      fsResult.value = ''
      if (!window.electron?.ipcRenderer?.invoke) {
        fsResult.value = 'IPC is unavailable'
        return
      }
      try {
        const res = await window.electron.ipcRenderer.invoke(
          'plugin:rory-external-starter:createFolder',
          { path: newFolderPath.value }
        )
        fsResult.value = stringifyResult(res)
      } catch (error) {
        fsResult.value = error?.message || String(error)
      }
    }

    const callOrchestrationDebug = async () => {
      orchestrationResult.value = ''
      if (!window.mcp?.call) {
        orchestrationResult.value = 'MCP is unavailable'
        return
      }
      try {
        const result = await callMcpWithFallback(ORCHESTRATION_DEBUG_TOOL_NAMES, {
          message: orchestrationMessage.value,
          repeat: Number(orchestrationRepeat.value || 1),
          waitMs: Number(orchestrationWaitMs.value || 0),
          payload: {
            from: 'starter-demo'
          }
        })
        orchestrationResult.value = stringifyResult(result)
      } catch (error) {
        orchestrationResult.value = error?.message || String(error)
      }
    }

    const callEmitLogs = async () => {
      logResult.value = ''
      if (!window.mcp?.call) {
        logResult.value = 'MCP is unavailable'
        return
      }
      try {
        const args = {
          message: logMessage.value,
          repeat: Number(logRepeat.value || 1),
          intervalMs: Number(logIntervalMs.value || 0)
        }
        if (String(logCallbackUrl.value || '').trim()) {
          args.callback = {
            url: String(logCallbackUrl.value || '').trim(),
            secret: String(logCallbackSecret.value || '').trim() || undefined
          }
        }
        const res = await window.mcp.call('rory-external-starter.emitLogs', args)
        logResult.value = stringifyResult(res)
      } catch (error) {
        logResult.value = error?.message || String(error)
      }
    }

    const callAutomationRecordsDemo = async (action) => {
      automationResult.value = ''
      if (!window.mcp?.call) {
        automationResult.value = 'MCP is unavailable'
        return
      }
      try {
        const res = await window.mcp.call('rory-external-starter.automationRecordsDemo', {
          action,
          jobName: automationJobName.value,
          baseDir: String(automationBaseDir.value || '').trim() || undefined,
          phase: automationPhase.value,
          percent: Number(automationPercent.value || 0),
          message: automationMessage.value,
          artifactName: automationArtifactName.value
        })
        automationResult.value = stringifyResult(res)
      } catch (error) {
        automationResult.value = error?.message || String(error)
      }
    }

    const callPersistentAutomation = async (action) => {
      persistentResult.value = ''
      if (!window.mcp?.call) {
        persistentResult.value = 'MCP is unavailable'
        return
      }
      try {
        const res = await window.mcp.call('rory-external-starter.persistentAutomation', {
          action,
          jobName: persistentJobName.value,
          baseDir: String(persistentBaseDir.value || '').trim() || undefined,
          intervalMs: Number(persistentIntervalMs.value || 0),
          message: persistentStopMessage.value
        })
        persistentResult.value = stringifyResult(res)
      } catch (error) {
        persistentResult.value = error?.message || String(error)
      }
    }

    const callAiAssistOrchestration = async () => {
      aiResult.value = ''
      if (!window.mcp?.call) {
        aiResult.value = 'MCP is unavailable'
        return
      }
      try {
        let context = {}
        const rawContext = String(aiContextText.value || '').trim()
        if (rawContext) {
          try {
            context = JSON.parse(rawContext)
          } catch (error) {
            aiResult.value = `Invalid context JSON: ${error?.message || String(error)}`
            return
          }
        }
        const args = {
          goal: aiGoal.value,
          context
        }
        const sessionId = String(aiSessionId.value || '').trim()
        if (sessionId) {
          args.sessionId = sessionId
        }
        const result = await callMcpWithFallback(ORCHESTRATION_AI_TOOL_NAMES, args)
        aiResult.value = stringifyResult(result)
      } catch (error) {
        aiResult.value = error?.message || String(error)
      }
    }

    const openExecutionHubTemplateTask = async (bundleOverride) => {
      executionHubResult.value = ''
      try {
        const service = await resolveExecutionHubTemplateTaskDialogService()
        const bundle = normalizeExecutionHubBundle(bundleOverride) || buildExecutionHubContextBundle()
        const result = await service.openTemplateTask({
          templateId: getExecutionHubTemplateId(),
          title: 'Starter Execution Hub Integration',
          description: 'Consumer-owned context bundle handoff demo',
          contextBundle: bundle,
          metadata: {
            source: 'rory-external-starter',
            section: 'execution-hub'
          },
          ui: {
            skinClass: '',
            dialogClass: ['starter-template-task-dialog']
          }
        })
        executionHubResult.value = stringifyResult(result)
      } catch (error) {
        executionHubResult.value = error?.message || String(error)
      }
    }

    const stashExecutionHubBundle = (bundleOverride) => {
      executionHubStashedBundle.value = normalizeExecutionHubBundle(bundleOverride) || buildExecutionHubContextBundle()
      const label = executionHubStashedBundle.value?.summary || executionHubStashedBundle.value?.title || 'Execution Hub bundle'
      executionHubResult.value = `Stashed bundle: ${label}`
    }

    const openStashedExecutionHubBundle = async () => {
      if (!executionHubStashedBundle.value) {
        executionHubResult.value = 'No stashed bundle yet'
        return
      }
      await openExecutionHubTemplateTask(executionHubStashedBundle.value)
    }

    const clearExecutionHubBundle = () => {
      executionHubStashedBundle.value = null
      executionHubLastDraggedBundle.value = null
      executionHubResult.value = 'Cleared local starter bundle state'
    }

    const handleExecutionHubDragStart = (event) => {
      const bundle = buildExecutionHubContextBundle()
      executionHubLastDraggedBundle.value = bundle
      const service = peekExecutionHubTemplateTaskDialogService()
      if (!service?.beginTemplateContextDrag) {
        event?.dataTransfer?.setData('text/plain', bundle.summary || bundle.title || 'Execution Hub context bundle')
        executionHubResult.value = 'Execution Hub service is unavailable, keeping drag local to this demo page'
        return
      }
      service.beginTemplateContextDrag(event, bundle, {
        summaryText: bundle.summary || bundle.title || 'Starter Execution Hub context'
      })
      executionHubResult.value = 'Started drag with consumer-owned bundle'
    }

    const handleExecutionHubLocalDragOver = (event) => {
      event.preventDefault()
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy'
      }
    }

    const handleExecutionHubLocalDrop = (event) => {
      event.preventDefault()
      const service = peekExecutionHubTemplateTaskDialogService()
      const droppedBundle = readExecutionHubBundleFromDrop(
        event,
        (refId) => service?.resolveTemplateContextBundle?.(refId)
      )
      const bundle = droppedBundle || executionHubLastDraggedBundle.value || null
      if (!bundle) {
        executionHubResult.value = 'No recognizable Execution Hub bundle was dropped'
        return
      }
      stashExecutionHubBundle(bundle)
    }

    const numberInput = (valueRef, min = 0) => Vue.h('input', {
      class: 'starter-input starter-input-number',
      type: 'number',
      min,
      value: String(valueRef.value),
      onInput: (e) => {
        const raw = Number(e.target.value)
        valueRef.value = Number.isFinite(raw) ? raw : min
      }
    })

    const renderInput = ({ model, placeholder, type = 'text', className = 'starter-input' }) => Vue.h('input', {
      class: className,
      type,
      value: model.value,
      placeholder,
      onInput: (event) => {
        model.value = event.target.value
      }
    })

    const renderButton = (label, onClick, className = 'starter-btn') => {
      return Vue.h('button', { class: className, onClick }, label)
    }

    const renderOutput = (value, fallback = 'No output yet') => {
      return Vue.h('pre', { class: 'starter-output' }, value || fallback)
    }

    const renderCard = (title, description, children, meta) => {
      return Vue.h('section', { class: 'starter-card' }, [
        Vue.h('div', { class: 'starter-card-head' }, [
          Vue.h('div', null, [
            Vue.h('h2', null, title),
            description ? Vue.h('p', { class: 'starter-card-copy' }, description) : null
          ]),
          meta ? Vue.h('span', { class: 'starter-card-meta' }, meta) : null
        ]),
        ...children
      ])
    }

    const renderOverview = () => {
      const summaryCards = [
        {
          section: 'browser',
          title: '浏览器能力',
          copy: '打开 URL、切 headless，并把页面类能力独立成子页。',
          accent: 'browser'
        },
        {
          section: 'files',
          title: '文件动作',
          copy: 'IPC handler 示例单独放在文件页，适合给插件模板做基础脚手架。',
          accent: 'files'
        },
        {
          section: 'workflow',
          title: '工作流编排',
          copy: '把 orchestration、callback 和 automation record files 放到同一组业务子页里，避免 demo 页面失控增长。',
          accent: 'workflow'
        },
        {
          section: 'execution-hub',
          title: '模板服务',
          copy: '演示外部插件如何自己掌控 bundle 的打开、拖拽、暂存和预览，再交给 Execution Hub。',
          accent: 'execution-hub'
        },
        {
          section: 'ai',
          title: 'AI 助手',
          copy: 'AI assist 独立成一个二级菜单页，和其它执行流解耦。',
          accent: 'ai'
        }
      ]

      return [
        Vue.h('section', { class: 'starter-overview-grid' }, summaryCards.map((item) => {
          return Vue.h('button', {
            class: `starter-summary-card starter-summary-card--${item.accent}`,
            onClick: () => goToSection(item.section)
          }, [
            Vue.h('strong', null, item.title),
            Vue.h('p', null, item.copy),
            Vue.h('span', { class: 'starter-summary-link' }, '打开子页')
          ])
        })),
        renderCard(
          'MCP smoke: echo',
          '概览页保留一个最轻的工具调用，用于检查插件是否已正确接入 MCP。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: text, placeholder: 'text' }),
              renderButton('Call echo', callEcho, 'starter-btn starter-btn--primary')
            ]),
            renderOutput(echoResult.value)
          ],
          'rory-external-starter.echo'
        )
      ]
    }

    const renderBrowserSection = () => {
      return [
        renderCard(
          'MCP tool: open URL',
          '对应 manifest 里的“浏览器”二级菜单。用这个页面示范 URL 打开、headless 选项，以及页面类能力的菜单拆分。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: url, placeholder: 'https://example.com' }),
              Vue.h('label', { class: 'starter-check' }, [
                Vue.h('input', {
                  type: 'checkbox',
                  checked: headless.value,
                  onChange: (event) => (headless.value = Boolean(event.target.checked))
                }),
                'Headless'
              ]),
              renderButton('Open URL', callOpenUrl, 'starter-btn starter-btn--primary')
            ]),
            renderOutput(browserResult.value)
          ],
          'rory-external-starter.openUrl'
        )
      ]
    }

    const renderFilesSection = () => {
      return [
        renderCard(
          'IPC handlers: folder actions',
          '文件页集中展示 IPC 通道示例。真实插件里，文件、目录、导入导出都适合挂在这一类二级菜单下。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: folderPath, placeholder: '/path/to/existing-folder' }),
              renderButton('Open folder', callOpenFolder)
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: newFolderPath, placeholder: '/path/to/new-folder' }),
              renderButton('Create folder', callCreateFolder)
            ]),
            renderOutput(fsResult.value)
          ],
          'plugin:rory-external-starter:*'
        )
      ]
    }

    const renderWorkflowSection = () => {
      return [
        renderCard(
          'Orchestration MCP',
          '把 workflow 调用做成单独的业务子页，是模板里最接近真实产品的信息架构。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: orchestrationMessage, placeholder: 'message' }),
              numberInput(orchestrationRepeat, 1),
              numberInput(orchestrationWaitMs, 0),
              renderButton('Run orchestration', callOrchestrationDebug, 'starter-btn starter-btn--primary')
            ]),
            Vue.h('p', { class: 'starter-tip' }, 'Tools: rory-external-starter.orchestration.debug -> fallback rory-external-starter.workflow.debug'),
            Vue.h('p', { class: 'starter-tip' }, 'Channel aliases: /starter-debug, /starter-orchestration (legacy: /starter.workflow)'),
            renderOutput(orchestrationResult.value)
          ],
          'workflow / router'
        ),
        renderCard(
          'Stream + callback demo',
          '日志和 callback 示例也合并到编排页，避免模板里散落多个关系很近的入口。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: logMessage, placeholder: 'log message' }),
              numberInput(logRepeat, 1),
              numberInput(logIntervalMs, 0)
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: logCallbackUrl, placeholder: 'callback.url (optional)' }),
              renderInput({ model: logCallbackSecret, placeholder: 'callback.secret (optional)' }),
              renderButton('Emit logs', callEmitLogs, 'starter-btn starter-btn--primary')
            ]),
            renderOutput(logResult.value)
          ],
          'rory-external-starter.emitLogs'
        ),
        renderCard(
          'Plugin-owned automation records',
          '这个 starter 直接演示 `ctx.runtime.automationRecords`。先 prepare，再把返回的 recordFiles 填进 Execution Hub 定时任务，日志详情就能回看 state/progress 文件内容。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: automationJobName, placeholder: 'job name' }),
              renderInput({ model: automationBaseDir, placeholder: 'base dir (optional)' }),
              renderButton('Prepare', () => callAutomationRecordsDemo('prepare'), 'starter-btn starter-btn--primary')
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: automationPhase, placeholder: 'phase' }),
              numberInput(automationPercent, 0),
              renderInput({ model: automationArtifactName, placeholder: 'artifact name' }),
              renderButton('Append progress', () => callAutomationRecordsDemo('progress'))
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: automationMessage, placeholder: 'message' }),
              renderButton('Complete', () => callAutomationRecordsDemo('complete')),
              renderButton('Read bundle', () => callAutomationRecordsDemo('read'))
            ]),
            Vue.h('p', { class: 'starter-tip' }, 'Prepare 会生成 context/state/progress/artifacts，并返回可直接给 Execution Hub 使用的 recordFiles。Execution Hub 侧现在还能把当前 composer draft 反向写进这个工具的 context.json。'),
            renderOutput(automationResult.value)
          ],
          'rory-external-starter.automationRecordsDemo'
        ),
        renderCard(
          'Persistent worker heartbeat',
          '这里演示 `runtime: worker + worker.persistent: true`。启动后 worker 会持续写 state.json 和 progress.jsonl，直到 stop。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: persistentJobName, placeholder: 'persistent job name' }),
              renderInput({ model: persistentBaseDir, placeholder: 'base dir (optional)' }),
              numberInput(persistentIntervalMs, 1000)
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: persistentStopMessage, placeholder: 'stop message' }),
              renderButton('Start worker', () => callPersistentAutomation('start'), 'starter-btn starter-btn--primary'),
              renderButton('Status', () => callPersistentAutomation('status')),
              renderButton('Stop', () => callPersistentAutomation('stop'))
            ]),
            Vue.h('p', { class: 'starter-tip' }, 'Start 后即使页面切走，persistent worker 仍会继续心跳写入，直到 stop 或插件被停用。'),
            renderOutput(persistentResult.value)
          ],
          'rory-external-starter.persistentAutomation'
        )
      ]
    }

    const renderExecutionHubSection = () => {
      const stashedBundle = executionHubStashedBundle.value
      const stashedLabel = stashedBundle
        ? stashedBundle.summary || stashedBundle.title || stashedBundle.source?.pluginId || 'Execution Hub bundle'
        : '尚未暂存 bundle'
      return [
        renderCard(
          'Execution Hub template-task-dialog',
          '推荐主入口是 `resolve(...) + openTemplateTask({ contextBundle })`。这个子页只把 Execution Hub 当作 bundle 协议和模板任务目标服务，不把交互 UX 交回给平台。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: executionHubTemplateId, placeholder: 'template id' }),
              renderInput({ model: executionHubTitle, placeholder: 'bundle title' })
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: executionHubSummary, placeholder: 'bundle summary' })
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: executionHubRequirementFile, placeholder: '/absolute/path/to/requirement.md' }),
              renderInput({ model: executionHubProjectPath, placeholder: '/absolute/path/to/project' })
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              renderButton('Open template task', () => openExecutionHubTemplateTask(), 'starter-btn starter-btn--primary'),
              renderButton('Stash current bundle', () => stashExecutionHubBundle())
            ]),
            Vue.h('p', { class: 'starter-tip' }, '如果你的插件只是想把结构化上下文交给 Execution Hub，直接打开模板弹窗通常是最稳的默认方案。'),
            renderOutput(executionHubPreviewText.value, 'Bundle preview')
          ],
          EXECUTION_HUB_TEMPLATE_TASK_DIALOG_SERVICE_ID
        ),
        renderCard(
          'Plugin-owned drag / drop / preview',
          '拖拽在这里被降级成 transport helper。Starter 自己决定 drag source、drop target、stash 和 clear，真正需要时才再调用 Execution Hub。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              Vue.h('button', {
                class: 'starter-drag-source',
                draggable: true,
                onDragstart: handleExecutionHubDragStart
              }, 'Drag current bundle'),
              renderButton('Use stashed bundle', openStashedExecutionHubBundle, 'starter-btn starter-btn--primary'),
              renderButton('Clear stash', clearExecutionHubBundle)
            ]),
            Vue.h('div', {
              class: 'starter-drop-zone',
              onDragover: handleExecutionHubLocalDragOver,
              onDrop: handleExecutionHubLocalDrop
            }, [
              Vue.h('strong', null, 'Plugin-owned drop target'),
              Vue.h('p', null, '把上面的 bundle 拖到这里，starter 会先把它暂存下来，而不是自动依赖 Execution Hub 页面自己的 drop 宿主。')
            ]),
            Vue.h('p', { class: 'starter-tip' }, `当前暂存: ${stashedLabel}`),
            renderOutput(executionHubStashedPreviewText.value, 'No stashed bundle yet'),
            renderOutput(executionHubResult.value)
          ],
          'consumer-owned UX'
        )
      ]
    }

    const renderAiSection = () => {
      return [
        renderCard(
          'AI-assisted orchestration',
          'AI 页单独承接 sessionId、context JSON 和 assist 输出；这是模板里推荐的二级菜单拆分方式。',
          [
            Vue.h('div', { class: 'starter-row' }, [
              renderInput({ model: aiGoal, placeholder: 'goal' }),
              renderInput({ model: aiSessionId, placeholder: 'sessionId (optional)' }),
              renderButton('Run AI orchestration', callAiAssistOrchestration, 'starter-btn starter-btn--primary')
            ]),
            Vue.h('div', { class: 'starter-row' }, [
              Vue.h('textarea', {
                class: 'starter-input starter-textarea',
                rows: 5,
                value: aiContextText.value,
                placeholder: '{"env":"staging"}',
                onInput: (event) => (aiContextText.value = event.target.value)
              })
            ]),
            Vue.h('p', { class: 'starter-tip' }, 'Without sessionId, this orchestration falls back to local rule-based suggestion.'),
            Vue.h('p', { class: 'starter-tip' }, 'Tools: rory-external-starter.orchestration.ai-assist -> fallback rory-external-starter.workflow.ai-assist'),
            renderOutput(aiResult.value)
          ],
          'AI assist'
        )
      ]
    }

    const renderSettingsSection = () => {
      return [
        renderCard(
          '让模板插件自动出现 Rory 顶部二级菜单',
          '关键点不是页面内部自己画 tabs，而是在 plugin manifest 里声明多个 `menu` 项，并保留一个“设置”子页。Rory 壳层会自动把设置抽到右上角按钮，其余项留在顶部二级菜单。',
          [
            Vue.h('ol', { class: 'starter-steps' }, [
              Vue.h('li', null, '给插件添加至少两个普通子页面和一个“设置”子页面。'),
              Vue.h('li', null, '每个子页面都声明 `menu.label`、`menu.order` 和合适的 `icon`。'),
              Vue.h('li', null, '页面组件可以复用同一个 JS/Vue 文件，再根据 route 判断当前 section。')
            ]),
            Vue.h('pre', { class: 'starter-output' }, buildSettingsSnippet())
          ],
          'manifest template'
        )
      ]
    }

    const renderSectionContent = () => {
      switch (activeSection.value) {
        case 'browser':
          return renderBrowserSection()
        case 'files':
          return renderFilesSection()
        case 'workflow':
          return renderWorkflowSection()
        case 'execution-hub':
          return renderExecutionHubSection()
        case 'ai':
          return renderAiSection()
        case 'settings':
          return renderSettingsSection()
        case 'overview':
        default:
          return renderOverview()
      }
    }

    return () => {
      const meta = currentSectionMeta.value

      return Vue.h('div', { class: 'starter-shell' }, [
        Vue.h('section', { class: 'starter-hero' }, [
          Vue.h('div', { class: 'starter-hero-main' }, [
            Vue.h('div', { class: 'starter-eyebrow' }, meta.eyebrow),
            Vue.h('h1', null, meta.title),
            Vue.h('p', null, meta.description)
          ]),
          Vue.h('div', { class: 'starter-hero-side' }, [
            Vue.h('span', { class: 'starter-status-pill' }, 'secondary nav template'),
            Vue.h('span', { class: 'starter-status-pill' }, `section ${activeSection.value}`),
            Vue.h('span', { class: 'starter-status-pill' }, 'external plugin')
          ])
        ]),
        ...renderSectionContent(),
        Vue.h('style', {
          innerHTML: `
            .starter-shell {
              padding: 20px;
              color: #edf7ff;
              font-family: "IBM Plex Sans", "SF Pro Display", "PingFang SC", sans-serif;
              display: grid;
              gap: 16px;
              background:
                radial-gradient(circle at 0% 0%, rgba(37, 128, 167, 0.14), rgba(37, 128, 167, 0) 32%),
                linear-gradient(180deg, rgba(5, 15, 27, 0.78), rgba(6, 18, 30, 0.88));
              min-height: 100%;
            }

            .starter-hero,
            .starter-card,
            .starter-summary-card {
              border: 1px solid rgba(75, 104, 126, 0.42);
              background:
                radial-gradient(circle at 100% 0%, rgba(61, 166, 255, 0.12), rgba(61, 166, 255, 0) 38%),
                linear-gradient(160deg, rgba(12, 26, 41, 0.94), rgba(8, 18, 31, 0.94));
              box-shadow: 0 18px 36px rgba(2, 9, 16, 0.24);
            }

            .starter-hero {
              border-radius: 24px;
              padding: 24px;
              display: flex;
              align-items: flex-start;
              justify-content: space-between;
              gap: 16px;
            }

            .starter-eyebrow {
              font-size: 11px;
              letter-spacing: 0.16em;
              text-transform: uppercase;
              color: #8eb2c7;
              font-family: "SFMono-Regular", Menlo, Consolas, monospace;
            }

            .starter-hero h1 {
              margin: 10px 0 12px;
              font-size: 30px;
              line-height: 1.16;
              letter-spacing: 0.01em;
            }

            .starter-hero p,
            .starter-card-copy,
            .starter-tip,
            .starter-summary-card p,
            .starter-steps {
              margin: 0;
              color: #9db8cc;
              line-height: 1.6;
            }

            .starter-hero-side {
              display: flex;
              align-items: center;
              gap: 10px;
              flex-wrap: wrap;
              justify-content: flex-end;
            }

            .starter-status-pill,
            .starter-card-meta {
              display: inline-flex;
              align-items: center;
              padding: 8px 12px;
              border-radius: 999px;
              border: 1px solid rgba(81, 113, 137, 0.42);
              background: rgba(9, 24, 39, 0.56);
              color: #d1e5f5;
              font-size: 12px;
            }

            .starter-card {
              border-radius: 22px;
              padding: 20px;
              display: grid;
              gap: 14px;
            }

            .starter-card-head {
              display: flex;
              align-items: flex-start;
              justify-content: space-between;
              gap: 12px;
            }

            .starter-card h2 {
              margin: 0 0 8px;
              font-size: 18px;
              line-height: 1.24;
            }

            .starter-row {
              display: flex;
              gap: 10px;
              align-items: center;
              flex-wrap: wrap;
            }

            .starter-input {
              flex: 1;
              min-width: 180px;
              padding: 10px 12px;
              border-radius: 12px;
              border: 1px solid rgba(74, 101, 121, 0.42);
              background: rgba(7, 19, 31, 0.74);
              color: #edf7ff;
              box-shadow: inset 0 1px 0 rgba(210, 231, 246, 0.05);
            }

            .starter-input::placeholder {
              color: #6f8ea5;
            }

            .starter-textarea {
              min-height: 132px;
              resize: vertical;
              font-family: "SFMono-Regular", Menlo, Consolas, monospace;
            }

            .starter-input-number {
              flex: 0 0 92px;
            }

            .starter-btn {
              height: 40px;
              padding: 0 14px;
              border-radius: 12px;
              border: 1px solid rgba(84, 112, 134, 0.48);
              background: rgba(11, 28, 43, 0.86);
              color: #dcecf8;
              cursor: pointer;
              transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
            }

            .starter-btn:hover {
              transform: translateY(-1px);
              border-color: rgba(108, 162, 199, 0.56);
              background: rgba(17, 38, 58, 0.92);
            }

            .starter-btn--primary {
              background: linear-gradient(135deg, #2ba2b7, #16788b);
              border-color: rgba(111, 216, 242, 0.34);
              color: #f1fbff;
            }

            .starter-drag-source {
              min-height: 40px;
              padding: 0 16px;
              border-radius: 12px;
              border: 1px dashed rgba(98, 196, 205, 0.68);
              background: rgba(8, 28, 39, 0.92);
              color: #dff8ff;
              cursor: grab;
            }

            .starter-drop-zone {
              border-radius: 16px;
              border: 1px dashed rgba(90, 183, 202, 0.54);
              background: rgba(7, 21, 34, 0.82);
              padding: 16px;
              display: grid;
              gap: 8px;
            }

            .starter-drop-zone strong {
              font-size: 15px;
              color: #ebf8ff;
            }

            .starter-drop-zone p {
              margin: 0;
              color: #9db8cc;
              line-height: 1.6;
            }

            .starter-check {
              display: inline-flex;
              align-items: center;
              gap: 8px;
              color: #a7c0d3;
              font-size: 13px;
            }

            .starter-output {
              margin: 0;
              min-height: 84px;
              border-radius: 14px;
              padding: 12px 14px;
              overflow: auto;
              background: rgba(5, 14, 24, 0.92);
              color: #dfeeff;
              border: 1px solid rgba(66, 92, 113, 0.38);
            }

            .starter-overview-grid {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 14px;
            }

            .starter-summary-card {
              border-radius: 18px;
              padding: 18px;
              text-align: left;
              cursor: pointer;
              display: grid;
              gap: 10px;
            }

            .starter-summary-card strong {
              font-size: 16px;
            }

            .starter-summary-link {
              color: #d7efff;
              font-size: 12px;
              letter-spacing: 0.04em;
              text-transform: uppercase;
            }

            .starter-summary-card--browser {
              border-color: rgba(86, 173, 214, 0.44);
            }

            .starter-summary-card--files {
              border-color: rgba(110, 190, 174, 0.42);
            }

            .starter-summary-card--workflow {
              border-color: rgba(241, 171, 107, 0.36);
            }

            .starter-summary-card--execution-hub {
              border-color: rgba(108, 201, 191, 0.44);
            }

            .starter-summary-card--ai {
              border-color: rgba(173, 161, 255, 0.4);
            }

            .starter-steps {
              padding-left: 18px;
            }

            .starter-steps li + li {
              margin-top: 8px;
            }

            @media (max-width: 980px) {
              .starter-hero,
              .starter-card-head {
                flex-direction: column;
              }

              .starter-overview-grid {
                grid-template-columns: 1fr;
              }
            }
          `
        })
      ])
    }
  }
}
