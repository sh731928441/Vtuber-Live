# Tasks

## 1. 独立页面与静态路由

- [x] 1.1 新增 `web/disco-console.html`、`web/disco-console.js`、`web/disco-console.css`，页面引用 `/index.css` 和独立脚本/样式，通过浏览器直接打开文件结构检查确认三个资源互相引用正确
- [x] 1.2 在 `main.py` 注册 `/disco-console`、`/disco-console.js`、`/disco-console.css`，通过本机服务请求三个地址均返回 200 和正确内容

## 2. Disco 控制台页面迁移

- [x] 2.1 将主控制台现有 Disco 服务、角色与舞池、NPC、模拟弹幕、统一舞区、分层资源、柔光和镜头卡片完整迁入独立 HTML，逐项对比迁移前后控件 ID、`data-k` 和 `data-show` 无缺失
- [x] 2.2 将 Disco 皮肤、场景物品和 iframe 页面布局样式迁入 `disco-console.css`，通过独立页面与 iframe 中检查卡片、按钮、缩略图、动态物品和 toast 视觉正常

## 3. 独立控制台行为

- [x] 3.1 在 `disco-console.js` 实现独立配置加载、数组字段 patch、防抖保存、保存失败回滚和 toast，通过修改普通字段与舞区数组字段后读取 `/api/config` 验证持久化
- [x] 3.2 迁移固定资源、动态物品和角色皮肤渲染及操作，新增/删除/排序/缩放/路径比例/水平翻转逐项操作并验证配置和界面同步
- [x] 3.3 迁移 Disco 启停、调试状态、NPC 添加/删除、模拟弹幕、复制舞台地址和打开 `/disco`，通过实际按钮操作验证状态和提示正确
- [x] 3.4 在独立页面实现自己的 `/ws` 连接与重连，处理 `snapshot`、`config`、NPC `create` 和 `despawn`，通过启动/暂停及 NPC 操作验证无需父页面也能实时更新

## 4. 主控制台切换与清理

- [x] 4.1 将主控制台「Disco 舞台」页签改为 iframe 入口 `/disco-console`，通过点击页签验证 iframe 加载且入口名称不变
- [x] 4.2 从 `index.html` 删除完整 `<section id="disco">` 及 Disco 专属状态、渲染函数、事件监听、WebSocket 分支和初始化加载，通过搜索确认主页面不再包含 Disco 控制台结构或业务函数
- [x] 4.3 从 `index.css` 删除 Disco 专属样式，通过主控制台其他页签和独立控制台视觉回归确认没有误删通用样式

## 5. 集成与回归

- [x] 5.1 运行 `node --check web/disco-console.js`、Python 语法编译、OpenSpec 严格校验和 `git diff --check`，验证静态检查通过
- [x] 5.2 直接访问 `/disco-console` 并验证配置、启停、NPC、模拟弹幕、皮肤、动态物品、柔光和镜头全部可用，刷新后能从服务端恢复状态
- [x] 5.3 通过主控制台 iframe 打开 Disco 控制台，验证页签切换、视觉布局和实时状态正常，且其他控制台页签没有被拆分改动影响
- [x] 5.4 同时打开 `/disco-console` 与 `/disco`，验证控制台配置和 NPC 操作能按现有 WebSocket 协议实时反映到 OBS 舞台画面，暂停和重新启动行为不变
- [x] 5.5 检查发布静态资源包含三个新文件，移除一次性验证脚本和调试代码，确认最终改动只保留控制台拆分、路由、样式和必要规格文件
