# MyWork (External Plugin)

通用浏览器会话托管插件，用于：

- 管理多个 SSO Session Profile
- 管理 Chromium Context Template（UA/locale/timezone/headers/permissions/viewport）
- 手工登录后捕获 `storageState`
- 在后续自动化里复用状态（rehydrate/verify）
- 集成 Transfer 二级菜单，统一进行 SFTP 下载/上传与 Confluence 附件上传
- 集成 DevOps 二级菜单，维护项目上下文与 Jenkins 目标并支持界面触发部署
- 集成任务二级菜单，基于项目 / 需求资源 / Execution Hub 模版编排 Bug 修复与功能点分析工作流
- 通过 IPC/MCP 给其他插件复用

## 安装

在 Rory 设置页 -> 插件管理 -> 从目录添加：

`/path/to/rory-external-plugins/dev-kit`

建议保持插件 `sandbox=false`（需要 node runtime + Playwright）。

## 页面操作流程

1. `MyWork / Chromium` 页面：新建 Profile（name/loginUrl/domains）。
2. 点击 `Open Login`，在弹出的 Chromium 窗口完成 SSO/MFA。
3. 点击 `Capture` 保存会话状态。
4. 在 `Rehydrate & Verify` 区域执行验证。
5. `Transfer` 二级菜单：选择/保存传输配置，执行下载、上传或 Confluence 上传。
6. `任务` 二级菜单：
   - `Bug 修复`：选择项目 / 源分支 / 目标分支 / CLI 模版 / 部署模板，统一查看运行状态与轨迹。
   - `功能点分析`：选择项目 / 需求文档目录 / 相关资源 / CLI 模版，提示 CLI 优先使用 `document` 文档 skill（本地 skill 为 `document-skills`）输出功能点评估与概要设计文档。
7. `DevOps` 二级菜单：维护项目列表/Jenkins 列表，并执行 Git 与 Jenkins 部署操作。
8. `MyWork / Chromium` 顶部 `SSO 自动化`：先选择站点方案，再填写账号/入口地址；脚本按 provider 配置自动填充账号密码并弹出图形码、短信码输入步骤，完成后可自动回写 `storageState` 到 profile。

## 对外调用

当前 IPC/MCP 前缀为 `mywork`。
内置站点方案来自 `defaults/login-providers.json`，运行时默认会同步到 `data/mywork.json`。

### IPC handlers

- `plugin:mywork:listProfiles`
- `plugin:mywork:saveProfile`
- `plugin:mywork:deleteProfile`
- `plugin:mywork:listTemplates`
- `plugin:mywork:saveTemplate`
- `plugin:mywork:deleteTemplate`
- `plugin:mywork:beginLoginSession`
- `plugin:mywork:captureLoginState`
- `plugin:mywork:closeLoginSession`
- `plugin:mywork:listActiveLoginSessions`
- `plugin:mywork:rehydrateSession`
- `plugin:mywork:verifySession`
- `plugin:mywork:closeRehydrateRun`
- `plugin:mywork:listActiveSsoAutomations`
- `plugin:mywork:startSsoAutomation`
- `plugin:mywork:submitSsoCaptcha`
- `plugin:mywork:submitSsoSms`
- `plugin:mywork:cancelSsoAutomation`
- `plugin:mywork:transferListProfiles`
- `plugin:mywork:transferSaveProfile`
- `plugin:mywork:transferDeleteProfile`
- `plugin:mywork:transferImportLegacyProfiles`
- `plugin:mywork:transferListLocalEntries`
- `plugin:mywork:transferDownloadFiles`
- `plugin:mywork:transferUploadFiles`
- `plugin:mywork:transferUploadToConfluence`
- `plugin:mywork:workflowLoadDashboard`
- `plugin:mywork:workflowListTasks`
- `plugin:mywork:workflowSaveTask`
- `plugin:mywork:workflowDeleteTask`
- `plugin:mywork:workflowStartTask`
- `plugin:mywork:workflowSyncTaskWriteback`
- `plugin:mywork:devopsListProjects`
- `plugin:mywork:devopsSaveProject`
- `plugin:mywork:devopsDeleteProject`
- `plugin:mywork:devopsMatchProject`
- `plugin:mywork:devopsScanGitRepos`
- `plugin:mywork:devopsRunGit`
- `plugin:mywork:devopsListJenkinsTargets`
- `plugin:mywork:devopsListJenkinsAccounts`
- `plugin:mywork:devopsSaveJenkinsAccount`
- `plugin:mywork:devopsDeleteJenkinsAccount`
- `plugin:mywork:devopsSetDefaultJenkinsAccount`
- `plugin:mywork:devopsSaveJenkinsTarget`
- `plugin:mywork:devopsDeleteJenkinsTarget`
- `plugin:mywork:devopsTriggerJenkinsBuild`
- `plugin:mywork:devopsDescribeJenkinsJob`
- `plugin:mywork:devopsGetJenkinsBuild`
- `plugin:mywork:devopsImportDevSettings`

### MCP tools

- `mywork.listProfiles`
- `mywork.beginLogin`
- `mywork.captureState`
- `mywork.rehydrate`
- `mywork.transferListProfiles`
- `mywork.transferSaveProfile`
- `mywork.transferDeleteProfile`
- `mywork.transferImportLegacyProfiles`
- `mywork.transferListLocalEntries`
- `mywork.transferDownloadFiles`
- `mywork.transferUploadFiles`
- `mywork.transferUploadToConfluence`
- `mywork.workflowLoadDashboard`
- `mywork.workflowListTasks`
- `mywork.workflowSaveTask`
- `mywork.workflowDeleteTask`
- `mywork.workflowStartTask`
- `mywork.workflowSyncTaskWriteback`
- `mywork.devopsListProjects`
- `mywork.devopsSaveProject`
- `mywork.devopsDeleteProject`
- `mywork.devopsMatchProject`
- `mywork.devopsScanGitRepos`
- `mywork.devopsRunGit`
- `mywork.devopsListJenkinsTargets`
- `mywork.devopsSaveJenkinsTarget`
- `mywork.devopsDeleteJenkinsTarget`
- `mywork.devopsTriggerJenkinsBuild`
- `mywork.devopsDescribeJenkinsJob`
- `mywork.devopsGetJenkinsBuild`
- `mywork.devopsImportDevSettings`

## 数据目录

- `data/mywork.json`：profiles/templates/loginProviders 主元数据
- `data/transfer.json`：Transfer 配置与最近执行状态
- `data/devops-hub.json`：项目上下文与 Jenkins 目标配置
- `data/task-workflow.json`：任务工作流定义、阶段状态与执行轨迹
- `data/states/*.json`：`storageState` 文件
- `data/screenshots/*.png`：可选截图输出
- `defaults/login-providers.json`：内置站点方案默认配置

> 注意：状态文件包含敏感认证信息，仅用于本地可信环境。
