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

function toPlainData(value, fallback) {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return fallback
  }
}

function parseCsvText(text) {
  return Array.from(
    new Set(
      String(text || '')
        .split(/[\n,]/g)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  )
}

function collectOptionValues(...groups) {
  const values = new Set()
  groups.forEach((group) => {
    if (!Array.isArray(group)) return
    group.forEach((item) => {
      const value = String(item == null ? '' : item).trim()
      if (value) values.add(value)
    })
  })
  return Array.from(values)
}

function toDisplayTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('zh-CN')
}

function toRelativeTime(value) {
  if (!value) return '未记录'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '未记录'
  const diffMs = Date.now() - date.getTime()
  const absMs = Math.abs(diffMs)
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour

  if (absMs < minute) return '刚刚'
  if (absMs < hour) return `${Math.round(absMs / minute)} 分钟前`
  if (absMs < day) return `${Math.round(absMs / hour)} 小时前`
  return `${Math.round(absMs / day)} 天前`
}

function summarizeInlineText(value, maxLength = 120) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  if (text.length <= maxLength) return text
  return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`
}

function parseUrlSafe(value) {
  const text = String(value || '').trim()
  if (!text) return null
  try {
    return new URL(text)
  } catch {
    return null
  }
}

function normalizeBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/g, '')
}

function renderModalInBody(node) {
  if (!node || !Vue?.Teleport) return node
  return Vue.h(Vue.Teleport, { to: 'body' }, [node])
}

function deriveJenkinsBaseUrlFromLoginUrl(loginUrl) {
  const parsed = parseUrlSafe(loginUrl)
  if (!parsed) return ''
  let pathname = String(parsed.pathname || '').replace(/\/+$/g, '')
  pathname = pathname.replace(/\/(login|signin)$/i, '')
  pathname = pathname.replace(/\/user\/login$/i, '')
  pathname = pathname.replace(/\/auth\/login$/i, '')
  pathname = pathname.replace(/\/+$/g, '')
  return `${parsed.origin}${pathname}`
}

function parseJenkinsBuildUrl(jobUrl) {
  const parsed = parseUrlSafe(jobUrl)
  if (!parsed) return null
  let pathname = String(parsed.pathname || '').replace(/\/+$/g, '')
  pathname = pathname.replace(/\/(buildWithParameters|build|lastBuild|lastSuccessfulBuild|lastFailedBuild)$/i, '')

  const jobIndex = pathname.indexOf('/job/')
  if (jobIndex < 0) return null

  const basePath = pathname.slice(0, jobIndex)
  const baseUrl = `${parsed.origin}${basePath}`.replace(/\/+$/g, '')
  const tokens = pathname.slice(jobIndex + 1).split('/').filter(Boolean)
  const segments = []
  for (let i = 0; i < tokens.length; i += 2) {
    if (tokens[i] !== 'job') break
    const encoded = String(tokens[i + 1] || '')
    if (!encoded) break
    segments.push(decodeURIComponent(encoded))
  }
  const jobName = segments.join('/')
  if (!baseUrl || !jobName) return null
  return { baseUrl, jobName }
}

function buildJenkinsBuildUrl(baseUrl, jobName) {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl)
  const name = String(jobName || '').trim()
  if (!normalizedBaseUrl || !name) return ''
  const path = name
    .split('/')
    .map((segment) => String(segment || '').trim())
    .filter(Boolean)
    .map((segment) => `job/${encodeURIComponent(segment)}`)
    .join('/')
  return path ? `${normalizedBaseUrl}/${path}/build` : ''
}

function buildParamsTemplateFromDefinitions(parameters) {
  const list = Array.isArray(parameters) ? parameters : []
  const template = {}
  let hasAny = false
  list.forEach((item) => {
    const name = String(item?.name || '').trim()
    if (!name) return

    if (Object.prototype.hasOwnProperty.call(item || {}, 'defaultValue')) {
      template[name] = item.defaultValue
      hasAny = true
      return
    }

    const choices = Array.isArray(item?.choices) ? item.choices.filter((choice) => String(choice || '').trim()) : []
    if (choices.length > 0) {
      template[name] = choices[0]
      hasAny = true
      return
    }

    const type = String(item?.type || '').toLowerCase()
    if (type.includes('boolean')) {
      template[name] = false
      hasAny = true
      return
    }

    template[name] = ''
    hasAny = true
  })
  return hasAny ? template : null
}

function normalizeJenkinsParameterChoices(choices) {
  return (Array.isArray(choices) ? choices : [])
    .map((item) => String(item == null ? '' : item))
    .filter((item) => item.trim())
}

function getJenkinsParameterDefaultValue(parameter) {
  if (Object.prototype.hasOwnProperty.call(parameter || {}, 'defaultValue')) {
    return parameter.defaultValue == null ? '' : parameter.defaultValue
  }
  const choices = normalizeJenkinsParameterChoices(parameter?.choices)
  if (choices.length > 0) {
    return choices[0]
  }
  const type = String(parameter?.type || '').toLowerCase()
  if (type.includes('boolean')) {
    return false
  }
  return ''
}

function normalizeJenkinsBooleanValue(value) {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (['true', '1', 'yes', 'y', 'on', '是'].includes(normalized)) return true
    if (['false', '0', 'no', 'n', 'off', '否', ''].includes(normalized)) return false
  }
  return Boolean(value)
}

function buildJenkinsParamsFromDefinitions(parameters, values = {}) {
  const payload = {}
  ;(Array.isArray(parameters) ? parameters : []).forEach((item) => {
    const name = String(item?.name || '').trim()
    if (!name) return
    const nextValue = Object.prototype.hasOwnProperty.call(values, name)
      ? values[name]
      : getJenkinsParameterDefaultValue(item)
    const type = String(item?.type || '').toLowerCase()
    payload[name] = type.includes('boolean')
      ? normalizeJenkinsBooleanValue(nextValue)
      : String(nextValue == null ? '' : nextValue)
  })
  return payload
}

const DEVOPS_HANDLER_MAP = {
  listProjects: 'devopsListProjects',
  saveProject: 'devopsSaveProject',
  deleteProject: 'devopsDeleteProject',
  matchProject: 'devopsMatchProject',
  listDeployProfiles: 'devopsListDeployProfiles',
  saveDeployProfile: 'devopsSaveDeployProfile',
  deleteDeployProfile: 'devopsDeleteDeployProfile',
  syncDeployProfileParams: 'devopsSyncDeployProfileParams',
  scanGitRepos: 'devopsScanGitRepos',
  importDevSettings: 'devopsImportDevSettings',
  runGit: 'devopsRunGit',
  listJenkinsTargets: 'devopsListJenkinsTargets',
  listJenkinsAccounts: 'devopsListJenkinsAccounts',
  saveJenkinsAccount: 'devopsSaveJenkinsAccount',
  deleteJenkinsAccount: 'devopsDeleteJenkinsAccount',
  setDefaultJenkinsAccount: 'devopsSetDefaultJenkinsAccount',
  saveJenkinsTarget: 'devopsSaveJenkinsTarget',
  deleteJenkinsTarget: 'devopsDeleteJenkinsTarget',
  triggerDeployProfile: 'devopsTriggerDeployProfile',
  triggerJenkinsBuild: 'devopsTriggerJenkinsBuild',
  describeJenkinsJob: 'devopsDescribeJenkinsJob',
  getJenkinsBuild: 'devopsGetJenkinsBuild',
  getJenkinsBuildProgress: 'devopsGetJenkinsBuildProgress'
}

const FIXED_DEPLOY_TEMPLATE = Object.freeze({
  timeoutMs: 45000,
  buildSelector: 'lastBuild'
})

const EXAMPLE_JOB_BUILD_URL = 'https://jenkins.example.com/job/Frontend/job/demo-admin-portal/build?delay=0sec'
const QUICK_DEPLOY_PARAMETER_DEFINITIONS = Object.freeze([
  { name: 'ENV_PROFILE', type: 'choice', description: '请选择部署环境', choices: ['sit1', 'sit3', 'uat1', 'uat2', 'uat3', 'dc1', 'dc2', 'pet'] },
  { name: 'IS_BUILD_ADMIN', type: 'choice', description: '是否编译打包后管端页面', choices: ['是', '否'] },
  { name: 'IS_BUILD_MOBILE', type: 'choice', description: '是否编译打包移动端页面', choices: ['是', '否'] },
  { name: 'IS_GRAY', type: 'choice', description: '是否是灰度环境', choices: ['否', '是'] }
])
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

function formatUserFacingError(error) {
  const raw = String(error?.message || error || '').trim()
  if (!raw) return '操作失败，请稍后重试。'
  if (
    raw.includes('UND_ERR_SOCKET')
    || raw.includes('socket hang up')
    || raw.includes('fetch failed')
    || raw.includes('EPIPE')
    || raw.includes('ECONNRESET')
  ) {
    return '无法连接 Jenkins，请检查网络、VPN 或 Jenkins 地址后重试。'
  }
  if (raw.includes('jenkins target not found')) return '没有找到对应的部署入口，请刷新后重试。'
  if (raw.includes('jenkins account not found')) return '没有找到可用的 Jenkins 账号，请先检查账号配置。'
  if (raw.includes('deploy profile not found')) return '没有找到对应的部署方案，请刷新后重试。'
  if (raw.includes('project not found')) return '没有找到对应项目，请刷新后重试。'
  if (raw.includes('project path not found')) return '没有找到项目目录，请检查本地路径后重试。'
  if (raw.includes('project path is not directory')) return '项目路径不是文件夹，请重新选择。'
  if (raw.includes('not a git repository')) return '当前目录不是 Git 仓库，请先选择正确的项目目录。'
  if (raw.includes('workspace not found')) return '没有找到工作目录，请检查路径后重试。'
  if (raw.includes('baseUrl required')) return '缺少 Jenkins 地址，请先补充部署入口。'
  if (raw.includes('jobName required') || raw.includes('invalid jobName')) return '缺少可用的 Job 信息，请检查 Job 地址或名称。'
  return raw
}

function isWebUrl(value) {
  const parsed = parseUrlSafe(value)
  return Boolean(parsed && (parsed.protocol === 'http:' || parsed.protocol === 'https:'))
}

function openExternalUrl(value) {
  const parsed = parseUrlSafe(value)
  if (!parsed) return
  window.open(parsed.toString(), '_blank', 'noopener,noreferrer')
}

function formatBuildTrackQueueValue(track) {
  const queueWhy = String(track?.queueWhy || '').trim()
  if (queueWhy) return queueWhy
  if (isWebUrl(track?.queueLocation)) return '已进入排队'
  return String(track?.queueLocation || '').trim() || '-'
}

function formatBuildTrackBuildValue(track) {
  const buildNumber = Number(track?.buildNumber)
  if (Number.isFinite(buildNumber) && buildNumber > 0) return `#${buildNumber}`
  if (isWebUrl(track?.buildUrl)) return '已创建构建'
  return String(track?.buildUrl || '').trim() || '-'
}

function formatRunningAction(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (text.startsWith('delete-project:')) return '正在删除项目'
  if (text.startsWith('delete-target:')) return '正在删除部署入口'
  if (text === 'save-jenkins-account') return '正在保存 Jenkins 账号'
  if (text.startsWith('delete-jenkins-account:')) return '正在删除 Jenkins 账号'
  if (text.startsWith('default-jenkins-account:')) return '正在切换默认 Jenkins 账号'
  if (text.startsWith('generate-login-provider:')) return '正在生成 Chromium 登录器'
  if (text === 'scan-repos') return '正在扫描仓库'
  if (text.startsWith('save-scanned:all')) return '正在批量加入项目'
  if (text.startsWith('save-scanned:')) return '正在加入项目'
  if (text.startsWith('git:')) return '正在执行 Git 操作'
  if (text.startsWith('delete-deploy-profile:')) return '正在删除部署方案'
  if (text.startsWith('deploy-profile:')) return '正在执行部署方案'
  if (text.startsWith('sync-deploy-profile:')) return '正在同步部署参数'
  if (text.startsWith('project-deploy-confirm:')) return '正在准备项目部署'
  if (text === 'jenkins-trigger') return '正在触发部署'
  if (text === 'jenkins-query') return '正在获取部署状态'
  if (text === 'jenkins-describe') return '正在读取参数'
  return '正在处理'
}

const DEVOPS_PAGE_META = Object.freeze({
  hub: {
    name: 'DevOpsHubPage',
    title: '项目与部署',
    help: [
      '部署入口保存 Jenkins 地址、默认 Job 和登录方案。',
      '部署方案保存账号、参数和常用备注。',
      '需要排查时再看运行日志。'
    ]
  },
  projects: {
    name: 'ProjectsHubPage',
    title: '项目',
    help: [
      '这里维护项目、仓库扫描和 Git 操作。',
      '项目可以绑定部署入口和默认部署方案，后面触发更快。',
      '如果本机已有历史设置，可以先用“导入本机设置”。'
    ]
  },
  jenkins: {
    name: 'JenkinsHubPage',
    title: '部署',
    help: [
      '部署入口保存 Jenkins 地址、默认 Job 和登录方案。',
      '部署方案保存账号、参数和常用备注。',
      '需要排查时再看运行日志。'
    ]
  }
})

