export type Level = { id: string; name: string }
export type Model = { id: string; name: string; family: string; levels: Level[] }
export type Choice = { model: string; effort: string | null }

declare module 'claude-code' {
  interface PluginState {
    'model-effort-rows': { catalog: Model[]; choice: Choice | null }
  }
}
