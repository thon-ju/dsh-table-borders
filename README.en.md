# Table Borders

English | [简体中文](README.md)

Draws a full grid around Markdown tables in DSH conversations. Border width and cell padding are configurable.

## What it fixes

DSH's built-in table style only draws horizontal rules: a 0.5px line under the header and one under each row. There are no vertical lines and no outer frame, and the first and last columns sit flush against the edges. Once a table grows past a few rows it becomes easy to lose track of which cells belong together.

This plugin injects a stylesheet into the page that puts a border on all four sides of every cell and restores the padding on the first and last columns, forming a complete grid. Colors are taken from DSH theme variables, so light and dark themes both follow automatically — you never get a black frame on a white background or a grey frame on a dark one.

## Options

| Option | Meaning | Unit | Range | Default |
|--------|---------|------|-------|---------|
| `borderWidth` | Cell border width; `0` draws no borders | px | 0 – 8 (half pixels allowed) | `1` |
| `cellPaddingX` | Left and right cell padding | px | 0 – 48 | `16` |
| `cellPaddingY` | Top and bottom cell padding | px | 0 – 48 | `10` |

The defaults deliberately match the built-in table's `padding: 10px 16px`, so turning the plugin on does not shift the layout — it only adds grid lines.

### Changing the options

**Option 1: the plugin page (recommended)**

1. Open **Plugins** and open the "Table borders" detail page — the settings form is shown inline (since 1.1.3);
2. Change a number and press **Save** — it takes effect immediately, with no page reload and no restart;
3. An empty input means "back to the default" (the placeholder shows the default value). Press **Discard changes** to drop unsaved edits.

> Some host versions also show a **Configure** button on the row details, which opens the same form. Not seeing that button does not affect anything.

**Option 2: edit the profile config**

The settings live in `cordis.patch.yml` (`C:\Users\<you>\.dsh\profiles\<profile>\cordis.patch.yml`). Append them under the row id to override:

```yaml
- id: table-borders
  name: '@local/dsh-table-borders'
  config:
    borderWidth: 2
    cellPaddingX: 16
    cellPaddingY: 8
```

Then reload the plugin in **Plugins** (or restart DSH) for the change to apply.

**Fallback: when the host provides no config namespace**

If the form shows "the host did not provide a config namespace", the current host did not register the plugin's `Config` with the settings service (an older host, or host-side `Config` registration failed). The form is still editable: changes are stored in the browser's `localStorage` under the `dsh-table-borders:config` key and the style updates immediately, but they are lost when you switch browsers or clear site data. To keep them, use Option 2 and write them into the profile.

## Installation

1. Get the plugin onto disk — clone it, or copy this folder into your plugins directory:

   ```bash
   git clone https://github.com/thon-ju/dsh-table-borders.git
   ```

2. Open **Plugins**, click **Add plugin**, and select the folder that holds it (in the author's setup: `D:\workspace\dsh-plugins`);
3. Reload the page (or start a new conversation). Tables in the conversation gain borders and the settings form appears on the plugin detail page.

When upgrading from an older version, reload the plugin once in **Plugins** (or restart DSH) first: the host reads the new `Config` when the plugin starts, so the settings form only appears after a reload. After that, every config change applies immediately.

If the card shows **"failed to load at startup"** after an upgrade, the host failed to load `index.js`. Since 1.1.1 the host resolves `schemastery` through two paths (the bare name, then a directory next to `DSH_INSTALL_DIR`) and degrades to "no settings page, styles still work" when neither resolves. Reloading the plugin or restarting DSH recovers it. If it still fails, the host version is incompatible with the plugin — please report it together with your DSH version.

## Disabling and uninstalling

- Turn "Table borders" off in **Plugins** and the stylesheet is removed immediately, restoring the built-in horizontal-rule style;
- When you no longer need it, remove the bundle in **Plugins**. It is pure front-end style injection: it writes no files, uses no network, and makes no model requests.

## How it works

- `index.js` — the host side only declares `Config` (`borderWidth` / `cellPaddingX` / `cellPaddingY`, all with `.volatile()`, so saving hot-updates in place without remounting the plugin). `apply()` is empty and registers no host resources.
- `client.js` — registers the client module through `window.__ModuleLoader__.load` and does three things:
  1. registers the Chinese and English strings with `ctx.locale.register`;
  2. creates `<style data-dsh-table-borders>` inside `ctx.effect` and returns a cleanup function that removes that node, so uninstalling leaves no stray styles;
  3. resolves the config namespace from the `ctx.configForms.describe()` mirror (preferring `table-borders`, then any name ending with it), then subscribes to snapshots through `ctx.configForms.get(ns)`: when the config changes, the style's `textContent` is rewritten in place. When no namespace exists at all, it falls back to browser local storage. The settings form is registered in two slots: `plugins.bundle.config` (key = package name, rendered inline on the plugin detail page) and `plugins.row.config` (key = `<package>#<row id>`, for **Configure** on the row details).
- The settings form uses hand-written controls (depending only on the base `react` and the `--dsw-alias-*` theme variables). Submitting goes through `form.mutate(operations, revision)`, so one save merges multiple field edits, and a failure reports back.
- Selectors use only two generic DSH markers to locate tables, and do not touch any other UI element:
  - `[data-text-interaction-source]` — the marker DSH puts on finalized messages;
  - `[class*="markdown"]` — the Markdown render root, which also matches during streaming.
  
## Known limitations

- The styles depend on the two markers above. If DSH later changes the Markdown root's class naming convention (currently shaped like `_markdown_13jw0_5`) or drops `data-text-interaction-source`, the selectors in `client.js` need updating.
- Overrides the built-in specificity with `!important`. If DSH later moves table borders to inline styles, this also needs adjusting.
- Only affects Markdown tables. ASCII tables inside code blocks and tables inside tool output are untouched.
- The settings page depends on DSH's `configForms` service and the plugin page config slots (`plugins.bundle.config` / `plugins.row.config`). The namespace is first matched exactly against the row id `table-borders`, then any name ending with it (`<package>#table-borders`, `<package>/table-borders`). When none exists, the form falls back to browser local storage (see "Fallback" above).
