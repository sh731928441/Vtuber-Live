# Design

## Context

参见 `proposal.md` 的 Why 与 `specs/disco-page-isolation/spec.md` 的行为契约。

当前 `web/index.html` 约 2053 行、126 KB。Disco 控制台包含约 116 行 HTML 和 500 余行专属 JavaScript，并与主控制台的配置加载、防抖保存、通用表单绑定、WebSocket 分发和动态列表渲染交错在一起。主控制台已经有一个通用 iframe 容器，`/slay-the-spire-2` 通过页签按钮的 `data-url` 加载独立 HTML；该机制可以直接复用于 Disco 控制台。

现有 `/disco` 是独立的 OBS 舞台渲染入口，已经由独立 Vite 构建产物提供，不应与运营控制台合并。

## Goals / Non-Goals

**Goals:**

- 将 Disco 控制台的结构、行为和专属样式从主控制台完整迁出。
- 保持现有 Disco 功能、配置字段、页面入口名称和后端 API 不变。
- 让独立控制台不依赖父页面脚本，可以继续在 iframe 中或直接地址访问时工作。
- 使用现有 iframe 机制，不建立复杂的父子页面通信。

**Non-Goals:**

- 不重构主控制台其他页面共用的全部 JavaScript。
- 不改变 `/disco` 的 PixiJS 舞台构建或 WebSocket 协议。
- 不合并 `/disco` 与 `/disco-console`。
- 不解决 iframe 被快速切换时防抖保存尚未发出的问题。
- 不新增后端 Disco 业务 API 或配置字段。

## Decisions

### 1. 使用 `/disco-console` 作为控制台入口

新增独立页面：

```text
/disco-console       Disco 运营控制台
/disco                OBS 舞台画面
```

不复用 `/disco`，因为 `/disco` 针对 1920×1080 直播画面，负责创建 PixiJS 场景；控制台只管理服务和配置，不应加载 WebGL 舞台。

### 2. 控制台拆为 HTML、JS、CSS 三个文件

新增：

```text
web/disco-console.html
web/disco-console.js
web/disco-console.css
```

- HTML 保留现有卡片、控件和说明文字。
- JS 迁入所有 Disco 状态、配置渲染、皮肤、物品、NPC、模拟弹幕、服务启停和 WebSocket 处理。
- CSS 迁入 `.disco-skin-*`、`.disco-scene-item*` 以及控制台 iframe 页面所需布局。
- HTML 继续引用 `/index.css` 以复用主题变量、按钮、表单、卡片和 toast，避免复制整套视觉样式。

相比继续在独立 HTML 中内嵌数百行脚本，拆出 JS/CSS 更容易定位、审阅和后续扩展；相比一次性抽取全站共享脚本，本方案改动范围更小。

### 3. 控制台使用最小自包含运行时

`disco-console.js` 内保留仅满足本页面的轻量工具：

```text
DOM 查询
JSON API 请求
toast
配置路径读写与数组 patch
500ms 配置防抖保存
WebSocket 连接与重连
```

不把这些工具改为从主控制台运行时导入，也不要求父页面注入全局变量。这样可以保证 iframe 重新加载、直接访问 `/disco-console` 或主控制台脚本出错时，控制台仍可独立工作。

### 4. WebSocket 和控制状态由控制台自己持有

控制台初始化顺序：

1. 请求 `/api/config`，取得完整配置与 `_disco_running`。
2. 渲染所有 `disco.*` 字段、固定资源、动态物品和角色皮肤。
3. 请求 `/api/disco/npcs` 和 `/api/disco/skins`。
4. 连接 `/ws`，只处理 `kind: "disco"` 消息。
5. 收到 `snapshot` 时同步服务状态和 NPC 列表。
6. 收到 `config` 时更新运行状态、Disco 配置并重新渲染表单。
7. 收到 NPC `create` 或 `despawn` 时更新 NPC 数量和最后 NPC 状态。

主控制台断开或忽略 Disco 消息后，控制台仍有自己的 WebSocket，不会因父页面状态缺失而失效。

### 5. 原有 Disco 配置逻辑原样迁移

迁移时必须保留现有行为：

- 数值、范围、复选框和颜色列表使用 `data-k="disco.*"` 绑定。
- 数组索引字段仍通过数组 patch 保存，例如舞区 X/Y。
- 固定资源路径与宽高锁定比例逻辑保持。
- 动态物品的新增、删除、上移、下移、路径规范、宽高比例和水平翻转保持。
- 角色皮肤列表、默认皮肤保护、缩放和新增/删除保持。
- Disco 启动/暂停、NPC、模拟弹幕、复制 OBS 地址和打开 `/disco` 保持。

配置保存继续提交到 `/api/config`，不新增专用保存接口。

### 6. 主控制台只保留 iframe 页签

主控制台页签改为：

```html
<button data-tab="iframe-section" data-url="/disco-console">Disco 舞台</button>
```

现有页签逻辑负责显示 iframe 并设置 `src`。移除主页面 `<section id="disco">`，确保不存在重复的 Disco 表单。

同时删除主控制台中以下 Disco 专属内容：

- Disco HTML 卡片和动态容器。
- Disco 状态变量、配置渲染函数、物品/皮肤/NPC 处理和事件监听。
- 主 WebSocket `disco` 消息分支。
- 初始化时对 Disco 皮肤和 NPC 的加载。
- `index.css` 中的 Disco 专属样式。

主控制台仍保留通用 iframe 容器，之后其他独立页面可继续复用。

### 7. 静态资源路由显式注册

由于当前 Web 服务只显式注册需要的 HTML/CSS 页面，本次增加：

```text
/disco-console
/disco-console.js
/disco-console.css
```

静态文件从 `web/` 目录读取，不访问网络或 Node.js 开发服务器。发布包需要包含三个新文件。

## Risks / Trade-offs

- [控制台和主页面各自包含少量相似配置工具] → 保留的工具范围小且只服务 Disco；本次优先确保拆分边界清楚，后续如有更多独立页面再考虑统一共享模块。
- [同时维护主控制台和独立控制台两个 WebSocket 页面] → 控制台只处理少量 Disco 消息，连接开销低；主控制台可完全忽略 Disco 消息。
- [迁移时遗漏某个动态控件的事件处理] → 按现有功能分组验证服务、舞区、物品、皮肤、NPC、模拟弹幕和镜头配置。
- [删除内嵌代码时误伤通用表单逻辑] → 只删除带 Disco 名称或只被 Disco 使用的分支，并回归其他控制台页签。
- [iframe 快速切换造成防抖保存未发出] → 已确认不在本次范围，不增加父子通信或额外生命周期协议。
- [`/disco-console` 和 `/disco` 路由混淆] → 页面文案和 URL 明确区分“控制台”和“OBS 舞台画面”，并分别验证两个入口。

## Migration Plan

1. 新增独立 HTML、JS、CSS 和控制台静态资源路由。
2. 将现有 Disco 控制台 HTML 和逻辑迁入新文件，保留全部配置键与 API 调用。
3. 将「Disco 舞台」页签改为 iframe 入口。
4. 删除主控制台内嵌 Disco 结构、专属 JS 分支和专属 CSS。
5. 验证直接访问、iframe 访问、服务启停、NPC、模拟弹幕、配置保存、皮肤、物品和镜头设置。
6. 验证 `/disco` OBS 画面仍独立加载并与控制台实时联动。
7. 回滚时恢复主控制台内嵌区块并移除三个新静态文件与路由，不涉及配置或数据迁移。
