import { startWindowMemory } from './lib/runtime.js'

export function apply(ctx) {
  if (process.platform !== 'win32' || !process.versions.electron) return

  let runtime
  try {
    runtime = startWindowMemory({
      logger: ctx.logger,
      env: process.env,
      ppid: process.ppid,
    })
  } catch (error) {
    ctx.logger.warn(`dsh-layout-memory: window bounds inactive: ${String(error)}`)
    return
  }
  ctx.effect(() => () => runtime.dispose())
}
