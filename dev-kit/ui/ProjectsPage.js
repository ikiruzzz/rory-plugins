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

function summarizeDeployParamsText(paramsText) {
  const raw = String(paramsText || '').trim()
  if (!raw || raw === '{}' || raw === '[]') return '无参数'
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const entries = Object.entries(parsed)
      if (!entries.length) return '无参数'
      const summary = entries
        .slice(0, 4)
        .map(([key, value]) => `${key}=${typeof value === 'string' ? value : summarizeInlineText(safeStringify(value), 24)}`)
        .join(' · ')
      return entries.length > 4 ? `${summary} · ...` : summary
    }
  } catch {}
  return summarizeInlineText(raw, 160) || '无参数'
}

function readLocalStorageJson(key, fallback) {
  try {
    const storage = window?.localStorage
    if (!storage) return fallback
    const raw = storage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

function writeLocalStorageJson(key, value) {
  try {
    const storage = window?.localStorage
    if (!storage) return
    storage.setItem(key, JSON.stringify(value))
  } catch {}
}

function renderModalInBody(node) {
  if (!node || !Vue?.Teleport) return node
  return Vue.h(Vue.Teleport, { to: 'body' }, [node])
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

function normalizeArtifactDownloadMode(value) {
  const mode = String(value || 'off').trim().toLowerCase()
  if (mode === 'manual' || mode === 'auto') return mode
  return 'off'
}

function normalizeArtifactDownloadType(value) {
  const type = String(value || 'jenkinsArchive').trim().replace(/[\s_-]+/g, '').toLowerCase()
  if (!type || type === 'jenkinsarchive' || type === 'archive') return 'jenkinsArchive'
  if (type === 'jenkinspathfile' || type === 'jenkinspath' || type === 'workspacefile' || type === 'jenkinsworkspacefile') return 'jenkinsPathFile'
  return 'jenkinsArchive'
}

function getArtifactDownloadModeLabel(value) {
  const mode = normalizeArtifactDownloadMode(value)
  if (mode === 'manual') return '手动下载'
  if (mode === 'auto') return '自动下载'
  return '关闭'
}

function getArtifactDownloadTypeLabel(value) {
  const type = normalizeArtifactDownloadType(value)
  if (type === 'jenkinsArchive') return 'Jenkins 归档产物'
  if (type === 'jenkinsPathFile') return 'Jenkins 路径文件'
  return 'Jenkins 归档产物'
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
  getJenkinsBuildProgress: 'devopsGetJenkinsBuildProgress',
  downloadJenkinsArtifacts: 'devopsDownloadJenkinsArtifacts'
}

const FIXED_DEPLOY_TEMPLATE = Object.freeze({
  timeoutMs: 45000,
  buildSelector: 'lastBuild'
})

const ARTIFACT_DOWNLOAD_MODES = Object.freeze([
  { value: 'off', label: '关闭' },
  { value: 'manual', label: '手动下载' },
  { value: 'auto', label: '自动下载' }
])

const ARTIFACT_DOWNLOAD_TYPES = Object.freeze([
  { value: 'jenkinsArchive', label: 'Jenkins 归档产物' },
  { value: 'jenkinsPathFile', label: 'Jenkins 路径文件' }
])

const EXAMPLE_JOB_BUILD_URL = 'https://jenkins.example.com/job/Frontend/job/demo-admin-portal/build?delay=0sec'
const QUICK_DEPLOY_PARAMETER_DEFINITIONS = Object.freeze([
  { name: 'ENV_PROFILE', type: 'choice', description: '请选择部署环境', choices: ['sit1', 'sit3', 'uat1', 'uat2', 'uat3', 'dc1', 'dc2', 'pet'] },
  { name: 'IS_BUILD_ADMIN', type: 'choice', description: '是否编译打包后管端页面', choices: ['是', '否'] },
  { name: 'IS_BUILD_MOBILE', type: 'choice', description: '是否编译打包移动端页面', choices: ['是', '否'] },
  { name: 'IS_GRAY', type: 'choice', description: '是否是灰度环境', choices: ['否', '是'] }
])
const DEPLOY_TRACK_STORAGE_KEY = 'mywork:projects:deploy-history:v1'
const DEPLOY_TRACK_HISTORY_LIMIT = 5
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
  if (raw.includes('branch required for worktree pull')) return '使用 worktree 拉取时必须明确选择分支。'
  if (raw.includes('branch required for worktree mode')) return '使用 worktree 时必须提供分支。'
  if (raw.includes('branch already checked out in main worktree')) return '该分支当前就在主工作区，不能再创建独立 worktree。'
  if (raw.includes('branch already checked out in another worktree')) return '该分支已经在其他 worktree 中检出，请直接复用或改成别的路径。'
  if (raw.includes('worktree path already registered for branch')) return '这个 worktree 路径已经被其他分支占用，请换一个路径。'
  if (raw.includes('worktree path already exists')) return 'worktree 路径已存在，请换一个新的目录。'
  if (raw.includes('branch not found for worktree')) return '没有找到对应分支，无法创建 worktree，请先确认分支名或先同步远程分支。'
  if (raw.includes('worktreePath or branch required for remove-worktree')) return '移除 worktree 时至少要提供路径或分支。'
  if (raw.includes('cannot remove main worktree')) return '主工作区不能直接从这里移除。'
  if (raw.includes('worktree not found')) return '没有找到对应的 worktree，请先刷新列表。'
  if (raw.includes('workspace not found')) return '没有找到工作目录，请检查路径后重试。'
  if (raw.includes('baseUrl required')) return '缺少 Jenkins 地址，请先补充部署入口。'
  if (raw.includes('jobName required') || raw.includes('invalid jobName')) return '缺少可用的 Job 信息，请检查 Job 地址或名称。'
  if (raw.includes('current build has no artifacts')) return '当前构建还没有可下载的产物。'
  if (raw.includes('artifact download pathTemplate required')) return '请先填写 Jenkins 产物路径模板。'
  if (raw.includes('artifact download pathTemplate has unresolved placeholders')) return '产物路径模板里还有未替换的变量，请检查。'
  if (raw.includes('artifact download pathTemplate cannot include')) return '产物路径模板不能包含 ..，请改成当前构建目录下的相对路径。'
  if (raw.includes('artifact download buildUrl required')) return '当前构建缺少 buildUrl，暂时不能按路径下载。'
  if (raw.includes('artifact download type not supported')) return '当前产物下载方式暂不支持。'
  if (raw.includes('download artifact failed')) return '下载构建产物失败，请稍后重试。'
  if (raw.includes('artifact download outputDir cannot include')) return '下载目录不能包含 ..，请换一个目录。'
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

function normalizeGitBranchName(value) {
  const text = String(value || '').replace(/^\*\s+/, '').trim()
  if (!text || text.includes(' -> ')) return ''
  return text.replace(/^remotes\/[^/]+\//, '')
}

function isBranchLikeParameterName(value) {
  const normalized = String(value || '').trim().toLowerCase()
  return normalized === 'branch'
    || normalized === 'branchname'
    || normalized === 'gitbranch'
    || normalized === 'git_branch'
}

function extractGitBranchOptions(result) {
  const directBranches = Array.isArray(result?.branches) ? result.branches : []
  const fromStdout = String(result?.stdout || '')
    .split(/\r?\n/g)
    .map((item) => normalizeGitBranchName(item))
    .filter(Boolean)
  return Array.from(new Set(
    [...directBranches, ...fromStdout]
      .map((item) => normalizeGitBranchName(item))
      .filter(Boolean)
  ))
}

function formatDeployTrackParamsText(params) {
  if (!params || typeof params !== 'object' || Array.isArray(params) || !Object.keys(params).length) {
    return '无参数'
  }
  return safeStringify(params)
}

function formatRunningAction(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (text.startsWith('delete-project:')) return '正在删除项目'
  if (text.startsWith('delete-target:')) return '正在删除部署入口'
  if (text === 'save-jenkins-account') return '正在保存 Jenkins 账号'
  if (text.startsWith('delete-jenkins-account:')) return '正在删除 Jenkins 账号'
  if (text.startsWith('default-jenkins-account:')) return '正在切换默认 Jenkins 账号'
  if (text === 'scan-repos') return '正在扫描仓库'
  if (text.startsWith('save-scanned:all')) return '正在批量加入项目'
  if (text.startsWith('save-scanned:')) return '正在加入项目'
  if (text.startsWith('git:')) return '正在执行 Git 操作'
  if (text.startsWith('delete-deploy-profile:')) return '正在删除部署方案'
  if (text.startsWith('deploy-profile:')) return '正在执行部署方案'
  if (text.startsWith('sync-deploy-profile:')) return '正在同步部署参数'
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
      '先导入本机设置或扫描仓库，再把常用仓库保存成项目。',
      '部署入口负责保存 Jenkins 地址和默认 Job，部署方案负责保存参数与账号。',
      '只有需要查看原始结果时，底部才会显示处理结果。'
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
      '部署历史会保留最近 5 次的状态、时间和参数快照。'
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
    const deployConsoleVisible = Vue.ref(false)
    const deployProfileListVisible = Vue.ref(false)
    const deployEditorVisible = Vue.ref(false)
    const deployEditorInfoVisible = Vue.ref(false)
    const targetConfigVisible = Vue.ref(false)
    const targetEditorVisible = Vue.ref(false)
    const projectEditorVisible = Vue.ref(false)
    const projectEditorMode = Vue.ref('create')
    const gitOpsVisible = Vue.ref(false)
    const branchOpsVisible = Vue.ref(false)
    const pageInfoVisible = Vue.ref(false)
    const deployPanelInfoVisible = Vue.ref(false)
    const deployRunInfoVisible = Vue.ref(false)
    const repoScanInfoVisible = Vue.ref(false)
    const branchOpsInfoVisible = Vue.ref(false)
    const branchOpsLoading = Vue.ref(false)
    const branchOpsWorktreeLoading = Vue.ref(false)
    const deployBranchLoading = Vue.ref(false)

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
      artifactDownloadType: 'jenkinsArchive',
      artifactDownloadMode: 'off',
      artifactDownloadOutputDir: '',
      artifactDownloadPathTemplate: '',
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

    const branchOpsForm = Vue.reactive({
      projectId: '',
      action: 'pull',
      branch: '',
      targetBranch: '',
      executionMode: 'repo',
      worktreePath: '',
      remote: 'origin',
      timeoutMs: 60000,
      pullBeforeMerge: true
    })
    const branchOpsProjectName = Vue.ref('')
    const branchOpsProjectPath = Vue.ref('')
    const branchOpsDefaultBranch = Vue.ref('')
    const branchOpsCurrentBranch = Vue.ref('')
    const branchOpsBranches = Vue.ref([])
    const branchOpsWorktrees = Vue.ref([])
    const deployProjectBranches = Vue.ref([])
    const deployProjectCurrentBranch = Vue.ref('')
    const deployProjectBranchProjectId = Vue.ref('')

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
    const buildTrack = Vue.reactive({
      open: false,
      historyId: '',
      deployedAt: '',
      paramsText: '无参数',
      profileId: '',
      profileName: '',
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
      artifactCount: 0,
      artifactDownloadType: 'jenkinsArchive',
      artifactDownloadMode: 'off',
      artifactDownloadOutputDir: '',
      artifactDownloadPathTemplate: '',
      artifactDownloadState: 'idle',
      artifactDownloadDir: '',
      artifactDownloadFileCount: 0,
      artifactDownloadedAt: '',
      artifactDownloadError: '',
      polling: false,
      error: '',
      lastUpdatedAt: ''
    })
    const deployTrackHistory = Vue.reactive({})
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

    const setOutput = (value) => {
      outputText.value = safeStringify(value)
    }

    const openPath = async (targetPath, successText = '') => {
      try {
        const pathValue = String(targetPath || '').trim()
        if (!pathValue) return
        const ipc = window.electron?.ipcRenderer
        if (!ipc?.invoke) {
          throw new Error('IPC 通道不可用')
        }
        const result = await ipc.invoke('shell:openPath', pathValue)
        if (result) {
          throw new Error(result)
        }
        if (successText) {
          statusText.value = successText
        }
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      }
    }

    const findProjectById = (projectId) => {
      const targetId = String(projectId || '').trim()
      if (!targetId) return null
      return (projects.value || []).find((item) => String(item?.id || '') === targetId) || null
    }

    const chooseDirectory = async (defaultPath = '') => {
      const dialog = window.electron?.dialog
      if (!dialog?.showOpenDialog) {
        errorText.value = '当前环境不支持选择目录'
        return ''
      }
      try {
        const result = await dialog.showOpenDialog({
          properties: ['openDirectory', 'createDirectory'],
          defaultPath: String(defaultPath || '').trim() || undefined
        })
        if (result?.canceled || !result?.filePaths?.length) return ''
        return String(result.filePaths[0] || '')
      } catch (error) {
        errorText.value = formatUserFacingError(error)
        return ''
      }
    }

    const chooseArtifactDownloadOutputDir = async () => {
      errorText.value = ''
      const project = findProjectById(deployProfileForm.projectId || deployProjectId.value || selectedProjectId.value)
      const defaultPath = String(
        deployProfileForm.artifactDownloadOutputDir
        || project?.localPath
        || workspacePath.value
        || ''
      ).trim()
      const selectedPath = await chooseDirectory(defaultPath)
      if (!selectedPath) return
      deployProfileForm.artifactDownloadOutputDir = selectedPath
      statusText.value = `已选择产物目录: ${selectedPath}`
    }

    const buildArtifactDownloadPayload = (profile) => ({
      artifactDownloadType: normalizeArtifactDownloadType(profile?.artifactDownload?.type || deployProfileForm.artifactDownloadType),
      artifactDownloadMode: normalizeArtifactDownloadMode(profile?.artifactDownload?.mode || deployProfileForm.artifactDownloadMode),
      artifactDownloadOutputDir: String(profile?.artifactDownload?.outputDir || deployProfileForm.artifactDownloadOutputDir || '').trim(),
      artifactDownloadPathTemplate: String(profile?.artifactDownload?.pathTemplate || deployProfileForm.artifactDownloadPathTemplate || '').trim()
    })

    const applyBuildTrackArtifactDownloadResult = (source, result = {}, errorMessage = '') => {
      source.artifactDownloadState = errorMessage ? 'failed' : 'succeeded'
      source.artifactDownloadDir = errorMessage ? '' : String(result?.downloadDir || '')
      source.artifactDownloadFileCount = errorMessage ? 0 : Number(result?.artifactCount || result?.files?.length || 0)
      source.artifactDownloadedAt = errorMessage ? '' : String(result?.downloadedAt || new Date().toISOString())
      source.artifactDownloadError = String(errorMessage || '')
    }

    const stopBuildTrackPolling = () => {
      if (buildTrackTimer) {
        clearTimeout(buildTrackTimer)
        buildTrackTimer = null
      }
      buildTrack.polling = false
    }

    const getBuildTrackHistoryKey = (meta = {}) => {
      const profileId = String(meta?.profileId || '').trim()
      if (profileId) return `profile:${profileId}`
      const jobName = String(meta?.jobName || '').trim()
      const targetKey = String(meta?.targetId || meta?.baseUrl || '').trim()
      if (!jobName || !targetKey) return ''
      return `job:${targetKey}::${jobName}`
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

    const getDeployTrackSortTime = (snapshot = {}) => {
      const deployedAt = Date.parse(String(snapshot?.deployedAt || ''))
      if (Number.isFinite(deployedAt)) return deployedAt
      const updatedAt = Date.parse(String(snapshot?.lastUpdatedAt || ''))
      if (Number.isFinite(updatedAt)) return updatedAt
      return 0
    }

    const sortDeployTrackSnapshots = (items = []) => (
      items
        .slice()
        .sort((left, right) => getDeployTrackSortTime(right) - getDeployTrackSortTime(left))
    )

    const normalizeDeployTrackSnapshot = (snapshot = {}) => {
      const source = snapshot && typeof snapshot === 'object' ? snapshot : {}
      const deployedAt = String(source.deployedAt || source.startedAt || source.lastUpdatedAt || new Date().toISOString())
      const profileKey = String(source.profileId || source.targetId || source.baseUrl || 'deploy')
      const jobKey = String(source.jobName || 'job')
      return {
        historyId: String(source.historyId || `${profileKey}::${jobKey}::${deployedAt}`),
        deployedAt,
        paramsText: String(source.paramsText || formatDeployTrackParamsText(source.parameterValues)),
        profileId: String(source.profileId || ''),
        profileName: String(source.profileName || ''),
        title: String(source.title || source.profileName || source.jobName || 'Jenkins 部署'),
        targetName: String(source.targetName || ''),
        accountName: String(source.accountName || ''),
        targetId: String(source.targetId || ''),
        baseUrl: String(source.baseUrl || ''),
        sessionTemplateId: String(source.sessionTemplateId || ''),
        jenkinsAccountId: String(source.jenkinsAccountId || ''),
        jobName: String(source.jobName || ''),
        queueLocation: String(source.queueLocation || ''),
        buildUrl: String(source.buildUrl || ''),
        buildNumber: Number.isFinite(Number(source.buildNumber)) ? Number(source.buildNumber) : null,
        phase: String(source.phase || 'unknown'),
        status: String(source.status || 'unknown'),
        statusLabel: String(source.statusLabel || getBuildTrackStatusLabel(source.status, source.phase)),
        queueWhy: String(source.queueWhy || ''),
        buildResult: String(source.buildResult || ''),
        artifactCount: Number.isFinite(Number(source.artifactCount)) ? Number(source.artifactCount) : 0,
        artifactDownloadType: normalizeArtifactDownloadType(source.artifactDownloadType),
        artifactDownloadMode: normalizeArtifactDownloadMode(source.artifactDownloadMode),
        artifactDownloadOutputDir: String(source.artifactDownloadOutputDir || ''),
        artifactDownloadPathTemplate: String(source.artifactDownloadPathTemplate || ''),
        artifactDownloadState: String(source.artifactDownloadState || 'idle'),
        artifactDownloadDir: String(source.artifactDownloadDir || ''),
        artifactDownloadFileCount: Number.isFinite(Number(source.artifactDownloadFileCount)) ? Number(source.artifactDownloadFileCount) : 0,
        artifactDownloadedAt: String(source.artifactDownloadedAt || ''),
        artifactDownloadError: String(source.artifactDownloadError || ''),
        error: String(source.error || ''),
        lastUpdatedAt: String(source.lastUpdatedAt || '')
      }
    }

    const normalizeDeployTrackHistory = (history = {}) => {
      const source = history && typeof history === 'object' ? history : {}
      const nextHistory = {}
      Object.entries(source).forEach(([key, value]) => {
        const items = Array.isArray(value) ? value : (value && typeof value === 'object' ? [value] : [])
        const normalizedItems = sortDeployTrackSnapshots(
          items
            .map((item) => normalizeDeployTrackSnapshot(item))
            .filter((item) => String(item.historyId || '').trim())
        ).slice(0, DEPLOY_TRACK_HISTORY_LIMIT)
        if (normalizedItems.length) {
          nextHistory[key] = normalizedItems
        }
      })
      return nextHistory
    }

    const replaceDeployTrackHistory = (nextHistory = {}) => {
      Object.keys(deployTrackHistory).forEach((key) => {
        if (!Object.prototype.hasOwnProperty.call(nextHistory, key)) {
          delete deployTrackHistory[key]
        }
      })
      Object.entries(nextHistory).forEach(([key, items]) => {
        deployTrackHistory[key] = items
      })
    }

    const persistDeployTrackHistory = () => {
      writeLocalStorageJson(
        DEPLOY_TRACK_STORAGE_KEY,
        normalizeDeployTrackHistory(toPlainData(deployTrackHistory, {}))
      )
    }

    const loadDeployTrackHistory = () => {
      replaceDeployTrackHistory(
        normalizeDeployTrackHistory(readLocalStorageJson(DEPLOY_TRACK_STORAGE_KEY, {}))
      )
    }

    const snapshotBuildTrack = () => normalizeDeployTrackSnapshot({
      historyId: String(buildTrack.historyId || ''),
      deployedAt: String(buildTrack.deployedAt || ''),
      paramsText: String(buildTrack.paramsText || '无参数'),
      profileId: String(buildTrack.profileId || ''),
      profileName: String(buildTrack.profileName || ''),
      title: String(buildTrack.title || ''),
      targetName: String(buildTrack.targetName || ''),
      accountName: String(buildTrack.accountName || ''),
      targetId: String(buildTrack.targetId || ''),
      baseUrl: String(buildTrack.baseUrl || ''),
      sessionTemplateId: String(buildTrack.sessionTemplateId || ''),
      jenkinsAccountId: String(buildTrack.jenkinsAccountId || ''),
      jobName: String(buildTrack.jobName || ''),
      queueLocation: String(buildTrack.queueLocation || ''),
      buildUrl: String(buildTrack.buildUrl || ''),
      buildNumber: Number.isFinite(Number(buildTrack.buildNumber)) ? Number(buildTrack.buildNumber) : null,
      phase: String(buildTrack.phase || 'unknown'),
      status: String(buildTrack.status || 'unknown'),
      statusLabel: String(buildTrack.statusLabel || '等待中'),
      queueWhy: String(buildTrack.queueWhy || ''),
      buildResult: String(buildTrack.buildResult || ''),
      artifactCount: Number.isFinite(Number(buildTrack.artifactCount)) ? Number(buildTrack.artifactCount) : 0,
      artifactDownloadType: normalizeArtifactDownloadType(buildTrack.artifactDownloadType),
      artifactDownloadMode: normalizeArtifactDownloadMode(buildTrack.artifactDownloadMode),
      artifactDownloadOutputDir: String(buildTrack.artifactDownloadOutputDir || ''),
      artifactDownloadPathTemplate: String(buildTrack.artifactDownloadPathTemplate || ''),
      artifactDownloadState: String(buildTrack.artifactDownloadState || 'idle'),
      artifactDownloadDir: String(buildTrack.artifactDownloadDir || ''),
      artifactDownloadFileCount: Number.isFinite(Number(buildTrack.artifactDownloadFileCount)) ? Number(buildTrack.artifactDownloadFileCount) : 0,
      artifactDownloadedAt: String(buildTrack.artifactDownloadedAt || ''),
      artifactDownloadError: String(buildTrack.artifactDownloadError || ''),
      error: String(buildTrack.error || ''),
      lastUpdatedAt: String(buildTrack.lastUpdatedAt || '')
    })

    const rememberBuildTrackSnapshot = () => {
      const key = getBuildTrackHistoryKey(buildTrack)
      if (!key) return
      const nextSnapshot = snapshotBuildTrack()
      const currentHistory = Array.isArray(deployTrackHistory[key]) ? deployTrackHistory[key].slice() : []
      const existingIndex = currentHistory.findIndex((item) => String(item?.historyId || '') === nextSnapshot.historyId)
      if (existingIndex >= 0) {
        currentHistory.splice(existingIndex, 1, nextSnapshot)
      } else {
        currentHistory.unshift(nextSnapshot)
      }
      deployTrackHistory[key] = sortDeployTrackSnapshots(currentHistory).slice(0, DEPLOY_TRACK_HISTORY_LIMIT)
      persistDeployTrackHistory()
    }

    const patchDeployTrackSnapshot = (snapshot, patch = {}) => {
      const current = normalizeDeployTrackSnapshot(snapshot)
      const key = getBuildTrackHistoryKey(current)
      if (!key || !Array.isArray(deployTrackHistory[key])) return null
      const nextItems = deployTrackHistory[key].slice()
      const existingIndex = nextItems.findIndex((item) => String(item?.historyId || '') === String(current.historyId || ''))
      if (existingIndex < 0) return null
      const nextSnapshot = normalizeDeployTrackSnapshot({
        ...nextItems[existingIndex],
        ...patch
      })
      nextItems.splice(existingIndex, 1, nextSnapshot)
      deployTrackHistory[key] = sortDeployTrackSnapshots(nextItems).slice(0, DEPLOY_TRACK_HISTORY_LIMIT)
      if (String(buildTrack.historyId || '') === String(nextSnapshot.historyId || '')) {
        applyBuildTrackSnapshot(nextSnapshot, { open: buildTrack.open })
      }
      persistDeployTrackHistory()
      return nextSnapshot
    }

    const applyBuildTrackSnapshot = (snapshot = {}, { open = false } = {}) => {
      const source = normalizeDeployTrackSnapshot(snapshot)
      buildTrack.open = open === true
      buildTrack.historyId = String(source.historyId || '')
      buildTrack.deployedAt = String(source.deployedAt || '')
      buildTrack.paramsText = String(source.paramsText || '无参数')
      buildTrack.profileId = String(source.profileId || '')
      buildTrack.profileName = String(source.profileName || '')
      buildTrack.title = String(source.title || source.profileName || source.jobName || 'Jenkins 部署')
      buildTrack.targetName = String(source.targetName || '')
      buildTrack.accountName = String(source.accountName || '')
      buildTrack.targetId = String(source.targetId || '')
      buildTrack.baseUrl = String(source.baseUrl || '')
      buildTrack.sessionTemplateId = String(source.sessionTemplateId || '')
      buildTrack.jenkinsAccountId = String(source.jenkinsAccountId || '')
      buildTrack.jobName = String(source.jobName || '')
      buildTrack.queueLocation = String(source.queueLocation || '')
      buildTrack.buildUrl = String(source.buildUrl || '')
      buildTrack.buildNumber = Number.isFinite(Number(source.buildNumber)) ? Number(source.buildNumber) : null
      buildTrack.phase = String(source.phase || 'unknown')
      buildTrack.status = String(source.status || 'unknown')
      buildTrack.statusLabel = String(source.statusLabel || getBuildTrackStatusLabel(source.status, source.phase))
      buildTrack.queueWhy = String(source.queueWhy || '')
      buildTrack.buildResult = String(source.buildResult || '')
      buildTrack.artifactCount = Number.isFinite(Number(source.artifactCount)) ? Number(source.artifactCount) : 0
      buildTrack.artifactDownloadType = normalizeArtifactDownloadType(source.artifactDownloadType)
      buildTrack.artifactDownloadMode = normalizeArtifactDownloadMode(source.artifactDownloadMode)
      buildTrack.artifactDownloadOutputDir = String(source.artifactDownloadOutputDir || '')
      buildTrack.artifactDownloadPathTemplate = String(source.artifactDownloadPathTemplate || '')
      buildTrack.artifactDownloadState = String(source.artifactDownloadState || 'idle')
      buildTrack.artifactDownloadDir = String(source.artifactDownloadDir || '')
      buildTrack.artifactDownloadFileCount = Number.isFinite(Number(source.artifactDownloadFileCount)) ? Number(source.artifactDownloadFileCount) : 0
      buildTrack.artifactDownloadedAt = String(source.artifactDownloadedAt || '')
      buildTrack.artifactDownloadError = String(source.artifactDownloadError || '')
      buildTrack.error = String(source.error || '')
      buildTrack.lastUpdatedAt = String(source.lastUpdatedAt || '')
      buildTrack.polling = false
    }

    const getDeployTrackSnapshots = (profile) => {
      const key = getBuildTrackHistoryKey({ profileId: String(profile?.id || profile || '') })
      if (key && Array.isArray(deployTrackHistory[key])) return deployTrackHistory[key]
      return []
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
      buildTrack.artifactCount = Number.isFinite(Number(progress?.build?.artifactCount))
        ? Number(progress.build.artifactCount)
        : Number(Array.isArray(progress?.build?.artifacts) ? progress.build.artifacts.length : buildTrack.artifactCount || 0)
      buildTrack.lastUpdatedAt = new Date().toISOString()
      rememberBuildTrackSnapshot()
      if (!silent || buildTrack.phase === 'finished') {
        setOutput(progress)
      }
      if (buildTrack.phase === 'finished') {
        stopBuildTrackPolling()
        statusText.value = `${buildTrack.title || buildTrack.jobName || 'Jenkins 任务'} ${buildTrack.statusLabel}`
      }
    }

    const canDownloadTrackArtifacts = (snapshot) => {
      const source = normalizeDeployTrackSnapshot(snapshot)
      return ['jenkinsArchive', 'jenkinsPathFile'].includes(normalizeArtifactDownloadType(source.artifactDownloadType))
        && normalizeArtifactDownloadMode(source.artifactDownloadMode) !== 'off'
        && String(source.status || '') === 'succeeded'
        && (Boolean(String(source.buildUrl || '').trim()) || Number.isFinite(Number(source.buildNumber)))
    }

    const downloadBuildArtifacts = async (snapshot = buildTrack, { auto = false } = {}) => {
      const source = normalizeDeployTrackSnapshot(snapshot)
      if (!canDownloadTrackArtifacts(source)) return
      const nextState = {
        artifactDownloadState: 'downloading',
        artifactDownloadError: ''
      }
      patchDeployTrackSnapshot(source, nextState)
      if (String(buildTrack.historyId || '') === String(source.historyId || '')) {
        buildTrack.artifactDownloadState = 'downloading'
        buildTrack.artifactDownloadError = ''
        rememberBuildTrackSnapshot()
      }
      try {
        const artifactDownloadType = normalizeArtifactDownloadType(source.artifactDownloadType)
        if (!['jenkinsArchive', 'jenkinsPathFile'].includes(artifactDownloadType)) {
          throw new Error(`artifact download type not supported: ${artifactDownloadType}`)
        }
        const res = await invoke('downloadJenkinsArtifacts', {
          ...(String(source.profileId || '').trim() ? { profileId: String(source.profileId || '').trim() } : {}),
          ...(String(source.targetId || '').trim() ? { targetId: String(source.targetId || '').trim() } : {}),
          ...(String(source.baseUrl || '').trim() ? { baseUrl: String(source.baseUrl || '').trim() } : {}),
          ...(String(source.sessionTemplateId || '').trim() ? { sessionTemplateId: String(source.sessionTemplateId || '').trim() } : {}),
          ...(String(source.jenkinsAccountId || '').trim() ? { jenkinsAccountId: String(source.jenkinsAccountId || '').trim() } : {}),
          jobName: String(source.jobName || '').trim(),
          buildUrl: String(source.buildUrl || '').trim() || undefined,
          buildNumber: Number.isFinite(Number(source.buildNumber)) ? Number(source.buildNumber) : undefined,
          outputDir: String(source.artifactDownloadOutputDir || '').trim() || undefined,
          pathTemplate: String(source.artifactDownloadPathTemplate || '').trim() || undefined,
          artifactDownloadType,
          timeoutMs: FIXED_DEPLOY_TEMPLATE.timeoutMs
        })
        patchDeployTrackSnapshot(source, {
          artifactDownloadState: 'succeeded',
          artifactDownloadDir: String(res?.downloadDir || ''),
          artifactDownloadFileCount: Number(res?.artifactCount || res?.files?.length || 0),
          artifactDownloadedAt: String(res?.downloadedAt || new Date().toISOString()),
          artifactDownloadError: ''
        })
        if (String(buildTrack.historyId || '') === String(source.historyId || '')) {
          applyBuildTrackArtifactDownloadResult(buildTrack, res)
          rememberBuildTrackSnapshot()
        }
        setOutput(res)
        statusText.value = auto
          ? `构建成功，产物已自动下载 (${Number(res?.artifactCount || res?.files?.length || 0)} 个)`
          : `产物已下载 (${Number(res?.artifactCount || res?.files?.length || 0)} 个)`
      } catch (error) {
        const message = formatUserFacingError(error)
        patchDeployTrackSnapshot(source, {
          artifactDownloadState: 'failed',
          artifactDownloadDir: '',
          artifactDownloadFileCount: 0,
          artifactDownloadedAt: '',
          artifactDownloadError: message
        })
        if (String(buildTrack.historyId || '') === String(source.historyId || '')) {
          applyBuildTrackArtifactDownloadResult(buildTrack, {}, message)
          rememberBuildTrackSnapshot()
        }
        if (!auto) {
          errorText.value = message
        }
      }
    }

    const maybeAutoDownloadBuildArtifacts = async () => {
      if (normalizeArtifactDownloadMode(buildTrack.artifactDownloadMode) !== 'auto') return
      if (String(buildTrack.status || '') !== 'succeeded') return
      if (String(buildTrack.artifactDownloadState || 'idle') !== 'idle') return
      await downloadBuildArtifacts(buildTrack, { auto: true })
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
          includeConsole: false,
          timeoutMs: FIXED_DEPLOY_TEMPLATE.timeoutMs
        })
        buildTrack.error = ''
        applyBuildTrackProgress(res, { silent })
        await maybeAutoDownloadBuildArtifacts()
      } catch (error) {
        buildTrack.error = formatUserFacingError(error)
        buildTrack.lastUpdatedAt = new Date().toISOString()
        rememberBuildTrackSnapshot()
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
      applyBuildTrackSnapshot({
        ...meta,
        historyId: String(meta.historyId || ''),
        deployedAt: String(meta.deployedAt || new Date().toISOString()),
        paramsText: String(meta.paramsText || '无参数'),
        profileId: String(meta.profileId || ''),
        profileName: String(meta.profileName || ''),
        title: String(meta.title || meta.profileName || meta.jobName || 'Jenkins 部署'),
        jenkinsAccountId: String(meta.jenkinsAccountId || meta.accountId || ''),
        artifactCount: Number.isFinite(Number(meta.artifactCount)) ? Number(meta.artifactCount) : 0,
        artifactDownloadType: normalizeArtifactDownloadType(meta.artifactDownloadType),
        artifactDownloadMode: normalizeArtifactDownloadMode(meta.artifactDownloadMode),
        artifactDownloadOutputDir: String(meta.artifactDownloadOutputDir || ''),
        artifactDownloadPathTemplate: String(meta.artifactDownloadPathTemplate || ''),
        artifactDownloadState: 'idle',
        artifactDownloadDir: '',
        artifactDownloadFileCount: 0,
        artifactDownloadedAt: '',
        artifactDownloadError: '',
        phase: 'queue',
        status: 'queued',
        statusLabel: '排队中',
        queueWhy: '',
        buildResult: '',
        error: '',
        lastUpdatedAt: ''
      }, { open: true })
      rememberBuildTrackSnapshot()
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
      deployProfileForm.artifactDownloadType = 'jenkinsArchive'
      deployProfileForm.artifactDownloadMode = 'off'
      deployProfileForm.artifactDownloadOutputDir = ''
      deployProfileForm.artifactDownloadPathTemplate = ''
      deployProfileForm.setAsProjectDefault = true
      selectedDeployProfileId.value = ''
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

    const openDeployEditor = (profile, projectId) => {
      deployEditorInfoVisible.value = false
      if (profile && typeof profile === 'object') {
        useDeployProfile(profile)
      } else {
        resetDeployProfileForm()
        clearLoadedJobParameters({ resetMode: false })
        applySmartDefaults()
        if (projectId) {
          deployProfileForm.projectId = projectId
          deployProjectId.value = String(projectId)
        }
      }
      deployEditorVisible.value = true
    }

    const openDeployProfileList = () => {
      deployProfileSearch.value = ''
      deployProfileListVisible.value = true
    }

    const syncBranchOpsProject = (project) => {
      branchOpsProjectName.value = String(project?.name || '')
      branchOpsProjectPath.value = String(project?.localPath || '')
      branchOpsDefaultBranch.value = String(project?.defaultBranch || 'main')
    }

    const resetBranchOpsForm = () => {
      branchOpsForm.projectId = ''
      branchOpsForm.action = 'pull'
      branchOpsForm.branch = ''
      branchOpsForm.targetBranch = ''
      branchOpsForm.executionMode = 'repo'
      branchOpsForm.worktreePath = ''
      branchOpsForm.remote = 'origin'
      branchOpsForm.timeoutMs = 60000
      branchOpsForm.pullBeforeMerge = true
      branchOpsProjectName.value = ''
      branchOpsProjectPath.value = ''
      branchOpsDefaultBranch.value = ''
      branchOpsCurrentBranch.value = ''
      branchOpsBranches.value = []
      branchOpsWorktrees.value = []
      branchOpsInfoVisible.value = false
    }

    const loadBranchOpsBranches = async ({ silent = false } = {}) => {
      const projectId = String(branchOpsForm.projectId || '').trim()
      if (!projectId) return
      branchOpsLoading.value = true
      errorText.value = ''
      try {
        const res = await invoke('runGit', {
          projectId,
          action: 'branches',
          remote: String(branchOpsForm.remote || '').trim() || 'origin',
          timeoutMs: Number(branchOpsForm.timeoutMs || 60000)
        })
        const nextBranches = extractGitBranchOptions(res)
        branchOpsBranches.value = nextBranches
        branchOpsCurrentBranch.value = String(res?.currentBranch || '').trim()

        const preferredBranch = branchOpsCurrentBranch.value || branchOpsDefaultBranch.value || ''
        if (!String(branchOpsForm.targetBranch || '').trim()) {
          branchOpsForm.targetBranch = preferredBranch
        }
        if (branchOpsForm.action === 'pull' && !String(branchOpsForm.branch || '').trim()) {
          branchOpsForm.branch = preferredBranch
        }
        if (branchOpsForm.action === 'merge' && String(branchOpsForm.branch || '').trim() === String(branchOpsForm.targetBranch || '').trim()) {
          branchOpsForm.branch = ''
        }
        if (!silent) {
          statusText.value = nextBranches.length
            ? `已加载 ${nextBranches.length} 个分支`
            : '未读取到可用分支，可手动输入'
        }
      } catch (error) {
        errorText.value = formatUserFacingError(error)
        if (!silent) {
          statusText.value = '读取分支失败'
        }
      } finally {
        branchOpsLoading.value = false
      }
    }

    const loadBranchOpsWorktrees = async ({ silent = false } = {}) => {
      const projectId = String(branchOpsForm.projectId || '').trim()
      if (!projectId) return
      branchOpsWorktreeLoading.value = true
      if (!silent) {
        errorText.value = ''
      }
      try {
        const res = await invoke('runGit', {
          projectId,
          action: 'worktrees',
          timeoutMs: Number(branchOpsForm.timeoutMs || 60000)
        })
        branchOpsWorktrees.value = Array.isArray(res?.worktrees) ? res.worktrees : []
        if (String(res?.currentBranch || '').trim()) {
          branchOpsCurrentBranch.value = String(res.currentBranch).trim()
        }
        if (!silent) {
          statusText.value = branchOpsWorktrees.value.length
            ? `已加载 ${branchOpsWorktrees.value.length} 条 worktree 记录`
            : '当前没有 worktree 记录'
        }
      } catch (error) {
        branchOpsWorktrees.value = []
        if (!silent) {
          errorText.value = formatUserFacingError(error)
        }
      } finally {
        branchOpsWorktreeLoading.value = false
      }
    }

    const loadDeployProjectBranches = async ({ silent = false, force = false } = {}) => {
      const projectId = String(selectedDeployProject.value?.id || deployProfileForm.projectId || deployProjectId.value || selectedProjectId.value || '').trim()
      if (!projectId) {
        deployProjectBranchProjectId.value = ''
        deployProjectCurrentBranch.value = ''
        deployProjectBranches.value = []
        return
      }
      if (!force && deployProjectBranchProjectId.value === projectId && deployProjectBranches.value.length > 0) {
        return
      }
      deployBranchLoading.value = true
      if (!silent) {
        errorText.value = ''
      }
      try {
        const res = await invoke('runGit', {
          projectId,
          action: 'branches',
          remote: String(gitForm.remote || 'origin').trim() || 'origin',
          timeoutMs: Number(gitForm.timeoutMs || 60000)
        })
        deployProjectBranchProjectId.value = projectId
        deployProjectBranches.value = extractGitBranchOptions(res)
        deployProjectCurrentBranch.value = String(res?.currentBranch || '').trim()
        if (!silent && deployProjectBranches.value.length > 0) {
          statusText.value = `已加载部署分支（${deployProjectBranches.value.length}个）`
        }
      } catch (error) {
        deployProjectBranchProjectId.value = projectId
        deployProjectCurrentBranch.value = ''
        deployProjectBranches.value = []
        if (!silent) {
          errorText.value = formatUserFacingError(error)
        }
      } finally {
        deployBranchLoading.value = false
      }
    }

    const runBranchOperation = async () => {
      const projectId = String(branchOpsForm.projectId || '').trim()
      const action = String(branchOpsForm.action || 'pull').trim()
      const sourceBranch = String(branchOpsForm.branch || '').trim()
      const targetBranch = String(branchOpsForm.targetBranch || '').trim()
      if (!projectId) {
        errorText.value = '请先选择项目'
        return
      }
      if (action === 'merge') {
        if (!sourceBranch) {
          errorText.value = '请选择源分支'
          return
        }
        if (!targetBranch) {
          errorText.value = '请选择目标分支'
          return
        }
        if (sourceBranch === targetBranch) {
          errorText.value = '源分支和目标分支不能相同'
          return
        }
      }
      if (branchOpsForm.executionMode === 'worktree' && action === 'pull' && !sourceBranch) {
        errorText.value = '使用 worktree 拉取时请选择明确分支'
        return
      }

      runningAction.value = `git:${action}`
      errorText.value = ''
      try {
        const payload = {
          projectId,
          action,
          branch: sourceBranch || undefined,
          targetBranch: action === 'merge' ? targetBranch : undefined,
          useWorktree: branchOpsForm.executionMode === 'worktree' || undefined,
          worktreePath: branchOpsForm.executionMode === 'worktree'
            ? (String(branchOpsForm.worktreePath || '').trim() || undefined)
            : undefined,
          remote: String(branchOpsForm.remote || '').trim() || 'origin',
          timeoutMs: Number(branchOpsForm.timeoutMs || 60000),
          pullBeforeMerge: action === 'merge' ? Boolean(branchOpsForm.pullBeforeMerge) : undefined
        }
        const res = await invoke('runGit', payload)
        setOutput(res)
        const worktreeStatus = res?.usedWorktree
          ? ` · ${res?.worktreeCreated ? '已创建' : '已复用'} worktree`
          : ''
        statusText.value = action === 'merge'
          ? `已合并 ${sourceBranch} -> ${targetBranch}${worktreeStatus}`
          : `已拉取 ${sourceBranch || branchOpsCurrentBranch.value || branchOpsDefaultBranch.value || '当前分支'}${worktreeStatus}`
        if (action === 'merge') {
          branchOpsCurrentBranch.value = String(res?.currentBranch || targetBranch || branchOpsCurrentBranch.value || '')
        }
        gitForm.projectId = projectId
        gitForm.action = action === 'merge' ? 'status' : action
        gitForm.branch = action === 'merge' ? targetBranch : sourceBranch
        gitForm.remote = String(payload.remote || 'origin')
        gitForm.timeoutMs = Number(payload.timeoutMs || 60000)
        await Promise.all([
          loadProjects(),
          loadBranchOpsBranches({ silent: true }),
          loadBranchOpsWorktrees({ silent: true })
        ])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const removeBranchOpsWorktree = async (item, { deleteLocalBranch = false } = {}) => {
      const projectId = String(branchOpsForm.projectId || '').trim()
      const worktreePath = String(item?.path || '').trim()
      const branchName = String(item?.branch || '').trim()
      if (!projectId || !worktreePath) return
      if (deleteLocalBranch && !branchName) {
        errorText.value = '当前 worktree 没有关联本地分支，无法执行“移除并删分支”'
        return
      }
      const promptText = deleteLocalBranch
        ? `确认移除 worktree 并删除本地分支 ${branchName} ?`
        : `确认移除 worktree 目录？\n${worktreePath}`
      if (!window.confirm(promptText)) return
      runningAction.value = `git-worktree:${deleteLocalBranch ? 'remove-branch' : 'remove'}:${worktreePath}`
      errorText.value = ''
      try {
        const res = await invoke('runGit', {
          projectId,
          action: 'remove-worktree',
          worktreePath,
          branch: branchName || undefined,
          deleteBranch: deleteLocalBranch || undefined,
          timeoutMs: Number(branchOpsForm.timeoutMs || 60000)
        })
        setOutput(res)
        statusText.value = deleteLocalBranch
          ? (res?.branchDeleted
              ? `已移除 worktree，并删除本地分支 ${branchName}`
              : `已移除 worktree，但本地分支 ${branchName} 删除失败`)
          : `已移除 worktree: ${worktreePath}`
        await Promise.all([
          loadProjects(),
          loadBranchOpsBranches({ silent: true }),
          loadBranchOpsWorktrees({ silent: true })
        ])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
    }

    const pruneBranchOpsWorktrees = async () => {
      const projectId = String(branchOpsForm.projectId || '').trim()
      if (!projectId) return
      runningAction.value = 'git-worktree:prune'
      errorText.value = ''
      try {
        const res = await invoke('runGit', {
          projectId,
          action: 'prune-worktrees',
          timeoutMs: Number(branchOpsForm.timeoutMs || 60000)
        })
        setOutput(res)
        statusText.value = '已清理失效的 worktree 记录'
        await Promise.all([
          loadProjects(),
          loadBranchOpsBranches({ silent: true }),
          loadBranchOpsWorktrees({ silent: true })
        ])
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        runningAction.value = ''
      }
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
      deployProfileForm.artifactDownloadType = normalizeArtifactDownloadType(profile?.artifactDownload?.type)
      deployProfileForm.artifactDownloadMode = normalizeArtifactDownloadMode(profile?.artifactDownload?.mode)
      deployProfileForm.artifactDownloadOutputDir = String(profile?.artifactDownload?.outputDir || '')
      deployProfileForm.artifactDownloadPathTemplate = String(profile?.artifactDownload?.pathTemplate || '')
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
        projectEditorVisible.value = false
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
          throw new Error('请选择 Chromium 方案')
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
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        savingTarget.value = false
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
          artifactDownload: {
            type: normalizeArtifactDownloadType(deployProfileForm.artifactDownloadType),
            mode: normalizeArtifactDownloadMode(deployProfileForm.artifactDownloadMode),
            outputDir: String(deployProfileForm.artifactDownloadOutputDir || '').trim(),
            pathTemplate: String(deployProfileForm.artifactDownloadPathTemplate || '').trim()
          },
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
        const deployedAt = new Date().toISOString()
        const parameterDefinitions = getDeployProfileParameterDefinitions(profile)
        const paramsText = formatDeployTrackParamsText(
          buildDeployProfileParameterValues(profile, parameterDefinitions)
        )
        const res = await invoke('triggerDeployProfile', { profileId: id })
        setOutput(res)
        statusText.value = `已触发部署配置：${String(profile?.name || id)}`
        const target = (jenkinsTargets.value || []).find((item) => String(item?.id || '') === String(res?.targetId || profile?.jenkinsTargetId || ''))
        const account = (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(res?.accountId || profile?.jenkinsAccountId || ''))
        await openBuildTrack({
          deployedAt,
          paramsText,
          profileId: String(profile?.id || id),
          title: String(profile?.name || id),
          profileName: String(profile?.name || id),
          targetName: String(target?.name || profile?.jenkinsTargetId || ''),
          accountName: String(account?.name || account?.username || res?.accountName || ''),
          targetId: String(res?.targetId || profile?.jenkinsTargetId || ''),
          baseUrl: String(res?.baseUrl || profile?.baseUrl || ''),
          sessionTemplateId: String(profile?.sessionTemplateId || target?.sessionTemplateId || ''),
          jenkinsAccountId: String(res?.accountId || profile?.jenkinsAccountId || ''),
          jobName: String(res?.jobName || profile?.jobName || ''),
          queueLocation: String(res?.queueLocation || ''),
          ...buildArtifactDownloadPayload(profile)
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

    const openProjectDeploy = (project, profileId) => {
      const resolvedProfile = getProjectSelectedDeployProfile(project, profileId)
      deployProjectId.value = String(project?.id || '')
      deployProfileSearch.value = ''
      deployRunInfoVisible.value = false
      if (resolvedProfile) {
        useDeployProfile(resolvedProfile)
      } else {
        resetDeployProfileForm()
        applySmartDefaults()
      }
      if (isProjectsPage && !isHubPage) {
        deployConsoleVisible.value = true
        if (resolvedProfile) {
          Promise.resolve().then(() => autoLoadProjectDeployParams(resolvedProfile))
        }
        return
      }
      activeTab.value = 'jenkins'
    }

    const saveProjectDeployConfig = async () => {
      const project = selectedDeployProject.value
      const projectId = String(project?.id || deployProjectId.value || '').trim()
      if (!projectId || !project) {
        errorText.value = '当前未选择项目'
        return
      }
      const selectedProfile = selectedDeployProfile.value || getDeployProfileById(selectedDeployProfileId.value || deployProfileForm.id || '')
      if (!selectedProfile) {
        errorText.value = '请先选择 Jenkins 配置'
        return
      }
      savingDeployProfile.value = true
      errorText.value = ''
      try {
        const projectDefaultProfile = resolveProjectDeployProfile(project)
        const sourceProfileId = String(selectedProfile?.id || '').trim()
        const sourceBelongsToProject = String(selectedProfile?.projectId || '').trim() === projectId
        const targetProfileId = sourceBelongsToProject
          ? sourceProfileId
          : String(projectDefaultProfile?.id || '').trim() || undefined
        const { target, targetId, jobName, baseUrl, accountId, sessionTemplateId } = resolveDeployContext()
        const parameterValues = buildCurrentDeployParams()
        if (deployForm.paramMode === 'job') {
          syncLoadedJobParamsText()
        } else {
          deployForm.paramsText = JSON.stringify(parameterValues, null, 2)
        }
        const profileName = String(
          sourceBelongsToProject
            ? (selectedProfile?.name || '')
            : (projectDefaultProfile?.name || `${String(project?.name || '项目')} · ${String(selectedProfile?.name || selectedProfile?.jobName || 'Jenkins 配置')}`)
        ).trim()
        if (!profileName) {
          throw new Error('无法生成项目部署配置名称')
        }
        const payload = {
          id: targetProfileId || undefined,
          name: profileName,
          projectId,
          jenkinsTargetId: String(targetId || '').trim() || undefined,
          jenkinsAccountId: accountId,
          sessionTemplateId: String(sessionTemplateId || target?.sessionTemplateId || '').trim() || undefined,
          baseUrl: String(baseUrl || target?.baseUrl || '').trim() || undefined,
          jobUrl: String(deployForm.jobUrl || buildJenkinsBuildUrl(baseUrl || target?.baseUrl, jobName) || '').trim(),
          jobName,
          paramMode: String(deployForm.paramMode || 'none'),
          parameterDefinitions: deployForm.paramMode === 'job' ? toPlainData(jobParameterDefinitions.value, []) : [],
          parameterValues: toPlainData(parameterValues, {}),
          artifactDownload: {
            type: normalizeArtifactDownloadType(deployProfileForm.artifactDownloadType),
            mode: normalizeArtifactDownloadMode(deployProfileForm.artifactDownloadMode),
            outputDir: String(deployProfileForm.artifactDownloadOutputDir || '').trim(),
            pathTemplate: String(deployProfileForm.artifactDownloadPathTemplate || '').trim()
          },
          timeoutMs: Number(deployForm.timeoutMs || FIXED_DEPLOY_TEMPLATE.timeoutMs),
          buildSelector: String(deployForm.buildSelector || FIXED_DEPLOY_TEMPLATE.buildSelector),
          notes: String(selectedProfile?.notes || '').trim(),
          setAsProjectDefault: true
        }
        const res = await invoke('saveDeployProfile', payload)
        setOutput(res)
        await Promise.all([loadProjects(), loadDeployProfiles()])
        if (res?.profile) {
          useDeployProfile(res.profile)
          projectDeploySelections[projectId] = String(res.profile.id || '')
        }
        statusText.value = payload.id ? '项目部署配置已更新' : '项目部署配置已保存'
      } catch (error) {
        errorText.value = formatUserFacingError(error)
      } finally {
        savingDeployProfile.value = false
      }
    }

    const openProjectEditor = (project) => {
      if (project) {
        projectEditorMode.value = 'edit'
        useProject(project)
      } else {
        projectEditorMode.value = 'create'
        resetProjectForm()
        selectedProjectId.value = ''
        applySmartDefaults()
      }
      projectEditorVisible.value = true
    }

    const openGitOpsModal = (project) => {
      if (project?.id) {
        gitForm.projectId = String(project.id)
      }
      gitOpsVisible.value = true
    }

    const openBranchOpsModal = async (project) => {
      resetBranchOpsForm()
      const resolvedProject = project || (projects.value || []).find((item) => String(item?.id || '') === String(branchOpsForm.projectId || selectedProjectId.value || '')) || null
      if (!resolvedProject?.id) {
        errorText.value = '请先选择项目'
        return
      }
      branchOpsForm.projectId = String(resolvedProject.id || '')
      branchOpsForm.action = 'pull'
      branchOpsForm.branch = ''
      branchOpsForm.targetBranch = String(resolvedProject.defaultBranch || '')
      branchOpsForm.executionMode = 'repo'
      branchOpsForm.worktreePath = ''
      branchOpsForm.remote = String(gitForm.remote || 'origin').trim() || 'origin'
      branchOpsForm.timeoutMs = Number(gitForm.timeoutMs || 60000)
      branchOpsForm.pullBeforeMerge = true
      branchOpsCurrentBranch.value = ''
      branchOpsBranches.value = []
      branchOpsWorktrees.value = []
      syncBranchOpsProject(resolvedProject)
      branchOpsInfoVisible.value = false
      branchOpsVisible.value = true
      await Promise.all([
        loadBranchOpsBranches({ silent: true }),
        loadBranchOpsWorktrees({ silent: true })
      ])
    }

    const triggerDeploy = async () => {
      runningAction.value = 'jenkins-trigger'
      errorText.value = ''
      try {
        const { project, target, account, targetId, jobName, baseUrl, accountId, sessionTemplateId } = resolveDeployContext()
        const params = buildCurrentDeployParams()
        const deployedAt = new Date().toISOString()
        const paramsText = formatDeployTrackParamsText(params)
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
          deployedAt,
          paramsText,
          profileId: String(selectedDeployProfile.value?.id || deployProfileForm.id || ''),
          profileName: String(selectedDeployProfile.value?.name || deployProfileForm.name || ''),
          title: String(project?.name || jobName || 'Jenkins 部署'),
          targetName: String(target?.name || targetId || ''),
          accountName: String(account?.name || account?.username || accountId || ''),
          targetId: String(res?.targetId || targetId || ''),
          baseUrl: String(res?.baseUrl || baseUrl || ''),
          sessionTemplateId: String(sessionTemplateId || ''),
          jenkinsAccountId: String(accountId || ''),
          jobName: String(res?.jobName || jobName || ''),
          queueLocation: String(res?.queueLocation || ''),
          ...buildArtifactDownloadPayload(selectedDeployProfile.value)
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

    const describeJenkinsJob = async ({ silent = false } = {}) => {
      runningAction.value = 'jenkins-describe'
      if (!silent) {
        errorText.value = ''
      }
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
          if (!silent) {
            statusText.value = `已加载 Job 参数（${Number(res?.parameterCount || Object.keys(template).length)}项），可以开始配置部署参数`
          }
        } else {
          clearLoadedJobParameters({ resetMode: true })
          if (!silent) {
            statusText.value = '已读取 Job 信息（未配置参数）'
          }
        }
      } catch (error) {
        if (!silent) {
          errorText.value = formatUserFacingError(error)
        }
      } finally {
        runningAction.value = ''
      }
    }

    const autoLoadProjectDeployParams = async (profile) => {
      if (!isProjectsPage || !deployConsoleVisible.value) return
      const activeProfile = profile && typeof profile === 'object' ? profile : selectedDeployProfile.value
      if (!activeProfile) return
      const mode = String(activeProfile?.paramMode || deployForm.paramMode || 'none')
      if (mode !== 'job') return
      if (runningAction.value === 'jenkins-describe') return
      await describeJenkinsJob({ silent: true })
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

    const repoUrlOptions = Vue.computed(() => collectOptionValues((projects.value || []).map((item) => item?.repoUrl)))
    const projectBranchOptions = Vue.computed(() => collectOptionValues(
      ['main', 'master', 'develop', 'release'],
      (projects.value || []).map((item) => item?.defaultBranch)
    ))
    const branchOpsBranchOptions = Vue.computed(() => collectOptionValues(
      [branchOpsCurrentBranch.value],
      [branchOpsDefaultBranch.value],
      [branchOpsForm.branch],
      [branchOpsForm.targetBranch],
      branchOpsBranches.value
    ))
    const branchOpsUsesWorktree = Vue.computed(() => String(branchOpsForm.executionMode || 'repo') === 'worktree')
    const branchOpsWorktreeBranch = Vue.computed(() => String(
      branchOpsForm.action === 'merge' ? branchOpsForm.targetBranch : branchOpsForm.branch
    ).trim())
    const branchOpsSourceBranchOptions = Vue.computed(() => (
      branchOpsBranchOptions.value.filter((item) => String(item || '').trim() !== String(branchOpsForm.targetBranch || '').trim())
    ))
    const branchOpsTargetBranchOptions = Vue.computed(() => (
      branchOpsBranchOptions.value.filter((item) => String(item || '').trim() !== String(branchOpsForm.branch || '').trim())
    ))
    const branchOpsManagedWorktreeCount = Vue.computed(() => (
      (branchOpsWorktrees.value || []).filter((item) => item && item.isMainWorktree !== true).length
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
    const selectedDeployTrackHistory = Vue.computed(() => (
      getDeployTrackSnapshots(selectedDeployProfile.value?.id || deployProfileForm.id || '')
    ))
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
    const contextHighlights = Vue.computed(() => {
      const outputPreview = String(outputText.value || '').trim()
      return [
        {
          label: '当前项目',
          value: String(selectedDeployProject.value?.name || selectedProjectId.value || '-'),
          detail: selectedDeployProject.value
            ? `目标 ${String(selectedDeployProject.value?.jenkinsTargetId || '未绑定')}`
            : '项目列表中选择后会同步表单'
        },
        {
          label: '当前入口',
          value: String(selectedDeployTarget.value?.name || selectedTargetId.value || '-'),
          detail: selectedDeployTarget.value
            ? String(selectedDeployTarget.value?.baseUrl || '-')
            : '可由项目绑定或 Job URL 解析'
        },
        {
          label: '当前账号',
          value: String(selectedDeployAccount.value?.name || selectedDeployAccount.value?.username || '-'),
          detail: selectedDeployAccount.value?.isDefault ? '默认账号' : '可在高级配置里切换'
        },
        {
          label: '最近结果',
          value: outputPreview ? `${outputPreview.slice(0, 72)}${outputPreview.length > 72 ? '...' : ''}` : '暂无输出',
          detail: runningAction.value ? `执行中: ${runningAction.value}` : toRelativeTime(selectedDeployProfile.value?.updatedAt || '')
        }
      ]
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
      const defaultProfileId = String(project?.defaultDeployProfileId || '').trim()
      const preferredId = String(profileId || defaultProfileId || projectDeploySelections[projectId] || '').trim()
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
        const defaultProfileId = String(project?.defaultDeployProfileId || '').trim()
        if (defaultProfileId && matches.some((item) => String(item?.id || '') === defaultProfileId)) {
          projectDeploySelections[projectId] = defaultProfileId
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
    const deployBranchOptions = Vue.computed(() => collectOptionValues(
      [deployProjectCurrentBranch.value],
      [deployBranchPreset.value],
      deployProjectBranches.value
    ))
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
      const branchOptions = !choices.length && isBranchLikeParameterName(name)
        ? deployBranchOptions.value
        : []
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
      } else if (branchOptions.length > 0) {
        control = optionInput(
          `job-param-${name}`,
          String(currentValue == null ? '' : currentValue),
          (value) => { onUpdate(name, value) },
          branchOptions,
          { placeholder: deployBranchLoading.value ? '正在读取项目分支' : '请选择分支，可手动输入' }
        )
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
        branchOptions.length > 0
          ? Vue.h('div', { class: 'hint' }, `已接入项目分支候选（${branchOptions.length}个），也可以手动输入。`)
          : null,
        description ? Vue.h('div', { class: 'hint' }, description) : null
      ])
    }
    const renderJobParameterField = (parameter) => renderParameterField(parameter, jobParameterValues, updateJobParameterValue)
    const workspaceScanOptions = Vue.computed(() => collectOptionValues(
      workspacePath.value,
      workspaceHints.value,
      requirementsHints.value,
      commonDirectoryHints.value,
      (projects.value || []).map((item) => item?.localPath && String(item.localPath).replace(/\\/g, '/').split('/').slice(0, -1).join('/'))
    ))
    const scannedReposVisible = Vue.computed(() => (Array.isArray(scannedRepos.value) ? scannedRepos.value.slice(0, 160) : []))
    const scannedReposTruncated = Vue.computed(() => Number(scannedRepos.value?.length || 0) > Number(scannedReposVisible.value?.length || 0))
    const isCreatingProject = Vue.computed(() => projectEditorMode.value === 'create')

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
      deployProjectBranchProjectId.value = ''
      deployProjectCurrentBranch.value = ''
      deployProjectBranches.value = []
      Promise.resolve().then(() => loadDeployProjectBranches({ silent: true, force: true }))
    })

    Vue.watch(selectedDeployProject, (project) => {
      const projectId = String(project?.id || '').trim()
      if (!projectId) {
        deployProjectBranchProjectId.value = ''
        deployProjectCurrentBranch.value = ''
        deployProjectBranches.value = []
        return
      }
      if (deployProjectBranchProjectId.value === projectId && deployProjectBranches.value.length > 0) return
      Promise.resolve().then(() => loadDeployProjectBranches({ silent: true }))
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
      if (!currentId) return
      const next = getDeployProfileById(currentId)
      if (next) return
      resetDeployProfileForm()
    })

    Vue.watch(projects, () => {
      syncProjectDeploySelections()
      syncProjectQuickEnvSelections()
    })

    const isRowActionMenuOpen = (key) => rowActionMenuState.key === String(key || '').trim()

    const openRowActionMenu = (key, event, minWidth = 196) => {
      const normalizedKey = String(key || '').trim()
      const trigger = event?.currentTarget
      if (!normalizedKey || !trigger?.getBoundingClientRect) return
      const rect = trigger.getBoundingClientRect()
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1280
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800
      const estimatedMenuHeight = 260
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
      loadDeployTrackHistory()
      await refreshAll()
      await loadDeployProjectBranches({ silent: true })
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

    const renderProjectRow = (item) => {
      const projectProfiles = getDeployProfilesForProject(item?.id)
      const selectedProfile = getProjectSelectedDeployProfile(item)
      const resolvedProfile = resolveProjectDeployProfile(item)
      const quickEnvChoices = getQuickDeployEnvChoices(selectedProfile)
      const projectId = String(item?.id || '')
      const keywordsSummary = summarizeInlineText((Array.isArray(item?.keywords) ? item.keywords : []).join(' · '), 72)
      const localPathSummary = summarizeInlineText(item?.localPath || '未记录本地目录', 88)
      const repoSummary = summarizeInlineText(item?.repoUrl || '未记录远程目录', 88)
      const resolvedProfileName = String(resolvedProfile?.name || resolvedProfile?.id || '')
      const selectedProfileName = String(selectedProfile?.name || selectedProfile?.id || '')
      const deploySummary = summarizeInlineText(
        resolvedProfileName ? `默认 ${resolvedProfileName}` : '未绑定部署配置',
        72
      )
      const currentProfileSummary = summarizeInlineText(
        selectedProfileName ? `本次 ${selectedProfileName}` : deploySummary,
        72
      )
      const hasLocalPath = Boolean(String(item?.localPath || '').trim())
      const menuKey = `project:${String(item?.id || '')}`
      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table--projects' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title', title: item?.name || '-' }, item?.name || '-'),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: `默认分支 ${item?.defaultBranch || '-'} · 最近 Git ${item?.lastGitAction || '-'} · ${toDisplayTime(item?.lastGitActionAt)}`
          }, `默认分支 ${item?.defaultBranch || '-'} · 最近 Git ${item?.lastGitAction || '-'} · ${toDisplayTime(item?.lastGitActionAt)}`),
          keywordsSummary
            ? Vue.h('div', { class: 'dense-table-note', title: keywordsSummary }, `关键词 ${keywordsSummary}`)
            : null
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: localPathSummary }, localPathSummary),
          Vue.h('div', { class: 'dense-table-sub', title: repoSummary }, repoSummary)
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--project-config' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: currentProfileSummary }, currentProfileSummary),
          Vue.h('div', { class: 'dense-table-sub', title: deploySummary }, `${deploySummary} · 已关联 ${projectProfiles.length} 项`),
          (projectProfiles.length > 1 || quickEnvChoices.length)
            ? Vue.h('div', { class: 'dense-table-controls' }, [
              projectProfiles.length > 1
                ? Vue.h('div', { class: 'dense-table-control' }, [
                  Vue.h('label', { class: 'dense-table-control-label' }, '部署配置'),
                  Vue.h('select', {
                    class: 'select',
                    value: String(selectedProfile?.id || ''),
                    onChange: (e) => {
                      projectDeploySelections[projectId] = e?.target?.value || ''
                      syncProjectQuickEnvSelections()
                    }
                  }, projectProfiles.map((profile) => Vue.h('option', { value: String(profile?.id || '') }, String(profile?.name || profile?.id || '-'))))
                ])
                : null,
              quickEnvChoices.length
                ? Vue.h('div', { class: 'dense-table-control dense-table-control--inline' }, [
                  Vue.h('label', { class: 'dense-table-control-label' }, '快速环境'),
                  Vue.h('select', {
                    class: 'select',
                    value: String(projectQuickEnvSelections[projectId] || quickEnvChoices[0] || ''),
                    onChange: (e) => { projectQuickEnvSelections[projectId] = e?.target?.value || '' }
                  }, quickEnvChoices.map((choice) => Vue.h('option', { value: choice }, choice)))
                ])
                : null
            ].filter(Boolean))
            : null
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--actions dense-table-cell--actions-project' }, [
          Vue.h('div', { class: 'dense-action-bar' }, [
            Vue.h('button', {
              class: 'btn primary',
              onClick: () => {
                closeRowActionMenu(menuKey)
                triggerDeployProfileAction(selectedProfile?.id)
              },
              disabled: !selectedProfile || runningAction.value === `deploy-profile:${selectedProfile?.id}`
            }, runningAction.value === `deploy-profile:${selectedProfile?.id}` ? '部署中...' : '部署'),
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
            selectedProfileName ? `当前方案 ${selectedProfileName}` : '未绑定部署配置',
            [
              hasLocalPath
                ? [
                    renderDenseMenuItem('打开目录', () => {
                      closeRowActionMenu(menuKey)
                      void openPath(item?.localPath, `已打开项目: ${item?.localPath}`)
                    })
                  ]
                : null,
              [
                renderDenseMenuItem('部署设置', () => {
                  closeRowActionMenu(menuKey)
                  openProjectDeploy(item)
                })
              ],
              [
                renderDenseMenuItem('编辑', () => {
                  closeRowActionMenu(menuKey)
                  openProjectEditor(item)
                }),
                renderDenseMenuItem('Git 操作', () => {
                  closeRowActionMenu(menuKey)
                  openGitOpsModal(item)
                }),
                renderDenseMenuItem('分支', () => {
                  closeRowActionMenu(menuKey)
                  openBranchOpsModal(item)
                })
              ],
              [
                renderDenseMenuItem('删除', () => {
                  closeRowActionMenu(menuKey)
                  deleteProject(item?.id)
                }, {
                  danger: true,
                  disabled: runningAction.value === `delete-project:${item?.id}`
                })
              ]
            ].filter(Boolean)
          )
        ])
      ])
    }

    const renderScannedRepoRow = (repo) => {
      const existing = findProjectByLocalPath(repo?.path)
      const repoPath = String(repo?.path || '').trim()
      const actionKey = `save-scanned:${repoPath}`
      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table--repo-scan' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title', title: String(repo?.name || '-') }, String(repo?.name || '-')),
          existing
            ? Vue.h('div', {
              class: 'dense-table-sub',
              title: `已在项目中: ${String(existing?.name || existing?.id || '-')}`
            }, `已在项目中: ${String(existing?.name || existing?.id || '-')}`)
            : Vue.h('div', { class: 'dense-table-sub' }, '可直接加入项目列表并继承本地路径')
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: repoPath || '-' }, repoPath || '-')
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--actions' }, [
          Vue.h('div', { class: 'dense-table-actions' }, [
            Vue.h('button', {
              class: 'btn ghost',
              onClick: () => addScannedRepo(repo),
              disabled: runningAction.value === actionKey
            }, existing ? '更新项目' : '加入项目')
          ])
        ])
      ])
    }

    const renderWorkspaceScanSection = (options = {}) => {
      const title = String(options?.title || `工作区 Git 列表 (${scannedRepos.value.length})`)
      const subtitle = String(options?.subtitle || '').trim()
      const emptyText = String(options?.emptyText || '还没有扫描结果。选择工作目录后点击“扫描仓库”。')
      const rootClass = ['panel-subsection']
      if (options?.className) rootClass.push(options.className)

      return Vue.h('div', { class: rootClass }, [
        Vue.h('div', { class: 'panel-subhead' }, [
          Vue.h('div', {}, [
            Vue.h('div', { class: 'panel-title' }, title),
            subtitle ? Vue.h('div', { class: 'panel-subtitle' }, subtitle) : null
          ])
        ]),
        Vue.h('div', { class: 'workspace-scan-shell' }, [
          Vue.h('div', { class: 'workspace-scan-main' }, [
            Vue.h('label', { class: 'workspace-scan-label' }, '扫描工作目录（查找 Git 仓库）'),
            optionInput('workspace-path', workspacePath.value, (v) => { workspacePath.value = v }, workspaceScanOptions.value)
          ]),
          Vue.h('div', { class: 'btns workspace-scan-actions' }, [
            Vue.h('button', { class: 'btn ghost', onClick: scanRepos, disabled: runningAction.value === 'scan-repos' }, runningAction.value === 'scan-repos' ? '扫描中...' : '扫描仓库'),
            Vue.h('button', {
              class: 'btn',
              onClick: addAllScannedRepos,
              disabled: !scannedRepos.value.length || runningAction.value === 'save-scanned:all'
            }, runningAction.value === 'save-scanned:all' ? '同步中...' : '批量加入项目')
          ])
        ]),
        (scannedReposVisible.value || []).length
          ? Vue.h('div', { class: 'dense-table-wrap dense-table-wrap--subtle' }, [
            renderDenseTableHead(['仓库', '路径', '操作'], 'dense-table--repo-scan'),
            Vue.h('div', { class: 'dense-table-body' }, (scannedReposVisible.value || []).map((repo) => renderScannedRepoRow(repo)))
          ])
          : Vue.h('div', { class: 'empty-state' }, emptyText),
        scannedReposTruncated.value
          ? Vue.h('div', { class: 'btns' }, [
            renderInfoButton(
              repoScanInfoVisible.value,
              () => { repoScanInfoVisible.value = !repoScanInfoVisible.value },
              repoScanInfoVisible.value ? '收起扫描说明' : '查看扫描说明'
            ),
            repoScanInfoVisible.value
              ? renderInfoPanel('扫描说明', [
                `当前仅展示前 ${scannedReposVisible.value.length} 条结果。`,
                '可以先用搜索缩小范围，再按需重新扫描目录。',
                '仓库很多时，优先限定工作目录会更快。'
              ])
              : null
          ])
          : null
      ])
    }

    const renderProjectFormFields = () => ([
      Vue.h('div', { class: 'field full' }, [
        Vue.h('label', {}, '远程目录'),
        optionInput('project-repo', projectForm.repoUrl, (v) => { projectForm.repoUrl = v }, repoUrlOptions.value, {
          placeholder: '可填远程仓库地址或目录标识'
        }),
        Vue.h('div', { class: 'hint' }, '这里只保留远程目录；其他信息沿用扫描结果或当前项目。')
      ])
    ])

    const getDeployHistoryArtifactStatusText = (item) => {
      if (item?.artifactDownloadState === 'succeeded') {
        return `已下载 ${Number(item?.artifactDownloadFileCount || 0)} 个`
      }
      if (item?.artifactDownloadState === 'failed') return '下载失败'
      if (item?.artifactDownloadState === 'downloading') return '下载中'
      if (Number(item?.artifactCount || 0) > 0) {
        return `待下载 (${Number(item?.artifactCount || 0)} 个)`
      }
      return '未生成'
    }

    const renderDeployHistoryRow = (item) => {
      const title = String(item?.title || item?.jobName || 'Jenkins 部署')
      const profileName = String(item?.profileName || '未命名方案')
      const deployedAt = item?.deployedAt ? toDisplayTime(item.deployedAt) : '未记录'
      const deployedRelative = item?.deployedAt ? toRelativeTime(item.deployedAt) : '未记录'
      const refreshedAt = item?.lastUpdatedAt ? toDisplayTime(item.lastUpdatedAt) : '未刷新'
      const buildInfo = Number.isFinite(Number(item?.buildNumber)) ? `#${Number(item.buildNumber)}` : '未生成'
      const artifactStatus = getDeployHistoryArtifactStatusText(item)
      const paramsSummary = summarizeDeployParamsText(item?.paramsText)
      const statusNote = summarizeInlineText(
        item?.artifactDownloadState === 'failed'
          ? `下载失败: ${String(item?.artifactDownloadError || '')}`
          : (item?.buildResult
              ? `结果 ${String(item.buildResult)}`
              : `刷新 ${refreshedAt}`),
        80
      ) || '刷新中'
      const downloadNote = summarizeInlineText(
        item?.artifactDownloadDir
          ? `目录 ${String(item.artifactDownloadDir)}`
          : (item?.artifactDownloadError ? `失败 ${String(item.artifactDownloadError)}` : ''),
        72
      )

      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table-row--compact dense-table--deploy-history' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'deploy-history-main', title }, title),
          Vue.h('div', {
            class: 'deploy-history-sub',
            title: `${profileName} · Job ${String(item?.jobName || '-')}`
          }, `${profileName} · Job ${String(item?.jobName || '-')}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'deploy-history-main' }, buildInfo),
          Vue.h('div', { class: 'deploy-history-sub', title: `部署 ${deployedAt}` }, deployedRelative),
          Vue.h('div', { class: 'deploy-history-note' }, deployedAt),
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('span', { class: 'build-track-status', 'data-state': item?.status }, String(item?.statusLabel || '等待中')),
          Vue.h('div', { class: 'deploy-history-note', title: statusNote }, statusNote),
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', {
            class: 'deploy-history-main deploy-history-main--small',
            title: `${getArtifactDownloadModeLabel(item?.artifactDownloadMode)} / ${getArtifactDownloadTypeLabel(item?.artifactDownloadType)}`
          }, `${getArtifactDownloadModeLabel(item?.artifactDownloadMode)} / ${getArtifactDownloadTypeLabel(item?.artifactDownloadType)}`),
          Vue.h('div', { class: 'deploy-history-sub' }, artifactStatus),
          downloadNote ? Vue.h('div', { class: 'deploy-history-note', title: downloadNote }, downloadNote) : null
        ]),
        Vue.h('div', { class: 'dense-table-cell deploy-history-cell--params' }, [
          Vue.h('div', {
            class: 'deploy-history-params-inline',
            title: String(item?.paramsText || '无参数')
          }, paramsSummary)
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--actions' }, [
          Vue.h('div', { class: 'dense-table-actions' }, [
            canDownloadTrackArtifacts(item)
              ? Vue.h('button', {
                class: 'btn ghost',
                type: 'button',
                onClick: () => { void downloadBuildArtifacts(item) },
                disabled: String(item?.artifactDownloadState || '') === 'downloading'
              }, String(item?.artifactDownloadState || '') === 'downloading' ? '下载中...' : '下载产物')
              : null,
            item?.artifactDownloadDir
              ? Vue.h('button', {
                class: 'btn ghost',
                type: 'button',
                onClick: () => { void openPath(item.artifactDownloadDir, `已打开目录: ${item.artifactDownloadDir}`) }
              }, '打开目录')
              : null
          ].filter(Boolean))
        ])
      ])
    }

    const renderDeployHistorySection = (items = []) => {
      if (!Array.isArray(items) || !items.length) return null
      return Vue.h('div', { class: 'field full' }, [
        Vue.h('div', { class: 'info-panel' }, [
          Vue.h('div', { class: 'info-panel-title' }, `最近部署记录 (${items.length})`),
          Vue.h('div', { class: 'dense-table-wrap dense-table-wrap--subtle dense-table-wrap--scroll-x' }, [
            renderDenseTableHead(['部署', '构建', '状态', '下载', '参数', '操作'], 'dense-table--deploy-history'),
            Vue.h('div', { class: 'dense-table-body' }, items.map((item) => renderDeployHistoryRow(item)))
          ])
        ])
      ])
    }

    const renderArtifactDownloadOutputDirField = (hintText) => Vue.h('div', { class: 'field full' }, [
      Vue.h('label', {}, '产物目录（可选）'),
      Vue.h('input', {
        class: 'input',
        value: String(deployProfileForm.artifactDownloadOutputDir || ''),
        onInput: (e) => { deployProfileForm.artifactDownloadOutputDir = e?.target?.value || '' },
        placeholder: '留空时默认写入项目目录下 artifacts/jenkins/<方案名>/build-编号'
      }),
      Vue.h('div', { class: 'btns' }, [
        Vue.h('button', {
          class: 'btn ghost',
          type: 'button',
          onClick: () => { void chooseArtifactDownloadOutputDir() }
        }, '选择目录'),
        String(deployProfileForm.artifactDownloadOutputDir || '').trim()
          ? Vue.h('button', {
            class: 'btn ghost',
            type: 'button',
            onClick: () => { void openPath(deployProfileForm.artifactDownloadOutputDir, `已打开目录: ${deployProfileForm.artifactDownloadOutputDir}`) }
          }, '打开目录')
          : null
      ].filter(Boolean)),
      Vue.h('div', { class: 'hint' }, hintText)
    ])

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
      const menuKey = `deploy-profile:${String(profile?.id || '')}`
      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table--deploys' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title', title: String(profile?.name || profile?.id || '-') }, String(profile?.name || profile?.id || '-')),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: `Job ${String(profile?.jobName || '-')} · 最近同步 ${toDisplayTime(profile?.lastSyncedAt)}`
          }, `Job ${String(profile?.jobName || '-')} · 最近同步 ${toDisplayTime(profile?.lastSyncedAt)}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: bindingSummary }, bindingSummary)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: jobUrl }, jobUrl),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: paramSummary
          }, paramSummary)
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
                deployProfileListVisible.value = false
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

    const renderTargetRow = (item) => {
      const templateId = String(item?.sessionTemplateId || '')
      const profile = profileByTemplateId.value.get(templateId)
      const template = templateById.value.get(templateId)
      const loginSummary = summarizeInlineText(`方案 ${template?.name || templateId || '-'} · 登录 ${profile?.name || '未匹配'}`, 88)
      const baseUrlSummary = summarizeInlineText(item?.baseUrl || '-', 88)
      const menuKey = `target:${String(item?.id || '')}`
      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table--targets' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title', title: item?.name || '-' }, item?.name || '-'),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: `默认 Job ${item?.defaultJobName || '-'} · 最近触发 ${toDisplayTime(item?.lastTriggeredAt)}`
          }, `默认 Job ${item?.defaultJobName || '-'} · 最近触发 ${toDisplayTime(item?.lastTriggeredAt)}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: loginSummary }, loginSummary)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: baseUrlSummary }, baseUrlSummary),
          Vue.h('div', { class: 'dense-table-sub' }, `Job ${item?.defaultJobName || '-'}`)
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--actions' }, [
          Vue.h('div', { class: 'dense-action-bar' }, [
            Vue.h('button', {
              class: 'btn primary',
              onClick: () => {
                closeRowActionMenu(menuKey)
                useTarget(item)
              }
            }, '套用'),
            Vue.h('div', { class: 'dense-action-menu' }, [
              Vue.h('button', {
                class: ['btn', 'dense-action-menu-trigger', isRowActionMenuOpen(menuKey) ? 'active' : ''].filter(Boolean),
                type: 'button',
                'aria-expanded': isRowActionMenuOpen(menuKey) ? 'true' : 'false',
                onClick: (event) => toggleRowActionMenu(menuKey, event, 196)
              }, '更多')
            ])
          ]),
          renderDenseActionMenu(
            menuKey,
            item?.name || item?.id || '-',
            item?.defaultJobName ? `默认 Job ${item.defaultJobName}` : '未配置默认 Job',
            [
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

    return () => Vue.h('div', { class: 'devops-hub-page' }, [
      Vue.h('style', {
        textContent: `
          @import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');

          :root {
            --font-display: 'Sora', -apple-system, BlinkMacSystemFont, sans-serif;
            --font-body: 'Sora', -apple-system, BlinkMacSystemFont, sans-serif;
            --font-mono: 'JetBrains Mono', 'SF Mono', Consolas, monospace;
          }

          .devops-hub-page {
            --bg-deep: #050a12;
            --bg-mid: #081220;
            --surface: #0c1a2a;
            --surface-raised: #102238;
            --line: rgba(56, 130, 180, 0.28);
            --line-strong: rgba(80, 168, 220, 0.42);
            --text: #f2f8ff;
            --text-muted: #8ab4d4;
            --accent-cyan: #00d4e8;
            --accent-teal: #00e5b8;
            --accent-amber: #ffc847;
            --accent-rose: #ff6b8a;
            --accent-violet: #b088f6;
            --accent-blue: #4d9fff;
            display: flex;
            flex-direction: column;
            gap: 18px;
            padding: 18px 20px 24px;
            min-height: 100%;
            color: var(--text);
            background: var(--bg-deep);
            position: relative;
            overflow: hidden;
            font-family: var(--font-body);
          }

          .devops-hub-page::before {
            content: '';
            position: absolute;
            top: -60%;
            left: -40%;
            width: 90%;
            height: 90%;
            background: radial-gradient(ellipse, rgba(0, 212, 232, 0.04) 0%, transparent 60%);
            pointer-events: none;
            animation: auroraShift 20s ease-in-out infinite;
          }

          .devops-hub-page::after {
            content: '';
            position: absolute;
            bottom: -50%;
            right: -30%;
            width: 80%;
            height: 80%;
            background: radial-gradient(ellipse, rgba(77, 159, 255, 0.03) 0%, transparent 55%);
            pointer-events: none;
            animation: auroraShift 25s ease-in-out infinite reverse;
          }

          @keyframes auroraShift {
            0%, 100% { transform: translate(0, 0) rotate(0deg); }
            50% { transform: translate(2%, 2%) rotate(1deg); }
          }

          .topbar {
            position: relative;
            z-index: 2;
            display: flex;
            justify-content: space-between;
            gap: 14px;
            align-items: center;
            padding: 14px 16px;
            border: 1px solid var(--line);
            border-radius: 18px;
            background:
              linear-gradient(145deg, rgba(12, 26, 42, 0.96), rgba(8, 18, 32, 0.94)),
              radial-gradient(ellipse at top left, rgba(0, 212, 232, 0.03), transparent 45%);
            box-shadow:
              0 4px 24px rgba(0, 0, 0, 0.4),
              0 0 0 1px rgba(255, 255, 255, 0.02) inset;
            backdrop-filter: blur(12px);
          }

          .title {
            margin: 0;
            font-size: 24px;
            font-weight: 700;
            font-family: var(--font-display);
            letter-spacing: -0.03em;
            background: linear-gradient(135deg, #ffffff 0%, #a8d8ff 40%, #00d4e8 100%);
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
            width: 38px;
            height: 38px;
            border-radius: 12px;
            border: 1px solid rgba(56, 130, 180, 0.35);
            background: linear-gradient(145deg, rgba(12, 26, 42, 0.9), rgba(8, 18, 32, 0.85));
            color: var(--accent-cyan);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
          }

          .info-toggle:hover {
            transform: translateY(-2px) scale(1.02);
            border-color: var(--accent-cyan);
            background: linear-gradient(145deg, rgba(16, 36, 58, 0.95), rgba(12, 28, 46, 0.9));
            box-shadow: 0 6px 16px rgba(0, 212, 232, 0.2);
          }

          .info-toggle.active {
            background: linear-gradient(145deg, rgba(0, 212, 232, 0.15), rgba(0, 180, 200, 0.1));
            border-color: var(--accent-cyan);
            box-shadow: 0 0 0 3px rgba(0, 212, 232, 0.1);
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
            border: 1px solid rgba(56, 130, 180, 0.28);
            border-radius: 16px;
            padding: 16px 18px;
            background:
              linear-gradient(145deg, rgba(12, 26, 42, 0.95), rgba(8, 18, 32, 0.9)),
              radial-gradient(ellipse at top right, rgba(0, 212, 232, 0.04), transparent 50%);
            box-shadow:
              0 8px 24px rgba(0, 0, 0, 0.3),
              inset 0 1px 0 rgba(255, 255, 255, 0.03);
            animation: panelSlideIn 0.3s ease;
          }

          @keyframes panelSlideIn {
            from { opacity: 0; transform: translateY(-8px); }
            to { opacity: 1; transform: translateY(0); }
          }

          .info-panel-title {
            font-size: 11px;
            font-weight: 600;
            font-family: var(--font-mono);
            color: var(--accent-cyan);
            margin-bottom: 12px;
            text-transform: uppercase;
            letter-spacing: 0.12em;
          }

          .info-panel-list {
            margin: 0;
            padding-left: 20px;
            color: var(--text-muted);
            font-size: 13px;
            line-height: 1.9;
          }

          .info-panel-list li {
            margin: 4px 0;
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
            border: 1px solid var(--line);
            background: linear-gradient(180deg, #1a4363, #123650);
            color: #eaf5ff;
            border-radius: 8px;
            padding: 6px 10px;
            font-size: 12px;
            cursor: pointer;
          }

          .btn:hover,
          .tab-btn:hover {
            border-color: var(--line-soft);
            background: linear-gradient(180deg, #20537a, #174565);
          }

          .btn.ghost {
            background: rgba(18, 44, 67, 0.48);
          }

          .btn.danger {
            border-color: rgba(213, 98, 98, 0.7);
            background: rgba(95, 29, 29, 0.62);
            color: #ffd7d7;
          }

          .tabs {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
          }

          .tab-btn.active {
            border-color: #4ea8e8;
            background: linear-gradient(180deg, #2f7cb2, #1f6392);
          }

          .status {
            border: 1px solid var(--line);
            border-radius: 10px;
            background: rgba(11, 33, 50, 0.8);
            padding: 8px 10px;
            display: flex;
            flex-wrap: wrap;
            gap: 8px 16px;
            font-size: 12px;
          }

          .status .label {
            color: var(--sub);
          }

          .status .error {
            color: var(--danger);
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
            border: 1px solid rgba(96, 144, 184, 0.48);
            border-radius: 16px;
            background:
              radial-gradient(ellipse 60% 40% at 0% 0%, rgba(56, 140, 200, 0.06), transparent 50%),
              linear-gradient(170deg, rgba(10, 26, 42, 0.94), rgba(7, 20, 34, 0.9));
            box-shadow:
              0 6px 20px rgba(2, 8, 16, 0.32),
              inset 0 1px 0 rgba(148, 196, 232, 0.05);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            min-height: 0;
            position: relative;
          }

          .panel::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 1px;
            background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.12), transparent);
          }

          .panel-head {
            padding: 12px 14px;
            border-bottom: 1px solid rgba(80, 128, 168, 0.48);
            display: flex;
            gap: 10px;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
          }

          .header-title-row {
            min-width: 0;
            flex: 1 1 240px;
            display: flex;
            align-items: center;
            gap: 10px;
          }

          .panel-head .btns {
            align-items: center;
            justify-content: flex-end;
            max-width: min(100%, 760px);
            margin-left: auto;
            padding: 8px 10px;
            border: 1px solid rgba(86, 128, 164, 0.38);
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
            border: 1px solid #2b5f84;
            background: #0b2539;
            color: #ecf7ff;
            border-radius: 8px;
            padding: 6px 8px;
            font-size: 12px;
            box-sizing: border-box;
          }

          .textarea {
            min-height: 68px;
            resize: vertical;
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
            border: 1px solid rgba(92, 138, 176, 0.52);
            border-radius: 14px;
            overflow: hidden;
            background:
              linear-gradient(175deg, rgba(8, 22, 38, 0.72), rgba(6, 18, 30, 0.68));
            box-shadow:
              0 4px 16px rgba(2, 8, 16, 0.28),
              inset 0 1px 0 rgba(148, 196, 232, 0.04);
          }

          .dense-table-wrap--subtle {
            margin-top: 12px;
          }

          .dense-table-wrap--scroll-x {
            overflow-x: auto;
            overflow-y: hidden;
          }

          .panel-subsection {
            display: grid;
            gap: 12px;
            margin-top: 16px;
            padding-top: 14px;
            border-top: 1px solid rgba(60, 100, 140, 0.35);
          }

          .panel-subhead {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
          }

          .panel-subsection--modal {
            margin-top: 0;
            padding-top: 0;
            border-top: 0;
          }

          .workspace-scan-shell {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            gap: 14px;
            align-items: end;
            padding: 14px;
            border: 1px solid rgba(92, 138, 176, 0.48);
            border-radius: 16px;
            background:
              radial-gradient(ellipse at top left, rgba(34, 211, 238, 0.04), transparent 50%),
              linear-gradient(160deg, rgba(10, 27, 43, 0.82), rgba(7, 21, 35, 0.76));
          }

          .workspace-scan-main {
            display: grid;
            gap: 8px;
            min-width: 0;
          }

          .workspace-scan-label {
            font-size: 12px;
            font-weight: 600;
            color: #92b8d4;
          }

          .workspace-scan-actions {
            align-items: center;
            justify-content: flex-end;
            padding: 8px 10px;
            border: 1px solid rgba(86, 128, 164, 0.38);
            border-radius: 14px;
            background: rgba(9, 24, 39, 0.48);
          }

          .dense-table-grid {
            display: grid;
            align-items: stretch;
            width: 100%;
          }

          .dense-table--projects {
            grid-template-columns: 200px 240px minmax(0, 1fr) 160px;
          }

          .dense-table--repo-scan {
            grid-template-columns: minmax(200px, 1fr) minmax(320px, 1.5fr) minmax(180px, 0.8fr);
          }

          .dense-table--targets {
            grid-template-columns: 200px 200px minmax(0, 1fr) 160px;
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

          .dense-table-sub,
          .dense-table-note {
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
            gap: 6px;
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

          .dense-table-cell--actions-project {
            gap: 10px;
          }

          .dense-action-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: nowrap;
            overflow: visible;
          }

          .dense-action-bar .btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .dense-action-menu {
            flex: 0 0 auto;
          }

          .dense-action-menu-trigger {
            min-width: 60px;
          }

          .dense-action-menu-trigger.active {
            border-color: rgba(115, 178, 230, 0.84);
            background: linear-gradient(150deg, rgba(21, 49, 76, 0.96), rgba(15, 38, 61, 0.96));
            color: #edf7ff;
          }

          .dense-action-menu-dropdown {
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
          }

          .dense-action-menu-title {
            padding: 3px 8px 0;
            color: #eff8ff;
            font-size: 12px;
            font-weight: 700;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .dense-action-menu-meta {
            padding: 0 8px 6px;
            color: #8fb1ca;
            font-size: 10px;
            letter-spacing: 0.05em;
            text-transform: uppercase;
          }

          .dense-action-menu-list {
            display: grid;
            gap: 2px;
          }

          .dense-action-menu-divider {
            height: 1px;
            margin: 6px 2px;
            background: linear-gradient(90deg, transparent, rgba(86, 125, 158, 0.62), transparent);
          }

          .dense-menu-item {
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
            transition: background 0.16s ease, color 0.16s ease, transform 0.16s ease;
          }

          .dense-menu-item:hover:not(:disabled),
          .dense-menu-item.active {
            background: linear-gradient(90deg, rgba(30, 83, 124, 0.46), rgba(17, 48, 76, 0.22));
            color: #f3faff;
            transform: translateX(1px);
          }

          .dense-menu-item.accent {
            color: #ffd9a0;
          }

          .dense-menu-item.accent:hover:not(:disabled),
          .dense-menu-item.accent.active {
            background: linear-gradient(90deg, rgba(132, 84, 17, 0.42), rgba(79, 49, 12, 0.18));
            color: #ffedcd;
          }

          .dense-menu-item.danger {
            color: #ffb6b6;
          }

          .dense-menu-item.danger:hover:not(:disabled),
          .dense-menu-item.danger.active {
            background: linear-gradient(90deg, rgba(133, 34, 34, 0.44), rgba(82, 18, 18, 0.18));
            color: #ffe0e0;
          }

          .dense-menu-item:disabled {
            opacity: 0.48;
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

          .dense-table-controls {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
            gap: 8px;
            padding: 8px 10px;
            border: 1px solid rgba(84, 126, 160, 0.34);
            border-radius: 14px;
            background: rgba(8, 24, 40, 0.56);
          }

          .dense-table-control {
            display: grid;
            gap: 6px;
          }

          .dense-table-control--inline {
            max-width: none;
          }

          .dense-table-control-label {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #8eb4d0;
          }

          .empty-state {
            border: 1px dashed rgba(95, 138, 173, 0.72);
            border-radius: 14px;
            padding: 18px;
            text-align: center;
            color: #b7d1e5;
            background: rgba(9, 25, 40, 0.56);
          }

          .context-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }

          .context-card {
            border: 1px solid rgba(82, 121, 155, 0.7);
            border-radius: 12px;
            padding: 10px;
            background: rgba(10, 27, 43, 0.74);
          }

          .context-card-label {
            font-size: 10px;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: #94b3cf;
            margin-bottom: 4px;
          }

          .context-card-value {
            font-size: 13px;
            color: #eef7ff;
            word-break: break-word;
          }

          .context-card-detail {
            margin-top: 4px;
            color: #abc6db;
            font-size: 11px;
            line-height: 1.45;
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
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 10px;
          }

          .stat-card {
            border: 1px solid rgba(88, 125, 158, 0.55);
            border-radius: 14px;
            padding: 10px 12px;
            background: linear-gradient(165deg, rgba(14, 32, 52, 0.88), rgba(10, 24, 40, 0.84));
            min-height: 72px;
            display: flex;
            flex-direction: column;
            gap: 4px;
            position: relative;
            overflow: hidden;
            transition: transform 0.2s ease, box-shadow 0.2s ease;
          }

          .stat-card:hover {
            transform: translateY(-3px);
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
          }

          .stat-card::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 2px;
            background: var(--accent-cyan);
          }

          .stat-card:nth-child(1)::before { background: var(--accent-cyan); }
          .stat-card:nth-child(2)::before { background: var(--accent-teal); }
          .stat-card:nth-child(3)::before { background: var(--accent-amber); }
          .stat-card:nth-child(4)::before { background: var(--accent-violet); }

          .stat-card--wide {
            grid-column: span 1;
          }

          .stat-label {
            font-size: 10px;
            letter-spacing: 0.14em;
            text-transform: uppercase;
            color: #8eb4d0;
            font-family: var(--font-mono, "JetBrains Mono", monospace);
          }

          .stat-value {
            font-size: 18px;
            line-height: 1.2;
            font-weight: 600;
            color: var(--text);
            font-family: var(--font-display, "Sora", "IBM Plex Sans", sans-serif);
          }

          .stat-detail {
            font-size: 11px;
            color: #a8c6dd;
            line-height: 1.4;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .stat-value--text {
            font-size: 12px;
            line-height: 1.45;
            font-family: var(--font-body, "IBM Plex Sans", sans-serif);
            word-break: break-word;
          }

          .panel-head {
            border-bottom-color: rgba(82, 117, 148, 0.55);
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
            font-weight: 600;
            letter-spacing: 0.01em;
          }

          .btn:hover:not(:disabled) {
            transform: translateY(-2px);
            border-color: rgba(122, 183, 232, 0.8);
            background: linear-gradient(150deg, rgba(24, 53, 82, 0.98), rgba(17, 42, 67, 0.96));
            color: #f2f9ff;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
          }

          .btn.primary {
            border-color: rgba(34, 211, 238, 0.5);
            background: linear-gradient(135deg, rgba(14, 42, 58, 0.95), rgba(10, 34, 48, 0.9));
            color: var(--accent-cyan);
          }

          .btn.primary:hover:not(:disabled) {
            border-color: var(--accent-cyan);
            background: linear-gradient(135deg, rgba(18, 52, 72, 0.98), rgba(14, 44, 60, 0.95));
            box-shadow: 0 4px 16px rgba(34, 211, 238, 0.2);
          }

          .btn.ghost {
            background: linear-gradient(150deg, rgba(18, 40, 62, 0.82), rgba(13, 32, 51, 0.8));
          }

          .btn.danger {
            border-color: rgba(232, 118, 118, 0.84);
            color: #ffdfe2;
            background: linear-gradient(150deg, rgba(136, 39, 52, 0.78), rgba(104, 30, 40, 0.76));
          }

          .result-box {
            border-color: rgba(84, 122, 155, 0.72);
            border-radius: 12px;
            background: linear-gradient(160deg, rgba(8, 21, 35, 0.94), rgba(7, 18, 30, 0.92));
            color: #e1eef9;
          }

          .compact-header {
            gap: 14px;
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

          .layout--single {
            grid-template-columns: minmax(0, 1fr);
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

          .modal-summary {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 10px;
            margin-bottom: 14px;
          }

          .modal-summary-card {
            padding: 10px 12px;
            border-radius: 12px;
            border: 1px solid rgba(82, 120, 153, 0.62);
            background: rgba(8, 21, 34, 0.74);
          }

          .modal-summary-card .label {
            color: #8fb7d6;
            font-size: 11px;
          }

          .modal-summary-card .value {
            margin-top: 6px;
            color: #eef7ff;
            font-size: 14px;
            line-height: 1.45;
            word-break: break-word;
          }

          .dense-table--deploy-history {
            min-width: 1380px;
            grid-template-columns: minmax(240px, 1.24fr) minmax(120px, 0.56fr) minmax(150px, 0.72fr) minmax(220px, 0.98fr) minmax(300px, 1.28fr) minmax(170px, 0.72fr);
          }

          .deploy-history-cell--params {
            align-items: stretch;
          }

          .dense-table-row--compact .dense-table-cell {
            padding-top: 10px;
            padding-bottom: 10px;
            gap: 4px;
          }

          .deploy-history-main {
            min-width: 0;
            font-size: 13px;
            font-weight: 700;
            line-height: 1.35;
            color: #eef7ff;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .deploy-history-main--small {
            font-size: 12px;
            font-weight: 600;
          }

          .deploy-history-sub,
          .deploy-history-note,
          .deploy-history-params-inline {
            min-width: 0;
            font-size: 12px;
            line-height: 1.4;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .deploy-history-sub {
            color: #a8c6dd;
          }

          .deploy-history-note {
            color: #8fb7d6;
          }

          .deploy-history-params-inline {
            color: #d7ebfb;
          }

          .build-track-status {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 5px 10px;
            border-radius: 999px;
            border: 1px solid rgba(90, 130, 162, 0.72);
            background: rgba(8, 22, 36, 0.82);
            color: #dfefff;
            font-size: 12px;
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

            .dense-table--projects {
              min-width: 900px;
            }

            .dense-table--repo-scan {
              min-width: 760px;
            }

            .dense-table--targets {
              min-width: 980px;
            }

            .dense-table--deploy-history {
              min-width: 1380px;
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

            .workspace-scan-shell {
              grid-template-columns: 1fr;
              align-items: stretch;
            }

            .workspace-scan-actions {
              justify-content: flex-start;
            }

            .modal-summary,
            .context-grid,
            .summary-grid {
              grid-template-columns: 1fr;
            }
          }
        `
      }),

      Vue.h('section', { class: 'compact-header panel' }, [
        Vue.h('div', { class: 'panel-head' }, [
          Vue.h('div', { class: 'header-title-row' }, [
            Vue.h('h2', { class: 'panel-title panel-title--xl' }, pageMeta.title)
          ]),
          Vue.h('div', { class: 'btns' }, [
            renderInfoButton(
              pageInfoVisible.value,
              () => { pageInfoVisible.value = !pageInfoVisible.value },
              pageInfoVisible.value ? '收起说明' : '查看说明'
            ),
            Vue.h('button', { class: 'btn primary', onClick: refreshAll, disabled: loading.value }, loading.value ? '刷新中...' : '刷新'),
            Vue.h('button', { class: 'btn', onClick: importDevSettings, disabled: importingDev.value }, importingDev.value ? '导入中...' : '导入'),
            Vue.h('div', { class: 'dense-action-menu' }, [
              Vue.h('button', {
                class: ['btn', 'dense-action-menu-trigger', isRowActionMenuOpen('header-more') ? 'active' : ''].filter(Boolean),
                onClick: (e) => toggleRowActionMenu('header-more', e, 180)
              }, '更多')
            ])
          ])
        ]),
        pageInfoVisible.value ? renderInfoPanel(`${pageMeta.title}说明`, pageMeta.help || []) : null,
        renderDenseActionMenu('header-more', '更多操作', '', [
          isProjectsPage
            ? [
                renderDenseMenuItem('新建项目', () => { closeRowActionMenu('header-more'); openProjectEditor() }),
                renderDenseMenuItem('新增方案', () => { closeRowActionMenu('header-more'); openDeployEditor(null) }),
                renderDenseMenuItem('查看方案', () => { closeRowActionMenu('header-more'); openDeployProfileList() }),
                renderDenseMenuItem('部署入口', () => { closeRowActionMenu('header-more'); openTargetConfig() }),
                renderDenseMenuItem('Git 工具', () => { closeRowActionMenu('header-more'); gitOpsVisible.value = true })
              ]
            : [
                renderDenseMenuItem('新建项目', () => { closeRowActionMenu('header-more'); openProjectEditor() }),
                renderDenseMenuItem('Git 工具', () => { closeRowActionMenu('header-more'); gitOpsVisible.value = true })
              ]
        ])
      ]),

      isHubPage ? Vue.h('div', { class: 'stats-strip' }, heroCards.value.map((card, index) => Vue.h('div', {
        class: ['stat-card', index < 2 ? 'stat-card--wide' : ''].filter(Boolean)
      }, [
        Vue.h('div', { class: 'stat-label' }, card.label),
        Vue.h('div', { class: 'stat-value' }, card.value),
        Vue.h('div', { class: 'stat-detail' }, card.detail)
      ]))) : null,

      isHubPage ? Vue.h('div', { class: 'tabs' }, [
        Vue.h('button', {
          class: `tab-btn ${activeTab.value === 'projects' ? 'active' : ''}`,
          onClick: () => { activeTab.value = 'projects' }
        }, '项目'),
        Vue.h('button', {
          class: `tab-btn ${activeTab.value === 'jenkins' ? 'active' : ''}`,
          onClick: () => { activeTab.value = 'jenkins' }
        }, '部署')
      ]) : null,

      (errorText.value || runningAction.value) ? Vue.h('div', { class: 'status' }, [
        errorText.value ? Vue.h('div', { class: 'error' }, errorText.value) : null,
        runningAction.value ? Vue.h('div', {}, [Vue.h('span', { class: 'label' }, '处理中: '), formatRunningAction(runningAction.value)]) : null
      ]) : null,

      isProjectsPage ? Vue.h('div', { class: 'stats-strip' }, heroCards.value.map((card, index) => Vue.h('div', {
        class: ['stat-card', index < 2 ? 'stat-card--wide' : ''].filter(Boolean)
      }, [
        Vue.h('div', { class: 'stat-label' }, card.label),
        Vue.h('div', { class: 'stat-value' }, card.value),
        Vue.h('div', { class: 'stat-detail' }, card.detail)
      ]))) : null,

      activeTab.value === 'projects'
        ? Vue.h('div', { class: 'layout layout--single' }, [
          Vue.h('section', { class: 'panel' }, [
            Vue.h('div', { class: 'panel-head' }, [
              Vue.h('h3', { class: 'panel-title' }, `项目列表 (${projects.value.length})`),
              Vue.h('div', { class: 'btns' }, [
                Vue.h('input', {
                  class: 'input',
                  style: 'min-width: 240px;',
                  value: projectSearch.value,
                  onInput: (e) => { projectSearch.value = e?.target?.value || '' },
                  placeholder: '搜索项目（名称 / 路径 / 仓库）'
                }),
                Vue.h('button', { class: 'btn ghost', onClick: loadProjects }, '查询'),
                Vue.h('button', { class: 'btn ghost', onClick: () => openProjectEditor() }, '新增'),
                Vue.h('button', { class: 'btn ghost', onClick: () => { gitOpsVisible.value = true } }, 'Git 工具')
              ])
            ]),
            Vue.h('div', { class: 'panel-body' }, [
              (projects.value || []).length
                ? Vue.h('div', { class: 'dense-table-wrap' }, [
                  renderDenseTableHead(['项目', '仓库', '部署', '操作'], 'dense-table--projects'),
                  Vue.h('div', { class: 'dense-table-body' }, (projects.value || []).map((item) => renderProjectRow(item)))
                ])
                : Vue.h('div', { class: 'empty-state' }, '还没有项目。可以先导入本机设置，或先扫描工作目录后批量加入。'),
              renderWorkspaceScanSection()
            ])
          ])
        ])

        : Vue.h('div', { class: 'layout' }, [
          Vue.h('section', { class: 'panel' }, [
            Vue.h('div', { class: 'panel-head' }, [
              Vue.h('h3', { class: 'panel-title' }, `部署入口 (${jenkinsTargets.value.length})`),
              Vue.h('div', { class: 'btns' }, [
                Vue.h('input', {
                  class: 'input',
                  style: 'min-width: 240px;',
                  value: targetSearch.value,
                  onInput: (e) => { targetSearch.value = e?.target?.value || '' },
                  placeholder: '搜索名称 / 方案 / 登录状态 / Job'
                }),
                Vue.h('button', { class: 'btn ghost', onClick: loadJenkinsTargets }, '查询')
              ])
            ]),
            Vue.h('div', { class: 'panel-body' }, [
              (jenkinsTargets.value || []).length
                ? Vue.h('div', { class: 'dense-table-wrap' }, [
                  renderDenseTableHead(['部署入口', '登录方案', '地址 / 状态', '操作'], 'dense-table--targets'),
                  Vue.h('div', { class: 'dense-table-body' }, (jenkinsTargets.value || []).map((item) => renderTargetRow(item)))
                ])
                : Vue.h('div', { class: 'empty-state' }, '还没有部署入口。直接粘贴 Job URL 也能部署，但建议保存入口便于项目复用。')
            ])
          ]),

          Vue.h('section', { class: 'panel' }, [
            Vue.h('div', { class: 'panel-head' }, [
              Vue.h('div', { class: 'header-title-row' }, [
                Vue.h('h3', { class: 'panel-title' }, '部署方案'),
                renderInfoButton(
                  deployPanelInfoVisible.value,
                  () => { deployPanelInfoVisible.value = !deployPanelInfoVisible.value },
                  deployPanelInfoVisible.value ? '收起部署说明' : '查看部署说明'
                )
              ])
            ]),
            Vue.h('div', { class: 'panel-body' }, [
              deployPanelInfoVisible.value
                ? renderInfoPanel('部署方案说明', [
                  '部署入口负责保存 Jenkins 地址、默认 Job 和 Chromium 登录方案。',
                  '部署配置负责保存账号、参数和备注，后续可以直接复用。',
                  '只填 Job URL 和 Jenkins 账号，也可以先完成一次直接部署。'
                ])
                : null,
              Vue.h('div', { class: 'context-grid' }, contextHighlights.value.slice(0, 4).map((item) => Vue.h('div', { class: 'context-card' }, [
                Vue.h('div', { class: 'context-card-label' }, item.label),
                Vue.h('div', { class: 'context-card-value' }, item.value),
                Vue.h('div', { class: 'context-card-detail' }, item.detail)
              ]))),
              Vue.h('div', { class: 'field-grid' }, [
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '配置名称'),
                  Vue.h('input', {
                    class: 'input',
                    value: String(deployProfileForm.name || ''),
                    onInput: (e) => { deployProfileForm.name = e?.target?.value || '' },
                    placeholder: '例如：VKE SIT3 Admin'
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
                Vue.h('div', { class: 'field full' }, [
                  Vue.h('label', {}, `筛选部署配置 (${filteredDeployProfiles.value.length}/${deployProfiles.value.length})`),
                  Vue.h('input', {
                    class: 'input',
                    value: deployProfileSearch.value,
                    onInput: (e) => { deployProfileSearch.value = e?.target?.value || '' },
                    placeholder: '按名称 / Job / URL 搜索部署配置'
                  })
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '关联项目'),
                  optionInput('deploy-profile-project-id', deployProfileForm.projectId, (v) => {
                    deployProfileForm.projectId = v
                    if (v) deployProjectId.value = String(v)
                  }, deployProjectOptions.value)
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '设为项目默认'),
                  Vue.h('label', { class: 'checkbox-line' }, [
                    Vue.h('input', {
                      type: 'checkbox',
                      checked: Boolean(deployProfileForm.setAsProjectDefault),
                      onChange: (e) => { deployProfileForm.setAsProjectDefault = Boolean(e?.target?.checked) }
                    }),
                    Vue.h('span', {}, '保存时同时绑定为项目默认部署配置')
                  ])
                ]),
                (filteredDeployProfileOptions.value || []).length
                  ? Vue.h('div', { class: 'field full' }, [
                    Vue.h('label', {}, '从已有配置载入（可选）'),
                    optionInput('deploy-profile-id', deployProfileForm.id, (v) => {
                      deployProfileForm.id = v
                      selectedDeployProfileId.value = String(v || '')
                      const profile = getDeployProfileById(v)
                      if (profile) {
                        useDeployProfile(profile)
                      } else {
                        resetDeployProfileForm()
                        applySmartDefaults()
                      }
                    }, filteredDeployProfileOptions.value)
                  ])
                  : null,
                Vue.h('div', { class: 'field full' }, [
                  Vue.h('div', { class: 'header-title-row' }, [
                    Vue.h('label', {}, 'Jenkins Job URL'),
                    renderInfoButton(
                      deployPanelInfoVisible.value,
                      () => { deployPanelInfoVisible.value = !deployPanelInfoVisible.value },
                      deployPanelInfoVisible.value ? '收起说明' : '查看说明'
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
                  Vue.h('label', {}, '部署账号'),
                  optionInput('deploy-account-id', deployForm.jenkinsAccountId, (v) => {
                    deployForm.jenkinsAccountId = v
                    const account = (jenkinsAccounts.value || []).find((item) => String(item?.id || '') === String(v || ''))
                    if (account) useJenkinsAccount(account)
                  }, deployAccountOptions.value, {
                    selectFirstByDefault: true
                  })
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '账号用户名'),
                  Vue.h('input', {
                    class: 'input',
                    value: String(selectedDeployAccount.value?.username || ''),
                    readOnly: true,
                    placeholder: '请选择 Jenkins 账号'
                  })
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '部署参数模式'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.paramMode,
                    onChange: (e) => { setDeployParamMode(e?.target?.value || 'none') }
                  }, [
                    Vue.h('option', { value: 'none' }, '无需参数（直接部署）'),
                    Vue.h('option', { value: 'quick' }, '选择常用参数'),
                    Vue.h('option', { value: 'job', disabled: !hasLoadedJobParameters.value }, hasLoadedJobParameters.value ? `按 Job 参数（${jobParameterDefinitions.value.length}项）` : '按 Job 参数（请先读取）')
                  ])
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '固定模板'),
                  Vue.h('input', {
                    class: 'input',
                    value: `timeout=${FIXED_DEPLOY_TEMPLATE.timeoutMs}ms, selector=${FIXED_DEPLOY_TEMPLATE.buildSelector}`,
                    readOnly: true
                  })
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '产物下载'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployProfileForm.artifactDownloadMode,
                    onChange: (e) => { deployProfileForm.artifactDownloadMode = normalizeArtifactDownloadMode(e?.target?.value || 'off') }
                  }, ARTIFACT_DOWNLOAD_MODES.map((item) => Vue.h('option', { value: item.value }, item.label)))
                ]),
                deployProfileForm.artifactDownloadMode !== 'off'
                  ? [
                    Vue.h('div', { class: 'field' }, [
                      Vue.h('label', {}, '下载方式'),
                      Vue.h('select', {
                        class: 'select',
                        value: deployProfileForm.artifactDownloadType,
                        onChange: (e) => { deployProfileForm.artifactDownloadType = normalizeArtifactDownloadType(e?.target?.value || 'jenkinsArchive') }
                      }, ARTIFACT_DOWNLOAD_TYPES.map((item) => Vue.h('option', { value: item.value }, item.label))),
                      Vue.h('div', { class: 'hint' }, '支持 Jenkins 归档产物和 Jenkins 路径文件，后续还可以继续扩展下载链接或 Nginx 目录。')
                    ]),
                    deployProfileForm.artifactDownloadType === 'jenkinsPathFile'
                      ? Vue.h('div', { class: 'field full' }, [
                        Vue.h('label', {}, 'Jenkins 路径模板'),
                        Vue.h('input', {
                          class: 'input',
                          value: String(deployProfileForm.artifactDownloadPathTemplate || ''),
                          onInput: (e) => { deployProfileForm.artifactDownloadPathTemplate = e?.target?.value || '' },
                          placeholder: '{buildUrl}execution/node/3/ws/dist-pre.tar.gz'
                        }),
                        Vue.h('div', { class: 'hint' }, '257 是构建号，配置时不要写死。可用变量：{buildUrl}、{buildNumber}、{baseUrl}、{jobName}。')
                      ])
                      : null,
                    renderArtifactDownloadOutputDirField('支持绝对路径；相对路径会优先落到项目目录，没有关联项目时落到插件 data/downloads。'),
                  ]
                  : null,
                deployForm.paramMode === 'quick'
                  ? Vue.h('div', { class: 'field' }, [
                    Vue.h('label', {}, 'ENV_PROFILE'),
                    Vue.h('select', {
                      class: 'select',
                      value: deployForm.envProfile,
                      onChange: (e) => { deployForm.envProfile = e?.target?.value || 'sit1' }
                    }, [
                      Vue.h('option', { value: 'sit1' }, 'sit1'),
                      Vue.h('option', { value: 'sit2' }, 'sit2'),
                      Vue.h('option', { value: 'uat' }, 'uat'),
                      Vue.h('option', { value: 'prod' }, 'prod')
                    ])
                  ])
                  : null,
                deployForm.paramMode === 'quick'
                  ? Vue.h('div', { class: 'field' }, [
                    Vue.h('label', {}, 'IS_BUILD_ADMIN'),
                    Vue.h('select', {
                      class: 'select',
                      value: deployForm.isBuildAdmin,
                      onChange: (e) => { deployForm.isBuildAdmin = e?.target?.value || '是' }
                    }, [
                      Vue.h('option', { value: '是' }, '是'),
                      Vue.h('option', { value: '否' }, '否')
                    ])
                  ])
                  : null,
                deployForm.paramMode === 'quick'
                  ? Vue.h('div', { class: 'field' }, [
                    Vue.h('label', {}, 'IS_BUILD_MOBILE'),
                    Vue.h('select', {
                      class: 'select',
                      value: deployForm.isBuildMobile,
                      onChange: (e) => { deployForm.isBuildMobile = e?.target?.value || '是' }
                    }, [
                      Vue.h('option', { value: '是' }, '是'),
                      Vue.h('option', { value: '否' }, '否')
                    ])
                  ])
                  : null,
                deployForm.paramMode === 'quick'
                  ? Vue.h('div', { class: 'field' }, [
                    Vue.h('label', {}, 'IS_GRAY'),
                    Vue.h('select', {
                      class: 'select',
                      value: deployForm.isGray,
                      onChange: (e) => { deployForm.isGray = e?.target?.value || '否' }
                    }, [
                      Vue.h('option', { value: '否' }, '否'),
                      Vue.h('option', { value: '是' }, '是')
                    ])
                  ])
                  : null,
                deployForm.paramMode === 'job' && hasLoadedJobParameters.value
                  ? jobParameterDefinitions.value.map((parameter) => renderJobParameterField(parameter))
                  : null,
                deployForm.paramMode === 'job' && !hasLoadedJobParameters.value
                  ? Vue.h('div', { class: 'field full' }, [
                    Vue.h('div', { class: 'hint' }, '当前还没有已加载的参数，请先点击“读取 Job 参数”。')
                  ])
                  : null,
                Vue.h('div', { class: 'field full' }, [
                  Vue.h('label', {}, '配置备注'),
                  Vue.h('textarea', {
                    class: 'textarea',
                    value: String(deployProfileForm.notes || ''),
                    onInput: (e) => { deployProfileForm.notes = e?.target?.value || '' },
                    placeholder: '记录环境说明、变更注意事项等'
                  })
                ])
              ]),
              Vue.h('div', { class: 'btns' }, [
                Vue.h('button', {
                  class: 'btn ghost',
                  onClick: describeJenkinsJob,
                  disabled: runningAction.value === 'jenkins-describe'
                }, '读取 Job 参数'),
                Vue.h('button', {
                  class: 'btn',
                  onClick: triggerDeploy,
                  disabled: runningAction.value === 'jenkins-trigger'
                }, '立即部署'),
                Vue.h('button', {
                  class: 'btn ghost',
                  onClick: queryBuild,
                  disabled: runningAction.value === 'jenkins-query'
                }, '查询构建状态')
              ]),
              Vue.h('div', { class: 'btns' }, [
                Vue.h('button', {
                  class: 'btn',
                  onClick: () => saveDeployProfileAction({ saveAs: false }),
                  disabled: savingDeployProfile.value
                }, savingDeployProfile.value ? '保存中...' : '保存部署配置'),
                Vue.h('button', {
                  class: 'btn ghost',
                  onClick: () => saveDeployProfileAction({ saveAs: true }),
                  disabled: savingDeployProfile.value
                }, '另存为'),
                Vue.h('button', {
                  class: 'btn ghost',
                  onClick: () => syncDeployProfileParamsAction(),
                  disabled: !String(deployProfileForm.id || '').trim() || runningAction.value === `sync-deploy-profile:${deployProfileForm.id}`
                }, runningAction.value === `sync-deploy-profile:${deployProfileForm.id}` ? '同步中...' : '同步已保存参数'),
                Vue.h('button', {
                  class: 'btn ghost',
                  onClick: () => {
                    resetDeployProfileForm()
                    applySmartDefaults()
                  }
                }, '新建方案'),
                Vue.h('button', {
                  class: 'btn danger',
                  onClick: () => deleteDeployProfileAction(),
                  disabled: !String(deployProfileForm.id || '').trim() || runningAction.value === `delete-deploy-profile:${deployProfileForm.id}`
                }, '删除配置')
              ]),
              Vue.h('div', { class: 'btns' }, [
                Vue.h('button', {
                  class: 'btn ghost',
                  onClick: () => { showAdvancedDeploy.value = !showAdvancedDeploy.value }
                }, showAdvancedDeploy.value ? '收起高级配置' : '展开高级配置')
              ]),

              showAdvancedDeploy.value ? Vue.h('div', { class: 'field-grid' }, [
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '目标名称'),
                  optionInput('jenkins-name', targetForm.name, (v) => { targetForm.name = v }, targetNameOptions.value)
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '默认 Job'),
                  optionInput('jenkins-job', targetForm.defaultJobName, (v) => { targetForm.defaultJobName = v }, targetJobOptions.value)
                ]),
                Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'Chromium 方案编号（必填）'),
                  optionInput('jenkins-session-template', targetForm.sessionTemplateId, (v) => { targetForm.sessionTemplateId = v }, targetSessionTemplateOptions.value, {
                    placeholder: 'default',
                    defaultValue: 'default',
                    selectFirstByDefault: true
                  })
                ]),
                Vue.h('div', { class: 'field full' }, [
                  Vue.h('label', {}, 'Jenkins 地址（自动推导）'),
                  Vue.h('input', {
                    class: 'input',
                    value: targetDerivedBaseUrl.value,
                    readOnly: true,
                    placeholder: '从登录地址自动推导'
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
                  Vue.h('label', {}, 'Jenkins 密码/Token'),
                  Vue.h('input', {
                    class: 'input',
                    type: 'password',
                    value: accountForm.token,
                    onInput: (e) => { accountForm.token = e?.target?.value || '' },
                    placeholder: '仅本地存储'
                  })
                ]),
                Vue.h('div', { class: 'field full' }, [
                  Vue.h('div', { class: 'btns' }, [
                    Vue.h('button', { class: 'btn', onClick: saveTarget, disabled: savingTarget.value }, savingTarget.value ? '保存中...' : '保存目标'),
                    Vue.h('button', { class: 'btn', onClick: saveJenkinsAccount, disabled: runningAction.value === 'save-jenkins-account' }, runningAction.value === 'save-jenkins-account' ? '保存中...' : '保存账号'),
                    Vue.h('button', { class: 'btn ghost', onClick: () => setDefaultJenkinsAccount(), disabled: runningAction.value.startsWith('default-jenkins-account:') }, '设为默认账号'),
                    Vue.h('button', { class: 'btn danger', onClick: () => deleteJenkinsAccount(), disabled: runningAction.value.startsWith('delete-jenkins-account:') }, '删除账号')
                  ])
                ])
              ]) : null
            ])
          ])
        ]),

      projectEditorVisible.value ? renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) projectEditorVisible.value = false
        }
      }, [
        Vue.h('div', { class: 'modal-card modal-card--wide' }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', {}, [
              Vue.h('div', { class: 'kicker' }, isCreatingProject.value ? '项目 / 导入' : '项目 / 配置'),
              Vue.h('h3', { class: 'panel-title panel-title--xl' }, isCreatingProject.value ? '导入项目' : '项目配置')
            ]),
            Vue.h('button', { class: 'btn ghost', onClick: () => { projectEditorVisible.value = false } }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            isCreatingProject.value
              ? renderWorkspaceScanSection({
                title: `工作区 Git 列表 (${scannedRepos.value.length})`,
                subtitle: '这里只保留扫描导入。先扫描工作目录，再按单条或批量加入项目。',
                emptyText: '还没有扫描结果。可以先扫描工作目录，再直接加入项目。',
                className: 'panel-subsection--modal'
              })
              : null,
            !isCreatingProject.value
              ? Vue.h('div', { class: 'panel-subsection panel-subsection--modal' }, [
                Vue.h('div', { class: 'panel-subhead' }, [
                  Vue.h('div', {}, [
                    Vue.h('div', { class: 'panel-title' }, '远程目录'),
                    Vue.h('div', { class: 'panel-subtitle' }, '保留最常改的一项，其他配置沿用现有项目数据。')
                  ])
                ]),
                Vue.h('div', { class: 'field-grid' }, renderProjectFormFields())
              ])
              : null
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: () => { projectEditorVisible.value = false } }, isCreatingProject.value ? '完成' : '取消'),
            !isCreatingProject.value
              ? Vue.h('button', { class: 'btn', onClick: saveProject, disabled: savingProject.value }, savingProject.value ? '保存中...' : '保存配置')
              : null
          ])
        ])
      ])) : null,

      branchOpsVisible.value ? renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) {
            resetBranchOpsForm()
            branchOpsVisible.value = false
          }
        }
      }, [
        Vue.h('div', { class: 'modal-card modal-card--wide' }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', {}, [
              Vue.h('div', { class: 'kicker' }, '项目 / 分支'),
              Vue.h('div', { class: 'header-title-row' }, [
                Vue.h('h3', { class: 'panel-title panel-title--xl' }, `分支操作 · ${String(branchOpsProjectName.value || '-')}`),
                renderInfoButton(
                  branchOpsInfoVisible.value,
                  () => { branchOpsInfoVisible.value = !branchOpsInfoVisible.value },
                  branchOpsInfoVisible.value ? '收起分支说明' : '查看分支说明'
                )
              ]),
              Vue.h('div', { class: 'panel-subtitle' }, `${String(branchOpsProjectPath.value || '未记录路径')} · 默认分支 ${String(branchOpsDefaultBranch.value || 'main')}`)
            ]),
            Vue.h('button', {
              class: 'btn ghost',
              onClick: () => {
                resetBranchOpsForm()
                branchOpsVisible.value = false
              }
            }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            branchOpsInfoVisible.value
              ? renderInfoPanel('分支操作说明', [
                '“拉取”用于同步某个分支到本地当前仓库，默认会带上远程名。',
                '“合并”会先切换到目标分支，再按配置决定是否先拉取目标分支，最后把源分支合并进去。',
                '列表里没有的分支也可以手动输入，适合处理临时分支或远程新分支。',
                '勾选 worktree 后，会在独立工作目录里执行，适合不想污染主工作区的发布分支操作。',
                '下方 worktree 列表支持刷新、清理失效记录，以及移除不再需要的独立工作目录。'
              ])
              : null,
            Vue.h('div', { class: 'modal-summary' }, [
              Vue.h('div', { class: 'modal-summary-card' }, [
                Vue.h('div', { class: 'label' }, '当前分支'),
                Vue.h('div', { class: 'value' }, String(branchOpsCurrentBranch.value || '未识别'))
              ]),
              Vue.h('div', { class: 'modal-summary-card' }, [
                Vue.h('div', { class: 'label' }, '可选分支'),
                Vue.h('div', { class: 'value' }, String(branchOpsBranchOptions.value.length || 0))
              ]),
              Vue.h('div', { class: 'modal-summary-card' }, [
                Vue.h('div', { class: 'label' }, '最近 Git'),
                Vue.h('div', { class: 'value' }, String(
                  ((projects.value || []).find((item) => String(item?.id || '') === String(branchOpsForm.projectId || ''))?.lastGitAction)
                  || '未执行'
                ))
              ]),
              Vue.h('div', { class: 'modal-summary-card' }, [
                Vue.h('div', { class: 'label' }, '独立 worktree'),
                Vue.h('div', { class: 'value' }, String(branchOpsManagedWorktreeCount.value || 0))
              ])
            ]),
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, '项目'),
                optionInput('branch-ops-project-id', branchOpsForm.projectId, (v) => {
                  branchOpsForm.projectId = v
                  const nextProject = (projects.value || []).find((item) => String(item?.id || '') === String(v || '')) || null
                  syncBranchOpsProject(nextProject)
                  branchOpsCurrentBranch.value = ''
                  branchOpsBranches.value = []
                  branchOpsWorktrees.value = []
                  branchOpsForm.branch = ''
                  branchOpsForm.targetBranch = String(nextProject?.defaultBranch || '')
                  Promise.resolve().then(() => Promise.all([
                    loadBranchOpsBranches({ silent: true }),
                    loadBranchOpsWorktrees({ silent: true })
                  ]))
                }, gitProjectIdOptions.value, { selectFirstByDefault: true })
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '动作'),
                Vue.h('select', {
                  class: 'select',
                  value: branchOpsForm.action,
                  onChange: (e) => {
                    branchOpsForm.action = e?.target?.value || 'pull'
                    const preferredBranch = String(branchOpsCurrentBranch.value || branchOpsDefaultBranch.value || '')
                    if (branchOpsForm.action === 'pull') {
                      if (!String(branchOpsForm.branch || '').trim()) {
                        branchOpsForm.branch = preferredBranch
                      }
                    } else {
                      if (!String(branchOpsForm.targetBranch || '').trim()) {
                        branchOpsForm.targetBranch = preferredBranch
                      }
                      if (String(branchOpsForm.branch || '').trim() === String(branchOpsForm.targetBranch || '').trim()) {
                        branchOpsForm.branch = ''
                      }
                    }
                  }
                }, [
                  Vue.h('option', { value: 'pull' }, '拉取'),
                  Vue.h('option', { value: 'merge' }, '合并')
                ])
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '执行方式'),
                Vue.h('select', {
                  class: 'select',
                  value: branchOpsForm.executionMode,
                  onChange: (e) => {
                    branchOpsForm.executionMode = e?.target?.value || 'repo'
                    if (branchOpsForm.executionMode !== 'worktree') {
                      branchOpsForm.worktreePath = ''
                    }
                  }
                }, [
                  Vue.h('option', { value: 'repo' }, '直接操作仓库'),
                  Vue.h('option', { value: 'worktree' }, '独立 worktree')
                ])
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '远程'),
                optionInput('branch-ops-remote', branchOpsForm.remote, (v) => { branchOpsForm.remote = v }, ['origin'], { defaultValue: 'origin' })
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '超时(ms)'),
                Vue.h('input', {
                  class: 'input',
                  type: 'number',
                  value: String(branchOpsForm.timeoutMs || 60000),
                  onInput: (e) => { branchOpsForm.timeoutMs = Number(e?.target?.value || 60000) }
                })
              ]),
              branchOpsUsesWorktree.value
                ? Vue.h('div', { class: 'field full' }, [
                  Vue.h('label', {}, 'worktree 路径（可选）'),
                  Vue.h('input', {
                    class: 'input',
                    value: String(branchOpsForm.worktreePath || ''),
                    placeholder: '留空自动生成到仓库同级的 worktrees 目录',
                    onInput: (e) => { branchOpsForm.worktreePath = e?.target?.value || '' }
                  }),
                  Vue.h('div', { class: 'hint' }, branchOpsForm.action === 'merge'
                    ? `会按目标分支 ${String(branchOpsWorktreeBranch.value || '(待选择)')} 创建或复用独立 worktree。`
                    : `请先选择要拉取的分支；worktree 拉取不支持“按当前分支自动判断”。`)
                ])
                : null,
              branchOpsForm.action === 'pull'
                ? Vue.h('div', { class: 'field full' }, [
                  Vue.h('label', {}, '拉取分支'),
                  optionInput(
                    'branch-ops-pull-branch',
                    branchOpsForm.branch,
                    (v) => { branchOpsForm.branch = v },
                    branchOpsBranchOptions.value,
                    { placeholder: '默认按当前分支拉取' }
                  ),
                  Vue.h('div', { class: 'hint' }, '留空时等价于在当前分支执行普通 git pull。')
                ])
                : null,
              branchOpsForm.action === 'merge'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '目标分支'),
                  optionInput(
                    'branch-ops-target-branch',
                    branchOpsForm.targetBranch,
                    (v) => { branchOpsForm.targetBranch = v },
                    branchOpsTargetBranchOptions.value,
                    { placeholder: '例如 develop / release' }
                  )
                ])
                : null,
              branchOpsForm.action === 'merge'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, '源分支'),
                  optionInput(
                    'branch-ops-source-branch',
                    branchOpsForm.branch,
                    (v) => { branchOpsForm.branch = v },
                    branchOpsSourceBranchOptions.value,
                    { placeholder: '例如 feature/demo' }
                  )
                ])
                : null,
              branchOpsForm.action === 'merge'
                ? Vue.h('div', { class: 'field full' }, [
                  Vue.h('label', {}, '合并前动作'),
                  Vue.h('label', { class: 'checkbox-line' }, [
                    Vue.h('input', {
                      type: 'checkbox',
                      checked: Boolean(branchOpsForm.pullBeforeMerge),
                      onChange: (e) => { branchOpsForm.pullBeforeMerge = Boolean(e?.target?.checked) }
                    }),
                    Vue.h('span', {}, '切换到目标分支后，先执行一次拉取')
                  ])
                ])
                : null,
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, `分支候选 (${branchOpsBranchOptions.value.length})`),
                branchOpsBranchOptions.value.length
                  ? Vue.h('div', { class: 'tag-line' }, branchOpsBranchOptions.value.map((item) => Vue.h('span', { class: 'tag' }, item)))
                  : Vue.h('div', { class: 'hint' }, branchOpsLoading.value ? '正在读取分支列表...' : '暂未读取到分支，可手动输入')
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, `worktree 列表（含主工作区，共 ${branchOpsWorktrees.value.length} 条）`),
                Vue.h('div', { class: 'btns' }, [
                  Vue.h('button', {
                    class: 'btn ghost',
                    type: 'button',
                    onClick: () => loadBranchOpsWorktrees(),
                    disabled: branchOpsWorktreeLoading.value
                  }, branchOpsWorktreeLoading.value ? '刷新中...' : '刷新 worktree'),
                  Vue.h('button', {
                    class: 'btn ghost',
                    type: 'button',
                    onClick: pruneBranchOpsWorktrees,
                    disabled: String(runningAction.value || '') === 'git-worktree:prune'
                  }, String(runningAction.value || '') === 'git-worktree:prune' ? '清理中...' : '清理失效记录')
                ]),
                branchOpsWorktrees.value.length
                  ? Vue.h('div', { class: 'list' }, branchOpsWorktrees.value.map((item) => {
                    const branchName = String(item?.branch || '').trim()
                    const actionKey = `git-worktree:${item?.path || ''}`
                    const itemBusy = String(runningAction.value || '').includes(actionKey)
                    return Vue.h('div', { class: 'row' }, [
                      Vue.h('div', { class: 'row-title' }, branchName || (item?.detached ? 'detached' : '未识别分支')),
                      Vue.h('div', { class: 'row-sub' }, String(item?.path || '-')),
                      Vue.h('div', { class: 'tag-line' }, [
                        item?.isMainWorktree ? Vue.h('span', { class: 'tag' }, '主工作区') : Vue.h('span', { class: 'tag' }, '独立 worktree'),
                        branchName ? Vue.h('span', { class: 'tag' }, branchName) : null,
                        item?.detached ? Vue.h('span', { class: 'tag' }, 'detached') : null
                      ].filter(Boolean)),
                      item?.head
                        ? Vue.h('div', { class: 'hint' }, `HEAD ${String(item.head)}`)
                        : null,
                      item?.isMainWorktree
                        ? Vue.h('div', { class: 'hint' }, '主工作区仅展示，不支持从这里移除。')
                        : Vue.h('div', { class: 'row-actions' }, [
                          Vue.h('button', {
                            class: 'btn ghost',
                            type: 'button',
                            onClick: () => removeBranchOpsWorktree(item, { deleteLocalBranch: false }),
                            disabled: itemBusy
                          }, itemBusy ? '处理中...' : '移除 worktree'),
                          Vue.h('button', {
                            class: 'btn ghost',
                            type: 'button',
                            onClick: () => removeBranchOpsWorktree(item, { deleteLocalBranch: true }),
                            disabled: itemBusy || !branchName
                          }, itemBusy ? '处理中...' : '移除并删分支')
                        ])
                    ])
                  }))
                  : Vue.h('div', { class: 'hint' }, branchOpsWorktreeLoading.value ? '正在读取 worktree 列表...' : '暂无 worktree 记录')
              ])
            ])
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', {
              class: 'btn ghost',
              onClick: () => Promise.all([
                loadBranchOpsBranches(),
                loadBranchOpsWorktrees({ silent: true })
              ]),
              disabled: branchOpsLoading.value || branchOpsWorktreeLoading.value
            }, (branchOpsLoading.value || branchOpsWorktreeLoading.value) ? '刷新中...' : '刷新分支 / worktree'),
            Vue.h('button', {
              class: 'btn ghost',
              onClick: () => {
                const matchedProject = (projects.value || []).find((item) => String(item?.id || '') === String(branchOpsForm.projectId || '')) || null
                resetBranchOpsForm()
                branchOpsVisible.value = false
                openGitOpsModal(matchedProject)
              }
            }, '打开通用 Git'),
            Vue.h('button', {
              class: 'btn ghost',
              onClick: () => {
                resetBranchOpsForm()
                branchOpsVisible.value = false
              }
            }, '取消'),
            Vue.h('button', {
              class: 'btn',
              onClick: runBranchOperation,
              disabled: String(runningAction.value || '').startsWith('git:')
            }, String(runningAction.value || '') === `git:${branchOpsForm.action}`
              ? (branchOpsForm.action === 'merge' ? '合并中...' : '拉取中...')
              : (branchOpsForm.action === 'merge' ? '执行合并' : '执行拉取'))
          ])
        ])
      ])) : null,

      gitOpsVisible.value ? renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) gitOpsVisible.value = false
        }
      }, [
        Vue.h('div', { class: 'modal-card' }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', {}, [
              Vue.h('div', { class: 'kicker' }, '项目 / Git'),
              Vue.h('h3', { class: 'panel-title panel-title--xl' }, 'Git 操作')
            ]),
            Vue.h('button', { class: 'btn ghost', onClick: () => { gitOpsVisible.value = false } }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', {}, '项目'),
                optionInput('git-project-id', gitForm.projectId, (v) => { gitForm.projectId = v }, gitProjectIdOptions.value, { selectFirstByDefault: true })
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '动作'),
                Vue.h('select', {
                  class: 'select',
                  value: gitForm.action,
                  onChange: (e) => { gitForm.action = e?.target?.value || 'status' }
                }, ['status', 'fetch', 'pull', 'checkout', 'push', 'branches'].map((item) => Vue.h('option', { value: item }, item)))
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '分支'),
                optionInput('git-branch', gitForm.branch, (v) => { gitForm.branch = v }, projectBranchOptions.value)
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '远程'),
                optionInput('git-remote', gitForm.remote, (v) => { gitForm.remote = v }, ['origin'], { defaultValue: 'origin' })
              ])
            ])
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: () => { gitOpsVisible.value = false } }, '取消'),
            Vue.h('button', { class: 'btn', onClick: () => runGit(), disabled: String(runningAction.value || '').startsWith('git:') }, '执行 Git 操作')
          ])
        ])
      ])) : null,

      deployConsoleVisible.value ? renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) deployConsoleVisible.value = false
        }
      }, [
        Vue.h('div', { class: 'modal-card modal-card--wide' }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', {}, [
              Vue.h('div', { class: 'kicker' }, '项目 / 部署'),
              Vue.h('div', { class: 'header-title-row' }, [
                Vue.h('h3', { class: 'panel-title panel-title--xl' }, `部署参数 · ${String(selectedDeployProject.value?.name || '-')}`),
                renderInfoButton(
                  deployRunInfoVisible.value,
                  () => { deployRunInfoVisible.value = !deployRunInfoVisible.value },
                  deployRunInfoVisible.value ? '收起部署说明' : '查看部署说明'
                )
              ])
            ]),
            Vue.h('button', { class: 'btn ghost', onClick: () => { deployConsoleVisible.value = false; deployRunInfoVisible.value = false } }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            deployRunInfoVisible.value
              ? renderInfoPanel('本次部署说明', [
                '这里调整的是当前这次部署要用的参数，不会自动改写 Jenkins 配置本身。',
                '如果需要维护 Job、地址或账号，请回到部署页面编辑部署入口或部署配置。',
                '没有预设参数时，直接点击“立即部署”即可。'
              ])
              : null,
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field full' }, [
                Vue.h('div', { class: 'header-title-row' }, [
                  Vue.h('label', {}, '部署配置'),
                  Vue.h('button', {
                    class: 'btn ghost',
                    onClick: () => {
                      deployConsoleVisible.value = false
                      openDeployEditor(null, deployProjectId.value)
                    }
                  }, '新增方案')
                ]),
                optionInput('deploy-profile-id', deployProfileForm.id, (v) => {
                  deployProfileForm.id = v
                  selectedDeployProfileId.value = String(v || '')
                  const profile = getDeployProfileById(v)
                  if (profile) {
                    useDeployProfile(profile)
                    Promise.resolve().then(() => autoLoadProjectDeployParams(profile))
                  } else {
                    resetDeployProfileForm()
                    applySmartDefaults()
                  }
                }, deployProfileOptions.value)
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('div', { class: 'hint' }, selectedDeployProfile.value
                  ? `${String(selectedDeployProject.value?.defaultDeployProfileId || '') === String(selectedDeployProfile.value?.id || '')
                    ? '当前已绑定项目默认 Jenkins 配置'
                    : `当前使用 ${String(selectedDeployProfile.value?.name || '-')}` }，Job 与 Jenkins 主机信息直接取这条配置。`
                  : '请选择一条 Jenkins 配置后，再读取或编辑 Job 参数。')
              ]),
              renderDeployHistorySection(selectedDeployTrackHistory.value),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', {}, '产物下载'),
                Vue.h('select', {
                  class: 'select',
                  value: deployProfileForm.artifactDownloadMode,
                  onChange: (e) => { deployProfileForm.artifactDownloadMode = normalizeArtifactDownloadMode(e?.target?.value || 'off') }
                }, ARTIFACT_DOWNLOAD_MODES.map((item) => Vue.h('option', { value: item.value }, item.label)))
              ]),
              deployProfileForm.artifactDownloadMode !== 'off'
                ? [
                  Vue.h('div', { class: 'field' }, [
                    Vue.h('label', {}, '下载方式'),
                    Vue.h('select', {
                      class: 'select',
                      value: deployProfileForm.artifactDownloadType,
                      onChange: (e) => { deployProfileForm.artifactDownloadType = normalizeArtifactDownloadType(e?.target?.value || 'jenkinsArchive') }
                    }, ARTIFACT_DOWNLOAD_TYPES.map((item) => Vue.h('option', { value: item.value }, item.label))),
                    Vue.h('div', { class: 'hint' }, '支持 Jenkins 归档产物和 Jenkins 路径文件，后续还可以继续扩展下载链接或 Nginx 目录。')
                  ]),
                  deployProfileForm.artifactDownloadType === 'jenkinsPathFile'
                    ? Vue.h('div', { class: 'field full' }, [
                      Vue.h('label', {}, 'Jenkins 路径模板'),
                      Vue.h('input', {
                        class: 'input',
                        value: String(deployProfileForm.artifactDownloadPathTemplate || ''),
                        onInput: (e) => { deployProfileForm.artifactDownloadPathTemplate = e?.target?.value || '' },
                        placeholder: '{buildUrl}execution/node/3/ws/dist-pre.tar.gz'
                      }),
                      Vue.h('div', { class: 'hint' }, '257 是构建号，配置时不要写死。可用变量：{buildUrl}、{buildNumber}、{baseUrl}、{jobName}。')
                    ])
                    : null,
                  renderArtifactDownloadOutputDirField('手动下载会显示按钮；自动下载会在 Jenkins 构建成功后自动落盘。'),
                ]
                : null,
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'ENV_PROFILE'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.envProfile,
                    onChange: (e) => { deployForm.envProfile = e?.target?.value || 'sit1' }
                  }, [
                    Vue.h('option', { value: 'sit1' }, 'sit1'),
                    Vue.h('option', { value: 'sit2' }, 'sit2'),
                    Vue.h('option', { value: 'uat' }, 'uat'),
                    Vue.h('option', { value: 'prod' }, 'prod')
                  ])
                ])
                : null,
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'IS_BUILD_ADMIN'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.isBuildAdmin,
                    onChange: (e) => { deployForm.isBuildAdmin = e?.target?.value || '是' }
                  }, [Vue.h('option', { value: '是' }, '是'), Vue.h('option', { value: '否' }, '否')])
                ])
                : null,
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'IS_BUILD_MOBILE'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.isBuildMobile,
                    onChange: (e) => { deployForm.isBuildMobile = e?.target?.value || '是' }
                  }, [Vue.h('option', { value: '是' }, '是'), Vue.h('option', { value: '否' }, '否')])
                ])
                : null,
              deployForm.paramMode === 'quick'
                ? Vue.h('div', { class: 'field' }, [
                  Vue.h('label', {}, 'IS_GRAY'),
                  Vue.h('select', {
                    class: 'select',
                    value: deployForm.isGray,
                    onChange: (e) => { deployForm.isGray = e?.target?.value || '否' }
                  }, [Vue.h('option', { value: '否' }, '否'), Vue.h('option', { value: '是' }, '是')])
                ])
                : null,
              deployForm.paramMode === 'job' && hasLoadedJobParameters.value
                ? jobParameterDefinitions.value.map((parameter) => renderJobParameterField(parameter))
                : null,
              deployForm.paramMode === 'job' && !hasLoadedJobParameters.value
                ? Vue.h('div', { class: 'field full' }, [
                  Vue.h('div', { class: 'hint' }, runningAction.value === 'jenkins-describe' ? '正在自动读取参数...' : '当前还没有已加载的参数，系统会自动读取；也可以手动点击“读取 Job 参数”。')
                ])
                : null,
              deployForm.paramMode === 'none'
                ? Vue.h('div', { class: 'field full' }, [
                  Vue.h('div', { class: 'hint' }, '当前方案没有预设参数，直接点击“部署”即可。')
                ])
                : null
            ]),
            Vue.h('div', { class: 'btns' }, [
              Vue.h('button', {
                class: 'btn ghost',
                onClick: saveProjectDeployConfig,
                disabled: !String(selectedDeployProfileId.value || deployProfileForm.id || '').trim() || savingDeployProfile.value
              }, savingDeployProfile.value ? '保存中...' : '保存配置'),
              Vue.h('button', {
                class: 'btn ghost',
                onClick: describeJenkinsJob,
                disabled: !String(selectedDeployProfileId.value || deployProfileForm.id || '').trim() || runningAction.value === 'jenkins-describe'
              }, runningAction.value === 'jenkins-describe' ? '读取中...' : '读取 Job 参数'),
              Vue.h('button', {
                class: 'btn',
                onClick: triggerDeploy,
                disabled: !String(selectedDeployProfileId.value || deployProfileForm.id || '').trim() || runningAction.value === 'jenkins-trigger'
              }, runningAction.value === 'jenkins-trigger' ? '部署中...' : '立即部署')
            ])
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: () => { deployConsoleVisible.value = false; deployRunInfoVisible.value = false } }, '关闭')
          ])
        ])
      ])) : null,

      isProjectsPage && targetConfigVisible.value ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: closeTargetConfig }, [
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
                    Vue.h('div', { class: 'dense-table-body' }, (jenkinsTargets.value || []).map((item) => renderTargetRow(item)))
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

      isProjectsPage && targetEditorVisible.value ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: () => { targetEditorVisible.value = false } }, [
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

      isProjectsPage && deployProfileListVisible.value ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: () => { deployProfileListVisible.value = false } }, [
        Vue.h('div', { class: 'modal-card modal-card--wide', onClick: (event) => event.stopPropagation() }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'panel-title' }, `部署方案列表 (${filteredDeployProfiles.value.length}/${deployProfiles.value.length})`),
            Vue.h('div', { class: 'btns' }, [
              Vue.h('input', {
                class: 'input',
                style: 'min-width: 240px;',
                value: deployProfileSearch.value,
                onInput: (e) => { deployProfileSearch.value = e?.target?.value || '' },
                placeholder: '搜索方案（名称 / Job / URL）'
              }),
              Vue.h('button', { class: 'btn primary', onClick: () => { deployProfileListVisible.value = false; openDeployEditor(null) } }, '新增方案')
            ])
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            (filteredDeployProfiles.value || []).length
              ? Vue.h('div', { class: 'dense-table-wrap' }, [
                renderDenseTableHead(['部署方案', '关联信息', 'Job / 参数', '操作'], 'dense-table--deploys'),
                Vue.h('div', { class: 'dense-table-body' }, (filteredDeployProfiles.value || []).map((profile) => renderDeployProfileRow(profile)))
              ])
              : Vue.h('div', { class: 'empty-state' }, '还没有部署方案。点击"新增方案"创建。')
          ]),
          Vue.h('div', { class: 'modal-foot btns' }, [
            Vue.h('button', { class: 'btn ghost', onClick: () => { deployProfileListVisible.value = false } }, '关闭')
          ])
        ])
      ])) : null,

      isProjectsPage && deployEditorVisible.value ? renderModalInBody(Vue.h('div', { class: 'modal-overlay', onClick: () => { deployEditorVisible.value = false; deployEditorInfoVisible.value = false } }, [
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

export default createDevOpsHubPage({ pageMode: 'projects' })
