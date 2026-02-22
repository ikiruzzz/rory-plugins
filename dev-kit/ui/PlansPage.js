const Vue = window.__VUE__

const TEMPLATE_DIALOG_CANCELED_MESSAGE = '模板任务弹窗已关闭'
const NEW_TASK_TEMPLATE_PREFERRED_IDS = [
  'feature-point-analysis-v1',
  'requirement-estimate-v1'
]

function toSafeString(value) {
  return String(value == null ? '' : value).trim()
}

function pickAvailableTaskTemplateId(list) {
  const templateList = Array.isArray(list) ? list : []
  const enabled = templateList.filter((item) => item && item.enabled !== false)
  for (const templateId of NEW_TASK_TEMPLATE_PREFERRED_IDS) {
    const matched = enabled.find((item) => toSafeString(item?.id) === templateId)
    if (matched) return templateId
  }
  return toSafeString(enabled[0]?.id)
}

function derivePathName(value, fallback = '') {
  const input = toSafeString(value).replace(/[\\/]+$/g, '')
  if (!input) return fallback
  const parts = input.split(/[/\\]/).filter(Boolean)
  return parts[parts.length - 1] || fallback
}

function derivePathDir(value) {
  const input = toSafeString(value).replace(/[\\/]+$/g, '')
  if (!input) return ''
  const parts = input.split(/[/\\]/).filter(Boolean)
  if (!parts.length) return ''
  const last = parts[parts.length - 1]
  if (/\.[A-Za-z0-9]{1,8}$/.test(last)) {
    return input.slice(0, input.length - last.length).replace(/[\\/]+$/g, '')
  }
  return input
}

function isLikelyFilePath(value) {
  return /\.[A-Za-z0-9]{1,8}$/.test(derivePathName(value, ''))
}

function joinPathLike(basePath, ...segments) {
  const base = toSafeString(basePath)
  if (!base) return ''
  const usesBackslash = base.includes('\\') && !base.includes('/')
  const separator = usesBackslash ? '\\' : '/'
  const normalizedBase = base.replace(/[\\/]+$/g, '')
  const normalizedSegments = segments
    .map((item) => toSafeString(item).replace(/^[\\/]+|[\\/]+$/g, ''))
    .filter(Boolean)
  return [normalizedBase, ...normalizedSegments].filter(Boolean).join(separator)
}

function buildEstimateOutputDir(requirementFile, projectPath) {
  const requirementBase = isLikelyFilePath(requirementFile)
    ? derivePathDir(requirementFile)
    : toSafeString(requirementFile).replace(/[\\/]+$/, '')
  const projectName = derivePathName(projectPath, 'default')
  if (!requirementBase) return ''
  return joinPathLike(requirementBase, 'artifacts', 'estimate', projectName || 'default')
}

function buildEstimateArtifacts(outputDir) {
  const baseDir = toSafeString(outputDir).replace(/[\\/]+$/, '')
  if (!baseDir) {
    return {
      markdownOutput: '',
      xlsxOutput: ''
    }
  }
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
  return {
    markdownOutput: joinPathLike(baseDir, `estimate-${token}.md`),
    xlsxOutput: joinPathLike(baseDir, `estimate-${token}.xlsx`)
  }
}

function resolvePlanPrimaryProject(plan, availableProjects) {
  const linked = Array.isArray(plan?.projects) ? plan.projects[0] : null
  const linkedId = toSafeString(linked?.id || linked)
  const linkedName = toSafeString(linked?.name)
  if (!linkedId && !linkedName) return null
  const matched = Array.isArray(availableProjects)
    ? availableProjects.find((item) => {
        const itemId = toSafeString(item?.id)
        const itemName = toSafeString(item?.name)
        return (linkedId && itemId === linkedId) || (!linkedId && linkedName && itemName === linkedName)
      })
    : null
  return matched || {
    id: linkedId || linkedName,
    name: linkedName || linkedId,
    localPath: '',
    defaultBranch: 'main'
  }
}

function buildPlanTemplateContextBundle(plan, availableProjects) {
  if (!plan) return null
  const project = resolvePlanPrimaryProject(plan, availableProjects)
  const requirementResource = Array.isArray(plan?.resources) ? plan.resources[0] : null
  const requirementFile = toSafeString(requirementResource?.path)
  const projectPath = toSafeString(project?.localPath)
  const projectName = toSafeString(project?.name) || derivePathName(projectPath, '') || '未绑定项目'
  const branch = toSafeString(project?.defaultBranch) || 'main'
  const outputDir = buildEstimateOutputDir(requirementFile, projectPath)
  const artifacts = buildEstimateArtifacts(outputDir)
  const planName = toSafeString(plan?.name) || '未命名计划'
  const resourceCount = Array.isArray(plan?.resources) ? plan.resources.length : 0
  const milestoneCount = Array.isArray(plan?.milestones) ? plan.milestones.length : 0
  return {
    schema: 'rory.template-context.v1',
    source: {
      pluginId: 'mywork',
      module: 'plans',
      action: 'requirement-estimate',
      label: 'MyWork 计划'
    },
    title: planName,
    summary: [
      projectName ? `项目 ${projectName}` : '',
      resourceCount ? `${resourceCount} 个需求资源` : '未绑定需求资源',
      milestoneCount ? `${milestoneCount} 个里程碑` : ''
    ].filter(Boolean).join(' · '),
    resources: [
      ...((Array.isArray(plan?.resources) ? plan.resources : []).map((item) => ({
        id: toSafeString(item?.id) || undefined,
        label: toSafeString(item?.name) || derivePathName(item?.path, '需求资源'),
        path: toSafeString(item?.path) || undefined,
        type: 'dir'
      }))),
      ...(projectPath ? [{
        id: toSafeString(project?.id) || undefined,
        label: `${projectName} 项目目录`,
        path: projectPath,
        type: 'dir'
      }] : [])
    ],
    entities: {
      plan: {
        id: toSafeString(plan?.id),
        name: planName,
        status: toSafeString(plan?.status),
        projects: Array.isArray(plan?.projects) ? plan.projects : [],
        milestones: Array.isArray(plan?.milestones) ? plan.milestones : [],
        resources: Array.isArray(plan?.resources) ? plan.resources : []
      },
      project: project || null
    },
    goals: [
      `基于计划「${planName}」输出需求功能点和工期评估`,
      '只统计当前项目代码仓库实际涉及的范围',
      '优先生成 Excel 评估表，同时保留 Markdown 摘要'
    ],
    constraints: [
      '默认聚焦前端范围，可在模板弹窗中调整',
      '如果计划资源是目录，先定位真实需求入口再评估'
    ],
    hints: {
      templateIds: NEW_TASK_TEMPLATE_PREFERRED_IDS.slice(),
      resourcePath: requirementFile || undefined,
      prompt: [
        `请基于计划「${planName}」做需求评估。`,
        projectPath ? `项目路径：${projectPath}` : '当前计划尚未绑定项目路径，请先确认实际代码仓库。',
        requirementFile ? `需求资源：${requirementFile}` : '当前计划尚未绑定需求资源，请补充需求文件或目录。',
        '输出要求：识别范围归属，只评估当前仓库负责部分，并产出功能点 + 工期估算。'
      ].join('\n'),
      prefillValues: {
        requirementId: toSafeString(plan?.id),
        requirementName: planName,
        requirementFile,
        projectName,
        projectPath,
        branch,
        scope: 'frontend',
        scopeLabel: '前端',
        owner: '',
        outputDir,
        markdownOutput: artifacts.markdownOutput,
        xlsxOutput: artifacts.xlsxOutput
      }
    },
    metadata: {
      originPage: 'plans',
      planId: toSafeString(plan?.id),
      planName,
      projectId: toSafeString(project?.id) || undefined
    }
  }
}

function buildMilestoneSnapshot(milestone) {
  if (!milestone) return null
  const title = toSafeString(milestone?.title) || '未命名里程碑'
  const startDate = toSafeString(milestone?.startDate || milestone?.date)
  const endDate = toSafeString(milestone?.endDate || milestone?.date || startDate)
  return {
    id: toSafeString(milestone?.id) || undefined,
    title,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    completed: Boolean(milestone?.completed)
  }
}

function collectUniqueStrings(values) {
  return Array.from(new Set((Array.isArray(values) ? values : []).map((item) => toSafeString(item)).filter(Boolean)))
}

function pickSingleValue(values) {
  const unique = collectUniqueStrings(values)
  return unique.length === 1 ? unique[0] : ''
}

