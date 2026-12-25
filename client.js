/**
 * dsh-layout-memory — 客户端半（Client half）。
 *
 * 左侧栏（DSH 原生 sidebar）是上下两段：上面是全局面板列表（一行一个面板，
 * 末尾常驻「更多」），下面是「工作区」浏览区（会话树，自己内部滚动）。
 * 面板列表的高度由内容决定、不可调；窗口一矮，「工作区」就被压缩到几乎看不见。
 *
 * 这个客户端半只做一件事：把两段之间的交接变成**按行磁吸**的分隔条。
 *  - 交接处（「工作区」段上边缘 ±5px）悬浮出 2px 分隔线 + `row-resize` 光标；
 *  - 按住上下拖动时，面板列表的高度按「一个按钮」为一格跳：往下拖一格露一行，
 *    往上拖一格收一行，不会停在半行上；
 *  - **最小一格**：只露一行（其余靠滚动条）；**最大**：所有按钮都露出来、不需要滚动，
 *    再往下拖也到顶了；
 *  - 双击交接处回到「按内容自适应」；
 *  - 记忆的是「留几行」（不是像素），换主题/字号后仍然对齐行；
 *  - 侧栏收起成窄轨（`*_collapsed`）时自动让开；窗口变矮时自动回收到「工作区」的最小高度。
 *
 * 不插入任何子节点（React 管着这棵树的 children），只用标记属性 + CSS 变量驱动样式，
 * 因此上游重渲染不会把分隔条冲掉。选择器只依赖上游 CSS Module 的类名后缀
 * （`_regionArea` / `_panelList`）与结构位置，不依赖哈希前缀。
 */
