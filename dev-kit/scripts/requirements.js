import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const pluginRoot = path.resolve(scriptDir, '..')
const dataRoot = path.join(pluginRoot, 'data')
const storePath = path.join(dataRoot, 'requirements.json')

const STORE_VERSION = 'requirements.v3'
const DEFAULT_TEMPLATE_ID = 'default-resource-template'
const FIELD_TYPES = new Set(['text', 'textarea', 'path', 'select', 'checkbox', 'number', 'date'])
const ESTIMATE_ARTIFACT_TYPES = new Set(['markdown', 'xlsx'])
const ESTIMATE_SCOPE_TYPES = new Set(['frontend', 'backend', 'fullstack'])
const ESTIMATE_FILE_PATTERN = /^estimate-\d{8}-\d{6}\.(md|xlsx)$/i

const nowIso = () => new Date().toISOString()
const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
const toSafeString = (value) => String(value == null ? '' : value).trim()
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key)

const slugify = (value, fallback) => {
  const base = toSafeString(value).toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || fallback
}

const uniqueId = (items, preferred, fallback = 'resource') => {
  const exists = new Set((Array.isArray(items) ? items : []).map((item) => toSafeString(item?.id)).filter(Boolean))
  let next = slugify(preferred, fallback)
  if (!exists.has(next)) return next
  let idx = 2
  while (exists.has(`${next}-${idx}`)) idx += 1
  return `${next}-${idx}`
}

const derivePathName = (value) => {
  const text = toSafeString(value)
  if (!text) return ''
  const segments = text.split(/[\\/]/g).filter(Boolean)
  return segments[segments.length - 1] || text
}

const parseOptionList = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => toSafeString(item)).filter(Boolean)
  }
  return toSafeString(value)
    .split(/[\n,]/g)
    .map((item) => item.trim())
    .filter(Boolean)
}

const toBoolean = (value) => {
  if (value === true || value === false) return value
  const text = toSafeString(value).toLowerCase()
  return ['1', 'true', 'yes', 'on'].includes(text)
}

const normalizeFieldType = (value) => {
  const next = toSafeString(value).toLowerCase()
  return FIELD_TYPES.has(next) ? next : 'text'
}

const normalizeFieldValue = (field, value) => {
  const type = normalizeFieldType(field?.type)
  if (type === 'checkbox') return toBoolean(value)
  if (type === 'number') return toSafeString(value)
  if (type === 'date') return toSafeString(value)
  return toSafeString(value)
}

const isFieldEmpty = (field, value) => {
  const type = normalizeFieldType(field?.type)
  if (type === 'checkbox') return value !== true
  return !toSafeString(value)
}

const normalizeEstimateScope = (value) => {
  const next = toSafeString(value).toLowerCase()
  return ESTIMATE_SCOPE_TYPES.has(next) ? next : 'frontend'
}

const normalizeEstimateFormats = (value) => {
  const source = Array.isArray(value) ? value : []
  const next = source
    .map((item) => toSafeString(item).toLowerCase())
    .filter((item) => ESTIMATE_ARTIFACT_TYPES.has(item))
  return next.length ? Array.from(new Set(next)) : ['markdown']
}

const timestampToIso = (value) => {
  const match = String(value || '').match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/)
  if (!match) return nowIso()
  const [, year, month, day, hour, minute, second] = match
  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  ).toISOString()
}

const estimateArtifactFromFileName = (outputDir, fileName, existingArtifact) => {
  const name = toSafeString(fileName)
  if (!ESTIMATE_FILE_PATTERN.test(name)) return null
  const token = name.replace(/^estimate-/, '').replace(/\.(md|xlsx)$/i, '')
  const type = name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'markdown'
  return {
    id: toSafeString(existingArtifact?.id) || `${name}-${type}`,
    type,
    path: path.join(outputDir, name),
    createdAt: toSafeString(existingArtifact?.createdAt) || timestampToIso(token),
    taskId: toSafeString(existingArtifact?.taskId) || ''
  }
}