function dedupeContextResources(resources) {
  const seen = new Set()
  return (Array.isArray(resources) ? resources : []).filter((item) => {
    if (!item) return false
    const path = toSafeString(item?.path)
    const label = toSafeString(item?.label)
    const type = toSafeString(item?.type)
    const key = [path, label, type].filter(Boolean).join('::')
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function buildPlanDateContextBundle(plan, dateValue, availableProjects, matchedMilestones = []) {
  const baseBundle = buildPlanTemplateContextBundle(plan, availableProjects)
  if (!baseBundle) return null
  const dateKey = dateValue ? formatDate(dateValue) : ''
  const dateLabel = dateKey ? formatDisplayDate(dateKey) : '未指定日期'
  const milestoneSnapshots = matchedMilestones
    .map((item) => buildMilestoneSnapshot(item))
    .filter(Boolean)
  const milestoneTitles = milestoneSnapshots.map((item) => toSafeString(item?.title)).filter(Boolean)
  const projectName = toSafeString(baseBundle?.hints?.prefillValues?.projectName)
  const requirementFile = toSafeString(baseBundle?.hints?.prefillValues?.requirementFile)
  const projectPath = toSafeString(baseBundle?.hints?.prefillValues?.projectPath)
  const summaryBits = [
    projectName ? `项目 ${projectName}` : '',
    dateKey ? `日期 ${dateLabel}` : '',
    milestoneTitles.length
      ? (milestoneTitles.length === 1 ? `里程碑 ${milestoneTitles[0]}` : `${milestoneTitles.length} 个里程碑`)
      : '日期上下文'
  ].filter(Boolean)
  const promptLines = [
    `请结合计划「${toSafeString(plan?.name) || '未命名计划'}」处理 ${dateLabel} 的上下文。`,
    projectPath ? `项目路径：${projectPath}` : '当前计划尚未绑定项目路径，请先确认实际代码仓库。',
    requirementFile ? `需求资源：${requirementFile}` : '当前计划尚未绑定需求资源，请补充需求文件或目录。'
  ]
  if (milestoneTitles.length) {
    promptLines.push(`该日期关联里程碑：${milestoneTitles.join('；')}`)
  } else {
    promptLines.push('该日期当前没有显式里程碑，请按日期节点补充拆解与说明。')
  }
  promptLines.push('输出要求：把日期节点和相关里程碑纳入上下文，再决定范围、风险和交付节奏。')
  return {
    ...baseBundle,
    source: {
      ...baseBundle.source,
      action: 'plan-date',
      label: 'MyWork 日期'
    },
    title: milestoneTitles.length === 1
      ? `${toSafeString(plan?.name) || '未命名计划'} · ${milestoneTitles[0]}`
      : `${toSafeString(plan?.name) || '未命名计划'} · ${dateLabel}`,
    summary: summaryBits.join(' · '),
    entities: {
      ...(baseBundle.entities || {}),
      selectedDate: dateKey ? { value: dateKey, label: dateLabel } : undefined,
      matchedMilestones: milestoneSnapshots
    },
    goals: [
      ...(Array.isArray(baseBundle.goals) ? baseBundle.goals : []),
      dateKey ? `关注 ${dateLabel} 这个日期节点的交付目标和依赖` : ''
    ].filter(Boolean),
    constraints: [
      ...(Array.isArray(baseBundle.constraints) ? baseBundle.constraints : []),
      milestoneTitles.length ? '优先参考该日期命中的里程碑，再决定任务上下文范围。' : '当前日期没有命中里程碑，必要时需补充人工判断。'
    ].filter(Boolean),
    hints: {
      ...(baseBundle.hints || {}),
      prompt: promptLines.join('\n'),
      prefillValues: {
        ...(baseBundle.hints?.prefillValues || {}),
        contextDate: dateKey,
        contextDateLabel: dateLabel,
        milestoneCount: String(milestoneSnapshots.length),
        milestoneTitle: milestoneTitles.length === 1 ? milestoneTitles[0] : '',
        milestoneTitles: milestoneTitles.join('；')
      }
    },
    metadata: {
      ...(baseBundle.metadata || {}),
      contextKind: 'plan-date',
      contextDate: dateKey || undefined,
      milestoneIds: milestoneSnapshots.map((item) => toSafeString(item?.id)).filter(Boolean)
    }
  }
}

function buildPlanMilestoneContextBundle(plan, milestone, availableProjects, anchorDate = '') {
  const milestoneSnapshot = buildMilestoneSnapshot(milestone)
  if (!milestoneSnapshot) return null
  const bundle = buildPlanDateContextBundle(
    plan,
    anchorDate || milestoneSnapshot.startDate || milestoneSnapshot.endDate,
    availableProjects,
    [milestoneSnapshot]
  )
  if (!bundle) return null
  const dateRangeLabel = formatDisplayDateRange(milestoneSnapshot.startDate, milestoneSnapshot.endDate)
  return {
    ...bundle,
    source: {
      ...bundle.source,
      action: 'plan-milestone',
      label: 'MyWork 里程碑'
    },
    title: `${toSafeString(plan?.name) || '未命名计划'} · ${milestoneSnapshot.title}`,
    summary: [
      bundle.summary,
      dateRangeLabel || ''
    ].filter(Boolean).join(' · '),
    entities: {
      ...(bundle.entities || {}),
      primaryMilestone: milestoneSnapshot
    },
    hints: {
      ...(bundle.hints || {}),
      prompt: [
        `请围绕里程碑「${milestoneSnapshot.title}」组织任务上下文。`,
        bundle.hints?.prompt || '',
        dateRangeLabel ? `里程碑日期：${dateRangeLabel}` : ''
      ].filter(Boolean).join('\n'),
      prefillValues: {
        ...(bundle.hints?.prefillValues || {}),
        milestoneTitle: milestoneSnapshot.title,
        milestoneStartDate: milestoneSnapshot.startDate || '',
        milestoneEndDate: milestoneSnapshot.endDate || '',
        milestoneDateRange: dateRangeLabel || ''
      }
    },
    metadata: {
      ...(bundle.metadata || {}),
      contextKind: 'plan-milestone',
      milestoneId: milestoneSnapshot.id || undefined,
      milestoneTitle: milestoneSnapshot.title
    }
  }
}

function buildMultiPlanDateContextBundle(planEntries, dateValue, availableProjects) {
  const entries = (Array.isArray(planEntries) ? planEntries : [])
    .map((entry) => {
      const plan = entry?.plan || null
      const baseBundle = buildPlanTemplateContextBundle(plan, availableProjects)
      if (!plan || !baseBundle) return null
      const milestones = Array.isArray(entry?.milestones) ? entry.milestones : []
      const milestoneSnapshots = milestones.map((item) => buildMilestoneSnapshot(item)).filter(Boolean)
      const prefill = baseBundle?.hints?.prefillValues || {}
      const planName = toSafeString(plan?.name) || toSafeString(baseBundle?.title) || '未命名计划'
      return {
        plan,
        planName,
        baseBundle,
        milestoneSnapshots,
        project: baseBundle?.entities?.project || null,
        projectName: toSafeString(prefill.projectName),
        projectPath: toSafeString(prefill.projectPath),
        requirementFile: toSafeString(prefill.requirementFile),
        branch: toSafeString(prefill.branch)
      }
    })
    .filter(Boolean)
  if (!entries.length) return null

  const dateKey = dateValue ? formatDate(dateValue) : ''
  const dateLabel = dateKey ? formatDisplayDate(dateKey) : '未指定日期'
  const planNames = entries.map((item) => item.planName)
  const projectNames = collectUniqueStrings(entries.map((item) => item.projectName))
  const projectPaths = collectUniqueStrings(entries.map((item) => item.projectPath))
  const requirementFiles = collectUniqueStrings(entries.map((item) => item.requirementFile))
  const branches = collectUniqueStrings(entries.map((item) => item.branch))
  const milestoneSnapshots = entries.flatMap((item) => item.milestoneSnapshots)
  const milestoneTitles = collectUniqueStrings(milestoneSnapshots.map((item) => item?.title))
  const uniqueProjectName = pickSingleValue(projectNames)
  const uniqueProjectPath = pickSingleValue(projectPaths)
  const uniqueRequirementFile = pickSingleValue(requirementFiles)
  const uniqueBranch = pickSingleValue(branches)
  const outputDir = uniqueRequirementFile && uniqueProjectPath
    ? buildEstimateOutputDir(uniqueRequirementFile, uniqueProjectPath)
    : ''
  const artifacts = buildEstimateArtifacts(outputDir)
  const resources = dedupeContextResources(entries.flatMap((item) => item.baseBundle?.resources || []))
  const projectCount = projectPaths.length || projectNames.length
  const summaryBits = [
    dateKey ? `日期 ${dateLabel}` : '',
    `${entries.length} 个计划`,
    projectCount ? `${projectCount} 个项目` : '',
    milestoneSnapshots.length ? `${milestoneSnapshots.length} 个里程碑` : '日期上下文'
  ].filter(Boolean)
  const promptLines = [
    `请结合 ${dateLabel} 的多计划上下文处理任务。`,
    `该日期关联计划：${planNames.join('；')}`
  ]
  if (projectPaths.length === 1) {
    promptLines.push(`项目路径：${projectPaths[0]}`)
  } else if (projectPaths.length > 1) {
    promptLines.push(`涉及多个项目目录：${projectPaths.join('；')}`)
  } else {
    promptLines.push('当前日期关联计划尚未形成唯一项目路径，请先确认实际代码仓库。')
  }
  if (requirementFiles.length === 1) {
    promptLines.push(`需求资源：${requirementFiles[0]}`)
  } else if (requirementFiles.length > 1) {
    promptLines.push(`涉及多个需求资源：${requirementFiles.join('；')}`)
  } else {
    promptLines.push('当前日期关联计划尚未绑定明确需求资源，请补充需求文件或目录。')
  }
  if (milestoneTitles.length) {
    promptLines.push(`该日期命中的里程碑：${milestoneTitles.join('；')}`)
  } else {
    promptLines.push('该日期当前没有显式里程碑，请按日期节点补充拆解与说明。')
  }
  promptLines.push('输出要求：先识别涉及的计划与项目边界，再决定范围、风险、依赖和交付节奏。')
  return {
    schema: 'rory.template-context.v1',
    source: {
      pluginId: 'mywork',
      module: 'plans',
      action: 'plan-date-multi',
      label: 'MyWork 日期'
    },
    title: `${dateLabel} · ${entries.length} 个计划`,
    summary: summaryBits.join(' · '),
    resources,
    entities: {
      plans: entries.map((item) => ({
        id: toSafeString(item.plan?.id),
        name: item.planName,
        status: toSafeString(item.plan?.status),
        projects: Array.isArray(item.plan?.projects) ? item.plan.projects : [],
        milestones: Array.isArray(item.plan?.milestones) ? item.plan.milestones : [],
        resources: Array.isArray(item.plan?.resources) ? item.plan.resources : [],
        matchedMilestones: item.milestoneSnapshots,
        project: item.project || null
      })),
      selectedDate: dateKey ? { value: dateKey, label: dateLabel } : undefined,
      matchedMilestones: milestoneSnapshots,
      multiPlan: true
    },
    goals: [
      `基于 ${dateLabel} 这个日期节点识别多计划交付范围和依赖`,
      '先区分不同计划和项目边界，再组织后续任务',
      '优先明确应该落到哪个项目仓库处理'
    ],
    constraints: [
      '当前上下文同时覆盖多个计划，避免把不同项目的工作混写成单一任务。',
      milestoneSnapshots.length ? '优先参考该日期命中的里程碑，再决定任务上下文范围。' : '当前日期没有命中里程碑，必要时需补充人工判断。'
    ],
    hints: {
      templateIds: NEW_TASK_TEMPLATE_PREFERRED_IDS.slice(),
      resourcePath: uniqueRequirementFile || undefined,
      prompt: promptLines.join('\n'),
      prefillValues: {
        requirementId: dateKey ? `plans:${dateKey}` : '',
        requirementName: `${dateLabel} 多计划上下文`,
        requirementFile: uniqueRequirementFile,
        projectName: uniqueProjectName || (projectCount ? `${projectCount} 个项目` : ''),
        projectPath: uniqueProjectPath,
        branch: uniqueBranch,
        scope: 'frontend',
        scopeLabel: '前端',
        owner: '',
        outputDir,
        markdownOutput: artifacts.markdownOutput,
        xlsxOutput: artifacts.xlsxOutput,
        contextDate: dateKey,
        contextDateLabel: dateLabel,
        planCount: String(entries.length),
        planNames: planNames.join('；'),
        milestoneCount: String(milestoneSnapshots.length),
        milestoneTitle: milestoneTitles.length === 1 ? milestoneTitles[0] : '',
        milestoneTitles: milestoneTitles.join('；')
      }
    },
    metadata: {
      originPage: 'plans',
      contextKind: 'plan-date-multi',
      contextDate: dateKey || undefined,
      planIds: entries.map((item) => toSafeString(item.plan?.id)).filter(Boolean),
      planNames,
      projectIds: collectUniqueStrings(entries.map((item) => item.project?.id)),
      milestoneIds: milestoneSnapshots.map((item) => toSafeString(item?.id)).filter(Boolean)
    }
  }
}

// IPC invoke helper
const invoke = async (method, args = {}) => {
  const ipc = window.electron?.ipcRenderer
  if (!ipc?.invoke) {
    console.warn('[PlansPage] IPC not available')
    return null
  }
  try {
    return await ipc.invoke(`plugin:mywork:${method}`, args)
  } catch (e) {
    console.error('[PlansPage] IPC error:', e)
    return null
  }
}

// ===================== Utils =====================
const generateId = () => `plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
const generateMilestoneId = () => `ms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`

const formatDate = (date) => {
  if (!date) return ''
  const d = new Date(date)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const formatDisplayDate = (date) => {
  if (!date) return ''
  const d = new Date(date)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

const formatDisplayDateRange = (startDate, endDate) => {
  if (!startDate && !endDate) return ''
  if (!endDate) return formatDisplayDate(startDate)
  if (!startDate) return formatDisplayDate(endDate)
  const start = new Date(startDate)
  const end = new Date(endDate)
  // Same month
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getMonth() + 1}月${start.getDate()}日 - ${end.getDate()}日`
  }
  // Different month
  return `${start.getMonth() + 1}月${start.getDate()}日 - ${end.getMonth() + 1}月${end.getDate()}日`
}

// Check if a date is within a milestone's date range
const isDateInRange = (checkDate, startDate, endDate) => {
  if (!startDate && !endDate) return false
  const check = new Date(checkDate)
  check.setHours(0, 0, 0, 0)
  const start = startDate ? new Date(startDate) : null
  const end = endDate ? new Date(endDate) : null
  if (start) start.setHours(0, 0, 0, 0)
  if (end) end.setHours(0, 0, 0, 0)

  if (start && end) {
    return check >= start && check <= end
  }
  if (start) {
    return check.getTime() === start.getTime()
  }
  if (end) {
    return check.getTime() === end.getTime()
  }
  return false
}

// Check if a date is the start of a milestone range
const isRangeStart = (checkDate, startDate) => {
  if (!startDate) return false
  const check = new Date(checkDate)
  check.setHours(0, 0, 0, 0)
  const start = new Date(startDate)
  start.setHours(0, 0, 0, 0)
  return check.getTime() === start.getTime()
}

// Check if a date is the end of a milestone range
const isRangeEnd = (checkDate, endDate) => {
  if (!endDate) return false
  const check = new Date(checkDate)
  check.setHours(0, 0, 0, 0)
  const end = new Date(endDate)
  end.setHours(0, 0, 0, 0)
  return check.getTime() === end.getTime()
}

const getMonthDays = (year, month) => new Date(year, month + 1, 0).getDate()
const getFirstDayOfMonth = (year, month) => new Date(year, month, 1).getDay()

const STORAGE_KEY = 'mywork:plans'

// 计划颜色配置 - 用于区分不同计划
const PLAN_COLORS = [
  { name: 'cyan', bg: 'rgba(100, 216, 255, 0.16)', border: '#64d8ff', text: '#e0f4ff', glow: 'rgba(100, 216, 255, 0.45)', bar: 'linear-gradient(135deg, #38bdf8, #0ea5e9)' },
  { name: 'coral', bg: 'rgba(251, 146, 60, 0.16)', border: '#fb923c', text: '#fff0e6', glow: 'rgba(251, 146, 60, 0.45)', bar: 'linear-gradient(135deg, #f97316, #ea580c)' },
  { name: 'violet', bg: 'rgba(167, 139, 250, 0.16)', border: '#a78bfa', text: '#f3e8ff', glow: 'rgba(167, 139, 250, 0.45)', bar: 'linear-gradient(135deg, #a78bfa, #8b5cf6)' },
  { name: 'emerald', bg: 'rgba(52, 211, 153, 0.16)', border: '#34d399', text: '#e6fff5', glow: 'rgba(52, 211, 153, 0.45)', bar: 'linear-gradient(135deg, #34d399, #10b981)' },
  { name: 'sky', bg: 'rgba(56, 189, 248, 0.16)', border: '#38bdf8', text: '#e6f7ff', glow: 'rgba(56, 189, 248, 0.45)', bar: 'linear-gradient(135deg, #38bdf8, #0284c7)' },
  { name: 'rose', bg: 'rgba(251, 113, 133, 0.16)', border: '#fb7185', text: '#ffe4e8', glow: 'rgba(251, 113, 133, 0.45)', bar: 'linear-gradient(135deg, #fb7185, #e11d48)' },
  { name: 'amber', bg: 'rgba(251, 191, 36, 0.16)', border: '#fbbf24', text: '#fff8e6', glow: 'rgba(251, 191, 36, 0.45)', bar: 'linear-gradient(135deg, #fbbf24, #d97706)' },
  { name: 'fuchsia', bg: 'rgba(232, 121, 249, 0.16)', border: '#e879f9', text: '#fae8ff', glow: 'rgba(232, 121, 249, 0.45)', bar: 'linear-gradient(135deg, #e879f9, #c026d3)' },
]

const getPlanColorIndex = (planId) => {
  if (!planId) return 0
  let hash = 0
  for (let i = 0; i < planId.length; i++) {
    hash = ((hash << 5) - hash) + planId.charCodeAt(i)
    hash = hash & hash
  }
  return Math.abs(hash) % PLAN_COLORS.length
}

const getPlanColor = (planId) => PLAN_COLORS[getPlanColorIndex(planId)]

// ===================== Data Store =====================
const loadPlans = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

const savePlans = (plans) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plans))
  } catch (e) {
    console.error('Failed to save plans:', e)
  }
}

// ===================== Icons =====================
const Icons = {
  plus: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  calendar: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
  milestone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>`,
  edit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  chevronLeft: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M15 18l-6-6 6-6"/></svg>`,
  chevronRight: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M9 18l6-6-6-6"/></svg>`,
  chevronDown: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>`,
  chevronUp: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 15l-6-6-6 6"/></svg>`,
  check: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M20 6L9 17l-5-5"/></svg>`,
  x: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>`,
  link: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>`,
  folder: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>`,
  folderOpen: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2v1"/><path d="M2 10h20"/></svg>`,
  workflow: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`,
  drag: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>`,
  search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>`,
  filter: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`
}

