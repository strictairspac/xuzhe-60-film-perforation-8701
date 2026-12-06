import { renderMarkdownReport, renderVersionJson } from '../domain/grading'
import type { GradingState, ScoreVersion } from '../domain/grading'
import { meta } from './workspace'

function download(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }))
  const anchor = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportGradeJson(state: GradingState, version: ScoreVersion) {
  download(`${meta.slug}-${version.id}.json`, renderVersionJson(state, version), 'application/json')
}

export function exportGradeMarkdown(state: GradingState, version: ScoreVersion) {
  download(`${meta.slug}-${version.id}-重评报告.md`, renderMarkdownReport(state, version), 'text/markdown')
}
