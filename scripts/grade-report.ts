/**
 * 判片重评报告生成与关键口径自检：
 *   npx tsx scripts/grade-report.ts
 * 与页面共用 src/domain/grading.ts 引擎，保证报告数字就是页面数字。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  renderMarkdownReport,
  seedGradingState,
  versionById,
} from '../src/domain/grading'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..')

const state = seedGradingState()
const version = versionById(state, state.currentVersionId)!

function gradeOf(name: string) {
  const grade = version.students.find(item => item.studentName === name)
  if (!grade) throw new Error(`名册中缺少 ${name}`)
  return grade
}

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error('断言失败：' + message)
    process.exitCode = 1
  } else {
    console.log('✓ ' + message)
  }
}

const jia = gradeOf('甲')
const yi = gradeOf('乙')
const ding = gradeOf('丁')

assert(jia.totalEarned === 10 && jia.totalFull === 10, '甲：接缝答 4 在 4–5 范围，其余 9 题全对 → 10/10')
assert(jia.determinateEarned === 9 && jia.seamEarned === 1, '甲：可判准 9/9，接缝范围分 1')
assert(yi.totalEarned === 9 && yi.totalFull === 10, '乙：接缝答 6 超出 4–5 范围，其余 9 题全对 → 9/10')
assert(yi.determinateEarned === 9 && yi.seamEarned === 0, '乙：可判准 9/9，接缝不给分')
assert(jia.rankByDeterminate === 1 && yi.rankByDeterminate === 1 && ding.rankByDeterminate === 1,
  '按可判准 9 题，甲、乙、丁并列第 1（歧义题不左右名次）')
assert(ding.attemptCount === 2 && ding.attemptId === 'ATT-C04-2' && ding.totalEarned === 10,
  '丁：旧卷 P-C04 两次交卷，仅采用重试 ATT-C04-2，仍为 10/10 且不重复计分')
assert(version.students.length === 8, '全班 8 人，成绩版本一人一行')

const expected: Record<string, [number, number, number, number]> = {
  甲: [9, 1, 10, 1],
  乙: [9, 0, 9, 1],
  丙: [8, 1, 9, 4],
  丁: [9, 1, 10, 1],
  戊: [8, 0, 8, 4],
  己: [8, 0, 8, 4],
  庚: [8, 1, 9, 4],
  辛: [6, 0, 6, 8],
}
for (const [name, [det, seam, total, rank]] of Object.entries(expected)) {
  const grade = gradeOf(name)
  assert(
    grade.determinateEarned === det && grade.seamEarned === seam && grade.totalEarned === total && grade.rankByDeterminate === rank,
    `${name}：可判 ${det}/9、接缝 ${seam}/1、总分 ${total}/10、9 题名次 ${rank}`,
  )
}

const markdown = renderMarkdownReport(state, version)
const outPath = resolve(repoRoot, 'docs/grading-report.md')
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, markdown, 'utf8')

console.log('\n' + markdown.split('\n').slice(0, 22).join('\n'))
console.log(`\n报告已写入 ${outPath}`)
