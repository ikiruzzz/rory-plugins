const Vue = window.__VUE__

const DEFAULT_TARGET_HASH = '#/execution-hub'
const DEFAULT_QUEUE_TITLE = '开发流任务队列'
const DEFAULT_QUEUE_DESCRIPTION = '查看开发流当前插件下的统一任务队列。'
const SUPPORTED_MODULES = new Set(['all', 'feature-analysis', 'bugfix'])

function toSafeString(value) {
  return String(value == null ? '' : value).trim()
}

function parseRouteState() {
  const hash = toSafeString(window.location.hash)
  const [, rawQuery = ''] = hash.split('?')
  const search = new URLSearchParams(rawQuery)
  const moduleValue = toSafeString(search.get('module'))
  const module = SUPPORTED_MODULES.has(moduleValue) ? moduleValue : 'all'
  return {
    module,
    targetHash: DEFAULT_TARGET_HASH
  }
}

const styles = `
.task-redirect-page {
  min-height: 100%;
  display: grid;
  place-items: center;
  padding: 28px;
  box-sizing: border-box;
  background:
    radial-gradient(circle at top, rgba(56, 189, 248, 0.10), transparent 38%),
    linear-gradient(180deg, rgba(4, 10, 18, 0.98), rgba(7, 14, 24, 0.98));
  color: #eef6ff;
}

.task-redirect-card {
  width: min(560px, 100%);
  display: grid;
  gap: 14px;
  padding: 26px 28px;
  border-radius: 24px;
  border: 1px solid rgba(109, 160, 206, 0.18);
  background: linear-gradient(180deg, rgba(10, 20, 33, 0.96), rgba(8, 15, 25, 0.98));
  box-shadow:
    0 28px 72px rgba(4, 10, 18, 0.36),
    inset 0 1px 0 rgba(255, 255, 255, 0.04);
}

.task-redirect-eyebrow {
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: rgba(125, 211, 252, 0.84);
}

.task-redirect-title {
  margin: 0;
  font-size: 28px;
  line-height: 1.18;
}

.task-redirect-desc {
  margin: 0;
  line-height: 1.7;
  color: rgba(203, 220, 236, 0.8);
}

.task-redirect-status {
  display: inline-flex;
  align-items: center;
  min-height: 38px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid rgba(102, 185, 255, 0.22);
  background: rgba(16, 28, 43, 0.9);
  color: rgba(228, 239, 249, 0.92);
  font-size: 13px;
}

.task-redirect-note {
  color: rgba(165, 189, 214, 0.7);
  font-size: 12px;
  line-height: 1.65;
}

.task-redirect-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.task-redirect-btn {
  appearance: none;
  min-height: 42px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid rgba(95, 138, 182, 0.22);
  background: rgba(16, 28, 43, 0.92);
  color: #eef6ff;
  cursor: pointer;
}

.task-redirect-btn--primary {
  border-color: rgba(56, 189, 248, 0.44);
  background: linear-gradient(135deg, rgba(14, 116, 144, 0.95), rgba(14, 165, 233, 0.92));
}
`

export default {
  name: 'TasksPage',
  setup() {
    const routeState = parseRouteState()
    const statusText = Vue.ref('正在跳转到 Execution Hub...')
    const errorText = Vue.ref('')
    const redirecting = Vue.ref(false)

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

    const navigateToExecutionHub = () => {
      if (window.location.hash !== routeState.targetHash) {
        window.location.hash = routeState.targetHash
      }
    }

    const openUnifiedTaskQueue = async () => {
      const service = await resolveTaskQueueDialogService()
      const module = routeState.module
      await service.openTaskQueue({
        title: DEFAULT_QUEUE_TITLE,
        description: module !== 'all'
          ? `查看开发流 ${module} 模块的统一任务队列。`
          : DEFAULT_QUEUE_DESCRIPTION,
        scope: {
          pluginId: 'mywork',
          module: module !== 'all' ? module : undefined
        },
        ui: {
          dialogClass: ['mywork-task-queue-dialog']
        }
      })
    }

    const redirectToExecutionHub = async () => {
      if (redirecting.value) return
      redirecting.value = true
      errorText.value = ''
      statusText.value = routeState.module !== 'all'
        ? `正在打开 ${routeState.module} 队列并跳转到 Execution Hub...`
        : '正在打开开发流统一队列并跳转到 Execution Hub...'

      let queueService
      try {
        queueService = await resolveTaskQueueDialogService()
      } catch (error) {
        errorText.value = String(error?.message || error || '解析 Execution Hub 队列服务失败')
      }

      navigateToExecutionHub()

      if (queueService) {
        window.setTimeout(async () => {
          try {
            const module = routeState.module
            await queueService.openTaskQueue({
              title: DEFAULT_QUEUE_TITLE,
              description: module !== 'all'
                ? `查看开发流 ${module} 模块的统一任务队列。`
                : DEFAULT_QUEUE_DESCRIPTION,
              scope: {
                pluginId: 'mywork',
                module: module !== 'all' ? module : undefined
              },
              ui: {
                dialogClass: ['mywork-task-queue-dialog']
              }
            })
          } catch (error) {
            console.warn('[MyWork] Failed to open unified queue from legacy route redirect', error)
          }
        }, 160)
      }

      statusText.value = '已跳转到 Execution Hub。'
    }

    Vue.onMounted(() => {
      void redirectToExecutionHub()
    })

    return () => Vue.h('div', { class: 'task-redirect-page' }, [
      Vue.h('style', {}, styles),
      Vue.h('section', { class: 'task-redirect-card' }, [
        Vue.h('div', { class: 'task-redirect-eyebrow' }, 'Legacy Route Redirect'),
        Vue.h('h1', { class: 'task-redirect-title' }, '开发流任务页已迁移到运行台'),
        Vue.h('p', { class: 'task-redirect-desc' }, '旧的 mywork 任务页已经移除。本路由仅保留兼容跳转，用于把历史入口统一导向 Execution Hub 的任务队列与模板体系。'),
        Vue.h('div', { class: 'task-redirect-status' }, errorText.value || statusText.value),
        Vue.h('div', { class: 'task-redirect-actions' }, [
          Vue.h('button', {
            class: ['task-redirect-btn', 'task-redirect-btn--primary'],
            type: 'button',
            onClick: () => {
              void redirectToExecutionHub()
            }
          }, '重新跳转'),
          Vue.h('button', {
            class: 'task-redirect-btn',
            type: 'button',
            onClick: () => {
              navigateToExecutionHub()
              window.setTimeout(() => {
                void openUnifiedTaskQueue()
              }, 160)
            }
          }, '打开统一队列')
        ]),
        Vue.h('div', { class: 'task-redirect-note' }, '兼容参数：`#/plugins/mywork/tasks?module=feature-analysis` 或 `bugfix` 可直接打开指定模块队列。')
      ])
    ])
  }
}
