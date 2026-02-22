const PROVIDER_ID = 'mywork.workflow'
const BUSY_STATUSES = new Set(['queued', 'running', 'merging-source', 'merging-target', 'deploying'])
const EXECUTION_ACTIVE_STATUSES = new Set(['queued', 'running'])
const GENERIC_QUEUE_STATUSES = new Set(['draft', 'queued', 'running', 'completed', 'failed', 'canceled'])
const RESTARTABLE_QUEUE_STATUSES = new Set(['completed', 'failed', 'canceled'])

function toSafeString(value) {
  return String(value == null ? '' : value).trim()
}

function toPlainData(value, fallback) {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return fallback
  }
}

function derivePathDir(value) {
  const text = toSafeString(value).replace(/[\\/]+$/g, '')
  if (!text) return ''
  const parts = text.split(/[\\/]/g).filter(Boolean)
  if (!parts.length) return ''
  const last = parts[parts.length - 1] || ''
  const looksLikeFile = last.includes('.')
  const dirParts = looksLikeFile ? parts.slice(0, -1) : parts
  const prefix = text.startsWith('/') ? '/' : ''
  return `${prefix}${dirParts.join('/')}`
}

function resolveArtifactPath(task) {
  const outputDir = toSafeString(task?.outputDir)
  if (outputDir) return outputDir
  const estimateDocPath = toSafeString(task?.estimateDocPath)
  if (estimateDocPath) return derivePathDir(estimateDocPath) || estimateDocPath
  const outlineDesignDocPath = toSafeString(task?.outlineDesignDocPath)
  if (outlineDesignDocPath) return derivePathDir(outlineDesignDocPath) || outlineDesignDocPath
  const workspacePath = toSafeString(task?.workspacePath)
  if (workspacePath) return workspacePath
  return toSafeString(task?.projectPath)
}

function normalizeQueueStatus(statusRaw, executionTaskStatusRaw) {
  const status = toSafeString(statusRaw)
  const executionTaskStatus = toSafeString(executionTaskStatusRaw)
  if (GENERIC_QUEUE_STATUSES.has(status)) return status
  if (status === 'merging-source' || status === 'merging-target' || status === 'deploying') {
    return 'running'
  }
  if (executionTaskStatus === 'queued') return 'queued'
  if (executionTaskStatus === 'running') return 'running'
  if (executionTaskStatus === 'succeeded') return 'completed'
  if (executionTaskStatus === 'failed') return 'failed'
  if (executionTaskStatus === 'canceled') return 'canceled'
  return 'draft'
}

function buildContextText(task) {
  const type = toSafeString(task?.type)
  if (type === 'feature-analysis') {
    return toSafeString(task?.requirementTitle || task?.requirementId || task?.requirementPath || '未绑定需求资源')
  }
  const sourceBranch = toSafeString(task?.sourceBranch) || '-'
  const targetBranch = toSafeString(task?.targetBranch) || '-'
  return `${sourceBranch} -> ${targetBranch}`
}

function describeQueueStatus(statusRaw) {
  const status = toSafeString(statusRaw)
  if (status === 'completed') return '已完成'
  if (status === 'failed') return '失败'
  if (status === 'canceled') return '已取消'
  if (status === 'draft') return '草稿'
  if (status === 'queued') return '排队中'
  if (status === 'running') return '执行中'
  return status || '当前'
}

function buildContinueActionConfig(task, queueStatus) {
  const title = toSafeString(task?.name) || toSafeString(task?.id) || '未命名任务'
  if (queueStatus === 'draft') {
    return {
      label: '开始',
      confirmTitle: '确认开始任务',
      confirmMessage: `将立即启动任务「${title}」。`,
      confirmButtonText: '立即开始',
      cancelButtonText: '取消'
    }
  }
  if (RESTARTABLE_QUEUE_STATUSES.has(queueStatus)) {
    const statusLabel = describeQueueStatus(queueStatus)
    return {
      label: '重跑',
      confirmTitle: '确认重跑任务',
      confirmMessage: `当前任务状态为「${statusLabel}」，将基于现有配置重新发起一轮执行。`,
      confirmButtonText: '立即重跑',
      cancelButtonText: '取消'
    }
  }
  return null
}

