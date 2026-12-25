# dsh-layout-memory · 布局记忆

让 DSH 记住你亲手调过的布局，并把官方原生拖动的范围放宽。它是两个旧插件的合并后继：`dsh-window-memory`（Windows 桌面窗口位置）+ `dsh-sidebar-left-split`（左侧栏面板列表/工作区的按行磁吸分隔）。装好即生效，没有设置页或按钮。

## 记住什么、放宽到哪里

| 可调对象 | 记忆 | 放宽后的范围 | DSH 0.3.0-rc.5 原生范围 |
| --- | --- | --- | --- |
| 桌面主窗口 | 正常外框位置、宽高、最大化；完全退出重开后恢复 | 仍按当前显示器工作区限制，越界自动移回 | 固定 1280×820，不记忆 |
| 左侧栏宽度 | 拖动结束后保存 | 最小 **140px**，最大为视口减右侧当前栏宽与 160px 中栏底线 | 264–420px |
| 右侧栏宽度（非全屏） | 拖动结束后保存；同时改真正的右侧面板宽度 | 最小 **180px**，向左最多到扣除左栏后只剩 **160px** 中栏 | 最小 300px，最多 70% 且中栏至少 400px |
| 会话正文列宽 | 左右两条原生宽度抓手共用一份偏好 | **320px** 到「会话列宽 − 24px」，保留进入右栏的预留模式仍按一倍位移拖动 | 640px 到「会话列宽 − 176px」 |
| 右侧「工作区文件」预览里的文件树 | 拖动或方向键结束即保存；所有文件导航器共用最后一次宽度 | **80px** 到「所在栏行宽 − 32px」 | 随行宽自适应，最小 180px，最大给预览留 320px 或 120px |
| 右侧栏内的水平分栏 | 以比例保存，每个「会话 + 分栏」独立 | 任一格最小 **24px**（或分栏宽度的 0.5%，取较大者），另一格可占其余全部 | 每格至少 20% |
| Trajectory 详情侧栏 | **双击与原生一样恢复自适应**；选中条目出现后可恢复宽度 | **200px** 到 min(1200px, 分栏宽度 − 180px) | 320px 到 min(720px, 分栏宽度 − 280px) |
| 左侧栏的面板列表 / 工作区高度 | 合并保留原磁吸：一格一个按钮、记行数不记像素；滚动也吸附整行 | 最少 1 行，最多全部按钮；双击交接线回自适应 | 原本不可调 |

「原生范围」来自本机安装的 DSH 0.3.0-rc.5 客户端源码：`dsh-client-ui-layout/columns.ts`、`dsh-client-ui-conversation/.../ConversationWidthControls.tsx`、`dsh-client-ui-sidebar-files/.../store.ts`、`dsh-client-ui-dockkit/engine/constraints.ts`、`dsh-client-ui-trajectory/.../TrajectoryTable.tsx`。它是本插件绑定并验证的版本基线，不是永久 API 承诺。

## 怎么用

- 直接拖官方原有的分隔线/宽度抓手，不需要找新按钮；拖动中尺寸立即跟手，松开时落盘。
- 文件导航器保留原生键盘操作：`Home` 最窄、`End` 最宽、`←/→` 每次 20px，但按放宽后的范围走。
- 双击左侧栏交接处 → 恢复按内容自适应；双击 Trajectory 详情分隔线 → 恢复自适应。
- 官方原有的面板开关、标签、浮窗仍照常工作；收起时该栏不占位，重新展开会回到记住的宽度。

## 边界与取舍