window.__ModuleLoader__.load({
  id: "dsh-layout-memory",
  factory: () => {
    /** 与 package.json 的 name 一致（模块 id 与样式归属标记）。 */
    const PACKAGE_ID = "dsh-layout-memory";
    /** 「工作区」浏览区：左上面板列表的下一段。 */
    const REGION_SELECTOR = '[class*="_regionArea"]';
    /** 全局面板列表（`<nav>`）的类名后缀。 */
    const NAV_CLASS_FRAGMENT = "_panelList";
    /** 交接处的吸附半径（像素）：在这个范围内按下才算抓住分隔条。 */
    const HIT_PX = 5;
    /** 磁吸最少留几行。 */
    const MIN_ROWS = 1;
    /** 量不到真实行高时的兜底：一行按钮 36px、行间距 2px。 */
    const FALLBACK_ROW_PX = 36;
    const FALLBACK_GAP_PX = 2;
    /** 「工作区」保留的最小高度；窗口太矮时靠它反向回收面板列表。 */
    const REGION_MIN_PX = 120;
    /** 面板内容随会话与面板变化反复挂载，扫描做节流。 */
    const SCAN_DELAY_MS = 120;
    /** 拖动结束后再摘 click 监听，保证本轮点击已被吞掉。 */
    const SWALLOW_CLICK_MS = 0;
    /** 滚轮累计超过这个像素才跳一行（触控板的小碎步先攒着）。 */
    const WHEEL_STEP_PX = 16;
    /** 非滚轮方式的滚动（拖滚动条、键盘）停下多久后对齐到整行。 */
    const SCROLL_SNAP_MS = 90;
    /** 存「留几行」。 */
    const STORAGE_KEY = "dsh-layout-memory:sidebar-nav-rows";
    /** 合并前的行数键；首次读取时迁移。 */
    const PREVIOUS_ROWS_KEY = "dsh-sidebar-left-split:nav-rows";
    /** 旧版本存的是像素高度，读到就清掉，避免被当成行数。 */
    const LEGACY_STORAGE_KEY = "dsh-sidebar-left-split:nav-height";
    /** 面板列表高度变量，由样式表消费。 */
    const HEIGHT_VAR = "--dsh-split-nav";
    /** 列根上的标记：本插件接管了这一列。 */
    const ROOT_ATTR = "data-dsh-sidebar-split";
    /** 列根上的标记：交接处被悬浮。 */
    const HOVER_ATTR = "data-dsh-split-hover";
    /** 列根上的标记：正在拖动交接。 */
    const DRAG_ATTR = "data-dsh-split-drag";
    /** 列根上的标记：侧栏处于收起的窄轨形态（此时不接管高度）。 */
    const RAIL_ATTR = "data-dsh-split-rail";

    const CSS = `
body [${ROOT_ATTR}] > nav[class*="${NAV_CLASS_FRAGMENT}"] {
  box-sizing: border-box;
  flex: 0 0 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
}
body [${ROOT_ATTR}]:not([${RAIL_ATTR}]) > nav[class*="${NAV_CLASS_FRAGMENT}"] {
  height: var(${HEIGHT_VAR}, auto);
}
body [${ROOT_ATTR}] > ${REGION_SELECTOR} {
  box-sizing: border-box;
  position: relative;
  flex: 1 1 0;
  min-height: 0;
}
body [${ROOT_ATTR}] > ${REGION_SELECTOR}::before {
  content: "";
  position: absolute;
  z-index: 2;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: var(--dsw-alias-border-l1);
  opacity: 0;
  transition: opacity .12s var(--ds-ease-in-out, ease), height .12s var(--ds-ease-in-out, ease);
  pointer-events: none;
}
body [${ROOT_ATTR}][${HOVER_ATTR}] > ${REGION_SELECTOR}::before,
body [${ROOT_ATTR}][${DRAG_ATTR}] > ${REGION_SELECTOR}::before {
  height: 2px;
  opacity: 1;
  background: var(--dsw-alias-border-l2);
}
body [${ROOT_ATTR}][${HOVER_ATTR}] > ${REGION_SELECTOR},
body [${ROOT_ATTR}][${DRAG_ATTR}] > ${REGION_SELECTOR} {
  cursor: row-resize;
}
body [${ROOT_ATTR}][${DRAG_ATTR}] {
  -webkit-user-select: none;
  user-select: none;
}
`;

    /** 读出上次留的行数；读不到或不可用就返回 null（= 按内容自适应）。 */
    function readStoredRows() {
      try {
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
        let raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw === null) {
          raw = window.localStorage.getItem(PREVIOUS_ROWS_KEY);
          if (raw !== null) window.localStorage.setItem(STORAGE_KEY, raw);
        }
        if (raw === null) return null;
        const value = Number(raw);
        if (!Number.isFinite(value) || value < MIN_ROWS) return null;
        return Math.round(value);
      } catch {
        return null;
      }
    }

    /** 记下行数；null 表示清掉记忆。存储不可用（隐私模式）时静默跳过。 */
    function writeStoredRows(value) {
      try {
        if (value === null) window.localStorage.removeItem(STORAGE_KEY);
        else window.localStorage.setItem(STORAGE_KEY, String(Math.round(value)));
      } catch {
        /* 存储被禁用：本次会话内仍然有效 */
      }
    }

    /** 收起成窄轨时上游会给列根加上 `*_collapsed`；哈希前缀不稳定，按后缀判断。 */
    function isRail(root) {
      const list = root.classList;
      if (list === undefined || list === null) return false;
      for (let index = 0; index < list.length; index += 1) {
        if (String(list[index]).endsWith("_collapsed")) return true;
      }
      return false;
    }

    /** 列根直接子节点里的全局面板列表（`<nav>`）；没有就不接管。 */
    function findNav(region) {
      const root = region.parentElement;
      if (root === null) return null;
      for (const child of root.children) {
        if (child === region) continue;
        const className = typeof child.className === "string" ? child.className : "";
        if (child.tagName === "NAV" && className.includes(NAV_CLASS_FRAGMENT)) return child;
      }
      return null;
    }

    return {
      inject: [],
      apply(ctx) {
        // 样式表：随插件卸载自动移除。
        ctx.effect(() => {
          const tag = document.createElement("style");
          tag.setAttribute("data-plugin-css", PACKAGE_ID);
          tag.textContent = CSS;
          document.head.appendChild(tag);
          return () => tag.remove();
        }, PACKAGE_ID + ": stylesheet");

        // 分隔条本体：扫描列 → 标记 → 指针手势 → 按行磁吸 → 记忆行数。
        ctx.effect(() => {
          /** 已接管的列根 → { root, region, nav, observer, rows, height, applying } */
          const tracked = new Map();
          let scanTimer = null;
          let mutationObserver = null;
          /** 正在拖动时的现场；同一时刻只可能有一个。 */
          let dragging = null;

          const setAttr = (element, name) => {
            if (element.getAttribute(name) === "") return;
            element.setAttribute(name, "");
          };
          const clearAttr = (element, name) => {
            if (element.getAttribute(name) === null) return;
            element.removeAttribute(name);
          };

          /**
           * 量面板列表的「行栅格」：一行多高、行间距多大、一共几行、全部露出要多高。
           * 用子节点的实际矩形推，而不是硬编码 36px——行高随主题与字号变。
           * `scrollHeight` 给的是内容总高（即使当前被压着），正好是「全显示」的上限。
           */
          const measureGrid = (nav) => {
            if (nav === null) return null;
            const rects = [];
            for (const child of nav.children) {
              const rect = child.getBoundingClientRect();
              if (rect.height > 0) rects.push(rect);
            }
            if (rects.length === 0) {
              return {
                count: 0,
                rowHeight: FALLBACK_ROW_PX,
                gap: FALLBACK_GAP_PX,
                step: FALLBACK_ROW_PX + FALLBACK_GAP_PX,
                max: FALLBACK_ROW_PX,
              };
            }
            const rowHeight = rects[0].height;
            let step = rects.length > 1 ? rects[1].top - rects[0].top : 0;
            if (!(step > rowHeight)) step = rowHeight + FALLBACK_GAP_PX;
            const gap = Math.max(0, step - rowHeight);
            const content = rects.length * rowHeight + (rects.length - 1) * gap;
            const max = nav.scrollHeight > 0 ? nav.scrollHeight : content;
            return { count: rects.length, rowHeight, gap, step, max: Math.max(max, content) };
          };

          /** 留 rows 行时面板列表该多高；留满全部行时直接给「全显示」的总高。 */
          const heightForRows = (grid, rows) => {
            if (grid === null) return null;
            if (grid.count === 0) return Math.max(grid.rowHeight, rows * grid.step);
            if (rows >= grid.count) return grid.max;
            return rows * grid.rowHeight + (rows - 1) * grid.gap;
          };

          /** 目标像素落在第几行（磁吸的核心：四舍五入到整行）。 */
          const rowsForHeight = (grid, height) => {
            if (grid === null) return MIN_ROWS;
            if (grid.step <= 0) return MIN_ROWS;
            const rows = Math.round((height + grid.gap) / grid.step);
            return Math.min(Math.max(MIN_ROWS, rows), Math.max(MIN_ROWS, grid.count));
          };

          /** 把记录的高度写到列根变量上；rows 为 null 表示交还给 CSS 的 auto。 */
          const applyHeight = (record) => {
            if (record.rows === null || record.height === null) record.root.style.removeProperty(HEIGHT_VAR);
            else record.root.style.setProperty(HEIGHT_VAR, `${Math.round(record.height)}px`);
          };

          /**
           * 把面板列表吸到与 candidate 像素最接近的整行，并在「工作区」被压破下限时
           * 继续往回退行（退到 1 行为止）。用实测高度回退而不是预算兄弟节点高度：
           * 顶栏/品牌行随平台与 windows-titlebar 变高变矮，算出来的上限经常是错的。
           */
          const resizeNav = (record, candidate) => {
            const grid = measureGrid(record.nav);
            if (grid === null || record.nav === null) return record.height;
            let rows = rowsForHeight(grid, candidate);
            let height = heightForRows(grid, rows);
            record.rows = rows;
            record.height = height;
            applyHeight(record);
            while (rows > MIN_ROWS && record.region.getBoundingClientRect().height < REGION_MIN_PX) {
              rows -= 1;
              height = heightForRows(grid, rows);
              record.rows = rows;
              record.height = height;
              applyHeight(record);
            }
            return height;
          };

          const clearHover = (record) => {
            clearAttr(record.root, HOVER_ATTR);
          };

          /** 拖动结束后收拾监听器；click 用宏任务再摘，保证本轮点击已被吞掉。 */
          const endDrag = () => {
            if (dragging === null) return;
            const record = dragging.record;
            dragging = null;
            clearAttr(record.root, DRAG_ATTR);
            clearHover(record);
            document.removeEventListener("pointermove", onDragMove, true);
            document.removeEventListener("pointerup", onDragEnd, true);
            document.removeEventListener("pointercancel", onDragEnd, true);
            if (typeof window.setTimeout === "function") {
              window.setTimeout(() => document.removeEventListener("click", swallowClick, true), SWALLOW_CLICK_MS);
            }
          };

          const onDragMove = (event) => {
            if (dragging === null) return;
            const delta = event.clientY - dragging.startY;
            resizeNav(dragging.record, dragging.startHeight + delta);
            event.preventDefault();
          };

          const onDragEnd = () => {
            if (dragging === null) return;
            writeStoredRows(dragging.record.rows);
            endDrag();
          };

          const swallowClick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            endDrag();
          };

          /** 交接线的当前纵坐标（取「工作区」段的上边缘）。 */
          const seamY = (record) => record.region.getBoundingClientRect().top;

          const onPointerMove = (event) => {
            const record = tracked.get(event.currentTarget);
            if (record === undefined) return;
            if (dragging !== null) return;
            if (record.nav === null || isRail(record.root)) {
              clearHover(record);
              return;
            }
            if (Math.abs(event.clientY - seamY(record)) <= HIT_PX) setAttr(record.root, HOVER_ATTR);
            else clearHover(record);
          };

          const onPointerLeave = (event) => {
            const record = tracked.get(event.currentTarget);
            if (record === undefined) return;
            clearHover(record);
          };

          const onPointerDown = (event) => {
            const record = tracked.get(event.currentTarget);
            if (record === undefined) return;
            if (event.button !== undefined && event.button !== 0) return;
            if (record.nav === null || isRail(record.root)) return;
            if (Math.abs(event.clientY - seamY(record)) > HIT_PX) return;
            event.preventDefault();
            event.stopPropagation();
            const grid = measureGrid(record.nav);
            if (grid === null) return;
            // 从「当前实际高度」起拖：没手动调过时就是内容自然高度。
            const startHeight = record.height === null
              ? Math.min(grid.max, grid.count * grid.rowHeight + Math.max(0, grid.count - 1) * grid.gap)
              : record.height;
            dragging = { record, startY: event.clientY, startHeight };
            setAttr(record.root, DRAG_ATTR);
            setAttr(record.root, HOVER_ATTR);
            document.addEventListener("pointermove", onDragMove, true);
            document.addEventListener("pointerup", onDragEnd, true);
            document.addEventListener("pointercancel", onDragEnd, true);
            document.addEventListener("click", swallowClick, true);
          };

          const onDoubleClick = (event) => {
            const record = tracked.get(event.currentTarget);
            if (record === undefined) return;
            if (record.nav === null || isRail(record.root)) return;
            if (Math.abs(event.clientY - seamY(record)) > HIT_PX) return;
            event.preventDefault();
            event.stopPropagation();
            record.rows = null;
            record.height = null;
            applyHeight(record);
            writeStoredRows(null);
          };

          /**
           * 面板列表被压小、要滚动时也按整行跳：
           *  - `wheel` 自己接管：一行一步；触控板的小碎步先攒到 WHEEL_STEP_PX 再跳；
           *  - 拖滚动条 / 键盘这类滚动，停下 SCROLL_SNAP_MS 后对齐到最近整行。
           * 全部行都露出来（没得滚）时不拦事件，滚轮照常交给页面。
           */
          const attachScrollSnap = (record) => {
            if (record.scrollNav === record.nav) return;
            if (record.scrollNav !== null) {
              record.scrollNav.removeEventListener("wheel", record.onWheel);
              record.scrollNav.removeEventListener("scroll", record.onScroll);
            }
            record.scrollNav = record.nav;
            if (record.nav === null) return;
            record.onWheel = (event) => {
              const nav = record.nav;
              if (nav === null || isRail(record.root)) return;
              const scrollable = nav.scrollHeight - nav.clientHeight;
              if (scrollable <= 1) return;
              const grid = measureGrid(nav);
              if (grid === null || grid.count === 0) return;
              const step = grid.step > 0 ? grid.step : grid.rowHeight;
              event.preventDefault();
              record.wheelAcc += event.deltaY;
              if (Math.abs(record.wheelAcc) < WHEEL_STEP_PX) return;
              const direction = record.wheelAcc > 0 ? 1 : -1;
              record.wheelAcc = 0;
              const from = Math.round(nav.scrollTop / step) * step;
              nav.scrollTop = Math.min(scrollable, Math.max(0, from + direction * step));
            };
            record.onScroll = () => {
              if (record.snapTimer !== null) window.clearTimeout(record.snapTimer);
              record.snapTimer = window.setTimeout(() => {
                record.snapTimer = null;
                const nav = record.nav;
                if (nav === null) return;
                const scrollable = nav.scrollHeight - nav.clientHeight;
                if (scrollable <= 1) return;
                const grid = measureGrid(nav);
                if (grid === null || !(grid.step > 0)) return;
                const snapped = Math.min(scrollable, Math.max(0, Math.round(nav.scrollTop / grid.step) * grid.step));
                if (Math.abs(snapped - nav.scrollTop) > 0.5) nav.scrollTop = snapped;
              }, SCROLL_SNAP_MS);
            };
            record.nav.addEventListener("wheel", record.onWheel, { passive: false });
            record.nav.addEventListener("scroll", record.onScroll, { passive: true });
          };

          /** 重新确认交接对象、窄轨状态与记忆的行数；上游重渲染后调用。 */
          const refresh = (record) => {
            const region = record.region;
            if (!region.isConnected) return;
            record.nav = findNav(region);
            attachScrollSnap(record);
            setAttr(record.root, ROOT_ATTR);
            if (isRail(record.root)) setAttr(record.root, RAIL_ATTR);
            else clearAttr(record.root, RAIL_ATTR);
            if (record.rows === null) {
              record.height = null;
              applyHeight(record);
              return;
            }
            const grid = measureGrid(record.nav);
            const height = heightForRows(grid, record.rows);
            if (height === null) applyHeight(record);
            else resizeNav(record, height);
          };

          const untrack = (record) => {
            const { root } = record;
            tracked.delete(root);
            root.removeEventListener("pointermove", onPointerMove);
            root.removeEventListener("pointerleave", onPointerLeave);
            root.removeEventListener("pointerdown", onPointerDown);
            root.removeEventListener("dblclick", onDoubleClick);
            if (record.observer !== null) record.observer.disconnect();
            if (record.scrollNav !== null) {
              record.scrollNav.removeEventListener("wheel", record.onWheel);
              record.scrollNav.removeEventListener("scroll", record.onScroll);
              record.scrollNav = null;
            }
            if (record.snapTimer !== null) window.clearTimeout(record.snapTimer);
            if (dragging !== null && dragging.record === record) endDrag();
            clearAttr(root, ROOT_ATTR);
            clearAttr(root, HOVER_ATTR);
            clearAttr(root, DRAG_ATTR);
            clearAttr(root, RAIL_ATTR);
            root.style.removeProperty(HEIGHT_VAR);
          };

          const track = (root, region) => {
            const record = {
              root,
              region,
              nav: null,
              rows: readStoredRows(),
              height: null,
              applying: false,
              observer: null,
              scrollNav: null,
              onWheel: null,
              onScroll: null,
              wheelAcc: 0,
              snapTimer: null,
            };
            if (typeof ResizeObserver === "function") {
              record.observer = new ResizeObserver(() => {
                if (record.applying) return;
                if (dragging !== null && dragging.record === record) return;
                if (record.rows === null || record.height === null) return;
                record.applying = true;
                try {
                  resizeNav(record, record.height);
                } finally {
                  record.applying = false;
                }
              });
              record.observer.observe(root);
            }
            root.addEventListener("pointermove", onPointerMove);
            root.addEventListener("pointerleave", onPointerLeave);
            root.addEventListener("pointerdown", onPointerDown);
            root.addEventListener("dblclick", onDoubleClick);
            tracked.set(root, record);
            refresh(record);
          };

          const scan = () => {
            const region = document.querySelector(REGION_SELECTOR);
            const root = region === null ? null : region.parentElement;
            for (const record of [...tracked.values()]) {
              if (!record.root.isConnected || !record.region.isConnected || record.root !== root) untrack(record);
            }
            if (root === null) return;
            const existing = tracked.get(root);
            if (existing === undefined) track(root, region);
            else {
              existing.region = region;
              refresh(existing);
            }
          };

          const scheduleScan = () => {
            if (scanTimer !== null) return;
            scanTimer = window.setTimeout(() => {
              scanTimer = null;
              scan();
            }, SCAN_DELAY_MS);
          };

          mutationObserver = new MutationObserver(scheduleScan);
          mutationObserver.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["class"],
          });
          scan();

          return () => {
            if (scanTimer !== null) window.clearTimeout(scanTimer);
            mutationObserver.disconnect();
            for (const record of [...tracked.values()]) untrack(record);
          };
        }, PACKAGE_ID + ": splitter");

        ctx.effect(() => {
          try {
            return installLayoutMemory(PACKAGE_ID);
          } catch (error) {
            if (globalThis.__DSH_LAYOUT_MEMORY_DEBUG__ === true) throw error;
            /* Never let optional layout enhancement break the Host UI. */
            return () => {};
          }
        }, PACKAGE_ID + ": native layout");
      },
    };
  },
});

