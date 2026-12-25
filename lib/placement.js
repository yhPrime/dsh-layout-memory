const STATE_VERSION = 1

function isInt(value) {
  return Number.isSafeInteger(value)
}

function isRect(value) {
  return value !== null
    && typeof value === 'object'
    && isInt(value.x)
    && isInt(value.y)
    && isInt(value.width)
    && isInt(value.height)
    && value.width > 0
    && value.height > 0
    && value.width <= 0x7fffffff
    && value.height <= 0x7fffffff
    && value.x >= -0x80000000
    && value.x <= 0x7fffffff
    && value.y >= -0x80000000
    && value.y <= 0x7fffffff
}

function isWorkArea(value) {
  return value !== null
    && typeof value === 'object'
    && ['left', 'top', 'right', 'bottom'].every((key) => isInt(value[key]))
    && value.right > value.left
    && value.bottom > value.top
}

/** Returns null for anything that is not an exact version-1 state. */
export function parseState(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (raw === null || typeof raw !== 'object' || raw.version !== STATE_VERSION || typeof raw.maximized !== 'boolean') {
    return null
  }
  const normal = raw.normal
  if (!isRect(normal)) return null
  return {
    version: STATE_VERSION,
    normal: { x: normal.x, y: normal.y, width: normal.width, height: normal.height },
    maximized: raw.maximized,
  }
}

export function serializeState(state) {
  const value = {
    version: STATE_VERSION,
    normal: { x: state.normal.x, y: state.normal.y, width: state.normal.width, height: state.normal.height },
    maximized: state.maximized === true,
  }
  if (!isRect(value.normal)) throw new TypeError('Invalid window bounds')
  return `${JSON.stringify(value)}\n`
}

export function sameState(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return a === b
  return a.version === b.version
    && a.maximized === b.maximized
    && a.normal.x === b.normal.x
    && a.normal.y === b.normal.y
    && a.normal.width === b.normal.width
    && a.normal.height === b.normal.height
}

function intersectionArea(rect, work) {
  const width = Math.min(rect.x + rect.width, work.right) - Math.max(rect.x, work.left)
  const height = Math.min(rect.y + rect.height, work.bottom) - Math.max(rect.y, work.top)
  return width > 0 && height > 0 ? width * height : 0
}

function squaredDistanceToWork(rect, work) {
  const dx = Math.max(work.left - (rect.x + rect.width), rect.x - work.right, 0)
  const dy = Math.max(work.top - (rect.y + rect.height), rect.y - work.bottom, 0)
  return dx * dx + dy * dy
}

/**
 * Keeps a usable saved rectangle where it is; only shrinks or moves it when
 * the current monitor layout cannot show its title bar.
 */
export function fitPlacement(saved, monitors) {
  if (!isRect(saved)) throw new TypeError('Invalid saved bounds')
  const works = monitors.filter(isWorkArea)
  if (works.length === 0) return { ...saved }

  let target = works[0]
  let bestArea = intersectionArea(saved, target)
  let bestDistance = bestArea === 0 ? squaredDistanceToWork(saved, target) : 0
  for (const work of works.slice(1)) {
    const area = intersectionArea(saved, work)
    const distance = area === 0 ? squaredDistanceToWork(saved, work) : 0
    if (area > bestArea || (area === bestArea && area === 0 && distance < bestDistance)) {
      target = work
      bestArea = area
      bestDistance = distance
    } else if (area === bestArea && area > 0) {
      // Ties are rare; prefer the work area that also contains more of the top edge.
      const visibleTop = Math.max(0, Math.min(saved.y + 48, target.bottom) - Math.max(saved.y, target.top))
      const candidateTop = Math.max(0, Math.min(saved.y + 48, work.bottom) - Math.max(saved.y, work.top))
      if (candidateTop > visibleTop) target = work
    }
  }

  const workWidth = target.right - target.left
  const workHeight = target.bottom - target.top
  const width = Math.max(1, Math.min(saved.width, workWidth))
  const height = Math.max(1, Math.min(saved.height, workHeight))
  let x = saved.x
  let y = saved.y

  const visibleWidth = Math.min(x + width, target.right) - Math.max(x, target.left)
  if (visibleWidth < Math.min(80, width)) x = target.left

  const visibleCaption = Math.min(y + 48, target.bottom) - Math.max(y, target.top)
  if (visibleCaption < Math.min(24, height)) y = target.top

  // After the checks above, a window that still starts left of or above the
  // work area has 80px of width and 24px of caption reachable. Keep it there.
  return { x, y, width, height }
}