async function syncWorkflowTaskState(taskId, attempts = 1, delayMs = 240) {
  let latestTask = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const syncResult = await invokeWorkflow('workflowSyncTaskWriteback', { limit: 300 }).catch(() => null)
    const syncedTasks = Array.isArray(syncResult?.tasks) ? syncResult.tasks : []
    latestTask = syncedTasks.find((entry) => toSafeString(entry?.id) === toSafeString(taskId)) || latestTask
    const latestExecutionStatus = toSafeString(latestTask?.executionTaskStatus)
    const latestWorkflowStatus = toSafeString(latestTask?.status)
    if (
      !EXECUTION_ACTIVE_STATUSES.has(latestExecutionStatus)
      && !BUSY_STATUSES.has(latestWorkflowStatus)
    ) {
      return latestTask
    }
    if (attempt < attempts - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, delayMs))
    }
  }
  return latestTask
}

function matchesScope(task, scope) {
  if (toSafeString(scope?.pluginId) !== 'mywork') return false
  const module = toSafeString(scope?.module)
  if (module && toSafeString(task?.type) !== module) return false
  const params = scope?.params && typeof scope.params === 'object' ? scope.params : {}
  const projectId = toSafeString(params.projectId)
  if (projectId && toSafeString(task?.projectId) !== projectId) return false
  const requirementId = toSafeString(params.requirementId)
  if (requirementId && toSafeString(task?.requirementId) !== requirementId) return false
  const taskId = toSafeString(params.taskId)
  if (taskId && toSafeString(task?.id) !== taskId) return false
  return true
}

function mapTaskToQueueItem(task) {
  const status = toSafeString(task?.status) || 'draft'
  const executionTaskId = toSafeString(task?.executionTaskId)
  const executionTaskStatus = toSafeString(task?.executionTaskStatus)
  const artifactPath = resolveArtifactPath(task)
  const queueStatus = normalizeQueueStatus(status, executionTaskStatus)
  const continueActionConfig = buildContinueActionConfig(task, queueStatus)
  return {
    id: toSafeString(task?.id),
    pluginId: 'mywork',
    module: toSafeString(task?.type) || undefined,
    title: toSafeString(task?.name) || toSafeString(task?.id) || '未命名任务',
    summary: toSafeString(task?.latestSummary || task?.description || ''),
    context: buildContextText(task),
    status: queueStatus,
    updatedAt: toSafeString(task?.updatedAt || task?.createdAt || ''),
    createdAt: toSafeString(task?.createdAt || ''),
    artifactPath: artifactPath || undefined,
    actions: {
      continue: Boolean(continueActionConfig),
      cancel: Boolean(executionTaskId && EXECUTION_ACTIVE_STATUSES.has(executionTaskStatus)),
      openArtifact: Boolean(artifactPath)
    },
    actionConfigs: {
      continue: continueActionConfig || undefined,
      cancel: executionTaskId
        ? {
            label: '中止',
            confirmTitle: '确认中止任务',
            confirmMessage: `将向 Execution Hub 子任务发送中止请求，已执行步骤不会自动回滚。`,
            confirmButtonText: '确认中止',
            cancelButtonText: '继续执行'
          }
        : undefined,
      openArtifact: artifactPath
        ? {
            label: '产物'
          }
        : undefined
    },
    metadata: {
      workflowStatus: status,
      executionTaskId,
      executionTaskStatus,
      projectId: toSafeString(task?.projectId),
      requirementId: toSafeString(task?.requirementId),
      rawTask: toPlainData(task, {})
    }
  }
}

