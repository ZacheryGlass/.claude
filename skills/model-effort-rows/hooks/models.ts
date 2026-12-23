import type { Choice, Level, Model } from '../types'

// Only the order of the row: a family not named here goes at its end.
const FAMILY_ORDER = ['haiku', 'sonnet', 'opus', 'fable']

type RawModel = {
  id?: unknown
  name?: unknown
  section?: unknown
  thinking?: { effort_options?: { id?: unknown; name?: unknown }[] }
  runtime?: { family?: unknown }
}

/** The models in the list the app keeps on disk; none if its shape changed. */
export function parseCatalog(text: string): Model[] {
  const raw: RawModel[] = JSON.parse(text)?.catalog?.config?.models ?? []

  return raw.flatMap(({ id, name, section, thinking, runtime }) => {
    if (typeof id !== 'string' || typeof name !== 'string' || section === 'deprecated') return []
    const family = typeof runtime?.family === 'string' ? runtime.family : name.split(' ')[0]!.toLowerCase()
    const levels = (thinking?.effort_options ?? []).flatMap(level =>
      typeof level.id === 'string' ? [{ id: level.id, name: String(level.name ?? level.id) }] : [],
    )

    return [{ id, name, family, levels }]
  })
}

function isNewer(a: Model, b: Model): boolean {
  const [x, y] = [a, b].map(model => (model.name.match(/\d+/g) ?? []).map(Number)) as [number[], number[]]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const difference = (x[i] ?? 0) - (y[i] ?? 0)
    if (difference !== 0) return difference > 0
  }

  return false
}

const rank = (model: Model) => {
  const at = FAMILY_ORDER.indexOf(model.family)

  return at === -1 ? FAMILY_ORDER.length : at
}

/** The newest model of each family, and the current one if it is an older one. */
export function modelsToShow(catalog: Model[], current: string): Model[] {
  const newest = new Map<string, Model>()
  for (const model of catalog) {
    const best = newest.get(model.family)
    if (best === undefined || isNewer(model, best)) newest.set(model.family, model)
  }
  const row = [...newest.values()].sort((a, b) => rank(a) - rank(b))
  const selected = catalog.find(model => model.id === current)

  return selected === undefined || row.includes(selected) ? row : [...row, selected]
}

/** Every level any model has, in the order of the model that has the most. */
export function allLevels(catalog: Model[]): Level[] {
  const levels = new Map<string, Level>()
  for (const model of [...catalog].sort((a, b) => b.levels.length - a.levels.length)) {
    for (const level of model.levels) if (!levels.has(level.id)) levels.set(level.id, level)
  }

  return [...levels.values()]
}

/** What the app says this session runs on, without a context-size tag. */
export function parseChoice(text: string): Choice | null {
  const { model, effort } = JSON.parse(text) as { model?: unknown; effort?: unknown }
  if (typeof model !== 'string') return null

  return { model: model.replace(/\[.*\]$/, ''), effort: typeof effort === 'string' ? effort : null }
}
