# 表格边框（Table borders）

简体中文 | [English](README.en.md)

给 DSH 对话里的 Markdown 表格补上完整网格边框，边框线宽与单元格内边距都可以配置。

## 它解决什么

DSH 内置的表格样式只画横向分隔线：表头底部和每一行底部各一条 0.5px 的线，没有竖线、没有外框，首末列还贴边。行数一多就容易看串行。

这个插件在页面里注入一段样式表，给每个单元格四周都加上边框，并把首末列的内边距补回来，形成一个完整的网格。颜色取自 DSH 的主题变量，浅色和深色主题都会自动跟随，不会出现白底黑框或深底灰框的割裂感。

## 可配置项

| 配置项 | 含义 | 单位 | 取值 | 默认 |
|--------|------|------|------|------|
| `borderWidth` | 单元格边框线宽，`0` 表示不画边框 | px | 0 ~ 8（可半像素） | `1` |
| `cellPaddingX` | 单元格左右内边距 | px | 0 ~ 48 | `16` |
| `cellPaddingY` | 单元格上下内边距 | px | 0 ~ 48 | `10` |

默认值刻意与内置表格的 `padding: 10px 16px` 对齐，所以打开插件后表格不会跳动，只会多出网格线。

### 怎么改配置

**方式一：插件页（推荐）**

1. 打开 **Plugins**，点开「表格边框」的详情页——配置表单直接显示在页面里（1.1.3 起）；
2. 改数字后点 **保存**——立即生效，不需要重载页面或重启；
3. 输入框留空表示回到默认值（占位数字就是默认值），点 **放弃修改** 撤销未保存的编辑。

> 部分宿主版本的行详情里也会显示 **Configure** 按钮，进去是同一张表单；看不到按钮不影响使用。

**方式二：改 profile 配置**

配置写在 `cordis.patch.yml`（`C:\Users\thon\.dsh\profiles\<profile>\cordis.patch.yml`）里，按行 id 追加即可覆盖：

```yaml
- id: table-borders
  name: '@local/dsh-table-borders'
  config:
    borderWidth: 2
    cellPaddingX: 16
    cellPaddingY: 8
```

改完在 Plugins 里重载插件（或重开 DSH）生效。

**兜底：宿主没提供配置命名空间时**

如果表单顶部提示「宿主没有提供配置命名空间」，说明当前宿主没有把插件的 `Config` 注册进设置服务（老版本宿主、或宿主端 `Config` 注册失败）。这时表单仍可编辑，改动存在浏览器 `localStorage` 的 `dsh-table-borders:config` 键里，样式立即生效，但换浏览器/清站点数据会丢——想长期保存请用方式二写进 profile。

## 安装

仓库地址：<https://github.com/thon-ju/dsh-table-borders>，也可以直接克隆到本地：

```bash
git clone https://github.com/thon-ju/dsh-table-borders.git
```

1. 打开 **Plugins**；
2. 点 **Add plugin**，选择本目录 `D:\workspace\dsh-plugins`；
3. 重载页面（或新开一个会话），对话里的表格就会带上边框，插件详情页里会出现配置表单。

从旧版本升级过来时，先在 **Plugins** 里重载本插件（或重开 DSH）一次：宿主端是在插件启动时读取新 `Config` 的，重载之后才会出现配置表单，之后改配置都是即时生效。

如果升级后卡片上出现 **「启动时没能加载」**：这是宿主端加载 `index.js` 失败。1.1.1 起宿主端已对 `schemastery` 做「裸名 → 与 `DSH_INSTALL_DIR` 同级目录」的双路解析，并在完全取不到时降级为「没有配置页但样式照常」，重载插件或重启 DSH 即可恢复；若仍失败，说明宿主版本与插件不兼容，请附上 DSH 版本反馈。

## 关闭与卸载

- 在 **Plugins** 里把「表格边框」关闭，样式立即移除，恢复内置的横向分隔线样式；
- 不再需要时在 **Plugins** 里移除该 bundle 即可，它是纯前端样式注入，不写任何文件、不联网、不发起模型请求。

## 实现方式

- `index.js`：宿主端只声明 `Config`（`borderWidth` / `cellPaddingX` / `cellPaddingY`，三个字段都带 `.volatile()`，所以保存后原地热更新，不重挂载插件）；`apply()` 为空，不注册宿主资源；
- `client.js`：`window.__ModuleLoader__.load` 注册客户端模块，做三件事：
  1. 用 `ctx.locale.register` 注册中英文文案；
  2. 在 `ctx.effect` 里创建 `<style data-dsh-table-borders>` 并返回删除该节点的清理函数，卸载时不留残余样式；
  3. 从 `ctx.configForms.describe()` 镜像里解析出配置命名空间（优先 `table-borders`，其次以它结尾的名字），再用 `ctx.configForms.get(ns)` 订阅快照：配置一变就原地改写样式的 `textContent`；一个命名空间都没有时退到浏览器本地存储。配置表单注册到两个槽位：`plugins.bundle.config`（键＝包名，表单内联显示在插件详情页上）与 `plugins.row.config`（键＝`<包名>#<行 id>`，对应行详情里的 **Configure**）。
- 配置表单是手写控件（只依赖基座的 `react` 与 `--dsw-alias-*` 主题变量），提交走 `form.mutate(operations, revision)`，一次保存合并多字段改动，失败会给出提示；
- 选择器只用两个 DSH 的通用标记定位表格，不改动其它界面元素：
  - `[data-text-interaction-source]`：DSH 给已定稿消息打的标记；
  - `[class*="markdown"]`：Markdown 渲染根节点，流式输出阶段也能命中。

## 已知限制

- 样式依赖上面两个标记。如果未来 DSH 改掉了 Markdown 根节点的类名约定（当前形如 `_markdown_13jw0_5`）或去掉 `data-text-interaction-source`，需要同步更新 `client.js` 里的选择器。
- 用的是 `!important` 覆盖内置优先级；如果 DSH 之后把表格边框改成内联样式，这里也需要调整。
- 只影响 Markdown 表格，代码块里的 ASCII 表格、工具输出里的表格不受影响。
- 配置页依赖 DSH 的 `configForms` 服务与插件页的配置槽位（`plugins.bundle.config` / `plugins.row.config`）。命名空间会先在 describe 镜像里按行 id `table-borders` 精确匹配，匹配不到再接受以它结尾的名字（如 `<包名>#table-borders`、`<包名>/table-borders`）；一个都不存在时表单退到浏览器本地存储模式（见上文「兜底」）。
