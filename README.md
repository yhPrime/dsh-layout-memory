# dsh-layout-memory · 布局记忆

两个旧插件的合并后继：`dsh-window-memory`（Windows 桌面主窗口位置）+ `dsh-sidebar-left-split`（左侧栏面板列表/工作区之间的按行磁吸分隔条）。装好即生效，没有设置页或按钮。

> **1.0.1 更正**：1.0.0 曾接管官方左右栏、会话列宽、文件树、右侧分栏和 Trajectory 详情抓手，把可拖范围放宽。实测拖动只改了外层尺寸，React 驱动的内部界面没有同步适配。1.0.1 已整体撤回这项能力和相关 DOM 接管，不再声称“放宽范围”。

## 这个插件实际做什么

| 对象 | 插件行为 | 范围 |
| --- | --- | --- |
| Windows 桌面主窗口 | Host 半记住正常外框位置、宽高和最大化状态；完全退出重开后恢复 | 沿用 DSH 自己的窗口与系统工作区限制；显示器不可用时移回可见区 |
| 左侧栏：面板列表 / 工作区 | 鼠标悬停交接处出现细分隔线；按住上下拖，一格一个按钮地调两段高度；压小后列表自动出现滚动条并保持整行对齐 | 最少一行、最多全部按钮；双击交接处恢复按内容自适应；侧栏收成窄轨时让开 |

主窗口和侧栏交接条都只操作各自独立的区域：

- 窗口由 Windows 原生窗口接口调整，Host 只改自己所属实例的外框，不修改 DSH 安装文件。
- 侧栏交接条只改左侧栏内部面板列表的高度，不碰 React 管理的子节点，不改主框架、会话、右侧面板或任何官方宽度。

其余原生可调布局交还 DSH 自己，插件不再拦截、覆盖或重新应用它们的宽度/分栏：

- 左侧栏整体宽度、右侧栏宽度、会话正文列宽由 DSH 原生抓手、React store 和官方持久化负责。
- 右侧栏内的水平分栏、停靠/浮动面板位置尺寸由 DSH 自带的会话布局持久化负责。
- 文件预览导航器宽度、Trajectory 详情侧栏由 DSH 原生控制；它们原本只保留在当前页面状态里，本插件不代为跨刷新记忆，也不会去接管。
- 表格数据列、Slot Inspector、普通可拖文本框不属于本插件范围。

因此拖动手感、最小/最大限制和内部 UI 排版都与 DSH 原生一致；DSH 升级改动了没有正式契约的 DOM 时，也不会因为本插件重写样式而出现“能拖但内容不跟随”。

## 侧栏分隔条怎么用

| 操作 | 效果 |
| --- | --- |
| 悬停在「更多」与「工作区」之间 | 出现细分隔线、拖动光标 |
| 按住上下拖动 | 一格 = 一个面板按钮；向下露一行，向上收一行，不会停在半行 |
| 往上拖到底 | 最少留一行，其余用滚动条 |
| 往下拖到底 | 全部按钮露出，不需要滚动 |
| 压小后在列表里滚动 | 一行一步；触控板碎步累积；拖滚动条停下后吸到最近整行 |
| 双击交接处 | 清除行数记忆，恢复内容自适应 |
| 收起侧栏成窄轨 | 自动不接管；展开后恢复记忆 |

行高与行距按实际渲染测量，不写死主题字号；面板增减时自动把记住的行数夹到当前上限；窗口变矮时优先保住工作区的最小高度。样式只用宿主主题变量，不写死配色。

## 存档与重置

| 状态 | 位置 | 兼容 |
| --- | --- | --- |
| 桌面窗口外框 | `%DSH_HOME%\layout-memory\bounds.json`（默认 `%USERPROFILE%\.dsh\layout-memory\bounds.json`） | 新文件不存在时读取旧 `window-memory\bounds.json`，首次保存写到新位置 |
| 面板列表留几行 | 页面 `localStorage` 的 `dsh-layout-memory:sidebar-nav-rows` | 自动读取旧 `dsh-sidebar-left-split:nav-rows`；旧像素键会被清掉 |

窗口存档是 `{version:1, normal:{x,y,width,height}, maximized:false}`。删除窗口存档即回到 DSH 默认窗口位置；双击侧栏交接处或删除行数键即回到自适应。1.0.0 曾写入的 `dsh-layout-memory:layout-v1` 不再读取，留在浏览器里无害。

## 安装与验证

发布物是标准 DSH bundle。用官方 `plugin_manager` 安装打包后的 `.tgz`，在插件管理里确认「布局记忆 / Layout memory」已启用并刷新页面。桌面窗口记忆在桌面版下次启动时恢复；旧 1.0.0 页面刷新后旧覆盖会被移除。

```powershell
node --check client.js
node --test test/placement.test.mjs test/controller.test.mjs test/regression.test.mjs
node test/sidebar.test.mjs
# 一次性 WinForms 测试窗口，不接触正在使用的 DSH 窗口；用桌面版 Electron 运行时执行
$env:ELECTRON_RUN_AS_NODE='1'; & "$env:DSH_NODE_EXECUTABLE" --test test/win32.native.test.mjs
```

- `placement/controller`：窗口外框校验、多显示器规整、最大化/最小化/全屏状态机、延迟落盘与退出补写，15 项。
- `regression`：确认客户端不再包含官方抓手接管、放宽范围的 DOM 标记或旧布局偏好，2 项。
- `sidebar`：行磁吸、滚动对齐、窄轨让位、行数恢复、旧键迁移与卸载清理，69 项。
- `win32.native`：临时 WinForms 窗口的移动、缩放、最大化、最小化及还原矩形读写。

证据分层、未验项和 1.0.0 的撤回说明见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)，版本变更见 [`CHANGELOG.md`](CHANGELOG.md)。

## License

MIT。