const normalizeEstimateConfig = (value) => {
  const source = asObject(value)
  if (!Object.keys(source).length) return null
  const normalized = {
    templateId: toSafeString(source.templateId),
    lastRequirementFile: toSafeString(source.lastRequirementFile),
    lastProjectName: toSafeString(source.lastProjectName),
    lastProjectPath: toSafeString(source.lastProjectPath),
    lastBranch: toSafeString(source.lastBranch),
    lastScope: normalizeEstimateScope(source.lastScope),
    lastOutputFormats: normalizeEstimateFormats(source.lastOutputFormats),
    lastOutputDir: toSafeString(source.lastOutputDir),
    owner: toSafeString(source.owner)
  }
  const hasContent = Object.entries(normalized).some(([key, item]) => {
    if (key === 'lastOutputFormats') return Array.isArray(item) && item.length > 0
    return Boolean(toSafeString(item))
  })
  return hasContent ? normalized : null
}

const normalizeEstimateArtifacts = (value) => {
  const source = Array.isArray(value) ? value : []
  const map = new Map()
  source.forEach((item) => {
    const row = asObject(item)
    const type = toSafeString(row.type).toLowerCase()
    const artifactPath = toSafeString(row.path)
    if (!ESTIMATE_ARTIFACT_TYPES.has(type) || !artifactPath) return
    map.set(artifactPath, {
      id: toSafeString(row.id) || `${type}-${derivePathName(artifactPath, 'artifact')}`,
      type,
      path: artifactPath,
      createdAt: toSafeString(row.createdAt) || nowIso(),
      taskId: toSafeString(row.taskId) || ''
    })
  })
  return Array.from(map.values()).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}

