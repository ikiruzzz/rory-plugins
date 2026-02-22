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

function toDisplayTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function formatBytes(value) {
  const size = Number(value || 0)
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let amount = size
  let idx = 0
  while (amount >= 1024 && idx < units.length - 1) {
    amount /= 1024
    idx += 1
  }
  const fixed = amount >= 100 || idx === 0 ? 0 : 1
  return `${amount.toFixed(fixed)} ${units[idx]}`
}

function guessParentPath(filePath) {
  const raw = String(filePath || '').trim()
  if (!raw) return ''
  const normalized = raw.replace(/\\/g, '/')
  const idx = normalized.lastIndexOf('/')
  if (idx <= 0) return ''
  return normalized.slice(0, idx)
}

function splitPathToBreadcrumbs(path) {
  if (!path) return []
  const normalized = String(path).replace(/\\/g, '/')
  const parts = normalized.split('/').filter(Boolean)
  const result = []
  let current = ''
  parts.forEach((part, idx) => {
    current = current ? `${current}/${part}` : `/${part}`
    result.push({ name: part, path: current, isLast: idx === parts.length - 1 })
  })
  return result
}

function renderModalInBody(node) {
  if (!node || !Vue?.Teleport) return node
  return Vue.h(Vue.Teleport, { to: 'body' }, [node])
}

const TRANSFER_HANDLER_MAP = {
  listProfiles: 'transferListProfiles',
  saveProfile: 'transferSaveProfile',
  deleteProfile: 'transferDeleteProfile',
  importLegacyProfiles: 'transferImportLegacyProfiles',
  listHosts: 'hostsList',
  saveHost: 'hostsSave',
  deleteHost: 'hostsDelete',
  listLocalEntries: 'transferListLocalEntries',
  listRemoteEntries: 'transferListRemoteEntries',
  downloadFiles: 'transferDownloadFiles',
  uploadFiles: 'transferUploadFiles',
  uploadToConfluence: 'transferUploadToConfluence'
}

// SVG Icons
const ICONS = {
  folder: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2z"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14,2 14,8 20,8"/></svg>',
  arrowUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  arrowDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
  chevronRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9,18 15,12 9,6"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>',
  folderOpen: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h6l2 2h6a2 2 0 012 2v1H4v9a1 1 0 001 1h14l2-7H6.5"/></svg>',
  server: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>',
  unlink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>',
  sortAsc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12l7-7 7 7"/></svg>',
  sortDesc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7 7 7-7"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>',
  disk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>'
}

