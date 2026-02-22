const Vue = window.__VUE__

const FIELD_TYPE_OPTIONS = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行说明' },
  { value: 'path', label: '路径' },
  { value: 'select', label: '下拉选项' },
  { value: 'checkbox', label: '勾选项' },
  { value: 'number', label: '数字' },
  { value: 'date', label: '日期' }
]

const PICKER_MODE_OPTIONS = [
  { value: 'folder', label: '文件夹' },
  { value: 'file', label: '文件' }
]

const ESTIMATE_SCOPE_OPTIONS = [
  { value: 'frontend', label: '前端' },
  { value: 'backend', label: '后端' },
  { value: 'fullstack', label: '全栈' }
]

const ESTIMATE_FORMAT_OPTIONS = [
  { value: 'markdown', label: 'Markdown' },
  { value: 'xlsx', label: 'Excel' }
]

const REQUIREMENT_ESTIMATE_TEMPLATE_ID = 'feature-point-analysis-v1'
const REQUIREMENT_ESTIMATE_TEMPLATE_FALLBACK_ID = 'requirement-estimate-v1'

const INFO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 10v6"></path><path d="M12 7.25h.01"></path></svg>'

const REQUIREMENT_HANDLER_MAP = {
  listTemplates: 'requirementsListTemplates',
  saveTemplate: 'requirementsSaveTemplate',
  deleteTemplate: 'requirementsDeleteTemplate',
  listRequirements: 'requirementsList',
  saveRequirement: 'requirementsSave',
  deleteRequirement: 'requirementsDelete',
  refreshEstimate: 'requirementsRefreshEstimate'
}