async function invokeWorkflow(handler, payload = {}) {
  const invoke = window.electron?.ipcRenderer?.invoke
  if (typeof invoke !== 'function') {
    throw new Error('IPC 通道不可用')
  }
  return await invoke(`plugin:mywork:${handler}`, payload)
}

async function invokeHost(channel, payload = {}) {
  const invoke = window.electron?.ipcRenderer?.invoke
  if (typeof invoke !== 'function') {
    throw new Error('IPC 通道不可用')
  }
  return await invoke(channel, payload)
}

async function listWorkflowTasks() {
  const result = await invokeWorkflow('workflowLoadDashboard', {})
  return Array.isArray(result?.tasks) ? result.tasks : []
}

function createWorkflowProvider() {
  return {
    providerId: PROVIDER_ID,
    pluginId: 'mywork',
    priority: 10,
    label: '开发流任务队列',
    description: '统一展示开发流插件下的 Bug 修复和功能点分析任务。',
    supportsScope(scope) {
      return toSafeString(scope?.pluginId) === 'mywork'
    },
    async listTasks({ scope }) {
      const tasks = await listWorkflowTasks()
      const filteredTasks = tasks.filter((task) => matchesScope(task, scope))
      const module = toSafeString(scope?.module)
      return {
        providerTitle: module ? `开发流 · ${module}` : '开发流',
        providerDescription: module
          ? `当前仅展示 ${module} 模块下的任务。`
          : '当前展示开发流插件下的全部工作流任务。',
        items: filteredTasks.map((task) => mapTaskToQueueItem(task))
      }
    },
    async performAction({ taskId, action, item }) {
      const normalizedTaskId = toSafeString(taskId)
      if (!normalizedTaskId) {
        throw new Error('taskId required')
      }
      if (action === 'continue') {
        const result = await invokeWorkflow('workflowStartTask', { taskId: normalizedTaskId })
        if (result?.ok === false && result?.message) {
          throw new Error(String(result.message))
        }
        await syncWorkflowTaskState(normalizedTaskId, 1)
        return result
      }
      if (action === 'cancel') {
        const executionTaskId = toSafeString(item?.metadata?.executionTaskId)
        if (!executionTaskId) {
          throw new Error('当前任务没有可中止的 Execution Hub 子任务')
        }
        const result = await invokeHost('execution-hub:cancelTask', { taskId: executionTaskId })
        if (!result?.success) {
          throw new Error(String(result?.message || '中止 Execution Hub 任务失败'))
        }
        const executionStatus = toSafeString(result?.data?.status)
        if (executionStatus && !EXECUTION_ACTIVE_STATUSES.has(executionStatus) && executionStatus !== 'canceled') {
          await syncWorkflowTaskState(normalizedTaskId, 1)
          throw new Error(`Execution Hub 子任务当前已是「${describeQueueStatus(executionStatus === 'succeeded' ? 'completed' : executionStatus)}」，无法中止`)
        }
        await syncWorkflowTaskState(normalizedTaskId, executionStatus === 'canceled' ? 1 : 5)
        return result
      }
      if (action === 'remove') {
        await invokeWorkflow('workflowDeleteTask', { taskId: normalizedTaskId })
        return { ok: true }
      }
      throw new Error(`当前 provider 不支持 ${action} 操作`)
    }
  }
}

async function resolveTaskQueueService(context) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const service = await context.resolvePluginService('execution-hub.task-queue', {
      consumerPluginId: 'mywork'
    })
    if (service && typeof service.registerTaskQueueProvider === 'function') {
      return service
    }
    await new Promise((resolve) => window.setTimeout(resolve, 120))
  }
  return null
}

export default async function setup(context) {
  const service = await resolveTaskQueueService(context)
  if (!service) {
    console.warn('[mywork] execution-hub.task-queue service not available during renderer setup')
    return null
  }
  const provider = createWorkflowProvider()
  service.registerTaskQueueProvider(provider)
  return () => {
    service.unregisterTaskQueueProvider?.(provider.providerId)
  }
}