const buildDefaultTemplate = () => ({
  id: DEFAULT_TEMPLATE_ID,
  name: '基础资源模板',
  description: '用于记录执行任务所需的关键资源地址和说明。',
  titleField: 'taskName',
  fields: [
    {
      id: 'taskName',
      label: '任务名称',
      description: '这份资源实例的识别名称，方便后续执行任务时快速定位。',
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
  ],
  createdAt: nowIso(),
  updatedAt: nowIso()
})

const defaultStore = () => ({
  schemaVersion: STORE_VERSION,
  createdAt: nowIso(),
  updatedAt: nowIso(),
  templates: [buildDefaultTemplate()],
  requirements: []
})

const ensureStore = async () => {
  await fs.mkdir(dataRoot, { recursive: true })
  if (!fsSync.existsSync(storePath)) {
    await fs.writeFile(storePath, JSON.stringify(defaultStore(), null, 2), 'utf-8')
  }
}

const normalizeField = (input, index, existing) => {
  const source = asObject(input)
  const type = normalizeFieldType(source.type || existing?.type)
  const label = toSafeString(source.label || existing?.label || `Field ${index + 1}`)
  const fallbackId = `field-${index + 1}`
  const id = existing?.id
    || toSafeString(source.id)
    || slugify(label, fallbackId)
  return {
    id,
    label,
    description: toSafeString(source.description || existing?.description),
    type,
    required: Boolean(source.required ?? existing?.required),
    placeholder: toSafeString(source.placeholder || existing?.placeholder),
    pickerMode: type === 'path'
      ? (toSafeString(source.pickerMode || existing?.pickerMode || 'folder').toLowerCase() === 'file' ? 'file' : 'folder')
      : '',
    options: type === 'select'
      ? Array.from(new Set(parseOptionList(source.options ?? existing?.options)))
      : [],
    showInCard: source.showInCard === false ? false : existing?.showInCard !== false
  }
}

const normalizeTemplate = (input, existing, store) => {
  const source = asObject(input)
  const rawFields = Array.isArray(source.fields) && source.fields.length
    ? source.fields
    : (Array.isArray(existing?.fields) ? existing.fields : [])

  const seenFieldIds = new Set()
  const fields = rawFields
    .map((field, index) => normalizeField(field, index, existing?.fields?.[index]))
    .map((field, index) => {
      let nextId = field.id || `field-${index + 1}`
      if (seenFieldIds.has(nextId)) {
        nextId = uniqueId(Array.from(seenFieldIds).map((id) => ({ id })), nextId, `field-${index + 1}`)
      }
      seenFieldIds.add(nextId)
      return {
        ...field,
        id: nextId
      }
    })

  const name = toSafeString(source.name || existing?.name)
  const id = existing?.id
    || toSafeString(source.id)
    || uniqueId(store.templates, name || `template-${randomBytes(2).toString('hex')}`, 'template')
  const titleFieldCandidate = toSafeString(source.titleField || existing?.titleField)
  const titleField = fields.some((field) => field.id === titleFieldCandidate)
    ? titleFieldCandidate
    : ((fields.find((field) => field.type === 'text') || fields[0] || {}).id || '')

  return {
    id,
    name,
    description: toSafeString(source.description || existing?.description),
    titleField,
    fields,
    createdAt: existing?.createdAt || nowIso(),
    updatedAt: nowIso()
  }
}

const ensureDefaultTemplate = (templates) => {
  const list = Array.isArray(templates) ? templates.slice() : []
  const defaultIndex = list.findIndex((item) => toSafeString(item?.id) === DEFAULT_TEMPLATE_ID)
  if (defaultIndex < 0) {
    list.unshift(buildDefaultTemplate())
    return list
  }
  const normalizedDefault = normalizeTemplate(list[defaultIndex], buildDefaultTemplate(), { templates: list })
  list.splice(defaultIndex, 1, {
    ...buildDefaultTemplate(),
    ...normalizedDefault,
    id: DEFAULT_TEMPLATE_ID
  })
  return list
}

const normalizeTemplates = (templates) => {
  const draft = ensureDefaultTemplate(templates)
  const normalized = []
  draft.forEach((template, index) => {
    const existing = index < normalized.length ? normalized[index] : null
    const next = normalizeTemplate(template, existing, { templates: normalized })
    if (!next.name) {
      next.name = next.id === DEFAULT_TEMPLATE_ID ? '基础资源模板' : `模板 ${normalized.length + 1}`
    }
    normalized.push(next)
  })
  return normalized.sort((a, b) => {
    if (a.id === DEFAULT_TEMPLATE_ID) return -1
    if (b.id === DEFAULT_TEMPLATE_ID) return 1
    return Number(new Date(b.updatedAt || 0)) - Number(new Date(a.updatedAt || 0))
  })
}

const buildTemplateMap = (templates) => new Map((templates || []).map((item) => [item.id, item]))

const deriveRequirementTitle = (template, values, fallback = '') => {
  const titleFieldId = toSafeString(template?.titleField)
  if (titleFieldId) {
    const titleValue = toSafeString(values?.[titleFieldId])
    if (titleValue) {
      const titleField = (template?.fields || []).find((field) => field.id === titleFieldId)
      if (titleField?.type === 'path') return derivePathName(titleValue) || titleValue
      return titleValue
    }
  }

  for (const field of template?.fields || []) {
    const nextValue = values?.[field.id]
    if (isFieldEmpty(field, nextValue)) continue
    if (field.type === 'path') return derivePathName(nextValue) || toSafeString(nextValue)
    return toSafeString(nextValue)
  }

  return toSafeString(fallback)
}

const normalizeRequirement = (input, existing, store, templates) => {
  const source = asObject(input)
  const templateMap = buildTemplateMap(templates)
  const templateId = toSafeString(source.templateId || existing?.templateId) || DEFAULT_TEMPLATE_ID
  const template = templateMap.get(templateId) || templateMap.get(DEFAULT_TEMPLATE_ID) || buildDefaultTemplate()
  const rawValues = {
    ...asObject(existing?.values),
    ...asObject(source.values)
  }

  const legacyKeys = ['taskName', 'requirementPath', 'uiPath', 'remotePath', 'notes']
  legacyKeys.forEach((key) => {
    if (hasOwn(source, key)) rawValues[key] = source[key]
  })

  const values = {}
  template.fields.forEach((field) => {
    const defaultValue = field.type === 'checkbox' ? false : ''
    values[field.id] = normalizeFieldValue(field, hasOwn(rawValues, field.id) ? rawValues[field.id] : defaultValue)
  })

  const missingField = template.fields.find((field) => field.required && isFieldEmpty(field, values[field.id]))
  if (missingField) {
    throw new Error(`requirement.${missingField.id} required`)
  }

  const explicitTitle = toSafeString(source.title || source.name)
  const title = explicitTitle || deriveRequirementTitle(template, values, existing?.title || '')
  const id = existing?.id
    || toSafeString(source.id)
    || uniqueId(store.requirements, title || derivePathName(values.requirementPath) || `resource-${randomBytes(2).toString('hex')}`, 'resource')
  const estimateConfig = hasOwn(source, 'estimateConfig')
    ? normalizeEstimateConfig(source.estimateConfig)
    : normalizeEstimateConfig(existing?.estimateConfig)
  const estimateArtifacts = hasOwn(source, 'estimateArtifacts')
    ? normalizeEstimateArtifacts(source.estimateArtifacts)
    : normalizeEstimateArtifacts(existing?.estimateArtifacts)

  return {
    id,
    templateId: template.id,
    title: title || id,
    values,
    estimateConfig,
    estimateArtifacts,
    createdAt: existing?.createdAt || nowIso(),
    updatedAt: nowIso(),
    lastUsedAt: toSafeString(existing?.lastUsedAt)
  }
}

const decorateRequirement = (record, template) => {
  const values = asObject(record?.values)
  const displayFields = (template?.fields || [])
    .filter((field) => field.showInCard !== false)
    .map((field) => ({
      id: field.id,
      label: field.label,
      description: field.description,
      type: field.type,
      pickerMode: field.pickerMode,
      value: values[field.id]
    }))
  const aliases = {}
  ;['taskName', 'requirementPath', 'uiPath', 'remotePath', 'notes'].forEach((key) => {
    if (hasOwn(values, key)) aliases[key] = values[key]
  })
  return {
    ...record,
    name: record?.title || record?.id,
    templateName: template?.name || '',
    templateDescription: template?.description || '',
    estimateConfig: normalizeEstimateConfig(record?.estimateConfig),
    estimateArtifacts: normalizeEstimateArtifacts(record?.estimateArtifacts),
    displayFields,
    ...aliases
  }
}

const normalizeRequirements = (requirements, templates) => {
  const store = {
    templates: templates || [],
    requirements: Array.isArray(requirements) ? requirements : []
  }
  return store.requirements
    .map((item) => {
      try {
        return normalizeRequirement(item, null, store, templates)
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

const readStore = async () => {
  await ensureStore()
  const raw = await fs.readFile(storePath, 'utf-8')
  const parsed = asObject(JSON.parse(raw))
  const templates = normalizeTemplates(parsed.templates)
  const requirements = normalizeRequirements(parsed.requirements, templates)
  return {
    schemaVersion: STORE_VERSION,
    createdAt: toSafeString(parsed.createdAt) || nowIso(),
    updatedAt: toSafeString(parsed.updatedAt) || nowIso(),
    templates,
    requirements
  }
}

const writeStore = async (store) => {
  const next = {
    schemaVersion: STORE_VERSION,
    createdAt: toSafeString(store?.createdAt) || nowIso(),
    updatedAt: nowIso(),
    templates: normalizeTemplates(store?.templates),
    requirements: normalizeRequirements(store?.requirements, normalizeTemplates(store?.templates))
  }
  await fs.writeFile(storePath, JSON.stringify(next, null, 2), 'utf-8')
  return next
}

export async function listRequirementTemplates() {
  const store = await readStore()
  const usageCountByTemplateId = store.requirements.reduce((acc, item) => {
    const templateId = toSafeString(item?.templateId) || DEFAULT_TEMPLATE_ID
    acc[templateId] = Number(acc[templateId] || 0) + 1
    return acc
  }, {})

  return {
    ok: true,
    templates: store.templates.map((template) => ({
      ...template,
      fieldCount: Array.isArray(template?.fields) ? template.fields.length : 0,
      usageCount: Number(usageCountByTemplateId[template.id] || 0),
      isDefault: template.id === DEFAULT_TEMPLATE_ID
    }))
  }
}

export async function saveRequirementTemplate(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args?.id)
  const existingIndex = rawId
    ? store.templates.findIndex((item) => toSafeString(item?.id) === rawId)
    : -1
  const existing = existingIndex >= 0 ? store.templates[existingIndex] : null

  const normalized = normalizeTemplate(args, existing, store)
  if (!normalized.name) throw new Error('template.name required')
  if (!Array.isArray(normalized.fields) || !normalized.fields.length) {
    throw new Error('template.fields required')
  }

  if (!existing && store.templates.some((item) => toSafeString(item?.id) === normalized.id)) {
    normalized.id = uniqueId(store.templates, normalized.name || normalized.id, 'template')
  }

  if (existingIndex >= 0) {
    store.templates.splice(existingIndex, 1, normalized)
  } else {
    store.templates.push(normalized)
  }

  store.requirements = normalizeRequirements(store.requirements, store.templates)
  await writeStore(store)
  return {
    ok: true,
    template: normalized
  }
}

export async function deleteRequirementTemplate(args = {}) {
  const templateId = toSafeString(args?.templateId || args?.id)
  if (!templateId) throw new Error('templateId required')
  if (templateId === DEFAULT_TEMPLATE_ID) {
    throw new Error('default template cannot be deleted')
  }

  const store = await readStore()
  if (store.requirements.some((item) => toSafeString(item?.templateId) === templateId)) {
    throw new Error(`template still in use: ${templateId}`)
  }

  const idx = store.templates.findIndex((item) => toSafeString(item?.id) === templateId)
  if (idx < 0) throw new Error(`template not found: ${templateId}`)
  const removed = store.templates.splice(idx, 1)[0] || null
  await writeStore(store)
  return {
    ok: true,
    templateId,
    removed
  }
}

export async function listRequirements() {
  const store = await readStore()
  const templateMap = buildTemplateMap(store.templates)
  const requirements = store.requirements
    .slice()
    .sort((a, b) => Number(new Date(b?.updatedAt || 0)) - Number(new Date(a?.updatedAt || 0)))
    .map((item) => decorateRequirement(item, templateMap.get(item.templateId) || templateMap.get(DEFAULT_TEMPLATE_ID)))
  return {
    ok: true,
    requirements
  }
}

export async function saveRequirement(args = {}) {
  const store = await readStore()
  const rawId = toSafeString(args?.id)
  const existingIndex = rawId
    ? store.requirements.findIndex((item) => toSafeString(item?.id) === rawId)
    : -1
  const existing = existingIndex >= 0 ? store.requirements[existingIndex] : null

  const normalized = normalizeRequirement(args, existing, store, store.templates)
  if (!existing && store.requirements.some((item) => toSafeString(item?.id) === normalized.id)) {
    normalized.id = uniqueId(store.requirements, normalized.title || normalized.id, 'resource')
  }

  if (existingIndex >= 0) {
    store.requirements.splice(existingIndex, 1, normalized)
  } else {
    store.requirements.push(normalized)
  }

  await writeStore(store)
  const templateMap = buildTemplateMap(store.templates)
  return {
    ok: true,
    requirement: decorateRequirement(normalized, templateMap.get(normalized.templateId) || templateMap.get(DEFAULT_TEMPLATE_ID))
  }
}

export async function refreshRequirementEstimate(args = {}) {
  const requirementId = toSafeString(args?.requirementId || args?.id)
  if (!requirementId) throw new Error('requirementId required')

  const store = await readStore()
  const requirementIndex = store.requirements.findIndex((item) => toSafeString(item?.id) === requirementId)
  if (requirementIndex < 0) throw new Error(`requirement not found: ${requirementId}`)

  const existing = store.requirements[requirementIndex]
  const outputDir = toSafeString(args?.outputDir || existing?.estimateConfig?.lastOutputDir)
  if (!outputDir) throw new Error('estimate outputDir required')

  let entries = []
  try {
    entries = await fs.readdir(outputDir, { withFileTypes: true })
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  const existingArtifacts = normalizeEstimateArtifacts(existing?.estimateArtifacts)
  const existingByPath = new Map(existingArtifacts.map((item) => [item.path, item]))
  const nextArtifacts = entries
    .filter((entry) => entry?.isFile?.())
    .map((entry) => estimateArtifactFromFileName(outputDir, entry.name, existingByPath.get(path.join(outputDir, entry.name))))
    .filter(Boolean)

  const normalized = normalizeRequirement({
    ...existing,
    estimateConfig: {
      ...asObject(existing?.estimateConfig),
      lastOutputDir: outputDir
    },
    estimateArtifacts: nextArtifacts
  }, existing, store, store.templates)

  store.requirements.splice(requirementIndex, 1, normalized)
  await writeStore(store)
  const templateMap = buildTemplateMap(store.templates)
  return {
    ok: true,
    requirement: decorateRequirement(normalized, templateMap.get(normalized.templateId) || templateMap.get(DEFAULT_TEMPLATE_ID))
  }
}

export async function deleteRequirement(args = {}) {
  const requirementId = toSafeString(args?.requirementId || args?.id)
  if (!requirementId) throw new Error('requirementId required')
  const store = await readStore()
  const idx = store.requirements.findIndex((item) => toSafeString(item?.id) === requirementId)
  if (idx < 0) throw new Error(`requirement not found: ${requirementId}`)
  const removed = store.requirements.splice(idx, 1)[0] || null
  await writeStore(store)
  const templateMap = buildTemplateMap(store.templates)
  return {
    ok: true,
    requirementId,
    removed: decorateRequirement(removed, templateMap.get(removed?.templateId) || templateMap.get(DEFAULT_TEMPLATE_ID))
  }
}

export const handlers = {
  listRequirementTemplates,
  saveRequirementTemplate,
  deleteRequirementTemplate,
  listRequirements,
  saveRequirement,
  deleteRequirement,
  refreshRequirementEstimate
}
