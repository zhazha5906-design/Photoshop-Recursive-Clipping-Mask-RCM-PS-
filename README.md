# RCM —— Photoshop 多层嵌套剪贴 （本脚本制作时使用AI辅助进行，限于笔者没有mac平台环境，无法进行测试，若在使用中出现任何Bug，欢迎反馈）

用**组蒙版**模拟任意深度的递归剪贴：A 限制 B、B 限制 C、C 限制 D……不合并图层，也不修改任何图层样式。

> **TL;DR** — Photoshop's native clipping mask is one level deep. RCM simulates recursive clipping with nested group masks. Five small ExtendScript commands, no plugin, no panel: your layer stack, layer styles and blending modes stay untouched.

---

## 问题

Photoshop 原生剪贴蒙版只有一层：一个基底 + 若干被剪贴图层。当你希望 B 同时受 A 限制、C 又受 B（含 A 的裁剪结果）限制时，原生做不到——把 C 再剪到 B 上，Photoshop 会把 C 并入 A 那一栈，C 只受 A 约束。

## 原理

剪贴单位是「组」，一个组一个蒙版：

```text
A 红椭圆（1 级）
└─ [组 G2]        蒙版 = α(A)
   ├─ B 绿圆（2 级）
   └─ [组 G3]     蒙版 = α(B)
      └─ C 蓝（3 级）
```

- 组蒙版 = 锚点的渲染 alpha；
- 嵌套组的蒙版会自然相乘，于是 C 得到 `α(A) ∩ α(B)`；
- 层级 = 嵌套深度，不需要任何额外的级别数据。

每个受管组在隐藏文本层 `#RCM` 里记一条 `组ID → 锚点ID`。重建时按 ID 找锚点，**不看位置**——移动、排序、改名都不会破坏关系。

![结构示意](assets/diagram.svg)

## 安装

把 `scripts/` 里的 5 个 `.jsx` 复制到 Photoshop 的脚本目录：

| 平台 | 路径 |
|---|---|
| Windows | `C:\Program Files\Adobe\Adobe Photoshop 20XX\Presets\Scripts\RCM\` |
| macOS | `/Applications/Adobe Photoshop 20XX/Presets/Scripts/RCM/` |

复制后重启 Photoshop，即可在 **文件 > 脚本 > RCM** 里看到。

Windows 也可以用安装脚本自动完成：

```powershell
powershell -ExecutionPolicy Bypass -File install\install-windows.ps1
```

也可不加安装，每次用 **文件 > 脚本 > 浏览…** 临时运行。

## 绑定快捷键

**编辑 > 键盘快捷键** → 选「应用程序菜单」→ 展开 **文件 > 脚本** → 给 RCM 命令分配按键。建议：

| 命令 | 建议键 |
|---|---|
| `1-attach-anchor` 挂锚点 | `alt+ctrl+shift+A` |
| `2-rebuild` 重建 | `alt+ctrl+shift+S` |
| `3-release` 解除 | ` alt+ctrl+shift+S+F8` |
| `4-mark-anchor` 设为锚点 | ` 不常用，可不绑` |
| `5-relations` 关系 | 不常用，可不绑 |

## 五个命令

| 文件 | 作用 |
|---|---|
| `1-attach-anchor.jsx` | 选中**图层**（自动为它建组）或**组**，挂到下方，建立组蒙版，并把组设为穿透 |
| `2-rebuild.jsx` | 重算选中范围（自身 + 同锚点同级 + 下方）的组蒙版 |
| `3-release.jsx` | 移除组蒙版与关系记录，组和内容原样保留 |
| `4-mark-anchor.jsx` | 给选中的层加 / 去 `⊘` 前缀，标记为锚点层 |
| `5-relations.jsx` | 列出所有受管组 → 级别 → 依赖 → 锚点，用于排查 |

## 工作流

大项目里推荐这样用：

1. 给每条剪贴链做一个**锚点层**（剪影、形状、或任意承载透明区域的层），选中它 → `F8` 标记成 `⊘xxx`；
2. 选中要受限制的**组**（或图层）→ `F6`。工具优先挂到同父级下方最近的 `⊘` 层，没有才退回“正下方那一层”，并把结果记成 ID；
3. 改完锚点或结构调整后 → `F7` 重建；
4. 不需要这层限制了 → `Shift+F7` 解除。

锚点标记只在**绑定时**起作用；关系一旦建立，删掉 `⊘` 也不会破坏它。

## 保证与限制

**工具承诺**：只写两种东西——组蒙版、组的混合模式（穿透）。**绝不修改图层样式、图层蒙版、图层顺序。**

**限制**：

1. **组蒙版会裁掉组内图层的渲染结果**（外发光、投影会被裁），但不会修改样式参数。需要效果溢出组外时，把那些图层留在组外。
2. **改完父级必须重建**——蒙版是像素快照，不会自动跟随。
3. **复制出来的组不继承关系**：清单按图层 ID 记录，复制得到新 ID，重建会跳过它们。
4. **不要删隐藏层 `#RCM`**：它是清单本体。删掉后蒙版还在，但关系丢失。
5. 8 位文档连续 4 级以上时，边缘 alpha 会轻微变淡——这是交集语义本身，不是精度 bug。
6. 锚点层通常是隐藏的剪影层。若某些版本读取隐藏层透明区异常，请先取消隐藏再重试。

## 性能

- 索引缓存：重建开始时一次遍历建 `id → 图层` 表；
- 临时通道整轮复用，每轮只建一次、删一次；
- 按依赖排序，只对「锚点位于受管组内部」的组补算一遍；
- 整轮只有首尾各一次完整刷新。

重算范围默认只覆盖选区及其下方，不会遍历整份文档。

## 兼容性

- Photoshop 2019 及以上（依赖 ExtendScript 与组蒙版）；
- 已在 Photoshop 2026（27.x）Windows 实测；脚本文件为 UTF-8 with BOM（ExtendScript 需要）；
- 不依赖任何插件、面板或联网。

## 常见问题

见 [docs/troubleshooting.md](docs/troubleshooting.md)；实现细节见 [docs/how-it-works.md](docs/how-it-works.md)。

## 为什么不是 UXP 面板

UXP 面板能常驻、能可视化关系，但有两个硬伤：**不支持插件快捷键**（manifest 的 `shortcut` 字段至今未实现），且**只允许从 Developer Tool 或商店签名包加载**——纯离线复制安装不可靠。对“按键即用”的工作流来说，脚本 + 键盘快捷键反而是更合适的形态。

## 仓库结构

```text
scripts/     五个 .jsx 命令（UTF-8 with BOM）
install/     Windows 安装脚本
docs/        实现说明与排错
assets/      示意图
```

## 许可

[MIT](LICENSE)。欢迎提 issue / PR。
