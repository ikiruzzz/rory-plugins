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

function summarizeInlineText(value, maxLength = 120) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  if (text.length <= maxLength) return text
  return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`
}

const HOST_HANDLER_MAP = {
  listHosts: 'hostsList',
  saveHost: 'hostsSave',
  deleteHost: 'hostsDelete'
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

export default {
  name: 'HostsPage',
  setup() {
    const loading = Vue.ref(false)
    const saving = Vue.ref(false)
    const busyHostId = Vue.ref('')
    const editorVisible = Vue.ref(false)
    const editingHostId = Vue.ref('')

    const errorText = Vue.ref('')
    const statusText = Vue.ref('就绪')
    const outputText = Vue.ref('')

    const hostSearch = Vue.ref('')
    const hosts = Vue.ref([])
    const pageInfoVisible = Vue.ref(false)
    const actionMenuState = Vue.reactive({
      key: '',
      top: 0,
      left: 0,
      minWidth: 188
    })

    const form = Vue.reactive({
      id: '',
      name: '',
      host: '',
      port: 22,
      username: 'root',
      password: '',
      rememberPassword: true,
      proxyServer: '',
      proxyUsername: '',
      proxyPassword: '',
      tagsText: '',
      notes: ''
    })

    const invoke = async (handler, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        throw new Error('IPC 通道不可用')
      }
      const mapped = HOST_HANDLER_MAP[handler] || handler
      return await ipc.invoke(`plugin:mywork:${mapped}`, payload)
    }

    const setOutput = (value) => {
      outputText.value = safeStringify(value)
    }
    const hasOutput = Vue.computed(() => Boolean(String(outputText.value || '').trim()))

    const resetForm = () => {
      form.id = ''
      form.name = ''
      form.host = ''
      form.port = 22
      form.username = 'root'
      form.password = ''
      form.rememberPassword = true
      form.proxyServer = ''
      form.proxyUsername = ''
      form.proxyPassword = ''
      form.tagsText = ''
      form.notes = ''
      editingHostId.value = ''
    }

    const useHost = (host) => {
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
      form.tagsText = Array.isArray(host?.tags) ? host.tags.join('\n') : ''
      form.notes = String(host?.notes || '')
      editingHostId.value = String(host?.id || '')
      statusText.value = `已加载主机模板: ${host?.name || host?.id}`
    }

    const loadHosts = async () => {
      const res = await invoke('listHosts', {})
      hosts.value = Array.isArray(res?.hosts) ? res.hosts : []
    }

    const refreshAll = async () => {
      loading.value = true
      errorText.value = ''
      try {
        await loadHosts()
        statusText.value = `主机模板 ${hosts.value.length}`
      } catch (error) {
        errorText.value = error?.message || String(error)
        statusText.value = '刷新失败'
      } finally {
        loading.value = false
      }
    }

    const buildProxyPayload = () => {
      const server = String(form.proxyServer || '').trim()
      if (!server) return undefined
      return {
        server,
        username: String(form.proxyUsername || ''),
        password: String(form.proxyPassword || '')
      }
    }

    const saveHost = async () => {
      if (!String(form.name || '').trim()) {
        errorText.value = '模板名称必填'
        return
      }
      if (!String(form.host || '').trim()) {
        errorText.value = '主机地址必填'
        return
      }
      if (!String(form.username || '').trim()) {
        errorText.value = '登录用户名必填'
        return
      }

      saving.value = true
      errorText.value = ''
      try {
        const payload = {
          id: form.id || undefined,
          name: String(form.name || '').trim(),
          host: String(form.host || '').trim(),
          port: Number(form.port || 22),
          username: String(form.username || '').trim(),
          password: String(form.password || ''),
          rememberPassword: Boolean(form.rememberPassword),
          proxy: buildProxyPayload(),
          tags: parseCsvText(form.tagsText),
          notes: String(form.notes || '').trim()
        }
        const res = await invoke('saveHost', payload)
        setOutput(res)
        const saved = res?.host || {}
        form.id = String(saved?.id || form.id || '')
        editingHostId.value = form.id
        statusText.value = payload.id ? '主机模板已更新' : '主机模板已创建'
        await loadHosts()
        editorVisible.value = false
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        saving.value = false
      }
    }

    const removeHost = async (host) => {
      const hostId = String(host?.id || '')
      if (!hostId) return
      if (!window.confirm(`确认删除主机模板 ${host?.name || hostId} ?`)) return

      busyHostId.value = hostId
      errorText.value = ''
      try {
        const res = await invoke('deleteHost', { hostId })
        setOutput(res)
        if (String(form.id || '') === hostId) {
          resetForm()
        }
        statusText.value = '主机模板已删除'
        await loadHosts()
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        busyHostId.value = ''
      }
    }

    const openNewEditor = () => {
      resetForm()
      editorVisible.value = true
      statusText.value = '新建主机模板'
    }

    const openEditEditor = (host) => {
      useHost(host)
      editorVisible.value = true
    }

    const filteredHosts = Vue.computed(() => {
      const keyword = String(hostSearch.value || '').trim().toLowerCase()
      if (!keyword) return hosts.value || []
      return (hosts.value || []).filter((host) => {
        const text = [
          host?.id,
          host?.name,
          host?.host,
          host?.username,
          host?.notes,
          Array.isArray(host?.tags) ? host.tags.join(' ') : ''
        ].filter(Boolean).join(' ').toLowerCase()
        return text.includes(keyword)
      })
    })

    const activeHostName = Vue.computed(() => {
      const hostId = String(form.id || '')
      if (!hostId) return '未选择'
      const matched = (hosts.value || []).find((item) => String(item?.id || '') === hostId)
      return String(matched?.name || hostId)
    })

    const proxyHostCount = Vue.computed(() => (
      (hosts.value || []).filter((item) => String(item?.proxy?.server || item?.proxyServer || '').trim()).length
    ))

    const uniqueTagCount = Vue.computed(() => {
      const values = new Set()
      ;(hosts.value || []).forEach((item) => {
        ;(Array.isArray(item?.tags) ? item.tags : []).forEach((tag) => {
          const value = String(tag || '').trim()
          if (value) values.add(value)
        })
      })
      return values.size
    })

    const latestHostUpdatedAt = Vue.computed(() => {
      let latestValue = ''
      let latestTs = 0
      ;(hosts.value || []).forEach((item) => {
        const date = new Date(item?.updatedAt)
        const ts = date.getTime()
        if (Number.isNaN(ts) || ts <= latestTs) return
        latestTs = ts
        latestValue = item?.updatedAt
      })
      return latestValue
    })

    const hostOverviewCards = Vue.computed(() => ([
      {
        label: '主机记录',
        value: String((hosts.value || []).length),
        detail: `当前可见 ${(filteredHosts.value || []).length} 条`
      },
      {
        label: '代理覆盖',
        value: String(proxyHostCount.value),
        detail: proxyHostCount.value ? '已沉淀可复用代理入口' : '当前都走直连'
      },
      {
        label: '标签总量',
        value: String(uniqueTagCount.value),
        detail: uniqueTagCount.value ? '环境与用途标签已沉淀' : '还没有标签'
      },
      {
        label: '当前选择',
        value: activeHostName.value,
        detail: latestHostUpdatedAt.value ? `最近更新 ${toDisplayTime(latestHostUpdatedAt.value)}` : '还没有更新时间'
      }
    ]))

    const hostOptions = Vue.computed(() => collectOptionValues(
      (hosts.value || []).map((item) => item?.host),
      ['127.0.0.1', 'localhost']
    ))

    const portOptions = Vue.computed(() => collectOptionValues(
      (hosts.value || []).map((item) => item?.port),
      [22, 2222, 22022]
    ))

    const usernameOptions = Vue.computed(() => collectOptionValues(
      (hosts.value || []).map((item) => item?.username),
      ['root', 'admin', 'ubuntu']
    ))

    const proxyServerOptions = Vue.computed(() => collectOptionValues(
      (hosts.value || []).map((item) => item?.proxy?.server),
      ['socks5://127.0.0.1:1080', 'socks5://127.0.0.1:7890']
    ))

    const tagOptions = Vue.computed(() => collectOptionValues(
      ...(hosts.value || []).map((item) => Array.isArray(item?.tags) ? item.tags : [])
    ))

    const isActionMenuOpen = (key) => actionMenuState.key === String(key || '').trim()

    const openActionMenu = (key, event, minWidth = 188) => {
      const normalizedKey = String(key || '').trim()
      const trigger = event?.currentTarget
      if (!normalizedKey || !trigger?.getBoundingClientRect) return
      const rect = trigger.getBoundingClientRect()
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1280
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800
      const estimatedMenuHeight = 180
      const resolvedWidth = Math.max(minWidth, Math.round(rect.width + 92))
      actionMenuState.key = normalizedKey
      actionMenuState.minWidth = resolvedWidth
      actionMenuState.left = Math.min(
        Math.max(12, rect.right - resolvedWidth),
        Math.max(12, viewportWidth - resolvedWidth - 12)
      )
      actionMenuState.top = rect.bottom + estimatedMenuHeight <= viewportHeight - 12
        ? Math.max(12, rect.bottom + 8)
        : Math.max(12, rect.top - estimatedMenuHeight - 8)
    }

    const closeActionMenu = (key = '') => {
      const normalizedKey = String(key || '').trim()
      if (!normalizedKey || actionMenuState.key === normalizedKey) {
        actionMenuState.key = ''
      }
    }

    const toggleActionMenu = (key, event, minWidth = 188) => {
      const normalizedKey = String(key || '').trim()
      if (!normalizedKey) return
      if (actionMenuState.key === normalizedKey) {
        closeActionMenu(normalizedKey)
        return
      }
      openActionMenu(normalizedKey, event, minWidth)
    }

    const handleGlobalPointerDown = (event) => {
      const target = event?.target
      if (target?.closest?.('.table-action-menu-dropdown')) return
      if (target?.closest?.('.table-action-menu-trigger')) return
      closeActionMenu()
    }

    const handleGlobalEscape = (event) => {
      if (event?.key === 'Escape') closeActionMenu()
    }

    const handleGlobalViewportShift = () => {
      closeActionMenu()
    }

    Vue.onMounted(() => {
      document.addEventListener('pointerdown', handleGlobalPointerDown, true)
      document.addEventListener('keydown', handleGlobalEscape)
      window.addEventListener('resize', handleGlobalViewportShift)
      window.addEventListener('scroll', handleGlobalViewportShift, true)
      void refreshAll()
    })

    Vue.onBeforeUnmount(() => {
      document.removeEventListener('pointerdown', handleGlobalPointerDown, true)
      document.removeEventListener('keydown', handleGlobalEscape)
      window.removeEventListener('resize', handleGlobalViewportShift)
      window.removeEventListener('scroll', handleGlobalViewportShift, true)
    })

    const renderActionMenuItem = (label, onClick, options = {}) => Vue.h('button', {
      class: ['table-action-menu-item', options?.danger ? 'danger' : ''].filter(Boolean),
      type: 'button',
      disabled: options?.disabled === true,
      onClick
    }, label)

    const renderActionMenu = (key, title, meta, items = []) => {
      if (!isActionMenuOpen(key)) return null
      const visibleItems = (Array.isArray(items) ? items : []).filter(Boolean)
      return renderModalInBody(Vue.h('div', {
        class: 'table-action-menu-dropdown',
        style: {
          top: `${actionMenuState.top}px`,
          left: `${actionMenuState.left}px`,
          minWidth: `${actionMenuState.minWidth}px`
        },
        role: 'menu',
        onClick: (event) => { event.stopPropagation() }
      }, [
        Vue.h('div', { class: 'table-action-menu-title', title: String(title || '') }, String(title || '-')),
        meta ? Vue.h('div', { class: 'table-action-menu-meta' }, String(meta)) : null,
        Vue.h('div', { class: 'table-action-menu-list' }, visibleItems)
      ]))
    }

    const renderStatCard = (item) => Vue.h('div', { class: 'stat-card' }, [
      Vue.h('div', { class: 'stat-label' }, String(item?.label || '-')),
      Vue.h('div', { class: 'stat-value', title: String(item?.value || '-') }, String(item?.value || '-')),
      Vue.h('div', { class: 'stat-detail', title: String(item?.detail || '') }, String(item?.detail || ''))
    ])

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
      const listId = `mywork-hosts-options-${key}`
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

    const renderEditor = () => {
      if (!editorVisible.value) return null
      return renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) {
            editorVisible.value = false
          }
        }
      }, [
        Vue.h('section', {
          class: 'modal-card',
          onClick: (event) => { event.stopPropagation() }
        }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'panel-title' }, form.id ? '编辑主机记录' : '新建主机记录'),
            Vue.h('button', { class: 'btn', onClick: () => { editorVisible.value = false } }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body' }, [
            editingHostId.value
              ? Vue.h('div', { class: 'edit-badge' }, `编辑中: ${editingHostId.value}`)
              : null,
            Vue.h('div', { class: 'form-grid' }, [
              renderTextInput(form.name, (v) => { form.name = v }, '名称（必填）'),
              renderOptionInput(
                form.host,
                (v) => { form.host = v },
                hostOptions.value,
                '主机地址（可选或手输）',
                'host'
              ),
              renderOptionInput(
                form.port,
                (v) => { form.port = v },
                portOptions.value,
                '端口（默认 22）',
                'port',
                '',
                'number'
              ),
              renderOptionInput(
                form.username,
                (v) => { form.username = v },
                usernameOptions.value,
                '用户名（可选或手输）',
                'username'
              ),
              renderTextInput(form.password, (v) => { form.password = v }, '密码（可空）', '', 'password')
            ]),
            Vue.h('label', { class: 'checkbox' }, [
              Vue.h('input', {
                type: 'checkbox',
                checked: Boolean(form.rememberPassword),
                onChange: (event) => { form.rememberPassword = Boolean(event?.target?.checked) }
              }),
              '保存密码到本机'
            ]),
            Vue.h('div', { class: 'helper-text' }, '只有需要代理时再填写。'),
            Vue.h('div', { class: 'form-grid' }, [
              renderOptionInput(
                form.proxyServer,
                (v) => { form.proxyServer = v },
                proxyServerOptions.value,
                'SOCKS5 代理（可空）例如 socks5://127.0.0.1:1080',
                'proxy-server'
              ),
              renderTextInput(form.proxyUsername, (v) => { form.proxyUsername = v }, '代理用户名（可空）'),
              renderTextInput(form.proxyPassword, (v) => { form.proxyPassword = v }, '代理密码（可空）', '', 'password'),
              renderOptionInput(
                form.tagsText,
                (v) => { form.tagsText = v },
                tagOptions.value,
                '标签（可多条，逗号或换行分隔）',
                'tags'
              )
            ]),
            Vue.h('textarea', {
              class: 'textarea',
              value: form.notes,
              rows: 3,
              placeholder: '备注（可空）',
              onInput: (event) => { form.notes = event?.target?.value || '' }
            })
          ]),
          Vue.h('div', { class: 'modal-foot row-actions' }, [
            Vue.h('button', {
              class: 'btn primary',
              disabled: saving.value,
              onClick: saveHost
            }, saving.value ? '保存中...' : (form.id ? '更新记录' : '保存记录')),
            Vue.h('button', { class: 'btn', onClick: () => { editorVisible.value = false } }, '取消')
          ])
        ])
      ]))
    }

    return () => Vue.h('div', { class: 'hosts-page' }, [
      Vue.h('div', { class: 'topbar' }, [
        Vue.h('div', { class: 'title-wrap' }, [
          Vue.h('div', { class: 'title-row' }, [
            Vue.h('h2', { class: 'title' }, '主机'),
            renderInfoButton(
              pageInfoVisible.value,
              () => { pageInfoVisible.value = !pageInfoVisible.value },
              pageInfoVisible.value ? '收起说明' : '查看说明'
            )
          ]),
          Vue.h('div', { class: 'title-subline' }, '维护 SSH 入口、代理与标签，后续给文件传输和部署方案直接复用。')
        ]),
        Vue.h('button', { class: 'btn primary', onClick: openNewEditor }, '新建主机')
      ]),

      pageInfoVisible.value
        ? renderInfoPanel('主机说明', [
          '这里保存常用主机地址、端口和登录方式，后面在文件传输里可以直接复用。',
          '密码只会保存在本机。',
          '不需要代理时，代理项可以留空。'
        ])
        : null,

      errorText.value ? Vue.h('div', { class: 'error-banner' }, errorText.value) : null,

      Vue.h('div', { class: 'stats-strip' }, hostOverviewCards.value.map((item) => renderStatCard(item))),

      Vue.h('section', { class: 'panel' }, [
        Vue.h('div', { class: 'panel-head' }, [
          Vue.h('div', { class: 'panel-title-row' }, [
            Vue.h('div', { class: 'panel-title' }, `主机记录 (${hosts.value.length})`),
            Vue.h('div', { class: 'panel-actions' }, [
              editingHostId.value
                ? Vue.h('div', { class: 'edit-badge' }, `编辑中: ${editingHostId.value}`)
                : null,
              Vue.h('button', {
                class: 'btn ghost',
                disabled: loading.value,
                onClick: refreshAll
              }, loading.value ? '刷新中...' : '刷新')
            ])
          ])
        ]),
        Vue.h('div', { class: 'toolbar-row' }, [
          renderTextInput(hostSearch.value, (v) => { hostSearch.value = v }, '搜索主机（名称 / 地址 / 用户 / 标签）', 'search-input')
        ]),
        Vue.h('div', { class: 'table-wrap' }, [
          Vue.h('div', { class: 'table-grid table-head' }, [
            Vue.h('div', { class: 'cell name' }, '主机'),
            Vue.h('div', { class: 'cell host' }, '连接'),
            Vue.h('div', { class: 'cell tags' }, '标签'),
            Vue.h('div', { class: 'cell actions' }, '操作')
          ]),
          ...(filteredHosts.value || []).map((host) => {
            const hostId = String(host?.id || '')
            const menuKey = `host:${hostId}`
            const tagList = Array.isArray(host?.tags) ? host.tags.filter(Boolean) : []
            const hostLabel = `${host?.host || '-'}:${host?.port || 22}`
            const authLabel = summarizeInlineText([
              host?.username ? `用户 ${host.username}` : '',
              host?.proxyServer ? `代理 ${host.proxyServer}` : ''
            ].filter(Boolean).join(' · '), 72) || '未配置代理'
            const tags = summarizeInlineText(tagList.join(' · '), 72) || '未标记'
            return Vue.h('div', {
              class: ['table-grid', 'table-row', String(form.id || '') === hostId ? 'selected' : '']
            }, [
              Vue.h('div', { class: 'cell name' }, [
                Vue.h('strong', { class: 'row-title', title: `${host?.name || hostId}` }, `${host?.name || hostId}`),
                Vue.h('span', {
                  class: 'row-sub',
                  title: `#${hostId}${host?.notes ? ` · ${host.notes}` : ''}`
                }, `#${hostId}${host?.notes ? ` · ${summarizeInlineText(host.notes, 42)}` : ''}`)
              ]),
              Vue.h('div', { class: 'cell host' }, [
                Vue.h('div', { class: 'cell-main', title: hostLabel }, hostLabel),
                Vue.h('div', { class: 'row-sub', title: authLabel }, authLabel)
              ]),
              Vue.h('div', { class: 'cell tags' }, [
                Vue.h('div', { class: 'cell-main', title: tags }, tags),
                Vue.h('div', { class: 'row-sub' }, toDisplayTime(host?.updatedAt))
              ]),
              Vue.h('div', { class: 'cell actions' }, [
                Vue.h('button', {
                  class: 'btn primary',
                  onClick: () => { closeActionMenu(menuKey); useHost(host) }
                }, '套用'),
                Vue.h('button', {
                  class: ['btn', isActionMenuOpen(menuKey) ? 'active' : ''].filter(Boolean),
                  onClick: (event) => toggleActionMenu(menuKey, event, 180)
                }, '更多'),
                renderActionMenu(
                  menuKey,
                  host?.name || hostId,
                  hostLabel,
                  [
                    renderActionMenuItem('编辑', () => { closeActionMenu(menuKey); openEditEditor(host) }),
                    renderActionMenuItem('删除', () => { closeActionMenu(menuKey); removeHost(host) }, { danger: true, disabled: busyHostId.value === hostId })
                  ]
                )
              ])
            ])
          }),
          (filteredHosts.value || []).length
            ? null
            : Vue.h('div', { class: 'empty-row' }, '暂无匹配的主机')
        ])
      ]),

      renderEditor(),

      Vue.h('style', {
        innerHTML: `
          .hosts-page {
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

          .hosts-page::before {
            content: '';
            position: absolute;
            top: -50%;
            left: -30%;
            width: 80%;
            height: 80%;
            background: radial-gradient(ellipse, rgba(34, 211, 238, 0.06) 0%, transparent 55%);
            pointer-events: none;
          }

          .hosts-page::after {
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

          .title-subline {
            color: var(--text-muted);
            font-size: 12px;
            line-height: 1.6;
            max-width: 720px;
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

          .error-banner {
            border: 1px solid rgba(251, 113, 133, 0.5);
            background: linear-gradient(135deg, rgba(100, 36, 48, 0.6), rgba(72, 24, 32, 0.5));
            border-radius: 12px;
            color: #fecdd3;
            padding: 10px 14px;
            font-size: 12px;
          }

          .panel {
            padding: 12px 14px;
            display: flex;
            flex-direction: column;
            gap: 12px;
          }

          .panel-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
          }

          .panel-title-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            width: 100%;
          }

          .panel-actions {
            display: flex;
            align-items: center;
            gap: 10px;
          }

          .panel-title {
            color: var(--text);
            font-size: 14px;
            font-weight: 600;
          }

          .edit-badge {
            display: inline-flex;
            align-items: center;
            padding: 4px 12px;
            border-radius: 8px;
            background: rgba(34, 211, 238, 0.15);
            border: 1px solid rgba(34, 211, 238, 0.3);
            color: var(--accent-cyan);
            font-size: 11px;
            font-weight: 500;
          }

          .toolbar-row {
            display: flex;
            gap: 12px;
            align-items: center;
            padding: 10px 12px;
            border: 1px solid var(--line);
            border-radius: 12px;
            background: rgba(8, 24, 40, 0.5);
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
          }

          .stat-card:hover {
            transform: translateY(-3px);
            border-color: rgba(120, 170, 210, 0.4);
            box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35), 0 0 0 1px var(--card-glow);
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
          }

          .stat-detail {
            position: relative;
            z-index: 1;
            color: var(--text-muted);
            font-size: 11px;
            line-height: 1.45;
          }

          .input,
          .textarea {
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

          .textarea {
            resize: vertical;
            min-height: 72px;
            font-family: var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace);
          }

          .input:focus,
          .textarea:focus {
            border-color: var(--accent-cyan);
            box-shadow: 0 0 0 1px rgba(34, 211, 238, 0.35), 0 0 0 3px rgba(34, 211, 238, 0.15);
          }

          .helper-text {
            border: 1px solid var(--line);
            border-radius: 10px;
            background: rgba(10, 28, 48, 0.6);
            color: var(--text-muted);
            padding: 8px 12px;
            font-size: 12px;
            line-height: 1.5;
          }

          .form-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
          }

          .checkbox {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: var(--text);
            font-size: 12px;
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

          .btn:hover:not(:disabled) {
            border-color: rgba(127, 189, 238, 0.92);
            color: #f0f8ff;
          }

          .btn:disabled {
            opacity: 0.56;
            cursor: not-allowed;
          }

          .btn.primary {
            border-color: rgba(120, 213, 229, 0.54);
            background: linear-gradient(145deg, #35b4c8, #258ca0 62%, #1b7082);
            color: #f3feff;
          }

          .btn.mini {
            min-height: 32px;
            padding: 4px 7px;
            font-size: 11px;
          }

          .btn.danger {
            border-color: rgba(239, 68, 68, 0.62);
            color: #fecaca;
            background: rgba(127, 29, 29, 0.45);
          }

          .row-actions {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
          }

          .table-wrap {
            border: 1px solid rgba(88, 126, 160, 0.68);
            border-radius: 10px;
            overflow-x: auto;
            overflow-y: auto;
            background: rgba(8, 20, 33, 0.68);
            max-height: 56vh;
          }

          .table-grid {
            width: 100%;
            display: grid;
            grid-template-columns: 220px 220px minmax(0, 1fr) 180px;
            gap: 0;
          }

          .table-head {
            position: sticky;
            top: 0;
            z-index: 2;
            background: linear-gradient(180deg, rgba(11, 28, 45, 0.97), rgba(9, 23, 37, 0.96));
          }

          .table-row {
            border-top: 1px solid rgba(78, 114, 146, 0.52);
          }

          .table-row:nth-child(odd) {
            background: rgba(34, 80, 118, 0.86);
          }

          .table-row:nth-child(even) {
            background: rgba(6, 18, 30, 0.48);
          }

          .table-row:hover {
            background: rgba(43, 119, 188, 0.2);
          }

          .table-row.selected {
            background: linear-gradient(150deg, rgba(39, 112, 179, 0.36), rgba(30, 84, 136, 0.34));
          }

          .cell {
            min-width: 0;
            padding: 7px 10px;
            font-size: 12px;
            line-height: 1.35;
            color: #d6e6f7;
            border-right: 1px solid rgba(51, 65, 85, 0.45);
            word-break: normal;
          }

          .cell:last-child {
            border-right: none;
          }

          .table-head .cell {
            color: #9fbed8;
            font-size: 11px;
            letter-spacing: 0.04em;
            text-transform: uppercase;
            font-weight: 700;
          }

          .cell.name {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 6px;
          }

          .row-title {
            max-width: 100%;
            color: #e8f4ff;
            font-size: 12px;
            font-weight: 700;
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

          .row-sub {
            color: #93b6d6;
            font-size: 10px;
          }

          .empty-row {
            padding: 14px 12px;
            font-size: 12px;
            color: #94a3b8;
          }

          .table-row .row-actions {
            display: flex;
            flex-wrap: nowrap;
            gap: 8px;
            overflow-x: auto;
            padding-bottom: 2px;
          }

          .table-row .row-actions .btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .cell.actions {
            display: flex;
            align-items: center;
            overflow: visible;
          }

          .table-action-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            overflow: visible;
          }

          .table-action-menu-trigger.active {
            border-color: rgba(115, 178, 230, 0.84);
            background: linear-gradient(150deg, rgba(21, 49, 76, 0.96), rgba(15, 38, 61, 0.96));
            color: #edf7ff;
          }

          .table-action-menu-dropdown {
            position: fixed;
            z-index: 80;
            padding: 8px;
            border: 1px solid rgba(88, 135, 173, 0.84);
            border-radius: 16px;
            background: linear-gradient(180deg, rgba(13, 31, 48, 0.985), rgba(7, 19, 33, 0.985));
            box-shadow: 0 18px 48px rgba(2, 9, 18, 0.5);
            backdrop-filter: blur(14px);
          }

          .table-action-menu-title {
            padding: 3px 8px 0;
            color: #eff8ff;
            font-size: 12px;
            font-weight: 700;
          }

          .table-action-menu-meta {
            padding: 0 8px 6px;
            color: #8fb1ca;
            font-size: 10px;
            letter-spacing: 0.05em;
            text-transform: uppercase;
          }

          .table-action-menu-list {
            display: grid;
            gap: 2px;
          }

          .table-action-menu-item {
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
          }

          .table-action-menu-item:hover:not(:disabled) {
            background: linear-gradient(90deg, rgba(30, 83, 124, 0.46), rgba(17, 48, 76, 0.22));
            color: #f3faff;
          }

          .table-action-menu-item.danger {
            color: #ffb6b6;
          }

          .table-action-menu-item.danger:hover:not(:disabled) {
            background: linear-gradient(90deg, rgba(133, 34, 34, 0.44), rgba(82, 18, 18, 0.18));
            color: #ffe0e0;
          }

          .table-action-menu-item:disabled {
            opacity: 0.48;
            cursor: not-allowed;
          }

          .output-pre {
            margin: 0;
            white-space: pre-wrap;
            word-break: break-word;
            font-size: 12px;
            line-height: 1.5;
            color: #cbd5e1;
            background: rgba(2, 6, 23, 0.54);
            border-radius: 8px;
            padding: 10px;
            max-height: 220px;
            overflow: auto;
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
            width: min(980px, 100%);
            max-height: calc(100vh - 50px);
            border-radius: 20px;
            border: 1px solid rgba(95, 136, 171, 0.76);
            background: linear-gradient(165deg, rgba(10, 24, 40, 0.985), rgba(7, 18, 30, 0.985));
            box-shadow: 0 28px 64px rgba(2, 8, 16, 0.62);
            display: flex;
            flex-direction: column;
            overflow: hidden;
          }

          .modal-head {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            padding: 12px 14px;
            border-bottom: 1px solid rgba(79, 113, 143, 0.66);
            position: sticky;
            top: 0;
            z-index: 2;
            background: linear-gradient(180deg, rgba(14, 32, 50, 0.94), rgba(10, 24, 39, 0.92));
            backdrop-filter: blur(8px);
          }

          .modal-body {
            padding: 13px 14px 14px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            overflow: auto;
          }

          .modal-foot {
            padding: 12px 14px;
            border-top: 1px solid rgba(79, 113, 143, 0.66);
            position: sticky;
            bottom: 0;
            z-index: 2;
            background: linear-gradient(180deg, rgba(12, 28, 43, 0.96), rgba(9, 21, 34, 0.94));
            backdrop-filter: blur(8px);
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

          @media (max-width: 1080px) {
            .stats-strip {
              grid-template-columns: repeat(2, minmax(0, 1fr));
            }

            .form-grid {
              grid-template-columns: 1fr;
            }
            .panel-head {
              flex-direction: column;
              align-items: flex-start;
            }
          }

          @media (max-width: 760px) {
            .hosts-page {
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
            }
          }
        `
      })
    ])
  }
}
