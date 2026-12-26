# Changelog

## 1.0.1 — 2026-12-26

### Removed

- Withdrawn the wider-range DOM takeover: the plugin no longer intercepts native drag handles for the frame columns, conversation width, file navigator, right dock split, or Trajectory details. Dragging those merely moved outer dimensions while React-rendered content did not adapt.
- Removed the widened bounds, preference table writes, observer reapplication, and the corresponding layout takeover tests. Official DSH now owns those drag ranges and inner layouts again.

### Kept

- Windows desktop main-window bounds/maximised memory with the existing `layout-memory\bounds.json` and legacy fallback.
- The original row-snapped left-sidebar panel-list/workspace divider, including scroll alignment, narrow-rail yield and double-click reset.
- Native sidebar width, right-panel width, conversation width and dock split/floating layout remain with DSH's own persistence. File navigator width and Trajectory details width are no longer persisted by this plugin.

## 1.0.0 — 2026-12-25

The merge and rename release. `dsh-window-memory` (0.1.0) and `dsh-sidebar-left-split` (0.3.0) become one bundle, `dsh-layout-memory`. The wider-range additions below were **withdrawn in 1.0.1** and are recorded here only as release history.

### Added

- Wider native layout drags: left sidebar from 140px, right panel from 180px while preserving a 160px centre floor, conversation width from 320px up to column−24px, right dock splits down to 24px/0.5%, file navigator from 80px to row−32px, and Trajectory details from 200px up to min(1200px, split−180px).
- One plugin-owned browser preference table (`dsh-layout-memory:layout-v1`) with reload restore for all widened controls.
- Native right-panel width variable and resize-handle positions are updated together with the frame grid, so the panel's content actually fills the widened column.
- Isolated real-browser evidence captured in [docs/VERIFICATION.md](docs/VERIFICATION.md).

### Kept and migrated

- Windows desktop window bounds/maximised memory, including tray/minimise/full-screen protection, monitor re-fit and debounced native writes. Existing `%DSH_HOME%\window-memory\bounds.json` is read once as a legacy fallback; new writes go to `%DSH_HOME%\layout-memory\bounds.json`.
- The left sidebar's row-snapped panel-list/workspace divider, wheel alignment, one-row minimum, full natural-height maximum, narrow-rail yield and double-click reset. Old stored row count migrates from `dsh-sidebar-left-split:nav-rows`.

### Not claimed

- Native dockkit floating panels keep their official per-session position/size persistence; their range is not widened here.
- Data-table columns, debug Slot Inspector and ordinary resizable textareas are outside this layout-memory release.
- Desktop restart/multi-monitor/icon rendering and real file-preview/Trajectory interaction for the final package remain user/desktop acceptance items.