/**
 * The wider sibling of the sidebar splitter. DSH 0.3 ships several native drag
 * affordances but deliberately clamps each one. This block installs capture
 * listeners for those exact handles, keeps a plugin-owned preference table,
 * and writes the final CSS/DOM geometry the native controls already consume.
 * Native React handlers stay untouched for every gesture we do not claim.
 */
function installLayoutMemory(PACKAGE_ID) {
  if (
    typeof window === "undefined"
    || typeof document === "undefined"
    || typeof window.addEventListener !== "function"
    || typeof document.querySelectorAll !== "function"
    || typeof window.MutationObserver !== "function"
  ) return () => {};

  const KEY = "dsh-layout-memory:layout-v1";
  const LIMIT = {
    sidebarMin: 140,
    rightbarMin: 180,
    centerMin: 160,
    conversationMin: 320,
    conversationGutter: 24,
    filesMin: 80,
    filesGutter: 32,
    dockMinPx: 24,
    trajectoryMin: 200,
    trajectoryMax: 1200,
    trajectoryGutter: 180,
  };
  const ATTR = {
    frame: "data-dsh-lm-frame",
    conversation: "data-dsh-lm-conversation",
    files: "data-dsh-lm-files",
    dock: "data-dsh-lm-dock",
    trajectory: "data-dsh-lm-trajectory",
    dragging: "data-dsh-lm-drag",
  };
  const number = (value) => typeof value === "number" && Number.isFinite(value);
  const rounded = (value) => Math.round(value);
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const isShown = (element) => element !== null && element !== undefined && element.isConnected !== false;
  const styleOf = (element) => window.getComputedStyle(element);
  const px = (text) => {
    const value = Number.parseFloat(text);
    return Number.isFinite(value) ? value : null;
  };

  function readPrefs() {
    const fresh = { version: 1, frame: {}, conversation: null, files: null, docks: {}, trajectory: null };
    let raw;
    try {
      raw = window.localStorage.getItem(KEY);
    } catch {
      return fresh;
    }
    if (raw === null) return fresh;
    try {
      const saved = JSON.parse(raw);
      if (saved === null || typeof saved !== "object" || saved.version !== 1) return fresh;
      if (saved.frame !== null && typeof saved.frame === "object") {
        if (number(saved.frame.sidebar) && saved.frame.sidebar > 0) fresh.frame.sidebar = rounded(saved.frame.sidebar);
        if (number(saved.frame.rightbar) && saved.frame.rightbar > 0) fresh.frame.rightbar = rounded(saved.frame.rightbar);
      }
      if (number(saved.conversation) && saved.conversation > 0) fresh.conversation = rounded(saved.conversation);
      if (number(saved.files) && saved.files > 0) fresh.files = rounded(saved.files);
      if (number(saved.trajectory) && saved.trajectory > 0) fresh.trajectory = rounded(saved.trajectory);
      if (saved.docks !== null && typeof saved.docks === "object") {
        for (const [key, value] of Object.entries(saved.docks)) {
          if (number(value) && value > 0 && value < 1) fresh.docks[key] = value;
        }
      }
      return fresh;
    } catch {
      return fresh;
    }
  }

  const prefs = readPrefs();
  function savePrefs() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      /* Storage disabled (private browsing): values still work for this page. */
    }
  }

  const frameStates = new WeakMap();
  const conversationStates = new WeakMap();
  const filesStates = new WeakMap();
  const dockStates = new WeakMap();
  const trajectoryStates = new WeakMap();
  const frames = new Set();
  const conversations = new Set();
  const navigators = new Set();
  const docks = new Set();
  const trajectories = new Set();
  let active = null;
  let lastTrajectoryTap = null;
  let disposed = false;
  let scheduled = null;
  let lastFrame = null;

  /** ---- shared frame columns ------------------------------------------------ */

  function frameState(frame) {
    let state = frameStates.get(frame);
    if (state === undefined) {
      state = { nativeColumns: null, lastColumns: null, nativePanel: null, lastPanel: null, panel: null, nativeTitlebar: null, lastTitlebar: null };
      frameStates.set(frame, state);
      frames.add(frame);
    }
    return state;
  }

  function tracksOf(frame) {
    const raw = styleOf(frame).gridTemplateColumns || frame.style.gridTemplateColumns || "";
    const tracks = [];
    for (const match of raw.matchAll(/-?\d+(?:\.\d+)?px/g)) tracks.push(Number.parseFloat(match[0]));
    return tracks;
  }

  function frameHandle(frame, side) {
    for (const child of frame.children || []) {
      if (child.getAttribute !== undefined && child.getAttribute("data-side") === side) return child;
    }
    return null;
  }

  function rememberHandle(handle, left) {
    let state = frameStatesHandle(handle);
    if (state === undefined) {
      state = { native: null, last: null };
      handleStates.set(handle, state);
    }
    if (handle.style.left !== left) {
      if (state.last === null || handle.style.left !== state.last) state.native = handle.style.left;
      handle.style.left = left;
      state.last = left;
    }
  }

  const handleStates = new WeakMap();
  function frameStatesHandle(handle) {
    return handleStates.get(handle);
  }

  function restoreFrame(frame, forget = false) {
    const state = frameStates.get(frame);
    if (state === undefined) return;
    if (state.lastColumns !== null && frame.style.gridTemplateColumns === state.lastColumns && state.nativeColumns !== null) {
      frame.style.gridTemplateColumns = state.nativeColumns;
    }
    state.lastColumns = null;
    state.nativeColumns = null;
    if (state.panel !== null && state.lastPanel !== null && isShown(state.panel)) {
      const current = state.panel.style.getPropertyValue("--dsh-sidebar-right-panel-width");
      if (current === state.lastPanel) {
        if (state.nativePanel === "") state.panel.style.removeProperty("--dsh-sidebar-right-panel-width");
        else state.panel.style.setProperty("--dsh-sidebar-right-panel-width", state.nativePanel);
      }
    }
    state.panel = null;
    state.nativePanel = null;
    state.lastPanel = null;
    if (state.lastTitlebar !== null && frame.style.getPropertyValue("--dsh-windows-sidebar-width") === state.lastTitlebar) {
      if (state.nativeTitlebar === "") frame.style.removeProperty("--dsh-windows-sidebar-width");
      else frame.style.setProperty("--dsh-windows-sidebar-width", state.nativeTitlebar);
    }
    state.nativeTitlebar = null;
    state.lastTitlebar = null;
    for (const handle of frame.children || []) {
      const hs = handleStates.get(handle);
      if (hs === undefined) continue;
      if (hs.last !== null && handle.style.left === hs.last && hs.native !== null) handle.style.left = hs.native;
      hs.last = null;
      hs.native = null;
    }
    frame.removeAttribute(ATTR.frame);
    if (forget) {
      frameStates.delete(frame);
      frames.delete(frame);
    }
  }

  function findFrame() {
    for (const handle of document.querySelectorAll('[data-side="sidebar"], [data-side="rightbar"]')) {
      const frame = handle.parentElement;
      if (frame !== null && frame !== undefined) return frame;
    }
    if (lastFrame !== null && !isShown(lastFrame)) lastFrame = null;
    return lastFrame;
  }

  /**
   * Apply the remembered widths to the frame in front of the native controls.
   * Only open columns take part; a collapsed rail keeps its native track.
   */
  function applyFrame() {
    const frame = findFrame();
    if (frame === null) return;
    const state = frameStates.get(frame);
    const leftPref = prefs.frame.sidebar;
    const rightPref = prefs.frame.rightbar;
    if (leftPref === undefined && rightPref === undefined) {
      if (state !== undefined) restoreFrame(frame);
      return;
    }
    const tracks = tracksOf(frame);
    if (tracks.length < 3) return;
    const actualLeft = tracks[0];
    const actualRight = tracks[2];
    const leftOpen = !frame.hasAttribute("data-sidebar-collapsed") && actualLeft > 0;
    const rightOpen = !frame.hasAttribute("data-rightbar-collapsed") && actualRight > 0;
    const hasLeft = leftOpen && leftPref !== undefined;
    const hasRight = rightOpen && rightPref !== undefined;
    if (!hasLeft && !hasRight) {
      if (state !== undefined) restoreFrame(frame);
      return;
    }
    const rect = frame.getBoundingClientRect();
    const viewport = rounded(rect.width) || frame.clientWidth || rounded(actualLeft + tracks[1] + actualRight);
    const available = viewport - LIMIT.centerMin;
    let left = actualLeft;
    let right = actualRight;
    if (leftOpen && rightOpen) {
      if (available < LIMIT.sidebarMin + LIMIT.rightbarMin) {
        if (state !== undefined) restoreFrame(frame);
        return;
      }
      if (hasLeft) left = clamp(leftPref, LIMIT.sidebarMin, available - LIMIT.rightbarMin);
      if (hasRight) {
        const maxRight = available - left;
        if (maxRight < LIMIT.rightbarMin) {
          if (state !== undefined) restoreFrame(frame);
          return;
        }
        right = clamp(rightPref, LIMIT.rightbarMin, maxRight);
      } else if (left + right > available) {
        right = Math.max(LIMIT.rightbarMin, available - left);
      }
    } else if (leftOpen) {
      const maxLeft = viewport - LIMIT.centerMin;
      if (maxLeft < LIMIT.sidebarMin) {
        if (state !== undefined) restoreFrame(frame);
        return;
      }
      left = clamp(leftPref, LIMIT.sidebarMin, maxLeft);
      right = 0;
    } else {
      const maxRight = viewport - LIMIT.centerMin - left;
      if (maxRight < LIMIT.rightbarMin) {
        if (state !== undefined) restoreFrame(frame);
        return;
      }
      right = clamp(rightPref, LIMIT.rightbarMin, maxRight);
    }
    left = rounded(left);
    right = rounded(right);
    const target = frameState(frame);
    const columns = `${left}px minmax(0px, 1fr) ${right}px`;
    if (frame.style.gridTemplateColumns !== columns) {
      if (target.lastColumns === null || frame.style.gridTemplateColumns !== target.lastColumns) {
        target.nativeColumns = frame.style.gridTemplateColumns;
      }
      frame.style.gridTemplateColumns = columns;
      target.lastColumns = columns;
    }
    frame.setAttribute(ATTR.frame, "");
    lastFrame = frame;
    if (rightOpen) {
      const panel = frame.querySelector("[data-sidebar-right-panel]");
      if (panel !== null) {
        const current = panel.style.getPropertyValue("--dsh-sidebar-right-panel-width");
        const value = `${right}px`;
        if (target.panel !== panel && target.lastPanel !== null && target.lastPanel !== value) {
          target.nativePanel = panel.style.getPropertyValue("--dsh-sidebar-right-panel-width");
          target.lastPanel = null;
        }
        if (current !== value) {
          if (target.panel !== panel || target.lastPanel === null || current !== target.lastPanel) {
            target.nativePanel = current;
          }
          panel.style.setProperty("--dsh-sidebar-right-panel-width", value);
          target.panel = panel;
          target.lastPanel = value;
        } else if (target.panel !== panel) {
          target.panel = panel;
          target.nativePanel = current;
          target.lastPanel = current;
        }
      }
    }
    const titlebarCurrent = frame.style.getPropertyValue("--dsh-windows-sidebar-width");
    if (leftOpen && (titlebarCurrent !== "" || document.documentElement.hasAttribute("data-windows-titlebar"))) {
      const value = `${left}px`;
      if (titlebarCurrent !== value) {
        if (target.lastTitlebar === null || titlebarCurrent !== target.lastTitlebar) target.nativeTitlebar = titlebarCurrent;
        frame.style.setProperty("--dsh-windows-sidebar-width", value);
        target.lastTitlebar = value;
      }
    }
    if (leftOpen) {
      const handle = frameHandle(frame, "sidebar");
      if (handle !== null) rememberHandle(handle, `${left}px`);
    }
    if (rightOpen) {
      const handle = frameHandle(frame, "rightbar");
      if (handle !== null) rememberHandle(handle, `${viewport - right}px`);
    }
  }

  /** ---- native conversation width handles --------------------------------- */

  function conversationBounds(column) {
    const max = Math.max(1, column - LIMIT.conversationGutter);
    return { min: Math.min(LIMIT.conversationMin, max), max };
  }

  function conversationColumn(body) {
    return px(styleOf(body).getPropertyValue("--dsh-conversation-column-width")) || body.offsetWidth || body.getBoundingClientRect().width;
  }

  function conversationDisplayed(body) {
    const resolved = px(styleOf(body).getPropertyValue("--dsh-chat-content-width-resolved"));
    if (resolved !== null) return resolved;
    const column = conversationColumn(body);
    return Math.max(680, Math.min(column * 0.64, 880));
  }

  function restoreConversation(body, forget = false) {
    const state = conversationStates.get(body);
    if (state === undefined) return;
    if (state.last !== null && body.style.getPropertyValue("--dsh-chat-user-width") === state.last) {
      if (state.native === "") body.style.removeProperty("--dsh-chat-user-width");
      else body.style.setProperty("--dsh-chat-user-width", state.native);
    }
    body.removeAttribute(ATTR.conversation);
    state.last = null;
    state.native = "";
    if (forget) {
      conversationStates.delete(body);
      conversations.delete(body);
    }
  }

  function applyConversation() {
    for (const body of document.querySelectorAll("[data-conversation-content]")) {
      if (body.getAttribute("data-conversation-region") !== "chat" || body.getAttribute("data-conversation-variant") === "embedded") continue;
      const state = conversationStates.get(body);
      if (prefs.conversation === null) {
        if (state !== undefined) restoreConversation(body);
        continue;
      }
      const column = conversationColumn(body);
      if (!(column > 0)) continue;
      const bounds = conversationBounds(column);
      const width = rounded(clamp(prefs.conversation, bounds.min, bounds.max));
      let target = state;
      if (target === undefined) {
        target = { native: "", last: null };
        conversationStates.set(body, target);
        conversations.add(body);
      }
      const current = body.style.getPropertyValue("--dsh-chat-user-width");
      const value = `${width}px`;
      if (current !== value) {
        if (target.last === null || current !== target.last) target.native = current;
        body.style.setProperty("--dsh-chat-user-width", value);
        target.last = value;
      }
      body.setAttribute(ATTR.conversation, "");
    }
  }

  function conversationScale(body) {
    const scrollport = body.querySelector("[data-conversation-scroll]");
    if (scrollport === null) return 2;
    return (px(styleOf(scrollport).paddingInlineEnd) || 0) > 0 ? 1 : 2;
  }

  /** ---- files navigator width ---------------------------------------------- */

  function filesBounds(rowWidth) {
    if (!(rowWidth > 0)) return { min: LIMIT.filesMin, max: Number.POSITIVE_INFINITY };
    const max = Math.max(40, rowWidth - LIMIT.filesGutter);
    return { min: Math.min(LIMIT.filesMin, max), max };
  }

  function filesRowWidth(aside) {
    let parent = aside.parentElement;
    while (parent !== null && styleOf(parent).display === "contents") parent = parent.parentElement;
    if (parent === null) return 0;
    return parent.getBoundingClientRect().width || parent.clientWidth || 0;
  }

  function restoreFiles(aside, forget = false) {
    const state = filesStates.get(aside);
    if (state === undefined) return;
    if (state.last !== null && aside.style.getPropertyValue("--files-navigator-width") === state.last) {
      if (state.native === "") aside.style.removeProperty("--files-navigator-width");
      else aside.style.setProperty("--files-navigator-width", state.native);
    }
    aside.removeAttribute(ATTR.files);
    state.last = null;
    state.native = "";
    if (forget) {
      filesStates.delete(aside);
      navigators.delete(aside);
    }
  }

  function applyFiles() {
    for (const aside of document.querySelectorAll("[data-files-navigator]")) {
      const mode = aside.getAttribute("data-files-navigator-mode");
      if (mode !== "push" && mode !== "overlay") continue;
      const state = filesStates.get(aside);
      if (prefs.files === null) {
        if (state !== undefined) restoreFiles(aside);
        continue;
      }
      const rowWidth = filesRowWidth(aside);
      if (!(rowWidth > 0)) continue;
      const bounds = filesBounds(rowWidth);
      const width = rounded(clamp(prefs.files, bounds.min, bounds.max));
      let target = state;
      if (target === undefined) {
        target = { native: "", last: null };
        filesStates.set(aside, target);
        navigators.add(aside);
      }
      const current = aside.style.getPropertyValue("--files-navigator-width");
      const value = `${width}px`;
      if (current !== value) {
        if (target.last === null || current !== target.last) target.native = current;
        aside.style.setProperty("--files-navigator-width", value);
        target.last = value;
      }
      aside.setAttribute(ATTR.files, "");
    }
  }

  /** ---- dockkit horizontal split inside the right sidebar ------------------ */

  const DOCK_MIN_RATIO = 0.005;
  const DOCK_MAX_RATIO = 0.995;

  function dockKey(split) {
    let root = split.closest("[data-sidebar-right-session]");
    let session = root === null ? "global" : (root.getAttribute("data-sidebar-right-session") || "global");
    return `${session}|${split.getAttribute("data-dockkit-split") || "root"}`;
  }

  function dockColumns(ratio, width) {
    const minimum = Math.min(0.5, LIMIT.dockMinPx / width);
    const share = rounded(clamp(ratio, minimum, 1 - minimum) * 1e6) / 1e6;
    const other = rounded((1 - share) * 1e6) / 1e6;
    return `minmax(0, ${share}fr) 0px minmax(0, ${other}fr)`;
  }

  function restoreDock(split, forget = false) {
    const state = dockStates.get(split);
    if (state === undefined) return;
    if (state.last !== null && split.style.gridTemplateColumns === state.last && state.native !== null) {
      split.style.gridTemplateColumns = state.native;
    }
    split.removeAttribute(ATTR.dock);
    state.last = null;
    state.native = null;
    if (forget) {
      dockStates.delete(split);
      docks.delete(split);
    }
  }

  function applyDockSplits() {
    for (const split of document.querySelectorAll("[data-dockkit-split]")) {
      if (split.closest("[data-sidebar-right-session]") === null) continue;
      const state = dockStates.get(split);
      const ratio = prefs.docks[dockKey(split)];
      if (ratio === undefined) {
        if (state !== undefined) restoreDock(split);
        continue;
      }
      const width = split.getBoundingClientRect().width;
      if (!(width >= LIMIT.dockMinPx * 2)) continue;
      let target = state;
      if (target === undefined) {
        target = { native: null, last: null };
        dockStates.set(split, target);
        docks.add(split);
      }
      const desired = dockColumns(ratio, width);
      if (split.style.gridTemplateColumns !== desired) {
        if (target.last === null || split.style.gridTemplateColumns !== target.last) {
          target.native = split.style.gridTemplateColumns;
        }
        split.style.gridTemplateColumns = desired;
        target.last = desired;
      }
      split.setAttribute(ATTR.dock, "");
    }
  }

  /** ---- trajectory detail pane width -------------------------------------- */

  const TRAJECTORY_SELECTOR = '[role="separator"][aria-controls="trajectory-detail-panel"]';

  function trajectoryBounds(splitWidth) {
    const min = Math.min(LIMIT.trajectoryMin, Math.max(80, splitWidth - 80));
    return { min, max: Math.max(min, Math.min(LIMIT.trajectoryMax, splitWidth - LIMIT.trajectoryGutter)) };
  }

  function restoreTrajectory(aside, forget = false) {
    const state = trajectoryStates.get(aside);
    if (state === undefined) return;
    if (state.last !== null && aside.style.width === state.last) {
      if (state.native === "") aside.style.removeProperty("width");
      else aside.style.width = state.native;
    }
    aside.removeAttribute(ATTR.trajectory);
    state.last = null;
    state.native = "";
    if (forget) {
      trajectoryStates.delete(aside);
      trajectories.delete(aside);
    }
  }

  function applyTrajectory() {
    for (const handle of document.querySelectorAll(TRAJECTORY_SELECTOR)) {
      const aside = handle.parentElement;
      if (aside === null) continue;
      const state = trajectoryStates.get(aside);
      if (prefs.trajectory === null) {
        if (state !== undefined) restoreTrajectory(aside);
        continue;
      }
      const splitWidth = aside.parentElement === null ? 0 : aside.parentElement.getBoundingClientRect().width;
      if (!(splitWidth > 0)) continue;
      const bounds = trajectoryBounds(splitWidth);
      const width = rounded(clamp(prefs.trajectory, bounds.min, bounds.max));
      let target = state;
      if (target === undefined) {
        target = { native: "", last: null };
        trajectoryStates.set(aside, target);
        trajectories.add(aside);
      }
      const value = `${width}px`;
      if (aside.style.width !== value) {
        if (target.last === null || aside.style.width !== target.last) target.native = aside.style.width;
        aside.style.width = value;
        target.last = value;
      }
      aside.setAttribute(ATTR.trajectory, "");
    }
  }

  /** ---- pointer + keyboard ownership --------------------------------------- */

  function notify(event) {
    if (event !== null && event !== undefined) {
      event.preventDefault?.();
      event.stopPropagation?.();
      event.stopImmediatePropagation?.();
    }
  }

  function dragLabel(kind) {
    return kind === "trajectory" || kind === "conversation" ? "col" : kind === "dock" ? "col" : kind === "frame" ? "col" : "col";
  }

  function begin(kind, handle, event, extra) {
    active = { kind, handle, pointerId: event.pointerId, startX: event.clientX, moved: false, ...extra };
    document.documentElement.setAttribute(ATTR.dragging, dragLabel(kind));
    notify(event);
  }

  function claim(target, event) {
    if (active !== null || disposed || (event.button !== undefined && event.button !== 0)) return;
    if (target === null || target === undefined || typeof target.closest !== "function") return;

    const frameHandleEl = target.closest('div[data-side="sidebar"], div[data-side="rightbar"]');
    if (frameHandleEl !== null) {
      const frame = frameHandleEl.parentElement;
      if (frame === null || tracksOf(frame).length < 3) return;
      const tracks = tracksOf(frame);
      const actualLeft = tracks[0];
      const actualRight = tracks[2];
      const leftOpen = !frame.hasAttribute("data-sidebar-collapsed") && actualLeft > 0;
      const rightOpen = !frame.hasAttribute("data-rightbar-collapsed") && actualRight > 0;
      const side = frameHandleEl.getAttribute("data-side");
      if (side !== "sidebar" && side !== "rightbar") return;
      if ((side === "sidebar" && !leftOpen) || (side === "rightbar" && !rightOpen)) return;
      const rect = frame.getBoundingClientRect();
      const viewport = rounded(rect.width) || frame.clientWidth || rounded(actualLeft + tracks[1] + actualRight);
      begin("frame", frameHandleEl, event, {
        side, frame, viewport, leftOpen, rightOpen,
        base: side === "sidebar" ? actualLeft : actualRight,
        other: side === "sidebar" ? actualRight : actualLeft,
      });
      return;
    }

    const widthHandle = target.closest("[data-width-handle]");
    if (widthHandle !== null) {
      const body = widthHandle.closest("[data-conversation-content]");
      if (body === null || body.getAttribute("data-conversation-region") !== "chat") return;
      const side = widthHandle.getAttribute("data-width-handle");
      if (side !== "left" && side !== "right") return;
      begin("conversation", widthHandle, event, { side, body, base: conversationDisplayed(body), scale: conversationScale(body) });
      return;
    }

    const filesHandle = target.closest("[data-files-navigator-resize]");
    if (filesHandle !== null) {
      const aside = filesHandle.closest("[data-files-navigator]");
      if (aside === null) return;
      const mode = aside.getAttribute("data-files-navigator-mode");
      if (mode !== "push" && mode !== "overlay") return;
      const rowWidth = filesRowWidth(aside);
      const base = aside.getBoundingClientRect().width || px(aside.style.getPropertyValue("--files-navigator-width"));
      if (!(rowWidth > 0) || !(base > 0)) return;
      begin("files", filesHandle, event, { aside, rowWidth, base });
      return;
    }

    const divider = target.closest("[data-dockkit-divider]");
    if (divider !== null) {
      const split = divider.parentElement;
      if (split === null || split.getAttribute("data-dockkit-split") === null || split.closest("[data-sidebar-right-session]") === null) return;
      const rect = split.getBoundingClientRect();
      if (!(rect.width >= LIMIT.dockMinPx * 2)) return;
      const tracks = tracksOf(split);
      const baseLeft = tracks.length >= 3 && tracks[0] > 0 ? tracks[0] : rect.width / 2;
      begin("dock", divider, event, { split, baseLeft, width: rect.width, left: rect.left });
      return;
    }

    const trajectoryHandle = target.closest(TRAJECTORY_SELECTOR);
    if (trajectoryHandle !== null) {
      const aside = trajectoryHandle.parentElement;
      const splitWidth = aside?.parentElement?.getBoundingClientRect().width || 0;
      const base = aside?.getBoundingClientRect().width || 0;
      if (aside === null || aside === undefined || !(splitWidth > 0) || !(base > 0)) return;
      const prior = lastTrajectoryTap;
      lastTrajectoryTap = null;
      if (prior !== null && prior.handle === trajectoryHandle && Date.now() - prior.time <= 500) {
        prefs.trajectory = null;
        savePrefs();
        restoreTrajectory(aside, true);
        aside.style.removeProperty("width");
        notify(event);
        return;
      }
      begin("trajectory", trajectoryHandle, event, { aside, base, splitWidth });
    }
  }

  function onPointerMove(event) {
    if (active === null || (active.pointerId !== undefined && event.pointerId !== undefined && active.pointerId !== event.pointerId)) return;
    const dx = event.clientX - active.startX;
    if (dx !== 0) active.moved = true;
    if (active.kind === "frame") {
      const available = active.viewport - LIMIT.centerMin;
      if (active.side === "sidebar") {
        const max = active.rightOpen ? available - active.other : available;
        if (max < LIMIT.sidebarMin) return;
        prefs.frame.sidebar = rounded(clamp(active.base + dx, LIMIT.sidebarMin, max));
      } else {
        const max = available - active.other;
        if (max < LIMIT.rightbarMin) return;
        prefs.frame.rightbar = rounded(clamp(active.base - dx, LIMIT.rightbarMin, max));
      }
      applyFrame();
      notify(event);
      schedule();
      return;
    }
    if (active.kind === "conversation") {
      const outward = active.side === "right" ? dx : -dx;
      const bounds = conversationBounds(conversationColumn(active.body));
      prefs.conversation = rounded(clamp(active.base + outward * active.scale, bounds.min, bounds.max));
      applyConversation();
      notify(event);
      return;
    }
    if (active.kind === "files") {
      const bounds = filesBounds(active.rowWidth);
      prefs.files = rounded(clamp(active.base + active.startX - event.clientX, bounds.min, bounds.max));
      applyFiles();
      notify(event);
      return;
    }
    if (active.kind === "dock") {
      const targetLeft = clamp(event.clientX - active.left, LIMIT.dockMinPx, active.width - LIMIT.dockMinPx);
      const ratio = targetLeft / active.width;
      prefs.docks[dockKey(active.split)] = rounded(clamp(ratio, DOCK_MIN_RATIO, DOCK_MAX_RATIO) * 1e6) / 1e6;
      applyDockSplits();
      notify(event);
      schedule();
      return;
    }
    if (active.kind === "trajectory") {
      const bounds = trajectoryBounds(active.splitWidth);
      prefs.trajectory = rounded(clamp(active.base + active.startX - event.clientX, bounds.min, bounds.max));
      applyTrajectory();
      notify(event);
    }
  }

  function end(save) {
    if (active === null) return;
    if (active.kind === "trajectory") {
      lastTrajectoryTap = active.moved ? null : { handle: active.handle, time: Date.now() };
    }
    active = null;
    document.documentElement.removeAttribute(ATTR.dragging);
    if (save) savePrefs();
  }

  function onPointerEnd(event) {
    if (active === null) return;
    if (active.pointerId !== undefined && event.pointerId !== undefined && active.pointerId !== event.pointerId) return;
    end(true);
  }

  function onKeyDown(event) {
    if (disposed || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target === null || target === undefined || typeof target.closest !== "function") return;
    const handle = target.closest("[data-files-navigator-resize]");
    if (handle === null) return;
    const aside = handle.closest("[data-files-navigator]");
    if (aside === null) return;
    const rowWidth = filesRowWidth(aside);
    if (!(rowWidth > 0)) return;
    const bounds = filesBounds(rowWidth);
    const current = aside.getBoundingClientRect().width || px(aside.style.getPropertyValue("--files-navigator-width")) || 260;
    let next;
    if (event.key === "ArrowLeft") next = current + 20;
    else if (event.key === "ArrowRight") next = current - 20;
    else if (event.key === "Home") next = bounds.min;
    else if (event.key === "End") next = bounds.max;
    else return;
    notify(event);
    prefs.files = rounded(clamp(next, bounds.min, bounds.max));
    applyFiles();
    savePrefs();
  }

  function onDoubleClick(event) {
    if (disposed) return;
    const target = event.target;
    if (target === null || target === undefined || typeof target.closest !== "function") return;
    const handle = target.closest(TRAJECTORY_SELECTOR);
    if (handle === null) return;
    const aside = handle.parentElement;
    if (aside === null) return;
    prefs.trajectory = null;
    savePrefs();
    restoreTrajectory(aside, true);
    aside.style.removeProperty("width");
  }

  let resizeTimer = null;
  function onResize() {
    if (resizeTimer !== null) return;
    resizeTimer = window.setTimeout(() => {
      resizeTimer = null;
      schedule();
    }, 30);
  }

  /** ---- scheduling and teardown -------------------------------------------- */

  function sync() {
    if (disposed) return;
    applyFrame();
    applyConversation();
    applyFiles();
    applyDockSplits();
    applyTrajectory();
  }

  function schedule() {
    if (disposed || scheduled !== null) return;
    const run = () => {
      scheduled = null;
      sync();
    };
    if (typeof window.requestAnimationFrame === "function") scheduled = window.requestAnimationFrame(run);
    else scheduled = window.setTimeout(run, 16);
  }

  const observer = new window.MutationObserver(schedule);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      "style", "class",
      "data-sidebar-collapsed", "data-rightbar-collapsed", "data-rightbar-fullscreen",
      "data-files-navigator-mode", "data-dockkit-split", "data-conversation-variant",
    ],
  });

  const cursorStyle = document.createElement("style");
  cursorStyle.setAttribute("data-plugin-css", PACKAGE_ID + ":layout-memory");
  cursorStyle.textContent = `
html[${ATTR.dragging}="col"] body * { cursor: col-resize !important; user-select: none !important; }
body [${ATTR.conversation}] [data-width-handle="left"] {
  width: 10px;
  right: min(calc(50% + var(--dsh-chat-end-inset, 0px) / 2 + var(--dsh-chat-content-width) / 2 + 24px), calc(100% - 24px));
}
body [${ATTR.conversation}] [data-width-handle="right"] {
  width: 10px;
  left: min(calc(50% - var(--dsh-chat-end-inset, 0px) / 2 + var(--dsh-chat-content-width) / 2 + 24px), calc(100% - 34px));
}`;
  document.head.appendChild(cursorStyle);
  const onPointerDown = (event) => claim(event.target, event);
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointermove", onPointerMove, true);
  window.addEventListener("pointerup", onPointerEnd, true);
  window.addEventListener("pointercancel", onPointerEnd, true);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("dblclick", onDoubleClick, true);
  window.addEventListener("resize", onResize);
  sync();

  return () => {
    if (disposed) return;
    disposed = true;
    end(false);
    if (resizeTimer !== null) window.clearTimeout(resizeTimer);
    if (scheduled !== null) {
      if (typeof window.requestAnimationFrame === "function" && typeof window.cancelAnimationFrame === "function") window.cancelAnimationFrame(scheduled);
      else window.clearTimeout(scheduled);
    }
    observer.disconnect();
    cursorStyle.remove();
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("pointerup", onPointerEnd, true);
    window.removeEventListener("pointercancel", onPointerEnd, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("dblclick", onDoubleClick, true);
    window.removeEventListener("resize", onResize);
    for (const frame of [...frames]) restoreFrame(frame, true);
    for (const body of [...conversations]) restoreConversation(body, true);
    for (const aside of [...navigators]) restoreFiles(aside, true);
    for (const split of [...docks]) restoreDock(split, true);
    for (const aside of [...trajectories]) restoreTrajectory(aside, true);
    lastFrame = null;
    lastTrajectoryTap = null;
  };
}
