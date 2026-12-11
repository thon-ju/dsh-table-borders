/**
 * 表格边框插件（浏览器端）。
 *
 * DSH 内置的 Markdown 表格只有横向分隔线，没有竖线和外框。本插件给表格补上完整网格，
 * 并且把「边框线宽」和「单元格内边距」做成可配置项：配置由宿主端 index.js 的 Config 声明，
 * 在这里通过 ctx.configForms 订阅，配置一变就原地重写样式表，不需要重载页面。
 *
 * 配置入口：Plugins → 本插件（表格边框）→ Configure。配置写入 profile 的 cordis.patch.yml，
 * 也可以直接在那里手改 `table-borders` 行的 config。
 *
 * 作用范围用两个 DSH 的稳定标记来圈定，避免影响设置页等其它表格：
 *   - [data-text-interaction-source]：DSH 给已定稿消息打的标记；
 *   - [class*="markdown"]：Markdown 渲染根节点（流式输出阶段也生效）。
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-table-borders',
  factory(require) {
    const React = require('react')

    /** 配置命名空间，必须与 cordis.patch.yml 里的行 id 相同。 */
    const CONFIG_NS = 'table-borders'
    /** 行配置页的槽位键：`<包名>#<行 id>`。 */
    const ROW_KEY = '@local/dsh-table-borders#table-borders'
    /** 组合包级配置的槽位键：就是组合包的包名，表单直接显示在插件页上。 */
    const BUNDLE_KEY = '@local/dsh-table-borders'
    /** 本插件界面文案的命名空间。 */
    const LOCALE_NS = 'tableBorders'

    /**
     * 自己持有的配置表单来源。
     * 「组合包级配置」槽位不会给组件传 `form`，所以组件要能从 ctx 直接拿一份；
     * 行详情槽位传了 `form` 时优先用页面给的那份（带页面级暂存与 revision）。
     */
    let configForm
    /** 宿主当前提供的配置命名空间（诊断用：命名空间对不上时显示在表单里）。 */
    let servedNamespaces = []

    /** 配置缺席时使用的默认值，与 index.js 里 Config 的 default 保持一致。 */
    const DEFAULTS = { borderWidth: 1, cellPaddingX: 16, cellPaddingY: 10 }

    /** 各字段的合法上限，与 index.js 里 Config 的 max 保持一致。 */
    const LIMITS = { borderWidth: 8, cellPaddingX: 48, cellPaddingY: 48 }

    /** 可配置字段：表单渲染与数值解析共用一份定义。 */
    const FIELDS = [
      { name: 'borderWidth', label: 'borderWidthLabel', hint: 'borderWidthHint', step: 0.5 },
      { name: 'cellPaddingX', label: 'cellPaddingXLabel', hint: 'cellPaddingXHint', step: 1 },
      { name: 'cellPaddingY', label: 'cellPaddingYLabel', hint: 'cellPaddingYHint', step: 1 },
    ]

    /** 宿主没提供配置命名空间时，配置退回到浏览器本地存储。 */
    const STORAGE_KEY = 'dsh-table-borders:config'

    /** 让表单在本地模式下通知插件重画样式。 */
    let repaint = () => {}

    /** 读取本地保存的配置；没有或读不出来就当作空配置。 */
    function readLocalValues() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return undefined
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object') return undefined
        const values = {}
        for (const field of FIELDS) {
          const value = parsed[field.name]
          if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= LIMITS[field.name]) {
            values[field.name] = value
          }
        }
        return values
      } catch {
        return undefined
      }
    }

    /** 把配置写进浏览器本地存储。 */
    function writeLocalValues(values) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(values))
      } catch {
        // 隐私模式等场景写不进去就只在本次页面内生效，不打断用户。
      }
    }

    /** 作用域选择器：已定稿消息与 Markdown 渲染根节点。 */
    const SCOPES = ['[data-text-interaction-source]', '[class*="markdown" i]']

    /** 从 describe 镜像里取出宿主当前提供的命名空间名。 */
    function namespaceNames(mirror) {
      const snapshot = mirror?.getSnapshot?.()
      const namespaces = snapshot?.view?.namespaces ?? []
      return namespaces
        .map((item) => (typeof item?.ns === 'string' ? item.ns : String(item?.ns ?? '')))
        .filter((name) => name !== '')
    }

    /**
     * 选出本插件要编辑的配置命名空间。
     * 正常情况就是行 id `table-borders`；宿主若给命名空间加了前缀（如包名或分组前缀），
     * 退而取以它结尾的那个，避免因为命名约定变化就整块不可编辑。
     */
    function pickNamespace(mirror) {
      const names = namespaceNames(mirror)
      const exact = names.find((name) => name === CONFIG_NS)
      if (exact !== undefined) return { ns: exact, names }
      const suffixed = names.find((name) => name === BUNDLE_KEY
        || name.endsWith(`#${CONFIG_NS}`)
        || name.endsWith(`/${CONFIG_NS}`)
        || name.endsWith(`-${CONFIG_NS}`))
      return { ns: suffixed, names }
    }

    const DICT = {
      zh: {
        summary: '配置边框线宽与单元格内边距',
        intro: '改完点「保存」立即生效，不用重载页面。输入框留空表示沿用插件默认值（见占位数字）。',
        loading: '正在读取配置…',
        readonly: '当前配置不可编辑（宿主尚未提供该命名空间的配置）。可改用 cordis.patch.yml 里的 config 段手动设置。',
        save: '保存',
        saving: '保存中…',
        discard: '放弃修改',
        invalid: '请填 0 到 {max} 之间的数字。',
        rejected: '宿主拒绝了这次修改，请检查数值后重试。',
        failed: '保存失败，请稍后重试。',
        borderWidthLabel: '边框线宽',
        borderWidthHint: '单位 px。0 表示不画边框，只保留单元格内边距。默认 1。',
        cellPaddingXLabel: '单元格左右内边距',
        cellPaddingXHint: '单位 px。内置表格是左右 16，默认 16 可保持原有视觉。',
        cellPaddingYLabel: '单元格上下内边距',
        cellPaddingYHint: '单位 px。内置表格是上下 10，默认 10 可保持原有视觉。',
        served: '宿主当前提供的配置命名空间：{list}',
        unserved: '宿主没有提供任何配置命名空间（宿主端 Config 未注册）。',
        local: '宿主没有提供配置命名空间，改动暂时只保存在这台机器的浏览器里（换浏览器或清缓存会丢）。',
      },
      en: {
        summary: 'Border width and cell padding',
        intro: 'Changes take effect as soon as you save — no page reload. Leave a field empty to fall back to the plugin default shown as the placeholder.',
        loading: 'Reading configuration…',
        readonly: 'This configuration is not editable yet: the host does not serve its namespace. Edit the `config` block of the `table-borders` row in cordis.patch.yml instead.',
        save: 'Save',
        saving: 'Saving…',
        discard: 'Discard',
        invalid: 'Enter a number between 0 and {max}.',
        rejected: 'The host rejected this change. Check the values and try again.',
        failed: 'Save failed. Try again later.',
        borderWidthLabel: 'Border width',
        borderWidthHint: 'In px. 0 draws no borders and keeps only the cell padding. Default 1.',
        cellPaddingXLabel: 'Horizontal cell padding',
        cellPaddingXHint: 'In px. The built-in table uses 16, so 16 keeps the original look.',
        cellPaddingYLabel: 'Vertical cell padding',
        cellPaddingYHint: 'In px. The built-in table uses 10, so 10 keeps the original look.',
        served: 'Namespaces the host serves right now: {list}',
        unserved: 'The host serves no configuration namespace at all, so its Config was never registered.',
        local: 'The host serves no configuration namespace, so changes live only in this browser (clearing site data loses them).',
      },
    }

    /** 表单自身的样式，只用 DSH 主题变量，浅色/深色主题自动跟随。 */
    const UI_CSS = `
.dtb-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 4px 0 8px;
}

.dtb-intro,
.dtb-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.82));
}

.dtb-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dtb-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, inherit);
}

.dtb-control {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dtb-input {
  box-sizing: border-box;
  width: 104px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.32));
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 13px;
}

.dtb-input:focus {
  outline: none;
  border-color: var(--dsw-alias-border-selected, var(--dsw-alias-state-business-primary, rgba(127, 127, 127, 0.6)));
}

.dtb-input[aria-invalid="true"] {
  border-color: var(--dsw-alias-state-error-primary, #d93025);
}

.dtb-input:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.dtb-unit {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary, rgba(127, 127, 127, 0.82));
}

.dtb-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.dtb-button {
  height: 32px;
  padding: 0 14px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.32));
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.dtb-button:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.12));
}

.dtb-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.dtb-primary {
  border-color: transparent;
  background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #2563eb));
  color: #fff;
}

.dtb-primary:hover:not(:disabled) {
  background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #2563eb));
  filter: brightness(1.05);
}

.dtb-message {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
}

.dtb-error {
  color: var(--dsw-alias-state-error-primary, #d93025);
}
`

    /** 把一条以空格分隔的选择器分别套到每个作用域上。 */
    function scoped(...selectors) {
      const parts = []
      for (const selector of selectors) {
        for (const scope of SCOPES) parts.push(`${scope} ${selector}`)
      }
      return parts.join(',\n')
    }

    /** 校验并夹紧数值配置；非法值回退到默认值。 */
    function clamp(value, fallback, max) {
      const number = typeof value === 'number' ? value : Number(value)
      if (!Number.isFinite(number) || number < 0) return fallback
      return Math.min(number, max)
    }

    /** 从配置快照里取出三个已知字段，忽略多余字段。 */
    function settingsOf(value) {
      const source = value !== null && typeof value === 'object' ? value : {}
      return {
        borderWidth: clamp(source.borderWidth, DEFAULTS.borderWidth, LIMITS.borderWidth),
        cellPaddingX: clamp(source.cellPaddingX, DEFAULTS.cellPaddingX, LIMITS.cellPaddingX),
        cellPaddingY: clamp(source.cellPaddingY, DEFAULTS.cellPaddingY, LIMITS.cellPaddingY),
      }
    }

    /** 按当前配置生成表格样式。 */
    function tableCss(settings) {
      const width = settings.borderWidth
      const border = width > 0
        ? `${width}px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.32))`
        : 'none'
      const rules = [
        `${scoped('table')} {\n  border-collapse: collapse !important;\n}`,
        `${scoped('th', 'td')} {\n  border: ${border} !important;\n  padding: ${settings.cellPaddingY}px ${settings.cellPaddingX}px !important;\n}`,
      ]
      if (width > 0) {
        rules.push(`${scoped('th')} {\n  border-color: var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.46)) !important;\n}`)
      }
      return `${rules.join('\n\n')}\n`
    }

    /** 判断对象自有属性。 */
    function hasOwn(object, key) {
      return Object.prototype.hasOwnProperty.call(object, key)
    }

    /** 解析输入框文本：空串表示清空该字段。 */
    function parseNumber(text, max) {
      if (text === '') return { cleared: true }
      const number = Number(text)
      if (!Number.isFinite(number) || number < 0 || number > max) return { invalid: true }
      return { value: number }
    }

    /**
     * 配置页入口：行详情里 `view: 'summary'` 渲染摘要，`view: 'page'` 渲染表单。
     * 两个分支拆成两个组件，避免条件返回导致 hooks 数量不一致。
     */
    function ConfigEntry(props) {
      // 槽位通常会注入 t；极端情况下（文案服务未就绪）退回显示键名，别让渲染炸掉。
      const t = typeof props.t === 'function' ? props.t : (key) => key
      if (props.view === 'summary') {
        return React.createElement('span', null, t('summary'))
      }
      // 组合包级槽位不传 form，这时由组件自己订阅插件持有的那份配置表单。
      const source = props.form === undefined ? configForm : undefined
      return React.createElement(ConfigForm, { t, form: props.form, source, namespaces: servedNamespaces })
    }

    /** 配置表单：改值先暂存，点保存时一次性提交。 */
    function ConfigForm(props) {
      const t = props.t
      const form = props.form
      const source = props.source
      // 没有页面注入 form 时（组合包级配置），每次渲染直接读配置服务的最新快照；
      // 保存后 setStaged/setBusy 会触发重渲染，因此能看到新值。
      const state = form === undefined ? (source === undefined ? undefined : source.getSnapshot()) : form.state
      const [staged, setStaged] = React.useState({})
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(undefined)

      // 宿主与行页面都没给表单时，退到本地存储模式：功能仍然可用，只是配置不写进 profile。
      const localMode = form === undefined && source === undefined
      const status = state === undefined ? (localMode ? 'local' : 'unavailable') : state.status
      const ready = status === 'ready'
      const writable = ready ? state.writable === true : localMode
      const accepted = ready
        ? (state.value !== null && typeof state.value === 'object' ? state.value : {})
        : (localMode ? (readLocalValues() ?? {}) : {})
      const dirty = Object.keys(staged).length > 0

      /** 暂存一个字段的新值。 */
      const edit = (name, text) => {
        setError(undefined)
        setStaged((previous) => ({ ...previous, [name]: text }))
      }

      /** 放弃所有未保存的修改。 */
      const discard = () => {
        setStaged({})
        setError(undefined)
      }

      /** 把暂存的字段合并成一次 mutate 提交。 */
      const save = async () => {
        if (localMode) {
          // 本地模式：直接写 localStorage，然后让插件按新值重画样式。
          const values = { ...(readLocalValues() ?? {}) }
          for (const field of FIELDS) {
            if (!hasOwn(staged, field.name)) continue
            const max = LIMITS[field.name]
            const parsed = parseNumber(staged[field.name], max)
            if (parsed.cleared) delete values[field.name]
            else if (parsed.invalid) {
              setError(t('invalid', { max: String(max) }))
              return
            } else values[field.name] = parsed.value
          }
          writeLocalValues(values)
          setStaged({})
          setError(undefined)
          repaint()
          return
        }
        const mutate = form === undefined ? source?.mutate.bind(source) : form.mutate
        if (mutate === undefined || state === undefined) return
        const operations = []
        for (const field of FIELDS) {
          if (!hasOwn(staged, field.name)) continue
          const max = LIMITS[field.name]
          const parsed = parseNumber(staged[field.name], max)
          if (parsed.cleared) {
            operations.push({ op: 'unset', path: [field.name] })
          } else if (parsed.invalid) {
            setError(t('invalid', { max: String(max) }))
            return
          } else {
            operations.push({ op: 'set', path: [field.name], value: parsed.value })
          }
        }
        if (operations.length === 0) {
          discard()
          return
        }
        setBusy(true)
        setError(undefined)
        try {
          const saved = await mutate(operations, state.revision)
          if (saved) setStaged({})
          else setError(t('rejected'))
        } catch {
          setError(t('failed'))
        } finally {
          setBusy(false)
        }
      }

      const rows = FIELDS.map((field) => {
        const stagedText = hasOwn(staged, field.name) ? staged[field.name] : undefined
        const current = stagedText === undefined ? accepted[field.name] : stagedText
        const text = current === undefined || current === null ? '' : String(current)
        const id = `dtb-field-${field.name}`
        const invalid = stagedText !== undefined && stagedText !== ''
          && parseNumber(stagedText, LIMITS[field.name]).invalid === true
        return React.createElement('div', { key: field.name, className: 'dtb-field' },
          React.createElement('label', { className: 'dtb-label', htmlFor: id }, t(field.label)),
          React.createElement('div', { className: 'dtb-control' },
            React.createElement('input', {
              id,
              className: 'dtb-input',
              type: 'number',
              inputMode: 'decimal',
              min: 0,
              max: LIMITS[field.name],
              step: field.step,
              value: text,
              placeholder: String(DEFAULTS[field.name]),
              disabled: !writable || busy,
              'aria-invalid': invalid ? 'true' : 'false',
              onChange: (event) => edit(field.name, event.target.value),
            }),
            React.createElement('span', { className: 'dtb-unit' }, 'px'),
          ),
          React.createElement('p', { className: 'dtb-hint' }, t(field.hint)),
        )
      })

      const intro = status === 'local'
        ? t('local')
        : (writable ? t('intro') : (status === 'loading' ? t('loading') : t('readonly')))
      // 不能直接编辑时把宿主当前的命名空间列出来，方便判断是「宿主没注册 Config」还是「命名空间对不上」。
      const namespaces = props.namespaces ?? []
      const diagnostic = status === 'ready'
        ? null
        : React.createElement('p', { className: 'dtb-hint dtb-diagnostic' },
          namespaces.length === 0 ? t('unserved') : t('served', { list: namespaces.slice(0, 6).join('、') }))

      return React.createElement('section', { className: 'dtb-form' },
        React.createElement('p', { className: 'dtb-intro' }, intro),
        diagnostic,
        rows,
        React.createElement('div', { className: 'dtb-actions' },
          React.createElement('button', {
            type: 'button',
            className: 'dtb-button dtb-primary',
            disabled: !writable || busy || !dirty,
            onClick: save,
          }, busy ? t('saving') : t('save')),
          React.createElement('button', {
            type: 'button',
            className: 'dtb-button',
            disabled: busy || !dirty,
            onClick: discard,
          }, t('discard')),
          error === undefined ? null : React.createElement('p', { className: 'dtb-message dtb-error', role: 'alert' }, error),
        ),
      )
    }

    return {
      apply(ctx) {
        /** 当前注入的样式节点；配置变化时原地改写它的内容。 */
        let styleElement

        /** 按配置重写样式表内容；没有宿主配置时用本地保存的值。 */
        const paint = (value) => {
          if (styleElement === undefined) return
          styleElement.textContent = UI_CSS + tableCss(settingsOf(value ?? readLocalValues()))
        }

        // 本地配置模式（宿主没有配置命名空间）下，表单保存后由这里重画。
        repaint = () => paint(undefined)

        // 样式注入必须最先、且不依赖任何服务：它是插件的本体功能。
        // 先按默认值注入，配置到达后再改写，避免出现无边框的中间态闪烁。
        ctx.effect(() => {
          if (typeof document === 'undefined') return
          const element = document.createElement('style')
          element.dataset.dshTableBorders = ''
          // 初始内容按「显式配置 → 本地保存 → 默认值」的顺序取值：
          // 宿主没有配置命名空间时，本地保存过的值在重载/刷新后也要立刻生效。
          element.textContent = UI_CSS + tableCss(settingsOf(readLocalValues()))
          document.head.append(element)
          styleElement = element
          return () => {
            element.remove()
            if (styleElement === element) styleElement = undefined
          }
        }, 'dsh-table-borders: 表格样式')

        // 文案与配置页都是可选增强：服务可能比本插件更晚上线，
        // 用 ctx.inject 等它就绪；任何一步失败都不能影响上面的样式。
        try {
          ctx.inject(['locale'], (scope) => {
            scope.effect(() => scope.locale.register(LOCALE_NS, DICT), 'dsh-table-borders: 文案')
          })

          ctx.inject(['configForms', 'slots'], (scope) => {
            scope.effect(() => {
              const mirror = scope.configForms.describe()
              let bound
              let unbindForm = () => {}

              /** 重新解析命名空间；变了就换一份表单订阅。 */
              const bind = () => {
                const { ns, names } = pickNamespace(mirror)
                servedNamespaces = names
                if (ns === undefined) {
                  if (names.length > 0) console.warn('[dsh-table-borders] 未找到配置命名空间，宿主提供的是：', names)
                  if (bound === undefined) return
                  unbindForm()
                  unbindForm = () => {}
                  bound = undefined
                  configForm = undefined
                  paint(undefined)
                  return
                }
                if (bound !== undefined && bound === ns) return
                unbindForm()
                const form = scope.configForms.get(ns)
                configForm = form
                const sync = () => paint(form.getSnapshot().value)
                unbindForm = form.subscribe(sync)
                bound = ns
                sync()
              }

              // describe 镜像比 get() 更早可用：命名空间可能延迟出现，等镜像更新后再绑一次。
              const unsubscribeMirror = typeof mirror?.subscribe === 'function' ? mirror.subscribe(bind) : () => {}
              bind()
              return () => {
                unsubscribeMirror()
                unbindForm()
                configForm = undefined
              }
            }, 'dsh-table-borders: 配置订阅')

            // 两个入口都注册：组合包级（表单内联在插件详情页）与行级（行详情里的 Configure）。
            // 分别 try：宿主版本若缺某个槽位，不能连带让另一个也注册不上。
            const registerSlot = (name, key, label) => {
              try {
                scope.effect(() => scope.slots.inject(name, () => scope.slots.register({
                  name,
                  key,
                  locale: LOCALE_NS,
                }, ConfigEntry)), label)
              } catch (error) {
                console.warn(`[dsh-table-borders] 配置槽 ${name} 不可用：`, error)
              }
            }
            registerSlot('plugins.bundle.config', BUNDLE_KEY, 'dsh-table-borders: 插件页配置')
            registerSlot('plugins.row.config', ROW_KEY, 'dsh-table-borders: 行配置')
          })
        } catch (error) {
          // 只降级，不抛给加载器：样式已经生效，配置页缺失是可接受的退路。
          console.warn('[dsh-table-borders] 配置页不可用：', error)
        }
      },
    }
  },
})
