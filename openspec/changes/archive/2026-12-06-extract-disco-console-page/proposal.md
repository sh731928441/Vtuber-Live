# Proposal

## Why

当前「Disco 舞台」控制台的 HTML、配置绑定、NPC 管理、场景物品和皮肤管理全部写在约 12.6 万字节的 `web/index.html` 中，Disco 专属内容约 600 行，定位和修改都容易影响其他控制台页面。把控制台拆成独立页面，可以沿用「杀戮尖塔2」已有的 iframe 页面模式，显著降低主控制台文件的复杂度。

## What Changes

- 新增 `/disco-console` 独立控制台页面，专门承载现有 Disco 服务、角色与舞池、NPC、模拟弹幕、舞区、场景资源、皮肤、柔光和镜头控件。
- 将 Disco 控制台拆分为独立的 `disco-console.html`、`disco-console.js` 和 `disco-console.css`，结构、行为和页面样式不再混在 `index.html` 中。
- 主控制台的「Disco 舞台」页签改为通过现有 iframe 机制加载 `/disco-console`。
- 独立控制台自行读取 `/api/config`、连接 `/ws` 并调用现有 Disco API，不依赖父页面的 `CFG`、WebSocket 或内嵌函数。
- 从 `index.html` 和主控制台脚本中移除 Disco 专属 HTML、配置渲染、事件处理和页面样式。
- 保留 `/disco` 作为 OBS / 直播姬使用的独立舞台画面，其 PixiJS 场景和现有连接行为不改变。
- 不新增跨 iframe 通信协议，也不处理 iframe 切换过快时可能中断尚未发出的防抖保存；该边界按照已确认范围不纳入本次变更。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `disco-page-isolation`: 增加独立 Disco 控制台页面、主控制台 iframe 接入、页面静态资源边界，以及 `/disco` 舞台画面保持不变的要求。

## Impact

- Web 服务：增加 `/disco-console` 页面及其独立静态资源路由。
- 主控制台：Disco 页签改用 iframe，删除原 Disco 内嵌结构、专属脚本逻辑和页面样式。
- Disco 控制台：新增独立 HTML/JS/CSS，直接复用现有配置、NPC、模拟弹幕、皮肤、场景和 WebSocket API。
- 用户配置与后端 API：不新增或重命名 Disco 配置字段，不改变现有接口和舞台协议。
- 兼容性：页面入口和操作能力保持不变；`/disco` 继续由 OBS 独立打开，不改为控制台页面。
