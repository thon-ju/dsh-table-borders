/**
 * 表格边框插件（宿主端）。
 *
 * 这里只声明可配置字段：样式全部由浏览器端（client.js）按同一份配置生成，
 * 宿主端不注册任何资源。
 *
 * 配置命名空间必须与 cordis.patch.yml 中本插件的行 id 保持一致——
 * 「插件」页的行配置页正是用行 id 去查找对应命名空间的。
 *
 * 字段都带 `.volatile()`：保存后值原地更新、无需重挂载插件，
 * 浏览器端订阅同一份配置，因此改完立即生效。
 *
 * 关于 schemastery 的取法：它由宿主提供，但本插件是 `link:` 安装的本地目录，
 * 目录里没有 node_modules，裸名导入在部分启动路径下可能解析失败。
 * 因此按「裸名 → DSH_INSTALL_DIR 同级目录」依次尝试，全部失败也只是
 * 退化成「没有配置页」，绝不连带整个插件启动失败。
 *
 * 解析结果会追加到 `~/.dsh/logs/table-borders-host.log`，方便在没有宿主日志时排查
 * 「插件页没有配置表单」这类问题（宿主 settings 只登记 `Config` 存在的插件）。
 */
import { appendFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

/** 配置命名空间（= 行 id）。 */
export const NS = 'table-borders'

/** 诊断日志：写入失败一律忽略，绝不影响插件加载。 */
function trace(message) {
  try {
    const file = join(homedir(), '.dsh', 'logs', 'table-borders-host.log')
    appendFileSync(file, `${new Date().toISOString()} ${message}\n`)
  } catch {
    // 只读或没有权限时放弃写日志。
  }
}

/** 依次尝试的 schemastery 位置。 */
function schemasteryCandidates() {
  const candidates = ['@deepseek-ai/schemastery']
  const installDir = process.env.DSH_INSTALL_DIR
  if (installDir) {
    // DSH_INSTALL_DIR 指向 …/@deepseek-ai/dsh，schemastery 是它的同级包。
    const base = join(dirname(installDir), 'schemastery')
    candidates.push(join(base, 'lib', 'index.mjs'), join(base, 'lib', 'index.cjs'))
  }
  return candidates
}

/** 尝试取得宿主提供的 schemastery；全部失败返回 undefined。 */
async function loadSchemastery() {
  for (const candidate of schemasteryCandidates()) {
    const specifier = candidate.startsWith('@') ? candidate : pathToFileURL(candidate).href
    try {
      const mod = await import(specifier)
      const z = mod.default ?? mod
      if (typeof z?.object === 'function' && typeof z?.number === 'function') {
        trace(`schemastery: 从 ${candidate} 加载成功（volatile=${typeof z.number().volatile}）`)
        return z
      }
      trace(`schemastery: ${candidate} 已解析但缺少 object/number`)
    } catch (error) {
      trace(`schemastery: ${candidate} 导入失败 ${error?.code ?? ''} ${error?.message ?? error}`)
    }
  }
  return undefined
}

/**
 * 构造配置 schema。
 * @param z schemastery
 * @returns schema，或在缺少 volatile 支持时返回 undefined
 */
function buildConfig(z) {
  const num = (defaultValue, max, step, description) => {
    const schema = z.number().step(step).min(0).max(max).default(defaultValue).description(description)
    // 没有 volatile 支持时无法进入「插件」页表单，直接放弃 schema。
    return typeof schema.volatile === 'function' ? schema.volatile() : undefined
  }

  const borderWidth = num(1, 8, 0.5, '单元格边框线宽（px），0 表示不画边框')
  const cellPaddingX = num(16, 48, 1, '单元格左右内边距（px）')
  const cellPaddingY = num(10, 48, 1, '单元格上下内边距（px）')
  if (!borderWidth || !cellPaddingX || !cellPaddingY) {
    trace('config: schemastery 不支持 volatile()，放弃 schema')
    return undefined
  }

  return z.object({ borderWidth, cellPaddingX, cellPaddingY })
}

const z = await loadSchemastery()

/** 拿不到 schemastery 时为 undefined：插件照常加载，只是没有配置页。 */
export const Config = z ? buildConfig(z) : undefined

trace(`module: DSH_INSTALL_DIR=${process.env.DSH_INSTALL_DIR ?? '(未设置)'} Config=${Config === undefined ? 'undefined' : 'schema'}`)

/** 浏览器端负责全部渲染，宿主端无需动作。 */
export function apply(ctx) {
  const entry = ctx?.fiber?.entry
  trace(`apply: entry.id=${entry?.options?.id ?? '?'} config=${JSON.stringify(entry?.options?.config ?? {})}`)
}