// ===================== Styles =====================
const styles = `
/* Import elegant fonts */
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');

.plans-app {
  --bg-deep: #040810;
  --bg: #0a1018;
  --surface: rgba(14, 24, 38, 0.85);
  --surface-2: rgba(20, 36, 56, 0.75);
  --surface-3: rgba(28, 50, 78, 0.6);
  --border: rgba(100, 160, 200, 0.1);
  --border-strong: rgba(100, 160, 200, 0.22);
  --border-hover: rgba(130, 190, 230, 0.35);
  --text: #f0f6ff;
  --text-2: #b8d0e8;
  --text-3: #7090b0;
  --text-4: #4a6890;
  --accent: #64d8ff;
  --accent-soft: rgba(100, 216, 255, 0.1);
  --accent-glow: rgba(100, 216, 255, 0.25);
  --danger: #ff6b8a;
  --warning: #ffc247;
  --success: #5cf0b8;
  --radius-sm: 6px;
  --radius: 12px;
  --radius-lg: 18px;

  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: 260px 1fr;
  background:
    radial-gradient(ellipse 80% 50% at 20% 0%, rgba(100, 180, 255, 0.06) 0%, transparent 50%),
    radial-gradient(ellipse 60% 40% at 80% 100%, rgba(120, 100, 255, 0.04) 0%, transparent 50%),
    linear-gradient(180deg, var(--bg-deep) 0%, var(--bg) 50%, #080c14 100%);
  color: var(--text);
  font-family: 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif;
  font-size: 13px;
  line-height: 1.55;
  overflow: hidden;
  border-radius: 0 0 16px 16px;
}

/* Ambient glow effects */
.plans-app::before {
  content: '';
  position: absolute;
  top: -50%;
  left: -30%;
  width: 80%;
  height: 100%;
  background: radial-gradient(ellipse at center, rgba(80, 160, 255, 0.03) 0%, transparent 70%);
  pointer-events: none;
  animation: ambientPulse 20s ease-in-out infinite;
}

@keyframes ambientPulse {
  0%, 100% { opacity: 0.5; transform: scale(1); }
  50% { opacity: 0.8; transform: scale(1.05); }
}

/* Sidebar */
.plans-sidebar {
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, rgba(8, 14, 24, 0.98) 0%, rgba(6, 10, 18, 0.99) 100%);
  border-right: 1px solid var(--border);
  position: relative;
  z-index: 2;
}

.plans-sidebar::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 120px;
  background: radial-gradient(ellipse 80% 100% at 50% 0%, rgba(100, 180, 255, 0.05) 0%, transparent 70%);
  pointer-events: none;
}

.plans-sidebar::after {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 1px;
  background: linear-gradient(180deg, transparent, rgba(100, 180, 255, 0.15), transparent);
  pointer-events: none;
}

.plans-sidebar-header {
  padding: 18px 18px 16px;
  border-bottom: 1px solid var(--border);
  background: linear-gradient(180deg, rgba(100, 180, 255, 0.02) 0%, transparent 100%);
  position: relative;
}

.plans-sidebar-title {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--text);
  margin-bottom: 12px;
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
}

.plans-sidebar-title::before {
  content: '';
  width: 3px;
  height: 14px;
  background: linear-gradient(180deg, var(--accent), rgba(100, 216, 255, 0.3));
  border-radius: 2px;
}

.plans-add-btn {
  width: 100%;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.12), rgba(100, 216, 255, 0.04));
  border: 1px solid rgba(100, 216, 255, 0.25);
  border-radius: var(--radius);
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  overflow: hidden;
}

.plans-add-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.15), rgba(100, 216, 255, 0.05));
  opacity: 0;
  transition: opacity 0.25s ease;
}

.plans-add-btn:hover {
  border-color: rgba(100, 216, 255, 0.45);
  transform: translateY(-2px);
  box-shadow:
    0 8px 24px rgba(100, 216, 255, 0.15),
    0 0 0 1px rgba(100, 216, 255, 0.1);
}

.plans-add-btn:hover::before {
  opacity: 1;
}

/* Search & Filter */
.plans-sidebar-content {
  padding: 14px;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.plans-search-box {
  position: relative;
  margin-bottom: 10px;
}

.plans-search-input {
  width: 100%;
  height: 36px;
  padding: 0 12px 0 36px;
  background: rgba(10, 18, 30, 0.6);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text);
  font-size: 13px;
  transition: all 0.2s ease;
}

.plans-search-input::placeholder {
  color: var(--text-3);
}

.plans-search-input:focus {
  outline: none;
  border-color: rgba(100, 216, 255, 0.4);
  background: rgba(16, 28, 45, 0.8);
  box-shadow: 0 0 0 3px rgba(100, 216, 255, 0.08);
}

.plans-search-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-3);
  pointer-events: none;
}

.plans-filter-bar {
  display: flex;
  gap: 6px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.plans-filter-chip {
  padding: 5px 10px;
  background: rgba(10, 18, 30, 0.5);
  border: 1px solid var(--border);
  border-radius: 16px;
  font-size: 11px;
  color: var(--text-2);
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: nowrap;
}

.plans-filter-chip:hover {
  background: rgba(100, 180, 255, 0.1);
  border-color: var(--border-strong);
}

.plans-filter-chip.active {
  background: rgba(100, 216, 255, 0.15);
  border-color: rgba(100, 216, 255, 0.4);
  color: var(--accent);
}

/* Stats Overview */
.plans-stats {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: rgba(10, 18, 30, 0.4);
  border-radius: var(--radius);
  margin-bottom: 12px;
  border: 1px solid rgba(100, 160, 200, 0.08);
}

.plans-stat-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-2);
}

.plans-stat-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.plans-stat-value {
  font-weight: 600;
  color: var(--text);
}

.plans-list {
  flex: 1;
  overflow-y: auto;
  padding-top: 4px;
}

.plan-item {
  padding: 14px 16px;
  border-radius: var(--radius);
  margin-bottom: 8px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  background: rgba(10, 18, 30, 0.5);
  border-left: 3px solid transparent;
}

.plan-item::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius);
  background: linear-gradient(135deg, rgba(100, 180, 255, 0.06) 0%, transparent 60%);
  opacity: 0;
  transition: opacity 0.25s ease;
}

.plan-item:last-child {
  margin-bottom: 0;
}

.plan-item:hover {
  background: rgba(16, 28, 45, 0.7);
  border-color: var(--border-strong);
}

.plan-item:hover::before {
  opacity: 1;
}

.plan-item.active {
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.1), rgba(100, 216, 255, 0.04));
  border-color: rgba(100, 216, 255, 0.3);
  box-shadow:
    0 4px 24px rgba(100, 216, 255, 0.1),
    inset 0 1px 0 rgba(100, 216, 255, 0.06);
}

.plan-item.active::before {
  opacity: 1;
}

.plan-item-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
  position: relative;
  z-index: 1;
}

.plan-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  flex-shrink: 0;
}

.plan-status-badge.planning {
  background: rgba(100, 184, 255, 0.15);
  color: #64b8ff;
}

.plan-status-badge.active {
  background: rgba(92, 240, 184, 0.15);
  color: #5cf0b8;
}

.plan-status-badge.completed {
  background: rgba(176, 160, 255, 0.15);
  color: #b0a0ff;
}

.plan-status-badge.archived {
  background: rgba(96, 112, 128, 0.15);
  color: #a0a8b0;
}

.plan-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.plan-status-badge.planning .plan-status-dot { background: #64b8ff; }
.plan-status-badge.active .plan-status-dot { background: #5cf0b8; }
.plan-status-badge.completed .plan-status-dot { background: #b0a0ff; }
.plan-status-badge.archived .plan-status-dot { background: #a0a8b0; }

.plan-item-name {
  font-weight: 600;
  font-size: 13px;
  color: var(--text);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan-item-progress {
  margin-top: 8px;
  position: relative;
  z-index: 1;
}

.plan-item-progress-bar {
  height: 3px;
  background: rgba(100, 160, 200, 0.12);
  border-radius: 2px;
  overflow: hidden;
}

.plan-item-progress-fill {
  height: 100%;
  border-radius: 2px;
  transition: width 0.3s ease;
}

.plan-item-progress-text {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 6px;
  font-size: 10px;
  color: var(--text-4);
}

.plan-item-progress-count {
  display: flex;
  align-items: center;
  gap: 3px;
}

.plan-item-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(100, 160, 200, 0.08);
  position: relative;
  z-index: 1;
}

.plan-item-meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-3);
}

.plan-item-meta-item svg {
  width: 12px;
  height: 12px;
  opacity: 0.7;
}

.plan-item-actions {
  display: flex;
  gap: 4px;
  margin-left: auto;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.plan-item:hover .plan-item-actions {
  opacity: 1;
}

.plan-item-action-btn {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  color: var(--text-3);
  cursor: pointer;
  transition: all 0.2s ease;
}

.plan-item-action-btn:hover {
  background: rgba(100, 180, 255, 0.1);
  border-color: var(--border);
  color: var(--text);
}

.plan-item-action-btn.danger:hover {
  background: rgba(255, 107, 138, 0.1);
  border-color: rgba(255, 107, 138, 0.25);
  color: var(--danger);
}

/* Plan Item Animations */
@keyframes planItemEnter {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.plan-item {
  animation: planItemEnter 0.3s cubic-bezier(0.4, 0, 0.2, 1) backwards;
}

.plan-item:nth-child(1) { animation-delay: 0ms; }
.plan-item:nth-child(2) { animation-delay: 30ms; }
.plan-item:nth-child(3) { animation-delay: 60ms; }
.plan-item:nth-child(4) { animation-delay: 90ms; }
.plan-item:nth-child(5) { animation-delay: 120ms; }
.plan-item:nth-child(6) { animation-delay: 150ms; }
.plan-item:nth-child(7) { animation-delay: 180ms; }
.plan-item:nth-child(8) { animation-delay: 210ms; }

/* Progress Bar Animation */
@keyframes progressFill {
  from { width: 0; }
}

.plan-item-progress-fill {
  animation: progressFill 0.6s cubic-bezier(0.4, 0, 0.2, 1);
}

/* Enhanced Empty State */
.plans-empty-enhanced {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 20px;
  text-align: center;
}

.plans-empty-illustration {
  width: 120px;
  height: 120px;
  border-radius: 32px;
  background: linear-gradient(145deg, rgba(100, 216, 255, 0.08), rgba(100, 216, 255, 0.02));
  border: 1px solid rgba(100, 216, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
  position: relative;
  overflow: hidden;
}

.plans-empty-illustration::before {
  content: '';
  position: absolute;
  inset: -50%;
  background: conic-gradient(from 0deg, transparent, rgba(100, 216, 255, 0.1), transparent 30%);
  animation: emptyIllustrationSpin 8s linear infinite;
}

@keyframes emptyIllustrationSpin {
  to { transform: rotate(360deg); }
}

.plans-empty-illustration svg {
  width: 48px;
  height: 48px;
  color: var(--accent);
  opacity: 0.7;
  position: relative;
  z-index: 1;
}

.plans-empty-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 8px;
}

.plans-empty-desc {
  font-size: 12px;
  color: var(--text-3);
  max-width: 200px;
  line-height: 1.5;
  margin-bottom: 16px;
}

.plans-empty-action {
  padding: 10px 20px;
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.15), rgba(100, 216, 255, 0.05));
  border: 1px solid rgba(100, 216, 255, 0.3);
  border-radius: var(--radius);
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.plans-empty-action:hover {
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.2), rgba(100, 216, 255, 0.1));
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(100, 216, 255, 0.15);
}

/* No Results State */
.plans-no-results {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 32px 20px;
  color: var(--text-3);
  font-size: 12px;
}

.plans-no-results svg {
  width: 32px;
  height: 32px;
  margin-bottom: 12px;
  opacity: 0.5;
}

/* Main Content */
.plans-main {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.plans-main-inner {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 20px 24px 24px;
}

/* Workflow Panel - Collapsible */
.plans-workflow-panel {
  position: relative;
  margin-bottom: 16px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-strong);
  background: linear-gradient(145deg, rgba(16, 30, 50, 0.88), rgba(10, 18, 32, 0.94));
  box-shadow:
    0 8px 32px rgba(3, 10, 18, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.03);
  overflow: hidden;
  transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-workflow-panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(100, 216, 255, 0.2), transparent);
}

.plans-workflow-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  background: linear-gradient(180deg, rgba(100, 180, 255, 0.04) 0%, transparent 100%);
  border-bottom: 1px solid transparent;
  cursor: pointer;
  user-select: none;
  transition: all 0.25s ease;
}

.plans-workflow-panel.is-expanded .plans-workflow-header {
  border-bottom-color: var(--border);
}

.plans-workflow-header:hover {
  background: linear-gradient(180deg, rgba(100, 180, 255, 0.07) 0%, transparent 100%);
}

.plans-workflow-header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.plans-workflow-icon {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.15), rgba(100, 216, 255, 0.05));
  border: 1px solid rgba(100, 216, 255, 0.25);
  border-radius: 10px;
  color: var(--accent);
}

.plans-workflow-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.plans-workflow-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.01em;
}

.plans-workflow-subtitle {
  font-size: 11px;
  color: var(--text-3);
}

.plans-workflow-toggle {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(100, 180, 255, 0.06);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-3);
  transition: all 0.25s ease;
}

.plans-workflow-toggle:hover {
  background: rgba(100, 216, 255, 0.1);
  border-color: rgba(100, 216, 255, 0.3);
  color: var(--accent);
}

.plans-workflow-toggle svg {
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-workflow-panel.is-expanded .plans-workflow-toggle svg {
  transform: rotate(180deg);
}

.plans-workflow-body {
  max-height: 0;
  overflow: hidden;
  transition: max-height 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-workflow-panel.is-expanded .plans-workflow-body {
  max-height: 300px;
}

.plans-workflow-content {
  padding: 16px 18px 18px;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}

.plans-workflow-info {
  flex: 1;
  min-width: 200px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plans-workflow-status {
  font-size: 12px;
  color: var(--accent);
  font-weight: 500;
}

.plans-workflow-error {
  font-size: 12px;
  color: var(--danger);
  line-height: 1.5;
}

.plans-workflow-context-card {
  min-width: 220px;
  max-width: 280px;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px dashed rgba(100, 216, 255, 0.28);
  background: linear-gradient(135deg, rgba(12, 24, 40, 0.9), rgba(8, 16, 28, 0.95));
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-workflow-context-card.is-ready {
  cursor: grab;
}

.plans-workflow-context-card.is-ready:hover {
  border-color: rgba(100, 216, 255, 0.45);
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(100, 216, 255, 0.12);
}

.plans-workflow-context-card.is-disabled {
  opacity: 0.6;
}

.plans-workflow-context-card__eyebrow {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--accent);
  margin-bottom: 6px;
}

.plans-workflow-context-card__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 4px;
}

.plans-workflow-context-card__hint {
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.5;
}

.plans-workflow-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}

.plans-workflow-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 38px;
  padding: 0 18px;
  border-radius: 10px;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  white-space: nowrap;
}

.plans-workflow-btn:hover {
  border-color: var(--border-hover);
  color: var(--text);
  transform: translateY(-1px);
}

.plans-workflow-btn.primary {
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.18), rgba(100, 216, 255, 0.08));
  border-color: rgba(100, 216, 255, 0.35);
  color: var(--accent);
}

.plans-workflow-btn.primary:hover {
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.28), rgba(100, 216, 255, 0.14));
  border-color: rgba(100, 216, 255, 0.55);
  box-shadow: 0 4px 20px rgba(100, 216, 255, 0.15);
}

.plans-workflow-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  transform: none !important;
}

/* Workflow Panel Animations */
@keyframes workflowPanelEnter {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.plans-workflow-panel {
  animation: workflowPanelEnter 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes workflowIconPulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.05); opacity: 0.9; }
}

.plans-workflow-icon {
  animation: workflowIconPulse 3s ease-in-out infinite;
}

@keyframes contextCardShimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

.plans-workflow-context-card.is-ready {
  position: relative;
  overflow: hidden;
}

.plans-workflow-context-card.is-ready::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(100, 216, 255, 0.08) 50%,
    transparent 100%
  );
  background-size: 200% 100%;
  animation: contextCardShimmer 3s ease-in-out infinite;
  pointer-events: none;
}

/* Calendar Animations */
@keyframes calendarFadeIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.plans-calendar-wrap {
  animation: calendarFadeIn 0.5s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes weekdayHeaderSlide {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.plans-calendar-weekdays {
  animation: weekdayHeaderSlide 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-calendar-weekdays .plans-calendar-weekday {
  animation: weekdayHeaderSlide 0.4s cubic-bezier(0.4, 0, 0.2, 1) backwards;
}

.plans-calendar-weekdays .plans-calendar-weekday:nth-child(1) { animation-delay: 0ms; }
.plans-calendar-weekdays .plans-calendar-weekday:nth-child(2) { animation-delay: 40ms; }
.plans-calendar-weekdays .plans-calendar-weekday:nth-child(3) { animation-delay: 80ms; }
.plans-calendar-weekdays .plans-calendar-weekday:nth-child(4) { animation-delay: 120ms; }
.plans-calendar-weekdays .plans-calendar-weekday:nth-child(5) { animation-delay: 160ms; }
.plans-calendar-weekdays .plans-calendar-weekday:nth-child(6) { animation-delay: 200ms; }
.plans-calendar-weekdays .plans-calendar-weekday:nth-child(7) { animation-delay: 240ms; }

/* Day cell animation */
@keyframes dayCellEnter {
  from {
    opacity: 0;
    transform: scale(0.95);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.plans-calendar-day {
  animation: dayCellEnter 0.25s cubic-bezier(0.4, 0, 0.2, 1) backwards;
}

/* Milestone dot animation */
@keyframes milestoneDotPop {
  0% { transform: scale(0); }
  70% { transform: scale(1.2); }
  100% { transform: scale(1); }
}

.plans-calendar-day-milestone-dot {
  animation: milestoneDotPop 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

/* Legend animation */
@keyframes legendFadeIn {
  from {
    opacity: 0;
    transform: translateX(-8px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

.plans-calendar-legend {
  animation: legendFadeIn 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-calendar-legend-item {
  animation: legendFadeIn 0.3s cubic-bezier(0.4, 0, 0.2, 1) backwards;
}

.plans-calendar-legend-item:nth-child(1) { animation-delay: 0ms; }
.plans-calendar-legend-item:nth-child(2) { animation-delay: 50ms; }
.plans-calendar-legend-item:nth-child(3) { animation-delay: 100ms; }
.plans-calendar-legend-item:nth-child(4) { animation-delay: 150ms; }
.plans-calendar-legend-item:nth-child(5) { animation-delay: 200ms; }
.plans-calendar-legend-item:nth-child(6) { animation-delay: 250ms; }

/* Enhanced hover effects */
.plans-calendar-day::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.1) 0%, transparent 60%);
  opacity: 0;
  transition: opacity 0.25s ease;
  pointer-events: none;
}

.plans-calendar-day:hover::before {
  opacity: 1;
}

.plans-calendar-day.today::after {
  content: '';
  position: absolute;
  top: -1px;
  left: -1px;
  right: -1px;
  bottom: -1px;
  border-radius: inherit;
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.2), transparent);
  opacity: 0.5;
  animation: todayGlow 2s ease-in-out infinite alternate;
  pointer-events: none;
}

@keyframes todayGlow {
  from { opacity: 0.3; }
  to { opacity: 0.6; }
}

/* Calendar nav button animation */
.plans-calendar-nav-btn {
  position: relative;
  overflow: hidden;
}

.plans-calendar-nav-btn::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at center, rgba(100, 216, 255, 0.15) 0%, transparent 70%);
  opacity: 0;
  transition: opacity 0.25s ease;
}

.plans-calendar-nav-btn:hover::after {
  opacity: 1;
}

/* Today button animation */
.plans-calendar-today-btn {
  position: relative;
  overflow: hidden;
}

.plans-calendar-today-btn::before {
  content: '';
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(100, 216, 255, 0.1), transparent);
  transition: left 0.4s ease;
}

.plans-calendar-today-btn:hover::before {
  left: 100%;
}

.plans-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  gap: 16px;
}

.plans-empty-icon {
  width: 72px;
  height: 72px;
  border-radius: 20px;
  background: linear-gradient(135deg, rgba(126, 227, 218, 0.12), rgba(126, 227, 218, 0.04));
  border: 1px solid rgba(126, 227, 218, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
}

.plans-empty-icon svg {
  width: 32px;
  height: 32px;
}

.plans-empty-text {
  font-size: 15px;
  font-weight: 500;
}

.plans-empty-hint {
  font-size: 12px;
  color: var(--text-3);
}

/* Calendar */
.plans-calendar-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: radial-gradient(ellipse 100% 60% at 50% 0%, rgba(80, 140, 220, 0.02) 0%, transparent 60%);
}

.plans-calendar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.plans-calendar-nav {
  display: flex;
  align-items: center;
  gap: 14px;
}

.plans-calendar-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
  min-width: 140px;
  text-align: center;
  letter-spacing: -0.01em;
}

.plans-calendar-nav-btn {
  width: 38px;
  height: 38px;
  border-radius: var(--radius);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text-2);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-calendar-nav-btn:hover {
  background: var(--surface-2);
  border-color: var(--border-hover);
  color: var(--accent);
  transform: scale(1.05);
}

.plans-calendar-today-btn {
  padding: 9px 18px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-calendar-today-btn:hover {
  background: var(--accent-soft);
  border-color: rgba(100, 216, 255, 0.3);
  color: var(--accent);
}

.plans-calendar-legend {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 16px;
  background: rgba(10, 18, 30, 0.5);
  border-radius: var(--radius);
  border: 1px solid var(--border);
  margin-bottom: 12px;
}

.plans-calendar-legend-label {
  font-size: 11px;
  color: var(--text-3);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.plans-calendar-legend-items {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.plans-calendar-legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 6px;
  transition: all 0.2s ease;
}

.plans-calendar-legend-item:hover {
  background: rgba(100, 180, 255, 0.08);
}

.plans-calendar-legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 3px;
}

.plans-calendar-legend-name {
  font-size: 11px;
  color: var(--text-2);
  max-width: 90px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plans-calendar {
  flex: 1;
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 10px;
  overflow: hidden;
}

.plans-calendar-weekdays {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  padding: 0 2px;
}

.plans-calendar-weekday {
  text-align: center;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-4);
  padding: 10px 0;
}

/* Days container with bars overlay */
.plans-calendar-days-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  overflow-x: hidden;
  padding-right: 2px;
}

/* Week row */
.plans-calendar-week {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: visible;
}

/* Bars layer for this week */
.plans-calendar-week-bars {
  display: none;
}

.plans-milestone-bar {
  display: none;
}

/* Milestone bar as day background */
.plans-day-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 100%;
  pointer-events: none;
  z-index: 0;
  opacity: 0.12;
  transition: opacity 0.2s ease;
  border-radius: var(--radius-sm);
}

.plans-calendar-day:hover .plans-day-bar {
  opacity: 0.2;
}

/* Stacked bars for multiple plans */
.plans-day-bar:nth-child(2) { top: 4px; height: calc(100% - 8px); opacity: 0.15; }
.plans-day-bar:nth-child(3) { top: 8px; height: calc(100% - 16px); opacity: 0.18; }
.plans-day-bar:nth-child(4) { top: 12px; height: calc(100% - 24px); opacity: 0.22; }

.plans-day-bar-start {
  border-radius: var(--radius-sm) 0 0 var(--radius-sm);
}

.plans-day-bar-end {
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}

.plans-day-bar-start.plans-day-bar-end {
  border-radius: var(--radius-sm);
}

.plans-day-bar-dot {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 4px;
  border-radius: 50%;
  opacity: 0.7;
  box-shadow: 0 0 4px currentColor;
}

.plans-day-bar-dot-start {
  left: 8px;
}

.plans-day-bar-dot-end {
  right: 8px;
}

/* Completed milestone bar */
.plans-day-bar.completed {
  opacity: 0.06;
}

/* Days grid for this week */
.plans-calendar-week-days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
}

.plans-calendar-day {
  padding: 8px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  cursor: pointer;
  transition: all 0.2s ease;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-height: 72px;
}

.plans-calendar-day:hover {
  border-color: var(--border-hover);
  background: var(--surface-2);
}

.plans-calendar-day.is-draggable {
  cursor: grab;
  border-color: rgba(100, 216, 255, 0.24);
  box-shadow: inset 0 0 0 1px rgba(100, 216, 255, 0.04);
}

.plans-calendar-day.is-draggable:hover {
  border-color: rgba(100, 216, 255, 0.4);
  box-shadow:
    0 8px 22px rgba(100, 216, 255, 0.08),
    inset 0 0 0 1px rgba(100, 216, 255, 0.08);
}

.plans-calendar-day.is-draggable:active {
  cursor: grabbing;
}

.plans-calendar-day.other-month {
  opacity: 0.3;
}

.plans-calendar-day.today {
  border-color: var(--accent);
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.08) 0%, var(--surface) 100%);
}

.plans-calendar-day-num {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 6px;
  position: relative;
  z-index: 1;
}

.plans-calendar-day.today .plans-calendar-day-num {
  background: var(--accent);
  color: var(--bg-deep);
  font-weight: 700;
}

.plans-calendar-day-milestones {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  overflow: hidden;
  position: relative;
  z-index: 1;
}

.plans-calendar-milestone-mini {
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  transition: all 0.15s ease;
  border-left: 2px solid;
  background: var(--surface-2);
  animation: milestoneMiniSlide 0.3s cubic-bezier(0.4, 0, 0.2, 1) backwards;
}

@keyframes milestoneMiniSlide {
  from {
    opacity: 0;
    transform: translateX(-4px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

.plans-calendar-milestone-mini:hover {
  background: var(--surface-3);
  transform: translateX(2px);
}

.plans-calendar-milestone-mini.is-draggable {
  cursor: grab;
  box-shadow: inset 0 0 0 1px rgba(100, 216, 255, 0.06);
}

.plans-calendar-milestone-mini.is-draggable:active {
  cursor: grabbing;
}

.plans-calendar-more {
  font-size: 9px;
  color: var(--text-3);
  margin-top: 2px;
  padding: 1px 4px;
  background: rgba(100, 216, 255, 0.06);
  border-radius: 3px;
  display: inline-flex;
  align-items: center;
  position: relative;
  z-index: 1;
  gap: 2px;
  flex-shrink: 0;
}

/* Plan Detail Panel */
.plans-detail {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 370px;
  background: linear-gradient(175deg, rgba(10, 18, 30, 0.99), rgba(6, 12, 22, 0.99));
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  transform: translateX(100%);
  transition: transform 0.35s cubic-bezier(0.4, 0, 0.2, 1);
  z-index: 10;
}

.plans-detail.open {
  transform: translateX(0);
}

.plans-detail-header {
  padding: 22px 22px 18px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  background: linear-gradient(180deg, rgba(20, 40, 65, 0.5) 0%, transparent 100%);
  position: relative;
}

.plans-detail-header::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: linear-gradient(180deg, var(--accent), rgba(100, 216, 255, 0.3));
  border-radius: 0 3px 3px 0;
}

.plans-detail-header::after {
  content: '';
  position: absolute;
  left: 3px;
  top: 0;
  bottom: 0;
  width: 30%;
  background: linear-gradient(90deg, rgba(100, 216, 255, 0.03), transparent);
  pointer-events: none;
}

.plans-detail-title-wrap {
  flex: 1;
  min-width: 0;
}

.plans-detail-title {
  font-size: 17px;
  font-weight: 800;
  margin-bottom: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: -0.01em;
}

.plans-detail-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 600;
  backdrop-filter: blur(8px);
}

.plans-detail-status.planning {
  background: rgba(100, 184, 255, 0.12);
  color: #64b8ff;
}

.plans-detail-status.active {
  background: rgba(92, 240, 184, 0.12);
  color: #5cf0b8;
}

.plans-detail-status.completed {
  background: rgba(176, 160, 255, 0.12);
  color: #b0a0ff;
}

.plans-detail-status.archived {
  background: rgba(96, 112, 128, 0.12);
  color: #a0a8b0;
}

.plans-detail-close {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  flex-shrink: 0;
}

.plans-detail-close:hover {
  background: rgba(255, 107, 138, 0.1);
  border-color: rgba(255, 107, 138, 0.3);
  color: var(--danger);
  transform: scale(1.05);
}

.plans-detail-body {
  flex: 1;
  overflow-y: auto;
  padding: 22px;
}

.plans-detail-section {
  margin-bottom: 26px;
}

.plans-detail-section-title {
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--text-4);
  margin-bottom: 14px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.plans-detail-section-title svg {
  opacity: 0.6;
}

.plans-detail-desc {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
  padding: 14px;
  background: rgba(8, 14, 24, 0.6);
  border-radius: 10px;
  border: 1px solid var(--border);
}

.plans-detail-projects-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.plans-detail-project {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 12px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 12px;
  color: var(--text-2);
  transition: all 0.2s ease;
}

.plans-detail-project:hover {
  border-color: var(--border-hover);
  background: var(--surface-3);
}

.plans-detail-project svg {
  color: var(--accent);
}

.plans-detail-resources-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.plans-detail-resource {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 12px;
  color: var(--text-2);
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-detail-resource:hover {
  border-color: var(--border-hover);
  background: var(--surface-3);
  color: var(--text);
  transform: translateX(4px);
}

.plans-detail-resource svg {
  color: var(--accent);
}

.plans-detail-resource-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Milestones */
.plans-milestones-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.plans-milestone-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  background: rgba(8, 14, 24, 0.5);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-milestone-item:hover {
  border-color: var(--border-strong);
  background: rgba(12, 22, 38, 0.6);
}

.plans-milestone-checkbox {
  width: 20px;
  height: 20px;
  border-radius: 7px;
  border: 2px solid var(--text-4);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  margin-top: 1px;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-milestone-checkbox:hover {
  border-color: var(--accent);
}

.plans-milestone-checkbox.checked {
  background: linear-gradient(135deg, var(--accent), rgba(100, 216, 255, 0.7));
  border-color: transparent;
  color: #040810;
  box-shadow: 0 2px 10px rgba(100, 216, 255, 0.3);
}

.plans-milestone-content {
  flex: 1;
  min-width: 0;
}

.plans-milestone-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 4px;
}

.plans-milestone-date {
  font-size: 11px;
  color: var(--text-3);
}

.plans-milestone-date.is-draggable {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px dashed rgba(100, 216, 255, 0.18);
  background: rgba(100, 216, 255, 0.04);
  cursor: grab;
  transition: all 0.2s ease;
}

.plans-milestone-date.is-draggable:hover {
  color: var(--accent);
  border-color: rgba(100, 216, 255, 0.34);
  background: rgba(100, 216, 255, 0.08);
}

.plans-milestone-date.is-draggable:active {
  cursor: grabbing;
}

.plans-milestone-date__drag {
  display: inline-flex;
  align-items: center;
  color: rgba(100, 216, 255, 0.82);
}

.plans-milestone-actions {
  display: flex;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.plans-milestone-item:hover .plans-milestone-actions {
  opacity: 1;
}

.plans-milestone-action {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
}

.plans-milestone-action:hover {
  background: var(--surface-2);
  color: var(--text);
  border-color: var(--border-hover);
}

.plans-milestone-action.danger:hover {
  background: rgba(255, 107, 138, 0.12);
  border-color: rgba(255, 107, 138, 0.3);
  color: var(--danger);
}

.plans-add-milestone-btn {
  width: 100%;
  padding: 12px;
  border-radius: 10px;
  border: 1px dashed var(--border-strong);
  background: transparent;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.plans-add-milestone-btn:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

/* Modal */
.plans-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(4, 8, 15, 0.88);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  animation: fadeIn 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

.plans-modal {
  width: 440px;
  max-width: 90vw;
  background: linear-gradient(175deg, rgba(14, 24, 40, 0.98), rgba(8, 14, 26, 0.99));
  border: 1px solid rgba(100, 160, 200, 0.15);
  border-radius: var(--radius-lg);
  box-shadow:
    0 32px 64px rgba(4, 10, 18, 0.7),
    0 0 0 1px rgba(100, 216, 255, 0.05),
    inset 0 1px 0 rgba(255, 255, 255, 0.03);
  animation: modalIn 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-modal.plans-modal-wide {
  width: 540px;
  max-height: 85vh;
}

.plans-modal-body-scroll {
  max-height: calc(85vh - 150px);
  overflow-y: auto;
}

@keyframes modalIn {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(16px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.plans-modal-header {
  padding: 22px 24px 18px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: linear-gradient(180deg, rgba(100, 180, 255, 0.03) 0%, transparent 100%);
}

.plans-modal-title {
  font-size: 16px;
  font-weight: 800;
  background: linear-gradient(135deg, #f0f8ff 0%, #64d8ff 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  letter-spacing: -0.01em;
}

.plans-modal-close {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
}

.plans-modal-close:hover {
  background: rgba(255, 107, 138, 0.1);
  border-color: rgba(255, 107, 138, 0.3);
  color: var(--danger);
  transform: scale(1.05);
}

.plans-modal-body {
  padding: 24px;
}

.plans-field {
  margin-bottom: 20px;
}

.plans-field:last-child {
  margin-bottom: 0;
}

.plans-field-label {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-4);
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.plans-field-input {
  width: 100%;
  height: 44px;
  padding: 0 16px;
  background: rgba(4, 10, 18, 0.7);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  color: var(--text);
  font-size: 13px;
  font-family: inherit;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.plans-field-input:focus {
  outline: none;
  border-color: rgba(100, 216, 255, 0.5);
  background: rgba(6, 14, 26, 0.9);
  box-shadow: 0 0 0 3px rgba(100, 216, 255, 0.08);
}

.plans-field-input::placeholder {
  color: var(--text-4);
}

.plans-field-textarea {
  height: 100px;
  padding: 14px 16px;
  resize: vertical;
  line-height: 1.5;
}

.plans-field-select {
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364d8ff' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 14px center;
  padding-right: 42px;
  cursor: pointer;
}

.plans-field-select:hover {
  border-color: var(--border-hover);
}

.plans-field-select option {
  background: #0a1426;
  color: var(--text);
  padding: 10px;
}

.plans-field-select option:checked {
  background: rgba(100, 216, 255, 0.15);
  color: var(--accent);
}

.plans-field-input-small {
  height: 38px;
  font-size: 12px;
  flex: 1;
  min-width: 0;
}

.plans-field-input-date {
  height: 38px;
  font-size: 12px;
  width: 120px;
  min-width: 100px;
  padding-right: 10px;
  position: relative;
}

/* Date input dark theme styling */
.plans-field-input-date::-webkit-calendar-picker-indicator {
  filter: invert(0.6) sepia(1) saturate(4) hue-rotate(160deg);
  opacity: 0.7;
  cursor: pointer;
  width: 14px;
  height: 14px;
  margin-left: 2px;
  transition: all 0.2s ease;
}

.plans-field-input-date::-webkit-calendar-picker-indicator:hover {
  filter: invert(0.7) sepia(1) saturate(5) hue-rotate(160deg);
  opacity: 1;
}

.plans-field-input-date::-webkit-datetime-edit {
  padding: 0;
}

.plans-field-input-date::-webkit-datetime-edit-fields-wrapper {
  padding: 0;
}

.plans-field-input-date::-webkit-datetime-edit-text {
  color: var(--text-4);
  padding: 0 1px;
}

.plans-field-input-date::-webkit-datetime-edit-month-field,
.plans-field-input-date::-webkit-datetime-edit-day-field,
.plans-field-input-date::-webkit-datetime-edit-year-field {
  color: var(--text);
  background: transparent;
  border-radius: 3px;
  padding: 1px 3px;
}

.plans-field-input-date::-webkit-datetime-edit-month-field:focus,
.plans-field-input-date::-webkit-datetime-edit-day-field:focus,
.plans-field-input-date::-webkit-datetime-edit-year-field:focus {
  background: rgba(100, 216, 255, 0.12);
  color: var(--accent);
  outline: none;
}

.plans-field-input-date:invalid {
  border-color: var(--danger);
}

/* Date range container */
.plans-date-range {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: nowrap;
}

.plans-date-range input[type="date"] {
  flex: 1;
  min-width: 0;
}

.plans-date-range-separator {
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
  padding: 0 2px;
  opacity: 0.6;
}

.plans-btn-small {
  height: 38px;
  padding: 0 16px;
  font-size: 12px;
  border-radius: 10px;
}

/* Form milestone items */
.plans-form-milestones {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
}

.plans-form-milestone-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: rgba(6, 12, 22, 0.5);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  transition: all 0.2s ease;
}

.plans-form-milestone-item:hover {
  border-color: var(--border-strong);
  background: rgba(10, 20, 35, 0.6);
}

.plans-form-milestone-info {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.plans-form-milestone-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plans-form-milestone-date {
  font-size: 11px;
  color: var(--text-3);
  flex-shrink: 0;
}

.plans-form-milestone-remove {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
  flex-shrink: 0;
  padding: 0;
}

.plans-form-milestone-remove:hover {
  background: rgba(255, 107, 138, 0.12);
  border-color: rgba(255, 107, 138, 0.25);
  color: var(--danger);
}

.plans-form-add-milestone {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  background: rgba(4, 10, 18, 0.4);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
}

.plans-form-add-milestone-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.plans-form-add-milestone-row input[type="text"] {
  flex: 1;
}

.plans-form-add-milestone-dates {
  display: flex;
  align-items: center;
  gap: 8px;
}

.plans-form-add-milestone-dates label {
  font-size: 10px;
  color: var(--text-4);
  font-weight: 600;
  min-width: 32px;
}

.plans-form-add-milestone-dates input[type="date"] {
  flex: 1;
  min-width: 0;
}

/* Form resource items */
.plans-form-resources {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.plans-form-resource-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: rgba(6, 12, 22, 0.5);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  transition: all 0.2s ease;
}

.plans-form-resource-item:hover {
  border-color: var(--border-strong);
  background: rgba(10, 20, 35, 0.6);
}

.plans-form-resource-path {
  font-size: 12px;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.plans-modal-footer {
  padding: 18px 24px 24px;
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  border-top: 1px solid var(--border);
  background: linear-gradient(180deg, transparent 0%, rgba(6, 12, 22, 0.3) 100%);
}

/* Project selection */
.plans-project-select {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.plans-project-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.plans-project-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  background: var(--accent-soft);
  border: 1px solid rgba(100, 216, 255, 0.2);
  border-radius: 10px;
  font-size: 12px;
  color: var(--accent);
  transition: all 0.2s ease;
}

.plans-project-tag:hover {
  border-color: rgba(100, 216, 255, 0.35);
}

.plans-project-tag-remove {
  width: 16px;
  height: 16px;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
  padding: 0;
}

.plans-project-tag-remove:hover {
  background: rgba(255, 107, 138, 0.15);
  color: var(--danger);
}

.plans-project-dropdown {
  position: relative;
}

.plans-project-dropdown-select {
  width: 100%;
  height: 40px;
  padding: 0 16px;
  background: rgba(4, 10, 18, 0.6);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364d8ff' stroke-width='2.5'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 14px center;
}

.plans-project-dropdown-select:hover {
  border-color: var(--accent);
  background-color: var(--accent-soft);
}

.plans-project-dropdown-select:focus {
  outline: none;
  border-color: rgba(100, 216, 255, 0.5);
}

.plans-btn {
  padding: 11px 20px;
  border-radius: var(--radius);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  font-family: inherit;
}

.plans-btn:hover {
  background: var(--surface-2);
  border-color: var(--border-hover);
  color: var(--text);
  transform: translateY(-1px);
}

.plans-btn.primary {
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.18), rgba(100, 216, 255, 0.08));
  border-color: rgba(100, 216, 255, 0.35);
  color: var(--accent);
}

.plans-btn.primary:hover {
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.3), rgba(100, 216, 255, 0.15));
  border-color: rgba(100, 216, 255, 0.55);
  box-shadow: 0 6px 24px rgba(100, 216, 255, 0.15);
  transform: translateY(-2px);
}

.plans-btn.danger {
  background: rgba(255, 107, 138, 0.08);
  border-color: rgba(255, 107, 138, 0.25);
  color: var(--danger);
}

.plans-btn.danger:hover {
  background: rgba(255, 107, 138, 0.15);
  border-color: rgba(255, 107, 138, 0.4);
}

/* Detail Footer Actions */
.plans-detail-footer {
  padding: 18px 22px;
  border-top: 1px solid var(--border);
  display: flex;
  gap: 10px;
  background: linear-gradient(180deg, transparent 0%, rgba(6, 12, 22, 0.3) 100%);
}

.plans-detail-footer .plans-btn {
  flex: 1;
}

/* Scrollbar */
.plans-list::-webkit-scrollbar,
.plans-detail-body::-webkit-scrollbar,
.plans-modal-body-scroll::-webkit-scrollbar {
  width: 6px;
}

.plans-list::-webkit-scrollbar-track,
.plans-detail-body::-webkit-scrollbar-track,
.plans-modal-body-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.plans-list::-webkit-scrollbar-thumb,
.plans-detail-body::-webkit-scrollbar-thumb,
.plans-modal-body-scroll::-webkit-scrollbar-thumb {
  background: rgba(80, 120, 160, 0.25);
  border-radius: 3px;
}

.plans-list::-webkit-scrollbar-thumb:hover,
.plans-detail-body::-webkit-scrollbar-thumb:hover,
.plans-modal-body-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(80, 120, 160, 0.4);
}

/* Empty State */
.plans-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  gap: 20px;
  padding: 40px;
}

.plans-empty-icon {
  width: 80px;
  height: 80px;
  border-radius: 24px;
  background: linear-gradient(135deg, rgba(100, 216, 255, 0.1), rgba(100, 216, 255, 0.03));
  border: 1px solid rgba(100, 216, 255, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent);
  box-shadow:
    0 8px 32px rgba(100, 216, 255, 0.08),
    inset 0 1px 0 rgba(255, 255, 255, 0.03);
}

.plans-empty-icon svg {
  width: 36px;
  height: 36px;
  opacity: 0.8;
}

.plans-empty-text {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-2);
}

.plans-empty-hint {
  font-size: 12px;
  color: var(--text-4);
}
`

