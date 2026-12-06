# Spec Delta

## ADDED Requirements

### Requirement: 提供独立 Disco 控制台页面
系统 SHALL（必须）提供 `/disco-console` 作为 Disco 运营控制台的独立页面。该页面 MUST（必须）包含现有 Disco 服务启停、调试开关、角色与舞池、自动随机移动、NPC、模拟弹幕、动态物品、角色皮肤、柔光和镜头控件，不得依赖主控制台页面中定义的状态或函数才能运行。

独立控制台 SHALL（必须）自行读取 `/api/config`、连接 `/ws` 并调用现有 Disco 配置与运营 API。收到运行状态、配置或 NPC 变化后，页面 MUST（必须）实时更新对应控件和状态。页面只承载运营控件，MUST NOT（不得）初始化 OBS 使用的 PixiJS 舞台渲染。

#### Scenario: 直接打开独立控制台
- **WHEN** 用户直接打开 `/disco-console`
- **THEN** 页面完整加载 Disco 运营控件，并自行恢复服务状态、配置和当前手动 NPC 数量

#### Scenario: 独立页面启动服务
- **WHEN** 用户在 `/disco-console` 点击“启动”
- **THEN** 页面调用现有配置 API 启动 Disco 服务，并将按钮更新为“暂停”状态

#### Scenario: 独立页面管理 NPC
- **WHEN** Disco 服务正在运行且用户在独立控制台添加、删除或向 NPC 发送模拟弹幕
- **THEN** 页面使用现有 Disco 运营 API 完成操作，并通过 WebSocket 更新实时状态

#### Scenario: 主控制台脚本不可用
- **WHEN** `/disco-console` 通过 iframe 或直接访问加载，而主控制台的内嵌脚本没有参与该页面执行
- **THEN** 独立控制台的配置保存、实时状态和所有运营控件仍正常工作

### Requirement: 主控制台通过 iframe 加载 Disco 控制台
主控制台的「Disco 舞台」页签 SHALL（必须）使用现有 iframe 页面机制加载 `/disco-console`。`index.html` MUST NOT（不得）继续内嵌 Disco 控制台完整的 HTML、专属配置渲染逻辑和专属事件处理代码。

「Disco 舞台」页签的用户入口名称 SHALL（必须）保持不变。主控制台中的 iframe MUST（必须）占满当前内容区域，并继续使用现有控制台视觉样式；切换到其他非 iframe 页签时，Disco 控件 MUST NOT（不得）作为主页面内容再次显示。

#### Scenario: 打开 Disco 页签
- **WHEN** 用户在主控制台点击「Disco 舞台」
- **THEN** 主内容区显示加载 `/disco-console` 的 iframe，而不是内嵌的 Disco 表单

#### Scenario: 重新打开 Disco 页签
- **WHEN** 用户从其他页签返回「Disco 舞台」
- **THEN** 页面通过现有 iframe 入口重新加载或显示独立 Disco 控制台，原入口名称和主要操作保持一致

#### Scenario: 切换其他控制台页面
- **WHEN** 用户从「Disco 舞台」切换到 AI、Live2D 或其他主控制台页签
- **THEN** 其他页面正常显示，Disco iframe 不会覆盖其他页面内容

### Requirement: Disco 控制台静态资源独立维护
Disco 控制台的结构、脚本和专属样式 SHALL（必须）分别保存在独立静态资源中。主控制台 MUST NOT（不得）继续保留 Disco 专属的页面标记、NPC/物品/皮肤渲染函数、实时消息分支和专属样式。

独立控制台资源 MUST（必须）由本机 Web 服务提供，不得要求 Node.js 开发服务器、外部 CDN 或网络连接。服务重启后，静态页面入口和脚本资源 SHALL（必须）仍可直接访问。

#### Scenario: 加载独立资源
- **WHEN** 浏览器打开 `/disco-console`
- **THEN** 页面从本机 Web 服务加载其 HTML、脚本和样式，不访问外部依赖

#### Scenario: 主控制台完成拆分
- **WHEN** 实现完成后检查 `index.html` 和主控制台脚本
- **THEN** 不再包含完整 Disco 控制台结构和专属业务处理代码，只保留页签和通用 iframe 容器

### Requirement: OBS Disco 舞台页面保持不变
现有 `/disco` SHALL（必须）继续作为 OBS / 直播姬使用的独立舞台渲染页面，不得改为运营控制台或 iframe 容器。控制台拆分 MUST NOT（不得）改变 `/disco` 的 PixiJS 场景、WebSocket 事件处理、暂停停用行为或角色渲染能力。

#### Scenario: 拆分后打开 OBS 画面
- **WHEN** 用户继续将 `/disco` 添加为 OBS 浏览器源
- **THEN** 页面仍加载舞台画面，不显示角色设置、NPC、物品或镜头配置表单

#### Scenario: 控制台与舞台同时打开
- **WHEN** `/disco-console` 和 `/disco` 同时连接到同一服务
- **THEN** 控制台操作更新配置或 NPC，舞台继续按现有 WebSocket 协议实时显示场景
