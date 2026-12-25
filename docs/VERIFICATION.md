# Verification · 2026-12-25

Environment: Windows x64, DeepSeek Harness `0.3.0-rc.5`, Edge 159.0.4402.78 headless via CDP. The desktop window used by the user was not moved or resized; browser checks ran in an isolated `DSH_HOME` with a fresh web profile and the packed `1.0.0` artifact.

## Automated suites

| Suite | Result | Scope |
| --- | --- | --- |
| `placement.test.mjs` + `controller.test.mjs` + `layout.test.mjs` | 26/26 | monitor-fit rules, window state machine/debounce, all client adapters through a DOM/CSS geometry fixture |
| `sidebar.test.mjs` | 69/69 | legacy row snapping, wheel alignment, rail, reset, persistence and old-key migration |
| `client.js` syntax | pass | `node --check` |
| `win32.native.test.mjs` | 1/1 in the pre-merge host run | disposable WinForms window; native module unchanged, not rerun from the final tarball |

## Isolated real-page evidence

- The installed bundle registered its two style elements in the actual DSH renderer.
- Left sidebar: real pointer drag changed computed grid tracks from `280px 1320px 0px` to `900px 700px 0px`, then to `1440px 160px 0px` at a 1600px viewport. The native handle moved to 900/1440. After reload, the widened value was still applied.
- Right sidebar: real drag changed `280px 600px 720px` to `280px 160px 1160px`; the actual `[data-sidebar-right-panel]` width, its `--dsh-sidebar-right-panel-width`, and its dock pane all changed from 720px to 1160px. The handle moved from 880px to 440px. Reload and a later viewport-triggered rerender kept the widened layout.
- Dock split: native split button created `split4` at 1160px. A real dragged share went from `0.5/0.5` to `0.024138/0.975862`, computed pane widths `28px/1132px` (native floor would be 20%). Reload restored the same ratio and widths.
- Conversation width axis: against the real DSH document, setting the user width through the merged capture handlers resolved `--dsh-chat-content-width-resolved` to `1045px` then `1296px` for a 1320px column (native max `1144px`), and to `320px` inward. The persisted `conversation` value was written on pointer release. Because this isolated profile had no model credentials/messages, the page was in the hero phase; the drag was delivered to temporary handles carrying the native `data-width-handle` attributes inside the real conversation body, not to the React-rendered active-phase handles.
- Files navigator: component was opened in the real right bar. It showed the official whole-page tree in the fresh empty workspace (no preview and no resize handle). The preview resize path was therefore exercised only by the geometry fixture, not against a real file preview.
- Trajectory detail pane and floating panes were not opened in the real isolated page. Trajectory is covered by the geometry fixture; dockkit floating panes keep their existing native persistence.

## Desktop and delivery status

- Final tarball: `dist/dsh-layout-memory-1.0.0.tgz`; the release checksum is recorded in the repository release notes and the workspace handoff.
- Installed with the official plugin manager into the desktop profile from that persistent `dist` path; old bundles were removed through the same official API.
- Not verified here: signing out of and back into the actual desktop DSH window, real desktop maximize/fullscreen/multi-monitor behavior for this final package, rendered icon in Plugin Manager, real file-preview drag, and real Trajectory interaction. These remain explicit user/desktop acceptance items.
