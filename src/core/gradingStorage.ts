import { meta } from '../core/workspace'
import { seedGradingState } from '../domain/grading'
import type { GradingState } from '../domain/grading'

const key = meta.slug + ':grading:v1'

function isState(data: unknown): data is GradingState {
  if (!data || typeof data !== 'object') return false
  const state = data as Partial<GradingState>
  return state.schema === 1
    && Array.isArray(state.questions) && state.questions.length === 10
    && Array.isArray(state.students) && state.students.length > 0
    && Array.isArray(state.attempts)
    && Array.isArray(state.sheets) && state.sheets.length > 0
    && Array.isArray(state.versions) && state.versions.length > 0
    && typeof state.currentVersionId === 'string'
    && !!state.versions?.some(version => version.id === state.currentVersionId)
}

export function readGradingState(): GradingState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (isState(data)) return data
    return undefined
  } catch {
    return undefined
  }
}

export function writeGradingState(state: GradingState): string {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存重评状态，请释放存储空间后重试，或先导出成绩与留痕 JSON。'
  }
}

export function gradingStorageKey() {
  return key
}

/** 首次打开时装载同源演示样例；重置演示时也回到该状态 */
export function freshGradingState(): GradingState {
  return seedGradingState()
}
