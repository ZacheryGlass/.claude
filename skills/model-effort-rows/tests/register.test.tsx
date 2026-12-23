import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { sidePadding } from '../hooks/fit'

const LINE = {
  plugin: 'model-effort-rows',
  component: 'PromptHint',
  surface: 'desktop',
  props: { isDraft: true, isWorking: true, hint: '' },
} as const

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const entry = (id: string, name: string, levels = LEVELS, section = 'main') => ({
  id,
  name,
  section,
  thinking: { effort_options: levels.map(level => ({ id: level, name: level })) },
  runtime: { family: name.split(' ')[0]!.toLowerCase() },
})
const MODELS = [
  entry('opus-5-5', 'Opus 5.5'),
  entry('opus-5-10', 'Opus 5.10'),
  entry('haiku-5-5', 'Haiku 5.5', ['low', 'high']),
  entry('fable-5-2', 'Fable 5.2'),
  entry('fable-9', 'Fable 9', LEVELS, 'deprecated'),
  entry('nova-1', 'Nova 1', []),
]

function fakeApp(on: On, refuse = false) {
  const app = { model: 'opus-5-10', effort: 'medium' as string | undefined, calls: [] as string[] }
  const clock = mock.clock(on)
  mock.env(on, { HOME: '/home' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.list', () => ({ value: [{ name: 'a-ccd.json', kind: 'file', size: 1, mtimeMs: 1, isLink: false }] }) as never)
  on('fs.read', () => ({ value: JSON.stringify({ catalog: { config: { models: MODELS } } }) }) as never)
  on('ui.toast', (_, e) => {
    app.calls.push(`toast ${(e as { text?: string }).text}`)

    return { value: undefined } as never
  })
  on('mcp.call', (_, e) => {
    const { tool, args } = e as unknown as { tool: string; args: Record<string, string> }
    let text = JSON.stringify({ model: app.model, effort: app.effort })
    if (tool !== 'get_session') {
      app.calls.push(`${tool} ${args.model ?? args.effort}`)
      if (refuse) text = 'no'
      else if (args.model) app.model = args.model
      else app.effort = args.effort
    }

    return { value: { content: [{ type: 'text', text }], isError: refuse && tool !== 'get_session' } } as never
  })

  return { app, clock }
}

type Ui = { find: (query: { type: 'Text'; text: RegExp }) => Promise<{ props: Record<string, unknown> } | undefined> }
const isCurrent = async (ui: Ui, name: string) => {
  const text = await ui.find({ type: 'Text', text: new RegExp(`^\\s*${name}\\s*$`) })
  expect(text).toBeDefined()

  return text?.props.color === 'suggestion'
}

const start = { cwd: '/', surface: null, isInteractive: false } as const

test('shows the newest of each family and marks the current model and effort', async ($, on) => {
  const { clock } = fakeApp(on)
  await $.session.start(start)
  await clock.advance(2000)
  const ui = await $.ui.mount(LINE)

  for (const id of ['opus-5-10', 'haiku-5-5', 'fable-5-2', 'nova-1']) {
    expect(await ui.find({ key: `model:${id}` })).toBeDefined()
  }
  expect(await ui.find({ key: 'model:opus-5-5' })).toBeUndefined()
  expect(await ui.find({ key: 'model:fable-9' })).toBeUndefined()
  expect(await isCurrent(ui, 'Opus 5.10')).toBe(true)
  expect(await isCurrent(ui, 'medium')).toBe(true)
  expect(await isCurrent(ui, 'low')).toBe(false)
  expect(await ui.find({ key: 'divider:effort' })).toBeDefined()
  expect(await ui.find({ key: 'divider:other' })).toBeUndefined()
})

test('one press switches, mid-turn too, and dims what the new model lacks', async ($, on) => {
  const { app, clock } = fakeApp(on)
  await $.session.start(start)
  await clock.advance(2000)
  const ui = await $.ui.mount(LINE)

  await ui.press({ key: 'effort:max' })
  await ui.press({ key: 'model:haiku-5-5' })
  expect(app.calls).toEqual(['set_session_effort max', 'set_session_model haiku-5-5'])
  expect(await isCurrent(ui, 'Haiku 5.5')).toBe(true)
  expect((await ui.find({ type: 'Text', text: /^\s*max\s*$/ }))?.props.color).toBe('rgba(128,128,128,0.5)')
  await ui.press({ key: 'effort:max' })
  expect(app.calls.at(-1)).toBe('toast Haiku 5.5 has no max effort')
})

test('follows a change made elsewhere, and shows an older model that is in use', async ($, on) => {
  const { app, clock } = fakeApp(on)
  await $.session.start(start)
  await clock.advance(2000)
  const ui = await $.ui.mount(LINE)

  app.model = 'opus-5-5[1m]'
  app.effort = 'low'
  await clock.advance(2000)
  expect(await isCurrent(ui, 'Opus 5.5')).toBe(true)
  expect(await isCurrent(ui, 'low')).toBe(true)
})

test('a refused switch goes back and says so', async ($, on) => {
  const { app, clock } = fakeApp(on, true)
  await $.session.start(start)
  await clock.advance(2000)
  const ui = await $.ui.mount(LINE)

  await ui.press({ key: 'model:fable-5-2' })
  expect(app.calls).toEqual(['set_session_model fable-5-2', 'toast Not switched: no'])
  expect(await isCurrent(ui, 'Opus 5.10')).toBe(true)
})

test('sets the buttons of another mod apart', async ($, on) => {
  const { clock } = fakeApp(on)
  on('ui.render', { component: 'PromptHint' }, ($, e) => {
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box>
        <Button key="other" onPress={() => {}}>
          Other
        </Button>
      </Box>
    )
  })
  await $.session.start(start)
  await clock.advance(2000)
  const ui = await $.ui.mount(LINE)

  expect(await ui.find({ key: 'other' })).toBeDefined()
  expect(await ui.find({ key: 'divider:other' })).toBeDefined()
})

test('shares the spare width evenly, less of it when another mod is on the line', () => {
  const names = ['Haiku 5.5', 'Sonnet 5.6', 'Opus 5.6', 'Fable 5.2', 'Low', 'Medium', 'High', 'Extra', 'Max']
  const bold = ['Opus 5.6', 'Medium']
  const alone = sidePadding({ names, bold, others: [], dividers: 1 })
  const shared = sidePadding({ names, bold, others: ['Read aloud'], dividers: 2 })
  const crowded = sidePadding({ names, bold, others: ['A rather long button', 'And another long one'], dividers: 2 })

  expect(Math.max(...alone) - Math.min(...alone)).toBeLessThanOrEqual(1)
  expect(Math.min(...alone)).toBeGreaterThan(Math.max(...shared))
  expect(Math.max(...shared)).toBeGreaterThan(0)
  expect(crowded.every(count => count === 0)).toBe(true)
})