export function createDevOpsHubPage(options = {}) {
  const pageMode = String(options?.pageMode || 'hub')
  const pageMeta = DEVOPS_PAGE_META[pageMode] || DEVOPS_PAGE_META.hub
  const isHubPage = pageMode === 'hub'
  const isProjectsPage = pageMode === 'projects'
  const isJenkinsPage = pageMode === 'jenkins'

  return {
    name: pageMeta.name,
    setup() {
    const loading = Vue.ref(false)
    const savingProject = Vue.ref(false)
    const savingTarget = Vue.ref(false)
    const savingDeployProfile = Vue.ref(false)
    const importingDev = Vue.ref(false)
    const bootstrappingAccount = Vue.ref(false)
    const runningAction = Vue.ref('')

    const errorText = Vue.ref('')
    const statusText = Vue.ref('就绪')
    const outputText = Vue.ref('')

    const activeTab = Vue.ref(isProjectsPage ? 'projects' : 'jenkins')
    const showAdvancedDeploy = Vue.ref(false)
    const targetConfigVisible = Vue.ref(false)
    const targetEditorVisible = Vue.ref(false)
    const deployEditorVisible = Vue.ref(false)
    const pageInfoVisible = Vue.ref(false)
    const deployPanelInfoVisible = Vue.ref(false)
    const deployEditorInfoVisible = Vue.ref(false)

    const projects = Vue.ref([])
    const deployProfiles = Vue.ref([])
    const jenkinsTargets = Vue.ref([])
    const jenkinsAccounts = Vue.ref([])
    const sessionProfiles = Vue.ref([])
    const sessionTemplates = Vue.ref([])
    const scannedRepos = Vue.ref([])
    const workspaceHints = Vue.ref([])
    const requirementsHints = Vue.ref([])
    const commonDirectoryHints = Vue.ref([])
    const hasOutput = Vue.computed(() => Boolean(String(outputText.value || '').trim()))

    const projectSearch = Vue.ref('')
    const targetSearch = Vue.ref('')
    const deployProfileSearch = Vue.ref('')
    const workspacePath = Vue.ref('/path/to/gitproject')
    const selectedProjectId = Vue.ref('')
    const selectedTargetId = Vue.ref('')
    const selectedDeployProfileId = Vue.ref('')
    const deployProjectId = Vue.ref('')
    const hasTriedBootstrapAccount = Vue.ref(false)
    const projectDeploySelections = Vue.reactive({})
    const projectQuickEnvSelections = Vue.reactive({})
    const rowActionMenuState = Vue.reactive({
      key: '',
      top: 0,
      left: 0,
      minWidth: 196
    })

    const projectForm = Vue.reactive({
      id: '',
      name: '',
      repoUrl: '',
      localPath: '',
      defaultBranch: 'main',
      keywordsText: '',
      jenkinsTargetId: '',
      defaultDeployProfileId: '',
      notes: ''
    })

    const deployProfileForm = Vue.reactive({
      id: '',
      name: '',
      projectId: '',
      notes: '',
      setAsProjectDefault: true
    })

    const targetForm = Vue.reactive({
      id: '',
      name: '',
      sessionTemplateId: '',
      defaultJobName: '',
      notes: ''
    })

    const accountForm = Vue.reactive({
      id: '',
      name: '',
      username: '',
      token: '',
      setAsDefault: false
    })

    const gitForm = Vue.reactive({
      projectId: '',
      action: 'status',
      branch: '',
      remote: 'origin',
      timeoutMs: 60000
    })

    const deployForm = Vue.reactive({
      jenkinsAccountId: '',
      jobUrl: '',
      paramMode: 'none',
      envProfile: 'sit1',
      isBuildAdmin: '是',
      isBuildMobile: '是',
      isGray: '否',
      targetId: '',
      jobName: '',
      paramsText: '{}',
      timeoutMs: FIXED_DEPLOY_TEMPLATE.timeoutMs,
      buildSelector: FIXED_DEPLOY_TEMPLATE.buildSelector
    })
    const jobParameterDefinitions = Vue.ref([])
    const jobParameterValues = Vue.reactive({})
    const projectDeployConfirm = Vue.reactive({
      open: false,
      projectId: '',
      projectName: '',
      profileId: '',
      profileName: '',
      jobName: '',
      targetName: '',
      accountName: '',
      paramMode: 'none',
      lastSyncedAt: '',
      lastOverrideAt: '',
      quickParamNames: []
    })
    const projectDeployParameterDefinitions = Vue.ref([])
    const projectDeployParameterValues = Vue.reactive({})
    const buildTrack = Vue.reactive({
      open: false,
      title: '',
      targetName: '',
      accountName: '',
      targetId: '',
      baseUrl: '',
      sessionTemplateId: '',
      jenkinsAccountId: '',
      jobName: '',
      queueLocation: '',
      buildUrl: '',
      buildNumber: null,
      phase: 'unknown',
      status: 'unknown',
      statusLabel: '等待中',
      queueWhy: '',
      buildResult: '',
      consoleText: '',
      consoleUrl: '',
      consoleTruncated: false,
      polling: false,
      error: '',
      lastUpdatedAt: ''
    })
    let buildTrackTimer = null

    const replaceJobParameterValues = (nextValues = {}) => {
      Object.keys(jobParameterValues).forEach((key) => {
        if (!Object.prototype.hasOwnProperty.call(nextValues, key)) {
          delete jobParameterValues[key]
        }
      })
      Object.entries(nextValues).forEach(([key, value]) => {
        jobParameterValues[key] = value
      })
    }
    const replaceProjectDeployParameterValues = (nextValues = {}) => {
      Object.keys(projectDeployParameterValues).forEach((key) => {
        if (!Object.prototype.hasOwnProperty.call(nextValues, key)) {
          delete projectDeployParameterValues[key]
        }
      })
      Object.entries(nextValues).forEach(([key, value]) => {
        projectDeployParameterValues[key] = value
      })
    }

    const clearLoadedJobParameters = ({ resetMode = true } = {}) => {
      jobParameterDefinitions.value = []
      replaceJobParameterValues({})
      if (resetMode && deployForm.paramMode === 'job') {
        deployForm.paramMode = 'none'
      }
      deployForm.paramsText = '{}'
      deployParamPreset.value = '{}'
    }

    const syncLoadedJobParamsText = () => {
      if (deployForm.paramMode !== 'job') return
      deployForm.paramsText = JSON.stringify(
        buildJenkinsParamsFromDefinitions(jobParameterDefinitions.value, jobParameterValues),
        null,
        2
      )
      deployParamPreset.value = '__custom__'
    }

    const applyJobParameterDefinitions = (parameters = []) => {
      const definitions = Array.isArray(parameters) ? parameters : []
      const nextValues = {}
      definitions.forEach((item) => {
        const name = String(item?.name || '').trim()
        if (!name) return
        nextValues[name] = getJenkinsParameterDefaultValue(item)
      })
      jobParameterDefinitions.value = definitions
      replaceJobParameterValues(nextValues)
      return definitions
    }

    const invoke = async (handler, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        throw new Error('IPC 通道不可用')
      }
      const mapped = DEVOPS_HANDLER_MAP[handler] || handler
      return await ipc.invoke(`plugin:mywork:${mapped}`, payload)
    }

    const invokeMyWorkTool = async (handler, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        throw new Error('IPC 通道不可用')
      }
      return await ipc.invoke(`plugin:mywork:${handler}`, payload)
    }

    const setOutput = (value) => {
      outputText.value = safeStringify(value)
    }

    const stopBuildTrackPolling = () => {
      if (buildTrackTimer) {
        clearTimeout(buildTrackTimer)
        buildTrackTimer = null
      }
      buildTrack.polling = false
    }

    const resetBuildTrack = () => {
      stopBuildTrackPolling()
      buildTrack.open = false
      buildTrack.title = ''
      buildTrack.targetName = ''
      buildTrack.accountName = ''
      buildTrack.targetId = ''
      buildTrack.baseUrl = ''
      buildTrack.sessionTemplateId = ''
      buildTrack.jenkinsAccountId = ''
      buildTrack.jobName = ''
      buildTrack.queueLocation = ''
      buildTrack.buildUrl = ''
      buildTrack.buildNumber = null
      buildTrack.phase = 'unknown'
      buildTrack.status = 'unknown'
      buildTrack.statusLabel = '等待中'
      buildTrack.queueWhy = ''
      buildTrack.buildResult = ''
      buildTrack.consoleText = ''
      buildTrack.consoleUrl = ''
      buildTrack.consoleTruncated = false
      buildTrack.error = ''
      buildTrack.lastUpdatedAt = ''
    }

    const getBuildTrackStatusLabel = (status, phase) => {
      const normalizedStatus = String(status || '').trim()
      const normalizedPhase = String(phase || '').trim()
      if (normalizedStatus === 'queued') return '排队中'
      if (normalizedStatus === 'running') return '构建中'
      if (normalizedStatus === 'succeeded') return '构建成功'
      if (normalizedStatus === 'failed') return '构建失败'
      if (normalizedStatus === 'canceled') return '已取消'
      if (normalizedPhase === 'queue') return '排队中'
      if (normalizedPhase === 'build') return '构建中'
      if (normalizedPhase === 'finished') return '已结束'
      return '等待中'
    }

    const applyBuildTrackProgress = (progress, { silent = false } = {}) => {
      if (!progress || typeof progress !== 'object') return
      buildTrack.phase = String(progress.phase || 'unknown')
      buildTrack.status = String(progress.status || 'unknown')
      buildTrack.statusLabel = getBuildTrackStatusLabel(progress.status, progress.phase)
      buildTrack.queueWhy = String(progress?.queue?.why || '')
      buildTrack.buildUrl = String(progress?.build?.url || buildTrack.buildUrl || '')
      buildTrack.buildNumber = Number.isFinite(Number(progress?.build?.number))
        ? Number(progress.build.number)
        : buildTrack.buildNumber
      buildTrack.buildResult = String(progress?.build?.result || '')
      buildTrack.consoleText = String(progress?.console?.text || '')
      buildTrack.consoleUrl = String(progress?.console?.url || '')
      buildTrack.consoleTruncated = Boolean(progress?.console?.truncated)
      buildTrack.lastUpdatedAt = new Date().toISOString()
      if (!silent || buildTrack.phase === 'finished') {
        setOutput(progress)
      }
      if (buildTrack.phase === 'finished') {
        stopBuildTrackPolling()
        statusText.value = `${buildTrack.title || buildTrack.jobName || 'Jenkins 任务'} ${buildTrack.statusLabel}`
      }
    }

    const refreshBuildTrack = async ({ silent = false } = {}) => {
      if (!buildTrack.jobName || (!buildTrack.targetId && !buildTrack.baseUrl)) return
      try {
        const res = await invoke('getJenkinsBuildProgress', {
          ...(buildTrack.targetId ? { targetId: buildTrack.targetId } : {}),
          ...(buildTrack.baseUrl ? { baseUrl: buildTrack.baseUrl } : {}),
          ...(buildTrack.sessionTemplateId ? { sessionTemplateId: buildTrack.sessionTemplateId } : {}),
          ...(buildTrack.jenkinsAccountId ? { jenkinsAccountId: buildTrack.jenkinsAccountId } : {}),
          jobName: buildTrack.jobName,
          queueLocation: buildTrack.queueLocation || undefined,
          buildUrl: buildTrack.buildUrl || undefined,
          buildNumber: buildTrack.buildNumber || undefined,
          includeConsole: true,
          maxConsoleChars: 16000,
          timeoutMs: FIXED_DEPLOY_TEMPLATE.timeoutMs
        })
        buildTrack.error = ''
        applyBuildTrackProgress(res, { silent })
      } catch (error) {
        buildTrack.error = formatUserFacingError(error)
        stopBuildTrackPolling()
      }
    }

    const scheduleBuildTrackRefresh = () => {
      stopBuildTrackPolling()
      if (!buildTrack.open) return
      if (buildTrack.phase === 'finished') return
      buildTrack.polling = true
      buildTrackTimer = setTimeout(async () => {
        await refreshBuildTrack({ silent: true })
        if (buildTrack.open && buildTrack.phase !== 'finished' && !buildTrack.error) {
          scheduleBuildTrackRefresh()
        }
      }, 2500)
    }

    const openBuildTrack = async (meta = {}) => {
      buildTrack.open = true
      buildTrack.title = String(meta.title || meta.profileName || meta.jobName || 'Jenkins 部署')
      buildTrack.targetName = String(meta.targetName || '')
      buildTrack.accountName = String(meta.accountName || '')
      buildTrack.targetId = String(meta.targetId || '')
      buildTrack.baseUrl = String(meta.baseUrl || '')
      buildTrack.sessionTemplateId = String(meta.sessionTemplateId || '')
      buildTrack.jenkinsAccountId = String(meta.jenkinsAccountId || meta.accountId || '')
      buildTrack.jobName = String(meta.jobName || '')
      buildTrack.queueLocation = String(meta.queueLocation || '')
      buildTrack.buildUrl = String(meta.buildUrl || '')
      buildTrack.buildNumber = Number.isFinite(Number(meta.buildNumber)) ? Number(meta.buildNumber) : null
      buildTrack.phase = 'queue'
      buildTrack.status = 'queued'
      buildTrack.statusLabel = '排队中'
      buildTrack.queueWhy = ''
      buildTrack.buildResult = ''
      buildTrack.consoleText = ''
      buildTrack.consoleUrl = ''
      buildTrack.consoleTruncated = false
      buildTrack.error = ''
      buildTrack.lastUpdatedAt = ''
      await refreshBuildTrack({ silent: false })
      scheduleBuildTrackRefresh()
    }

    const resetProjectForm = () => {
      projectForm.id = ''
      projectForm.name = ''
      projectForm.repoUrl = ''
      projectForm.localPath = ''
      projectForm.defaultBranch = 'main'
      projectForm.keywordsText = ''
      projectForm.jenkinsTargetId = ''
      projectForm.defaultDeployProfileId = ''
      projectForm.notes = ''
    }

    const resetDeployProfileForm = () => {
      deployProfileForm.id = ''
      deployProfileForm.name = ''
      deployProfileForm.projectId = ''
      deployProfileForm.notes = ''
      deployProfileForm.setAsProjectDefault = true
      selectedDeployProfileId.value = ''
    }
    const resetProjectDeployConfirm = () => {
      projectDeployConfirm.open = false
      projectDeployConfirm.projectId = ''
      projectDeployConfirm.projectName = ''
      projectDeployConfirm.profileId = ''
      projectDeployConfirm.profileName = ''
      projectDeployConfirm.jobName = ''
      projectDeployConfirm.targetName = ''
      projectDeployConfirm.accountName = ''
      projectDeployConfirm.paramMode = 'none'
      projectDeployConfirm.lastSyncedAt = ''
      projectDeployConfirm.lastOverrideAt = ''
      projectDeployConfirm.quickParamNames = []
      projectDeployParameterDefinitions.value = []
      replaceProjectDeployParameterValues({})
    }

    const resetTargetForm = () => {
      targetForm.id = ''
      targetForm.name = ''
      targetForm.sessionTemplateId = ''
      targetForm.defaultJobName = ''
      targetForm.notes = ''
    }

    const resetAccountForm = () => {
      accountForm.id = ''
      accountForm.name = ''
      accountForm.username = ''
      accountForm.token = ''
      accountForm.setAsDefault = false
    }

    const openTargetEditor = (target) => {
      if (target && typeof target === 'object') {
        useTarget(target)
      } else {
        resetTargetForm()
        resetAccountForm()
        applySmartDefaults()
      }
      targetEditorVisible.value = true
    }

    const openTargetConfig = () => {
      targetConfigVisible.value = true
    }

    const closeTargetConfig = () => {
      targetConfigVisible.value = false
    }

    const openDeployEditor = (profile) => {
      deployEditorInfoVisible.value = false
      if (profile && typeof profile === 'object') {
        useDeployProfile(profile)
      } else {
        resetDeployProfileForm()
        clearLoadedJobParameters({ resetMode: false })
        applySmartDefaults()
      }
      deployEditorVisible.value = true
    }

    const loadSessionContextOptions = async () => {
      try {
        const [profilesRes, templatesRes] = await Promise.all([
          invoke('listProfiles', { withStateStats: false }),
          invoke('listTemplates', {})
        ])
        sessionProfiles.value = Array.isArray(profilesRes?.profiles) ? profilesRes.profiles : []
        sessionTemplates.value = Array.isArray(templatesRes?.templates) ? templatesRes.templates : []
      } catch {
        sessionProfiles.value = []
        sessionTemplates.value = []
      }
    }

    const loadProjects = async () => {
      const res = await invoke('listProjects', { query: projectSearch.value || undefined })
      projects.value = Array.isArray(res?.projects) ? res.projects : []
      workspaceHints.value = Array.isArray(res?.workspaceHints) ? res.workspaceHints : []
      requirementsHints.value = Array.isArray(res?.requirementsHints) ? res.requirementsHints : []
      commonDirectoryHints.value = Array.isArray(res?.commonDirectoryHints) ? res.commonDirectoryHints : []
      if (!workspacePath.value && workspaceHints.value.length) {
        workspacePath.value = String(workspaceHints.value[0] || '')
      }
      if (!selectedProjectId.value && projects.value.length > 0) {
        selectedProjectId.value = String(projects.value[0].id || '')
      }
    }

    const loadDeployProfiles = async () => {
      const res = await invoke('listDeployProfiles', { limit: 500 })
      deployProfiles.value = Array.isArray(res?.profiles) ? res.profiles : []
    }

    const loadJenkinsTargets = async () => {
      const [res] = await Promise.all([
        invoke('listJenkinsTargets', { query: targetSearch.value || undefined }),
        loadSessionContextOptions()
      ])
      jenkinsTargets.value = Array.isArray(res?.targets) ? res.targets : []
      if (!selectedTargetId.value && jenkinsTargets.value.length > 0) {
        selectedTargetId.value = String(jenkinsTargets.value[0].id || '')
      }
      applySmartDefaults()
    }

    const tryBootstrapJenkinsAccountFromDevSettings = async () => {
      if (hasTriedBootstrapAccount.value || bootstrappingAccount.value) return false
      hasTriedBootstrapAccount.value = true
      bootstrappingAccount.value = true
      try {
        const ipc = window.electron?.ipcRenderer
        if (!ipc?.invoke) return false
        const devSettings = await ipc.invoke('settings:loadDev')
        const devJenkins = (devSettings && typeof devSettings === 'object' && !Array.isArray(devSettings))
          ? (devSettings.jenkins || {})
          : {}
        const username = String(devJenkins?.username || '').trim()
        const token = String(devJenkins?.password ?? devJenkins?.token ?? '').trim()
        if (!username || !token) return false

        await invoke('saveJenkinsAccount', {
          name: String(devJenkins?.accountName || username).trim() || username,
          username,
          token,
          setAsDefault: true
        })
        statusText.value = '已从开发设置自动导入 Jenkins 账号'
        return true
      } catch {
        return false
      } finally {
        bootstrappingAccount.value = false
      }
    }

    const loadJenkinsAccounts = async () => {
      let res = await invoke('listJenkinsAccounts', {})
      jenkinsAccounts.value = Array.isArray(res?.accounts) ? res.accounts : []
      if (!jenkinsAccounts.value.length) {
        const bootstrapped = await tryBootstrapJenkinsAccountFromDevSettings()
        if (bootstrapped) {
          res = await invoke('listJenkinsAccounts', {})
          jenkinsAccounts.value = Array.isArray(res?.accounts) ? res.accounts : []
        }
      }
      if (!deployForm.jenkinsAccountId) {
        deployForm.jenkinsAccountId = String(res?.defaultJenkinsAccountId || jenkinsAccounts.value[0]?.id || '')
      }
      const currentAccount = (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(accountForm.id || ''))
      if (currentAccount) {
        accountForm.name = String(currentAccount?.name || '')
        accountForm.username = String(currentAccount?.username || '')
        accountForm.token = String(currentAccount?.token || '')
        accountForm.setAsDefault = Boolean(currentAccount?.isDefault)
      } else if (jenkinsAccounts.value.length > 0) {
        useJenkinsAccount(jenkinsAccounts.value[0])
      } else {
        resetAccountForm()
      }
    }

    const refreshAll = async () => {
      loading.value = true
      errorText.value = ''
      try {
        await Promise.all([loadProjects(), loadDeployProfiles(), loadJenkinsTargets(), loadJenkinsAccounts()])
        applySmartDefaults()
        syncProjectDeploySelections()
        syncProjectQuickEnvSelections()
        statusText.value = `项目 ${projects.value.length} · 配置 ${deployProfiles.value.length} · Jenkins ${jenkinsTargets.value.length} · 账号 ${jenkinsAccounts.value.length} · 模板 ${sessionTemplates.value.length}`
      } catch (error) {
        errorText.value = formatUserFacingError(error)
        statusText.value = '刷新失败'
      } finally {
        loading.value = false
      }
    }

    const useProject = (project) => {
      projectForm.id = String(project?.id || '')
      projectForm.name = String(project?.name || '')
      projectForm.repoUrl = String(project?.repoUrl || '')
      projectForm.localPath = String(project?.localPath || '')
      projectForm.defaultBranch = String(project?.defaultBranch || 'main')
      projectForm.keywordsText = Array.isArray(project?.keywords) ? project.keywords.join(', ') : ''
      projectForm.jenkinsTargetId = String(project?.jenkinsTargetId || '')
      projectForm.defaultDeployProfileId = String(project?.defaultDeployProfileId || '')
      projectForm.notes = String(project?.notes || '')
      selectedProjectId.value = String(project?.id || '')
      gitForm.projectId = selectedProjectId.value
    }

    const useTarget = (target) => {
      targetForm.id = String(target?.id || '')
      targetForm.name = String(target?.name || '')
      targetForm.sessionTemplateId = String(target?.sessionTemplateId || '')
      targetForm.defaultJobName = String(target?.defaultJobName || '')
      targetForm.notes = String(target?.notes || '')
      selectedTargetId.value = String(target?.id || '')
      deployForm.targetId = selectedTargetId.value
      if (!deployForm.jobName) {
        deployForm.jobName = targetForm.defaultJobName
      }
    }

    const useDeployProfile = (profile) => {
      if (!profile || typeof profile !== 'object') {
        resetDeployProfileForm()
        return
      }
      selectedDeployProfileId.value = String(profile?.id || '')
      deployProfileForm.id = String(profile?.id || '')
      deployProfileForm.name = String(profile?.name || '')
      deployProfileForm.projectId = String(profile?.projectId || '')
      deployProfileForm.notes = String(profile?.notes || '')
      const boundProject = (projects.value || []).find((item) => String(item?.id || '') === deployProfileForm.projectId) || null
      deployProfileForm.setAsProjectDefault = Boolean(
        boundProject && String(boundProject?.defaultDeployProfileId || '') === String(profile?.id || '')
      )

      if (deployProfileForm.projectId) {
        deployProjectId.value = deployProfileForm.projectId
        projectDeploySelections[deployProfileForm.projectId] = String(profile?.id || '')
      }
      deployForm.jenkinsAccountId = String(profile?.jenkinsAccountId || deployForm.jenkinsAccountId || '')
      deployForm.targetId = String(profile?.jenkinsTargetId || '')
      deployForm.jobName = String(profile?.jobName || '')
      deployForm.jobUrl = String(profile?.jobUrl || buildJenkinsBuildUrl(profile?.baseUrl, profile?.jobName) || '')
      deployForm.paramMode = String(profile?.paramMode || 'none')
      deployForm.timeoutMs = Number(profile?.timeoutMs || FIXED_DEPLOY_TEMPLATE.timeoutMs)
      deployForm.buildSelector = String(profile?.buildSelector || FIXED_DEPLOY_TEMPLATE.buildSelector)

      const profileParams = (profile?.parameterValues && typeof profile.parameterValues === 'object')
        ? profile.parameterValues
        : {}
      deployForm.envProfile = String(profileParams.ENV_PROFILE || 'sit1')
      deployForm.isBuildAdmin = String(profileParams.IS_BUILD_ADMIN || '是')
      deployForm.isBuildMobile = String(profileParams.IS_BUILD_MOBILE || '是')
      deployForm.isGray = String(profileParams.IS_GRAY || '否')

      if (deployForm.paramMode === 'job' && Array.isArray(profile?.parameterDefinitions) && profile.parameterDefinitions.length > 0) {
        applyJobParameterDefinitions(profile.parameterDefinitions)
        replaceJobParameterValues({
          ...buildParamsTemplateFromDefinitions(profile.parameterDefinitions),
          ...(profile?.parameterValues || {})
        })
        syncLoadedJobParamsText()
      } else {
        clearLoadedJobParameters({ resetMode: false })
        deployForm.paramsText = JSON.stringify(profileParams, null, 2)
      }
    }

    const saveProject = async () => {
      savingProject.value = true
      errorText.value = ''
      try {
        const payload = {
          id: projectForm.id || undefined,
          name: String(projectForm.name || '').trim(),
          repoUrl: String(projectForm.repoUrl || '').trim(),
          localPath: String(projectForm.localPath || '').trim(),
          defaultBranch: String(projectForm.defaultBranch || 'main').trim() || 'main',
          keywords: parseCsvText(projectForm.keywordsText),
          jenkinsTargetId: String(projectForm.jenkinsTargetId || '').trim() || undefined,
          defaultDeployProfileId: String(projectForm.defaultDeployProfileId || '').trim() || '',
          notes: String(projectForm.notes || '').trim()
        }
        const res = await invoke('saveProject', payload)
        setOutput(res)
        statusText.value = payload.id ? '项目已更新' : '项目已创建'
        await Promise.all([loadProjects(), loadDeployProfiles()])
        if (res?.project) {
          useProject(res.project)
        }
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        savingProject.value = false
      }
    }

    const deleteProject = async (projectId) => {
      const id = String(projectId || '')
      if (!id) return
      runningAction.value = `delete-project:${id}`
      errorText.value = ''
      try {
        const res = await invoke('deleteProject', { projectId: id })
        setOutput(res)
        statusText.value = `项目已删除: ${id}`
        if (selectedProjectId.value === id) {
          selectedProjectId.value = ''
          gitForm.projectId = ''
          resetProjectForm()
        }
        await Promise.all([loadProjects(), loadDeployProfiles()])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const saveTarget = async () => {
      savingTarget.value = true
      errorText.value = ''
      try {
        const sessionTemplateId = String(targetForm.sessionTemplateId || targetSessionTemplateIdValues.value[0] || '').trim()
        if (!sessionTemplateId) {
          throw new Error('请选择浏览器方案')
        }
        if (!String(targetForm.sessionTemplateId || '').trim()) {
          targetForm.sessionTemplateId = sessionTemplateId
        }
        const payload = {
          id: targetForm.id || undefined,
          name: String(targetForm.name || '').trim(),
          sessionTemplateId,
          defaultJobName: String(targetForm.defaultJobName || '').trim(),
          notes: String(targetForm.notes || '').trim()
        }
        const res = await invoke('saveJenkinsTarget', payload)
        setOutput(res)
        statusText.value = payload.id ? 'Jenkins 目标已更新' : 'Jenkins 目标已创建'
        await Promise.all([loadJenkinsTargets(), loadProjects(), loadDeployProfiles()])
        if (res?.target) {
          useTarget(res.target)
        }
        targetEditorVisible.value = false
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        savingTarget.value = false
      }
    }

    const generateTargetLoginProvider = async (target) => {
      const targetId = String(target?.id || '').trim()
      const targetName = String(target?.name || targetId || '').trim()
      const sessionTemplateId = String(target?.sessionTemplateId || '').trim()
      const baseUrl = String(target?.baseUrl || '').trim()
      if (!sessionTemplateId) {
        errorText.value = '当前部署入口还没有绑定 Chromium 方案，先编辑入口补上浏览器方案。'
        return
      }
      if (!baseUrl) {
        errorText.value = '当前部署入口缺少 Jenkins 地址，先检查绑定的登录状态或浏览器方案。'
        return
      }

      runningAction.value = `generate-login-provider:${targetId || sessionTemplateId}`
      errorText.value = ''
      try {
        const res = await invokeMyWorkTool('createJenkinsLoginProvider', {
          targetId: targetId || undefined,
          targetName: targetName || undefined,
          baseUrl,
          sessionTemplateId,
          defaultJobName: String(target?.defaultJobName || '').trim() || undefined
        })
        setOutput(res)
        statusText.value = `已为 ${targetName || sessionTemplateId} 生成 Chromium 登录器`
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const deleteTarget = async (targetId) => {
      const id = String(targetId || '')
      if (!id) return
      runningAction.value = `delete-target:${id}`
      errorText.value = ''
      try {
        const res = await invoke('deleteJenkinsTarget', { targetId: id })
        setOutput(res)
        statusText.value = `Jenkins 目标已删除: ${id}`
        if (selectedTargetId.value === id) {
          selectedTargetId.value = ''
          deployForm.targetId = ''
          resetTargetForm()
        }
        await Promise.all([loadJenkinsTargets(), loadProjects(), loadDeployProfiles()])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const useJenkinsAccount = (account) => {
      accountForm.id = String(account?.id || '')
      accountForm.name = String(account?.name || '')
      accountForm.username = String(account?.username || '')
      accountForm.token = String(account?.token || '')
      accountForm.setAsDefault = Boolean(account?.isDefault)
      if (accountForm.id) {
        deployForm.jenkinsAccountId = accountForm.id
      }
    }

    const saveJenkinsAccount = async () => {
      runningAction.value = 'save-jenkins-account'
      errorText.value = ''
      try {
        const payload = {
          id: String(accountForm.id || '').trim() || undefined,
          name: String(accountForm.name || '').trim(),
          username: String(accountForm.username || '').trim(),
          token: String(accountForm.token || ''),
          setAsDefault: Boolean(accountForm.setAsDefault)
        }
        const res = await invoke('saveJenkinsAccount', payload)
        setOutput(res)
        statusText.value = payload.id ? 'Jenkins 账号已更新' : 'Jenkins 账号已保存'
        await loadJenkinsAccounts()
        if (res?.account) {
          useJenkinsAccount(res.account)
        }
        targetEditorVisible.value = false
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const deleteJenkinsAccount = async (accountId) => {
      const id = String(accountId || accountForm.id || '').trim()
      if (!id) return
      runningAction.value = `delete-jenkins-account:${id}`
      errorText.value = ''
      try {
        const res = await invoke('deleteJenkinsAccount', { accountId: id })
        setOutput(res)
        statusText.value = `Jenkins 账号已删除: ${id}`
        if (String(deployForm.jenkinsAccountId || '') === id) {
          deployForm.jenkinsAccountId = ''
        }
        resetAccountForm()
        await Promise.all([loadJenkinsAccounts(), loadDeployProfiles()])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const setDefaultJenkinsAccount = async (accountId) => {
      const id = String(accountId || accountForm.id || deployForm.jenkinsAccountId || '').trim()
      if (!id) {
        errorText.value = '请选择 Jenkins 账号'
        return
      }
      runningAction.value = `default-jenkins-account:${id}`
      errorText.value = ''
      try {
        const res = await invoke('setDefaultJenkinsAccount', { accountId: id })
        setOutput(res)
        statusText.value = '默认 Jenkins 账号已切换'
        deployForm.jenkinsAccountId = id
        await loadJenkinsAccounts()
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const scanRepos = async () => {
      runningAction.value = 'scan-repos'
      errorText.value = ''
      try {
        const res = await invoke('scanGitRepos', {
          workspacePath: String(workspacePath.value || '').trim(),
          maxDepth: 3,
          maxRepos: 300
        })
        scannedRepos.value = Array.isArray(res?.repos) ? res.repos : []
        setOutput(res)
        statusText.value = `扫描到 Git 仓库 ${scannedRepos.value.length}`
        return res
      } catch (error) {
        errorText.value = formatUserFacingError(error)
        return null
      } finally {
        runningAction.value = ''
      }
    }

    const normalizePathKey = (value) => String(value == null ? '' : value)
      .trim()
      .replace(/\\/g, '/')
      .replace(/\/+$/g, '')
      .toLowerCase()

    const findProjectByLocalPath = (repoPath, sourceProjects = null) => {
      const key = normalizePathKey(repoPath)
      if (!key) return null
      const list = Array.isArray(sourceProjects) ? sourceProjects : (projects.value || [])
      return list.find((item) => normalizePathKey(item?.localPath) === key) || null
    }

    const loadAllProjectsForDedup = async () => {
      try {
        const res = await invoke('listProjects', { limit: 500 })
        return Array.isArray(res?.projects) ? res.projects : []
      } catch {
        return projects.value || []
      }
    }

    const saveRepoAsProject = async (repo, sourceProjects = null) => {
      const localPath = String(repo?.path || '').trim()
      if (!localPath) return null
      const existing = findProjectByLocalPath(localPath, sourceProjects)
      const payload = {
        id: String(existing?.id || '').trim() || undefined,
        name: String(repo?.name || existing?.name || '').trim() || localPath.split('/').pop() || 'repo',
        repoUrl: String(existing?.repoUrl || '').trim(),
        localPath,
        defaultBranch: String(existing?.defaultBranch || 'main').trim() || 'main',
        keywords: Array.from(new Set([
          ...(Array.isArray(existing?.keywords) ? existing.keywords : []),
          String(repo?.name || '').trim()
        ].filter(Boolean))),
        jenkinsTargetId: String(existing?.jenkinsTargetId || '').trim() || undefined,
        notes: String(existing?.notes || '').trim() || 'Imported from workspace scan list'
      }
      return await invoke('saveProject', payload)
    }

    const addScannedRepo = async (repo) => {
      const repoPath = String(repo?.path || '').trim()
      if (!repoPath) return
      runningAction.value = `save-scanned:${repoPath}`
      errorText.value = ''
      try {
        const allProjects = await loadAllProjectsForDedup()
        const res = await saveRepoAsProject(repo, allProjects)
        setOutput(res)
        await loadProjects()
        statusText.value = `已加入项目: ${String(repo?.name || repoPath)}`
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const addAllScannedRepos = async () => {
      const repos = Array.isArray(scannedRepos.value) ? scannedRepos.value : []
      if (!repos.length) {
        errorText.value = '请先扫描仓库'
        return
      }
      runningAction.value = 'save-scanned:all'
      errorText.value = ''
      try {
        let allProjects = await loadAllProjectsForDedup()
        let added = 0
        let updated = 0
        for (const repo of repos) {
          const existing = findProjectByLocalPath(repo?.path, allProjects)
          const saved = await saveRepoAsProject(repo, allProjects)
          const savedProject = saved?.project
          if (savedProject && typeof savedProject === 'object') {
            const idx = allProjects.findIndex((item) => String(item?.id || '') === String(savedProject.id || ''))
            if (idx >= 0) allProjects.splice(idx, 1, savedProject)
            else allProjects.push(savedProject)
          }
          if (existing) updated += 1
          else added += 1
        }
        await loadProjects()
        statusText.value = `已同步扫描列表：新增 ${added}，更新 ${updated}`
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const importDevSettings = async () => {
      importingDev.value = true
      errorText.value = ''
      try {
        const ipc = window.electron?.ipcRenderer
        if (!ipc?.invoke) {
          throw new Error('当前环境不支持读取开发设置')
        }
        const devSettings = await ipc.invoke('settings:loadDev')
        if (!devSettings || typeof devSettings !== 'object') {
          throw new Error('未读取到开发设置，请先在开发设置里配置工作目录与 Jenkins')
        }
        const res = await invoke('importDevSettings', {
          devSettings,
          importGitlabConfig: true,
          scanWorkspace: true,
          maxDepth: 3,
          maxRepos: 300
        })
        hasTriedBootstrapAccount.value = false
        if (res?.workspace) {
          workspacePath.value = String(res.workspace)
        }
        setOutput(res)
        statusText.value = `已导入本机设置：项目 +${Number(res?.importedProjects || 0)}，Jenkins +${Number(res?.importedJenkinsTargets || 0)}，账号 +${Number(res?.importedJenkinsAccounts || 0)}，目录 +${Number(res?.importedDirectoryHintCount || 0)}`
        await refreshAll()
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        importingDev.value = false
      }
    }

    const runGit = async (action, projectId) => {
      const nextAction = String(action || gitForm.action || 'status')
      const nextProjectId = String(projectId || gitForm.projectId || selectedProjectId.value || '')
      if (!nextProjectId) {
        errorText.value = '请先选择项目'
        return
      }
      runningAction.value = `git:${nextAction}`
      errorText.value = ''
      try {
        const res = await invoke('runGit', {
          projectId: nextProjectId,
          action: nextAction,
          branch: String(gitForm.branch || '').trim() || undefined,
          remote: String(gitForm.remote || '').trim() || 'origin',
          timeoutMs: Number(gitForm.timeoutMs || 60000)
        })
        setOutput(res)
        statusText.value = `Git ${nextAction} 已执行`
        await loadProjects()
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const resolveDeployContext = () => {
      const accountId = String(deployForm.jenkinsAccountId || '').trim()
      if (!accountId) {
        throw new Error('未找到可用 Jenkins 账号，请先保存账号，或点击“导入本机设置”。')
      }
      const account = (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === accountId) || null
      if (!account) {
        throw new Error(`Jenkins 账号不存在: ${accountId}，请重新选择或重新导入`)
      }

      const parsed = parseJenkinsBuildUrl(deployForm.jobUrl)
      if (parsed) {
        const target = findDeployTargetForBaseUrl(parsed.baseUrl)
        const targetId = String(target?.id || '').trim()
        const sessionTemplateId = targetId
          ? String(target?.sessionTemplateId || '').trim()
          : inferSessionTemplateIdForBaseUrl(parsed.baseUrl)
        if (targetId) {
          deployForm.targetId = targetId
        }
        deployForm.jobName = parsed.jobName
        return {
          project: selectedDeployProject.value,
          target,
          account,
          targetId,
          jobName: parsed.jobName,
          baseUrl: parsed.baseUrl,
          accountId,
          sessionTemplateId
        }
      }

      const explicitTargetId = String(deployForm.targetId || '').trim()
      if (explicitTargetId) {
        const target = (jenkinsTargets.value || []).find((item) => String(item?.id || '') === explicitTargetId) || null
        if (!target) {
          throw new Error(`部署入口不存在: ${explicitTargetId}`)
        }
        const jobName = String(deployForm.jobName || target?.defaultJobName || '').trim()
        if (!jobName) {
          throw new Error('当前部署入口未配置默认 Job，请先补充 Job URL 或维护部署入口')
        }
        deployForm.jobName = jobName
        return {
          project: selectedDeployProject.value,
          target,
          account,
          targetId: explicitTargetId,
          jobName,
          baseUrl: String(target?.baseUrl || '').trim(),
          accountId,
          sessionTemplateId: String(target?.sessionTemplateId || '').trim()
        }
      }

      const projectId = String(deployProjectId.value || selectedProjectId.value || '').trim()
      if (!projectId) {
        throw new Error('请输入 Jenkins Job URL，或先选择一个部署入口')
      }
      const project = (projects.value || []).find((item) => String(item?.id || '') === projectId) || null
      if (!project) {
        throw new Error(`部署项目不存在: ${projectId}`)
      }
      const targetId = String(project?.jenkinsTargetId || '').trim()
      if (!targetId) {
        throw new Error('当前项目未绑定 Jenkins 目标，请先在项目设置里绑定后再部署')
      }
      const target = (jenkinsTargets.value || []).find((item) => String(item?.id || '') === targetId) || null
      if (!target) {
        throw new Error(`项目绑定的 Jenkins 目标不存在: ${targetId}`)
      }
      const jobName = String(target?.defaultJobName || '').trim()
      if (!jobName) {
        throw new Error('当前 Jenkins 目标未配置默认 Job 名称，请先维护 Jenkins 目标')
      }
      deployForm.targetId = targetId
      deployForm.jobName = jobName
      return { project, target, account, targetId, jobName, baseUrl: '', accountId, sessionTemplateId: String(target?.sessionTemplateId || '').trim() }
    }

    const buildCurrentDeployParams = () => {
      if (deployForm.paramMode === 'quick') {
        return {
          ENV_PROFILE: String(deployForm.envProfile || 'sit1'),
          IS_BUILD_ADMIN: String(deployForm.isBuildAdmin || '是'),
          IS_BUILD_MOBILE: String(deployForm.isBuildMobile || '是'),
          IS_GRAY: String(deployForm.isGray || '否')
        }
      }
      if (deployForm.paramMode === 'job') {
        if (!jobParameterDefinitions.value.length) {
          throw new Error('当前未加载 Job 参数，请先点击“读取 Job 参数”')
        }
        return buildJenkinsParamsFromDefinitions(jobParameterDefinitions.value, jobParameterValues)
      }
      return {}
    }

    const saveDeployProfileAction = async ({ saveAs = false } = {}) => {
      savingDeployProfile.value = true
      errorText.value = ''
      try {
        const profileName = String(deployProfileForm.name || '').trim()
        if (!profileName) {
          throw new Error('请输入部署配置名称')
        }
        const { project, target, targetId, jobName, baseUrl, accountId, sessionTemplateId } = resolveDeployContext()
        const parameterValues = buildCurrentDeployParams()
        if (deployForm.paramMode === 'job') {
          syncLoadedJobParamsText()
        } else {
          deployForm.paramsText = JSON.stringify(parameterValues, null, 2)
        }
        const payload = {
          id: saveAs ? undefined : (String(deployProfileForm.id || '').trim() || undefined),
          name: profileName,
          projectId: String(deployProfileForm.projectId || project?.id || '').trim() || undefined,
          jenkinsTargetId: String(targetId || '').trim() || undefined,
          jenkinsAccountId: accountId,
          sessionTemplateId: String(sessionTemplateId || target?.sessionTemplateId || '').trim() || undefined,
          baseUrl: String(baseUrl || target?.baseUrl || '').trim() || undefined,
          jobUrl: String(deployForm.jobUrl || buildJenkinsBuildUrl(baseUrl || target?.baseUrl, jobName) || '').trim(),
          jobName,
          paramMode: String(deployForm.paramMode || 'none'),
          parameterDefinitions: deployForm.paramMode === 'job' ? toPlainData(jobParameterDefinitions.value, []) : [],
          parameterValues: toPlainData(parameterValues, {}),
          timeoutMs: Number(deployForm.timeoutMs || FIXED_DEPLOY_TEMPLATE.timeoutMs),
          buildSelector: String(deployForm.buildSelector || FIXED_DEPLOY_TEMPLATE.buildSelector),
          notes: String(deployProfileForm.notes || '').trim(),
          setAsProjectDefault: Boolean(deployProfileForm.setAsProjectDefault)
        }
        const res = await invoke('saveDeployProfile', payload)
        setOutput(res)
        await Promise.all([loadDeployProfiles(), loadProjects()])
        if (res?.profile) {
          useDeployProfile(res.profile)
        }
        statusText.value = saveAs || !payload.id ? '部署配置已保存' : '部署配置已更新'
        deployEditorVisible.value = false
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        savingDeployProfile.value = false
      }
    }

    const deleteDeployProfileAction = async (profileId) => {
      const id = String(profileId || deployProfileForm.id || selectedDeployProfileId.value || '').trim()
      if (!id) return
      runningAction.value = `delete-deploy-profile:${id}`
      errorText.value = ''
      try {
        const res = await invoke('deleteDeployProfile', { profileId: id })
        setOutput(res)
        if (String(selectedDeployProfileId.value || '') === id) {
          resetDeployProfileForm()
        }
        await Promise.all([loadDeployProfiles(), loadProjects()])
        statusText.value = `部署配置已删除: ${id}`
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const triggerDeployProfileAction = async (profileId) => {
      const id = String(profileId || '').trim()
      if (!id) {
        errorText.value = '当前项目未绑定默认部署配置'
        return
      }
      runningAction.value = `deploy-profile:${id}`
      errorText.value = ''
      try {
        const profile = getDeployProfileById(id)
        if (!profile) {
          throw new Error(`部署配置不存在: ${id}`)
        }
        const res = await invoke('triggerDeployProfile', { profileId: id })
        setOutput(res)
        statusText.value = `已触发部署配置：${String(profile?.name || id)}`
        const target = (jenkinsTargets.value || []).find((item) => String(item?.id || '') === String(res?.targetId || profile?.jenkinsTargetId || ''))
        const account = (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(res?.accountId || profile?.jenkinsAccountId || ''))
        await openBuildTrack({
          title: String(profile?.name || id),
          profileName: String(profile?.name || id),
          targetName: String(target?.name || profile?.jenkinsTargetId || ''),
          accountName: String(account?.name || account?.username || res?.accountName || ''),
          targetId: String(res?.targetId || profile?.jenkinsTargetId || ''),
          baseUrl: String(res?.baseUrl || profile?.baseUrl || ''),
          sessionTemplateId: String(profile?.sessionTemplateId || target?.sessionTemplateId || ''),
          jenkinsAccountId: String(res?.accountId || profile?.jenkinsAccountId || ''),
          jobName: String(res?.jobName || profile?.jobName || ''),
          queueLocation: String(res?.queueLocation || '')
        })
        await Promise.all([loadJenkinsTargets(), loadDeployProfiles()])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const syncDeployProfileParamsAction = async (profileId) => {
      const id = String(profileId || deployProfileForm.id || selectedDeployProfileId.value || '').trim()
      if (!id) {
        errorText.value = '请先选择一个已保存的部署配置'
        return
      }
      runningAction.value = `sync-deploy-profile:${id}`
      errorText.value = ''
      try {
        const res = await invoke('syncDeployProfileParams', {
          profileId: id,
          timeoutMs: Number(deployForm.timeoutMs || FIXED_DEPLOY_TEMPLATE.timeoutMs)
        })
        setOutput(res)
        await Promise.all([loadDeployProfiles(), loadProjects()])
        if (res?.profile) {
          useDeployProfile(res.profile)
        }
        const invalidatedCount = Number(res?.invalidatedParameters?.length || 0)
        statusText.value = invalidatedCount > 0
          ? `已同步 Job 参数（${Number(res?.parameterCount || 0)}项，${invalidatedCount}项已回退默认值）`
          : `已同步 Job 参数（${Number(res?.parameterCount || 0)}项）`
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const buildQuickDeployParameterDefinitions = () => QUICK_DEPLOY_PARAMETER_DEFINITIONS.map((item) => ({
      ...item,
      choices: Array.isArray(item?.choices) ? item.choices.slice() : []
    }))

    const getDeployProfileParameterDefinitions = (profile) => {
      const mode = String(profile?.paramMode || 'none')
      if (mode === 'quick') {
        return buildQuickDeployParameterDefinitions()
      }
      if (mode === 'job') {
        return Array.isArray(profile?.parameterDefinitions) ? profile.parameterDefinitions : []
      }
      return []
    }

    const buildDeployProfileParameterValues = (profile, definitions = []) => ({
      ...(buildParamsTemplateFromDefinitions(definitions) || {}),
      ...((profile?.parameterValues && typeof profile.parameterValues === 'object') ? profile.parameterValues : {}),
      ...((profile?.lastOverrideValues && typeof profile.lastOverrideValues === 'object') ? profile.lastOverrideValues : {})
    })

    const openProjectDeployConfirm = (project, profile) => {
      const definitions = getDeployProfileParameterDefinitions(profile)
      const nextValues = buildDeployProfileParameterValues(profile, definitions)
      if (String(profile?.paramMode || 'none') === 'quick') {
        const projectId = String(project?.id || '').trim()
        const selectedEnv = String(projectQuickEnvSelections[projectId] || '').trim()
        if (selectedEnv) {
          nextValues.ENV_PROFILE = selectedEnv
        }
      }
      projectDeployConfirm.open = true
      projectDeployConfirm.projectId = String(project?.id || '')
      projectDeployConfirm.projectName = String(project?.name || project?.id || '')
      projectDeployConfirm.profileId = String(profile?.id || '')
      projectDeployConfirm.profileName = String(profile?.name || profile?.id || '')
      projectDeployConfirm.jobName = String(profile?.jobName || '')
      projectDeployConfirm.targetName = String(
        ((jenkinsTargets.value || []).find((item) => String(item?.id || '') === String(profile?.jenkinsTargetId || ''))?.name)
        || profile?.jenkinsTargetId
        || '-'
      )
      projectDeployConfirm.accountName = String(
        ((jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(profile?.jenkinsAccountId || ''))?.name)
        || ((jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(profile?.jenkinsAccountId || ''))?.username)
        || profile?.jenkinsAccountId
        || '默认账号'
      )
      projectDeployConfirm.paramMode = String(profile?.paramMode || 'none')
      projectDeployConfirm.lastSyncedAt = String(profile?.lastSyncedAt || '')
      projectDeployConfirm.lastOverrideAt = String(profile?.lastOverrideAt || '')
      projectDeployParameterDefinitions.value = definitions
      replaceProjectDeployParameterValues(nextValues)
    }

    const prepareProjectDeployAction = async (project, profileId) => {
      const nextProject = project || null
      const selectedProfile = getProjectSelectedDeployProfile(nextProject, profileId)
      if (!selectedProfile) {
        errorText.value = '当前项目未绑定可用的部署配置'
        return
      }
      const actionKey = `prepare-project-deploy:${String(selectedProfile?.id || '')}`
      runningAction.value = actionKey
      errorText.value = ''
      try {
        let profile = selectedProfile
        if (String(profile?.paramMode || 'none') === 'job' && !(Array.isArray(profile?.parameterDefinitions) && profile.parameterDefinitions.length > 0)) {
          const syncRes = await invoke('syncDeployProfileParams', {
            profileId: String(profile?.id || ''),
            timeoutMs: Number(profile?.timeoutMs || FIXED_DEPLOY_TEMPLATE.timeoutMs)
          })
          setOutput(syncRes)
          if (syncRes?.profile) {
            profile = syncRes.profile
          }
          await Promise.all([loadDeployProfiles(), loadProjects()])
        }
        openProjectDeployConfirm(nextProject, profile)
        statusText.value = `请确认部署：${String(nextProject?.name || nextProject?.id || '-')} -> ${String(profile?.name || profile?.id || '-')}`
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const updateProjectDeployParameterValue = (name, value) => {
      const key = String(name || '').trim()
      if (!key) return
      projectDeployParameterValues[key] = value
    }

    const confirmProjectDeployAction = async () => {
      const profileId = String(projectDeployConfirm.profileId || '').trim()
      if (!profileId) {
        errorText.value = '缺少部署配置'
        return
      }
      runningAction.value = `project-deploy-confirm:${profileId}`
      errorText.value = ''
      try {
        const parameterValues = projectDeployConfirm.paramMode === 'none'
          ? {}
          : buildJenkinsParamsFromDefinitions(projectDeployParameterDefinitions.value, projectDeployParameterValues)
        const res = await invoke('triggerDeployProfile', {
          profileId,
          parameterValues
        })
        setOutput(res)
        statusText.value = `已触发项目部署：${String(projectDeployConfirm.projectName || '-')} -> ${String(projectDeployConfirm.profileName || profileId)}`
        const profile = getDeployProfileById(profileId)
        const target = (jenkinsTargets.value || []).find((item) => String(item?.id || '') === String(res?.targetId || profile?.jenkinsTargetId || ''))
        const account = (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(res?.accountId || profile?.jenkinsAccountId || ''))
        await openBuildTrack({
          title: `${String(projectDeployConfirm.projectName || '-') } / ${String(projectDeployConfirm.profileName || profileId)}`,
          profileName: String(projectDeployConfirm.profileName || profileId),
          targetName: String(projectDeployConfirm.targetName || target?.name || ''),
          accountName: String(projectDeployConfirm.accountName || account?.name || account?.username || ''),
          targetId: String(res?.targetId || profile?.jenkinsTargetId || ''),
          baseUrl: String(res?.baseUrl || profile?.baseUrl || ''),
          sessionTemplateId: String(profile?.sessionTemplateId || target?.sessionTemplateId || ''),
          jenkinsAccountId: String(res?.accountId || profile?.jenkinsAccountId || ''),
          jobName: String(res?.jobName || profile?.jobName || ''),
          queueLocation: String(res?.queueLocation || '')
        })
        resetProjectDeployConfirm()
        await Promise.all([loadJenkinsTargets(), loadDeployProfiles()])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const openProjectDeploy = (project, profileId) => {
      const resolvedProfile = getProjectSelectedDeployProfile(project, profileId)
      deployProjectId.value = String(project?.id || '')
      if (resolvedProfile) {
        useDeployProfile(resolvedProfile)
      } else {
        resetDeployProfileForm()
        applySmartDefaults()
      }
      if (isProjectsPage && !isHubPage) {
        if (window?.location) {
          window.location.hash = '#/plugins/mywork/jenkins'
        }
        return
      }
      activeTab.value = 'jenkins'
    }

    const triggerDeploy = async () => {
      runningAction.value = 'jenkins-trigger'
      errorText.value = ''
      try {
        const { project, target, account, targetId, jobName, baseUrl, accountId, sessionTemplateId } = resolveDeployContext()
        const params = buildCurrentDeployParams()
        if (deployForm.paramMode === 'job') {
          syncLoadedJobParamsText()
        }
        const payload = {
          ...(targetId ? { targetId } : {}),
          ...(baseUrl ? { baseUrl } : {}),
          ...(sessionTemplateId ? { sessionTemplateId } : {}),
          jobName,
          jenkinsAccountId: accountId,
          params,
          timeoutMs: FIXED_DEPLOY_TEMPLATE.timeoutMs
        }
        const res = await invoke('triggerJenkinsBuild', payload)
        setOutput(res)
        statusText.value = targetId
          ? `Jenkins 部署已触发：${String(project?.name || project?.id || '-')} -> ${String(target?.name || targetId)}（账号:${String(account?.name || account?.username || accountId)}）`
          : `Jenkins 部署已触发：${String(jobName)}（账号:${String(account?.name || account?.username || accountId)}）`
        await openBuildTrack({
          title: String(project?.name || jobName || 'Jenkins 部署'),
          targetName: String(target?.name || targetId || ''),
          accountName: String(account?.name || account?.username || accountId || ''),
          targetId: String(res?.targetId || targetId || ''),
          baseUrl: String(res?.baseUrl || baseUrl || ''),
          sessionTemplateId: String(sessionTemplateId || ''),
          jenkinsAccountId: String(accountId || ''),
          jobName: String(res?.jobName || jobName || ''),
          queueLocation: String(res?.queueLocation || '')
        })
        await loadJenkinsTargets()
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const queryBuild = async () => {
      runningAction.value = 'jenkins-query'
      errorText.value = ''
      try {
        const { targetId, jobName, baseUrl, accountId, sessionTemplateId } = resolveDeployContext()
        const res = await invoke('getJenkinsBuild', {
          ...(targetId ? { targetId } : {}),
          ...(baseUrl ? { baseUrl } : {}),
          ...(sessionTemplateId ? { sessionTemplateId } : {}),
          jobName,
          jenkinsAccountId: accountId,
          buildSelector: FIXED_DEPLOY_TEMPLATE.buildSelector,
          timeoutMs: FIXED_DEPLOY_TEMPLATE.timeoutMs
        })
        setOutput(res)
        statusText.value = '已获取 Jenkins 构建状态'
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const describeJenkinsJob = async () => {
      runningAction.value = 'jenkins-describe'
      errorText.value = ''
      try {
        const { targetId, jobName, baseUrl, accountId, sessionTemplateId } = resolveDeployContext()
        const res = await invoke('describeJenkinsJob', {
          ...(targetId ? { targetId } : {}),
          ...(baseUrl ? { baseUrl } : {}),
          ...(sessionTemplateId ? { sessionTemplateId } : {}),
          jobName,
          jenkinsAccountId: accountId,
          timeoutMs: FIXED_DEPLOY_TEMPLATE.timeoutMs
        })
        setOutput(res)
        const definitions = applyJobParameterDefinitions(res?.parameters)
        const template = buildParamsTemplateFromDefinitions(definitions)
        if (template && Object.keys(template).length > 0) {
          deployForm.paramMode = 'job'
          syncLoadedJobParamsText()
          deployParamPreset.value = '__custom__'
          statusText.value = `已加载 Job 参数定义（${Number(res?.parameterCount || Object.keys(template).length)}项）`
        } else {
          clearLoadedJobParameters({ resetMode: true })
          statusText.value = '已读取 Job 信息（未配置参数）'
        }
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const optionInputModes = Vue.reactive({})
    const optionInputAutoDefaults = Vue.reactive({})
    const normalizeOptionItems = (options = []) => {
      const seen = new Set()
      const list = []
      ;(Array.isArray(options) ? options : []).forEach((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const rawValue = String(item.value == null ? '' : item.value).trim()
          if (!rawValue || seen.has(rawValue)) return
          seen.add(rawValue)
          list.push({
            value: rawValue,
            label: String(item.label == null ? rawValue : item.label).trim() || rawValue
          })
          return
        }
        const rawValue = String(item == null ? '' : item).trim()
        if (!rawValue || seen.has(rawValue)) return
        seen.add(rawValue)
        list.push({ value: rawValue, label: rawValue })
      })
      return list
    }
    const optionInput = (key, value, onInput, options = [], attrs = {}) => {
      const items = normalizeOptionItems(options)
      const values = items.map((item) => item.value)
      const currentValue = String(value == null ? '' : value)
      const hasCurrentInOptions = currentValue ? values.includes(currentValue) : false
      const manualToken = '__manual__'
      const placeholder = String(attrs?.placeholder || '').trim()
      const explicitDefaultValue = String(attrs?.defaultValue == null ? '' : attrs.defaultValue).trim()
      const enableSelectFirstDefault = Boolean(attrs?.selectFirstByDefault)
      const defaultValue = explicitDefaultValue && values.includes(explicitDefaultValue)
        ? explicitDefaultValue
        : (enableSelectFirstDefault ? String(values[0] || '') : '')
      const preferManual = Boolean(optionInputModes[key])
      const manualMode = preferManual || !values.length || (Boolean(currentValue) && !hasCurrentInOptions)
      const effectiveValue = manualMode ? currentValue : (currentValue || defaultValue)
      const selectValue = manualMode ? manualToken : effectiveValue

      if (currentValue) {
        optionInputAutoDefaults[key] = ''
      } else if (!manualMode && defaultValue && optionInputAutoDefaults[key] !== defaultValue) {
        optionInputAutoDefaults[key] = defaultValue
        Promise.resolve().then(() => onInput(defaultValue))
      }

      const onSelectChange = (event) => {
        const nextValue = String(event?.target?.value || '')
        if (nextValue === manualToken) {
          optionInputModes[key] = true
          return
        }
        optionInputModes[key] = false
        onInput(nextValue)
      }

      const inputAttrs = { ...attrs }
      delete inputAttrs.placeholder
      delete inputAttrs.defaultValue
      delete inputAttrs.selectFirstByDefault

      return Vue.h('div', { class: 'option-input' }, [
        Vue.h('select', {
          class: 'select',
          value: selectValue,
          onChange: onSelectChange
        }, [
          Vue.h('option', { value: '' }, placeholder ? `请选择（${placeholder}）` : '请选择'),
          ...items.map((item) => Vue.h('option', { value: item.value }, item.value === defaultValue ? `${item.label}（默认）` : item.label)),
          Vue.h('option', { value: manualToken }, '手动输入...')
        ]),
        manualMode
          ? Vue.h('input', {
            class: 'input',
            value: currentValue,
            placeholder: placeholder || '请输入',
            onInput: (event) => onInput(event?.target?.value || ''),
            ...inputAttrs
          })
          : null
      ])
    }

    const projectNameOptions = Vue.computed(() => collectOptionValues((projects.value || []).map((item) => item?.name)))
    const projectPathOptions = Vue.computed(() => collectOptionValues(
      (projects.value || []).map((item) => item?.localPath),
      (scannedRepos.value || []).map((item) => item?.path)
    ))
    const repoUrlOptions = Vue.computed(() => collectOptionValues((projects.value || []).map((item) => item?.repoUrl)))
    const projectBranchOptions = Vue.computed(() => collectOptionValues(
      ['main', 'master', 'develop', 'release'],
      (projects.value || []).map((item) => item?.defaultBranch)
    ))

    const profileByTemplateId = Vue.computed(() => {
      const map = new Map()
      ;(sessionProfiles.value || [])
        .slice()
        .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
        .forEach((item) => {
          const templateId = String(item?.defaultTemplateId || '')
          if (!templateId || map.has(templateId)) return
          map.set(templateId, item)
        })
      return map
    })
    const templateById = Vue.computed(() => {
      const map = new Map()
      ;(sessionTemplates.value || []).forEach((item) => {
        const id = String(item?.id || '')
        if (!id) return
        map.set(id, item)
      })
      return map
    })

    const targetNameOptions = Vue.computed(() => collectOptionValues((jenkinsTargets.value || []).map((item) => item?.name)))
    const targetJobOptions = Vue.computed(() => collectOptionValues((jenkinsTargets.value || []).map((item) => item?.defaultJobName)))
    const targetSessionTemplateIdValues = Vue.computed(() => collectOptionValues(
      (sessionTemplates.value || []).map((item) => item?.id),
      (jenkinsTargets.value || []).map((item) => item?.sessionTemplateId)
    ))
    const targetSessionTemplateOptions = Vue.computed(() => (
      targetSessionTemplateIdValues.value.map((templateId) => {
        const template = templateById.value.get(String(templateId || ''))
        const profile = profileByTemplateId.value.get(String(templateId || ''))
        const labelParts = [
          String(template?.name || templateId || '-'),
          `ID: ${String(templateId || '-')}`
        ]
        if (profile?.name) labelParts.push(`凭据: ${profile.name}`)
        return {
          value: String(templateId || ''),
          label: labelParts.join(' · ')
        }
      }).filter((item) => item.value)
    ))
    const projectJenkinsTargetOptions = Vue.computed(() => (
      (jenkinsTargets.value || []).map((item) => ({
        value: String(item?.id || ''),
        label: `${String(item?.name || item?.id || '-')} · ${String(item?.defaultJobName || '-')}`
      })).filter((item) => item.value)
    ))
    const gitProjectIdOptions = Vue.computed(() => (
      (projects.value || []).map((item) => ({
        value: String(item?.id || ''),
        label: `${String(item?.name || item?.id || '-')} · ${String(item?.defaultBranch || 'main')}`
      })).filter((item) => item.value)
    ))
    const deployProjectOptions = Vue.computed(() => (
      (projects.value || []).map((item) => {
        const targetId = String(item?.jenkinsTargetId || '').trim()
        const target = (jenkinsTargets.value || []).find((row) => String(row?.id || '') === targetId)
        return {
          value: String(item?.id || ''),
          label: `${String(item?.name || item?.id || '-')} · ${String(item?.defaultBranch || 'main')} · ${target ? `目标:${String(target?.name || target?.id || '-')}` : '未绑定Jenkins'}`
        }
      }).filter((item) => item.value)
    ))
    const deployProfileOptions = Vue.computed(() => (
      (deployProfiles.value || []).map((item) => {
        const project = (projects.value || []).find((row) => String(row?.id || '') === String(item?.projectId || ''))
        return {
          value: String(item?.id || ''),
          label: `${String(item?.name || item?.id || '-')} · ${String(item?.jobName || '-')} · ${project ? `项目:${String(project?.name || project?.id || '-')}` : '未绑定项目'}`
        }
      }).filter((item) => item.value)
    ))
    const filteredDeployProfiles = Vue.computed(() => {
      const query = String(deployProfileSearch.value || '').trim().toLowerCase()
      if (!query) return deployProfiles.value || []
      return (deployProfiles.value || []).filter((item) => {
        const fields = [
          item?.name,
          item?.jobName,
          item?.jobUrl,
          item?.baseUrl
        ].map((value) => String(value || '').trim().toLowerCase())
        return fields.some((value) => value.includes(query))
      })
    })
    const filteredDeployProfileOptions = Vue.computed(() => (
      (filteredDeployProfiles.value || []).map((item) => {
        const project = (projects.value || []).find((row) => String(row?.id || '') === String(item?.projectId || ''))
        return {
          value: String(item?.id || ''),
          label: `${String(item?.name || item?.id || '-')} · ${String(item?.jobName || '-')} · ${project ? `项目:${String(project?.name || project?.id || '-')}` : '未绑定项目'}`
        }
      }).filter((item) => item.value)
    ))
    const projectDeployProfileOptions = Vue.computed(() => (
      (deployProfiles.value || []).map((item) => ({
        value: String(item?.id || ''),
        label: `${String(item?.name || item?.id || '-')} · ${String(item?.jobName || '-')} ${String(item?.projectId || '') === String(projectForm.id || '') ? '· 当前项目' : ''}`.trim()
      })).filter((item) => item.value)
    ))
    const deployAccountOptions = Vue.computed(() => (
      (jenkinsAccounts.value || []).map((item) => ({
        value: String(item?.id || ''),
        label: `${String(item?.name || item?.username || item?.id || '-')} · ${String(item?.username || '-')} ${item?.isDefault ? '· 默认' : ''}`.trim()
      })).filter((item) => item.value)
    ))
    const selectedDeployAccount = Vue.computed(() => {
      const accountId = String(deployForm.jenkinsAccountId || '').trim()
      if (!accountId) return null
      return (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === accountId) || null
    })
    const selectedDeployProject = Vue.computed(() => {
      const projectId = String(deployProjectId.value || selectedProjectId.value || '').trim()
      if (!projectId) return null
      return (projects.value || []).find((item) => String(item?.id || '') === projectId) || null
    })
    const selectedDeployProfile = Vue.computed(() => {
      const profileId = String(selectedDeployProfileId.value || deployProfileForm.id || '').trim()
      if (!profileId) return null
      return (deployProfiles.value || []).find((item) => String(item?.id || '') === profileId) || null
    })
    const selectedSessionTemplate = Vue.computed(() => templateById.value.get(String(targetForm.sessionTemplateId || '')) || null)
    const selectedSessionProfile = Vue.computed(() => profileByTemplateId.value.get(String(targetForm.sessionTemplateId || '')) || null)
    const targetDerivedBaseUrl = Vue.computed(() => deriveJenkinsBaseUrlFromLoginUrl(selectedSessionProfile.value?.loginUrl || selectedSessionProfile.value?.verify?.url || ''))
    const selectedDeployTarget = Vue.computed(() => {
      const targetId = String(deployForm.targetId || selectedDeployProject.value?.jenkinsTargetId || selectedTargetId.value || '')
      if (!targetId) return null
      return (jenkinsTargets.value || []).find((item) => String(item?.id || '') === targetId) || null
    })
    const selectedDeployTargetTemplate = Vue.computed(() => templateById.value.get(String(selectedDeployTarget.value?.sessionTemplateId || '')) || null)
    const selectedDeployTargetProfile = Vue.computed(() => profileByTemplateId.value.get(String(selectedDeployTarget.value?.sessionTemplateId || '')) || null)
    const deployTargetSummaryItems = Vue.computed(() => {
      if (!selectedDeployTarget.value) return []
      return [
        `Jenkins 地址: ${String(selectedDeployTarget.value?.baseUrl || '-')}`,
        `默认 Job: ${String(selectedDeployTarget.value?.defaultJobName || '-')}`,
        `登录方案: ${String(selectedDeployTargetTemplate.value?.name || selectedDeployTarget.value?.sessionTemplateId || '-')}`,
        `登录状态: ${String(selectedDeployTargetProfile.value?.name || '未匹配')}`
      ]
    })
    const heroCards = Vue.computed(() => ([
      {
        label: '项目',
        value: String(projects.value.length),
        detail: selectedDeployProject.value ? `当前: ${String(selectedDeployProject.value?.name || selectedDeployProject.value?.id || '-')}` : '可从工作区扫描导入'
      },
      {
        label: '部署配置',
        value: String(deployProfiles.value.length),
        detail: selectedDeployProfile.value ? `当前: ${String(selectedDeployProfile.value?.name || selectedDeployProfile.value?.id || '-')}` : '保存后可复用参数与账号'
      },
      {
        label: 'Jenkins 目标',
        value: String(jenkinsTargets.value.length),
        detail: selectedDeployTarget.value ? `${String(selectedDeployTarget.value?.name || '-')}` : '维护主机与默认 Job'
      },
      {
        label: '默认账号',
        value: String(jenkinsAccounts.value.length),
        detail: selectedDeployAccount.value
          ? `${String(selectedDeployAccount.value?.name || selectedDeployAccount.value?.username || '-')}`
          : '未选择账号'
      }
    ]))
    const heroSpotlight = Vue.computed(() => {
      if (activeTab.value === 'projects') {
        const project = selectedDeployProject.value || (projects.value || [])[0] || null
        const profile = project ? getProjectSelectedDeployProfile(project) : null
        const envChoices = getQuickDeployEnvChoices(profile)
        const projectId = String(project?.id || '').trim()
        const nextEnv = projectId ? String(projectQuickEnvSelections[projectId] || '') : ''
        return {
          eyebrow: '当前项目',
          title: project ? String(project?.name || project?.id || '-') : '还没有项目上下文',
          body: project
            ? `${String(project?.localPath || '未记录路径')} · 默认分支 ${String(project?.defaultBranch || 'main')}`
            : '先导入本机设置或扫描工作区，把 Git 仓库整理成项目。',
          meta: [
            profile ? `部署配置 ${String(profile?.name || profile?.id || '-')}` : '尚未绑定部署配置',
            envChoices.length && nextEnv ? `快速环境 ${nextEnv}` : `Git ${String(project?.lastGitAction || '未执行')}`
          ]
        }
      }
      const target = selectedDeployTarget.value || (jenkinsTargets.value || [])[0] || null
      const profile = selectedDeployProfile.value
      return {
        eyebrow: '当前部署',
        title: target ? String(target?.name || target?.id || '-') : '准备 Jenkins 交付上下文',
        body: target
          ? `${String(target?.baseUrl || '未记录地址')} · 默认 Job ${String(target?.defaultJobName || '-')}`
          : '直接粘贴 Job URL 也能部署；保存入口后可以让多个项目复用同一套 Jenkins 设置。',
        meta: [
          profile ? `部署配置 ${String(profile?.name || profile?.id || '-')}` : '可先从 Job URL 临时部署',
          selectedDeployAccount.value
            ? `账号 ${String(selectedDeployAccount.value?.name || selectedDeployAccount.value?.username || '-')}`
            : '账号未就绪'
        ]
      }
    })
    const findDeployTargetForBaseUrl = (baseUrl) => {
      const normalized = normalizeBaseUrl(baseUrl)
      if (!normalized) return null
      const preferred = selectedDeployTarget.value
      if (preferred && normalizeBaseUrl(preferred?.baseUrl) === normalized) {
        return preferred
      }
      const matched = (jenkinsTargets.value || []).find((item) => normalizeBaseUrl(item?.baseUrl) === normalized)
      if (matched) return matched
      if (preferred?.sessionTemplateId) return preferred
      return (jenkinsTargets.value || []).find((item) => String(item?.sessionTemplateId || '').trim()) || null
    }
    const inferSessionTemplateIdForBaseUrl = (baseUrl) => {
      const matchedTarget = findDeployTargetForBaseUrl(baseUrl)
      if (matchedTarget?.sessionTemplateId) {
        return String(matchedTarget.sessionTemplateId || '').trim()
      }

      const exactJenkinsTemplate = (sessionTemplates.value || []).find((item) => {
        const id = String(item?.id || '').trim().toLowerCase()
        const name = String(item?.name || '').trim().toLowerCase()
        return id === 'jenkins' || name === 'jenkins'
      })
      if (exactJenkinsTemplate?.id) {
        return String(exactJenkinsTemplate.id || '').trim()
      }

      const normalized = normalizeBaseUrl(baseUrl)
      const matchedTemplate = (sessionTemplates.value || []).find((item) => {
        const preview = parseUrlSafe(item?.previewUrl || '')
        if (!preview) return false
        return normalizeBaseUrl(preview.origin) === normalized
          || normalizeBaseUrl(`${preview.origin}${preview.pathname || ''}`).startsWith(`${normalized}/`)
      })
      return String(matchedTemplate?.id || '').trim()
    }
    const deployDefaultJobName = Vue.computed(() => String(selectedDeployTarget.value?.defaultJobName || ''))
    const getDeployProfilesForProject = (projectId) => {
      const id = String(projectId || '').trim()
      if (!id) return []
      return (deployProfiles.value || []).filter((item) => String(item?.projectId || '') === id)
    }
    const getDeployProfileById = (profileId) => {
      const id = String(profileId || '').trim()
      if (!id) return null
      return (deployProfiles.value || []).find((item) => String(item?.id || '') === id) || null
    }
    const resolveProjectDeployProfile = (project) => {
      const defaultProfileId = String(project?.defaultDeployProfileId || '').trim()
      if (defaultProfileId) {
        return getDeployProfileById(defaultProfileId)
      }
      const matches = getDeployProfilesForProject(project?.id)
      return matches.length === 1 ? matches[0] : null
    }
    const getProjectSelectedDeployProfile = (project, profileId) => {
      const projectId = String(project?.id || '').trim()
      if (!projectId) return null
      const matches = getDeployProfilesForProject(projectId)
      if (!matches.length) return null
      const preferredId = String(profileId || projectDeploySelections[projectId] || '').trim()
      if (preferredId) {
        const preferred = matches.find((item) => String(item?.id || '') === preferredId)
        if (preferred) return preferred
      }
      return resolveProjectDeployProfile(project) || matches[0] || null
    }
    const syncProjectDeploySelections = () => {
      const activeProjectIds = new Set((projects.value || []).map((item) => String(item?.id || '')).filter(Boolean))
      Object.keys(projectDeploySelections).forEach((projectId) => {
        if (!activeProjectIds.has(projectId)) {
          delete projectDeploySelections[projectId]
        }
      })

      ;(projects.value || []).forEach((project) => {
        const projectId = String(project?.id || '').trim()
        if (!projectId) return
        const matches = getDeployProfilesForProject(projectId)
        if (!matches.length) {
          delete projectDeploySelections[projectId]
          return
        }
        const currentId = String(projectDeploySelections[projectId] || '').trim()
        if (currentId && matches.some((item) => String(item?.id || '') === currentId)) {
          return
        }
        const fallback = resolveProjectDeployProfile(project) || matches[0] || null
        projectDeploySelections[projectId] = String(fallback?.id || '')
      })
    }
    const getQuickDeployEnvDefinition = (profile) => {
      const definitions = getDeployProfileParameterDefinitions(profile)
      return definitions.find((item) => String(item?.name || '').trim() === 'ENV_PROFILE') || null
    }
    const getQuickDeployEnvChoices = (profile) => normalizeJenkinsParameterChoices(getQuickDeployEnvDefinition(profile)?.choices)
    const syncProjectQuickEnvSelections = () => {
      const activeProjectIds = new Set((projects.value || []).map((item) => String(item?.id || '')).filter(Boolean))
      Object.keys(projectQuickEnvSelections).forEach((projectId) => {
        if (!activeProjectIds.has(projectId)) {
          delete projectQuickEnvSelections[projectId]
        }
      })

      ;(projects.value || []).forEach((project) => {
        const projectId = String(project?.id || '').trim()
        if (!projectId) return
        const profile = getProjectSelectedDeployProfile(project)
        const envChoices = getQuickDeployEnvChoices(profile)
        if (!envChoices.length) {
          delete projectQuickEnvSelections[projectId]
          return
        }
        const profileValues = buildDeployProfileParameterValues(profile, getDeployProfileParameterDefinitions(profile))
        const fallbackValue = String(profileValues.ENV_PROFILE || envChoices[0] || '')
        const currentValue = String(projectQuickEnvSelections[projectId] || '').trim()
        if (currentValue && envChoices.includes(currentValue)) return
        projectQuickEnvSelections[projectId] = fallbackValue
      })
    }
    const deployBranchPreset = Vue.computed(() => {
      const projectId = String(deployProjectId.value || selectedProjectId.value || gitForm.projectId || '')
      const matched = (projects.value || []).find((item) => String(item?.id || '') === projectId)
      return String(matched?.defaultBranch || 'main')
    })
    const deployParamPreset = Vue.ref('{}')
    const deployParamPresetOptions = Vue.computed(() => ([
      { value: '__custom__', label: '手动输入' },
      { value: '{}', label: '空参数（默认）' },
      { value: '{"env":"test"}', label: '测试环境' },
      { value: '{"env":"staging"}', label: '预发环境' },
      { value: '{"env":"prod"}', label: '生产环境' },
      { value: `{"branch":"${deployBranchPreset.value}"}`, label: `按当前分支 (${deployBranchPreset.value})` }
    ]))
    const applyDeployParamPreset = (value) => {
      const next = String(value || '').trim() || '__custom__'
      deployParamPreset.value = next
      if (next === '__custom__') return
      deployForm.paramsText = next
    }
    const hasLoadedJobParameters = Vue.computed(() => Number(jobParameterDefinitions.value?.length || 0) > 0)
    const setDeployParamMode = (value) => {
      const next = String(value || 'none')
      if (next === 'job' && !hasLoadedJobParameters.value) {
        deployForm.paramMode = 'none'
        statusText.value = '请先点击“读取 Job 参数”'
        return
      }
      deployForm.paramMode = next
      if (next === 'job') {
        syncLoadedJobParamsText()
      }
    }
    const updateJobParameterValue = (name, value) => {
      const key = String(name || '').trim()
      if (!key) return
      jobParameterValues[key] = value
      syncLoadedJobParamsText()
    }
    const renderParameterField = (parameter, valueMap, onUpdate) => {
      const name = String(parameter?.name || '').trim()
      if (!name) return null
      const type = String(parameter?.type || '').toLowerCase()
      const description = String(parameter?.description || '').trim()
      const choices = normalizeJenkinsParameterChoices(parameter?.choices)
      const currentValue = Object.prototype.hasOwnProperty.call(valueMap, name)
        ? valueMap[name]
        : getJenkinsParameterDefaultValue(parameter)
      const isLongText = type.includes('text') && !type.includes('password')
      let control = null

      if (choices.length > 0) {
        control = Vue.h('select', {
          class: 'select',
          value: String(currentValue == null ? '' : currentValue),
          onChange: (e) => { onUpdate(name, e?.target?.value || '') }
        }, choices.map((choice) => Vue.h('option', { value: choice }, choice)))
      } else if (type.includes('boolean')) {
        control = Vue.h('select', {
          class: 'select',
          value: normalizeJenkinsBooleanValue(currentValue) ? 'true' : 'false',
          onChange: (e) => { onUpdate(name, (e?.target?.value || 'false') === 'true') }
        }, [
          Vue.h('option', { value: 'true' }, 'true'),
          Vue.h('option', { value: 'false' }, 'false')
        ])
      } else if (isLongText) {
        control = Vue.h('textarea', {
          class: 'textarea',
          value: String(currentValue == null ? '' : currentValue),
          onInput: (e) => { onUpdate(name, e?.target?.value || '') },
          placeholder: description || `请输入 ${name}`
        })
      } else {
        control = Vue.h('input', {
          class: 'input',
          type: type.includes('password') ? 'password' : 'text',
          value: String(currentValue == null ? '' : currentValue),
          onInput: (e) => { onUpdate(name, e?.target?.value || '') },
          placeholder: description || `请输入 ${name}`
        })
      }

      return Vue.h('div', { class: `field${isLongText ? ' full' : ''}` }, [
        Vue.h('label', {}, name),
        control,
        description ? Vue.h('div', { class: 'hint' }, description) : null
      ])
    }
    const renderJobParameterField = (parameter) => renderParameterField(parameter, jobParameterValues, updateJobParameterValue)
    const renderProjectDeployParameterField = (parameter) => renderParameterField(parameter, projectDeployParameterValues, updateProjectDeployParameterValue)
    const workspaceScanOptions = Vue.computed(() => collectOptionValues(
      workspacePath.value,
      workspaceHints.value,
      requirementsHints.value,
      commonDirectoryHints.value,
      (projects.value || []).map((item) => item?.localPath && String(item.localPath).replace(/\\/g, '/').split('/').slice(0, -1).join('/'))
    ))
    const scannedReposVisible = Vue.computed(() => (Array.isArray(scannedRepos.value) ? scannedRepos.value.slice(0, 160) : []))
    const scannedReposTruncated = Vue.computed(() => Number(scannedRepos.value?.length || 0) > Number(scannedReposVisible.value?.length || 0))

    const applySmartDefaults = () => {
      if (!String(targetForm.sessionTemplateId || '').trim()) {
        const fallbackTemplateId = String(targetSessionTemplateIdValues.value[0] || '').trim()
        if (fallbackTemplateId) {
          targetForm.sessionTemplateId = fallbackTemplateId
        }
      }

      if (!String(deployProjectId.value || '').trim()) {
        const fallbackProjectId = String(selectedProjectId.value || (projects.value[0]?.id || '')).trim()
        if (fallbackProjectId) {
          deployProjectId.value = fallbackProjectId
        }
      }

      if (!String(deployProfileForm.projectId || '').trim()) {
        deployProfileForm.projectId = String(deployProjectId.value || selectedProjectId.value || '').trim()
      }

      if (!String(deployForm.jenkinsAccountId || '').trim()) {
        const fallbackAccountId = String(
          (jenkinsAccounts.value.find((item) => Boolean(item?.isDefault))?.id)
          || jenkinsAccounts.value[0]?.id
          || ''
        ).trim()
        if (fallbackAccountId) {
          deployForm.jenkinsAccountId = fallbackAccountId
        }
      }

      const boundTargetId = String(selectedDeployProject.value?.jenkinsTargetId || '').trim()
      if (boundTargetId) {
        deployForm.targetId = boundTargetId
      }

      const fallbackJobName = String(deployDefaultJobName.value || '').trim()
      if (fallbackJobName) {
        deployForm.jobName = fallbackJobName
      }

      if (!String(deployForm.jobUrl || '').trim()) {
        const targetBaseUrl = String(selectedDeployTarget.value?.baseUrl || '').trim()
        if (targetBaseUrl && fallbackJobName) {
          deployForm.jobUrl = buildJenkinsBuildUrl(targetBaseUrl, fallbackJobName)
        } else {
          deployForm.jobUrl = EXAMPLE_JOB_BUILD_URL
        }
      }

      if (!String(deployForm.paramsText || '').trim()) {
        deployForm.paramsText = '{}'
      }
      deployForm.timeoutMs = FIXED_DEPLOY_TEMPLATE.timeoutMs
      deployForm.buildSelector = FIXED_DEPLOY_TEMPLATE.buildSelector

      if (!String(projectForm.defaultBranch || '').trim()) {
        projectForm.defaultBranch = 'main'
      }
      if (!String(gitForm.remote || '').trim()) {
        gitForm.remote = 'origin'
      }
    }

    Vue.watch(selectedProjectId, (value) => {
      gitForm.projectId = String(value || '')
      if (!String(deployProjectId.value || '').trim()) {
        deployProjectId.value = String(value || '')
      }
      if (!String(deployProfileForm.projectId || '').trim()) {
        deployProfileForm.projectId = String(value || '')
      }
    })

    Vue.watch(selectedTargetId, (value) => {
      deployForm.targetId = String(value || '')
    })

    Vue.watch(() => deployForm.targetId, () => {
      const fallbackJob = String(deployDefaultJobName.value || '').trim()
      if (!fallbackJob) return
      deployForm.jobName = fallbackJob
    })

    Vue.watch(deployProjectId, () => {
      const boundTargetId = String(selectedDeployProject.value?.jenkinsTargetId || '').trim()
      if (boundTargetId) {
        deployForm.targetId = boundTargetId
      }
      if (!String(deployProfileForm.projectId || '').trim()) {
        deployProfileForm.projectId = String(deployProjectId.value || '')
      }
      const fallbackJob = String(deployDefaultJobName.value || '').trim()
      if (fallbackJob) {
        deployForm.jobName = fallbackJob
      }
    })

    Vue.watch(jenkinsAccounts, () => {
      const currentAccountId = String(deployForm.jenkinsAccountId || '').trim()
      const hasCurrent = currentAccountId
        ? (jenkinsAccounts.value || []).some((item) => String(item?.id || '') === currentAccountId)
        : false
      if (!currentAccountId || !hasCurrent) {
        const fallbackAccountId = String(
          (jenkinsAccounts.value.find((item) => Boolean(item?.isDefault))?.id)
          || jenkinsAccounts.value[0]?.id
          || ''
        ).trim()
        if (fallbackAccountId) {
          deployForm.jenkinsAccountId = fallbackAccountId
        }
      }
    })

    Vue.watch(() => targetForm.sessionTemplateId, (value) => {
      const templateId = String(value || '')
      if (!templateId) return
      const template = templateById.value.get(templateId)
      if (!String(targetForm.name || '').trim()) {
        targetForm.name = String(template?.name || templateId)
      }
    })

    Vue.watch(targetSessionTemplateIdValues, () => {
      if (String(targetForm.sessionTemplateId || '').trim()) return
      const fallbackTemplateId = String(targetSessionTemplateIdValues.value[0] || '').trim()
      if (!fallbackTemplateId) return
      targetForm.sessionTemplateId = fallbackTemplateId
    })

    Vue.watch(() => deployForm.paramsText, (value) => {
      const text = String(value || '').trim()
      const matched = deployParamPresetOptions.value.find((item) => String(item?.value || '') === text)
      deployParamPreset.value = matched ? String(matched.value || '__custom__') : '__custom__'
    })

    Vue.watch(
      () => {
        const parsed = parseJenkinsBuildUrl(deployForm.jobUrl)
        if (parsed?.jobName) {
          return `url:${normalizeBaseUrl(parsed.baseUrl)}::${String(parsed.jobName || '').trim()}`
        }
        return `target:${String(deployForm.targetId || '').trim()}::${String(deployForm.jobName || '').trim()}`
      },
      (value, oldValue) => {
        if (!oldValue || value === oldValue || !hasLoadedJobParameters.value) return
        clearLoadedJobParameters({ resetMode: true })
        statusText.value = 'Job 已变更，请重新读取参数'
      }
    )

    Vue.watch(activeTab, (value) => {
      if (value !== 'jenkins') return
      Promise.all([loadSessionContextOptions(), loadJenkinsAccounts(), loadDeployProfiles()])
        .then(() => { applySmartDefaults() })
        .catch(() => {})
    })

    Vue.watch(deployProfiles, () => {
      syncProjectDeploySelections()
      syncProjectQuickEnvSelections()
      const currentId = String(selectedDeployProfileId.value || deployProfileForm.id || '').trim()
      if (projectDeployConfirm.open && !getDeployProfileById(projectDeployConfirm.profileId)) {
        resetProjectDeployConfirm()
      }
      if (!currentId) return
      const next = getDeployProfileById(currentId)
      if (next) return
      resetDeployProfileForm()
    })

    Vue.watch(projects, () => {
      syncProjectDeploySelections()
      syncProjectQuickEnvSelections()
      if (!projectDeployConfirm.open) return
      const exists = (projects.value || []).some((item) => String(item?.id || '') === String(projectDeployConfirm.projectId || ''))
      if (!exists) {
        resetProjectDeployConfirm()
      }
    })

    const isRowActionMenuOpen = (key) => rowActionMenuState.key === String(key || '').trim()

    const openRowActionMenu = (key, event, minWidth = 196) => {
      const normalizedKey = String(key || '').trim()
      const trigger = event?.currentTarget
      if (!normalizedKey || !trigger?.getBoundingClientRect) return
      const rect = trigger.getBoundingClientRect()
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1280
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800
      const estimatedMenuHeight = 240
      const resolvedWidth = Math.max(minWidth, Math.round(rect.width + 92))
      rowActionMenuState.key = normalizedKey
      rowActionMenuState.minWidth = resolvedWidth
      rowActionMenuState.left = Math.min(
        Math.max(12, rect.right - resolvedWidth),
        Math.max(12, viewportWidth - resolvedWidth - 12)
      )
      rowActionMenuState.top = rect.bottom + estimatedMenuHeight <= viewportHeight - 12
        ? Math.max(12, rect.bottom + 8)
        : Math.max(12, rect.top - estimatedMenuHeight - 8)
    }

    const closeRowActionMenu = (key = '') => {
      const normalizedKey = String(key || '').trim()
      if (!normalizedKey || rowActionMenuState.key === normalizedKey) {
        rowActionMenuState.key = ''
      }
    }

    const toggleRowActionMenu = (key, event, minWidth = 196) => {
      const normalizedKey = String(key || '').trim()
      if (!normalizedKey) return
      if (rowActionMenuState.key === normalizedKey) {
        closeRowActionMenu(normalizedKey)
        return
      }
      openRowActionMenu(normalizedKey, event, minWidth)
    }

    const handleGlobalPointerDown = (event) => {
      const target = event?.target
      if (target?.closest?.('.dense-action-menu-dropdown')) return
      if (target?.closest?.('.dense-action-menu-trigger')) return
      closeRowActionMenu()
    }

    const handleGlobalEscape = (event) => {
      if (event?.key === 'Escape') closeRowActionMenu()
    }

    const handleGlobalViewportShift = () => {
      closeRowActionMenu()
    }

    Vue.onMounted(async () => {
      document.addEventListener('pointerdown', handleGlobalPointerDown, true)
      document.addEventListener('keydown', handleGlobalEscape)
      window.addEventListener('resize', handleGlobalViewportShift)
      window.addEventListener('scroll', handleGlobalViewportShift, true)
      await refreshAll()
      if (!projects.value.length && String(workspacePath.value || '').trim()) {
        await scanRepos()
      }
    })

    Vue.onBeforeUnmount(() => {
      document.removeEventListener('pointerdown', handleGlobalPointerDown, true)
      document.removeEventListener('keydown', handleGlobalEscape)
      window.removeEventListener('resize', handleGlobalViewportShift)
      window.removeEventListener('scroll', handleGlobalViewportShift, true)
      stopBuildTrackPolling()
    })

    const renderDenseText = (value) => Vue.h('span', { class: 'dense-table-text' }, value)

    const renderDenseTableLine = (label, main, extras = [], accent = false) => Vue.h('div', {
      class: ['dense-table-line', accent ? 'dense-table-line--accent' : '']
    }, [
      Vue.h('div', { class: 'dense-table-key' }, label),
      Vue.h('div', { class: ['dense-table-value', extras.length ? 'dense-table-value--wrap' : ''] }, [
        (typeof main === 'string' || typeof main === 'number') ? renderDenseText(String(main)) : main,
        ...extras
      ])
    ])

    const renderDenseTableHead = (columns, className) => Vue.h('div', {
      class: ['dense-table-grid', 'dense-table-head', className]
    }, columns.map((label) => Vue.h('div', { class: 'dense-table-cell' }, label)))

    const renderDenseMenuItem = (label, onClick, options = {}) => Vue.h('button', {
      class: [
        'dense-menu-item',
        options?.accent ? 'accent' : '',
        options?.danger ? 'danger' : '',
        options?.active ? 'active' : ''
      ].filter(Boolean),
      type: 'button',
      disabled: options?.disabled === true,
      onClick
    }, label)

    const renderDenseActionMenu = (key, title, meta, sections = []) => {
      if (!isRowActionMenuOpen(key)) return null
      const contentSections = (Array.isArray(sections) ? sections : [])
        .map((section) => (Array.isArray(section) ? section.filter(Boolean) : []))
        .filter((section) => section.length)
      return renderModalInBody(Vue.h('div', {
        class: 'dense-action-menu-dropdown',
        style: {
          top: `${rowActionMenuState.top}px`,
          left: `${rowActionMenuState.left}px`,
          minWidth: `${rowActionMenuState.minWidth}px`
        },
        role: 'menu',
        onClick: (event) => { event.stopPropagation() }
      }, [
        Vue.h('div', { class: 'dense-action-menu-title', title: String(title || '') }, String(title || '-')),
        meta ? Vue.h('div', { class: 'dense-action-menu-meta' }, String(meta)) : null,
        ...contentSections.flatMap((section, index) => ([
          Vue.h('div', { class: 'dense-action-menu-list' }, section),
          index < contentSections.length - 1 ? Vue.h('div', { class: 'dense-action-menu-divider' }) : null
        ].filter(Boolean)))
      ]))
    }

    const renderDenseActionCluster = (label, actions = [], className = '') => {
      const items = (Array.isArray(actions) ? actions : [actions]).filter(Boolean)
      if (!items.length) return null
      return Vue.h('div', {
        class: ['dense-action-cluster', !label ? 'dense-action-cluster--bare' : '', className].filter(Boolean)
      }, [
        label ? Vue.h('span', { class: 'dense-action-cluster-label' }, label) : null,
        Vue.h('div', { class: 'dense-action-cluster-actions' }, items)
      ].filter(Boolean))
    }

    const renderJenkinsTargetRow = (item) => {
      const templateId = String(item?.sessionTemplateId || '')
      const profile = profileByTemplateId.value.get(templateId)
      const template = templateById.value.get(templateId)
      const loginSummary = summarizeInlineText(`方案 ${template?.name || templateId || '-'} · 登录 ${profile?.name || '未匹配'}`, 88)
      const targetAddress = summarizeInlineText(item?.baseUrl || targetDerivedBaseUrl.value || '-', 96)
      const menuKey = `target:${String(item?.id || '')}`
      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table--targets' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title', title: item?.name || '-' }, item?.name || '-'),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: `默认 Job ${item?.defaultJobName || '-'} · 最近部署 ${toDisplayTime(item?.lastTriggeredAt)}`
          }, `默认 Job ${item?.defaultJobName || '-'} · 最近部署 ${toDisplayTime(item?.lastTriggeredAt)}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: loginSummary }, loginSummary)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: targetAddress }, targetAddress),
          Vue.h('div', { class: 'dense-table-sub' }, `Job ${item?.defaultJobName || '-'} · ${toRelativeTime(item?.lastTriggeredAt)}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--actions' }, [
          Vue.h('div', { class: 'dense-action-bar' }, [
            Vue.h('button', {
              class: 'btn primary',
              onClick: () => {
                closeRowActionMenu(menuKey)
                deployForm.targetId = String(item?.id || '')
                deployForm.jobName = String(item?.defaultJobName || '')
                deployForm.jobUrl = buildJenkinsBuildUrl(item?.baseUrl, item?.defaultJobName)
                targetConfigVisible.value = false
                targetEditorVisible.value = false
                openDeployEditor()
              }
            }, '新建方案'),
            Vue.h('div', { class: 'dense-action-menu' }, [
              Vue.h('button', {
                class: ['btn', 'dense-action-menu-trigger', isRowActionMenuOpen(menuKey) ? 'active' : ''].filter(Boolean),
                type: 'button',
                'aria-expanded': isRowActionMenuOpen(menuKey) ? 'true' : 'false',
                onClick: (event) => toggleRowActionMenu(menuKey, event, 212)
              }, '更多')
            ])
          ]),
          renderDenseActionMenu(
            menuKey,
            item?.name || item?.id || '-',
            item?.defaultJobName ? `默认 Job ${item.defaultJobName}` : '未配置默认 Job',
            [
              [
                renderDenseMenuItem('编辑', () => {
                  closeRowActionMenu(menuKey)
                  openTargetEditor(item)
                }),
                renderDenseMenuItem(
                  runningAction.value === `generate-login-provider:${item?.id || item?.sessionTemplateId || ''}` ? '生成中...' : '生成登录器',
                  () => {
                    closeRowActionMenu(menuKey)
                    generateTargetLoginProvider(item)
                  },
                  {
                    accent: true,
                    disabled: !String(item?.sessionTemplateId || '').trim() || runningAction.value === `generate-login-provider:${item?.id || item?.sessionTemplateId || ''}`
                  }
                )
              ],
              [
                renderDenseMenuItem('删除', () => {
                  closeRowActionMenu(menuKey)
                  deleteTarget(item?.id)
                }, {
                  danger: true,
                  disabled: runningAction.value === `delete-target:${item?.id}`
                })
              ]
            ]
          )
        ])
      ])
    }

    const renderDeployProfileRow = (profile) => {
      const project = (projects.value || []).find((row) => String(row?.id || '') === String(profile?.projectId || ''))
      const target = (jenkinsTargets.value || []).find((row) => String(row?.id || '') === String(profile?.jenkinsTargetId || ''))
      const account = (jenkinsAccounts.value || []).find((row) => String(row?.id || '') === String(profile?.jenkinsAccountId || ''))
      const bindingSummary = summarizeInlineText([
        `项目 ${project?.name || '未绑定'}`,
        `入口 ${target?.name || profile?.jenkinsTargetId || '-'}`,
        `账号 ${account?.name || account?.username || '默认'}`
      ].join(' · '), 96)
      const jobUrl = summarizeInlineText(String(profile?.jobUrl || buildJenkinsBuildUrl(profile?.baseUrl, profile?.jobName) || '-'), 108)
      const parameterDefinitionCount = Array.isArray(profile?.parameterDefinitions) ? profile.parameterDefinitions.length : 0
      const paramSummary = summarizeInlineText([
        `参数 ${String(profile?.paramMode || 'none')}`,
        parameterDefinitionCount ? `${parameterDefinitionCount} 项` : '无定义',
        `构建 ${String(profile?.buildSelector || FIXED_DEPLOY_TEMPLATE.buildSelector || 'lastBuild')}`
      ].join(' · '), 92)
      const menuKey = `deploy:${String(profile?.id || '')}`
      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table--deploys' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title', title: String(profile?.name || profile?.id || '-') }, String(profile?.name || profile?.id || '-')),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: `Job ${String(profile?.jobName || '-')} · 最近同步 ${toDisplayTime(profile?.lastSyncedAt)} · 最近覆写 ${toDisplayTime(profile?.lastOverrideAt)}`
          }, `Job ${String(profile?.jobName || '-')} · 最近同步 ${toDisplayTime(profile?.lastSyncedAt)} · 最近覆写 ${toDisplayTime(profile?.lastOverrideAt)}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: bindingSummary }, bindingSummary)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: jobUrl }, jobUrl),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: `${paramSummary} · 入口 ${target?.defaultJobName || profile?.jobName || '-'}`
          }, `${paramSummary} · 入口 ${target?.defaultJobName || profile?.jobName || '-'}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--actions' }, [
          Vue.h('div', { class: 'dense-action-bar' }, [
            Vue.h('button', {
              class: 'btn primary',
              onClick: () => {
                closeRowActionMenu(menuKey)
                triggerDeployProfileAction(profile?.id)
              },
              disabled: runningAction.value === `deploy-profile:${profile?.id}`
            }, runningAction.value === `deploy-profile:${profile?.id}` ? '部署中...' : '部署'),
            Vue.h('button', {
              class: 'btn',
              onClick: () => {
                closeRowActionMenu(menuKey)
                openDeployEditor(profile)
              }
            }, '编辑'),
            Vue.h('div', { class: 'dense-action-menu' }, [
              Vue.h('button', {
                class: ['btn', 'dense-action-menu-trigger', isRowActionMenuOpen(menuKey) ? 'active' : ''].filter(Boolean),
                type: 'button',
                'aria-expanded': isRowActionMenuOpen(menuKey) ? 'true' : 'false',
                onClick: (event) => toggleRowActionMenu(menuKey, event, 212)
              }, '更多')
            ])
          ]),
          renderDenseActionMenu(
            menuKey,
            profile?.name || profile?.id || '-',
            profile?.jobName ? `Job ${profile.jobName}` : '未配置 Job',
            [
              [
                renderDenseMenuItem(
                  runningAction.value === `sync-deploy-profile:${profile?.id}` ? '同步中...' : '同步参数',
                  () => {
                    closeRowActionMenu(menuKey)
                    syncDeployProfileParamsAction(profile?.id)
                  },
                  {
                    accent: true,
                    disabled: runningAction.value === `sync-deploy-profile:${profile?.id}`
                  }
                )
              ],
              [
                renderDenseMenuItem('删除', () => {
                  closeRowActionMenu(menuKey)
                  deleteDeployProfileAction(profile?.id)
                }, {
                  danger: true,
                  disabled: runningAction.value === `delete-deploy-profile:${profile?.id}`
                })
              ]
            ]
          )
        ])
      ])
    }

    return () => Vue.h('div', { class: 'devops-hub-page' }, [
      Vue.h('style', {
        textContent: `
          .devops-hub-page {
            --bg-deep: #060d18;
            --bg-mid: #0a1628;
            --surface: #0e1f36;
            --surface-raised: #122842;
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
            min-height: 100%;
            color: var(--text);
            background: var(--bg-deep);
            position: relative;
            overflow: hidden;
          }

          .devops-hub-page::before {
            content: '';
            position: absolute;
            top: -50%;
            left: -30%;
            width: 80%;
            height: 80%;
            background: radial-gradient(ellipse, rgba(34, 211, 238, 0.06) 0%, transparent 55%);
            pointer-events: none;
          }

          .devops-hub-page::after {
            content: '';
            position: absolute;
            bottom: -40%;
            right: -20%;
            width: 70%;
            height: 70%;
            background: radial-gradient(ellipse, rgba(167, 139, 250, 0.04) 0%, transparent 50%);
            pointer-events: none;
          }

          .topbar {
            position: relative;
            z-index: 2;
            display: flex;
            justify-content: space-between;
            gap: 12px;
            align-items: center;
            padding: 12px 14px;
            border: 1px solid var(--line);
            border-radius: 16px;
            background:
              linear-gradient(135deg, rgba(14, 31, 54, 0.95), rgba(10, 22, 40, 0.92)),
              radial-gradient(ellipse at top left, rgba(34, 211, 238, 0.04), transparent 40%);
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
          }

          .title {
            margin: 0;
            font-size: 22px;
            font-weight: 700;
            letter-spacing: -0.02em;
            background: linear-gradient(135deg, #f0f7ff 0%, #a5d8ff 50%, #22d3ee 100%);
            background-clip: text;
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
          }

          .header-title-row {
            display: flex;
            align-items: center;
            gap: 10px;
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

          .info-toggle-icon,
          .info-toggle-icon svg {
            width: 18px;
            height: 18px;
            display: inline-flex;
          }

          .info-panel {
            position: relative;
            z-index: 2;
            margin-top: 4px;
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

          .info-panel-title {
            font-size: 12px;
            font-weight: 600;
            color: var(--accent-cyan);
            margin-bottom: 10px;
            text-transform: uppercase;
            letter-spacing: 0.08em;
          }

          .info-panel-list {
            margin: 0;
            padding-left: 18px;
            color: var(--text-muted);
            font-size: 12px;
            line-height: 1.8;
          }

          .subtitle {
            margin: 4px 0 0;
            color: var(--text-muted);
            font-size: 12px;
            line-height: 1.5;
          }

          .btns {
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
          }

          .btns > .btn,
          .btns > .tab-btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .btn,
          .tab-btn {
            position: relative;
            border: 1px solid var(--line);
            background: linear-gradient(135deg, rgba(18, 42, 66, 0.95), rgba(14, 34, 54, 0.9));
            color: var(--text);
            border-radius: 10px;
            padding: 8px 14px;
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.2s ease;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
          }

          .btn:hover,
          .tab-btn:hover {
            border-color: var(--line-strong);
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
          }

          .btn:active,
          .tab-btn:active {
            transform: translateY(0);
          }

          .btn.ghost {
            background: rgba(14, 31, 54, 0.6);
            border-color: rgba(78, 140, 180, 0.25);
          }

          .btn.danger {
            border-color: rgba(251, 113, 133, 0.4);
            background: linear-gradient(135deg, rgba(80, 28, 38, 0.8), rgba(60, 20, 28, 0.75));
            color: #fecdd3;
          }

          .btn.danger:hover {
            border-color: rgba(251, 113, 133, 0.6);
            background: linear-gradient(135deg, rgba(100, 36, 48, 0.9), rgba(80, 28, 38, 0.85));
          }

          .tabs {
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
          }

          .tab-btn.active {
            border-color: var(--accent-cyan);
            background: linear-gradient(135deg, rgba(14, 42, 58, 0.95), rgba(10, 34, 48, 0.9));
            color: var(--accent-cyan);
            box-shadow: 
              0 4px 16px rgba(34, 211, 238, 0.15),
              inset 0 1px 0 rgba(34, 211, 238, 0.1);
          }

          .panel {
            position: relative;
            display: flex;
            flex-direction: column;
            gap: 14px;
            padding: 14px 16px;
            border: 1px solid var(--line);
            border-radius: 18px;
            background: linear-gradient(145deg, rgba(14, 31, 54, 0.95), rgba(10, 22, 40, 0.9));
            box-shadow:
              0 8px 32px rgba(0, 0, 0, 0.35),
              inset 0 1px 0 rgba(100, 160, 200, 0.05);
            overflow: hidden;
          }

          .panel::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 1px;
            background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.15), transparent);
          }

          .status {
            position: relative;
            z-index: 2;
            border: 1px solid var(--line);
            border-radius: 12px;
            background: linear-gradient(135deg, rgba(14, 31, 54, 0.85), rgba(10, 22, 40, 0.8));
            padding: 10px 14px;
            display: flex;
            flex-wrap: wrap;
            gap: 8px 20px;
            font-size: 12px;
          }

          .status .label {
            color: var(--text-muted);
          }

          .status .error {
            color: var(--accent-rose);
          }

          .hero-grid {
            display: grid;
            grid-template-columns: minmax(0, 1.35fr) minmax(320px, 0.95fr);
            gap: 12px;
          }

          .hero-main,
          .hero-side {
            border: 1px solid var(--dh-border);
            border-radius: 18px;
            background: var(--dh-surface);
            box-shadow:
              0 18px 34px rgba(3, 10, 18, 0.3),
              inset 0 1px 0 rgba(195, 220, 244, 0.08);
          }

          .hero-main {
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 14px;
            min-height: 220px;
            justify-content: space-between;
          }

          .hero-side {
            padding: 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
          }

          .hero-shell {
            display: flex;
            justify-content: space-between;
            gap: 12px;
            align-items: flex-start;
          }

          .hero-title {
            margin: 0;
            font-size: 28px;
            line-height: 1.08;
            font-family: var(--font-display, "Sora", "IBM Plex Sans", sans-serif);
            letter-spacing: 0.01em;
          }

          .hero-copy {
            max-width: 760px;
          }

          .hero-subtitle {
            margin: 8px 0 0;
            color: var(--dh-text-muted);
            font-size: 13px;
            line-height: 1.7;
          }

          .hero-meta {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
          }

          .hero-meta-pill {
            border: 1px solid rgba(102, 154, 199, 0.74);
            border-radius: 999px;
            padding: 6px 10px;
            font-size: 11px;
            color: #d7ecff;
            background: rgba(17, 47, 74, 0.62);
          }

          .hero-card-grid {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 10px;
          }

          .hero-card {
            border: 1px solid rgba(85, 126, 160, 0.68);
            border-radius: 14px;
            padding: 10px 12px;
            background:
              radial-gradient(circle at 100% 0%, rgba(61, 166, 255, 0.16), rgba(61, 166, 255, 0) 58%),
              var(--dh-surface-soft);
            display: flex;
            flex-direction: column;
            gap: 4px;
            min-height: 78px;
          }

          .hero-card-label {
            font-size: 10px;
            letter-spacing: 0.14em;
            text-transform: uppercase;
            color: #9ebbd4;
            font-family: var(--font-mono, "JetBrains Mono", monospace);
          }

          .hero-card-value {
            font-size: 21px;
            line-height: 1.15;
            color: #eff8ff;
            font-family: var(--font-display, "Sora", "IBM Plex Sans", sans-serif);
          }

          .hero-card-detail {
            color: #bed5e7;
            font-size: 12px;
            line-height: 1.45;
          }

          .side-title {
            font-size: 11px;
            letter-spacing: 0.16em;
            text-transform: uppercase;
            color: #99b7d0;
            font-family: var(--font-mono, "JetBrains Mono", monospace);
          }

          .side-spotlight {
            border: 1px solid rgba(101, 150, 189, 0.72);
            border-radius: 16px;
            padding: 12px;
            background:
              radial-gradient(circle at 100% 0%, rgba(46, 206, 210, 0.14), rgba(46, 206, 210, 0) 50%),
              linear-gradient(165deg, rgba(18, 43, 68, 0.92), rgba(9, 25, 40, 0.92));
            display: flex;
            flex-direction: column;
            gap: 8px;
          }

          .side-spotlight-title {
            margin: 0;
            font-size: 18px;
            line-height: 1.2;
            color: #f0f8ff;
          }

          .side-spotlight-copy {
            color: #bad3e8;
            font-size: 12px;
            line-height: 1.6;
          }

          .side-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
          }

          .side-item {
            border: 1px solid rgba(79, 120, 154, 0.66);
            border-radius: 12px;
            padding: 10px;
            background: rgba(10, 28, 45, 0.74);
          }

          .side-item-label {
            font-size: 10px;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: #93b3cf;
            margin-bottom: 5px;
          }

          .side-item-value {
            font-size: 13px;
            line-height: 1.45;
            color: #edf7ff;
            word-break: break-word;
          }

          .side-item-detail {
            margin-top: 4px;
            color: #a9c6dc;
            font-size: 11px;
            line-height: 1.45;
          }

          .section-note {
            color: #a4c1d9;
            font-size: 12px;
            line-height: 1.55;
          }

          .layout {
            display: grid;
            grid-template-columns: 1.05fr 1fr;
            gap: 12px;
            min-height: 0;
          }

          .panel {
            border: 1px solid rgba(96, 144, 184, 0.52);
            border-radius: 16px;
            background:
              radial-gradient(ellipse 60% 40% at 0% 0%, rgba(56, 140, 200, 0.06), transparent 50%),
              linear-gradient(170deg, rgba(10, 26, 42, 0.92), rgba(7, 20, 34, 0.88));
            box-shadow:
              0 6px 20px rgba(2, 8, 16, 0.3),
              inset 0 1px 0 rgba(148, 196, 232, 0.05);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            min-height: 0;
          }

          .panel-head {
            padding: 10px 12px;
            border-bottom: 1px solid rgba(80, 128, 168, 0.55);
            display: flex;
            gap: 10px;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
          }

          .header-title-row {
            min-width: 0;
            flex: 1 1 240px;
          }

          .panel-head .btns {
            align-items: center;
            justify-content: flex-end;
            max-width: min(100%, 760px);
            margin-left: auto;
            padding: 8px 10px;
            border: 1px solid rgba(86, 128, 164, 0.42);
            border-radius: 14px;
            background: linear-gradient(160deg, rgba(12, 31, 48, 0.82), rgba(8, 23, 37, 0.74));
            box-shadow: inset 0 1px 0 rgba(191, 221, 244, 0.06);
          }

          .panel-head .btns .input,
          .panel-head .btns .select {
            flex: 1 1 240px;
            min-width: 220px;
          }

          .panel-title {
            margin: 0;
            font-size: 14px;
            font-weight: 600;
            color: #f2f8ff;
            letter-spacing: 0.01em;
          }

          .panel-body {
            padding: 12px;
            display: flex;
            flex-direction: column;
            gap: 12px;
            min-height: 0;
            overflow: auto;
          }

          .input,
          .select,
          .textarea {
            width: 100%;
            border: 1px solid rgba(96, 148, 192, 0.55);
            background: linear-gradient(165deg, rgba(10, 28, 48, 0.96), rgba(8, 22, 38, 0.94));
            color: #e8f4ff;
            border-radius: 10px;
            padding: 8px 10px;
            font-size: 12px;
            box-sizing: border-box;
            transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
          }

          .input:focus,
          .select:focus,
          .textarea:focus {
            outline: none;
            border-color: rgba(96, 180, 220, 0.75);
            box-shadow:
              0 0 0 1px rgba(96, 180, 220, 0.35),
              0 0 0 3px rgba(56, 140, 200, 0.15);
            background: linear-gradient(165deg, rgba(12, 34, 56, 0.98), rgba(10, 28, 46, 0.96));
          }

          .textarea {
            min-height: 72px;
            resize: vertical;
            line-height: 1.5;
          }

          .option-input {
            display: flex;
            flex-direction: column;
            gap: 6px;
          }

          .field-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }

          .field {
            display: flex;
            flex-direction: column;
            gap: 4px;
          }

          .field.full {
            grid-column: 1 / -1;
          }

          .field label {
            font-size: 12px;
            color: #9fc3df;
          }

          .checkbox-line {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            color: #e7f4ff;
          }

          .list {
            display: flex;
            flex-direction: column;
            gap: 0;
            border: 1px solid rgba(84, 122, 155, 0.58);
            border-radius: 14px;
            overflow: hidden;
            background: rgba(7, 19, 31, 0.68);
            box-shadow: inset 0 1px 0 rgba(190, 217, 241, 0.05);
          }

          .row {
            border: 0;
            border-top: 1px solid rgba(54, 100, 132, 0.42);
            border-radius: 0;
            background: transparent;
            padding: 13px 15px;
            display: flex;
            flex-direction: column;
            gap: 7px;
            transition: background 0.18s ease;
          }

          .row:first-child {
            border-top: 0;
          }

          .row-title {
            font-size: 14px;
            font-weight: 700;
            color: #edf7ff;
          }

          .row-sub {
            font-size: 12px;
            color: #9fc3df;
            word-break: break-all;
            line-height: 1.55;
          }

          .tag-line {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }

          .tag {
            border: 1px solid rgba(77, 140, 184, 0.8);
            border-radius: 999px;
            padding: 2px 7px;
            font-size: 11px;
            color: #bce3ff;
            background: rgba(22, 67, 100, 0.58);
          }

          .row-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            padding-top: 2px;
          }

          .inline-select {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }

          .inline-select .select {
            width: auto;
            min-width: 120px;
            max-width: 220px;
          }

          .dense-table-wrap {
            border: 1px solid rgba(92, 138, 176, 0.56);
            border-radius: 14px;
            overflow: hidden;
            background:
              linear-gradient(175deg, rgba(8, 22, 38, 0.72), rgba(6, 18, 30, 0.68));
            box-shadow:
              0 4px 16px rgba(2, 8, 16, 0.28),
              inset 0 1px 0 rgba(148, 196, 232, 0.04);
          }

          .dense-table-grid {
            display: grid;
            align-items: stretch;
            width: 100%;
          }

          .dense-table--targets {
            grid-template-columns: 220px 220px minmax(0, 1fr) 176px;
          }

          .dense-table--deploys {
            grid-template-columns: 240px 280px minmax(0, 1fr) 236px;
          }

          .dense-table-head {
            background: linear-gradient(180deg, rgba(12, 28, 44, 0.98), rgba(8, 22, 36, 0.96));
            border-bottom: 1px solid rgba(80, 140, 180, 0.45);
          }

          .dense-table-body .dense-table-row {
            border-top: 1px solid rgba(60, 100, 140, 0.25);
            background: transparent;
            transition: all 0.2s ease;
          }

          .dense-table-body .dense-table-row:first-child {
            border-top: 0;
          }

          .dense-table-body .dense-table-row:nth-child(odd) {
            background: rgba(8, 18, 32, 0.6);
          }

          .dense-table-body .dense-table-row:nth-child(even) {
            background: rgba(10, 22, 38, 0.4);
          }

          .dense-table-body .dense-table-row:hover {
            background: linear-gradient(90deg, rgba(34, 211, 238, 0.08), rgba(45, 212, 191, 0.04));
            box-shadow: inset 0 0 0 1px rgba(34, 211, 238, 0.15);
          }

          .dense-table-head .dense-table-cell,
          .dense-table-row .dense-table-cell {
            min-width: 0;
            padding: 11px 14px;
            border-left: 1px solid rgba(60, 100, 140, 0.2);
            display: flex;
            flex-direction: column;
            gap: 6px;
            justify-content: center;
          }

          .dense-table-head .dense-table-cell {
            padding-top: 14px;
            padding-bottom: 14px;
            color: var(--accent-cyan);
            font-size: 10px;
            font-weight: 600;
            letter-spacing: 0.12em;
            text-transform: uppercase;
          }

          .dense-table-head .dense-table-cell:first-child,
          .dense-table-row .dense-table-cell:first-child {
            border-left: 0;
          }

          .dense-table-title {
            max-width: 100%;
            font-size: 13px;
            font-weight: 600;
            color: var(--text);
            line-height: 1.35;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .dense-table-title--small {
            font-size: 12px;
            color: var(--text-muted);
          }

          .dense-table-sub {
            max-width: 100%;
            font-size: 11px;
            color: #9cc0dc;
            line-height: 1.4;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .dense-table-pills {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: nowrap;
            overflow-x: auto;
          }

          .dense-table-list {
            display: grid;
            gap: 8px;
          }

          .dense-table-line {
            display: grid;
            grid-template-columns: minmax(72px, 84px) minmax(0, 1fr);
            gap: 10px;
            padding: 9px 10px;
            border: 1px solid rgba(84, 126, 160, 0.38);
            border-radius: 12px;
            background: rgba(7, 23, 39, 0.58);
          }

          .dense-table-line--accent {
            background: rgba(14, 37, 60, 0.78);
            border-color: rgba(101, 150, 190, 0.46);
          }

          .dense-table-key {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #84accd;
          }

          .dense-table-value {
            min-width: 0;
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }

          .dense-table-value--wrap {
            row-gap: 8px;
          }

          .dense-table-text {
            min-width: 0;
            font-size: 11px;
            line-height: 1.35;
            color: #e8f6ff;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .dense-table-actions {
            display: flex;
            flex-wrap: nowrap;
            gap: 8px;
            justify-content: flex-start;
            overflow-x: auto;
            padding-bottom: 2px;
          }

          .dense-table-actions .btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .dense-table-cell--actions {
            justify-content: flex-start;
            overflow: visible;
          }

          .dense-action-bar {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: nowrap;
            overflow: visible;
          }

          .dense-action-bar .btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .dense-action-bar .btn.primary {
            min-width: 72px;
          }

          .dense-action-menu {
            flex: 0 0 auto;
          }

          .dense-action-menu-trigger {
            min-width: 64px;
            background: rgba(14, 34, 54, 0.7);
            border-color: rgba(100, 150, 190, 0.35);
          }

          .dense-action-menu-trigger.active {
            border-color: var(--accent-cyan);
            background: linear-gradient(135deg, rgba(18, 48, 72, 0.95), rgba(14, 38, 58, 0.9));
            color: var(--accent-cyan);
            box-shadow: 0 0 0 1px rgba(34, 211, 238, 0.15);
          }

          .dense-action-menu-dropdown {
            position: fixed;
            z-index: 80;
            padding: 10px;
            border: 1px solid rgba(96, 148, 192, 0.72);
            border-radius: 18px;
            background:
              linear-gradient(180deg, rgba(12, 28, 46, 0.98), rgba(6, 18, 30, 0.98)),
              radial-gradient(ellipse 80% 50% at top right, rgba(56, 140, 200, 0.12), transparent 50%);
            box-shadow:
              0 20px 50px rgba(2, 8, 16, 0.55),
              0 0 0 1px rgba(120, 176, 224, 0.06),
              inset 0 1px 0 rgba(180, 210, 240, 0.08);
            backdrop-filter: blur(16px);
            animation: dense-menu-fade-in 0.16s ease-out both;
          }

          @keyframes dense-menu-fade-in {
            from {
              opacity: 0;
              transform: translateY(4px) scale(0.98);
            }
            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }

          .dense-action-menu-title {
            padding: 4px 10px 0;
            color: #f0f8ff;
            font-size: 12px;
            font-weight: 600;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .dense-action-menu-meta {
            padding: 0 10px 8px;
            color: #8eb4d0;
            font-size: 10px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
          }

          .dense-action-menu-list {
            display: grid;
            gap: 3px;
          }

          .dense-action-menu-divider {
            height: 1px;
            margin: 8px 4px;
            background: linear-gradient(90deg, transparent, rgba(96, 144, 184, 0.5), transparent);
          }

          .dense-menu-item {
            min-height: 36px;
            border: 0;
            border-radius: 12px;
            padding: 0 12px;
            background: transparent;
            color: #dceef8;
            font-size: 12px;
            font-weight: 500;
            text-align: left;
            cursor: pointer;
            transition: background 0.15s ease, color 0.15s ease, transform 0.15s ease;
          }

          .dense-menu-item:hover:not(:disabled),
          .dense-menu-item.active {
            background: linear-gradient(90deg, rgba(40, 100, 160, 0.35), rgba(28, 72, 120, 0.2));
            color: #f5faff;
            transform: translateX(2px);
          }

          .dense-menu-item.accent {
            color: #fcd38a;
          }

          .dense-menu-item.accent:hover:not(:disabled),
          .dense-menu-item.accent.active {
            background: linear-gradient(90deg, rgba(160, 100, 20, 0.35), rgba(100, 64, 12, 0.18));
            color: #fef3d0;
          }

          .dense-menu-item.danger {
            color: #f5a0a0;
          }

          .dense-menu-item.danger:hover:not(:disabled),
          .dense-menu-item.danger.active {
            background: linear-gradient(90deg, rgba(160, 48, 48, 0.38), rgba(100, 28, 28, 0.2));
            color: #ffe8e8;
          }

          .dense-menu-item:disabled {
            opacity: 0.45;
            cursor: not-allowed;
          }

          .dense-action-stack {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: nowrap;
            overflow-x: auto;
            padding-bottom: 2px;
          }

          .dense-action-cluster {
            flex: 0 0 auto;
            display: grid;
            gap: 4px;
          }

          .dense-action-cluster-actions {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 7px 8px;
            border: 1px solid rgba(84, 126, 160, 0.3);
            border-radius: 16px;
            background: rgba(8, 24, 40, 0.58);
            box-shadow: inset 0 1px 0 rgba(194, 220, 241, 0.04);
          }

          .dense-action-cluster--bare .dense-action-cluster-actions {
            padding: 0;
            border: 0;
            border-radius: 0;
            background: transparent;
            box-shadow: none;
          }

          .dense-action-cluster--primary .dense-action-cluster-actions {
            border-color: rgba(120, 213, 229, 0.28);
            background: rgba(11, 34, 52, 0.78);
          }

          .dense-action-cluster--danger .dense-action-cluster-actions {
            border-color: rgba(239, 68, 68, 0.24);
            background: rgba(53, 20, 24, 0.34);
          }

          .dense-action-cluster-label {
            color: #8eb4d0;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            white-space: nowrap;
          }

          .empty-state {
            border: 1px dashed rgba(95, 138, 173, 0.72);
            border-radius: 14px;
            padding: 18px;
            text-align: center;
            color: #b7d1e5;
            background: rgba(9, 25, 40, 0.56);
          }

          .deploy-confirm-card {
            border: 1px solid rgba(74, 136, 184, 0.82);
            border-radius: 12px;
            background: linear-gradient(160deg, rgba(14, 41, 64, 0.96), rgba(8, 28, 44, 0.95));
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            box-shadow: 0 10px 26px rgba(4, 16, 28, 0.28);
          }

          .summary-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }

          .summary-item {
            border: 1px solid rgba(52, 103, 141, 0.72);
            border-radius: 10px;
            padding: 8px;
            background: rgba(10, 30, 46, 0.7);
          }

          .summary-label {
            color: var(--sub);
            font-size: 11px;
            margin-bottom: 4px;
          }

          .summary-value {
            color: var(--text);
            font-size: 12px;
            word-break: break-all;
          }

          .result-box {
            border: 1px solid rgba(45, 97, 132, 0.8);
            border-radius: 10px;
            background: rgba(7, 24, 38, 0.9);
            padding: 10px;
            min-height: 160px;
            max-height: 360px;
            overflow: auto;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 12px;
            line-height: 1.45;
            white-space: pre-wrap;
            word-break: break-word;
          }

          .hint {
            color: var(--sub);
            font-size: 12px;
          }

          /* Rory UI refresh v2 (Figma-aligned shell) */
          .devops-hub-page {
            --dh-bg: linear-gradient(166deg, rgba(6, 18, 31, 0.985), rgba(6, 15, 27, 0.985));
            --dh-surface: linear-gradient(160deg, rgba(13, 31, 50, 0.94), rgba(9, 24, 40, 0.92));
            --dh-surface-soft: linear-gradient(165deg, rgba(16, 37, 60, 0.84), rgba(11, 29, 47, 0.82));
            --dh-border: rgba(87, 125, 158, 0.7);
            --dh-border-strong: rgba(104, 150, 190, 0.78);
            --dh-accent: #3da6ff;
            --dh-accent-cyan: #2eced2;
            --dh-text-strong: #ebf7ff;
            --dh-text-muted: #afcae1;
            gap: 14px;
            padding: 14px 16px 18px;
            background:
              radial-gradient(circle at 0% 0%, rgba(61, 166, 255, 0.16) 0%, rgba(61, 166, 255, 0) 44%),
              radial-gradient(circle at 100% 0%, rgba(46, 206, 210, 0.12) 0%, rgba(46, 206, 210, 0) 46%),
              var(--dh-bg);
            color: var(--dh-text-strong);
          }

          .topbar,
          .panel,
          .status {
            border-color: var(--dh-border);
            border-radius: 14px;
            background: var(--dh-surface);
            box-shadow:
              0 16px 30px rgba(3, 10, 18, 0.32),
              inset 0 1px 0 rgba(195, 220, 244, 0.08);
          }

          .title {
            font-family: var(--font-display, "Sora", "IBM Plex Sans", sans-serif);
            font-size: 22px;
            letter-spacing: 0.01em;
            color: #f3f9ff;
          }

          .kicker {
            display: inline-flex;
            align-items: center;
            width: fit-content;
            border: 1px solid rgba(119, 178, 228, 0.56);
            border-radius: 999px;
            padding: 2px 9px;
            margin-bottom: 6px;
            font-size: 10px;
            font-family: var(--font-mono, "JetBrains Mono", monospace);
            letter-spacing: 0.1em;
            text-transform: uppercase;
            color: #b8dbf8;
            background: rgba(19, 53, 83, 0.42);
          }

          .subtitle {
            color: var(--dh-text-muted);
            line-height: 1.55;
          }

          .tabs {
            width: fit-content;
            padding: 4px;
            border: 1px solid rgba(94, 136, 172, 0.62);
            border-radius: 999px;
            background: linear-gradient(156deg, rgba(16, 37, 58, 0.72), rgba(12, 30, 48, 0.7));
            box-shadow: inset 0 1px 0 rgba(192, 218, 240, 0.07);
          }

          .tab-btn {
            border-radius: 999px;
            min-height: 34px;
            font-weight: 700;
            letter-spacing: 0.01em;
            padding: 6px 14px;
            border-color: rgba(89, 127, 162, 0.7);
            background: rgba(14, 33, 52, 0.84);
            color: #abc8df;
            transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
          }

          .tab-btn.active {
            border-color: rgba(124, 189, 240, 0.92);
            color: #e8f4ff;
            background:
              radial-gradient(circle at 0% 0%, rgba(61, 166, 255, 0.24), rgba(61, 166, 255, 0) 56%),
              linear-gradient(145deg, rgba(38, 103, 165, 0.64), rgba(29, 83, 136, 0.6));
            box-shadow: 0 10px 16px rgba(3, 12, 21, 0.34);
          }

          .status {
            padding: 9px 12px;
            color: #d4e7f8;
          }

          .status .label {
            color: var(--dh-text-muted);
          }

          .stats-strip {
            display: grid;
            grid-template-columns: repeat(5, minmax(0, 1fr));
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
          .stat-card:nth-child(5) { --card-accent: var(--accent-violet); --card-glow: rgba(167, 139, 250, 0.12); }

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

          .stat-card--wide {
            grid-column: span 1;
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
            font-size: 20px;
            line-height: 1.2;
            color: var(--text);
            font-family: var(--font-display, "Sora", "IBM Plex Sans", sans-serif);
            font-weight: 600;
            letter-spacing: -0.02em;
          }

          .stat-value--text {
            font-size: 12px;
            line-height: 1.5;
            font-family: var(--font-body, "IBM Plex Sans", sans-serif);
            word-break: break-word;
            color: var(--text-muted);
          }

          .panel-head {
            border-bottom-color: rgba(82, 117, 148, 0.66);
          }

          .input,
          .select,
          .textarea {
            border-color: var(--dh-border);
            background: linear-gradient(160deg, rgba(13, 31, 50, 0.96), rgba(10, 24, 40, 0.94));
            color: #dfedf9;
            transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
          }

          .input:focus,
          .select:focus,
          .textarea:focus {
            outline: none;
            border-color: var(--dh-border-strong);
            box-shadow:
              0 0 0 1px rgba(118, 182, 234, 0.58),
              0 0 0 3px rgba(61, 166, 255, 0.2);
            background: linear-gradient(160deg, rgba(16, 37, 59, 0.98), rgba(12, 30, 49, 0.96));
          }

          .field label,
          .row-sub,
          .hint {
            color: #b7d1e5;
          }

          .row {
            background: linear-gradient(164deg, rgba(13, 31, 50, 0.84), rgba(9, 24, 40, 0.82));
          }

          .row:hover {
            background: linear-gradient(164deg, rgba(18, 43, 69, 0.9), rgba(13, 32, 52, 0.88));
          }

          .tag {
            border-color: rgba(102, 154, 199, 0.78);
            color: #d2e8ff;
            background: rgba(29, 77, 116, 0.46);
          }

          .btn,
          .tab-btn {
            transition: border-color 0.18s ease, background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
          }

          .btn {
            border-color: var(--dh-border);
            border-radius: 10px;
            background: linear-gradient(150deg, rgba(16, 37, 58, 0.95), rgba(12, 30, 48, 0.94));
            color: #d9e8f6;
            font-weight: 700;
            letter-spacing: 0.01em;
          }

          .btn:hover:not(:disabled) {
            border-color: rgba(122, 183, 232, 0.92);
            background: linear-gradient(150deg, rgba(24, 53, 82, 0.98), rgba(17, 42, 67, 0.96));
            color: #f2f9ff;
          }

          .btn.ghost {
            background: linear-gradient(150deg, rgba(18, 40, 62, 0.82), rgba(13, 32, 51, 0.8));
          }

          .btn.danger {
            border-color: rgba(251, 113, 133, 0.5);
            color: #fecdd3;
            background: linear-gradient(135deg, rgba(100, 36, 48, 0.85), rgba(72, 24, 32, 0.8));
          }

          .btn.danger:hover {
            border-color: rgba(251, 113, 133, 0.7);
            background: linear-gradient(135deg, rgba(120, 44, 56, 0.95), rgba(92, 32, 42, 0.88));
          }

          .btn.primary {
            border-color: rgba(34, 211, 238, 0.4);
            background: linear-gradient(135deg, rgba(14, 52, 68, 0.95), rgba(10, 40, 54, 0.9));
            color: var(--accent-cyan);
            font-weight: 600;
          }

          .btn.primary:hover {
            border-color: var(--accent-cyan);
            background: linear-gradient(135deg, rgba(18, 64, 82, 0.98), rgba(14, 52, 68, 0.95));
            box-shadow: 0 4px 16px rgba(34, 211, 238, 0.2);
          }

          .result-box {
            border-color: rgba(84, 122, 155, 0.72);
            border-radius: 12px;
            background: linear-gradient(160deg, rgba(8, 21, 35, 0.94), rgba(7, 18, 30, 0.92));
            color: #e1eef9;
          }

          .compact-header {
            overflow: hidden;
          }

          .panel-title--xl {
            font-size: 22px;
            line-height: 1.15;
          }

          .panel-subtitle {
            margin-top: 6px;
            color: #98b9d9;
            font-size: 12px;
            line-height: 1.55;
          }

          .modal-overlay {
            position: fixed;
            inset: 0;
            z-index: 80;
            padding: 24px;
            background: rgba(3, 9, 16, 0.72);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: auto;
            overscroll-behavior: contain;
          }

          .modal-card {
            width: min(860px, 100%);
            max-height: calc(100vh - 48px);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            border-radius: 20px;
            border: 1px solid rgba(82, 120, 153, 0.78);
            background: linear-gradient(180deg, rgba(9, 24, 38, 0.98), rgba(6, 16, 27, 0.98));
            box-shadow: 0 28px 68px rgba(0, 0, 0, 0.48);
          }

          .modal-card--wide {
            width: min(980px, 100%);
          }

          .modal-head,
          .modal-foot {
            padding: 14px 16px;
            background: linear-gradient(180deg, rgba(14, 33, 52, 0.96), rgba(10, 24, 39, 0.94));
            backdrop-filter: blur(8px);
            border-bottom: 1px solid rgba(66, 95, 122, 0.66);
          }

          .modal-foot {
            position: sticky;
            bottom: 0;
            border-bottom: none;
            border-top: 1px solid rgba(66, 95, 122, 0.66);
          }

          .modal-head {
            position: sticky;
            top: 0;
            z-index: 2;
          }

          .modal-body {
            padding: 16px;
            overflow: auto;
          }

          .build-track-grid {
            display: grid;
            gap: 12px;
          }

          .build-track-summary {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
          }

          .build-track-card {
            padding: 12px;
            border-radius: 14px;
            border: 1px solid rgba(66, 95, 122, 0.66);
            background: rgba(8, 21, 34, 0.76);
          }

          .build-track-card .label {
            color: #8fb7d6;
            font-size: 12px;
          }

          .build-track-card .value {
            margin-top: 6px;
            color: #edf7ff;
            font-size: 14px;
            line-height: 1.5;
            word-break: break-word;
          }

          .build-track-status {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 8px 12px;
            border-radius: 999px;
            border: 1px solid rgba(90, 130, 162, 0.72);
            background: rgba(8, 22, 36, 0.82);
            color: #dfefff;
            font-size: 13px;
          }

          .build-track-status[data-state="succeeded"] {
            border-color: rgba(99, 215, 174, 0.48);
            color: #9bf0c8;
          }

          .build-track-status[data-state="failed"],
          .build-track-status[data-state="canceled"] {
            border-color: rgba(255, 143, 143, 0.48);
            color: #ffb0b0;
          }

          .build-track-status[data-state="running"],
          .build-track-status[data-state="queued"] {
            border-color: rgba(255, 204, 119, 0.48);
            color: #ffd893;
          }

          .build-track-console {
            border-radius: 14px;
            border: 1px solid rgba(66, 95, 122, 0.66);
            background: rgba(4, 14, 24, 0.92);
            overflow: hidden;
          }

          .build-track-console-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 10px 12px;
            border-bottom: 1px solid rgba(66, 95, 122, 0.66);
          }

          .build-track-console-text {
            margin: 0;
            padding: 12px;
            max-height: 360px;
            overflow: auto;
            color: #d7ebfb;
            font-size: 12px;
            line-height: 1.55;
            white-space: pre-wrap;
            word-break: break-word;
          }

          @media (max-width: 1320px) {
            .stats-strip {
              grid-template-columns: repeat(3, minmax(0, 1fr));
            }

            .hero-card-grid {
              grid-template-columns: repeat(2, minmax(0, 1fr));
            }
          }

          @media (max-width: 900px) {
            .stats-strip {
              grid-template-columns: repeat(2, minmax(0, 1fr));
            }

            .dense-table-wrap {
              overflow-x: auto;
            }

            .dense-table--targets {
              min-width: 980px;
            }

            .dense-table--deploys {
              min-width: 1120px;
            }
          }

          @media (max-width: 1180px) {
            .hero-grid,
            .layout {
              grid-template-columns: 1fr;
            }
          }

          @media (max-width: 760px) {
            .hero-shell {
              flex-direction: column;
            }

            .hero-card-grid,
            .field-grid {
              grid-template-columns: 1fr;
            }

            .summary-grid {
              grid-template-columns: 1fr;
            }
          }
        `
      }),

      Vue.h('section', { class: 'compact-header panel' }, [
        Vue.h('div', { class: 'panel-head' }, [
          Vue.h('div', {}, [
            Vue.h('div', { class: 'header-title-row' }, [
              Vue.h('h2', { class: 'panel-title panel-title--xl' }, pageMeta.title),
              renderInfoButton(
                pageInfoVisible.value,
                () => { pageInfoVisible.value = !pageInfoVisible.value },
                pageInfoVisible.value ? '收起说明' : '查看说明'
              )
            ])
          ]),
          Vue.h('div', { class: 'btns' }, [
            Vue.h('button', { class: 'btn', onClick: refreshAll, disabled: loading.value }, loading.value ? '刷新中...' : '刷新'),
            Vue.h('button', { class: 'btn', onClick: importDevSettings, disabled: importingDev.value }, importingDev.value ? '导入中...' : '导入本机设置'),
            Vue.h('button', { class: 'btn ghost', onClick: openTargetConfig }, '部署入口配置'),
            Vue.h('button', { class: 'btn ghost', onClick: () => openDeployEditor() }, '新增方案')
          ])
        ]),
        pageInfoVisible.value ? renderInfoPanel(`${pageMeta.title}说明`, pageMeta.help || []) : null
      ]),

      (errorText.value || runningAction.value) ? Vue.h('div', { class: 'status' }, [
        errorText.value ? Vue.h('div', { class: 'error' }, errorText.value) : null,
        runningAction.value ? Vue.h('div', {}, [Vue.h('span', { class: 'label' }, '处理中: '), formatRunningAction(runningAction.value)]) : null
      ]) : null,

      Vue.h('section', { class: 'panel' }, [
          Vue.h('div', { class: 'panel-head' }, [
            Vue.h('div', { class: 'header-title-row' }, [
              Vue.h('h3', { class: 'panel-title' }, `部署方案 (${filteredDeployProfiles.value.length})`),
              renderInfoButton(
                deployPanelInfoVisible.value,
                () => { deployPanelInfoVisible.value = !deployPanelInfoVisible.value },
                deployPanelInfoVisible.value ? '收起部署说明' : '查看部署说明'
              )
            ]),
            Vue.h('div', { class: 'btns' }, [
              Vue.h('input', {
                class: 'input',
                style: 'min-width: 240px;',
                value: deployProfileSearch.value,
                onInput: (e) => { deployProfileSearch.value = e?.target?.value || '' },
                placeholder: '搜索配置（名称 / Job / URL）'
              })
            ])
          ]),
          Vue.h('div', { class: 'panel-body' }, [
            deployPanelInfoVisible.value
              ? renderInfoPanel('部署方案说明', [
                '部署入口保存 Jenkins 地址、默认 Job 和 Chromium 登录方案。',
                '部署方案保存账号、参数和备注，后续可以直接复用。',
                '需要排查时，再进入部署跟踪查看构建和日志。'
              ])
              : null,
            (filteredDeployProfiles.value || []).length
              ? Vue.h('div', { class: 'dense-table-wrap' }, [
                renderDenseTableHead(['部署方案', '关联信息', 'Job / 参数', '操作'], 'dense-table--deploys'),
                Vue.h('div', { class: 'dense-table-body' }, (filteredDeployProfiles.value || []).map((profile) => renderDeployProfileRow(profile)))
              ])
              : Vue.h('div', { class: 'empty-state' }, '还没有部署方案。可以先打开“部署入口配置”维护入口，再新增部署方案。')
          ])
        ]),

      targetConfigVisible.value ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: closeTargetConfig }, [
        Vue.h('div', { class: 'modal-card modal-card--wide', onClick: (event) => event.stopPropagation() }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'panel-title' }, `部署入口配置 (${jenkinsTargets.value.length})`)
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            Vue.h('section', { class: 'panel' }, [
              Vue.h('div', { class: 'panel-head' }, [
                Vue.h('h3', { class: 'panel-title' }, `部署入口 (${jenkinsTargets.value.length})`),
                Vue.h('div', { class: 'btns' }, [
                  Vue.h('input', {
                    class: 'input',
                    style: 'min-width: 240px;',
                    value: targetSearch.value,
                    onInput: (e) => { targetSearch.value = e?.target?.value || '' },
                    placeholder: '搜索入口（名称 / 方案 / Job）'
                  }),
                  Vue.h('button', { class: 'btn ghost', onClick: loadJenkinsTargets }, '查询'),
                  Vue.h('button', { class: 'btn ghost', onClick: () => openTargetEditor() }, '新增入口')
                ])
              ]),
              Vue.h('div', { class: 'panel-body' }, [
                (jenkinsTargets.value || []).length
                  ? Vue.h('div', { class: 'dense-table-wrap' }, [
                    renderDenseTableHead(['部署入口', '登录方案', '地址 / Job', '操作'], 'dense-table--targets'),
                    Vue.h('div', { class: 'dense-table-body' }, (jenkinsTargets.value || []).map((item) => renderJenkinsTargetRow(item)))
                  ])
                  : Vue.h('div', { class: 'empty-state' }, '还没有部署入口。先新增入口，后续部署方案可以直接复用。')
              ])
            ])
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: closeTargetConfig }, '关闭')
          ])
        ])
      ])) : null,

      targetEditorVisible.value ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: () => { targetEditorVisible.value = false } }, [
        Vue.h('div', { class: 'modal-card', onClick: (event) => event.stopPropagation() }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'panel-title' }, targetForm.id ? '编辑部署入口' : '新增部署入口')
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '主机名称'),
                optionInput('jenkins-name', targetForm.name, (v) => { targetForm.name = v }, targetNameOptions.value)
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '默认 Job'),
                optionInput('jenkins-job', targetForm.defaultJobName, (v) => { targetForm.defaultJobName = v }, targetJobOptions.value)
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, 'Chromium 方案'),
                optionInput('jenkins-session-template', targetForm.sessionTemplateId, (v) => { targetForm.sessionTemplateId = v }, targetSessionTemplateOptions.value, {
                  selectFirstByDefault: true
                })
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, '推导出的 Jenkins 地址'),
                Vue.h('input', {
                  class: 'input',
                  value: targetDerivedBaseUrl.value,
                  readOnly: true,
                  placeholder: '由登录地址自动推导'
                })
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, '备注'),
                Vue.h('textarea', {
                  class: 'textarea',
                  value: String(targetForm.notes || ''),
                  onInput: (e) => { targetForm.notes = e?.target?.value || '' }
                })
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, 'Jenkins 账号名称'),
                optionInput('jenkins-account-name', accountForm.name, (v) => { accountForm.name = v }, (jenkinsAccounts.value || []).map((item) => item?.name))
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, 'Jenkins 用户名'),
                optionInput('jenkins-account-username', accountForm.username, (v) => { accountForm.username = v }, (jenkinsAccounts.value || []).map((item) => item?.username))
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, 'Jenkins 密码 / Token'),
                Vue.h('input', {
                  class: 'input',
                  type: 'password',
                  value: accountForm.token,
                  onInput: (e) => { accountForm.token = e?.target?.value || '' },
                  placeholder: '仅本地存储'
                })
              ])
            ])
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: () => { targetEditorVisible.value = false } }, '关闭'),
            Vue.h('button', {
              class: 'btn ghost',
              onClick: () => generateTargetLoginProvider({
                id: targetForm.id,
                name: targetForm.name,
                baseUrl: targetDerivedBaseUrl.value,
                sessionTemplateId: targetForm.sessionTemplateId,
                defaultJobName: targetForm.defaultJobName
              }),
              disabled: !String(targetForm.sessionTemplateId || '').trim() || !String(targetDerivedBaseUrl.value || '').trim() || runningAction.value === `generate-login-provider:${targetForm.id || targetForm.sessionTemplateId || ''}`
            }, runningAction.value === `generate-login-provider:${targetForm.id || targetForm.sessionTemplateId || ''}` ? '生成中...' : '生成登录器'),
            Vue.h('button', { class: 'btn ghost', onClick: () => setDefaultJenkinsAccount(), disabled: runningAction.value.startsWith('default-jenkins-account:') }, '设为默认账号'),
            Vue.h('button', { class: 'btn danger', onClick: () => deleteJenkinsAccount(), disabled: !String(accountForm.id || '').trim() || runningAction.value.startsWith('delete-jenkins-account:') }, '删除账号'),
            Vue.h('button', { class: 'btn', onClick: saveJenkinsAccount, disabled: runningAction.value === 'save-jenkins-account' }, runningAction.value === 'save-jenkins-account' ? '保存中...' : '保存账号'),
            Vue.h('button', { class: 'btn', onClick: saveTarget, disabled: savingTarget.value }, savingTarget.value ? '保存中...' : '保存主机')
          ])
        ])
      ])) : null,

      deployEditorVisible.value ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: () => { deployEditorVisible.value = false; deployEditorInfoVisible.value = false } }, [
        Vue.h('div', { class: 'modal-card modal-card--wide', onClick: (event) => event.stopPropagation() }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'header-title-row' }, [
              Vue.h('div', { class: 'panel-title' }, deployProfileForm.id ? '编辑部署方案' : '新增部署方案'),
              renderInfoButton(
                deployEditorInfoVisible.value,
                () => { deployEditorInfoVisible.value = !deployEditorInfoVisible.value },
                deployEditorInfoVisible.value ? '收起说明' : '查看说明'
              )
            ])
          ]),
          Vue.h('div', { class: 'modal-body' }, [
              deployEditorInfoVisible.value
              ? renderInfoPanel('部署编辑说明', [
                '这里保存的是可复用的部署配置，不是只作用于一次运行。',
                '只要填 Job URL 和账号，就可以先完成一版可用配置。',
                '如果需要精确参数，再先读取 Job 参数后保存。'
              ])
              : null,
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '配置名称'),
                Vue.h('input', {
                  class: 'input',
                  value: String(deployProfileForm.name || ''),
                  onInput: (e) => { deployProfileForm.name = e?.target?.value || '' },
                  placeholder: '例如：SIT3 Admin'
                })
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '部署入口（推荐）'),
                optionInput('deploy-target-id', deployForm.targetId, (v) => {
                  deployForm.targetId = String(v || '')
                  if (v) selectedTargetId.value = String(v || '')
                }, projectJenkinsTargetOptions.value)
              ]),
              deployTargetSummaryItems.value.length
                ? Vue.h('div', { class: 'field full' }, [
                  renderInfoPanel('当前部署入口', deployTargetSummaryItems.value)
                ])
                : null,
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '关联项目'),
                optionInput('deploy-profile-project-id', deployProfileForm.projectId, (v) => {
                  deployProfileForm.projectId = v
                  if (v) deployProjectId.value = String(v)
                }, deployProjectOptions.value)
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '部署账号'),
                optionInput('deploy-account-id', deployForm.jenkinsAccountId, (v) => {
                  deployForm.jenkinsAccountId = v
                  const account = (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(v || ''))
                  if (account) useJenkinsAccount(account)
                }, deployAccountOptions.value, {
                  selectFirstByDefault: true
                })
              ]),
              (filteredDeployProfileOptions.value || []).length
                ? Vue.h('div', { class: 'field full' }, [
                  Vue.h('label', {}, '从已有配置载入（可选）'),
                  optionInput('deploy-profile-id', deployProfileForm.id, (v) => {
                    deployProfileForm.id = v
                    selectedDeployProfileId.value = String(v || '')
                    const profile = getDeployProfileById(v)
                    if (profile) useDeployProfile(profile)
                  }, filteredDeployProfileOptions.value)
                ])
                : null,
              Vue.h('div', { class: 'field full' }, [
                Vue.h('div', { class: 'header-title-row' }, [
                  Vue.h('label', {}, 'Jenkins Job URL'),
                  renderInfoButton(
                    deployEditorInfoVisible.value,
                    () => { deployEditorInfoVisible.value = !deployEditorInfoVisible.value },
                    deployEditorInfoVisible.value ? '收起说明' : '查看说明'
                  )
                ]),
                Vue.h('input', {
                  class: 'input',
                  value: String(deployForm.jobUrl || ''),
                  onInput: (e) => { deployForm.jobUrl = e?.target?.value || '' },
                  placeholder: EXAMPLE_JOB_BUILD_URL
                })
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '参数模式'),
                Vue.h('select', {
                  class: 'select',
                  value: deployForm.paramMode,
                  onChange: (e) => { setDeployParamMode(e?.target?.value || 'none') }
                }, [
                  Vue.h('option', { value: 'none' }, '无需参数'),
                  Vue.h('option', { value: 'quick' }, '快速参数'),
                  Vue.h('option', { value: 'job', disabled: !hasLoadedJobParameters.value }, hasLoadedJobParameters.value ? `按 Job 参数（${jobParameterDefinitions.value.length}项）` : '按 Job 参数（先读取）')
                ])
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '设为项目默认'),
                Vue.h('label', { class: 'checkbox-line' }, [
                  Vue.h('input', {
                    type: 'checkbox',
                    checked: Boolean(deployProfileForm.setAsProjectDefault),
                    onChange: (e) => { deployProfileForm.setAsProjectDefault = Boolean(e?.target?.checked) }
                  }),
                  Vue.h('span', {}, '保存时绑定为项目默认')
                ])
              ]),
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'ENV_PROFILE'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.envProfile,
                    onChange: (e) => { deployForm.envProfile = e?.target?.value || 'sit1' }
                  }, QUICK_DEPLOY_PARAMETER_DEFINITIONS[0].choices.map((choice) => Vue.h('option', { value: choice }, choice)))
                ])
                : null,
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'IS_BUILD_ADMIN'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.isBuildAdmin,
                    onChange: (e) => { deployForm.isBuildAdmin = e?.target?.value || '是' }
                  }, ['是', '否'].map((choice) => Vue.h('option', { value: choice }, choice)))
                ])
                : null,
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'IS_BUILD_MOBILE'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.isBuildMobile,
                    onChange: (e) => { deployForm.isBuildMobile = e?.target?.value || '是' }
                  }, ['是', '否'].map((choice) => Vue.h('option', { value: choice }, choice)))
                ])
                : null,
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'IS_GRAY'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.isGray,
                    onChange: (e) => { deployForm.isGray = e?.target?.value || '否' }
                  }, ['否', '是'].map((choice) => Vue.h('option', { value: choice }, choice)))
                ])
                : null,
              deployForm.paramMode === 'job' && hasLoadedJobParameters.value
                ? jobParameterDefinitions.value.map((parameter) => renderJobParameterField(parameter))
                : null,
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, '配置备注'),
                Vue.h('textarea', {
                  class: 'textarea',
                  value: String(deployProfileForm.notes || ''),
                  onInput: (e) => { deployProfileForm.notes = e?.target?.value || '' },
                  placeholder: '记录环境说明、参数约束和注意事项'
                })
              ])
            ])
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: describeJenkinsJob, disabled: runningAction.value === 'jenkins-describe' }, runningAction.value === 'jenkins-describe' ? '读取中...' : '读取 Job 参数'),
            Vue.h('button', { class: 'btn ghost', onClick: queryBuild, disabled: runningAction.value === 'jenkins-query' }, runningAction.value === 'jenkins-query' ? '查询中...' : '查询构建'),
            Vue.h('button', { class: 'btn', onClick: triggerDeploy, disabled: runningAction.value === 'jenkins-trigger' }, runningAction.value === 'jenkins-trigger' ? '部署中...' : '立即部署'),
            Vue.h('button', { class: 'btn ghost', onClick: () => saveDeployProfileAction({ saveAs: true }), disabled: savingDeployProfile.value }, '另存为'),
            Vue.h('button', { class: 'btn', onClick: () => saveDeployProfileAction({ saveAs: false }), disabled: savingDeployProfile.value }, savingDeployProfile.value ? '保存中...' : '保存配置')
          ])
        ])
      ])) : null,

      buildTrack.open ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: () => { resetBuildTrack() } }, [
        Vue.h('div', { class: 'modal-card modal-card--wide', onClick: (event) => event.stopPropagation() }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', {}, [
              Vue.h('div', { class: 'panel-title' }, `部署跟踪 · ${buildTrack.title || buildTrack.jobName || '-'}`),
              Vue.h('div', { class: 'hint' }, buildTrack.lastUpdatedAt ? `最近刷新 ${toDisplayTime(buildTrack.lastUpdatedAt)}` : '等待 Jenkins 返回状态')
            ]),
            Vue.h('div', { class: 'build-track-status', 'data-state': buildTrack.status }, buildTrack.statusLabel)
          ]),
          Vue.h('div', { class: 'modal-body build-track-grid' }, [
            buildTrack.error ? Vue.h('div', { class: 'error' }, buildTrack.error) : null,
            Vue.h('div', { class: 'build-track-summary' }, [
              Vue.h('div', { class: 'build-track-card' }, [
                Vue.h('div', { class: 'label' }, '任务'),
                Vue.h('div', { class: 'value' }, buildTrack.jobName || '-')
              ]),
              Vue.h('div', { class: 'build-track-card' }, [
                Vue.h('div', { class: 'label' }, '主机 / 账号'),
                Vue.h('div', { class: 'value' }, `${buildTrack.targetName || '-'} / ${buildTrack.accountName || '-'}`)
              ]),
              Vue.h('div', { class: 'build-track-card' }, [
                Vue.h('div', { class: 'label' }, 'Queue'),
                Vue.h('div', { class: 'value' }, formatBuildTrackQueueValue(buildTrack)),
                isWebUrl(buildTrack.queueLocation)
                  ? Vue.h('div', { class: 'btns' }, [
                    Vue.h('button', { class: 'btn ghost', type: 'button', onClick: () => openExternalUrl(buildTrack.queueLocation) }, '打开排队项')
                  ])
                  : null
              ]),
              Vue.h('div', { class: 'build-track-card' }, [
                Vue.h('div', { class: 'label' }, 'Build'),
                Vue.h('div', { class: 'value' }, formatBuildTrackBuildValue(buildTrack)),
                isWebUrl(buildTrack.buildUrl)
                  ? Vue.h('div', { class: 'btns' }, [
                    Vue.h('button', { class: 'btn ghost', type: 'button', onClick: () => openExternalUrl(buildTrack.buildUrl) }, '打开构建')
                  ])
                  : null
              ])
            ]),
            Vue.h('div', { class: 'build-track-console' }, [
              Vue.h('div', { class: 'build-track-console-head' }, [
                Vue.h('div', { class: 'label' }, buildTrack.consoleTruncated ? '运行日志（已截断）' : '运行日志'),
                Vue.h('div', { class: 'btns' }, [
                  isWebUrl(buildTrack.consoleUrl)
                    ? Vue.h('button', { class: 'btn ghost', type: 'button', onClick: () => openExternalUrl(buildTrack.consoleUrl) }, '打开日志')
                    : null,
                  Vue.h('button', { class: 'btn ghost', onClick: () => refreshBuildTrack({ silent: false }), disabled: buildTrack.polling }, '刷新')
                ])
              ]),
              Vue.h('pre', { class: 'build-track-console-text' }, buildTrack.consoleText || '暂无日志输出')
            ])
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: () => refreshBuildTrack({ silent: false }) }, '立即刷新'),
            Vue.h('button', { class: 'btn ghost', onClick: () => {
              if (buildTrack.polling) stopBuildTrackPolling()
              else scheduleBuildTrackRefresh()
            } }, buildTrack.polling ? '暂停轮询' : '恢复轮询'),
            Vue.h('button', { class: 'btn', onClick: () => resetBuildTrack() }, '关闭')
          ])
        ])
      ])) : null,

      hasOutput.value ? Vue.h('section', { class: 'panel' }, [
        Vue.h('div', { class: 'panel-head' }, [
          Vue.h('h3', { class: 'panel-title' }, '处理结果')
        ]),
        Vue.h('div', { class: 'panel-body' }, [
          Vue.h('pre', { class: 'result-box' }, outputText.value)
        ])
      ]) : null
    ])
  }
}
}

export default createDevOpsHubPage({ pageMode: 'jenkins' })