- 窗口外框是 **Windows 桌面版** 专属，由 Host 半用桌面版随附的 `koffi` 调用系统窗口接口；Web/CLI/其他系统上这一半静默停用。浏览器布局部分在 DSH Web 与桌面版的页面都生效。
- 只接管**布局型**原生抓手。官方右侧栏的浮动面板拖移/缩放、标签重排和每个会话的停靠布局本来就有自己的官方持久化，本插件不重写它们，也不扩大浮窗范围；表格数据列、调试器（Slot Inspector）和普通多行文本框的原生拖动不属于这里的布局记忆。
- 浏览器偏好全局一套；文件导航器共用最后宽度。分栏比例按「会话 + 分栏 id」分开保存，新会话采用官方默认比例。官方自己的 localStorage 偏好不被删除或篡改；本插件不依赖它恢复自己的超宽值。
- 原生 React 重渲染时会短暂写回默认宽度，插件在同一帧/下一帧重新应用自己的值；若上游改动这些 DOM 抓手或 CSS 变量名，将静默退回官方行为，不会破坏页面。
- 多个 DSH 桌面窗口同时运行时各管自己的主窗口，但共用 Windows 窗口存档，谁最后改动谁决定下次恢复值。窗口最小化、全屏不覆盖正常外框；显示器消失时自动移回可见工作区。
- 浏览器存储不可用（隐私禁用等）时本次页面仍生效但不跨刷新记忆；错误/过期的偏好会被忽略。

## 存档位置与迁移

| 状态 | 位置 | 旧版迁移 |
| --- | --- | --- |
| 桌面窗口外框 | `%DSH_HOME%\layout-memory\bounds.json`（默认 `%USERPROFILE%\.dsh\layout-memory\bounds.json`） | 首次找不到新文件时读取旧 `window-memory\bounds.json`，首次保存写到新位置 |
| 页面布局偏好 | 页面 localStorage 的 `dsh-layout-memory:layout-v1` | 自动读取旧 `dsh-sidebar-left-split:nav-rows` 并复制到 `dsh-layout-memory:sidebar-nav-rows` |

窗口 JSON 形如 `{"version":1,"normal":{"x":0,"y":0,"width":1280,"height":820},"maximized":false}`；页面偏好保存 `frame.sidebar/rightbar`、`conversation`、`files`、`docks`、`trajectory`，非法数值忽略。要重置全部页面布局可在开发者工具删掉上述 `localStorage` 键后刷新；只重置某个拖动项则重新拖到想要的位置。

## 安装、停用与回滚

发布物是标准 DSH bundle。安装用官方 `plugin_manager` 的 `install_bundle` 指向打包后的 `.tgz`，或在插件管理中选择本地插件。升级/重装后按插件管理提示刷新页面；Host 窗口记忆在桌面版下次启动时恢复。停用或卸载后，原生 React 会写回自己的宽度，不会保留本插件的内联覆盖；DSH 安装目录始终没有被修改。

## 验证

```powershell
node --test test/placement.test.mjs test/controller.test.mjs test/layout.test.mjs
node test/sidebar.test.mjs
# 用桌面版 Electron 运行时执行的一次性原生窗口测试，不碰用户正在用的 DSH 窗口：
$env:ELECTRON_RUN_AS_NODE='1'; & "$env:DSH_NODE_EXECUTABLE" --test test/win32.native.test.mjs
```

- `placement/controller`：窗口外框校验、多显示器规整、最大化/最小化/全屏状态机、延迟落盘与退出补写。
- `layout`：用最小 DOM/CSS 几何替身验证各拖动的读取、计算、保存、React 复位后重应用与销毁回滚。
- `sidebar`：原插件的行磁吸、滚动对齐、窄轨让位、行数恢复与旧键迁移。
- `win32.native`：临时 WinForms 窗口验证移动、缩放、最大化、最小化及还原矩形的系统读写。

真实验收还用隔离 `DSH_HOME` 的 `dsh web` + 无头 Edge CDP 验证了真实页面的左右栏、分栏、会话宽轴与刷新恢复；当前工作桌面的真实重启签收仍需用户完成。证据层级与未验项见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)，版本变更见 [`CHANGELOG.md`](CHANGELOG.md)。

## License

MIT。原始需求来自 yhPrime 的自用 DSH 插件工作区。
