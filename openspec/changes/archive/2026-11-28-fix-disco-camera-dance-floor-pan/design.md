# Design

## Context

参见 `proposal.md` 的 Why。当前 `CameraDirector` 只保存 `CameraConfig` 和世界尺寸，自由运镜通过世界级 `cameraBounds()` 得到约 `960–2880` 的中心 X 范围。舞区配置位于 `DiscoConfig.dance_floor`，目前只有角色边界和纵深逻辑使用它。

当前用户配置中：

```text
viewport width = 1920
dance_floor.x = [1100, 3020]
zoom = 1
```

舞区宽度恰好等于可视宽度，因此严格位于舞区内的水平镜头范围只有一个点：`X=2060`。

## Goals / Non-Goals

**Goals:**

- 自由运镜读取舞区 X 范围，而不是仅读取世界宽度。
- 在任意窗口尺寸和缩放倍率下保持完整水平画面位于舞区内。
- 初始镜头 X 对齐舞区中心。
- 配置变化后立即更新边界，不刷新页面。

**Non-Goals:**

- 不约束自动运镜的 Y 轴；Y 继续保持现有世界中心逻辑。
- 不改变手动拖拽、滚轮缩放和触摸缩放的世界边界规则。
- 不改变礼物角色特写和 DJ 台脚本镜头。
- 不新增舞区或相机配置字段。

## Decisions

### 1. 从舞区计算安全中心范围

为相机增加只读舞区引用，并新增纯计算函数：

```text
visibleWidth = viewportWidth / (baseScale * zoom)
floorMinCenter = danceFloor.x[0] + visibleWidth / 2
floorMaxCenter = danceFloor.x[1] - visibleWidth / 2
```

若 `floorMinCenter >= floorMaxCenter`：

```text
center = (danceFloor.x[0] + danceFloor.x[1]) / 2
range = 0
```

否则自由运镜在 `floorMinCenter` 与 `floorMaxCenter` 之间运行。因为舞区配置已经保证位于世界内部，该范围天然不会露出世界左右空白。

### 2. 初始镜头 X 使用舞区中心

相机构造时：

```text
x = (danceFloor.x[0] + danceFloor.x[1]) / 2
y = camera.start.y
zoom = camera.start.zoom
```

默认舞区中心为 `1920`，所以现有默认视觉不变；非对称或收窄舞区会自动以舞区中心开场。初始位置不经过动画，直接作为第一帧状态。

### 3. 自由运镜复用舞区范围

`updateFree()` 不再使用世界级横向中心范围，而使用舞区安全范围。Y 仍取世界相机边界中心。周期、相位和正弦曲线继续沿用现有逻辑。

如果安全范围宽度为零：

- 镜头 X 固定为舞区中心；
- 自由相位仍可继续推进，但在范围恢复后不会发生位置跳变；
- 不执行除零计算。

`setFreePhaseFromX()` 在零范围时直接重置相位为 0。

### 4. 配置与尺寸变化

场景配置更新时，向 `CameraDirector.updateConfig()` 同时传入 `camera` 和 `dance_floor`。如果当前模式为自由运镜，立即将镜头 X 夹入新的舞区安全范围；如果新范围为一点，则居中。

窗口尺寸或基础比例变化时，`resize()` 重新计算可视宽度和安全中心范围。`static` 和 `manual` 模式的现有世界边界行为保持不变，只有恢复自动自由运镜时才进入舞区规则。

### 5. 手动和脚本镜头保持原语义

`clampState()` 仍使用世界边界，因此手动拖拽和脚本镜头不会突然被限制在舞区 X 内。只有自动 `free` 更新使用舞区水平范围。这避免礼物特写、DJ 镜头和用户手动观察因舞区范围而失效。

## Risks / Trade-offs

- 当舞区宽度不大于可视宽度时，默认 1 倍自由运镜会完全静止 → 这是用户明确选择的严格包含规则；扩大舞区或提高缩放后自动恢复运动。
- 舞区只略大于可视宽度时，巡游位移很小 → 范围计算保持真实值，不人为放大幅度。
- 修改舞区可能让当前镜头立即跳到新合法范围 → 使用 clamp 和零范围居中保证状态有效；自动巡游继续平滑运行。
- 窗口变为超宽比例时可视宽度增大，巡游可能停止 → 这是保持舞区完整可见的预期结果。
- 初始镜头不再总是世界中心 → 默认舞区与历史行为一致，只有非对称舞区产生预期偏移。

## Migration Plan

1. 扩展相机导演的输入，加入舞区 X 配置。
2. 加入舞区水平安全范围计算并替换自由运镜横向 bounds。
3. 初始化和配置更新时对齐舞区中心。
4. 验证默认舞区兼容、当前窄舞区固定、略宽舞区小幅巡游和窗口缩放。
5. 若需回滚，恢复相机仅使用世界 `cameraBounds()` 及 `camera.start.x` 即可，不涉及数据迁移。
