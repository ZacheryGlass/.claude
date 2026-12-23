import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Choice } from '../types'
import { sidePadding } from './fit'
import { allLevels, modelsToShow, parseCatalog, parseChoice } from './models'

const SYNC_MS = 2000
const CATALOG_MS = 5 * 60_000
// A session outside the desktop app has no such server: stop asking for it.
const MAX_MISSES = 15

// The app's own dim is the grey every pill already has, so this goes fainter.
const OFF = 'rgba(128,128,128,0.5)'
const THIN_SPACE = '\u2009'

const catalog = atom({ plugin: 'model-effort-rows', key: 'catalog' } as const, [])
const choice = atom({ plugin: 'model-effort-rows', key: 'choice' } as const, null)

async function callApp($: EngineInterface, tool: string, args: Record<string, string>): Promise<string> {
  const result = await $.mcp.call('ccd_session_mgmt', tool, { session_id: 'self', ...args })
  const text = result.content.map(block => ('text' in block ? String(block.text) : '')).join('')
  if (result.isError) throw new Error(text)

  return text
}

let pendingSwitches = 0
let switches = 0
let isSyncing = false

const loadCatalog = async ($: EngineInterface) => {
  const base = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${await $.env.get('HOME')}/.claude`
  const folder = `${base}/cache/model-catalog`
  const files = (await $.fs.list(folder)).filter(file => file.name.endsWith('-ccd.json'))
  const newest = files.sort((a, b) => b.mtimeMs - a.mtimeMs)[0]
  if (newest === undefined) return
  const models = parseCatalog(await $.fs.read(`${folder}/${newest.name}`))
  const known = await read($, catalog)
  if (models.length > 0 && JSON.stringify(models) !== JSON.stringify(known)) {
    await update($, catalog, () => models)
  }
}

// Shows what the app has now. An answer asked for before a click is stale.
const sync = async ($: EngineInterface) => {
  if (isSyncing || pendingSwitches > 0) return
  isSyncing = true
  const asOf = switches
  try {
    const now = parseChoice(await callApp($, 'get_session', {}))
    const shown = await read($, choice)
    if (now === null || asOf !== switches) return
    if (now.model !== shown?.model || now.effort !== shown.effort) await update($, choice, () => now)
  } finally {
    isSyncing = false
  }
}

const switchTo = async ($: EngineInterface, tool: string, args: Record<string, string>, next: Partial<Choice>) => {
  switches += 1
  pendingSwitches += 1
  try {
    await update($, choice, shown => shown && { ...shown, ...next })
    await callApp($, tool, args)
  } catch (error) {
    $.ui.toast(`Not switched: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    pendingSwitches -= 1
  }
  await sync($).catch(() => {})
}

// The labels of the buttons another mod put on the line.
const buttonLabels = (node: unknown): string[] => {
  if (typeof node !== 'object' || node === null) return []
  const { type, props, children } = node as { type?: unknown; props?: { label?: unknown }; children?: unknown }
  if (type === 'Button') return [String(props?.label ?? '')]

  return Array.isArray(children) ? children.flatMap(buttonLabels) : []
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    if (e.surface === 'terminal') return result

    let misses = 0
    const tick = $.clock.every(SYNC_MS, () => {
      sync($).then(
        () => (misses = 0),
        () => {
          misses += 1
          if (misses >= MAX_MISSES) {
            tick.cancel()
            reload.cancel()
          }
        },
      )
    })
    const reload = $.clock.every(CATALOG_MS, () => void loadCatalog($).catch(() => {}))
    await loadCatalog($).catch(error => $.ui.log(`model list: ${String(error)}`, { to: 'debug' }))
    void sync($).catch(() => {})

    return result
  })

  // The line under the message box. The app keeps only its buttons, in order,
  // drops any Box inside them and moves loose text to the end, so everything
  // here is a button. It also draws each pill, which leaves the words to style.
  on('ui.render', { component: 'PromptHint', surface: 'desktop' }, async ($, e, next) => {
    const hint = await next(e)
    const models = await read($, catalog)
    const now = await read($, choice)
    if (now === null || models.length === 0) return hint

    const { Box, Button, Text } = $.ui.resolve(e)
    const model = models.find(({ id }) => id === now.model)
    const isSupported = (id: string) => model?.levels.some(level => level.id === id) ?? false

    const shownModels = modelsToShow(models, now.model)
    const levels = allLevels(models)
    const others = buttonLabels(hint)
    const current = [
      ...shownModels.filter(({ id }) => id === now.model),
      ...levels.filter(({ id }) => id === now.effort && isSupported(id)),
    ]
    const padding = sidePadding({
      names: [...shownModels, ...levels].map(({ name }) => name),
      bold: current.map(({ name }) => name),
      others,
      dividers: others.length > 0 ? 2 : 1,
    })

    const label = (name: string, at: number, isCurrent: boolean, isOff = false) => (
      <Text bold={isCurrent && !isOff} color={isOff ? OFF : isCurrent ? 'suggestion' : undefined}>
        {THIN_SPACE.repeat(padding[at] ?? 0) + name + THIN_SPACE.repeat(padding[at] ?? 0)}
      </Text>
    )

    // Only a button keeps its place on this line, so a divider is one too.
    const divider = (key: string) => (
      <Button key={key} label="Divider" onPress={() => {}}>
        <Text bold color="text">
          │
        </Text>
      </Button>
    )

    return (
      <Box alignItems="center">
        {shownModels.map(({ id, name }, at) => (
          <Button
            key={`model:${id}`}
            label={name}
            onPress={() => switchTo($, 'set_session_model', { model: id }, { model: id })}
          >
            {label(name, at, id === now.model)}
          </Button>
        ))}
        {divider('divider:effort')}
        {levels.map((level, at) => (
          <Button
            key={`effort:${level.id}`}
            label={level.name}
            onPress={() =>
              isSupported(level.id)
                ? switchTo($, 'set_session_effort', { effort: level.id }, { effort: level.id })
                : $.ui.toast(`${model?.name ?? 'This model'} has no ${level.name} effort`)
            }
          >
            {label(level.name, shownModels.length + at, level.id === now.effort, !isSupported(level.id))}
          </Button>
        ))}
        {others.length > 0 && divider('divider:other')}
        {hint}
      </Box>
    )
  })
}