// ===================== Component =====================
const PlansPage = {
  name: 'PlansPage',
  setup() {
    const plans = Vue.ref([])
    const selectedPlanId = Vue.ref(null)
    const currentYear = Vue.ref(new Date().getFullYear())
    const currentMonth = Vue.ref(new Date().getMonth())

    // Workflow panel expansion state
    const workflowPanelExpanded = Vue.ref(true)
    const planSearchQuery = Vue.ref('')
    const planStatusFilter = Vue.ref('all') // all, planning, active, completed, archived

    // Available projects from mywork plugin
    const availableProjects = Vue.ref([])
    const loadingProjects = Vue.ref(false)
    const actionBusy = Vue.ref('')
    const actionStatus = Vue.ref('通过 Execution Hub 新建任务，也可以拖拽计划卡片、日期格或里程碑日期把上下文带进去。')
    const actionError = Vue.ref('')

    // Modal states
    const showPlanModal = Vue.ref(false)
    const editingPlan = Vue.ref(null)
    const planForm = Vue.ref({ name: '', status: 'planning', projects: [], milestones: [], resources: [] })

    const showMilestoneModal = Vue.ref(false)
    const editingMilestone = Vue.ref(null)
    const milestoneForm = Vue.ref({ title: '', startDate: '', endDate: '' })

    // Temp milestone form for modal
    const tempMilestoneForm = Vue.ref({ title: '', startDate: '', endDate: '' })

    const invokeHost = async (channel, payload = {}) => {
      const ipc = window.electron?.ipcRenderer
      if (!ipc?.invoke) {
        throw new Error('IPC 通道不可用')
      }
      return await ipc.invoke(channel, payload)
    }

    const resolveTemplateTaskDialogService = async () => {
      const bridge = window.__RORY_PLUGIN_SERVICES__
      const resolve = bridge?.resolve
      if (typeof resolve !== 'function') {
        throw new Error('Execution Hub 模板弹窗服务不可用：插件服务桥接未就绪')
      }
      const service = await resolve('execution-hub.template-task-dialog', {
        consumerPluginId: 'mywork'
      })
      const hasDialogApi = typeof service?.getTemplateTaskDialog === 'function'
      const hasOpenTemplateTask = typeof service?.openTemplateTask === 'function'
      if (!service || (!hasDialogApi && !hasOpenTemplateTask)) {
        throw new Error('Execution Hub 模板弹窗服务不可用：未找到 execution-hub.template-task-dialog')
      }
      return service
    }

    const resolveTemplateTaskDialogServiceSync = () => {
      const bridge = window.__RORY_PLUGIN_SERVICES__
      const peek = bridge?.peek
      const service = typeof peek === 'function'
        ? peek('execution-hub.template-task-dialog', { consumerPluginId: 'mywork' })
        : window.__RORY_EXECUTION_HUB__
      const hasOpenTemplateTask = typeof service?.openTemplateTask === 'function'
      const hasBeginTemplateContextDrag = typeof service?.beginTemplateContextDrag === 'function'
      if (!service || !hasOpenTemplateTask || !hasBeginTemplateContextDrag) {
        return null
      }
      return service
    }

    const resolveTaskQueueDialogService = async () => {
      const bridge = window.__RORY_PLUGIN_SERVICES__
      const resolve = bridge?.resolve
      if (typeof resolve !== 'function') {
        throw new Error('Execution Hub 通用任务队列服务不可用：插件服务桥接未就绪')
      }
      const service = await resolve('execution-hub.task-queue', {
        consumerPluginId: 'mywork'
      })
      if (!service || typeof service?.openTaskQueue !== 'function') {
        throw new Error('Execution Hub 通用任务队列服务不可用：未找到 execution-hub.task-queue')
      }
      return service
    }

    // Load projects from mywork plugin
    const loadAvailableProjects = async () => {
      loadingProjects.value = true
      try {
        const res = await invoke('devopsListProjects', { limit: 200 })
        availableProjects.value = Array.isArray(res?.projects) ? res.projects : []
      } catch (e) {
        console.error('[PlansPage] Failed to load projects:', e)
        availableProjects.value = []
      } finally {
        loadingProjects.value = false
      }
    }

    // Load plans
    Vue.onMounted(() => {
      plans.value = loadPlans()
      loadAvailableProjects()
    })

    // Computed
    const selectedPlan = Vue.computed(() => {
      return plans.value.find(p => p.id === selectedPlanId.value) || null
    })

    const selectedPlanLabel = Vue.computed(() => {
      return toSafeString(selectedPlan.value?.name)
    })

    const actionContextText = Vue.computed(() => {
      return selectedPlanLabel.value
        ? `当前计划：${selectedPlanLabel.value}。可直接新建模板任务，也可以把计划上下文拖进 Execution Hub 模板弹窗。`
        : '当前未选择计划。你仍然可以直接从这里创建任务或查看开发流任务列表。'
    })

    const selectedPlanContextBundle = Vue.computed(() => {
      return buildPlanTemplateContextBundle(selectedPlan.value, availableProjects.value)
    })

    const selectedPlanContextSummary = Vue.computed(() => {
      const bundle = selectedPlanContextBundle.value
      if (!bundle) {
        return '计划上下文卡片需先选择计划后才能拖拽；日历日期或里程碑可按当天可识别的上下文直接拖入 Execution Hub 模板弹窗。'
      }
      const projectPath = toSafeString(bundle?.hints?.prefillValues?.projectPath)
      const requirementFile = toSafeString(bundle?.hints?.prefillValues?.requirementFile)
      return [
        requirementFile ? `需求资源：${derivePathName(requirementFile, requirementFile)}` : '未绑定需求资源',
        projectPath ? `项目：${derivePathName(projectPath, projectPath)}` : '未绑定项目路径'
      ].join(' · ')
    })

    const resolvePlanById = (planIdRaw) => {
      const planId = toSafeString(planIdRaw)
      if (!planId) return null
      return plans.value.find((item) => toSafeString(item?.id) === planId) || null
    }

    const getDayMilestoneGroups = (day) => {
      const groups = new Map()
      const dayMilestones = Array.isArray(day?.milestones) ? day.milestones : []
      dayMilestones.forEach((item) => {
        const planId = toSafeString(item?.planId)
        if (!planId) return
        const existing = groups.get(planId) || []
        existing.push(item)
        groups.set(planId, existing)
      })
      return groups
    }

    const resolveDayContextSelection = (day) => {
      const groups = getDayMilestoneGroups(day)
      const entries = Array.from(groups.entries())
        .map(([planId, items]) => ({
          plan: resolvePlanById(planId),
          milestones: Array.isArray(items) ? items : []
        }))
        .filter((item) => item.plan)
      const selectedId = toSafeString(selectedPlan.value?.id)
      if (selectedId) {
        return {
          mode: 'selected',
          plan: selectedPlan.value,
          milestones: groups.get(selectedId) || [],
          entries: [{
            plan: selectedPlan.value,
            milestones: groups.get(selectedId) || []
          }]
        }
      }
      if (entries.length === 1) {
        return {
          mode: 'single',
          plan: entries[0].plan,
          milestones: entries[0].milestones,
          entries
        }
      }
      if (entries.length > 1) {
        return {
          mode: 'multi',
          plan: null,
          milestones: [],
          entries
        }
      }
      return {
        mode: 'none',
        plan: null,
        milestones: [],
        entries: []
      }
    }

    const buildCalendarDayContextBundle = (day) => {
      const selection = resolveDayContextSelection(day)
      if (selection.plan) {
        return buildPlanDateContextBundle(
          selection.plan,
          day?.date,
          availableProjects.value,
          selection.milestones
        )
      }
      if (selection.mode === 'multi') {
        return buildMultiPlanDateContextBundle(selection.entries, day?.date, availableProjects.value)
      }
      return null
    }

    const getCalendarDayContextTitle = (day) => {
      const dateLabel = day?.date ? formatDisplayDate(day.date) : '当前日期'
      const selection = resolveDayContextSelection(day)
      const dayMilestones = Array.isArray(day?.milestones) ? day.milestones : []
      if (selection.plan) {
        const milestoneCount = Array.isArray(selection.milestones) ? selection.milestones.length : 0
        return milestoneCount > 0
          ? `拖拽 ${dateLabel} 的日期上下文（${toSafeString(selection.plan?.name) || '未命名计划'} · ${milestoneCount} 个里程碑）`
          : `拖拽 ${dateLabel} 的日期上下文（${toSafeString(selection.plan?.name) || '未命名计划'}）`
      }
      if (selection.mode === 'multi') {
        const planCount = Array.isArray(selection.entries) ? selection.entries.length : 0
        const milestoneCount = Array.isArray(selection.entries)
          ? selection.entries.reduce((total, item) => total + (Array.isArray(item?.milestones) ? item.milestones.length : 0), 0)
          : 0
        return milestoneCount > 0
          ? `拖拽 ${dateLabel} 的日期上下文（${planCount} 个计划 · ${milestoneCount} 个里程碑）`
          : `拖拽 ${dateLabel} 的日期上下文（${planCount} 个计划）`
      }
      if (!selection.plan) {
        return dayMilestones.length > 0
          ? '先选中一个计划，或直接拖拽具体里程碑条目'
          : '选择计划后可拖拽日期上下文'
      }
      return `拖拽 ${dateLabel} 的日期上下文`
    }

    const buildCalendarMilestoneGroupContextBundle = (plan, milestones, anchorDate = '') => {
      const items = Array.isArray(milestones) ? milestones.filter(Boolean) : []
      if (!plan || !items.length) return null
      if (items.length === 1) {
        return buildPlanMilestoneContextBundle(plan, items[0], availableProjects.value, anchorDate)
      }
      return buildPlanDateContextBundle(plan, anchorDate, availableProjects.value, items)
    }

    const buildContextDragSummary = (prefix, bundle) => {
      const title = toSafeString(bundle?.title) || '未命名上下文'
      return `${prefix} · ${title}`
    }

    const beginContextDrag = (event, bundle, summaryText) => {
      if (!bundle) {
        event?.preventDefault?.()
        return null
      }
      const service = resolveTemplateTaskDialogServiceSync()
      if (!service) {
        actionError.value = 'Execution Hub 模板上下文拖拽服务未就绪，请先打开运行台或重启应用'
        event?.preventDefault?.()
        return null
      }
      try {
        const ref = service.beginTemplateContextDrag(event, bundle, {
          summaryText
        })
        console.info('[ExecutionHubContextDrag] begin', {
          summaryText: ref?.summaryText || summaryText,
          refId: toSafeString(ref?.refId).slice(0, 48),
          types: Array.from(event?.dataTransfer?.types || []).map((item) => String(item || ''))
        })
        actionStatus.value = `已开始拖拽：${ref.summaryText}`
        return ref
      } catch (error) {
        actionError.value = String(error?.message || error || '准备上下文拖拽失败')
        event?.preventDefault?.()
        return null
      }
    }

    const calendarDays = Vue.computed(() => {
      const year = currentYear.value
      const month = currentMonth.value
      const daysInMonth = getMonthDays(year, month)
      const firstDay = getFirstDayOfMonth(year, month)
      const today = new Date()
      today.setHours(0, 0, 0, 0)

      const days = []

      // Previous month days
      const prevMonthDays = getMonthDays(year, month - 1)
      for (let i = firstDay - 1; i >= 0; i--) {
        const day = prevMonthDays - i
        const date = new Date(year, month - 1, day)
        days.push({
          date,
          day,
          otherMonth: true,
          isToday: false,
          milestones: getMilestonesForDate(plans.value, date)
        })
      }

      // Current month days
      for (let i = 1; i <= daysInMonth; i++) {
        const date = new Date(year, month, i)
        const isToday = date.getTime() === today.getTime()
        days.push({
          date,
          day: i,
          otherMonth: false,
          isToday,
          milestones: getMilestonesForDate(plans.value, date)
        })
      }

      // Next month days (fill to 42 = 6 weeks)
      const remaining = 42 - days.length
      for (let i = 1; i <= remaining; i++) {
        const date = new Date(year, month + 1, i)
        days.push({
          date,
          day: i,
          otherMonth: true,
          isToday: false,
          milestones: getMilestonesForDate(plans.value, date)
        })
      }

      return days
    })

    const calendarTitle = Vue.computed(() => {
      const months = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
      return `${currentYear.value}年 ${months[currentMonth.value]}`
    })

    // Compute milestone bars for Git-style continuous display
    const milestoneBars = Vue.computed(() => {
      const bars = []
      const days = calendarDays.value
      if (days.length === 0) return bars

      // Collect all milestones with their date range
      const allMilestones = []
      plans.value.forEach(plan => {
        (plan.milestones || []).forEach(ms => {
          const startDate = ms.startDate || ms.date
          const endDate = ms.endDate || ms.date
          if (!startDate) return

          // Find start and end day index in calendar
          const startIdx = days.findIndex(d => formatDate(d.date) === startDate)
          const endIdx = days.findIndex(d => formatDate(d.date) === endDate)

          if (startIdx !== -1 && endIdx !== -1) {
            allMilestones.push({
              ...ms,
              planId: plan.id,
              planName: plan.name,
              startIdx,
              endIdx,
              // Calculate week row and day offset
              startWeek: Math.floor(startIdx / 7),
              endWeek: Math.floor(endIdx / 7),
              startDayOfWeek: startIdx % 7,
              endDayOfWeek: endIdx % 7
            })
          }
        })
      })

      // Sort by start index, then by duration (longer first)
      allMilestones.sort((a, b) => {
        if (a.startIdx !== b.startIdx) return a.startIdx - b.startIdx
        return (b.endIdx - b.startIdx) - (a.endIdx - a.startIdx)
      })

      // Assign tracks using a greedy algorithm
      const weekTracks = {} // { weekNum: [occupied tracks] }

      allMilestones.forEach(ms => {
        // Find the first available track for all weeks this milestone spans
        let track = 0
        const weeksSpanned = []
        for (let w = ms.startWeek; w <= ms.endWeek; w++) {
          weeksSpanned.push(w)
        }

        // Find track that doesn't conflict
        while (true) {
          let conflict = false
          for (const w of weeksSpanned) {
            const key = `${w}-${track}`
            if (weekTracks[key]) {
              conflict = true
              break
            }
          }
          if (!conflict) break
          track++
        }

        // Mark tracks as occupied
        for (const w of weeksSpanned) {
          weekTracks[`${w}-${track}`] = true
        }

        bars.push({
          ...ms,
          track
        })
      })

      return bars
    })

    // Helpers
    const getMilestonesForDate = (allPlans, date) => {
      const dateStr = formatDate(date)
      const result = []
      allPlans.forEach(plan => {
        (plan.milestones || []).forEach(ms => {
          // Check if date falls within milestone's date range
          const msStartDate = ms.startDate || ms.date // Support legacy single date
          const msEndDate = ms.endDate || ms.date
          if (isDateInRange(date, msStartDate, msEndDate)) {
            result.push({
              ...ms,
              planId: plan.id,
              planName: plan.name,
              planStatus: plan.status,
              isRangeStart: isRangeStart(date, msStartDate),
              isRangeEnd: isRangeEnd(date, msEndDate),
              isRangeMiddle: isDateInRange(date, msStartDate, msEndDate) && !isRangeStart(date, msStartDate) && !isRangeEnd(date, msEndDate)
            })
          }
        })
      })
      return result
    }

    const getStatusLabel = (status) => {
      const labels = { planning: '规划中', active: '进行中', completed: '已完成', archived: '已归档' }
      return labels[status] || status
    }

    // Calendar navigation
    const prevMonth = () => {
      if (currentMonth.value === 0) {
        currentMonth.value = 11
        currentYear.value--
      } else {
        currentMonth.value--
      }
    }

    const nextMonth = () => {
      if (currentMonth.value === 11) {
        currentMonth.value = 0
        currentYear.value++
      } else {
        currentMonth.value++
      }
    }

    const goToToday = () => {
      const today = new Date()
      currentYear.value = today.getFullYear()
      currentMonth.value = today.getMonth()
    }

    // Plan CRUD
    const openCreatePlan = () => {
      editingPlan.value = null
      const today = formatDate(new Date())
      planForm.value = {
        name: '',
        status: 'planning',
        projects: [],
        milestones: [],
        resources: []
      }
      tempMilestoneForm.value = { title: '', startDate: today, endDate: today }
      showPlanModal.value = true
    }

    const openEditPlan = (plan) => {
      editingPlan.value = plan
      const today = formatDate(new Date())
      planForm.value = {
        name: plan.name,
        status: plan.status,
        projects: [...(plan.projects || [])],
        milestones: [...(plan.milestones || [])],
        resources: [...(plan.resources || [])]
      }
      tempMilestoneForm.value = { title: '', startDate: today, endDate: today }
      showPlanModal.value = true
    }

    // Add milestone to form
    const addMilestoneToForm = () => {
      if (!tempMilestoneForm.value.title.trim()) return
      if (!tempMilestoneForm.value.startDate) return

      // Validate date range
      const startDate = new Date(tempMilestoneForm.value.startDate)
      const endDate = tempMilestoneForm.value.endDate ? new Date(tempMilestoneForm.value.endDate) : startDate

      // Auto-correct: if end date is before start date, swap them
      let finalStartDate = tempMilestoneForm.value.startDate
      let finalEndDate = tempMilestoneForm.value.endDate || tempMilestoneForm.value.startDate

      if (tempMilestoneForm.value.endDate && endDate < startDate) {
        finalStartDate = tempMilestoneForm.value.endDate
        finalEndDate = tempMilestoneForm.value.startDate
      }

      planForm.value.milestones.push({
        id: generateMilestoneId(),
        title: tempMilestoneForm.value.title,
        startDate: finalStartDate,
        endDate: finalEndDate,
        completed: false
      })

      // Reset temp form
      const today = formatDate(new Date())
      tempMilestoneForm.value = { title: '', startDate: today, endDate: today }
    }

    // Auto-sync end date when start date changes
    const onStartDateChange = (value) => {
      tempMilestoneForm.value.startDate = value
      // If end date is empty or before start date, auto-fill end date
      if (!tempMilestoneForm.value.endDate || tempMilestoneForm.value.endDate < value) {
        tempMilestoneForm.value.endDate = value
      }
    }

    const removeMilestoneFromForm = (msId) => {
      planForm.value.milestones = planForm.value.milestones.filter(m => m.id !== msId)
    }

    // Resource directory management
    const selectResourceDirectory = async () => {
      // Use electron dialog to select directory
      const ipc = window.electron?.ipcRenderer
      if (!ipc) {
        alert('无法访问文件系统')
        return
      }

      try {
        const result = await ipc.invoke('dialog:showOpenDialog', {
          properties: ['openDirectory', 'createDirectory']
        })
        if (result && !result.canceled && result.filePaths?.length > 0) {
          const path = result.filePaths[0]
          if (!planForm.value.resources.some(r => r.path === path)) {
            planForm.value.resources.push({
              id: `res_${Date.now()}`,
              path,
              name: path.split(/[/\\]/).pop() || path
            })
          }
        }
      } catch (e) {
        console.error('[PlansPage] Failed to select directory:', e)
      }
    }

    const removeResourceFromForm = (resId) => {
      planForm.value.resources = planForm.value.resources.filter(r => r.id !== resId)
    }

    const savePlan = () => {
      if (!planForm.value.name.trim()) return

      if (editingPlan.value) {
        const idx = plans.value.findIndex(p => p.id === editingPlan.value.id)
        if (idx !== -1) {
          plans.value[idx] = {
            ...plans.value[idx],
            name: planForm.value.name,
            status: planForm.value.status,
            projects: planForm.value.projects,
            milestones: planForm.value.milestones,
            resources: planForm.value.resources,
            updatedAt: Date.now()
          }
        }
      } else {
        plans.value.push({
          id: generateId(),
          name: planForm.value.name,
          status: planForm.value.status,
          projects: planForm.value.projects,
          milestones: planForm.value.milestones,
          resources: planForm.value.resources,
          createdAt: Date.now(),
          updatedAt: Date.now()
        })
      }

      savePlans(plans.value)
      showPlanModal.value = false
    }

    const deletePlan = (planId) => {
      if (!confirm('确定要删除这个计划吗？')) return
      plans.value = plans.value.filter(p => p.id !== planId)
      savePlans(plans.value)
      if (selectedPlanId.value === planId) {
        selectedPlanId.value = null
      }
    }

    // Milestone CRUD
    const openCreateMilestone = () => {
      if (!selectedPlan.value) return
      editingMilestone.value = null
      const today = formatDate(new Date())
      milestoneForm.value = { title: '', startDate: today, endDate: today }
      showMilestoneModal.value = true
    }

    const openEditMilestone = (ms) => {
      editingMilestone.value = ms
      // Support legacy single date format
      const startDate = ms.startDate || ms.date || ''
      const endDate = ms.endDate || ms.date || ''
      milestoneForm.value = { title: ms.title, startDate, endDate }
      showMilestoneModal.value = true
    }

    const saveMilestone = () => {
      if (!milestoneForm.value.title.trim()) return
      if (!milestoneForm.value.startDate && !milestoneForm.value.endDate) return
      if (!selectedPlan.value) return

      const planIdx = plans.value.findIndex(p => p.id === selectedPlan.value.id)
      if (planIdx === -1) return

      // Validate and auto-correct date range
      let startDate = milestoneForm.value.startDate
      let endDate = milestoneForm.value.endDate || milestoneForm.value.startDate

      // If end date is before start date, swap them
      if (endDate && startDate && new Date(endDate) < new Date(startDate)) {
        [startDate, endDate] = [endDate, startDate]
      }

      const milestones = [...(plans.value[planIdx].milestones || [])]

      if (editingMilestone.value) {
        const msIdx = milestones.findIndex(m => m.id === editingMilestone.value.id)
        if (msIdx !== -1) {
          milestones[msIdx] = {
            ...milestones[msIdx],
            title: milestoneForm.value.title,
            startDate,
            endDate
          }
        }
      } else {
        milestones.push({
          id: generateMilestoneId(),
          title: milestoneForm.value.title,
          startDate,
          endDate,
          completed: false
        })
      }

      plans.value[planIdx] = { ...plans.value[planIdx], milestones, updatedAt: Date.now() }
      savePlans(plans.value)
      showMilestoneModal.value = false
    }

    const deleteMilestone = (msId) => {
      if (!selectedPlan.value) return
      const planIdx = plans.value.findIndex(p => p.id === selectedPlan.value.id)
      if (planIdx === -1) return

      plans.value[planIdx].milestones = plans.value[planIdx].milestones.filter(m => m.id !== msId)
      plans.value[planIdx].updatedAt = Date.now()
      savePlans(plans.value)
    }

    const toggleMilestoneComplete = (msId) => {
      if (!selectedPlan.value) return
      const planIdx = plans.value.findIndex(p => p.id === selectedPlan.value.id)
      if (planIdx === -1) return

      const ms = plans.value[planIdx].milestones.find(m => m.id === msId)
      if (ms) {
        ms.completed = !ms.completed
        plans.value[planIdx].updatedAt = Date.now()
        savePlans(plans.value)
      }
    }

    // Select plan
    const selectPlan = (plan) => {
      selectedPlanId.value = selectedPlanId.value === plan.id ? null : plan.id
    }

    const closeDetail = () => {
      selectedPlanId.value = null
    }

    const openWorkflowQueue = async () => {
      actionBusy.value = 'queue'
      actionError.value = ''
      try {
        const service = await resolveTaskQueueDialogService()
        await service.openTaskQueue({
          title: '开发流任务队列',
          description: selectedPlanLabel.value
            ? `查看开发流统一任务队列。当前计划：${selectedPlanLabel.value}`
            : '查看开发流当前插件下的统一任务队列。',
          scope: {
            pluginId: 'mywork',
            params: selectedPlan.value
              ? {
                  planId: selectedPlan.value.id,
                  planName: selectedPlan.value.name
                }
              : undefined
          },
          ui: {
            dialogClass: ['mywork-task-queue-dialog']
          }
        })
        actionStatus.value = selectedPlanLabel.value
          ? `已打开开发流统一队列（计划：${selectedPlanLabel.value}）`
          : '已打开开发流统一队列'
      } catch (error) {
        actionError.value = String(error?.message || error || '打开开发流统一队列失败')
      } finally {
        actionBusy.value = ''
      }
    }

    const openNewWorkflowTask = async () => {
      actionBusy.value = 'template'
      actionError.value = ''
      try {
        const service = await resolveTemplateTaskDialogService()
        const res = await invokeHost('execution-hub:listTemplates', { includeDisabled: true })
        const templates = Array.isArray(res?.data) ? res.data : (Array.isArray(res?.templates) ? res.templates : [])
        const templateId = pickAvailableTaskTemplateId(templates)
        if (!templateId) {
          throw new Error('暂无可用的 Execution Hub 模板，请先在运行台模板中心创建并启用模板')
        }
        const result = await service.openTemplateTask({
          title: '新建开发流任务',
          description: selectedPlanLabel.value
            ? `基于当前计划「${selectedPlanLabel.value}」创建 Execution Hub 模板任务。`
            : '创建一个新的开发流模板任务。',
          templateId,
          allowTemplateSelect: true,
          allowTemplateClear: false,
          validateRequired: true,
          bindResource: true,
          hideAside: true,
          acceptContextDrop: true,
          contextBundle: selectedPlanContextBundle.value,
          submitLabel: '创建任务',
          metadata: {
            pluginId: 'mywork',
            action: 'plans-page-create-task',
            originPage: 'plans',
            planId: toSafeString(selectedPlan.value?.id) || undefined,
            planName: selectedPlanLabel.value || undefined
          }
        })
        const taskId = toSafeString(result?.id || result?.taskId)
        actionStatus.value = taskId ? `已创建任务 ${taskId}` : '已创建开发流模板任务'
      } catch (error) {
        const message = String(error?.message || error || '')
        if (message === TEMPLATE_DIALOG_CANCELED_MESSAGE) {
          actionStatus.value = '已取消新建任务'
        } else {
          actionError.value = message || '打开模板弹窗失败'
        }
      } finally {
        actionBusy.value = ''
      }
    }

    const handlePlanContextDragStart = (event) => {
      actionError.value = ''
      const bundle = selectedPlanContextBundle.value
      if (!bundle) {
        actionError.value = '请先选择一个计划，再拖拽计划上下文'
        event?.preventDefault?.()
        return
      }
      beginContextDrag(event, bundle, buildContextDragSummary('MyWork 计划上下文', bundle))
    }

    const handlePlanContextDragEnd = () => {
      if (!actionError.value) {
        actionStatus.value = selectedPlanLabel.value
          ? `计划上下文已就绪，可拖到 Execution Hub 模板弹窗继续使用（计划：${selectedPlanLabel.value}）`
          : '计划上下文拖拽已结束'
      }
    }

    const handleCalendarDayDragStart = (event, day) => {
      actionError.value = ''
      const bundle = buildCalendarDayContextBundle(day)
      if (!bundle) {
        actionError.value = '这个日期当前缺少可识别的计划上下文，请先选中一个计划，或直接拖拽具体里程碑'
        event?.preventDefault?.()
        return
      }
      beginContextDrag(event, bundle, buildContextDragSummary('MyWork 日期上下文', bundle))
    }

    const handleCalendarDayDragEnd = (day) => {
      if (actionError.value) return
      const dateLabel = day?.date ? formatDisplayDate(day.date) : '当前日期'
      actionStatus.value = `日期上下文已就绪，可拖到 Execution Hub 模板弹窗继续使用（${dateLabel}）`
    }

    const handleMilestoneContextDragStart = (event, plan, milestone, anchorDate = '') => {
      actionError.value = ''
      const bundle = buildPlanMilestoneContextBundle(plan, milestone, availableProjects.value, anchorDate)
      if (!bundle) {
        actionError.value = '当前里程碑无法生成拖拽上下文'
        event?.preventDefault?.()
        return
      }
      beginContextDrag(event, bundle, buildContextDragSummary('MyWork 里程碑上下文', bundle))
    }

    const handleMilestoneContextDragEnd = (milestone) => {
      if (actionError.value) return
      const title = toSafeString(milestone?.title) || '里程碑'
      actionStatus.value = `里程碑上下文已就绪，可拖到 Execution Hub 模板弹窗继续使用（${title}）`
    }

    const handleCalendarMilestoneGroupDragStart = (event, plan, milestones, anchorDate = '') => {
      actionError.value = ''
      const bundle = buildCalendarMilestoneGroupContextBundle(plan, milestones, anchorDate)
      if (!bundle) {
        actionError.value = '当前日期下的里程碑无法生成拖拽上下文'
        event?.preventDefault?.()
        return
      }
      beginContextDrag(event, bundle, buildContextDragSummary('MyWork 里程碑上下文', bundle))
    }

    const handleCalendarMilestoneGroupDragEnd = (milestones) => {
      if (actionError.value) return
      const items = Array.isArray(milestones) ? milestones.filter(Boolean) : []
      const label = items.length === 1
        ? (toSafeString(items[0]?.title) || '里程碑')
        : `${items.length} 个里程碑`
      actionStatus.value = `里程碑上下文已就绪，可拖到 Execution Hub 模板弹窗继续使用（${label}）`
    }

    const renderActionStrip = () => Vue.h('div', {
      class: ['plans-workflow-panel', workflowPanelExpanded.value ? 'is-expanded' : '']
    }, [
      // Header (clickable)
      Vue.h('div', {
        class: 'plans-workflow-header',
        onClick: () => { workflowPanelExpanded.value = !workflowPanelExpanded.value }
      }, [
        Vue.h('div', { class: 'plans-workflow-header-left' }, [
          Vue.h('div', { class: 'plans-workflow-icon', innerHTML: Icons.workflow }),
          Vue.h('div', { class: 'plans-workflow-title-group' }, [
            Vue.h('div', { class: 'plans-workflow-title' }, '开发流任务入口'),
            Vue.h('div', { class: 'plans-workflow-subtitle' }, selectedPlanLabel.value || '选择计划以启用上下文')
          ])
        ]),
        Vue.h('div', { class: 'plans-workflow-toggle', innerHTML: workflowPanelExpanded.value ? Icons.chevronUp : Icons.chevronDown })
      ]),
      // Body (collapsible)
      Vue.h('div', { class: 'plans-workflow-body' }, [
        Vue.h('div', { class: 'plans-workflow-content' }, [
          // Info section
          Vue.h('div', { class: 'plans-workflow-info' }, [
            actionError.value
              ? Vue.h('div', { class: 'plans-workflow-error' }, actionError.value)
              : Vue.h('div', { class: 'plans-workflow-status' }, actionStatus.value)
          ]),
          // Context card (draggable)
          Vue.h('div', {
            class: ['plans-workflow-context-card', selectedPlanContextBundle.value ? 'is-ready' : 'is-disabled'],
            draggable: Boolean(selectedPlanContextBundle.value),
            title: selectedPlanContextBundle.value
              ? '拖拽当前计划上下文到 Execution Hub 模板弹窗'
              : '选择计划后可拖拽上下文',
            onDragstart: handlePlanContextDragStart,
            onDragend: handlePlanContextDragEnd
          }, [
            Vue.h('div', { class: 'plans-workflow-context-card__eyebrow' }, [
              Vue.h('span', { innerHTML: Icons.drag }),
              '拖拽上下文'
            ]),
            Vue.h('div', { class: 'plans-workflow-context-card__title' }, selectedPlanLabel.value || '未选择计划'),
            Vue.h('div', { class: 'plans-workflow-context-card__hint' }, selectedPlanContextSummary.value)
          ]),
          // Actions
          Vue.h('div', { class: 'plans-workflow-actions' }, [
            Vue.h('button', {
              class: ['plans-workflow-btn', 'primary'],
              type: 'button',
              disabled: actionBusy.value === 'template' || actionBusy.value === 'queue',
              onClick: (e) => {
                e.stopPropagation()
                void openNewWorkflowTask()
              }
            }, actionBusy.value === 'template' ? '打开中...' : '新建任务'),
            Vue.h('button', {
              class: 'plans-workflow-btn',
              type: 'button',
              disabled: actionBusy.value === 'template' || actionBusy.value === 'queue',
              onClick: (e) => {
                e.stopPropagation()
                void openWorkflowQueue()
              }
            }, actionBusy.value === 'queue' ? '打开中...' : '开发流任务')
          ])
        ])
      ])
    ])

    // Render
    return () => {
      const weekdays = ['日', '一', '二', '三', '四', '五', '六']

      return Vue.h('div', { class: 'plans-app' }, [
        // Inject styles
        Vue.h('style', null, styles),

        // Sidebar
        Vue.h('div', { class: 'plans-sidebar' }, [
          Vue.h('div', { class: 'plans-sidebar-header' }, [
            Vue.h('div', { class: 'plans-sidebar-title' }, '计划'),
            Vue.h('button', { class: 'plans-add-btn', onClick: openCreatePlan }, [
              Vue.h('span', { innerHTML: Icons.plus }),
              '新建计划'
            ])
          ]),

          Vue.h('div', { class: 'plans-sidebar-content' }, [
            // Search Box
            Vue.h('div', { class: 'plans-search-box' }, [
              Vue.h('span', { class: 'plans-search-icon', innerHTML: Icons.search }),
              Vue.h('input', {
                class: 'plans-search-input',
                type: 'text',
                placeholder: '搜索计划...',
                value: planSearchQuery.value,
                onInput: (e) => { planSearchQuery.value = e.target.value }
              })
            ]),

            // Filter Chips
            Vue.h('div', { class: 'plans-filter-bar' }, [
              { key: 'all', label: '全部' },
              { key: 'planning', label: '规划中' },
              { key: 'active', label: '进行中' },
              { key: 'completed', label: '已完成' }
            ].map(filter => Vue.h('div', {
              class: ['plans-filter-chip', planStatusFilter.value === filter.key ? 'active' : ''],
              onClick: () => { planStatusFilter.value = filter.key }
            }, filter.label))),

            // Stats Overview
            plans.value.length > 0 && Vue.h('div', { class: 'plans-stats' }, [
              Vue.h('div', { class: 'plans-stat-item' }, [
                Vue.h('div', { class: 'plans-stat-dot', style: { background: '#64b8ff' } }),
                Vue.h('span', null, '共'),
                Vue.h('span', { class: 'plans-stat-value' }, plans.value.length),
                Vue.h('span', null, '个')
              ]),
              Vue.h('div', { class: 'plans-stat-item' }, [
                Vue.h('div', { class: 'plans-stat-dot', style: { background: '#5cf0b8' } }),
                Vue.h('span', { class: 'plans-stat-value' }, plans.value.filter(p => p.status === 'active').length),
                Vue.h('span', null, '进行中')
              ])
            ]),

            // Plans List with filtering
            (() => {
              const query = planSearchQuery.value.toLowerCase().trim()
              const statusFilter = planStatusFilter.value
              const filteredPlans = plans.value.filter(plan => {
                const matchQuery = !query || plan.name.toLowerCase().includes(query)
                const matchStatus = statusFilter === 'all' || (plan.status || 'planning') === statusFilter
                return matchQuery && matchStatus
              })

              if (plans.value.length === 0) {
                return Vue.h('div', { class: 'plans-empty-enhanced' }, [
                  Vue.h('div', { class: 'plans-empty-illustration', innerHTML: Icons.calendar }),
                  Vue.h('div', { class: 'plans-empty-title' }, '还没有计划'),
                  Vue.h('div', { class: 'plans-empty-desc' }, '创建一个计划来管理您的项目里程碑和资源'),
                  Vue.h('button', { class: 'plans-empty-action', onClick: openCreatePlan }, [
                    Vue.h('span', { innerHTML: Icons.plus, style: 'width:14px;height:14px;margin-right:6px;' }),
                    '创建第一个计划'
                  ])
                ])
              }

              if (filteredPlans.length === 0) {
                return Vue.h('div', { class: 'plans-no-results' }, [
                  Vue.h('span', { innerHTML: Icons.search }),
                  query ? `未找到包含"${query}"的计划` : '没有符合条件的计划'
                ])
              }

              return Vue.h('div', { class: 'plans-list' }, filteredPlans.map((plan, index) => {
                const planColor = getPlanColor(plan.id)
                const status = plan.status || 'planning'
                const milestones = plan.milestones || []
                const completedMilestones = milestones.filter(m => m.completed).length
                const progress = milestones.length > 0 ? Math.round((completedMilestones / milestones.length) * 100) : 0

                return Vue.h('div', {
                  key: plan.id,
                  class: ['plan-item', selectedPlanId.value === plan.id ? 'active' : ''],
                  style: { borderLeftColor: planColor.border },
                  onClick: () => selectPlan(plan)
                }, [
                  Vue.h('div', { class: 'plan-item-header' }, [
                    Vue.h('div', { class: ['plan-status-badge', status] }, [
                      Vue.h('div', { class: 'plan-status-dot', style: { background: 'currentColor' } }),
                      status === 'planning' ? '规划中' : status === 'active' ? '进行中' : status === 'completed' ? '已完成' : '已归档'
                    ]),
                    Vue.h('div', { class: 'plan-item-name' }, plan.name),
                    Vue.h('div', { class: 'plan-item-actions' }, [
                      Vue.h('button', {
                        class: 'plan-item-action-btn',
                        onClick: (e) => { e.stopPropagation(); openEditPlan(plan) }
                      }, [Vue.h('span', { innerHTML: Icons.edit, style: 'width:14px;height:14px;' })]),
                      Vue.h('button', {
                        class: 'plan-item-action-btn danger',
                        onClick: (e) => { e.stopPropagation(); deletePlan(plan.id) }
                      }, [Vue.h('span', { innerHTML: Icons.trash, style: 'width:14px;height:14px;' })])
                    ])
                  ]),
                  milestones.length > 0 && Vue.h('div', { class: 'plan-item-progress' }, [
                    Vue.h('div', { class: 'plan-item-progress-bar' }, [
                      Vue.h('div', {
                        class: 'plan-item-progress-fill',
                        style: { width: `${progress}%`, background: planColor.border }
                      })
                    ]),
                    Vue.h('div', { style: 'font-size:10px;color:var(--text-3);margin-top:4px;' }, `${completedMilestones}/${milestones.length} 里程碑`)
                  ]),
                  Vue.h('div', { class: 'plan-item-meta' }, [
                    Vue.h('div', { class: 'plan-item-projects' }, [
                      Vue.h('span', { innerHTML: Icons.folder, style: 'width:12px;height:12px;' }),
                      plan.projects?.length || 0
                  ]),
                  Vue.h('div', { class: 'plan-item-milestones' }, [
                    Vue.h('span', { innerHTML: Icons.milestone, style: 'width:12px;height:12px;' }),
                    milestones.length
                  ]),
                  Vue.h('div', { class: 'plan-item-resources' }, [
                    Vue.h('span', { innerHTML: Icons.folderOpen, style: 'width:12px;height:12px;' }),
                    plan.resources?.length || 0
                  ])
                ])
              ])
            }))
          })()
          ])
        ]),

        // Main content
        Vue.h('div', { class: 'plans-main' }, [
          Vue.h('div', { class: 'plans-main-inner' }, [
            renderActionStrip(),
            plans.value.length === 0
              ? Vue.h('div', { class: 'plans-empty' }, [
                  Vue.h('div', { class: 'plans-empty-icon', innerHTML: Icons.calendar }),
                  Vue.h('div', { class: 'plans-empty-text' }, '还没有计划'),
                  Vue.h('div', { class: 'plans-empty-hint' }, '创建一个计划来管理您的项目里程碑')
                ])
              : Vue.h('div', { class: 'plans-calendar-wrap' }, [
              // Calendar header
              Vue.h('div', { class: 'plans-calendar-header' }, [
                Vue.h('div', { class: 'plans-calendar-nav' }, [
                  Vue.h('button', { class: 'plans-calendar-nav-btn', onClick: prevMonth, innerHTML: Icons.chevronLeft }),
                  Vue.h('div', { class: 'plans-calendar-title' }, calendarTitle.value),
                  Vue.h('button', { class: 'plans-calendar-nav-btn', onClick: nextMonth, innerHTML: Icons.chevronRight })
                ]),
                Vue.h('button', { class: 'plans-calendar-today-btn', onClick: goToToday }, '今天')
              ]),

              // Plan color legend
              plans.value.length > 0 && Vue.h('div', { class: 'plans-calendar-legend' }, [
                Vue.h('span', { class: 'plans-calendar-legend-label' }, '计划：'),
                Vue.h('div', { class: 'plans-calendar-legend-items' },
                  plans.value.slice(0, 6).map(plan => {
                    const planColor = getPlanColor(plan.id)
                    return Vue.h('div', {
                      class: 'plans-calendar-legend-item',
                      onClick: () => selectPlan(plan)
                    }, [
                      Vue.h('div', {
                        class: 'plans-calendar-legend-dot',
                        style: { background: planColor.border }
                      }),
                      Vue.h('span', { class: 'plans-calendar-legend-name' }, plan.name)
                    ])
                  })
                )
              ]),

              // Calendar
              Vue.h('div', { class: 'plans-calendar' }, [
                // Weekdays
                Vue.h('div', { class: 'plans-calendar-weekdays' },
                  weekdays.map(d => Vue.h('div', { class: 'plans-calendar-weekday' }, d))
                ),

                // Days container - organized by weeks for proper bar overlay
                Vue.h('div', { class: 'plans-calendar-days-wrap' },
                  (() => {
                    const weeks = []
                    const totalWeeks = 6 // Always 6 weeks

                    for (let weekNum = 0; weekNum < totalWeeks; weekNum++) {
                      const weekStartIdx = weekNum * 7
                      const weekEndIdx = weekStartIdx + 7
                      const weekDays = calendarDays.value.slice(weekStartIdx, weekEndIdx)

                      // Get bars for this week
                      const weekBars = milestoneBars.value.filter(bar =>
                        bar.startWeek <= weekNum && bar.endWeek >= weekNum
                      ).map(bar => {
                        const planColor = getPlanColor(bar.planId)
                        const isFirstWeek = weekNum === bar.startWeek
                        const isLastWeek = weekNum === bar.endWeek

                        const startDay = isFirstWeek ? bar.startDayOfWeek : 0
                        const endDay = isLastWeek ? bar.endDayOfWeek : 6

                        // Calculate position: each day takes (100% - 6*gap) / 7 + gap
                        // gap = 6px, so total gaps = 6px * 6 = 36px
                        // dayWidth = (100% - 36px) / 7
                        const gap = 6
                        const totalGap = gap * 6
                        const leftPercent = startDay * (100 - totalGap * 100 / 100) / 7 + startDay * gap
                        const widthPercent = (endDay - startDay + 1) * (100 - totalGap) / 7 + (endDay - startDay) * gap

                        return Vue.h('div', {
                          class: [
                            'plans-milestone-bar',
                            isFirstWeek && !isLastWeek ? 'bar-start' : '',
                            isLastWeek && !isFirstWeek ? 'bar-end' : '',
                            isFirstWeek && isLastWeek ? 'bar-start bar-end' : '',
                            !isFirstWeek && !isLastWeek ? 'bar-middle' : '',
                            bar.completed ? 'completed' : ''
                          ],
                          style: {
                            left: `calc(${startDay} * (100% - 36px) / 7 + ${startDay} * ${gap}px)`,
                            width: `calc((${endDay - startDay + 1}) * (100% - 36px) / 7 + ${endDay - startDay} * ${gap}px)`,
                            top: `${bar.track * 5}px`,
                            background: planColor.bar,
                            '--bar-color': planColor.border,
                            '--bar-glow': planColor.glow
                          },
                          title: bar.title,
                          onClick: (e) => {
                            e.stopPropagation()
                            selectedPlanId.value = bar.planId
                          }
                        })
                      })

                      weeks.push(
                        Vue.h('div', { class: 'plans-calendar-week' }, [
                          // Bars layer for this week
                          Vue.h('div', { class: 'plans-calendar-week-bars' }, weekBars),
                          // Days layer for this week
                          Vue.h('div', { class: 'plans-calendar-week-days' },
                            weekDays.map((day, dayIndex) => {
                              // 按 planId 分组里程碑
                              const groupedByPlan = {}
                              day.milestones.forEach(ms => {
                                if (!groupedByPlan[ms.planId]) {
                                  groupedByPlan[ms.planId] = []
                                }
                                groupedByPlan[ms.planId].push(ms)
                              })

                              const planGroups = Object.entries(groupedByPlan)
                              const animDelay = (weekNum * 7 + dayIndex) * 15
                              const dayContextBundle = buildCalendarDayContextBundle(day)
                              const canDragDayContext = Boolean(dayContextBundle)
                              const dayDragTitle = getCalendarDayContextTitle(day)

                              return Vue.h('div', {
                                class: [
                                  'plans-calendar-day',
                                  day.otherMonth ? 'other-month' : '',
                                  day.isToday ? 'today' : '',
                                  canDragDayContext ? 'is-draggable' : ''
                                ],
                                style: { animationDelay: `${animDelay}ms` },
                                draggable: canDragDayContext,
                                title: dayDragTitle,
                                onDragstart: (event) => handleCalendarDayDragStart(event, day),
                                onDragend: () => handleCalendarDayDragEnd(day)
                              }, [
                                // Background bars layer
                                ...(() => {
                                  const dayDate = new Date(day.fullDate)
                                  dayDate.setHours(0, 0, 0, 0)
                                  return planGroups.slice(0, 4).map(([planId, milestones]) => {
                                    const planColor = getPlanColor(planId)
                                    // Find if any milestone covers this day
                                    const coveringMs = milestones.find(ms => {
                                      const start = ms.startDate ? new Date(ms.startDate) : null
                                      const end = ms.endDate ? new Date(ms.endDate) : null
                                      if (!start && !end) return false
                                      if (start) start.setHours(0, 0, 0, 0)
                                      if (end) end.setHours(0, 0, 0, 0)
                                      if (start && end) {
                                        return dayDate >= start && dayDate <= end
                                      }
                                      if (start) return dayDate.getTime() === start.getTime()
                                      if (end) return dayDate.getTime() === end.getTime()
                                      return false
                                    })
                                    if (!coveringMs) return null

                                    const start = coveringMs.startDate ? new Date(coveringMs.startDate) : null
                                    const end = coveringMs.endDate ? new Date(coveringMs.endDate) : null
                                    if (start) start.setHours(0, 0, 0, 0)
                                    if (end) end.setHours(0, 0, 0, 0)

                                    const isStart = start && dayDate.getTime() === start.getTime()
                                    const isEnd = end && dayDate.getTime() === end.getTime()

                                    return Vue.h('div', {
                                      class: [
                                        'plans-day-bar',
                                        isStart && 'plans-day-bar-start',
                                        isEnd && 'plans-day-bar-end',
                                        coveringMs.status === 'completed' && 'completed'
                                      ].filter(Boolean),
                                      style: { background: planColor.bar }
                                    }, [
                                      isStart && Vue.h('div', {
                                        class: ['plans-day-bar-dot', 'plans-day-bar-dot-start'],
                                        style: { background: planColor.border }
                                      }),
                                      isEnd && Vue.h('div', {
                                        class: ['plans-day-bar-dot', 'plans-day-bar-dot-end'],
                                        style: { background: planColor.border }
                                      })
                                    ].filter(Boolean))
                                  }).filter(Boolean)
                                })(),
                                Vue.h('div', { class: 'plans-calendar-day-num' }, day.day),
                                planGroups.length > 0 && Vue.h('div', { class: 'plans-calendar-day-milestones' },
                                  planGroups.slice(0, 3).map(([planId, milestones], idx) => {
                                    const planColor = getPlanColor(planId)
                                    const titles = milestones.map(ms => ms.title).join(' ｜ ')
                                    const planRecord = resolvePlanById(planId)
                                    const milestoneBundle = buildCalendarMilestoneGroupContextBundle(planRecord, milestones, formatDate(day.date))
                                    return Vue.h('div', {
                                      class: ['plans-calendar-milestone-mini', milestoneBundle ? 'is-draggable' : ''],
                                      style: {
                                        background: planColor.bg,
                                        borderLeftColor: planColor.border,
                                        animationDelay: `${animDelay + 100 + idx * 50}ms`
                                      },
                                      title: milestoneBundle
                                        ? `拖拽 ${titles || '里程碑'} 到 Execution Hub 模板弹窗`
                                        : titles,
                                      draggable: Boolean(milestoneBundle),
                                      onClick: (e) => {
                                        e.stopPropagation()
                                        selectedPlanId.value = planId
                                      },
                                      onDragstart: (event) => {
                                        event.stopPropagation()
                                        handleCalendarMilestoneGroupDragStart(event, planRecord, milestones, formatDate(day.date))
                                      },
                                      onDragend: (event) => {
                                        event.stopPropagation()
                                        handleCalendarMilestoneGroupDragEnd(milestones)
                                      }
                                    }, titles.slice(0, 20))
                                  })
                                ),
                                planGroups.length > 3 && Vue.h('div', { class: 'plans-calendar-more' }, `+${planGroups.length - 3}`)
                              ])
                            })
                          )
                        ])
                      )
                    }

                    return weeks
                  })()
                )
              ])
              ])
          ])
        ]),

        // Detail panel
        selectedPlan.value && Vue.h('div', { class: ['plans-detail', 'open'] }, [
          Vue.h('div', { class: 'plans-detail-header' }, [
            Vue.h('div', { class: 'plans-detail-title-wrap' }, [
              Vue.h('div', {
                class: 'plans-detail-title',
                style: {
                  background: `linear-gradient(135deg, rgba(232, 246, 255, 0.9), ${getPlanColor(selectedPlan.value.id).text})`,
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text'
                }
              }, selectedPlan.value.name),
              Vue.h('div', {
                class: ['plans-detail-status'],
                style: {
                  background: getPlanColor(selectedPlan.value.id).bg,
                  color: getPlanColor(selectedPlan.value.id).text
                }
              }, [
                Vue.h('div', {
                  class: 'plan-status-dot',
                  style: {
                    width: '6px',
                    height: '6px',
                    background: getPlanColor(selectedPlan.value.id).border,
                    boxShadow: `0 0 6px ${getPlanColor(selectedPlan.value.id).glow}`
                  }
                }),
                getStatusLabel(selectedPlan.value.status)
              ])
            ]),
            Vue.h('button', { class: 'plans-detail-close', onClick: closeDetail, innerHTML: Icons.x })
          ]),

          Vue.h('div', { class: 'plans-detail-body' }, [
            // Projects
            selectedPlan.value.projects?.length > 0 && Vue.h('div', { class: 'plans-detail-section' }, [
              Vue.h('div', { class: 'plans-detail-section-title' }, [
                Vue.h('span', { innerHTML: Icons.link }),
                '关联项目'
              ]),
              Vue.h('div', { class: 'plans-detail-projects-list' },
                selectedPlan.value.projects.map(p =>
                  Vue.h('div', { class: 'plans-detail-project' }, [
                    Vue.h('span', { innerHTML: Icons.folder }),
                    p.name || p
                  ])
                )
              )
            ]),

            // Resources
            selectedPlan.value.resources?.length > 0 && Vue.h('div', { class: 'plans-detail-section' }, [
              Vue.h('div', { class: 'plans-detail-section-title' }, [
                Vue.h('span', { innerHTML: Icons.folderOpen }),
                '资源目录'
              ]),
              Vue.h('div', { class: 'plans-detail-resources-list' },
                selectedPlan.value.resources.map(r =>
                  Vue.h('div', {
                    class: 'plans-detail-resource',
                    title: r.path,
                    onClick: () => {
                      // Open directory in file explorer
                      const ipc = window.electron?.ipcRenderer
                      if (ipc) {
                        ipc.invoke('shell:openPath', r.path)
                      }
                    }
                  }, [
                    Vue.h('span', { innerHTML: Icons.folder }),
                    Vue.h('span', { class: 'plans-detail-resource-name' }, r.name || r.path)
                  ])
                )
              )
            ]),

            // Milestones
            Vue.h('div', { class: 'plans-detail-section' }, [
              Vue.h('div', { class: 'plans-detail-section-title' }, [
                Vue.h('span', { innerHTML: Icons.milestone }),
                '里程碑'
              ]),
              Vue.h('div', { class: 'plans-milestones-list' }, [
                ...(selectedPlan.value.milestones || []).map(ms => {
                  const planColor = getPlanColor(selectedPlan.value.id)
                  return Vue.h('div', { class: 'plans-milestone-item' }, [
                    Vue.h('div', {
                      class: ['plans-milestone-checkbox', ms.completed ? 'checked' : ''],
                      style: ms.completed ? {
                        background: planColor.border,
                        borderColor: planColor.border
                      } : {},
                      onClick: () => toggleMilestoneComplete(ms.id)
                    }, ms.completed && Vue.h('span', { innerHTML: Icons.check })),
                    Vue.h('div', { class: 'plans-milestone-content' }, [
                      Vue.h('div', { class: 'plans-milestone-name', style: ms.completed ? 'text-decoration:line-through;opacity:0.6;' : '' }, ms.title),
                      Vue.h('div', {
                        class: ['plans-milestone-date', 'is-draggable'],
                        draggable: true,
                        title: '拖拽这个里程碑日期上下文到 Execution Hub 模板弹窗',
                        onDragstart: (event) => handleMilestoneContextDragStart(event, selectedPlan.value, ms, ms.startDate || ms.date),
                        onDragend: () => handleMilestoneContextDragEnd(ms)
                      }, [
                        Vue.h('span', { class: 'plans-milestone-date__drag', innerHTML: Icons.drag }),
                        formatDisplayDateRange(ms.startDate || ms.date, ms.endDate || ms.date)
                      ])
                    ]),
                    Vue.h('div', { class: 'plans-milestone-actions' }, [
                      Vue.h('button', { class: 'plans-milestone-action', onClick: () => openEditMilestone(ms), innerHTML: Icons.edit }),
                      Vue.h('button', { class: 'plans-milestone-action danger', onClick: () => deleteMilestone(ms.id), innerHTML: Icons.trash })
                    ])
                  ])
                }),
                Vue.h('button', { class: 'plans-add-milestone-btn', onClick: openCreateMilestone }, [
                  Vue.h('span', { innerHTML: Icons.plus }),
                  '添加里程碑'
                ])
              ])
            ])
          ]),

          Vue.h('div', { class: 'plans-detail-footer' }, [
            Vue.h('button', { class: 'plans-btn', onClick: () => openEditPlan(selectedPlan.value) }, [
              Vue.h('span', { innerHTML: Icons.edit, style: 'margin-right:6px;' }),
              '编辑'
            ]),
            Vue.h('button', { class: 'plans-btn danger', onClick: () => deletePlan(selectedPlan.value.id) }, [
              Vue.h('span', { innerHTML: Icons.trash, style: 'margin-right:6px;' }),
              '删除'
            ])
          ])
        ]),

        // Plan Modal
        showPlanModal.value && Vue.h('div', { class: 'plans-modal-backdrop', onClick: () => showPlanModal.value = false }, [
          Vue.h('div', { class: 'plans-modal plans-modal-wide', onClick: e => e.stopPropagation() }, [
            Vue.h('div', { class: 'plans-modal-header' }, [
              Vue.h('div', { class: 'plans-modal-title' }, editingPlan.value ? '编辑计划' : '新建计划'),
              Vue.h('button', { class: 'plans-modal-close', onClick: () => showPlanModal.value = false, innerHTML: Icons.x })
            ]),
            Vue.h('div', { class: 'plans-modal-body plans-modal-body-scroll' }, [
              // Basic Info Section
              Vue.h('div', { class: 'plans-field' }, [
                Vue.h('label', { class: 'plans-field-label' }, '计划名称'),
                Vue.h('input', {
                  class: 'plans-field-input',
                  type: 'text',
                  placeholder: '输入计划名称',
                  value: planForm.value.name,
                  onInput: e => planForm.value.name = e.target.value
                })
              ]),
              Vue.h('div', { class: 'plans-field' }, [
                Vue.h('label', { class: 'plans-field-label' }, '状态'),
                Vue.h('select', {
                  class: ['plans-field-input', 'plans-field-select'],
                  value: planForm.value.status,
                  onChange: e => planForm.value.status = e.target.value
                }, [
                  Vue.h('option', { value: 'planning' }, '规划中'),
                  Vue.h('option', { value: 'active' }, '进行中'),
                  Vue.h('option', { value: 'completed' }, '已完成'),
                  Vue.h('option', { value: 'archived' }, '已归档')
                ])
              ]),

              // Milestones Section
              Vue.h('div', { class: 'plans-field' }, [
                Vue.h('label', { class: 'plans-field-label' }, [
                  Vue.h('span', { innerHTML: Icons.milestone, style: 'width:14px;height:14px;margin-right:6px;' }),
                  '里程碑'
                ]),
                // Existing milestones
                planForm.value.milestones.length > 0 && Vue.h('div', { class: 'plans-form-milestones' },
                  planForm.value.milestones.map(ms => Vue.h('div', { class: 'plans-form-milestone-item' }, [
                    Vue.h('div', { class: 'plans-form-milestone-info' }, [
                      Vue.h('span', { class: 'plans-form-milestone-title' }, ms.title),
                      Vue.h('span', { class: 'plans-form-milestone-date' }, formatDisplayDateRange(ms.startDate, ms.endDate))
                    ]),
                    Vue.h('button', {
                      class: 'plans-form-milestone-remove',
                      onClick: () => removeMilestoneFromForm(ms.id),
                      innerHTML: Icons.x
                    })
                  ]))
                ),
                // Add milestone form
                Vue.h('div', { class: 'plans-form-add-milestone' }, [
                  Vue.h('div', { class: 'plans-form-add-milestone-row' }, [
                    Vue.h('input', {
                      class: 'plans-field-input plans-field-input-small',
                      type: 'text',
                      placeholder: '里程碑名称',
                      value: tempMilestoneForm.value.title,
                      onInput: e => tempMilestoneForm.value.title = e.target.value
                    })
                  ]),
                  Vue.h('div', { class: 'plans-form-add-milestone-dates' }, [
                    Vue.h('label', null, '开始'),
                    Vue.h('input', {
                      class: 'plans-field-input plans-field-input-date',
                      type: 'date',
                      value: tempMilestoneForm.value.startDate,
                      onInput: e => onStartDateChange(e.target.value)
                    }),
                    Vue.h('span', { class: 'plans-date-range-separator' }, '→'),
                    Vue.h('label', null, '结束'),
                    Vue.h('input', {
                      class: 'plans-field-input plans-field-input-date',
                      type: 'date',
                      value: tempMilestoneForm.value.endDate,
                      min: tempMilestoneForm.value.startDate,
                      onInput: e => tempMilestoneForm.value.endDate = e.target.value
                    })
                  ]),
                  Vue.h('div', { class: 'plans-form-add-milestone-row', style: 'justify-content:flex-end;' }, [
                    Vue.h('button', {
                      class: 'plans-btn plans-btn-small',
                      onClick: addMilestoneToForm
                    }, [
                      Vue.h('span', { innerHTML: Icons.plus, style: 'margin-right:4px;' }),
                      '添加里程碑'
                    ])
                  ])
                ])
              ]),

              // Resources Section
              Vue.h('div', { class: 'plans-field' }, [
                Vue.h('label', { class: 'plans-field-label' }, [
                  Vue.h('span', { innerHTML: Icons.folderOpen, style: 'width:14px;height:14px;margin-right:6px;' }),
                  '资源目录'
                ]),
                // Existing resources
                planForm.value.resources.length > 0 && Vue.h('div', { class: 'plans-form-resources' },
                  planForm.value.resources.map(res => Vue.h('div', { class: 'plans-form-resource-item' }, [
                    Vue.h('span', { innerHTML: Icons.folder, style: 'width:12px;height:12px;color:var(--accent);' }),
                    Vue.h('span', { class: 'plans-form-resource-path', title: res.path }, res.name || res.path),
                    Vue.h('button', {
                      class: 'plans-form-milestone-remove',
                      onClick: () => removeResourceFromForm(res.id),
                      innerHTML: Icons.x
                    })
                  ]))
                ),
                Vue.h('button', {
                  class: 'plans-btn plans-btn-small',
                  onClick: selectResourceDirectory
                }, [
                  Vue.h('span', { innerHTML: Icons.plus, style: 'margin-right:4px;' }),
                  '选择目录'
                ])
              ]),

              // Project selection
              Vue.h('div', { class: 'plans-field' }, [
                Vue.h('label', { class: 'plans-field-label' }, [
                  '关联项目',
                  availableProjects.value.length > 0 && Vue.h('span', { style: 'margin-left:6px;font-weight:400;color:var(--text-3);' }, `(${availableProjects.value.length} 个可选)`)
                ]),
                loadingProjects.value
                  ? Vue.h('div', { style: 'color:var(--text-3);font-size:12px;padding:8px 0;' }, '加载项目中...')
                  : availableProjects.value.length === 0
                    ? Vue.h('div', { style: 'color:var(--text-3);font-size:12px;padding:8px 0;' }, '暂无项目，请先在"项目"页面添加')
                    : Vue.h('div', { class: 'plans-project-select' }, [
                        // Selected projects
                        planForm.value.projects.length > 0 && Vue.h('div', { class: 'plans-project-tags' },
                          planForm.value.projects.map((p, idx) =>
                            Vue.h('div', { class: 'plans-project-tag' }, [
                              Vue.h('span', { innerHTML: Icons.folder, style: 'width:12px;height:12px;color:var(--accent);' }),
                              Vue.h('span', null, p.name || p),
                              Vue.h('button', {
                                class: 'plans-project-tag-remove',
                                onClick: () => {
                                  planForm.value.projects = planForm.value.projects.filter((_, i) => i !== idx)
                                },
                                innerHTML: Icons.x
                              })
                            ])
                          )
                        ),
                        // Project dropdown
                        Vue.h('div', { class: 'plans-project-dropdown' }, [
                          Vue.h('select', {
                            class: 'plans-project-dropdown-select',
                            value: '',
                            onChange: e => {
                              const projectId = e.target.value
                              if (!projectId) return
                              const project = availableProjects.value.find(p => p.id === projectId)
                              if (project && !planForm.value.projects.some(p => (p.id || p) === projectId)) {
                                planForm.value.projects = [...planForm.value.projects, { id: project.id, name: project.name }]
                              }
                              e.target.value = ''
                            }
                          }, [
                            Vue.h('option', { value: '' }, '+ 添加项目'),
                            ...availableProjects.value
                              .filter(p => !planForm.value.projects.some(sp => (sp.id || sp) === p.id))
                              .map(p => Vue.h('option', { value: p.id }, p.name))
                          ])
                        ])
                      ])
              ])
            ]),
            Vue.h('div', { class: 'plans-modal-footer' }, [
              Vue.h('button', { class: 'plans-btn', onClick: () => showPlanModal.value = false }, '取消'),
              Vue.h('button', { class: 'plans-btn primary', onClick: savePlan }, '保存')
            ])
          ])
        ]),

        // Milestone Modal
        showMilestoneModal.value && Vue.h('div', { class: 'plans-modal-backdrop', onClick: () => showMilestoneModal.value = false }, [
          Vue.h('div', { class: 'plans-modal', onClick: e => e.stopPropagation() }, [
            Vue.h('div', { class: 'plans-modal-header' }, [
              Vue.h('div', { class: 'plans-modal-title' }, editingMilestone.value ? '编辑里程碑' : '添加里程碑'),
              Vue.h('button', { class: 'plans-modal-close', onClick: () => showMilestoneModal.value = false, innerHTML: Icons.x })
            ]),
            Vue.h('div', { class: 'plans-modal-body' }, [
              Vue.h('div', { class: 'plans-field' }, [
                Vue.h('label', { class: 'plans-field-label' }, '里程碑名称'),
                Vue.h('input', {
                  class: 'plans-field-input',
                  type: 'text',
                  placeholder: '输入里程碑名称',
                  value: milestoneForm.value.title,
                  onInput: e => milestoneForm.value.title = e.target.value
                })
              ]),
              Vue.h('div', { class: 'plans-field' }, [
                Vue.h('label', { class: 'plans-field-label' }, '日期范围'),
                Vue.h('div', { class: 'plans-date-range' }, [
                  Vue.h('input', {
                    class: 'plans-field-input plans-field-input-date',
                    type: 'date',
                    value: milestoneForm.value.startDate,
                    onInput: e => {
                      milestoneForm.value.startDate = e.target.value
                      if (!milestoneForm.value.endDate || milestoneForm.value.endDate < e.target.value) {
                        milestoneForm.value.endDate = e.target.value
                      }
                    }
                  }),
                  Vue.h('span', { class: 'plans-date-range-separator' }, '→'),
                  Vue.h('input', {
                    class: 'plans-field-input plans-field-input-date',
                    type: 'date',
                    value: milestoneForm.value.endDate,
                    min: milestoneForm.value.startDate,
                    onInput: e => milestoneForm.value.endDate = e.target.value
                  })
                ])
              ])
            ]),
            Vue.h('div', { class: 'plans-modal-footer' }, [
              Vue.h('button', { class: 'plans-btn', onClick: () => showMilestoneModal.value = false }, '取消'),
              Vue.h('button', { class: 'plans-btn primary', onClick: saveMilestone }, '保存')
            ])
          ])
        ])
      ])
    }
  }
}

export default PlansPage