function safeStringify(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function cloneValue(value, fallback) {
  try {
    return JSON.parse(JSON.stringify(value == null ? fallback : value))
  } catch {
    return fallback
  }
}

function toSafeString(value) {
  return String(value == null ? '' : value).trim()
}

function summarizeInlineText(value, maxLength = 120) {
  const text = toSafeString(value).replace(/\s+/g, ' ')
  if (!text) return ''
  if (text.length <= maxLength) return text
  return `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj || {}, key)
}

function derivePathName(value, fallback = '') {
  const text = toSafeString(value)
  if (!text) return fallback
  const segments = text.split(/[\\/]/g).filter(Boolean)
  return segments[segments.length - 1] || text
}

function derivePathDir(value) {
  const text = toSafeString(value).replace(/[\\/]+$/, '')
  if (!text) return ''
  const slashIndex = Math.max(text.lastIndexOf('/'), text.lastIndexOf('\\'))
  if (slashIndex < 0) return ''
  if (slashIndex === 0) return text.slice(0, 1)
  return text.slice(0, slashIndex)
}

function renderModalInBody(node) {
  if (!node || !Vue?.Teleport) return node
  return Vue.h(Vue.Teleport, { to: 'body' }, [node])
}

function isLikelyFilePath(value) {
  const fileName = derivePathName(value, '')
  return /\.[A-Za-z0-9]{1,8}$/.test(fileName)
}

function buildEstimateOutputDir(requirementFile, projectPath) {
  const requirementBase = isLikelyFilePath(requirementFile)
    ? derivePathDir(requirementFile)
    : toSafeString(requirementFile).replace(/[\\/]+$/, '')
  const projectName = derivePathName(projectPath, 'default')
  if (!requirementBase) return ''
  return `${requirementBase}/artifacts/estimate/${projectName || 'default'}`
}

function normalizeEstimateScope(value) {
  const next = toSafeString(value).toLowerCase()
  return ESTIMATE_SCOPE_OPTIONS.some((item) => item.value === next) ? next : 'frontend'
}

function estimateScopeLabel(value) {
  const scope = normalizeEstimateScope(value)
  return (ESTIMATE_SCOPE_OPTIONS.find((item) => item.value === scope) || ESTIMATE_SCOPE_OPTIONS[0]).label
}

function normalizeEstimateFormats(value) {
  const source = Array.isArray(value) ? value : ['markdown', 'xlsx']
  const next = source
    .map((item) => toSafeString(item).toLowerCase())
    .filter((item) => ESTIMATE_FORMAT_OPTIONS.some((option) => option.value === item))
  return next.length ? Array.from(new Set(next)) : ['markdown']
}

function sanitizeEstimateToken(value, fallback = 'estimate') {
  const text = toSafeString(value).toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5-_ ]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return text || fallback
}

function buildEstimateArtifacts(outputDir, outputFormats) {
  const now = new Date()
  const pad = (num) => String(num).padStart(2, '0')
  const token = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds())
  ].join('')
  const iso = now.toISOString()
  const baseName = `estimate-${token}`
  return normalizeEstimateFormats(outputFormats).map((type) => ({
    id: `${baseName}-${type}`,
    type,
    path: `${toSafeString(outputDir).replace(/[\\/]+$/, '')}/${baseName}.${type === 'xlsx' ? 'xlsx' : 'md'}`,
    createdAt: iso
  }))
}

function toDisplayTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('zh-CN')
}

function normalizeFieldType(value) {
  const text = toSafeString(value).toLowerCase()
  return FIELD_TYPE_OPTIONS.some((item) => item.value === text) ? text : 'text'
}

function normalizeFieldValue(field, value) {
  const type = normalizeFieldType(field?.type)
  if (type === 'checkbox') return value === true || String(value).toLowerCase() === 'true'
  return toSafeString(value)
}

function hasFieldValue(field, value) {
  const type = normalizeFieldType(field?.type)
  if (type === 'checkbox') return value === true
  return Boolean(toSafeString(value))
}

function parseOptionsText(value) {
  return toSafeString(value)
    .split(/[\n,]/g)
    .map((item) => item.trim())
    .filter(Boolean)
}

function slugify(value, fallback) {
  const text = toSafeString(value).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return text || fallback
}

function clearReactiveObject(target) {
  Object.keys(target || {}).forEach((key) => {
    delete target[key]
  })
}

function replaceReactiveObject(target, source) {
  clearReactiveObject(target)
  Object.keys(source || {}).forEach((key) => {
    target[key] = source[key]
  })
}

function replaceReactiveArray(target, nextItems) {
  target.splice(0, target.length, ...(Array.isArray(nextItems) ? nextItems : []))
}

function createLocalDefaultTemplate() {
  return {
    id: 'default-resource-template',
    name: '基础资源模板',
    description: '用于记录执行任务所需的关键资源地址和说明。',
    titleField: 'taskName',
    isDefault: true,
    usageCount: 0,
    fieldCount: 5,
    fields: [
      {
        id: 'taskName',
        label: '任务名称',
        description: '这份资源实例的识别名称，方便执行任务时快速定位。',
        type: 'text',
        required: false,
        placeholder: '例如：首页改版联调',
        pickerMode: '',
        options: [],
        showInCard: true
      },
      {
        id: 'requirementPath',
        label: '需求地址',
        description: '需求文档或需求目录，作为任务背景。',
        type: 'path',
        required: true,
        placeholder: '选择需求目录',
        pickerMode: 'folder',
        options: [],
        showInCard: true
      },
      {
        id: 'uiPath',
        label: 'UI 地址',
        description: '设计稿、页面目录或组件目录。',
        type: 'path',
        required: false,
        placeholder: '选择 UI 目录',
        pickerMode: 'folder',
        options: [],
        showInCard: true
      },
      {
        id: 'remotePath',
        label: '远程地址',
        description: '仓库、远程工作区或执行路径。',
        type: 'path',
        required: false,
        placeholder: '选择远程目录',
        pickerMode: 'folder',
        options: [],
        showInCard: true
      },
      {
        id: 'notes',
        label: '资源说明',
        description: '补充说明这些资源怎么使用，供执行任务时参考。',
        type: 'textarea',
        required: false,
        placeholder: '补充资源说明',
        pickerMode: '',
        options: [],
        showInCard: false
      }
    ]
  }
}

function pickAvailableEstimateTemplateId(templateList) {
  const list = Array.isArray(templateList) ? templateList : []
  const isEnabled = (item) => item && item.enabled !== false
  const preferred = list.find((item) => toSafeString(item?.id) === REQUIREMENT_ESTIMATE_TEMPLATE_ID && isEnabled(item))
  if (preferred) return REQUIREMENT_ESTIMATE_TEMPLATE_ID
  const fallback = list.find((item) => toSafeString(item?.id) === REQUIREMENT_ESTIMATE_TEMPLATE_FALLBACK_ID && isEnabled(item))
  if (fallback) return REQUIREMENT_ESTIMATE_TEMPLATE_FALLBACK_ID
  return REQUIREMENT_ESTIMATE_TEMPLATE_ID
}

function createFieldDraft(index = 0, source = {}) {
  const type = normalizeFieldType(source.type || 'text')
  return {
    id: toSafeString(source.id) || `field-${index + 1}`,
    label: toSafeString(source.label),
    description: toSafeString(source.description),
    type,
    required: Boolean(source.required),
    placeholder: toSafeString(source.placeholder),
    pickerMode: type === 'path'
      ? (toSafeString(source.pickerMode || 'folder').toLowerCase() === 'file' ? 'file' : 'folder')
      : '',
    optionsText: Array.isArray(source.options) ? source.options.join('\n') : toSafeString(source.options),
    showInCard: source.showInCard !== false
  }
}

function createTemplateDraft(source) {
  const base = source && typeof source === 'object' ? source : createLocalDefaultTemplate()
  return {
    id: toSafeString(base.id),
    name: toSafeString(base.name),
    description: toSafeString(base.description),
    titleField: toSafeString(base.titleField),
    fields: (Array.isArray(base.fields) ? base.fields : []).map((field, index) => createFieldDraft(index, field))
  }
}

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

export default {
  name: 'RequirementsPage',
  setup() {
    const loading = Vue.ref(false)
    const savingRequirement = Vue.ref(false)
    const savingTemplate = Vue.ref(false)
    const savingEstimate = Vue.ref(false)
    const busyRequirementId = Vue.ref('')
    const busyTemplateId = Vue.ref('')
    const busyEstimateId = Vue.ref('')

    const requirementEditorVisible = Vue.ref(false)
    const templateEditorVisible = Vue.ref(false)
    const estimateVisible = Vue.ref(false)

    const errorText = Vue.ref('')
    const statusText = Vue.ref('就绪')
    const outputText = Vue.ref('')

    const searchText = Vue.ref('')
    const templates = Vue.ref([])
    const requirements = Vue.ref([])
    const pageInfoVisible = Vue.ref(false)
    const activeTemplateFilter = Vue.ref('all')
    const fieldInfoVisibleByKey = Vue.ref({})
    const estimateRequirement = Vue.ref(null)
    const actionMenuState = Vue.reactive({
      key: '',
      top: 0,
      left: 0,
      minWidth: 196
    })

    const requirementForm = Vue.reactive({
      id: '',
      templateId: ''
    })
    const requirementValues = Vue.reactive({})

    const templateForm = Vue.reactive({
      id: '',
      name: '',
      description: '',
      titleField: '',
      fields: []
    })

    const estimateForm = Vue.reactive({
      requirementFile: '',
      projectPath: '',
      projectName: '',
      branch: '',
      scope: 'frontend',
      outputFormats: ['markdown', 'xlsx'],
      owner: '',
      outputDir: ''
    })

    const invoke = async (handler, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        throw new Error('IPC channel unavailable')
      }
      const mapped = REQUIREMENT_HANDLER_MAP[handler] || handler
      return await ipc.invoke(`plugin:mywork:${mapped}`, payload)
    }

    const invokeExecutionHub = async (handler, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        throw new Error('IPC channel unavailable')
      }
      return await ipc.invoke(`execution-hub:${handler}`, payload)
    }

    const setOutput = (value) => {
      outputText.value = safeStringify(value)
    }
    const hasOutput = Vue.computed(() => Boolean(toSafeString(outputText.value)))

    const templatesById = Vue.computed(() => {
      const map = new Map()
      ;(templates.value || []).forEach((template) => {
        map.set(String(template?.id || ''), template)
      })
      return map
    })

    const fallbackTemplate = Vue.computed(() => {
      return templatesById.value.get('default-resource-template')
        || templates.value[0]
        || createLocalDefaultTemplate()
    })

    const activeTemplate = Vue.computed(() => {
      const selectedId = toSafeString(activeTemplateFilter.value)
      if (!selectedId || selectedId === 'all') return null
      return templatesById.value.get(selectedId) || null
    })

    const requirementTemplate = Vue.computed(() => {
      return templatesById.value.get(toSafeString(requirementForm.templateId))
        || fallbackTemplate.value
    })

    const filteredRequirements = Vue.computed(() => {
      const keyword = toSafeString(searchText.value).toLowerCase()
      const templateId = toSafeString(activeTemplateFilter.value)
      return (requirements.value || []).filter((item) => {
        if (templateId && templateId !== 'all' && toSafeString(item?.templateId) !== templateId) {
          return false
        }
        if (!keyword) return true
        const templateName = toSafeString(item?.templateName).toLowerCase()
        const summaryText = Array.isArray(item?.displayFields)
          ? item.displayFields.map((field) => `${field?.label || ''} ${field?.value || ''}`).join(' ').toLowerCase()
          : ''
        const extraText = [
          item?.title,
          item?.name,
          item?.taskName,
          item?.requirementPath,
          item?.uiPath,
          item?.remotePath,
          item?.notes
        ].map((value) => toSafeString(value).toLowerCase()).join(' ')
        return `${templateName} ${summaryText} ${extraText}`.includes(keyword)
      })
    })

    const templateCards = Vue.computed(() => {
      const items = Array.isArray(templates.value) && templates.value.length
        ? templates.value
        : [createLocalDefaultTemplate()]
      return items
    })

    const estimatedRequirementCount = Vue.computed(() => (
      (requirements.value || []).filter((item) => {
        const artifacts = Array.isArray(item?.estimateArtifacts) ? item.estimateArtifacts : []
        return Boolean(item?.estimateConfig) || artifacts.length > 0
      }).length
    ))

    const latestRequirementUpdatedAt = Vue.computed(() => {
      let latestValue = ''
      let latestTime = 0
      ;(requirements.value || []).forEach((item) => {
        const candidate = item?.updatedAt || item?.createdAt
        if (!candidate) return
        const timestamp = new Date(candidate).getTime()
        if (Number.isNaN(timestamp) || timestamp <= latestTime) return
        latestTime = timestamp
        latestValue = candidate
      })
      return latestValue
    })

    const requirementOverviewCards = Vue.computed(() => ([
      {
        label: '资源实例',
        value: String((requirements.value || []).length),
        detail: `当前可见 ${(filteredRequirements.value || []).length} 条`
      },
      {
        label: '模板覆盖',
        value: String(templateCards.value.length),
        detail: activeTemplate.value ? `当前模板 ${activeTemplate.value.name}` : '按全部模板浏览'
      },
      {
        label: '需求评估',
        value: String(estimatedRequirementCount.value),
        detail: estimatedRequirementCount.value ? '已记录评估配置或产物' : '还没有评估记录'
      },
      {
        label: '最近焦点',
        value: activeTemplate.value?.name || '全部模板',
        detail: latestRequirementUpdatedAt.value ? `最近更新 ${toDisplayTime(latestRequirementUpdatedAt.value)}` : '还没有更新时间'
      }
    ]))

    const applyRequirementTemplate = (templateId, seedValues = {}, preserveCurrent = false) => {
      const template = templatesById.value.get(toSafeString(templateId)) || fallbackTemplate.value
      requirementForm.templateId = String(template?.id || '')
      const currentValues = preserveCurrent ? cloneValue(requirementValues, {}) : {}
      const nextValues = {}
      ;(template?.fields || []).forEach((field) => {
        const fieldId = String(field?.id || '')
        if (!fieldId) return
        let nextValue = ''
        if (hasOwn(seedValues, fieldId)) {
          nextValue = seedValues[fieldId]
        } else if (preserveCurrent && hasOwn(currentValues, fieldId)) {
          nextValue = currentValues[fieldId]
        } else if (field?.type === 'checkbox') {
          nextValue = false
        }
        nextValues[fieldId] = normalizeFieldValue(field, nextValue)
      })
      replaceReactiveObject(requirementValues, nextValues)
    }

    const setTemplateDraft = (source) => {
      const draft = createTemplateDraft(source)
      templateForm.id = draft.id
      templateForm.name = draft.name
      templateForm.description = draft.description
      templateForm.titleField = draft.titleField
      replaceReactiveArray(templateForm.fields, draft.fields)
      if (!templateForm.fields.length) {
        templateForm.fields.push(createFieldDraft(0, { label: '任务名称', id: 'taskName', type: 'text', showInCard: true }))
      }
      if (!templateForm.titleField || !templateForm.fields.some((field) => field.id === templateForm.titleField)) {
        templateForm.titleField = templateForm.fields[0]?.id || ''
      }
    }

    const loadAll = async () => {
      loading.value = true
      errorText.value = ''
      try {
        const [templatesRes, requirementsRes] = await Promise.all([
          invoke('listTemplates', {}),
          invoke('listRequirements', {})
        ])
        templates.value = Array.isArray(templatesRes?.templates) && templatesRes.templates.length
          ? templatesRes.templates
          : [createLocalDefaultTemplate()]
        requirements.value = Array.isArray(requirementsRes?.requirements) ? requirementsRes.requirements : []
        const selectedId = toSafeString(activeTemplateFilter.value)
        if (selectedId !== 'all' && !templatesById.value.has(selectedId)) {
          activeTemplateFilter.value = 'all'
        }
        statusText.value = `模板 ${templates.value.length} · 资源实例 ${requirements.value.length}`
      } catch (error) {
        errorText.value = error?.message || String(error)
        statusText.value = '刷新失败'
      } finally {
        loading.value = false
      }
    }

    const openNewRequirementEditor = (templateId) => {
      requirementForm.id = ''
      applyRequirementTemplate(templateId || activeTemplate.value?.id || fallbackTemplate.value?.id, {}, false)
      requirementEditorVisible.value = true
      statusText.value = '新建资源实例'
    }

    const openEditRequirementEditor = (item) => {
      requirementForm.id = String(item?.id || '')
      applyRequirementTemplate(item?.templateId || fallbackTemplate.value?.id, cloneValue(item?.values, {}), false)
      requirementEditorVisible.value = true
      statusText.value = `编辑资源实例: ${item?.title || item?.id || '-'}`
    }

    const saveRequirement = async () => {
      const template = requirementTemplate.value
      if (!template?.id) {
        errorText.value = '请先选择模板'
        return
      }
      savingRequirement.value = true
      errorText.value = ''
      try {
        const payload = {
          id: requirementForm.id || undefined,
          templateId: template.id,
          values: cloneValue(requirementValues, {})
        }
        const res = await invoke('saveRequirement', payload)
        setOutput(res)
        requirementEditorVisible.value = false
        statusText.value = payload.id ? '资源实例已更新' : '资源实例已创建'
        await loadAll()
        activeTemplateFilter.value = template.id
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        savingRequirement.value = false
      }
    }

    const removeRequirement = async (item) => {
      const requirementId = toSafeString(item?.id)
      if (!requirementId) return
      if (!window.confirm(`确认删除资源实例 ${item?.title || requirementId} ?`)) return
      busyRequirementId.value = requirementId
      errorText.value = ''
      try {
        const res = await invoke('deleteRequirement', { requirementId })
        setOutput(res)
        statusText.value = '资源实例已删除'
        await loadAll()
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        busyRequirementId.value = ''
      }
    }

    const openNewTemplateEditor = (sourceTemplate) => {
      const seed = sourceTemplate || activeTemplate.value || fallbackTemplate.value || createLocalDefaultTemplate()
      const nextDraft = cloneValue(seed, createLocalDefaultTemplate())
      nextDraft.id = ''
      nextDraft.name = seed?.name ? `${seed.name} 副本` : ''
      setTemplateDraft(nextDraft)
      templateEditorVisible.value = true
      statusText.value = '新建模板'
    }

    const openEditTemplateEditor = (template) => {
      setTemplateDraft(template)
      templateEditorVisible.value = true
      statusText.value = `编辑模板: ${template?.name || '-'}`
    }

    const addTemplateField = () => {
      templateForm.fields.push(createFieldDraft(templateForm.fields.length))
      if (!templateForm.titleField) {
        templateForm.titleField = templateForm.fields[0]?.id || ''
      }
    }

    const removeTemplateField = (index) => {
      if (templateForm.fields.length <= 1) return
      const removed = templateForm.fields.splice(index, 1)[0] || null
      if (removed?.id && templateForm.titleField === removed.id) {
        templateForm.titleField = templateForm.fields[0]?.id || ''
      }
    }

    const moveTemplateField = (index, delta) => {
      const targetIndex = index + delta
      if (targetIndex < 0 || targetIndex >= templateForm.fields.length) return
      const next = templateForm.fields.splice(index, 1)[0]
      templateForm.fields.splice(targetIndex, 0, next)
    }

    const saveTemplate = async () => {
      savingTemplate.value = true
      errorText.value = ''
      try {
        const fields = templateForm.fields.map((field, index) => {
          const label = toSafeString(field.label) || `字段 ${index + 1}`
          return {
            id: toSafeString(field.id) || slugify(label, `field-${index + 1}`),
            label,
            description: toSafeString(field.description),
            type: normalizeFieldType(field.type),
            required: Boolean(field.required),
            placeholder: toSafeString(field.placeholder),
            pickerMode: normalizeFieldType(field.type) === 'path'
              ? (toSafeString(field.pickerMode || 'folder').toLowerCase() === 'file' ? 'file' : 'folder')
              : '',
            options: normalizeFieldType(field.type) === 'select' ? parseOptionsText(field.optionsText) : [],
            showInCard: field.showInCard !== false
          }
        })
        const payload = {
          id: templateForm.id || undefined,
          name: toSafeString(templateForm.name),
          description: toSafeString(templateForm.description),
          titleField: toSafeString(templateForm.titleField),
          fields
        }
        const res = await invoke('saveTemplate', payload)
        setOutput(res)
        templateEditorVisible.value = false
        statusText.value = payload.id ? '模板已更新' : '模板已创建'
        await loadAll()
        const savedTemplateId = toSafeString(res?.template?.id || payload.id)
        if (savedTemplateId) {
          activeTemplateFilter.value = savedTemplateId
        }
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        savingTemplate.value = false
      }
    }

    const removeTemplate = async (template) => {
      const templateId = toSafeString(template?.id)
      if (!templateId) return
      if (!window.confirm(`确认删除模板 ${template?.name || templateId} ?`)) return
      busyTemplateId.value = templateId
      errorText.value = ''
      try {
        const res = await invoke('deleteTemplate', { templateId })
        setOutput(res)
        statusText.value = '模板已删除'
        if (activeTemplateFilter.value === templateId) {
          activeTemplateFilter.value = 'all'
        }
        await loadAll()
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        busyTemplateId.value = ''
      }
    }

    const toggleFieldInfo = (key) => {
      fieldInfoVisibleByKey.value = {
        ...fieldInfoVisibleByKey.value,
        [key]: !fieldInfoVisibleByKey.value[key]
      }
    }

    const choosePathForField = async (fieldId, pickerMode = 'folder') => {
      const dialog = window.electron?.dialog
      if (!dialog?.showOpenDialog) {
        errorText.value = '当前环境不支持选择路径'
        return
      }
      try {
        const properties = pickerMode === 'file' ? ['openFile'] : ['openDirectory', 'createDirectory']
        const result = await dialog.showOpenDialog({ properties })
        if (!result?.canceled && result?.filePaths?.length) {
          requirementValues[fieldId] = String(result.filePaths[0] || '')
        }
      } catch (error) {
        errorText.value = error?.message || String(error)
      }
    }

    const openPath = async (targetPath) => {
      const pathValue = toSafeString(targetPath)
      if (!pathValue) return
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        errorText.value = '当前环境不支持打开路径'
        return
      }
      const result = await ipc.invoke('shell:openPath', pathValue)
      if (typeof result === 'string' && result) {
        errorText.value = `打开失败: ${result}`
      }
    }

    const syncEstimateForm = (item) => {
      const estimateConfig = item?.estimateConfig || {}
      const requirementFile = toSafeString(estimateConfig.lastRequirementFile || item?.requirementPath || '')
      const projectPath = toSafeString(estimateConfig.lastProjectPath || item?.remotePath || item?.uiPath || '')
      estimateForm.requirementFile = requirementFile
      estimateForm.projectPath = projectPath
      estimateForm.projectName = toSafeString(estimateConfig.lastProjectName || derivePathName(projectPath, item?.title || item?.name || item?.id || 'project'))
      estimateForm.branch = toSafeString(estimateConfig.lastBranch)
      estimateForm.scope = normalizeEstimateScope(estimateConfig.lastScope || 'frontend')
      estimateForm.outputFormats = normalizeEstimateFormats(estimateConfig.lastOutputFormats || ['markdown', 'xlsx'])
      estimateForm.owner = toSafeString(estimateConfig.owner)
      estimateForm.outputDir = toSafeString(estimateConfig.lastOutputDir || buildEstimateOutputDir(requirementFile, projectPath))
    }

    const openEstimateEditor = (item) => {
      estimateRequirement.value = item || null
      syncEstimateForm(item || null)
      estimateVisible.value = true
      statusText.value = `需求评估: ${item?.title || item?.name || item?.id || '-'}`
    }

    const chooseEstimatePath = async (key, properties, defaultPath = '') => {
      const dialog = window.electron?.dialog
      if (!dialog?.showOpenDialog) {
        errorText.value = '当前环境不支持选择路径'
        return
      }
      try {
        const result = await dialog.showOpenDialog({
          properties,
          defaultPath: defaultPath || undefined
        })
        if (result?.canceled || !result?.filePaths?.length) return
        estimateForm[key] = String(result.filePaths[0] || '')
        if (key === 'projectPath' && !toSafeString(estimateForm.projectName)) {
          estimateForm.projectName = derivePathName(estimateForm.projectPath, estimateRequirement.value?.title || 'project')
        }
        if ((key === 'requirementFile' || key === 'projectPath')
          && (!toSafeString(estimateForm.outputDir) || estimateForm.outputDir.includes('/artifacts/estimate/'))) {
          estimateForm.outputDir = buildEstimateOutputDir(estimateForm.requirementFile, estimateForm.projectPath)
        }
      } catch (error) {
        errorText.value = error?.message || String(error)
      }
    }

    const createEstimateTaskDraft = (item, templateId) => {
      const requirementFile = toSafeString(estimateForm.requirementFile)
      const projectPath = toSafeString(estimateForm.projectPath)
      const projectName = toSafeString(estimateForm.projectName || derivePathName(projectPath, item?.title || item?.name || item?.id || 'project'))
      const branch = toSafeString(estimateForm.branch)
      const outputDir = toSafeString(estimateForm.outputDir || buildEstimateOutputDir(requirementFile, projectPath))
      if (!requirementFile) throw new Error('请选择需求文件')
      if (!projectPath) throw new Error('请选择项目路径')
      if (!projectName) throw new Error('请输入项目名称')
      if (!branch) throw new Error('请输入目标分支')
      const selectedFormats = Array.isArray(estimateForm.outputFormats) ? estimateForm.outputFormats.slice() : []
      if (!selectedFormats.length) throw new Error('请至少选择一种输出格式')
      const outputFormats = normalizeEstimateFormats(selectedFormats)
      if (!outputDir) throw new Error('请选择输出目录')

      const artifacts = buildEstimateArtifacts(outputDir, outputFormats)
      const markdownArtifact = artifacts.find((artifact) => artifact.type === 'markdown')
      const xlsxArtifact = artifacts.find((artifact) => artifact.type === 'xlsx')
      const scope = normalizeEstimateScope(estimateForm.scope)
      return {
        idempotencyKey: [
          'requirement-estimate',
          toSafeString(item?.id),
          sanitizeEstimateToken(projectName, 'project'),
          sanitizeEstimateToken(branch, 'branch'),
          scope,
          sanitizeEstimateToken(derivePathName(requirementFile, 'requirement'), 'requirement')
        ].join(':'),
        values: {
          requirementId: toSafeString(item?.id),
          requirementName: toSafeString(item?.title || item?.name || item?.id),
          requirementFile,
          projectName,
          projectPath,
          branch,
          scope,
          scopeLabel: estimateScopeLabel(scope),
          owner: toSafeString(estimateForm.owner),
          outputDir,
          markdownOutput: markdownArtifact?.path || '',
          xlsxOutput: xlsxArtifact?.path || ''
        },
        estimateConfig: {
          templateId: toSafeString(templateId) || REQUIREMENT_ESTIMATE_TEMPLATE_ID,
          lastRequirementFile: requirementFile,
          lastProjectName: projectName,
          lastProjectPath: projectPath,
          lastBranch: branch,
          lastScope: scope,
          lastOutputFormats: outputFormats,
          lastOutputDir: outputDir,
          owner: toSafeString(estimateForm.owner)
        },
        artifacts
      }
    }

    const submitEstimate = async () => {
      const item = estimateRequirement.value
      if (!item) {
        errorText.value = '未选择资源实例'
        return
      }
      savingEstimate.value = true
      busyEstimateId.value = toSafeString(item.id)
      errorText.value = ''
      try {
        let executionTemplateId = REQUIREMENT_ESTIMATE_TEMPLATE_ID
        try {
          const templateRes = await invokeExecutionHub('listTemplates', { includeDisabled: true })
          executionTemplateId = pickAvailableEstimateTemplateId(templateRes?.data)
        } catch {
          executionTemplateId = REQUIREMENT_ESTIMATE_TEMPLATE_ID
        }
        const prepared = createEstimateTaskDraft(item, executionTemplateId)
        await window.electron?.ipcRenderer?.invoke?.('fs:mkdirp', prepared.estimateConfig.lastOutputDir)
        const taskRes = await invokeExecutionHub('createTaskFromTemplate', {
          templateId: executionTemplateId,
          values: prepared.values,
          idempotencyKey: prepared.idempotencyKey
        })
        if (!taskRes?.success || !taskRes?.data?.id) {
          throw new Error(taskRes?.message || '创建评估任务失败')
        }
        const saveRes = await invoke('saveRequirement', {
          id: item.id,
          templateId: item.templateId,
          values: cloneValue(item.values, {}),
          estimateConfig: prepared.estimateConfig,
          estimateArtifacts: prepared.artifacts.map((artifact) => ({
            ...artifact,
            taskId: taskRes.data.id
          }))
        })
        setOutput({
          task: taskRes.data,
          requirement: saveRes?.requirement || null
        })
        estimateVisible.value = false
        statusText.value = '需求评估任务已创建'
        await loadAll()
        window.location.hash = '#/execution-hub'
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        savingEstimate.value = false
        busyEstimateId.value = ''
      }
    }

    const refreshEstimate = async (item, notify = false) => {
      const requirementId = toSafeString(item?.id)
      if (!requirementId) return
      busyEstimateId.value = requirementId
      errorText.value = ''
      try {
        const res = await invoke('refreshEstimate', {
          requirementId,
          outputDir: item?.estimateConfig?.lastOutputDir
        })
        setOutput(res)
        statusText.value = notify ? '评估结果已刷新' : statusText.value
        await loadAll()
      } catch (error) {
        errorText.value = error?.message || String(error)
      } finally {
        busyEstimateId.value = ''
      }
    }

    const openEstimateArtifact = async (artifactPath) => {
      await openPath(artifactPath)
    }

    let offHubEvent = null

    const isActionMenuOpen = (key) => actionMenuState.key === String(key || '').trim()

    const openActionMenu = (key, event, minWidth = 196) => {
      const normalizedKey = String(key || '').trim()
      const trigger = event?.currentTarget
      if (!normalizedKey || !trigger?.getBoundingClientRect) return
      const rect = trigger.getBoundingClientRect()
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1280
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 800
      const estimatedMenuHeight = 210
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

    const toggleActionMenu = (key, event, minWidth = 196) => {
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
      if (target?.closest?.('.dense-action-menu-dropdown')) return
      if (target?.closest?.('.dense-action-menu-trigger')) return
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
      setTemplateDraft(createLocalDefaultTemplate())
      void loadAll()

      const on = window.electron?.ipcRenderer?.on
      if (typeof on === 'function') {
        const disposer = on('execution-hub:event', (event = {}) => {
          const task = event?.task || {}
          const metadata = task?.metadata && typeof task.metadata === 'object' ? task.metadata : {}
          if (toSafeString(metadata.taskKind) !== 'requirement-estimate') return
          const requirementId = toSafeString(metadata.requirementId)
          if (!requirementId || toSafeString(task?.status) !== 'succeeded') return
          const target = (requirements.value || []).find((item) => toSafeString(item?.id) === requirementId)
          if (!target) return
          void refreshEstimate(target, false)
        })
        offHubEvent = typeof disposer === 'function' ? disposer : null
      }
    })

    Vue.onBeforeUnmount(() => {
      document.removeEventListener('pointerdown', handleGlobalPointerDown, true)
      document.removeEventListener('keydown', handleGlobalEscape)
      window.removeEventListener('resize', handleGlobalViewportShift)
      window.removeEventListener('scroll', handleGlobalViewportShift, true)
      if (typeof offHubEvent === 'function') {
        offHubEvent()
        offHubEvent = null
      }
    })

    const renderActionMenuItem = (label, onClick, options = {}) => Vue.h('button', {
      class: ['dense-menu-item', options?.danger ? 'danger' : '', options?.accent ? 'accent' : ''].filter(Boolean),
      type: 'button',
      disabled: options?.disabled === true,
      onClick
    }, label)

    const renderActionMenu = (key, title, meta, sections = []) => {
      if (!isActionMenuOpen(key)) return null
      const contentSections = (Array.isArray(sections) ? sections : [])
        .map((section) => (Array.isArray(section) ? section.filter(Boolean) : []))
        .filter((section) => section.length)
      return renderModalInBody(Vue.h('div', {
        class: 'dense-action-menu-dropdown',
        style: {
          top: `${actionMenuState.top}px`,
          left: `${actionMenuState.left}px`,
          minWidth: `${actionMenuState.minWidth}px`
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

    const renderTextInput = (value, onInput, placeholder = '', className = '', type = 'text') => Vue.h('input', {
      class: ['input', className],
      type,
      value,
      placeholder,
      onInput: (event) => onInput(event?.target?.value ?? '')
    })

    const renderTextarea = (value, onInput, placeholder = '', rows = 3, className = '') => Vue.h('textarea', {
      class: ['textarea', className],
      value,
      rows,
      placeholder,
      onInput: (event) => onInput(event?.target?.value ?? '')
    })

    const renderSelect = (value, onChange, options, className = '') => Vue.h('select', {
      class: ['select', className],
      value,
      onChange: (event) => onChange(event?.target?.value ?? '')
    }, (options || []).map((item) => Vue.h('option', {
      value: item.value
    }, item.label)))

    const renderCheckbox = (checked, onChange, label) => Vue.h('label', { class: 'checkbox' }, [
      Vue.h('input', {
        type: 'checkbox',
        checked: Boolean(checked),
        onChange: (event) => onChange(Boolean(event?.target?.checked))
      }),
      Vue.h('span', {}, label)
    ])

    const renderRequirementField = (field) => {
      const fieldId = String(field?.id || '')
      const infoKey = `editor:${fieldId}`
      const open = Boolean(fieldInfoVisibleByKey.value[infoKey])
      const type = normalizeFieldType(field?.type)
      const value = requirementValues[fieldId]
      const titleRow = Vue.h('div', { class: 'field-title-row' }, [
        Vue.h('label', { class: 'field-label' }, [
          field?.label || fieldId,
          field?.required ? Vue.h('span', { class: 'required-mark' }, '*') : null
        ]),
        field?.description
          ? renderInfoButton(open, () => toggleFieldInfo(infoKey), open ? '收起字段说明' : '查看字段说明')
          : null
      ])

      const infoPanel = open
        ? Vue.h('div', { class: 'field-help' }, field.description)
        : null

      let inputNode = null
      if (type === 'textarea') {
        inputNode = renderTextarea(value, (nextValue) => {
          requirementValues[fieldId] = nextValue
        }, field?.placeholder || '')
      } else if (type === 'select') {
        const options = [{ value: '', label: '请选择' }].concat((field?.options || []).map((option) => ({
          value: option,
          label: option
        })))
        inputNode = renderSelect(value, (nextValue) => {
          requirementValues[fieldId] = nextValue
        }, options)
      } else if (type === 'checkbox') {
        inputNode = renderCheckbox(Boolean(value), (nextValue) => {
          requirementValues[fieldId] = nextValue
        }, field?.placeholder || '已确认')
      } else if (type === 'path') {
        const pickerLabel = field?.pickerMode === 'file' ? '选择文件' : '选择文件夹'
        inputNode = Vue.h('div', { class: 'path-input' }, [
          renderTextInput(value, (nextValue) => {
            requirementValues[fieldId] = nextValue
          }, field?.placeholder || ''),
          Vue.h('button', {
            class: 'btn',
            type: 'button',
            onClick: () => { void choosePathForField(fieldId, field?.pickerMode || 'folder') }
          }, pickerLabel),
          hasFieldValue(field, value)
            ? Vue.h('button', {
              class: 'btn subtle',
              type: 'button',
              onClick: () => { void openPath(value) }
            }, '打开')
            : null
        ])
      } else {
        const inputType = type === 'date' ? 'date' : 'text'
        inputNode = renderTextInput(value, (nextValue) => {
          requirementValues[fieldId] = nextValue
        }, field?.placeholder || '', '', inputType)
      }

      return Vue.h('div', { class: 'field full' }, [
        titleRow,
        infoPanel,
        inputNode
      ])
    }

    const renderRequirementEditor = () => {
      if (!requirementEditorVisible.value) return null
      const template = requirementTemplate.value
      return renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) {
            requirementEditorVisible.value = false
          }
        }
      }, [
        Vue.h('section', {
          class: 'modal-card modal-card--wide',
          onClick: (event) => { event.stopPropagation() }
        }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'modal-title-group' }, [
              Vue.h('div', { class: 'panel-title' }, requirementForm.id ? '编辑资源实例' : '新增资源实例'),
              Vue.h('div', { class: 'modal-subtitle' }, '按模板录入任务所需资源，供后续执行直接引用。')
            ]),
            Vue.h('button', { class: 'btn', type: 'button', onClick: () => { requirementEditorVisible.value = false } }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body modal-body--stack' }, [
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', { class: 'field-label' }, '资源模板'),
                renderSelect(requirementForm.templateId, (nextValue) => {
                  applyRequirementTemplate(nextValue, {}, true)
                }, (templateCards.value || []).map((item) => ({
                  value: item.id,
                  label: item.name
                })))
              ])
            ]),
            template?.description
              ? Vue.h('div', { class: 'template-hint' }, template.description)
              : null,
            Vue.h('div', { class: 'field-grid' }, (template?.fields || []).map((field) => renderRequirementField(field)))
          ]),
          Vue.h('div', { class: 'modal-foot row-actions' }, [
            Vue.h('button', {
              class: 'btn primary',
              type: 'button',
              disabled: savingRequirement.value,
              onClick: saveRequirement
            }, savingRequirement.value ? '保存中...' : (requirementForm.id ? '更新资源实例' : '保存资源实例')),
            Vue.h('button', { class: 'btn', type: 'button', onClick: () => { requirementEditorVisible.value = false } }, '取消')
          ])
        ])
      ]))
    }

    const renderTemplateFieldEditor = (field, index) => {
      const type = normalizeFieldType(field?.type)
      return Vue.h('div', { class: 'field-card' }, [
        Vue.h('div', { class: 'field-card-head' }, [
          Vue.h('div', { class: 'field-card-title' }, [
            Vue.h('span', { class: 'field-card-index' }, `字段 ${index + 1}`),
            templateForm.titleField === field.id ? Vue.h('span', { class: 'pill pill--accent' }, '标题字段') : null
          ]),
          Vue.h('div', { class: 'row-actions' }, [
            Vue.h('button', { class: 'btn mini', type: 'button', disabled: index === 0, onClick: () => moveTemplateField(index, -1) }, '上移'),
            Vue.h('button', { class: 'btn mini', type: 'button', disabled: index === templateForm.fields.length - 1, onClick: () => moveTemplateField(index, 1) }, '下移'),
            Vue.h('button', { class: 'btn mini danger', type: 'button', disabled: templateForm.fields.length <= 1, onClick: () => removeTemplateField(index) }, '删除')
          ])
        ]),
        Vue.h('div', { class: 'field-grid' }, [
          Vue.h('div', { class: 'field' }, [
            Vue.h('label', { class: 'field-label' }, '字段名称'),
            renderTextInput(field.label, (nextValue) => {
              field.label = nextValue
              if (!toSafeString(field.id)) {
                field.id = slugify(nextValue, `field-${index + 1}`)
              }
            }, '例如：需求地址')
          ]),
          Vue.h('div', { class: 'field' }, [
            Vue.h('label', { class: 'field-label' }, '字段 ID'),
            renderTextInput(field.id, (nextValue) => {
              field.id = slugify(nextValue, `field-${index + 1}`)
            }, '例如：requirementPath')
          ]),
          Vue.h('div', { class: 'field' }, [
            Vue.h('label', { class: 'field-label' }, '字段类型'),
            renderSelect(type, (nextValue) => {
              field.type = nextValue
              if (nextValue !== 'path') field.pickerMode = ''
              if (nextValue !== 'select') field.optionsText = ''
            }, FIELD_TYPE_OPTIONS)
          ]),
          Vue.h('div', { class: 'field full' }, [
            Vue.h('label', { class: 'field-label' }, '字段说明'),
            renderTextarea(field.description, (nextValue) => {
              field.description = nextValue
            }, '告诉 UI 这个资源是做什么的', 2)
          ]),
          Vue.h('div', { class: 'field' }, [
            Vue.h('label', { class: 'field-label' }, '占位文案'),
            renderTextInput(field.placeholder, (nextValue) => {
              field.placeholder = nextValue
            }, '输入或选择这个资源')
          ]),
          type === 'path'
            ? Vue.h('div', { class: 'field' }, [
              Vue.h('label', { class: 'field-label' }, '选择方式'),
              renderSelect(field.pickerMode || 'folder', (nextValue) => {
                field.pickerMode = nextValue
              }, PICKER_MODE_OPTIONS)
            ])
            : Vue.h('div', { class: 'field' }, [
              renderCheckbox(field.required, (nextValue) => { field.required = nextValue }, '必填字段'),
              renderCheckbox(field.showInCard, (nextValue) => { field.showInCard = nextValue }, '展示在列表摘要')
            ]),
          type === 'select'
            ? Vue.h('div', { class: 'field full' }, [
              Vue.h('label', { class: 'field-label' }, '下拉选项'),
              renderTextarea(field.optionsText, (nextValue) => {
                field.optionsText = nextValue
              }, '每行一个选项，或用逗号分隔', 3)
            ])
            : null,
          type === 'path'
            ? Vue.h('div', { class: 'field full field-check-row' }, [
              renderCheckbox(field.required, (nextValue) => { field.required = nextValue }, '必填字段'),
              renderCheckbox(field.showInCard, (nextValue) => { field.showInCard = nextValue }, '展示在列表摘要')
            ])
            : null,
          Vue.h('div', { class: 'field full field-check-row' }, [
            renderCheckbox(templateForm.titleField === field.id, (nextValue) => {
              templateForm.titleField = nextValue ? field.id : (templateForm.fields[0]?.id || '')
            }, '用作资源标题')
          ])
        ])
      ])
    }

    const renderTemplateEditor = () => {
      if (!templateEditorVisible.value) return null
      return renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) {
            templateEditorVisible.value = false
          }
        }
      }, [
        Vue.h('section', {
          class: 'modal-card modal-card--xwide',
          onClick: (event) => { event.stopPropagation() }
        }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'modal-title-group' }, [
              Vue.h('div', { class: 'panel-title' }, templateForm.id ? '编辑模板' : '新增模板'),
              Vue.h('div', { class: 'modal-subtitle' }, '用简单字段编排定义资源输入项和列表展示内容。')
            ]),
            Vue.h('button', { class: 'btn', type: 'button', onClick: () => { templateEditorVisible.value = false } }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body modal-body--stack' }, [
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', { class: 'field-label' }, '模板名称'),
                renderTextInput(templateForm.name, (nextValue) => { templateForm.name = nextValue }, '例如：前端执行模板')
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', { class: 'field-label' }, '标题字段'),
                renderSelect(templateForm.titleField || (templateForm.fields[0]?.id || ''), (nextValue) => {
                  templateForm.titleField = nextValue
                }, (templateForm.fields || []).map((field) => ({
                  value: field.id,
                  label: field.label || field.id
                })))
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', { class: 'field-label' }, '模板说明'),
                renderTextarea(templateForm.description, (nextValue) => { templateForm.description = nextValue }, '说明这类任务需要哪些资源以及为什么需要', 3)
              ])
            ]),
            Vue.h('div', { class: 'section-head' }, [
              Vue.h('div', { class: 'panel-title' }, `表单项 (${templateForm.fields.length})`),
              Vue.h('button', { class: 'btn primary', type: 'button', onClick: addTemplateField }, '新增字段')
            ]),
            Vue.h('div', { class: 'field-card-list' }, templateForm.fields.map((field, index) => renderTemplateFieldEditor(field, index)))
          ]),
          Vue.h('div', { class: 'modal-foot row-actions' }, [
            Vue.h('button', {
              class: 'btn primary',
              type: 'button',
              disabled: savingTemplate.value,
              onClick: saveTemplate
            }, savingTemplate.value ? '保存中...' : (templateForm.id ? '更新模板' : '保存模板')),
            Vue.h('button', { class: 'btn', type: 'button', onClick: () => { templateEditorVisible.value = false } }, '取消')
          ])
        ])
      ]))
    }

    const renderTemplateCard = (template) => {
      const templateId = toSafeString(template?.id)
      const active = activeTemplateFilter.value === templateId
      return Vue.h('article', {
        class: ['template-card', active ? 'active' : ''],
        onClick: () => {
          activeTemplateFilter.value = active ? 'all' : templateId
        }
      }, [
        Vue.h('div', { class: 'template-card-head' }, [
          Vue.h('div', { class: 'template-card-title' }, [
            Vue.h('strong', {}, template?.name || templateId),
            template?.isDefault ? Vue.h('span', { class: 'pill' }, '默认') : null
          ]),
          Vue.h('span', { class: 'template-meta' }, `${template?.usageCount || 0} 条`)
        ]),
        template?.description
          ? Vue.h('div', { class: 'template-desc' }, template.description)
          : Vue.h('div', { class: 'template-desc muted' }, '未填写模板说明'),
        Vue.h('div', { class: 'template-meta-row' }, [
          Vue.h('span', {}, `${template?.fieldCount || template?.fields?.length || 0} 个字段`),
          Vue.h('span', {}, `标题：${template?.titleField || '-'}`)
        ]),
        Vue.h('div', { class: 'row-actions template-actions' }, [
          Vue.h('button', {
            class: 'btn mini primary',
            type: 'button',
            onClick: (event) => {
              event.stopPropagation()
              openNewRequirementEditor(templateId)
            }
          }, '新建资源'),
          Vue.h('button', {
            class: 'btn mini',
            type: 'button',
            onClick: (event) => {
              event.stopPropagation()
              openEditTemplateEditor(template)
            }
          }, '编辑模板'),
          Vue.h('button', {
            class: 'btn mini',
            type: 'button',
            onClick: (event) => {
              event.stopPropagation()
              openNewTemplateEditor(template)
            }
          }, '复制'),
          !template?.isDefault
            ? Vue.h('button', {
              class: 'btn mini danger',
              type: 'button',
              disabled: busyTemplateId.value === templateId,
              onClick: (event) => {
                event.stopPropagation()
                void removeTemplate(template)
              }
            }, '删除')
            : null
        ])
      ])
    }

    const renderEstimateEditor = () => {
      if (!estimateVisible.value || !estimateRequirement.value) return null
      const item = estimateRequirement.value
      return renderModalInBody(Vue.h('div', {
        class: 'modal-overlay',
        onClick: (event) => {
          if (event?.target === event?.currentTarget) {
            estimateVisible.value = false
          }
        }
      }, [
        Vue.h('section', {
          class: 'modal-card modal-card--wide',
          onClick: (event) => { event.stopPropagation() }
        }, [
          Vue.h('div', { class: 'modal-head' }, [
            Vue.h('div', { class: 'modal-title-group' }, [
              Vue.h('div', { class: 'panel-title' }, '需求评估'),
              Vue.h('div', { class: 'modal-subtitle' }, `Execution Hub 将基于资源实例 ${item?.title || item?.name || item?.id || '-'} 创建评估任务。`)
            ]),
            Vue.h('button', { class: 'btn', type: 'button', onClick: () => { estimateVisible.value = false } }, '关闭')
          ]),
          Vue.h('div', { class: 'modal-body modal-body--stack' }, [
            Vue.h('div', { class: 'template-hint' }, '默认调用 Execution Hub 模板「功能点分析」（feature-point-analysis-v1）；若不可用会回退到 requirement-estimate-v1。产物默认写入需求目录下的 artifacts/estimate。'),
            Vue.h('div', { class: 'field-grid' }, [
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', { class: 'field-label' }, '需求文件'),
                Vue.h('div', { class: 'path-input' }, [
                  renderTextInput(estimateForm.requirementFile, (nextValue) => { estimateForm.requirementFile = nextValue }, '选择需求文件或目录'),
                  Vue.h('button', {
                    class: 'btn',
                    type: 'button',
                    onClick: () => { void chooseEstimatePath('requirementFile', ['openFile', 'openDirectory'], estimateForm.requirementFile || item?.requirementPath || '') }
                  }, '选择'),
                  hasFieldValue({ type: 'path' }, estimateForm.requirementFile)
                    ? Vue.h('button', {
                      class: 'btn subtle',
                      type: 'button',
                      onClick: () => { void openPath(estimateForm.requirementFile) }
                    }, '打开')
                    : null
                ])
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', { class: 'field-label' }, '项目路径'),
                Vue.h('div', { class: 'path-input' }, [
                  renderTextInput(estimateForm.projectPath, (nextValue) => {
                    estimateForm.projectPath = nextValue
                    if (!toSafeString(estimateForm.projectName)) {
                      estimateForm.projectName = derivePathName(nextValue, item?.title || 'project')
                    }
                  }, '选择项目目录'),
                  Vue.h('button', {
                    class: 'btn',
                    type: 'button',
                    onClick: () => { void chooseEstimatePath('projectPath', ['openDirectory', 'createDirectory'], estimateForm.projectPath || item?.remotePath || item?.uiPath || '') }
                  }, '选择'),
                  hasFieldValue({ type: 'path' }, estimateForm.projectPath)
                    ? Vue.h('button', {
                      class: 'btn subtle',
                      type: 'button',
                      onClick: () => { void openPath(estimateForm.projectPath) }
                    }, '打开')
                    : null
                ])
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', { class: 'field-label' }, '项目名称'),
                renderTextInput(estimateForm.projectName, (nextValue) => { estimateForm.projectName = nextValue }, '默认取项目目录名')
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', { class: 'field-label' }, '目标分支'),
                renderTextInput(estimateForm.branch, (nextValue) => { estimateForm.branch = nextValue }, '例如: feature/demo')
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', { class: 'field-label' }, '评估范围'),
                renderSelect(estimateForm.scope, (nextValue) => { estimateForm.scope = normalizeEstimateScope(nextValue) }, ESTIMATE_SCOPE_OPTIONS)
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', { class: 'field-label' }, '输出格式'),
                Vue.h('div', { class: 'field-check-row' }, ESTIMATE_FORMAT_OPTIONS.map((option) => renderCheckbox(
                  estimateForm.outputFormats.includes(option.value),
                  (checked) => {
                    const current = new Set(normalizeEstimateFormats(estimateForm.outputFormats))
                    if (checked) current.add(option.value)
                    else current.delete(option.value)
                    estimateForm.outputFormats = Array.from(current)
                  },
                  option.label
                )))
              ]),
              Vue.h('div', { class: 'field' }, [
                Vue.h('label', { class: 'field-label' }, '负责人'),
                renderTextInput(estimateForm.owner, (nextValue) => { estimateForm.owner = nextValue }, '可选')
              ]),
              Vue.h('div', { class: 'field full' }, [
                Vue.h('label', { class: 'field-label' }, '输出目录'),
                Vue.h('div', { class: 'path-input' }, [
                  renderTextInput(estimateForm.outputDir, (nextValue) => { estimateForm.outputDir = nextValue }, '选择输出目录'),
                  Vue.h('button', {
                    class: 'btn',
                    type: 'button',
                    onClick: () => { void chooseEstimatePath('outputDir', ['openDirectory', 'createDirectory'], estimateForm.outputDir || buildEstimateOutputDir(estimateForm.requirementFile, estimateForm.projectPath)) }
                  }, '选择'),
                  hasFieldValue({ type: 'path' }, estimateForm.outputDir)
                    ? Vue.h('button', {
                      class: 'btn subtle',
                      type: 'button',
                      onClick: () => { void openPath(estimateForm.outputDir) }
                    }, '打开')
                    : null
                ])
              ])
            ])
          ]),
          Vue.h('div', { class: 'modal-foot row-actions' }, [
            Vue.h('button', {
              class: 'btn primary',
              type: 'button',
              disabled: savingEstimate.value,
              onClick: submitEstimate
            }, savingEstimate.value ? '创建中...' : '开始评估'),
            Vue.h('button', { class: 'btn', type: 'button', onClick: () => { estimateVisible.value = false } }, '取消')
          ])
        ])
      ]))
    }

    const renderRequirementSummary = (item) => {
      const visibleFields = (item?.displayFields || [])
        .filter((field) => hasFieldValue(field, field?.value))
        .slice(0, 3)
      const estimateConfig = item?.estimateConfig || null
      const artifacts = Array.isArray(item?.estimateArtifacts) ? item?.estimateArtifacts : []
      const fieldSummary = visibleFields.map((field) => {
        const type = normalizeFieldType(field?.type)
        const rawValue = type === 'path'
          ? derivePathName(field?.value, toSafeString(field?.value) || '-')
          : (field?.type === 'checkbox' ? '已勾选' : (toSafeString(field?.value) || '-'))
        return `${field?.label || field?.id}: ${summarizeInlineText(rawValue, 24)}`
      }).join(' · ')
      const estimateSummary = summarizeInlineText([
        estimateConfig ? `范围 ${estimateScopeLabel(estimateConfig.lastScope)}` : '',
        estimateConfig?.lastProjectName ? `项目 ${estimateConfig.lastProjectName}` : '',
        estimateConfig?.lastBranch ? `分支 ${estimateConfig.lastBranch}` : '',
        artifacts.length ? `产物 ${artifacts.length} 个` : (estimateConfig ? '等待产物' : '')
      ].filter(Boolean).join(' · '), 108) || '未配置评估'

      return Vue.h('div', { class: 'dense-table-summary' }, [
        Vue.h('div', {
          class: 'dense-table-title dense-table-title--small',
          title: fieldSummary || '这个资源实例还没有可展示的摘要字段'
        }, fieldSummary || '这个资源实例还没有可展示的摘要字段'),
        Vue.h('div', { class: 'dense-table-sub', title: estimateSummary }, estimateSummary)
      ])
    }

    const renderRequirementRow = (item) => {
      const requirementId = toSafeString(item?.id)
      const fieldCount = (item?.displayFields || []).filter((field) => hasFieldValue(field, field?.value)).length
      const menuKey = `requirement:${requirementId}`
      return Vue.h('div', { class: 'dense-table-grid dense-table-row dense-table--requirements' }, [
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('strong', { class: 'dense-table-title', title: item?.title || item?.name || requirementId }, item?.title || item?.name || requirementId),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: `ID: ${requirementId || '-'} · 更新于 ${toDisplayTime(item?.updatedAt)}`
          }, `ID: ${requirementId || '-'} · 更新于 ${toDisplayTime(item?.updatedAt)}`),
          item?.description
            ? Vue.h('div', { class: 'dense-table-note', title: item.description }, summarizeInlineText(item.description, 84))
            : null
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          Vue.h('div', { class: 'dense-table-title dense-table-title--small', title: item?.templateName || '未命名模板' }, item?.templateName || '未命名模板'),
          Vue.h('div', {
            class: 'dense-table-sub',
            title: item?.templateId ? `模板 ID: ${item.templateId} · ${fieldCount} 个字段` : `${fieldCount} 个字段`
          }, item?.templateId ? `模板 ID: ${item.templateId} · ${fieldCount} 个字段` : `${fieldCount} 个字段`)
        ]),
        Vue.h('div', { class: 'dense-table-cell' }, [
          renderRequirementSummary(item)
        ]),
        Vue.h('div', { class: 'dense-table-cell dense-table-cell--actions' }, [
          Vue.h('div', { class: 'dense-action-bar' }, [
            Vue.h('button', {
              class: 'btn mini primary',
              type: 'button',
              disabled: busyEstimateId.value === requirementId,
              onClick: () => {
                closeActionMenu(menuKey)
                openEstimateEditor(item)
              }
            }, '需求评估'),
            Vue.h('button', {
              class: 'btn mini',
              type: 'button',
              onClick: () => {
                closeActionMenu(menuKey)
                openEditRequirementEditor(item)
              }
            }, '编辑'),
            Vue.h('button', {
              class: ['btn', 'mini', 'dense-action-menu-trigger', isActionMenuOpen(menuKey) ? 'active' : ''].filter(Boolean),
              type: 'button',
              'aria-expanded': isActionMenuOpen(menuKey) ? 'true' : 'false',
              onClick: (event) => toggleActionMenu(menuKey, event, 204)
            }, '更多')
          ]),
          renderActionMenu(
            menuKey,
            item?.title || item?.name || requirementId,
            item?.templateName ? `模板 ${item.templateName}` : `${fieldCount} 个字段`,
            [
              [
                renderActionMenuItem(
                  busyEstimateId.value === requirementId ? '刷新中...' : '刷新结果',
                  () => {
                    closeActionMenu(menuKey)
                    void refreshEstimate(item, true)
                  },
                  {
                    accent: true,
                    disabled: busyEstimateId.value === requirementId || !item?.estimateConfig?.lastOutputDir
                  }
                )
              ],
              [
                renderActionMenuItem('删除', () => {
                  closeActionMenu(menuKey)
                  void removeRequirement(item)
                }, {
                  danger: true,
                  disabled: busyRequirementId.value === requirementId
                })
              ]
            ]
          )
        ])
      ])
    }

    const renderStatCard = (item) => Vue.h('div', { class: 'stat-card' }, [
      Vue.h('div', { class: 'stat-label' }, String(item?.label || '-')),
      Vue.h('div', { class: 'stat-value', title: String(item?.value || '-') }, String(item?.value || '-')),
      Vue.h('div', { class: 'stat-detail', title: String(item?.detail || '') }, String(item?.detail || ''))
    ])

    return () => Vue.h('div', { class: 'requirements-page' }, [
      Vue.h('div', { class: 'topbar' }, [
        Vue.h('div', { class: 'title-wrap' }, [
          Vue.h('div', { class: 'title-row' }, [
            Vue.h('h2', { class: 'title' }, '需求资源'),
            renderInfoButton(
              pageInfoVisible.value,
              () => { pageInfoVisible.value = !pageInfoVisible.value },
              pageInfoVisible.value ? '收起说明' : '查看说明'
            )
          ]),
          Vue.h('div', { class: 'title-subline' }, '用模板定义资源结构，再把每次任务需要的资源实例化给 UI。')
        ]),
        Vue.h('div', { class: 'top-actions' }, [
          Vue.h('button', { class: 'btn primary', type: 'button', onClick: () => openNewRequirementEditor() }, '新增资源'),
          Vue.h('button', { class: 'btn', type: 'button', onClick: () => openNewTemplateEditor() }, '新增模板'),
          Vue.h('button', {
            class: 'btn',
            type: 'button',
            disabled: loading.value,
            onClick: () => { void loadAll() }
          }, loading.value ? '刷新中...' : '刷新')
        ])
      ]),

      pageInfoVisible.value
        ? renderInfoPanel('页面说明', [
          '模板决定新增资源弹窗里有哪些字段，以及资源列表里展示哪些摘要内容。',
          '资源实例保存具体的地址、说明和上下文，供后续执行任务时直接引用。',
          '路径字段支持目录或文件选择；字段说明会以 info 形式展开给 UI。'
        ])
        : null,

      errorText.value ? Vue.h('div', { class: 'error-banner' }, errorText.value) : null,

      Vue.h('div', { class: 'stats-strip' }, requirementOverviewCards.value.map((item) => renderStatCard(item))),

      Vue.h('section', { class: 'panel templates-panel' }, [
        Vue.h('div', { class: 'panel-head' }, [
          Vue.h('div', { class: 'panel-title-wrap' }, [
            Vue.h('div', { class: 'panel-title' }, `资源模板 (${templateCards.value.length})`),
            Vue.h('div', { class: 'panel-note' }, '点卡片可按模板筛选资源实例')
          ]),
          activeTemplate.value
            ? Vue.h('button', {
              class: 'btn mini',
              type: 'button',
              onClick: () => { activeTemplateFilter.value = 'all' }
            }, '查看全部')
            : null
        ]),
        Vue.h('div', { class: 'template-grid' }, templateCards.value.map((template) => renderTemplateCard(template)))
      ]),

      Vue.h('section', { class: 'panel' }, [
        Vue.h('div', { class: 'panel-head' }, [
          Vue.h('div', { class: 'panel-title-wrap' }, [
            Vue.h('div', { class: 'panel-title' }, activeTemplate.value
              ? `${activeTemplate.value.name} · 资源实例 (${filteredRequirements.value.length})`
              : `资源实例 (${filteredRequirements.value.length})`),
            Vue.h('div', { class: 'panel-note' }, activeTemplate.value
              ? '当前按模板过滤，实例摘要按表格行展示'
              : '展示全部资源实例，支持全文搜索和连续行浏览')
          ]),
          Vue.h('div', { class: 'toolbar-row' }, [
            renderTextInput(searchText.value, (nextValue) => { searchText.value = nextValue }, '搜索标题 / 模板 / 资源内容', 'search-input')
          ])
        ]),
        (filteredRequirements.value || []).length
          ? Vue.h('div', { class: 'dense-table-wrap' }, [
            Vue.h('div', { class: 'dense-table-grid dense-table-head dense-table--requirements' }, [
              Vue.h('div', { class: 'dense-table-cell' }, '资源实例'),
              Vue.h('div', { class: 'dense-table-cell' }, '模板'),
              Vue.h('div', { class: 'dense-table-cell' }, '摘要 / 评估'),
              Vue.h('div', { class: 'dense-table-cell' }, '操作')
            ]),
            Vue.h('div', { class: 'dense-table-body' }, (filteredRequirements.value || []).map((item) => renderRequirementRow(item)))
          ])
          : null,
        !(filteredRequirements.value || []).length
          ? Vue.h('div', { class: 'empty-row' }, activeTemplate.value
            ? '当前模板下还没有资源实例，先点击模板卡片里的“新建资源”。'
            : '还没有资源实例，点击顶部“新增资源”开始录入。')
          : null
      ]),

      hasOutput.value
        ? Vue.h('section', { class: 'panel output-panel' }, [
          Vue.h('div', { class: 'panel-title' }, '最近操作'),
          Vue.h('pre', { class: 'output-pre' }, outputText.value)
        ])
        : null,

      renderRequirementEditor(),
      renderTemplateEditor(),
      renderEstimateEditor(),

      Vue.h('style', {
        innerHTML: `
          .requirements-page {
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

          .requirements-page::before {
            content: '';
            position: absolute;
            top: -50%;
            left: -30%;
            width: 80%;
            height: 80%;
            background: radial-gradient(ellipse, rgba(34, 211, 238, 0.06) 0%, transparent 55%);
            pointer-events: none;
          }

          .requirements-page::after {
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
            gap: 14px;
            flex-wrap: wrap;
            padding: 12px 14px;
          }

          .title-wrap,
          .panel-title-wrap,
          .modal-title-group {
            display: grid;
            gap: 6px;
          }

          .title-wrap {
            flex: 1 1 280px;
            min-width: 0;
          }

          .title-row,
          .panel-head,
          .section-head,
          .template-card-head,
          .resource-card-head,
          .field-card-head,
          .row-actions,
          .toolbar-row,
          .top-actions {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }

          .top-actions {
            justify-content: flex-end;
            margin-left: auto;
            max-width: min(100%, 720px);
            padding: 8px 12px;
            border: 1px solid var(--line);
            border-radius: 14px;
            background: linear-gradient(160deg, rgba(14, 31, 54, 0.85), rgba(10, 22, 40, 0.8));
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
          }

          .top-actions .btn {
            flex: 0 0 auto;
            white-space: nowrap;
            word-break: keep-all;
          }

          .panel,
          .templates-panel {
            padding: 12px;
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

          .title {
            margin: 0;
            color: #f2f9ff;
            font-family: var(--font-display, "Sora", "IBM Plex Sans", system-ui, sans-serif);
            font-size: 22px;
            line-height: 1.2;
          }

          .title-subline,
          .panel-note,
          .modal-subtitle,
          .template-desc,
          .resource-meta,
          .resource-field-label,
          .template-meta,
          .template-meta-row,
          .title-subline {
            color: var(--sc-text-muted);
            font-size: 12px;
            line-height: 1.55;
          }

          .info-toggle {
            width: 34px;
            height: 34px;
            border-radius: 999px;
            border: 1px solid rgba(104, 150, 190, 0.76);
            background: rgba(12, 30, 49, 0.78);
            color: #d7ecff;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
          }

          .info-toggle:hover {
            transform: translateY(-1px);
            border-color: rgba(155, 201, 236, 0.92);
            background: rgba(18, 41, 66, 0.92);
          }

          .info-toggle.active {
            background: rgba(26, 70, 110, 0.88);
          }

          .info-toggle-icon,
          .info-toggle-icon svg {
            width: 16px;
            height: 16px;
            display: inline-flex;
          }

          .info-panel {
            border: 1px solid rgba(90, 134, 173, 0.58);
            border-radius: 12px;
            padding: 12px 14px;
            background: rgba(10, 28, 45, 0.74);
            color: #d7ecff;
          }

          .info-panel-title {
            font-size: 12px;
            font-weight: 700;
            margin-bottom: 8px;
          }

          .info-panel-list {
            margin: 0;
            padding-left: 18px;
            display: grid;
            gap: 6px;
            color: var(--sc-text-muted);
          }

          .template-grid,
          .resource-grid {
            display: grid;
            gap: 12px;
          }

          .template-grid {
            grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          }

          .resource-grid {
            display: flex;
            flex-direction: column;
            gap: 0;
            margin-top: 12px;
            border: 1px solid rgba(90, 134, 173, 0.42);
            border-radius: 16px;
            overflow: hidden;
            background: rgba(9, 23, 38, 0.68);
            box-shadow: inset 0 1px 0 rgba(190, 217, 241, 0.05);
          }

          .dense-table-wrap {
            margin-top: 12px;
            border: 1px solid rgba(92, 137, 172, 0.52);
            border-radius: 18px;
            overflow-x: auto;
            overflow-y: hidden;
            background:
              linear-gradient(180deg, rgba(6, 18, 31, 0.96), rgba(8, 22, 36, 0.9));
            box-shadow:
              inset 0 1px 0 rgba(196, 222, 242, 0.08),
              0 16px 34px rgba(2, 10, 18, 0.24);
          }

          .dense-table-grid {
            display: grid;
            align-items: stretch;
          }

          .dense-table--requirements {
            width: 100%;
            grid-template-columns: 240px 220px minmax(0, 1fr) 236px;
          }

          .dense-table-head {
            background:
              linear-gradient(180deg, rgba(8, 23, 38, 0.98), rgba(5, 16, 28, 0.98));
            border-bottom: 1px solid rgba(88, 126, 160, 0.56);
          }

          .dense-table-body .dense-table-row {
            border-top: 1px solid rgba(66, 103, 132, 0.46);
            background:
              linear-gradient(180deg, rgba(30, 78, 112, 0.98), rgba(18, 52, 80, 0.95));
            transition: background 0.18s ease;
          }

          .dense-table-body .dense-table-row:first-child {
            border-top: 0;
          }

          .dense-table-body .dense-table-row:nth-child(even) {
            background:
              linear-gradient(180deg, rgba(8, 26, 42, 0.96), rgba(6, 18, 30, 0.92));
          }

          .dense-table-body .dense-table-row:hover {
            background:
              linear-gradient(180deg, rgba(18, 49, 80, 0.98), rgba(11, 31, 52, 0.94));
          }

          .dense-table-head .dense-table-cell,
          .dense-table-row .dense-table-cell {
            min-width: 0;
            padding: 8px 10px;
            border-left: 1px solid rgba(69, 108, 138, 0.42);
            display: flex;
            flex-direction: column;
            gap: 4px;
            justify-content: center;
          }

          .dense-table-head .dense-table-cell {
            padding-top: 10px;
            padding-bottom: 10px;
            color: #c5def3;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.08em;
            text-transform: uppercase;
          }

          .dense-table-head .dense-table-cell:first-child,
          .dense-table-row .dense-table-cell:first-child {
            border-left: 0;
          }

          .dense-table-title {
            max-width: 100%;
            font-size: 13px;
            font-weight: 700;
            color: #eef7ff;
            line-height: 1.3;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .dense-table-title--small {
            font-size: 12px;
          }

          .dense-table-sub,
          .dense-table-note {
            max-width: 100%;
            font-size: 11px;
            line-height: 1.35;
            color: #a8c6dd;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .dense-table-note {
            color: #90b8d7;
          }

          .dense-table-pills {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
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

          .dense-action-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            overflow: visible;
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
            box-shadow: 0 18px 48px rgba(2, 9, 18, 0.5);
            backdrop-filter: blur(14px);
          }

          .dense-action-menu-title {
            padding: 3px 8px 0;
            color: #eff8ff;
            font-size: 12px;
            font-weight: 700;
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
          }

          .dense-menu-item:hover:not(:disabled) {
            background: linear-gradient(90deg, rgba(30, 83, 124, 0.46), rgba(17, 48, 76, 0.22));
            color: #f3faff;
          }

          .dense-menu-item.accent {
            color: #ffd9a0;
          }

          .dense-menu-item.accent:hover:not(:disabled) {
            background: linear-gradient(90deg, rgba(132, 84, 17, 0.42), rgba(79, 49, 12, 0.18));
            color: #ffedcd;
          }

          .dense-menu-item.danger {
            color: #ffb6b6;
          }

          .dense-menu-item.danger:hover:not(:disabled) {
            background: linear-gradient(90deg, rgba(133, 34, 34, 0.44), rgba(82, 18, 18, 0.18));
            color: #ffe0e0;
          }

          .dense-menu-item:disabled {
            opacity: 0.48;
            cursor: not-allowed;
          }

          .dense-table-summary {
            display: grid;
            gap: 4px;
            min-width: 0;
          }

          .dense-table-empty {
            font-size: 12px;
            line-height: 1.5;
            color: #9bb8d0;
          }

          .template-card,
          .resource-card,
          .field-card {
            border: 1px solid rgba(95, 136, 168, 0.46);
            border-radius: 16px;
            background: var(--sc-surface-soft);
            padding: 12px;
            display: grid;
            gap: 10px;
          }

          .resource-card {
            border: 0;
            border-top: 1px solid rgba(87, 125, 156, 0.34);
            border-radius: 0;
            background:
              linear-gradient(160deg, rgba(13, 31, 50, 0.84), rgba(9, 24, 40, 0.8));
            padding: 14px 16px;
            gap: 12px;
            transition: background 0.18s ease;
          }

          .resource-card:first-child {
            border-top: 0;
          }

          .resource-card:hover {
            background:
              linear-gradient(160deg, rgba(18, 43, 69, 0.92), rgba(12, 31, 49, 0.88));
          }

          .template-card {
            cursor: pointer;
            transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
          }

          .template-card:hover {
            transform: translateY(-1px);
            border-color: rgba(125, 174, 214, 0.7);
          }

          .template-card.active {
            border-color: rgba(115, 185, 255, 0.9);
            box-shadow: 0 0 0 1px rgba(63, 150, 240, 0.22);
          }

          .template-card-title,
          .field-card-title {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }

          .template-actions {
            justify-content: flex-start;
          }

          .resource-title {
            font-size: 15px;
            color: var(--sc-text-strong);
          }

          .resource-title-wrap {
            display: grid;
            gap: 6px;
            min-width: 0;
          }

          .resource-card-head {
            align-items: flex-start;
            justify-content: space-between;
          }

          .resource-meta {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }

          .pill {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            height: 24px;
            padding: 0 9px;
            border-radius: 999px;
            background: rgba(41, 93, 145, 0.3);
            border: 1px solid rgba(88, 140, 191, 0.44);
            color: #d4ebff;
            font-size: 11px;
            font-weight: 600;
          }

          .pill--accent {
            background: rgba(31, 118, 191, 0.45);
          }

          .pill--ghost {
            background: rgba(12, 30, 49, 0.45);
          }

          .pill--success {
            background: rgba(20, 104, 85, 0.38);
            border-color: rgba(76, 190, 150, 0.5);
            color: #d8fff1;
          }

          .resource-field-list {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
            gap: 8px;
          }

          .resource-field-row {
            display: grid;
            gap: 5px;
            padding: 9px 10px;
            border: 1px solid rgba(88, 126, 160, 0.3);
            border-radius: 12px;
            background: rgba(10, 27, 43, 0.58);
            min-width: 0;
          }

          .resource-field-value {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
          }

          .resource-field-text {
            color: var(--sc-text-strong);
            word-break: break-all;
            line-height: 1.55;
          }

          .estimate-panel {
            display: grid;
            gap: 10px;
            padding: 11px 12px;
            border-radius: 12px;
            border: 1px solid rgba(86, 132, 166, 0.34);
            background: rgba(9, 23, 38, 0.8);
          }

          .estimate-meta,
          .estimate-artifact-main {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }

          .estimate-artifact-list {
            display: grid;
            gap: 8px;
          }

          .estimate-artifact-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
            padding-top: 8px;
            border-top: 1px solid rgba(88, 126, 160, 0.24);
          }

          .estimate-artifact-row:first-child {
            padding-top: 0;
            border-top: 0;
          }

          .estimate-artifact-path,
          .estimate-artifact-time {
            color: var(--sc-text-muted);
            font-size: 12px;
            word-break: break-all;
          }

          .input,
          .textarea,
          .select {
            width: 100%;
            border-radius: 12px;
            border: 1px solid rgba(95, 136, 168, 0.58);
            background: rgba(7, 21, 36, 0.78);
            color: var(--sc-text-strong);
            padding: 10px 12px;
            box-sizing: border-box;
            font: inherit;
          }

          .textarea {
            resize: vertical;
            min-height: 88px;
          }

          .search-input {
            min-width: 260px;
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

          .field-grid {
            display: grid;
            gap: 12px;
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .field,
          .field.full {
            display: grid;
            gap: 6px;
          }

          .field.full {
            grid-column: 1 / -1;
          }

          .field-label {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: #dcefff;
            font-size: 13px;
            font-weight: 600;
          }

          .field-title-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
          }

          .required-mark {
            color: #ffb7b7;
          }

          .field-help,
          .template-hint,
          .empty-inline {
            border-radius: 12px;
            padding: 9px 11px;
            background: rgba(13, 34, 54, 0.72);
            border: 1px solid rgba(90, 134, 173, 0.34);
            color: #bfdcf1;
            font-size: 12px;
            line-height: 1.6;
          }

          .path-input,
          .field-check-row {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            align-items: center;
          }

          .path-input .input {
            flex: 1 1 260px;
          }

          .checkbox {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            color: var(--sc-text-muted);
            font-size: 13px;
          }

          .checkbox input {
            margin: 0;
          }

          .btn {
            border: 1px solid rgba(102, 145, 178, 0.56);
            background: rgba(12, 30, 49, 0.82);
            color: var(--sc-text-strong);
            border-radius: 11px;
            padding: 8px 12px;
            cursor: pointer;
            font: inherit;
          }

          .btn.primary {
            background: linear-gradient(135deg, rgba(47, 129, 247, 0.95), rgba(30, 84, 163, 0.95));
            border-color: rgba(88, 155, 255, 0.9);
          }

          .btn.subtle {
            background: rgba(13, 36, 58, 0.56);
          }

          .btn.mini {
            padding: 6px 9px;
            font-size: 12px;
            border-radius: 10px;
          }

          .btn.danger {
            border-color: rgba(193, 89, 89, 0.52);
            color: #ffd3d3;
          }

          .btn[disabled] {
            opacity: 0.55;
            cursor: not-allowed;
          }

          .empty-row,
          .error-banner {
            border-radius: 12px;
            padding: 12px;
          }

          .empty-row {
            margin-top: 12px;
            background: rgba(10, 28, 45, 0.56);
            color: var(--sc-text-muted);
            text-align: center;
          }

          .error-banner {
            background: rgba(110, 34, 43, 0.86);
            border: 1px solid rgba(199, 97, 112, 0.62);
            color: #ffe6ea;
          }

          .output-pre {
            margin: 0;
            white-space: pre-wrap;
            word-break: break-word;
            color: #dbefff;
          }

          .field-card-list {
            display: grid;
            gap: 12px;
          }

          .field-card-index {
            color: #dff0ff;
            font-size: 13px;
            font-weight: 700;
          }

          .modal-overlay {
            position: fixed;
            inset: 0;
            background: rgba(2, 8, 16, 0.72);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 18px;
            z-index: 60;
            overflow: auto;
            overscroll-behavior: contain;
          }

          .modal-card {
            width: min(820px, calc(100vw - 24px));
            max-height: calc(100vh - 36px);
            border-radius: 20px;
            border: 1px solid rgba(95, 136, 168, 0.58);
            background: linear-gradient(165deg, rgba(13, 30, 47, 0.98), rgba(8, 21, 35, 0.97));
            box-shadow: 0 28px 64px rgba(2, 8, 15, 0.52);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            animation: requirements-modal-in 0.2s ease both;
          }

          .modal-card--wide {
            width: min(920px, calc(100vw - 24px));
          }

          .modal-card--xwide {
            width: min(1080px, calc(100vw - 24px));
          }

          .modal-head,
          .modal-foot {
            padding: 12px 14px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            background: linear-gradient(180deg, rgba(14, 33, 52, 0.96), rgba(10, 24, 39, 0.94));
            backdrop-filter: blur(8px);
            border-bottom: 1px solid rgba(83, 121, 153, 0.34);
          }

          .modal-foot {
            position: sticky;
            bottom: 0;
            border-top: 1px solid rgba(83, 121, 153, 0.34);
            border-bottom: 0;
          }

          .modal-head {
            position: sticky;
            top: 0;
            z-index: 2;
          }

          .modal-body {
            padding: 14px;
            overflow: auto;
          }

          .modal-body--stack {
            display: grid;
            gap: 14px;
          }

          @keyframes requirements-modal-in {
            from {
              opacity: 0;
              transform: translateY(8px) scale(0.992);
            }
            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }

          @media (max-width: 900px) {
            .topbar,
            .panel-head,
            .modal-head,
            .modal-foot,
            .section-head {
              align-items: stretch;
              flex-direction: column;
            }

            .field-grid {
              grid-template-columns: 1fr;
            }

            .path-input {
              flex-direction: column;
              align-items: stretch;
            }

            .template-grid {
              grid-template-columns: 1fr;
            }

            .stats-strip {
              grid-template-columns: repeat(2, minmax(0, 1fr));
            }

            .dense-table-wrap {
              overflow-x: auto;
            }

            .dense-table--requirements {
              min-width: 1120px;
            }

            .resource-card {
              padding: 12px;
            }

            .resource-field-list {
              grid-template-columns: 1fr;
            }
          }
        `
      })
    ])
  }
}
