# Design

## Context

参见 `proposal.md` 的 Why。前端类型和角色视图已经支持 `left | right` 并据此水平翻转 Sprite，但服务端角色模型、创建消息和快照都没有该字段。水平移动目前只把方向写入瞬时 `move` 消息，没有保存到角色状态。

## Goals / Non-Goals

**Goals:**

- 在服务端角色生命周期内持久化朝向。
- 新建真实观众角色和手动 NPC 都随机朝向。
- 刷新和重连通过快照恢复朝向。
- 水平移动更新朝向，纯垂直移动保持朝向。

**Non-Goals:**

- 不增加控制台方向控件。
- 不在每次渲染、重复事件或重连时重新随机。
- 不改变 Sprite 翻转方式或角色动画。

## Decisions

### 1. 方向属于服务端角色状态

为服务端 `DiscoCharacter` 增加：

```text
direction: "left" | "right" = "left"
```

默认值仅用于兼容内部构造和旧数据；所有正常创建路径都会显式传入随机结果。

### 2. 创建时使用现有注入 RNG

新增统一的 `_choose_direction()`：

```python
return self._rng.choice(("left", "right"))
```

真实观众角色由 `_ensure_character()` 创建，手动 NPC 由 `add_manual_npc()` 创建；两条路径都调用同一方法。使用现有 `self._rng` 可以继续支持确定性测试注入。

### 3. 创建消息与快照携带方向

`DiscoCharacter.snapshot()` 和 `_emit_create()` 都输出 `direction`。前端现有状态存储与角色视图已经读取该字段，因此不需要改变视觉实现。

服务端字段保持字符串约束；非 `left`/`right` 的异常内部值在输出前规范为 `left`，避免无效方向传入前端。

### 4. 水平移动更新持久状态

在 `_move_character_target()` 中，当 `dx` 非零时先更新：

```text
character.direction = "left" if dx < 0 else "right"
```

移动消息复用保存后的方向。`dx == 0` 时不修改角色方向。因此刷新后快照仍能恢复最后一次有效水平移动产生的朝向。

### 5. 已存在角色与兼容性

`_ensure_character()` 命中已有角色时只刷新活动时间，不改变方向。重复 `/disco 创建角色` 同样不会重随机。旧前端消息缺少 `direction` 时仍使用现有 `normalizeCharacter()` 的左向回退。

## Risks / Trade-offs

- 随机分布在小样本中可能连续出现同向 → 这是等概率随机的正常结果，不增加强制交替逻辑。
- 刷新时会恢复最后方向，而不是重新随机 → 符合角色状态连续性。
- 新增字段改变 WebSocket payload → 前端已支持，旧客户端缺少字段时采用左向兼容。
- 真实创建与 NPC 路径分叉后可能漏掉随机逻辑 → 让两条路径共用 `_choose_direction()` 并在任务中按所有创建入口验证。

## Migration Plan

1. 扩展服务端角色模型和方向随机函数。
2. 接入真实观众与手动 NPC 创建路径。
3. 在创建消息、快照和移动消息中输出并保存方向。
4. 重新构建前端发布资源并验证刷新恢复。
5. 回滚时移除服务端字段，前端继续使用左向默认值，不涉及持久化迁移。