export default {
  name: 'TransferPage',
  setup() {
    const loading = Vue.ref(false)
    const saving = Vue.ref(false)
    const errorText = Vue.ref('')
    const statusText = Vue.ref('就绪')
    const outputText = Vue.ref('')

    const hosts = Vue.ref([])
    const hostEditorVisible = Vue.ref(false)
    const editingHostId = Vue.ref('')

    const workspaces = Vue.ref([])
    const activeWorkspaceId = Vue.ref('')

    const localCurrentPath = Vue.ref('')
    const localEntries = Vue.ref([])
    const localLoading = Vue.ref(false)
    const localSelectedPaths = Vue.ref([])
    const localPathHistory = Vue.ref([])

    const remoteCurrentPath = Vue.ref('')
    const remoteEntries = Vue.ref([])
    const remoteLoading = Vue.ref(false)
    const remoteSelectedPaths = Vue.ref([])
    const remoteConnected = Vue.ref(false)
    const remoteConnectedHost = Vue.ref(null)
    const remotePathHistory = Vue.ref([])

    const hostSelectModalVisible = Vue.ref(false)
    const transferMode = Vue.ref('')
    const transferInProgress = Vue.ref(false)

    // Search & Sort
    const localSearchQuery = Vue.ref('')
    const localSortBy = Vue.ref('name') // name, size, time
    const localSortAsc = Vue.ref(true)
    const remoteSearchQuery = Vue.ref('')
    const remoteSortBy = Vue.ref('name')
    const remoteSortAsc = Vue.ref(true)

    const form = Vue.reactive({
      id: '',
      name: '',
      host: '',
      port: 22,
      username: '',
      password: '',
      rememberPassword: true,
      proxyServer: '',
      proxyUsername: '',
      proxyPassword: '',
      tags: '',
      notes: ''
    })

    const invoke = async (handler, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) throw new Error('IPC 通道不可用')
      const mappedHandler = TRANSFER_HANDLER_MAP[handler] || handler
      return await ipc.invoke(`plugin:mywork:${mappedHandler}`, payload)
    }

    const setOutput = (value) => {
      outputText.value = safeStringify(value)
    }

    const resetForm = () => {
      form.id = ''
      form.name = ''
      form.host = ''
      form.port = 22
      form.username = ''
      form.password = ''
      form.rememberPassword = true
      form.proxyServer = ''
      form.proxyUsername = ''
      form.proxyPassword = ''
      form.tags = ''
      form.notes = ''
      editingHostId.value = ''
    }

    const loadHosts = async () => {
      try {
        const res = await invoke('listHosts', {})
        hosts.value = Array.isArray(res?.hosts) ? res.hosts : []
        console.log('[TransferPage] Loaded hosts:', hosts.value)
      } catch (error) {
        console.error('[TransferPage] Failed to load hosts:', error)
        hosts.value = []
      }
    }

    const loadWorkspaces = () => {
      try {
        const stored = localStorage.getItem('file-manager-workspaces')
        workspaces.value = stored ? JSON.parse(stored) : []
      } catch {
        workspaces.value = []
      }
    }

    const saveWorkspacesToStorage = () => {
      try {
        localStorage.setItem('file-manager-workspaces', JSON.stringify(workspaces.value))
      } catch {}
    }

    const loadLocalDirectory = async (dirPath) => {
      localLoading.value = true
      errorText.value = ''
      try {
        const res = await invoke('listLocalEntries', {
          dirPath,
          recursive: false,
          includeHidden: false,
          includeDirectories: true,
          maxEntries: 5000
        })
        localCurrentPath.value = res?.dirPath || dirPath
        localEntries.value = Array.isArray(res?.entries) ? res.entries : []
        localSelectedPaths.value = []
        statusText.value = `本地: ${localCurrentPath.value}`
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        localLoading.value = false
      }
    }

    const navigateLocalUp = () => {
      const parent = guessParentPath(localCurrentPath.value)
      if (parent && parent !== localCurrentPath.value) {
        localPathHistory.value.push(localCurrentPath.value)
        loadLocalDirectory(parent)
      }
    }

    const navigateLocalInto = (entry) => {
      if (!entry?.isDirectory || !entry?.path) return
      localPathHistory.value.push(localCurrentPath.value)
      loadLocalDirectory(entry.path)
    }

    const navigateLocalBreadcrumb = (path) => {
      if (path && path !== localCurrentPath.value) {
        localPathHistory.value.push(localCurrentPath.value)
        loadLocalDirectory(path)
      }
    }

    const toggleLocalSelection = (path) => {
      const idx = localSelectedPaths.value.indexOf(path)
      if (idx >= 0) {
        localSelectedPaths.value.splice(idx, 1)
      } else {
        localSelectedPaths.value.push(path)
      }
    }

    const selectAllLocal = () => {
      localSelectedPaths.value = localEntries.value.filter(e => !e.isDirectory).map(e => e.path)
    }

    const clearLocalSelection = () => {
      localSelectedPaths.value = []
    }

    const pickLocalDirectory = async () => {
      const dialog = window.electron?.dialog
      if (!dialog?.showOpenDialog) {
        errorText.value = '目录选择能力不可用'
        return
      }
      const result = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
      if (result?.canceled || !Array.isArray(result?.filePaths) || !result.filePaths.length) return
      await loadLocalDirectory(result.filePaths[0])
    }

    const saveCurrentAsWorkspace = () => {
      if (!localCurrentPath.value) {
        errorText.value = '请先选择一个本地目录'
        return
      }
      const name = window.prompt('输入工作区名称:', localCurrentPath.value.split('/').pop() || localCurrentPath.value)
      if (!name) return
      const id = `ws_${Date.now()}`
      workspaces.value.push({ id, name, path: localCurrentPath.value, createdAt: new Date().toISOString() })
      activeWorkspaceId.value = id
      saveWorkspacesToStorage()
      statusText.value = `工作区已保存: ${name}`
    }

    const switchWorkspace = async (id) => {
      activeWorkspaceId.value = id
      const workspace = workspaces.value.find(w => w.id === id)
      if (workspace?.path) await loadLocalDirectory(workspace.path)
    }

    const deleteWorkspace = (id) => {
      const idx = workspaces.value.findIndex(w => w.id === id)
      if (idx >= 0) {
        workspaces.value.splice(idx, 1)
        saveWorkspacesToStorage()
        if (activeWorkspaceId.value === id) activeWorkspaceId.value = ''
      }
    }

    const connectRemote = async (host) => {
      console.log('[TransferPage] Connecting to host:', host)
      remoteLoading.value = true
      errorText.value = ''
      statusText.value = `正在连接 ${host.name}...`
      try {
        const res = await invoke('listRemoteEntries', {
          profileId: host.id,
          remotePath: host.homeDir || '/'
        })
        console.log('[TransferPage] Connection result:', res)
        remoteConnected.value = true
        remoteConnectedHost.value = host
        remoteCurrentPath.value = res?.remotePath || '/'
        remoteEntries.value = Array.isArray(res?.entries) ? res.entries : []
        remoteSelectedPaths.value = []
        statusText.value = `已连接 ${host.name}`
      } catch (error) {
        console.error('[TransferPage] Connection error:', error)
        remoteConnected.value = false
        errorText.value = `连接失败: ${error?.message || String(error)}`
        statusText.value = '连接失败'
      } finally {
        remoteLoading.value = false
      }
    }

    const disconnectRemote = () => {
      remoteConnected.value = false
      remoteConnectedHost.value = null
      remoteCurrentPath.value = ''
      remoteEntries.value = []
      remoteSelectedPaths.value = []
      statusText.value = '已断开连接'
    }

    const loadRemoteDirectory = async (dirPath) => {
      if (!remoteConnected.value || !remoteConnectedHost.value) return
      remoteLoading.value = true
      errorText.value = ''
      try {
        const res = await invoke('listRemoteEntries', {
          profileId: remoteConnectedHost.value.id,
          remotePath: dirPath
        })
        remoteCurrentPath.value = res?.remotePath || dirPath
        remoteEntries.value = Array.isArray(res?.entries) ? res.entries : []
        remoteSelectedPaths.value = []
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        remoteLoading.value = false
      }
    }

    const navigateRemoteUp = () => {
      const parent = guessParentPath(remoteCurrentPath.value)
      if (parent && parent !== remoteCurrentPath.value) {
        remotePathHistory.value.push(remoteCurrentPath.value)
        loadRemoteDirectory(parent)
      }
    }

    const navigateRemoteInto = (entry) => {
      if (!entry?.isDirectory || !entry?.name) return
      remotePathHistory.value.push(remoteCurrentPath.value)
      const newPath = remoteCurrentPath.value === '/' ? `/${entry.name}` : `${remoteCurrentPath.value}/${entry.name}`
      loadRemoteDirectory(newPath)
    }

    const navigateRemoteBreadcrumb = (path) => {
      if (path && path !== remoteCurrentPath.value) {
        remotePathHistory.value.push(remoteCurrentPath.value)
        loadRemoteDirectory(path)
      }
    }

    const toggleRemoteSelection = (path) => {
      const idx = remoteSelectedPaths.value.indexOf(path)
      if (idx >= 0) {
        remoteSelectedPaths.value.splice(idx, 1)
      } else {
        remoteSelectedPaths.value.push(path)
      }
    }

    const selectAllRemote = () => {
      remoteSelectedPaths.value = remoteEntries.value.filter(e => !e.isDirectory).map(e => {
        const basePath = remoteCurrentPath.value === '/' ? '' : remoteCurrentPath.value
        return `${basePath}/${e.name}`
      })
    }

    const clearRemoteSelection = () => {
      remoteSelectedPaths.value = []
    }

    const startUpload = () => {
      if (!localSelectedPaths.value.length) {
        errorText.value = '请先选择要上传的本地文件'
        return
      }
      transferMode.value = 'upload'
      hostSelectModalVisible.value = true
    }

    const startDownload = () => {
      if (!remoteSelectedPaths.value.length) {
        errorText.value = '请先选择要下载的远程文件'
        return
      }
      transferMode.value = 'download'
      hostSelectModalVisible.value = true
    }

    const executeTransfer = async (host) => {
      hostSelectModalVisible.value = false
      transferInProgress.value = true
      errorText.value = ''
      try {
        if (transferMode.value === 'upload') {
          const res = await invoke('uploadFiles', {
            profileId: host.id,
            localPaths: localSelectedPaths.value,
            remoteDir: remoteCurrentPath.value || '/',
            overwrite: true
          })
          setOutput(res)
          statusText.value = `上传完成: ${res?.fileCount || 0} 个文件`
          if (remoteConnected.value) await loadRemoteDirectory(remoteCurrentPath.value)
        } else {
          const res = await invoke('downloadFiles', {
            profileId: host.id,
            remotePaths: remoteSelectedPaths.value,
            localDir: localCurrentPath.value,
            overwrite: true
          })
          setOutput(res)
          statusText.value = `下载完成: ${res?.fileCount || 0} 个文件`
          if (localCurrentPath.value) await loadLocalDirectory(localCurrentPath.value)
        }
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        transferInProgress.value = false
      }
    }

    const openNewHostEditor = () => {
      resetForm()
      hostEditorVisible.value = true
    }

    const openEditHostEditor = (host) => {
      form.id = String(host?.id || '')
      form.name = String(host?.name || '')
      form.host = String(host?.host || '')
      form.port = Number(host?.port || 22)
      form.username = String(host?.username || '')
      form.password = String(host?.password || '')
      form.rememberPassword = Boolean(host?.rememberPassword)
      form.proxyServer = String(host?.proxy?.server || '')
      form.proxyUsername = String(host?.proxy?.username || '')
      form.proxyPassword = String(host?.proxy?.password || '')
      form.tags = Array.isArray(host?.tags) ? host.tags.join(', ') : ''
      form.notes = String(host?.notes || '')
      editingHostId.value = String(host?.id || '')
      hostEditorVisible.value = true
    }

    const saveHost = async () => {
      if (!form.name) { errorText.value = '名称必填'; return }
      if (!form.host) { errorText.value = '主机地址必填'; return }
      if (!form.username) { errorText.value = '用户名必填'; return }
      saving.value = true
      try {
        const proxyServer = String(form.proxyServer || '').trim()
        const res = await invoke('saveHost', {
          id: form.id || undefined,
          name: form.name,
          host: form.host,
          port: Number(form.port || 22),
          username: form.username,
          password: form.password,
          rememberPassword: form.rememberPassword,
          proxy: proxyServer ? { server: proxyServer, username: form.proxyUsername, password: form.proxyPassword } : undefined,
          tags: form.tags ? form.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
          notes: form.notes
        })
        setOutput(res)
        await loadHosts()
        hostEditorVisible.value = false
        statusText.value = form.id ? '主机已更新' : '主机已创建'
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        saving.value = false
      }
    }

    const removeHost = async (host) => {
      if (!window.confirm(`确认删除主机 ${host?.name}?`)) return
      try {
        await invoke('deleteHost', { hostId: host.id })
        await loadHosts()
        statusText.value = '主机已删除'
      } catch (error) {
        errorText.value = error?.message || String(error)
      }
    }

    Vue.onMounted(async () => {
      loadWorkspaces()
      await loadHosts()
      const homeDir = window.electron?.homeDir || process.env.HOME || process.env.USERPROFILE || '/'
      await loadLocalDirectory(homeDir)
    })

    const hasOutput = Vue.computed(() => Boolean(String(outputText.value || '').trim()))
    const localSelectedCount = Vue.computed(() => localSelectedPaths.value.length)
    const remoteSelectedCount = Vue.computed(() => remoteSelectedPaths.value.length)

    // Render components
    const renderBreadcrumb = (path, onNavigate, panelType) => {
      const crumbs = splitPathToBreadcrumbs(path)
      const isLocal = panelType === 'local'
      const rootLabel = isLocal ? '/' : '/'

      return Vue.h('div', { class: 'fm-breadcrumb' }, [
        Vue.h('button', {
          class: 'fm-breadcrumb-item fm-breadcrumb-root',
          style: { animationDelay: '0ms' },
          onClick: () => onNavigate(isLocal ? '/' : '/')
        }, [
          Vue.h('span', { class: 'fm-breadcrumb-icon', innerHTML: ICONS.home })
        ]),
        crumbs.map((crumb, idx) => Vue.h('div', { class: 'fm-breadcrumb-segment', key: idx }, [
          Vue.h('span', { class: 'fm-breadcrumb-sep', innerHTML: ICONS.chevronRight }),
          Vue.h('button', {
            class: ['fm-breadcrumb-item', crumb.isLast ? 'active' : ''],
            style: { animationDelay: `${(idx + 1) * 50}ms` },
            onClick: () => onNavigate(crumb.path)
          }, crumb.name)
        ]))
      ])
    }

    const renderFileItem = (entry, panel, index = 0) => {
      const isLocal = panel === 'local'
      const isSelected = isLocal
        ? localSelectedPaths.value.includes(entry.path)
        : remoteSelectedPaths.value.includes(`${remoteCurrentPath.value === '/' ? '' : remoteCurrentPath.value}/${entry.name}`)
      const remotePath = isLocal ? '' : `${remoteCurrentPath.value === '/' ? '' : remoteCurrentPath.value}/${entry.name}`

      const onClick = entry.isDirectory
        ? () => isLocal ? navigateLocalInto(entry) : navigateRemoteInto(entry)
        : () => isLocal ? toggleLocalSelection(entry.path) : toggleRemoteSelection(remotePath)

      const onDoubleClick = entry.isDirectory
        ? () => isLocal ? navigateLocalInto(entry) : navigateRemoteInto(entry)
        : null

      return Vue.h('div', {
        class: ['fm-file-row', isSelected && 'selected', entry.isDirectory && 'is-dir'],
        style: { animationDelay: `${index * 25}ms` },
        onClick,
        ondblclick: onDoubleClick
      }, [
        Vue.h('div', { class: 'fm-file-check' }, isSelected ? Vue.h('span', { class: 'fm-check-mark' }, '✓') : null),
        Vue.h('div', { class: 'fm-file-icon', innerHTML: entry.isDirectory ? ICONS.folder : ICONS.file }),
        Vue.h('div', { class: 'fm-file-name', title: entry.name }, entry.name),
        Vue.h('div', { class: 'fm-file-size' }, entry.isDirectory ? '<DIR>' : formatBytes(entry.sizeBytes)),
        Vue.h('div', { class: 'fm-file-time' }, entry.mtimeMs ? toDisplayTime(entry.mtimeMs) : '-')
      ])
    }

    const renderPanelHeader = (title, icon, isConnected, onDisconnect, onRefresh, showRefresh) => {
      return Vue.h('div', { class: 'fm-panel-header' }, [
        Vue.h('div', { class: 'fm-panel-title-group' }, [
          Vue.h('span', { class: 'fm-panel-icon', innerHTML: icon }),
          Vue.h('span', { class: 'fm-panel-title' }, title)
        ]),
        Vue.h('div', { class: 'fm-panel-actions' }, [
          showRefresh ? Vue.h('button', {
            class: 'fm-action-btn',
            title: '刷新',
            onClick: onRefresh
          }, [Vue.h('span', { class: 'fm-action-icon', innerHTML: ICONS.refresh })]) : null,
          isConnected ? Vue.h('button', {
            class: 'fm-action-btn fm-action-btn--danger',
            title: '断开连接',
            onClick: onDisconnect
          }, [Vue.h('span', { class: 'fm-action-icon', innerHTML: ICONS.unlink })]) : null
        ])
      ])
    }

    const filterAndSortEntries = (entries, searchQuery, sortBy, sortAsc) => {
      let filtered = entries
      if (searchQuery && searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim()
        filtered = entries.filter(e => e.name.toLowerCase().includes(query))
      }
      const directories = filtered.filter(e => e.isDirectory)
      const files = filtered.filter(e => !e.isDirectory)
      const sortFn = (a, b) => {
        let cmp = 0
        if (sortBy === 'name') {
          cmp = a.name.localeCompare(b.name)
        } else if (sortBy === 'size') {
          cmp = (a.sizeBytes || 0) - (b.sizeBytes || 0)
        } else if (sortBy === 'time') {
          cmp = (a.mtimeMs || 0) - (b.mtimeMs || 0)
        }
        return sortAsc ? cmp : -cmp
      }
      return [...directories.sort(sortFn), ...files.sort(sortFn)]
    }

    const getEntryStats = (entries) => {
      const directories = entries.filter(e => e.isDirectory)
      const files = entries.filter(e => !e.isDirectory)
      const totalSize = files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0)
      return { total: entries.length, dirs: directories.length, files: files.length, totalSize }
    }

    const renderLocalPanel = () => {
      const filteredEntries = filterAndSortEntries(localEntries.value, localSearchQuery.value, localSortBy.value, localSortAsc.value)
      const stats = getEntryStats(localEntries.value)

      return Vue.h('div', { class: 'fm-panel fm-panel--local' }, [
        renderPanelHeader('本地工作区', ICONS.folderOpen, false, null, () => loadLocalDirectory(localCurrentPath.value), true),
        Vue.h('div', { class: 'fm-panel-status-bar' }, [
          Vue.h('div', { class: 'fm-status-item' }, [
            Vue.h('span', { class: 'fm-status-item-icon', innerHTML: ICONS.folder }),
            Vue.h('span', null, '文件夹'),
            Vue.h('span', { class: 'fm-status-item-value' }, stats.dirs)
          ]),
          Vue.h('div', { class: 'fm-status-divider' }),
          Vue.h('div', { class: 'fm-status-item' }, [
            Vue.h('span', { class: 'fm-status-item-icon', innerHTML: ICONS.file }),
            Vue.h('span', null, '文件'),
            Vue.h('span', { class: 'fm-status-item-value' }, stats.files)
          ]),
          Vue.h('div', { class: 'fm-status-divider' }),
          Vue.h('div', { class: 'fm-status-item' }, [
            Vue.h('span', { class: 'fm-status-item-icon', innerHTML: ICONS.disk }),
            Vue.h('span', null, '大小'),
            Vue.h('span', { class: 'fm-status-item-value' }, formatBytes(stats.totalSize))
          ])
        ]),
        Vue.h('div', { class: 'fm-panel-toolbar' }, [
          Vue.h('div', { class: 'fm-search-box' }, [
            Vue.h('span', { class: 'fm-search-icon', innerHTML: ICONS.search }),
            Vue.h('input', {
              class: 'fm-search-input',
              type: 'text',
              placeholder: '搜索文件...',
              value: localSearchQuery.value,
              onInput: (e) => { localSearchQuery.value = e.target.value }
            })
          ]),
          Vue.h('select', {
            class: 'fm-sort-dropdown',
            value: `${localSortBy.value}-${localSortAsc.value ? 'asc' : 'desc'}`,
            onChange: (e) => {
              const [by, order] = e.target.value.split('-')
              localSortBy.value = by
              localSortAsc.value = order === 'asc'
            }
          }, [
            Vue.h('option', { value: 'name-asc' }, '名称 A→Z'),
            Vue.h('option', { value: 'name-desc' }, '名称 Z→A'),
            Vue.h('option', { value: 'time-desc' }, '最新修改'),
            Vue.h('option', { value: 'time-asc' }, '最早修改'),
            Vue.h('option', { value: 'size-desc' }, '最大'),
            Vue.h('option', { value: 'size-asc' }, '最小')
          ])
        ]),
        Vue.h('div', { class: 'fm-toolbar-row' }, [
          renderBreadcrumb(localCurrentPath.value, navigateLocalBreadcrumb, 'local'),
          Vue.h('button', { class: 'fm-tool-btn', onClick: pickLocalDirectory, title: '选择目录' }, [
            Vue.h('span', { class: 'fm-tool-icon', innerHTML: ICONS.folderOpen })
          ])
        ]),
        Vue.h('div', { class: 'fm-file-header' }, [
          Vue.h('div', { class: 'fm-file-check' }),
          Vue.h('div', { class: 'fm-file-icon' }),
          Vue.h('div', { class: 'fm-file-name' }, '名称'),
          Vue.h('div', { class: 'fm-file-size' }, '大小'),
          Vue.h('div', { class: 'fm-file-time' }, '修改时间')
        ]),
        Vue.h('div', { class: 'fm-file-list' }, [
          localLoading.value
            ? Vue.h('div', { class: 'fm-loading' }, [Vue.h('div', { class: 'fm-spinner' }), '加载中...'])
            : filteredEntries.length === 0
              ? Vue.h('div', { class: 'fm-empty-state' }, [
                  Vue.h('span', { class: 'fm-empty-icon', innerHTML: ICONS.folderOpen }),
                  localSearchQuery.value ? '无匹配文件' : '请选择目录'
                ])
              : [
                  localCurrentPath.value && localCurrentPath.value !== '/'
                    ? Vue.h('div', { class: 'fm-file-row fm-file-row--parent', onClick: navigateLocalUp }, [
                        Vue.h('div', { class: 'fm-file-check' }),
                        Vue.h('div', { class: 'fm-file-icon', innerHTML: ICONS.folder }),
                        Vue.h('div', { class: 'fm-file-name' }, '..'),
                        Vue.h('div', { class: 'fm-file-size' }, ''),
                        Vue.h('div', { class: 'fm-file-time' }, '')
                      ])
                    : null,
                  filteredEntries.map((entry, idx) => renderFileItem(entry, 'local', idx))
                ]
        ]),
        Vue.h('div', { class: 'fm-panel-footer' }, [
          Vue.h('span', { class: 'fm-footer-stat' }, `${filteredEntries.length} 项`),
          localSelectedCount.value > 0 ? Vue.h('span', { class: 'fm-footer-selected' }, `已选 ${localSelectedCount.value}`) : null,
          Vue.h('div', { class: 'fm-footer-actions' }, [
            Vue.h('button', { class: 'fm-link-btn', onClick: selectAllLocal }, '全选'),
            Vue.h('button', { class: 'fm-link-btn', onClick: clearLocalSelection }, '清除')
          ])
        ])
      ])
    }

    const renderRemotePanel = () => {
      if (!remoteConnected.value) {
        return Vue.h('div', { class: 'fm-panel fm-panel--remote fm-panel--disconnected' }, [
          renderPanelHeader('远程服务器', ICONS.server, false, null, null, false),
          Vue.h('div', { class: 'fm-connect-panel' }, [
            Vue.h('div', { class: 'fm-connect-icon', innerHTML: ICONS.link }),
            Vue.h('div', { class: 'fm-connect-title' }, '连接远程服务器'),
            Vue.h('div', { class: 'fm-connect-hint' }, '选择主机快速连接'),
            hosts.value.length > 0
              ? Vue.h('div', { class: 'fm-host-grid' },
                  hosts.value.map((host, idx) => {
                    if (!host || !host.id) {
                      console.warn('[TransferPage] Invalid host at index', idx, host)
                      return null
                    }
                    return Vue.h('div', {
                      class: 'fm-host-card',
                      key: host.id || idx
                    }, [
                      Vue.h('button', {
                        class: 'fm-host-connect-btn',
                        type: 'button',
                        onClick: () => connectRemote(host)
                      }, [
                        Vue.h('div', { class: 'fm-host-name' }, host.name || '未命名主机'),
                        Vue.h('div', { class: 'fm-host-info' }, `${host.username || 'user'}@${host.host || 'unknown'}:${host.port || 22}`)
                      ]),
                      Vue.h('div', { class: 'fm-host-actions' }, [
                        Vue.h('button', {
                          class: 'fm-host-action-btn',
                          type: 'button',
                          title: '编辑主机配置',
                          onClick: (e) => { e.stopPropagation(); openEditHostEditor(host) }
                        }, '编辑'),
                        Vue.h('button', {
                          class: 'fm-host-action-btn fm-host-action-btn--danger',
                          type: 'button',
                          title: '删除此主机',
                          onClick: (e) => { e.stopPropagation(); removeHost(host) }
                        }, '删除')
                      ])
                    ])
                  }).filter(Boolean)
                )
              : null,
            Vue.h('button', { class: 'fm-btn fm-btn--primary', onClick: openNewHostEditor }, hosts.value.length > 0 ? '添加主机' : '新建主机')
          ])
        ])
      }

      const filteredEntries = filterAndSortEntries(remoteEntries.value, remoteSearchQuery.value, remoteSortBy.value, remoteSortAsc.value)
      const stats = getEntryStats(remoteEntries.value)
      const host = remoteConnectedHost.value

      return Vue.h('div', { class: 'fm-panel fm-panel--remote fm-panel--connected' }, [
        renderPanelHeader(
          `远程: ${host?.name || '服务器'}`,
          ICONS.server,
          true,
          disconnectRemote,
          () => loadRemoteDirectory(remoteCurrentPath.value),
          true
        ),
        Vue.h('div', { class: 'fm-connection-bar' }, [
          Vue.h('div', { class: 'fm-connection-dot' }),
          Vue.h('div', { class: 'fm-connection-info' }, [
            Vue.h('div', { class: 'fm-connection-item' }, [
              Vue.h('span', { class: 'fm-connection-label' }, '主机:'),
              Vue.h('span', { class: 'fm-connection-value' }, host?.host || '-')
            ]),
            Vue.h('div', { class: 'fm-connection-item' }, [
              Vue.h('span', { class: 'fm-connection-label' }, '用户:'),
              Vue.h('span', { class: 'fm-connection-value' }, host?.username || '-')
            ]),
            Vue.h('div', { class: 'fm-connection-item' }, [
              Vue.h('span', { class: 'fm-connection-label' }, '端口:'),
              Vue.h('span', { class: 'fm-connection-value' }, host?.port || 22)
            ])
          ])
        ]),
        Vue.h('div', { class: 'fm-panel-status-bar' }, [
          Vue.h('div', { class: 'fm-status-item' }, [
            Vue.h('span', { class: 'fm-status-item-icon', innerHTML: ICONS.folder }),
            Vue.h('span', null, '文件夹'),
            Vue.h('span', { class: 'fm-status-item-value' }, stats.dirs)
          ]),
          Vue.h('div', { class: 'fm-status-divider' }),
          Vue.h('div', { class: 'fm-status-item' }, [
            Vue.h('span', { class: 'fm-status-item-icon', innerHTML: ICONS.file }),
            Vue.h('span', null, '文件'),
            Vue.h('span', { class: 'fm-status-item-value' }, stats.files)
          ]),
          Vue.h('div', { class: 'fm-status-divider' }),
          Vue.h('div', { class: 'fm-status-item' }, [
            Vue.h('span', { class: 'fm-status-item-icon', innerHTML: ICONS.disk }),
            Vue.h('span', null, '大小'),
            Vue.h('span', { class: 'fm-status-item-value' }, formatBytes(stats.totalSize))
          ])
        ]),
        Vue.h('div', { class: 'fm-panel-toolbar' }, [
          Vue.h('div', { class: 'fm-search-box' }, [
            Vue.h('span', { class: 'fm-search-icon', innerHTML: ICONS.search }),
            Vue.h('input', {
              class: 'fm-search-input',
              type: 'text',
              placeholder: '搜索远程文件...',
              value: remoteSearchQuery.value,
              onInput: (e) => { remoteSearchQuery.value = e.target.value }
            })
          ]),
          Vue.h('select', {
            class: 'fm-sort-dropdown',
            value: `${remoteSortBy.value}-${remoteSortAsc.value ? 'asc' : 'desc'}`,
            onChange: (e) => {
              const [by, order] = e.target.value.split('-')
              remoteSortBy.value = by
              remoteSortAsc.value = order === 'asc'
            }
          }, [
            Vue.h('option', { value: 'name-asc' }, '名称 A→Z'),
            Vue.h('option', { value: 'name-desc' }, '名称 Z→A'),
            Vue.h('option', { value: 'time-desc' }, '最新修改'),
            Vue.h('option', { value: 'time-asc' }, '最早修改'),
            Vue.h('option', { value: 'size-desc' }, '最大'),
            Vue.h('option', { value: 'size-asc' }, '最小')
          ])
        ]),
        Vue.h('div', { class: 'fm-toolbar-row' }, [
          renderBreadcrumb(remoteCurrentPath.value, navigateRemoteBreadcrumb, 'remote')
        ]),
        Vue.h('div', { class: 'fm-file-header' }, [
          Vue.h('div', { class: 'fm-file-check' }),
          Vue.h('div', { class: 'fm-file-icon' }),
          Vue.h('div', { class: 'fm-file-name' }, '名称'),
          Vue.h('div', { class: 'fm-file-size' }, '大小'),
          Vue.h('div', { class: 'fm-file-time' }, '修改时间')
        ]),
        Vue.h('div', { class: 'fm-file-list' }, [
          remoteLoading.value
            ? Vue.h('div', { class: 'fm-loading' }, [Vue.h('div', { class: 'fm-spinner' }), '加载中...'])
            : filteredEntries.length === 0
              ? Vue.h('div', { class: 'fm-empty-state' }, [
                  Vue.h('span', { class: 'fm-empty-icon', innerHTML: ICONS.folderOpen }),
                  remoteSearchQuery.value ? '无匹配文件' : '空目录'
                ])
              : [
                  remoteCurrentPath.value && remoteCurrentPath.value !== '/'
                    ? Vue.h('div', { class: 'fm-file-row fm-file-row--parent', onClick: navigateRemoteUp }, [
                        Vue.h('div', { class: 'fm-file-check' }),
                        Vue.h('div', { class: 'fm-file-icon', innerHTML: ICONS.folder }),
                        Vue.h('div', { class: 'fm-file-name' }, '..'),
                        Vue.h('div', { class: 'fm-file-size' }, ''),
                        Vue.h('div', { class: 'fm-file-time' }, '')
                      ])
                    : null,
                  filteredEntries.map((entry, idx) => renderFileItem(entry, 'remote', idx))
                ]
        ]),
        Vue.h('div', { class: 'fm-panel-footer' }, [
          Vue.h('span', { class: 'fm-footer-stat' }, `${filteredEntries.length} 项`),
          remoteSelectedCount.value > 0 ? Vue.h('span', { class: 'fm-footer-selected' }, `已选 ${remoteSelectedCount.value}`) : null,
          Vue.h('div', { class: 'fm-footer-actions' }, [
            Vue.h('button', { class: 'fm-link-btn', onClick: selectAllRemote }, '全选'),
            Vue.h('button', { class: 'fm-link-btn', onClick: clearRemoteSelection }, '清除')
          ])
        ])
      ])
    }

    const renderTransferBar = () => {
      return Vue.h('div', { class: 'fm-transfer-bar' }, [
        Vue.h('button', {
          class: ['fm-transfer-btn', 'fm-transfer-btn--download', (!remoteSelectedCount.value || transferInProgress.value) && 'disabled'],
          disabled: !remoteSelectedCount.value || transferInProgress.value,
          onClick: startDownload
        }, [
          Vue.h('span', { class: 'fm-transfer-icon', innerHTML: ICONS.arrowDown }),
          Vue.h('span', { class: 'fm-transfer-label' }, '下载'),
          Vue.h('span', { class: 'fm-transfer-count' }, remoteSelectedCount.value || 0)
        ]),
        Vue.h('button', {
          class: ['fm-transfer-btn', 'fm-transfer-btn--upload', (!localSelectedCount.value || transferInProgress.value) && 'disabled'],
          disabled: !localSelectedCount.value || transferInProgress.value,
          onClick: startUpload
        }, [
          Vue.h('span', { class: 'fm-transfer-icon', innerHTML: ICONS.arrowUp }),
          Vue.h('span', { class: 'fm-transfer-label' }, '上传'),
          Vue.h('span', { class: 'fm-transfer-count' }, localSelectedCount.value || 0)
        ])
      ])
    }

    const renderToolbar = () => {
      return Vue.h('div', { class: 'fm-main-toolbar' }, [
        Vue.h('div', { class: 'fm-toolbar-group' }, [
          Vue.h('select', {
            class: 'fm-select',
            value: activeWorkspaceId.value,
            onChange: (e) => switchWorkspace(e.target.value)
          }, [
            Vue.h('option', { value: '' }, '工作区...'),
            ...workspaces.value.map(w => Vue.h('option', { value: w.id }, w.name))
          ]),
          Vue.h('button', { class: 'fm-btn', onClick: saveCurrentAsWorkspace }, '保存工作区'),
          Vue.h('button', { class: 'fm-btn', onClick: openNewHostEditor }, '新建主机')
        ]),
        Vue.h('div', { class: 'fm-toolbar-group fm-toolbar-status' }, [
          Vue.h('div', { class: ['fm-status-indicator', remoteConnected.value ? 'connected' : 'disconnected'] }, [
            Vue.h('span', { class: 'fm-status-dot' }),
            Vue.h('span', { class: 'fm-status-text' }, remoteConnected.value ? `已连接: ${remoteConnectedHost.value?.name}` : '未连接')
          ])
        ])
      ])
    }

    const renderHostEditor = () => {
      if (!hostEditorVisible.value) return null
      return renderModalInBody(Vue.h('div', {
        class: 'fm-modal-overlay',
        onClick: (e) => { if (e.target === e.currentTarget) hostEditorVisible.value = false }
      }, [
        Vue.h('div', { class: 'fm-modal fm-modal--host-editor', onClick: (e) => e.stopPropagation() }, [
          Vue.h('div', { class: 'fm-modal-header' }, [
            Vue.h('div', { class: 'fm-modal-header-content' }, [
              Vue.h('span', { class: 'fm-modal-icon', innerHTML: ICONS.server }),
              Vue.h('span', { class: 'fm-modal-title' }, form.id ? '编辑主机' : '新建主机')
            ]),
            Vue.h('button', { class: 'fm-modal-close', onClick: () => { hostEditorVisible.value = false } }, '×')
          ]),
          Vue.h('div', { class: 'fm-modal-body' }, [
            Vue.h('div', { class: 'fm-form-grid' }, [
              Vue.h('div', { class: 'fm-form-item fm-form-item--full' }, [
                Vue.h('label', null, '名称'),
                Vue.h('input', { class: 'fm-input', value: form.name, onInput: (e) => { form.name = e.target.value }, placeholder: '例如：生产服务器' })
              ]),
              Vue.h('div', { class: 'fm-form-item' }, [
                Vue.h('label', null, '主机'),
                Vue.h('input', { class: 'fm-input', value: form.host, onInput: (e) => { form.host = e.target.value }, placeholder: 'IP 或域名' })
              ]),
              Vue.h('div', { class: 'fm-form-item' }, [
                Vue.h('label', null, '端口'),
                Vue.h('input', { class: 'fm-input', type: 'number', value: form.port, onInput: (e) => { form.port = Number(e.target.value || 22) } })
              ]),
              Vue.h('div', { class: 'fm-form-item' }, [
                Vue.h('label', null, '用户名'),
                Vue.h('input', { class: 'fm-input', value: form.username, onInput: (e) => { form.username = e.target.value }, placeholder: 'root' })
              ]),
              Vue.h('div', { class: 'fm-form-item' }, [
                Vue.h('label', null, '密码'),
                Vue.h('input', { class: 'fm-input', type: 'password', value: form.password, onInput: (e) => { form.password = e.target.value } })
              ]),
              Vue.h('div', { class: 'fm-form-item fm-form-item--full' }, [
                Vue.h('label', null, '代理'),
                Vue.h('input', { class: 'fm-input', value: form.proxyServer, onInput: (e) => { form.proxyServer = e.target.value }, placeholder: 'socks5://127.0.0.1:1080' })
              ]),
              Vue.h('div', { class: 'fm-form-item' }, [
                Vue.h('label', null, '标签'),
                Vue.h('input', { class: 'fm-input', value: form.tags, onInput: (e) => { form.tags = e.target.value }, placeholder: '逗号分隔' })
              ]),
              Vue.h('div', { class: 'fm-form-item' }, [
                Vue.h('label', null, '备注'),
                Vue.h('input', { class: 'fm-input', value: form.notes, onInput: (e) => { form.notes = e.target.value } })
              ])
            ])
          ]),
          Vue.h('div', { class: 'fm-modal-footer' }, [
            Vue.h('button', { class: 'fm-btn', onClick: () => { hostEditorVisible.value = false } }, '取消'),
            Vue.h('button', { class: 'fm-btn fm-btn--primary', onClick: saveHost, disabled: saving.value }, saving.value ? '保存中...' : '保存')
          ])
        ])
      ]))
    }

    const renderHostSelectModal = () => {
      if (!hostSelectModalVisible.value) return null
      return renderModalInBody(Vue.h('div', {
        class: 'fm-modal-overlay',
        onClick: (e) => { if (e.target === e.currentTarget) hostSelectModalVisible.value = false }
      }, [
        Vue.h('div', { class: 'fm-modal fm-modal--small', onClick: (e) => e.stopPropagation() }, [
          Vue.h('div', { class: 'fm-modal-header' }, [
            Vue.h('span', { class: 'fm-modal-title' }, transferMode.value === 'upload' ? '选择上传目标' : '选择下载目标'),
            Vue.h('button', { class: 'fm-modal-close', onClick: () => { hostSelectModalVisible.value = false } }, '×')
          ]),
          Vue.h('div', { class: 'fm-modal-body' }, [
            hosts.value.length > 0
              ? Vue.h('div', { class: 'fm-profile-select' },
                  hosts.value.map(host => Vue.h('button', {
                    class: 'fm-profile-option',
                    onClick: () => executeTransfer(host)
                  }, [
                    Vue.h('div', { class: 'fm-profile-option-name' }, host.name),
                    Vue.h('div', { class: 'fm-profile-option-host' }, `${host.username}@${host.host}`)
                  ]))
                )
              : Vue.h('div', { class: 'fm-empty-state' }, '暂无主机配置')
          ])
        ])
      ]))
    }

    return () => Vue.h('div', { class: 'fm-page' }, [
      renderToolbar(),
      errorText.value ? Vue.h('div', { class: 'fm-error' }, errorText.value) : null,
      Vue.h('div', { class: 'fm-panels' }, [renderLocalPanel(), renderRemotePanel()]),
      renderTransferBar(),
      statusText.value ? Vue.h('div', { class: 'fm-status' }, statusText.value) : null,
      hasOutput.value ? Vue.h('div', { class: 'fm-output' }, [
        Vue.h('div', { class: 'fm-output-header' }, '处理结果'),
        Vue.h('pre', { class: 'fm-output-content' }, outputText.value)
      ]) : null,
      renderHostEditor(),
      renderHostSelectModal(),

      Vue.h('style', { innerHTML: `
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap');

        .fm-page {
          --bg-deep: #030712;
          --bg-mid: #0a1120;
          --surface: rgba(12, 26, 46, 0.94);
          --surface-raised: rgba(16, 35, 58, 0.9);
          --line: rgba(60, 130, 180, 0.32);
          --line-strong: rgba(80, 180, 220, 0.48);
          --text: #f4f9ff;
          --text-muted: #8ab8d8;
          --accent-cyan: #00e5ff;
          --accent-teal: #00f0c0;
          --accent-amber: #ffc145;
          --accent-rose: #ff6b9d;
          --accent-violet: #b794f6;
          --accent-green: #10d98e;
          --accent-blue: #4d9fff;
          --font-display: 'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif;
          --font-mono: 'JetBrains Mono', 'SF Mono', Consolas, monospace;

          display: flex;
          flex-direction: column;
          gap: 16px;
          min-height: calc(100vh - 84px);
          padding: 16px 18px 22px;
          color: var(--text);
          font-family: var(--font-display);
          background: var(--bg-deep);
          position: relative;
          overflow: hidden;
        }

        .fm-page::before {
          content: '';
          position: absolute;
          top: -60%;
          left: -40%;
          width: 90%;
          height: 90%;
          background: radial-gradient(ellipse, rgba(0, 229, 255, 0.05) 0%, transparent 55%);
          pointer-events: none;
          animation: auroraPulse 18s ease-in-out infinite;
        }

        .fm-page::after {
          content: '';
          position: absolute;
          bottom: -50%;
          right: -30%;
          width: 80%;
          height: 80%;
          background: radial-gradient(ellipse, rgba(77, 159, 255, 0.04) 0%, transparent 50%);
          pointer-events: none;
          animation: auroraPulse 24s ease-in-out infinite reverse;
        }

        @keyframes auroraPulse {
          0%, 100% { opacity: 0.6; transform: scale(1) translate(0, 0); }
          50% { opacity: 1; transform: scale(1.05) translate(1%, 1%); }
        }

        @keyframes rise-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }

        @keyframes pulse-glow {
          0%, 100% { box-shadow: 0 0 8px rgba(0, 229, 255, 0.3); }
          50% { box-shadow: 0 0 16px rgba(0, 229, 255, 0.5); }
        }

        .fm-main-toolbar,
        .fm-panel,
        .fm-transfer-bar {
          animation: rise-in 0.4s cubic-bezier(0.22, 1, 0.36, 1) both;
          position: relative;
          z-index: 2;
        }

        .fm-main-toolbar { animation-delay: 0.05s; }
        .fm-panel:nth-child(1) { animation-delay: 0.1s; }
        .fm-panel:nth-child(2) { animation-delay: 0.15s; }
        .fm-transfer-bar { animation-delay: 0.2s; }

        /* Main Toolbar */
        .fm-main-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding: 14px 18px;
          border: 1px solid var(--line);
          border-radius: 18px;
          background: linear-gradient(145deg, var(--surface), rgba(8, 18, 32, 0.92));
          box-shadow:
            0 8px 32px rgba(0, 0, 0, 0.4),
            inset 0 1px 0 rgba(255, 255, 255, 0.03);
        }
        .fm-main-toolbar::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(0, 229, 255, 0.2), transparent);
        }
        .fm-toolbar-group {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .fm-select {
          padding: 10px 32px 10px 14px;
          background: rgba(0, 0, 0, 0.35);
          border: 1px solid var(--line);
          border-radius: 12px;
          color: var(--text);
          font-size: 13px;
          font-family: var(--font-display);
          font-weight: 500;
          cursor: pointer;
          appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2300e5ff' stroke-width='2.5'%3E%3Cpolyline points='6,9 12,15 18,9'/%3E%3C/svg%3E");
          background-repeat: no-repeat;
          background-position: right 12px center;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .fm-select:hover {
          border-color: rgba(0, 229, 255, 0.45);
          background-color: rgba(0, 0, 0, 0.45);
        }
        .fm-select:focus {
          outline: none;
          border-color: var(--accent-cyan);
          box-shadow: 0 0 0 3px rgba(0, 229, 255, 0.15);
        }
        .fm-btn {
          padding: 10px 18px;
          background: linear-gradient(145deg, rgba(16, 35, 55, 0.9), rgba(12, 28, 45, 0.85));
          border: 1px solid var(--line);
          border-radius: 12px;
          color: var(--text);
          font-size: 13px;
          font-family: var(--font-display);
          font-weight: 600;
          cursor: pointer;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .fm-btn:hover {
          border-color: rgba(0, 229, 255, 0.45);
          transform: translateY(-2px);
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3);
          background: linear-gradient(145deg, rgba(20, 45, 70, 0.95), rgba(14, 35, 55, 0.9));
        }
        .fm-btn--primary {
          border-color: rgba(0, 229, 255, 0.45);
          background: linear-gradient(135deg, rgba(0, 229, 255, 0.15) 0%, rgba(0, 240, 192, 0.1) 100%);
          color: var(--accent-cyan);
        }
        .fm-btn--primary:hover {
          border-color: var(--accent-cyan);
          background: linear-gradient(135deg, rgba(0, 229, 255, 0.25) 0%, rgba(0, 240, 192, 0.18) 100%);
          box-shadow: 0 6px 24px rgba(0, 229, 255, 0.2);
        }
        .fm-btn:disabled {
          opacity: 0.4;
          cursor: not-allowed;
          transform: none !important;
          box-shadow: none !important;
        }

        /* Status Indicator */
        .fm-status-indicator {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 14px;
          border-radius: 999px;
          font-size: 12px;
          font-weight: 600;
        }
        .fm-status-indicator.connected {
          background: rgba(34, 197, 94, 0.15);
          color: var(--accent-green);
        }
        .fm-status-indicator.disconnected {
          background: rgba(239, 68, 68, 0.15);
          color: #ef4444;
        }
        .fm-status-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: currentColor;
          animation: pulse 2s infinite;
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }

        /* Panels */
        .fm-panels {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 16px;
          flex: 1;
          min-height: 0;
        }
        @media (max-width: 1024px) {
          .fm-panels { grid-template-columns: 1fr; }
        }
        .fm-panel {
          display: flex;
          flex-direction: column;
          border: 1px solid var(--line);
          border-radius: 18px;
          background: linear-gradient(145deg, var(--surface), rgba(10, 22, 40, 0.9));
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
          overflow: hidden;
        }
        .fm-panel::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.15), transparent);
        }
        .fm-panel--local { border-left: 3px solid var(--accent-cyan); }
        .fm-panel--remote.fm-panel--connected { border-left: 3px solid var(--accent-green); }
        .fm-panel--remote.fm-panel--disconnected { border-left: 3px solid var(--line); }

        /* Panel Header */
        .fm-panel-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 16px;
          background: rgba(10, 20, 35, 0.5);
          border-bottom: 1px solid var(--line);
        }
        .fm-panel-title-group {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .fm-panel-icon {
          width: 18px;
          height: 18px;
          color: var(--text-muted);
        }
        .fm-panel--local .fm-panel-icon { color: var(--accent-cyan); }
        .fm-panel--connected .fm-panel-icon { color: var(--accent-green); }
        .fm-panel-title {
          font-weight: 700;
          font-size: 14px;
        }
        .fm-panel-actions {
          display: flex;
          gap: 6px;
        }
        .fm-action-btn {
          width: 30px;
          height: 30px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: transparent;
          border: 1px solid transparent;
          border-radius: 8px;
          color: var(--text-muted);
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .fm-action-btn:hover {
          background: rgba(34, 211, 238, 0.08);
          border-color: var(--line);
          color: var(--accent-cyan);
        }
        .fm-action-btn--danger:hover {
          color: var(--accent-rose);
          border-color: rgba(251, 113, 133, 0.3);
          background: rgba(251, 113, 133, 0.1);
        }
        .fm-action-icon {
          width: 16px;
          height: 16px;
        }

        /* Panel Search & Sort Toolbar */
        .fm-panel-toolbar {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          background: rgba(0, 0, 0, 0.25);
          border-bottom: 1px solid var(--line);
        }
        .fm-search-box {
          flex: 1;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 12px;
          background: rgba(0, 0, 0, 0.35);
          border: 1px solid var(--line);
          border-radius: 10px;
          transition: all 0.25s ease;
        }
        .fm-search-box:focus-within {
          border-color: rgba(0, 229, 255, 0.5);
          box-shadow: 0 0 0 3px rgba(0, 229, 255, 0.1);
        }
        .fm-search-icon {
          width: 16px;
          height: 16px;
          color: var(--text-muted);
          flex-shrink: 0;
        }
        .fm-search-input {
          flex: 1;
          background: transparent;
          border: none;
          outline: none;
          color: var(--text);
          font-size: 13px;
          font-family: var(--font-display);
          min-width: 0;
        }
        .fm-search-input::placeholder {
          color: var(--text-muted);
          opacity: 0.6;
        }
        .fm-sort-dropdown {
          padding: 8px 28px 8px 10px;
          background: rgba(0, 0, 0, 0.35);
          border: 1px solid var(--line);
          border-radius: 10px;
          color: var(--text);
          font-size: 12px;
          font-family: var(--font-display);
          cursor: pointer;
          appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%2300e5ff' stroke-width='2.5'%3E%3Cpolyline points='6,9 12,15 18,9'/%3E%3C/svg%3E");
          background-repeat: no-repeat;
          background-position: right 10px center;
          transition: all 0.25s ease;
        }
        .fm-sort-dropdown:hover {
          border-color: rgba(0, 229, 255, 0.4);
        }
        .fm-sort-dropdown:focus {
          outline: none;
          border-color: var(--accent-cyan);
        }

        /* Panel Status Bar */
        .fm-panel-status-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 8px 14px;
          background: linear-gradient(90deg, rgba(0, 229, 255, 0.03), rgba(0, 240, 192, 0.03));
          border-bottom: 1px solid rgba(34, 211, 238, 0.1);
        }
        .fm-status-item {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          color: var(--text-muted);
        }
        .fm-status-item-icon {
          width: 14px;
          height: 14px;
          color: var(--accent-cyan);
          opacity: 0.8;
        }
        .fm-status-item-value {
          color: var(--text);
          font-weight: 500;
        }
        .fm-status-divider {
          width: 1px;
          height: 16px;
          background: var(--line);
          opacity: 0.5;
        }

        /* Connection Info Bar */
        .fm-connection-bar {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 8px 14px;
          background: linear-gradient(90deg, rgba(34, 197, 94, 0.08), rgba(0, 229, 255, 0.05));
          border-bottom: 1px solid rgba(34, 197, 94, 0.15);
        }
        .fm-connection-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--accent-green);
          animation: pulse 2s infinite;
        }
        .fm-connection-info {
          display: flex;
          align-items: center;
          gap: 16px;
          flex: 1;
        }
        .fm-connection-item {
          display: flex;
          align-items: center;
          gap: 5px;
          font-size: 11px;
        }
        .fm-connection-label {
          color: var(--text-muted);
        }
        .fm-connection-value {
          color: var(--text);
          font-weight: 500;
        }

        /* Breadcrumb */
        .fm-toolbar-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          background: rgba(0, 0, 0, 0.2);
          border-bottom: 1px solid var(--line);
        }
        .fm-breadcrumb {
          display: flex;
          align-items: center;
          flex: 1;
          min-width: 0;
          overflow-x: auto;
        }
        .fm-breadcrumb::-webkit-scrollbar { display: none; }
        .fm-breadcrumb-root {
          padding: 4px 8px;
        }
        .fm-breadcrumb-item {
          background: transparent;
          border: none;
          color: var(--text-muted);
          font-size: 12px;
          cursor: pointer;
          padding: 4px 8px;
          border-radius: 6px;
          white-space: nowrap;
          transition: all 0.2s ease;
        }
        .fm-breadcrumb-item:hover {
          color: var(--text);
          background: rgba(34, 211, 238, 0.08);
        }
        .fm-breadcrumb-item.active {
          color: var(--accent-cyan);
          font-weight: 600;
        }
        .fm-breadcrumb-icon {
          width: 14px;
          height: 14px;
        }
        .fm-breadcrumb-sep {
          width: 14px;
          height: 14px;
          color: var(--text-muted);
          flex-shrink: 0;
          opacity: 0.5;
        }
        .fm-breadcrumb-segment {
          display: flex;
          align-items: center;
        }
        .fm-tool-btn {
          width: 32px;
          height: 32px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(0, 0, 0, 0.3);
          border: 1px solid var(--line);
          border-radius: 8px;
          color: var(--text-muted);
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .fm-tool-btn:hover {
          color: var(--accent-cyan);
          border-color: rgba(34, 211, 238, 0.4);
        }
        .fm-tool-icon {
          width: 16px;
          height: 16px;
        }

        /* File List */
        .fm-file-header {
          display: grid;
          grid-template-columns: 28px 28px 1fr 80px 100px;
          gap: 8px;
          padding: 10px 14px;
          background: rgba(10, 14, 20, 0.5);
          font-size: 11px;
          font-weight: 700;
          color: var(--text-muted);
          text-transform: uppercase;
          letter-spacing: 0.08em;
          border-bottom: 1px solid var(--line);
        }
        .fm-file-list {
          flex: 1;
          overflow-y: auto;
          min-height: 200px;
          background: rgba(0, 0, 0, 0.2);
        }
        .fm-file-row {
          display: grid;
          grid-template-columns: 28px 28px 1fr 80px 100px;
          gap: 8px;
          padding: 10px 14px;
          align-items: center;
          border-bottom: 1px solid rgba(40, 60, 80, 0.25);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .fm-file-row:hover {
          background: rgba(34, 211, 238, 0.05);
        }
        .fm-file-row.selected {
          background: rgba(34, 211, 238, 0.12);
          border-left: 3px solid var(--accent-cyan);
          margin-left: -3px;
          padding-left: 17px;
        }
        .fm-file-row.is-dir {
          background: rgba(251, 191, 36, 0.03);
        }
        .fm-file-row.is-dir:hover {
          background: rgba(251, 191, 36, 0.08);
        }
        .fm-file-row--parent {
          opacity: 0.7;
        }
        .fm-file-check {
          width: 20px;
          height: 20px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .fm-check-mark {
          color: var(--accent-cyan);
          font-weight: bold;
          font-size: 14px;
        }
        .fm-file-icon {
          width: 18px;
          height: 18px;
          color: var(--text-muted);
        }
        .fm-file-row.is-dir .fm-file-icon {
          color: var(--accent-amber);
        }
        .fm-file-name {
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 13px;
        }
        .fm-file-size {
          font-size: 11px;
          color: var(--text-muted);
          text-align: right;
          font-variant-numeric: tabular-nums;
        }
        .fm-file-time {
          font-size: 11px;
          color: var(--text-muted);
        }
        .fm-loading {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 60px;
          color: var(--text-muted);
        }
        .fm-spinner {
          width: 20px;
          height: 20px;
          border: 2px solid var(--line);
          border-top-color: var(--accent-cyan);
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        /* Panel Footer */
        .fm-panel-footer {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 10px 14px;
          background: rgba(10, 20, 35, 0.5);
          border-top: 1px solid var(--line);
          font-size: 12px;
        }
        .fm-footer-stat {
          color: var(--text-muted);
        }
        .fm-footer-selected {
          color: var(--accent-cyan);
          font-weight: 600;
        }
        .fm-footer-actions {
          margin-left: auto;
          display: flex;
          gap: 10px;
        }
        .fm-link-btn {
          background: none;
          border: none;
          color: var(--text-muted);
          font-size: 11px;
          cursor: pointer;
          padding: 4px 8px;
          border-radius: 6px;
          transition: all 0.2s ease;
        }
        .fm-link-btn:hover {
          color: var(--accent-cyan);
          background: rgba(34, 211, 238, 0.08);
        }

        /* Empty State */
        .fm-empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 60px 20px;
          color: var(--text-muted);
          font-size: 13px;
        }
        .fm-empty-icon {
          width: 48px;
          height: 48px;
          opacity: 0.4;
          color: var(--accent-cyan);
        }

        /* Connect Panel */
        .fm-connect-panel {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 20px;
          padding: 60px 24px;
          text-align: center;
        }
        .fm-connect-icon {
          width: 56px;
          height: 56px;
          color: var(--text-muted);
          opacity: 0.4;
          animation: connectPanelPulse 3s ease-in-out infinite;
        }
        .fm-connect-title {
          font-size: 16px;
          font-weight: 700;
        }
        .fm-connect-hint {
          color: var(--text-muted);
          font-size: 12px;
        }
        .fm-connect-panel {
          position: relative;
        }
        .fm-connect-panel::before {
          content: '';
          position: absolute;
          top: 50%;
          left: 50%;
          width: 200px;
          height: 200px;
          background: radial-gradient(circle, rgba(0, 229, 255, 0.08) 0%, transparent 70%);
          transform: translate(-50%, -50%);
          animation: connectBgPulse 4s ease-in-out infinite;
          pointer-events: none;
        }
        @keyframes connectBgPulse {
          0%, 100% { opacity: 0.3; transform: translate(-50%, -50%) scale(1); }
          50% { opacity: 0.6; transform: translate(-50%, -50%) scale(1.2); }
        }
        .fm-profile-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          justify-content: center;
          margin-top: 12px;
        }
        .fm-profile-card {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          padding: 14px 18px;
          background: rgba(10, 20, 35, 0.5);
          border: 1px solid var(--line);
          border-radius: 12px;
          cursor: pointer;
          transition: all 0.2s ease;
          min-width: 150px;
        }
        .fm-profile-card:hover {
          border-color: var(--accent-teal);
          background: rgba(45, 212, 191, 0.08);
          transform: translateY(-2px);
        }
        .fm-profile-name {
          font-weight: 600;
          font-size: 13px;
          margin-bottom: 4px;
        }
        .fm-profile-host {
          font-size: 11px;
          color: var(--text-muted);
        }
        .fm-empty-state {
          color: var(--text-muted);
          font-size: 12px;
        }

        /* Host Grid */
        .fm-host-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
          gap: 14px;
          width: 100%;
          max-width: 800px;
          margin-top: 16px;
        }
        .fm-host-card {
          display: flex;
          flex-direction: column;
          background: linear-gradient(145deg, rgba(14, 28, 50, 0.85), rgba(8, 18, 35, 0.9));
          border: 1px solid rgba(60, 130, 180, 0.28);
          border-radius: 14px;
          overflow: hidden;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .fm-host-card:hover {
          border-color: var(--accent-cyan);
          background: linear-gradient(145deg, rgba(20, 40, 70, 0.9), rgba(12, 28, 50, 0.92));
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(0, 229, 255, 0.12);
        }
        .fm-host-connect-btn {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          padding: 14px 16px;
          background: transparent;
          border: none;
          cursor: pointer;
          text-align: left;
          width: 100%;
          transition: background 0.2s ease;
          color: inherit;
          font-family: inherit;
        }
        .fm-host-connect-btn:hover {
          background: rgba(0, 229, 255, 0.06);
        }
        .fm-host-connect-btn:active {
          background: rgba(0, 229, 255, 0.12);
        }
        .fm-host-connect-btn:focus {
          outline: none;
          box-shadow: inset 0 0 0 2px rgba(0, 229, 255, 0.3);
        }
        .fm-host-name {
          font-weight: 600;
          font-size: 14px;
          color: var(--text);
          margin-bottom: 6px;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .fm-host-name::before {
          content: '';
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: linear-gradient(135deg, var(--accent-cyan), var(--accent-teal));
          box-shadow: 0 0 8px rgba(0, 229, 255, 0.4);
        }
        .fm-host-info {
          font-size: 12px;
          color: var(--text-muted);
          font-family: var(--font-mono, 'JetBrains Mono', monospace);
        }
        .fm-host-actions {
          display: flex;
          border-top: 1px solid rgba(60, 130, 180, 0.18);
          background: rgba(0, 0, 0, 0.2);
        }
        .fm-host-action-btn {
          flex: 1;
          height: 36px;
          background: transparent;
          border: none;
          color: var(--text-muted);
          cursor: pointer;
          font-size: 13px;
          transition: all 0.2s ease;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .fm-host-action-btn:hover {
          background: rgba(0, 229, 255, 0.1);
          color: var(--accent-cyan);
        }
        .fm-host-action-btn--danger:hover {
          background: rgba(251, 113, 133, 0.15);
          color: var(--accent-rose);
        }
        .fm-host-action-btn:not(:last-child) {
          border-right: 1px solid rgba(60, 130, 180, 0.18);
        }

        /* Transfer Bar */
        .fm-transfer-bar {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 24px;
          padding: 16px 24px;
          border: 1px solid var(--line);
          border-radius: 16px;
          background: linear-gradient(145deg, var(--surface), rgba(10, 22, 40, 0.9));
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
        }
        .fm-transfer-bar::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.15), transparent);
        }
        .fm-transfer-btn {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 14px 32px;
          background: transparent;
          border: 1px solid var(--line);
          border-radius: 12px;
          color: var(--text);
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.25s ease;
        }
        .fm-transfer-btn--download {
          border-color: rgba(34, 211, 238, 0.5);
          color: var(--accent-cyan);
        }
        .fm-transfer-btn--download:hover:not(.disabled) {
          background: rgba(34, 211, 238, 0.1);
          border-color: var(--accent-cyan);
          box-shadow: 0 0 20px rgba(34, 211, 238, 0.15);
        }
        .fm-transfer-btn--upload {
          border-color: rgba(251, 191, 36, 0.5);
          color: var(--accent-amber);
        }
        .fm-transfer-btn--upload:hover:not(.disabled) {
          background: rgba(251, 191, 36, 0.1);
          border-color: var(--accent-amber);
          box-shadow: 0 0 20px rgba(251, 191, 36, 0.15);
        }
        .fm-transfer-btn.disabled {
          opacity: 0.35;
          cursor: not-allowed;
        }
        .fm-transfer-icon {
          width: 18px;
          height: 18px;
        }
        .fm-transfer-count {
          padding: 3px 10px;
          background: rgba(255, 255, 255, 0.08);
          border-radius: 10px;
          font-size: 11px;
        }

        /* Status Bar */
        .fm-status {
          padding: 10px 16px;
          border: 1px solid var(--line);
          border-radius: 12px;
          background: rgba(34, 211, 238, 0.05);
          font-size: 12px;
          color: var(--accent-cyan);
          border-left: 3px solid var(--accent-cyan);
        }
        .fm-error {
          padding: 12px 16px;
          background: rgba(127, 29, 29, 0.45);
          border: 1px solid rgba(255, 107, 107, 0.5);
          border-radius: 12px;
          color: #ffd3d3;
          font-size: 12px;
        }

        /* Output */
        .fm-output {
          border: 1px solid var(--line);
          border-radius: 16px;
          background: linear-gradient(145deg, var(--surface), rgba(10, 22, 40, 0.9));
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
          overflow: hidden;
        }
        .fm-output-header {
          padding: 12px 16px;
          background: rgba(10, 20, 35, 0.5);
          border-bottom: 1px solid var(--line);
          font-size: 12px;
          font-weight: 700;
          color: var(--text-muted);
        }
        .fm-output-content {
          margin: 0;
          padding: 16px;
          max-height: 200px;
          overflow: auto;
          font-size: 12px;
          font-family: var(--font-mono, "JetBrains Mono", "SF Mono", monospace);
          line-height: 1.6;
          white-space: pre-wrap;
          word-break: break-word;
          background: rgba(0, 0, 0, 0.3);
        }

        /* Modal */
        .fm-modal-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          background: rgba(3, 7, 18, 0.92);
          backdrop-filter: blur(16px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          animation: fm-modal-fade-in 0.25s ease;
        }
        @keyframes fm-modal-fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .fm-modal {
          width: 100%;
          max-width: 520px;
          border-radius: 24px;
          background: linear-gradient(165deg, rgba(15, 30, 55, 0.98), rgba(8, 18, 38, 0.99));
          box-shadow:
            0 0 0 1px rgba(80, 150, 200, 0.15),
            0 4px 24px rgba(0, 0, 0, 0.4),
            0 24px 80px rgba(0, 0, 0, 0.5),
            inset 0 1px 0 rgba(255, 255, 255, 0.04);
          animation: fm-modal-slide-up 0.32s cubic-bezier(0.22, 1, 0.36, 1);
          overflow: hidden;
        }
        @keyframes fm-modal-slide-up {
          from { opacity: 0; transform: translateY(24px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .fm-modal--small { max-width: 420px; }
        .fm-modal::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 1px;
          background: linear-gradient(90deg, transparent, rgba(100, 200, 255, 0.3), rgba(180, 120, 255, 0.2), transparent);
        }
        .fm-modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 20px 24px;
          background: linear-gradient(180deg, rgba(20, 40, 70, 0.4), transparent);
          border-bottom: 1px solid rgba(80, 130, 180, 0.15);
        }
        .fm-modal-title {
          font-weight: 700;
          font-size: 17px;
          color: #e8f4ff;
          letter-spacing: -0.01em;
        }
        .fm-modal-header-content {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .fm-modal-icon {
          width: 22px;
          height: 22px;
          color: #4fd1e5;
        }
        /* Host Editor Modal - Compact Layout */
        .fm-modal--host-editor {
          max-width: 460px;
        }
        .fm-modal--host-editor .fm-modal-header {
          padding: 14px 18px;
        }
        .fm-modal--host-editor .fm-modal-body {
          padding: 16px 18px;
        }
        .fm-modal--host-editor .fm-modal-footer {
          padding: 12px 18px;
        }
        .fm-modal--host-editor .fm-form-grid {
          gap: 10px;
        }
        .fm-modal--host-editor .fm-form-item {
          gap: 6px;
        }
        .fm-modal--host-editor .fm-form-item label {
          font-size: 11px;
        }
        .fm-modal--host-editor .fm-input {
          padding: 10px 12px;
          font-size: 13px;
        }
        .fm-modal--host-editor .fm-btn {
          padding: 9px 16px;
          font-size: 12px;
        }
        .fm-modal--host-editor .fm-modal-title {
          font-size: 15px;
        }
        .fm-modal--host-editor .fm-modal-icon {
          width: 18px;
          height: 18px;
        }
        .fm-modal-close {
          width: 36px;
          height: 36px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(100, 150, 200, 0.15);
          color: #a0c4e8;
          font-size: 22px;
          cursor: pointer;
          border-radius: 10px;
          transition: all 0.2s ease;
        }
        .fm-modal-close:hover {
          background: rgba(255, 100, 120, 0.12);
          border-color: rgba(255, 120, 140, 0.3);
          color: #ffb8c0;
          transform: rotate(90deg);
        }
        .fm-modal-body {
          padding: 24px;
          background: linear-gradient(180deg, transparent, rgba(0, 0, 0, 0.15));
        }
        .fm-modal-footer {
          display: flex;
          justify-content: flex-end;
          gap: 12px;
          padding: 18px 24px;
          background: rgba(5, 12, 25, 0.4);
          border-top: 1px solid rgba(80, 130, 180, 0.1);
        }

        /* Form */
        .fm-form-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 18px;
        }
        .fm-form-item {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .fm-form-item--full {
          grid-column: 1 / -1;
        }
        .fm-form-item label {
          font-size: 12px;
          font-weight: 600;
          color: #b8d4f0;
          letter-spacing: 0.02em;
        }
        .fm-input {
          padding: 14px 16px;
          background: rgba(0, 0, 0, 0.35);
          border: 1px solid rgba(80, 140, 200, 0.25);
          border-radius: 12px;
          color: #f0f7ff;
          font-size: 14px;
          transition: all 0.2s ease;
        }
        .fm-input::placeholder {
          color: rgba(160, 180, 200, 0.5);
        }
        .fm-input:hover {
          border-color: rgba(100, 180, 220, 0.4);
          background: rgba(0, 0, 0, 0.4);
        }
        .fm-input:focus {
          outline: none;
          border-color: #4fd1e5;
          background: rgba(0, 0, 0, 0.45);
          box-shadow:
            0 0 0 3px rgba(79, 209, 229, 0.12),
            inset 0 1px 2px rgba(0, 0, 0, 0.2);
        }

        /* Button improvements */
        .fm-btn {
          padding: 12px 20px;
          background: rgba(20, 40, 65, 0.8);
          border: 1px solid rgba(80, 140, 200, 0.25);
          border-radius: 12px;
          color: #d0e4f8;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .fm-btn:hover {
          background: rgba(30, 55, 85, 0.9);
          border-color: rgba(100, 170, 220, 0.4);
          color: #f0f8ff;
          transform: translateY(-1px);
        }
        .fm-btn--primary {
          background: linear-gradient(135deg, #1a6b8a 0%, #0d4f68 100%);
          border-color: rgba(60, 180, 200, 0.5);
          color: #e8fcff;
        }
        .fm-btn--primary:hover {
          background: linear-gradient(135deg, #1f7d9e 0%, #106078 100%);
          border-color: rgba(80, 200, 220, 0.7);
          box-shadow: 0 4px 20px rgba(40, 180, 200, 0.25);
        }
        .fm-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
          transform: none !important;
        }

        /* Profile Select */
        .fm-profile-select {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .fm-profile-option {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          width: 100%;
          padding: 14px 16px;
          background: rgba(10, 20, 35, 0.5);
          border: 1px solid var(--line);
          border-radius: 12px;
          text-align: left;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .fm-profile-option:hover {
          border-color: var(--accent-cyan);
          background: rgba(34, 211, 238, 0.08);
        }
        .fm-profile-option-name {
          font-weight: 600;
          font-size: 13px;
          margin-bottom: 4px;
        }
        .fm-profile-option-host {
          font-size: 11px;
          color: var(--text-muted);
        }

        /* ====== Enhanced Animations ====== */

        /* File row staggered animation */
        @keyframes fileRowSlideIn {
          from {
            opacity: 0;
            transform: translateX(-12px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }

        .fm-file-row {
          animation: fileRowSlideIn 0.3s cubic-bezier(0.4, 0, 0.2, 1) backwards;
        }

        /* Host card animation */
        @keyframes hostCardEnter {
          from {
            opacity: 0;
            transform: translateY(12px) scale(0.96);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        .fm-host-card {
          animation: hostCardEnter 0.35s cubic-bezier(0.4, 0, 0.2, 1) backwards;
        }

        .fm-host-card:nth-child(1) { animation-delay: 0ms; }
        .fm-host-card:nth-child(2) { animation-delay: 50ms; }
        .fm-host-card:nth-child(3) { animation-delay: 100ms; }
        .fm-host-card:nth-child(4) { animation-delay: 150ms; }
        .fm-host-card:nth-child(5) { animation-delay: 200ms; }
        .fm-host-card:nth-child(6) { animation-delay: 250ms; }

        /* Panel entrance animation */
        @keyframes panelSlideUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .fm-panel {
          animation: panelSlideUp 0.5s cubic-bezier(0.4, 0, 0.2, 1);
        }

        .fm-panel:nth-child(1) { animation-delay: 0.1s; }
        .fm-panel:nth-child(2) { animation-delay: 0.2s; }

        /* Connect panel pulse */
        @keyframes connectPanelPulse {
          0%, 100% { opacity: 0.4; transform: scale(1); }
          50% { opacity: 0.6; transform: scale(1.05); }
        }

        /* Transfer bar glow animation */
        @keyframes transferBarGlow {
          0%, 100% {
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
          }
          50% {
            box-shadow: 0 8px 40px rgba(0, 0, 0, 0.4), 0 0 30px rgba(0, 229, 255, 0.05);
          }
        }

        .fm-transfer-bar {
          animation: transferBarGlow 4s ease-in-out infinite;
        }

        /* Transfer button hover effect */
        .fm-transfer-btn {
          position: relative;
          overflow: hidden;
        }

        .fm-transfer-btn::before {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 100%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.1), transparent);
          transition: left 0.5s ease;
        }

        .fm-transfer-btn:hover::before {
          left: 100%;
        }

        /* Breadcrumb animation */
        @keyframes breadcrumbFadeIn {
          from {
            opacity: 0;
            transform: translateY(-4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .fm-breadcrumb-item {
          animation: breadcrumbFadeIn 0.25s cubic-bezier(0.4, 0, 0.2, 1) backwards;
        }

        /* Enhanced file row hover */
        .fm-file-row {
          position: relative;
        }

        .fm-file-row::after {
          content: '';
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: 0;
          background: linear-gradient(90deg, rgba(0, 229, 255, 0.1), transparent);
          transition: width 0.3s ease;
        }

        .fm-file-row:hover::after {
          width: 100%;
        }

        /* Directory icon animation */
        @keyframes folderBounce {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.1); }
        }

        .fm-file-row.is-dir:hover .fm-file-icon {
          animation: folderBounce 0.4s ease;
        }

        /* Status dot enhanced pulse */
        @keyframes statusDotPulse {
          0%, 100% {
            opacity: 1;
            box-shadow: 0 0 0 0 currentColor;
          }
          50% {
            opacity: 0.8;
            box-shadow: 0 0 0 4px transparent;
          }
        }

        .fm-status-dot {
          animation: statusDotPulse 2s ease-in-out infinite;
        }

        /* Loading spinner enhancement */
        @keyframes spinnerRotate {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }

        .fm-spinner {
          animation: spinnerRotate 0.8s linear infinite;
          position: relative;
        }

        .fm-spinner::after {
          content: '';
          position: absolute;
          inset: -4px;
          border: 2px solid transparent;
          border-top-color: rgba(0, 229, 255, 0.2);
          border-radius: 50%;
          animation: spinnerRotate 1.6s linear infinite reverse;
        }

        /* Host card hover lift */
        .fm-host-card {
          position: relative;
        }

        .fm-host-card::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: 12px;
          background: linear-gradient(135deg, rgba(0, 240, 192, 0.1), transparent);
          opacity: 0;
          transition: opacity 0.3s ease;
          pointer-events: none;
        }

        .fm-host-card:hover::before {
          opacity: 1;
        }

        /* Panel header gradient animation */
        @keyframes headerShimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }

        .fm-panel-header {
          position: relative;
          overflow: hidden;
        }

        .fm-panel-header::after {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(90deg, transparent 0%, rgba(0, 229, 255, 0.03) 50%, transparent 100%);
          background-size: 200% 100%;
          animation: headerShimmer 8s ease-in-out infinite;
          pointer-events: none;
        }

        /* Toolbar button ripple */
        .fm-btn {
          position: relative;
          overflow: hidden;
        }

        .fm-btn::after {
          content: '';
          position: absolute;
          top: 50%;
          left: 50%;
          width: 0;
          height: 0;
          background: rgba(255, 255, 255, 0.1);
          border-radius: 50%;
          transform: translate(-50%, -50%);
          transition: width 0.4s ease, height 0.4s ease;
        }

        .fm-btn:active::after {
          width: 200px;
          height: 200px;
        }

        /* Action button glow on hover */
        .fm-action-btn:hover {
          box-shadow: 0 0 12px rgba(0, 229, 255, 0.2);
        }

        /* Enhanced selected state */
        @keyframes selectedPulse {
          0%, 100% { border-left-width: 3px; }
          50% { border-left-width: 4px; }
        }

        .fm-file-row.selected {
          animation: selectedPulse 2s ease-in-out infinite;
        }
      ` })
    ])
  }
}
