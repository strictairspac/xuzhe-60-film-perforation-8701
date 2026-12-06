<script setup lang="ts">
import { computed, ref } from 'vue'
import { useGrading } from '../../gradingStore'
import { exportGradeJson, exportGradeMarkdown } from '../../core/gradingExports'
import { rowTime } from '../../core/workspace'
import { scoreSummary } from '../../domain/grading'
import GradeReasons from './GradeReasons.vue'

const g = useGrading()
const viewId = ref(g.state.currentVersionId)
const rankBasis = ref<'determinate' | 'total'>('determinate')
const expandedId = ref<string>('')

const version = computed(
  () => g.state.versions.find(item => item.id === viewId.value)
    ?? g.state.versions.find(item => item.id === g.state.currentVersionId)!,
)
const basisSheet = computed(() =>
  g.state.sheets.find(sheet => sheet.sheetId === version.value.sheetId && sheet.version === version.value.sheetVersion),
)
const isCurrent = computed(() => version.value.id === g.state.currentVersionId)
const summary = computed(() => scoreSummary(version.value))

const rows = computed(() => [...version.value.students].sort((a, b) =>
  rankBasis.value === 'determinate'
    ? a.rankByDeterminate - b.rankByDeterminate || a.studentNo.localeCompare(b.studentNo)
    : a.rankByTotal - b.rankByTotal || a.studentNo.localeCompare(b.studentNo),
))

const selectedGrade = computed(() => version.value.students.find(item => item.studentId === expandedId.value))

function chooseVersion(id: string) {
  viewId.value = id
  expandedId.value = ''
}
function toggleRow(id: string) {
  expandedId.value = expandedId.value === id ? '' : id
}
function seamOf(studentId: string) {
  return version.value.students.find(item => item.studentId === studentId)!.items.find(item => !item.determinate)!
}
</script>

<template>
  <section class="panel score-board-panel" data-testid="score-board">
    <div class="board-toolbar">
      <label class="field version-picker"><span>成绩版本（发布即固化）</span>
        <select :value="viewId" data-testid="version-select" @change="chooseVersion(($event.target as HTMLSelectElement).value)">
          <option v-for="item in [...g.state.versions].sort((a, b) => b.seq - a.seq)" :key="item.id" :value="item.id">
            {{ item.id }} · v{{ item.seq }} · {{ rowTime(item.publishedAt) }} · {{ item.publishedBy }}
            {{ item.id === g.state.currentVersionId ? '（全班当前版）' : '（历史版）' }}
          </option>
        </select>
      </label>
      <div class="actions board-exports">
        <AppButton class="small-button" @click="exportGradeMarkdown(g.state, version)">导出 Markdown 报告</AppButton>
        <AppButton class="small-button" @click="exportGradeJson(g.state, version)">导出成绩与留痕 JSON</AppButton>
      </div>
    </div>

    <div v-if="!isCurrent" class="viewing-history" role="status">
      正在查看历史版本 <strong>{{ version.id }}</strong>；全班页面当前仍展示
      <strong>{{ g.state.currentVersionId }}</strong>。历史版本的给分理由按当时底单原样保留。
      <AppButton class="small-button" primary @click="chooseVersion(g.state.currentVersionId)">回到当前版</AppButton>
    </div>

    <div class="metrics-strip gr-metrics">
      <div class="metric"><span class="metric-label">当前版本</span><strong data-testid="current-version">{{ version.id }}</strong><small>{{ rowTime(version.publishedAt) }}</small></div>
      <div class="metric"><span class="metric-label">给分底单</span><strong>{{ version.sheetCode }} v{{ version.sheetVersion }}</strong><small>接缝范围以该版为准</small></div>
      <div class="metric"><span class="metric-label">参评人数</span><strong>{{ summary.count }} 人</strong><small>每人满分 10</small></div>
      <div class="metric"><span class="metric-label">班均重评总分</span><strong>{{ summary.averageTotal.toFixed(2) }} / 10</strong><small>范围认分 {{ summary.seamAccepted }} 人</small></div>
      <div class="metric"><span class="metric-label">班均可判准题</span><strong>{{ summary.averageDeterminate.toFixed(2) }} / 9</strong><small>名次依据</small></div>
    </div>

    <div class="basis-callout">
      <StatusPill :tone="basisSheet?.status === 'effective' ? 'good' : 'warn'">
        底单 v{{ version.sheetVersion }}{{ basisSheet?.status === 'effective' ? '（现行有效）' : '（已改签，历史结论仍可查）' }}
      </StatusPill>
      <p><strong>接缝题底单结论：</strong>{{ version.sheetStatement }}</p>
      <p class="policy-line"><strong>重评口径：</strong>10 题各 1 分；接缝题按「认准范围留分」，作答落在确认槽位区间即得 1 分。
        <strong>名次按其余 9 道可判准题（满分 9）并列排定</strong>，让无法唯一判准的接缝题保留给分但不左右名次。</p>
      <div class="rank-switch" role="group" aria-label="排序口径">
        <button type="button" :aria-pressed="rankBasis === 'determinate'" :class="{ active: rankBasis === 'determinate' }" @click="rankBasis = 'determinate'">按可判准 9 题排序（推荐）</button>
        <button type="button" :aria-pressed="rankBasis === 'total'" :class="{ active: rankBasis === 'total' }" @click="rankBasis = 'total'">按重评总分 10 题对照</button>
      </div>
    </div>

    <div class="table-scroll gr-table-scroll">
      <table aria-label="全班重评成绩">
        <thead>
          <tr>
            <th scope="col">名次{{ rankBasis === 'determinate' ? '（9题·采用）' : '（10题·排序）' }}</th>
            <th scope="col">学号</th>
            <th scope="col">姓名</th>
            <th scope="col">接缝题作答</th>
            <th scope="col">接缝范围分</th>
            <th scope="col">可判准题<br /><small>满分 9</small></th>
            <th scope="col">重评得分<br /><small>满分 10</small></th>
            <th scope="col">对照名次</th>
            <th scope="col">交卷采用</th>
            <th scope="col">理由</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="grade in rows" :key="grade.studentId">
            <tr :data-testid="'score-row-' + grade.studentId" :class="{ 'row-expanded': expandedId === grade.studentId }"
                @click="toggleRow(grade.studentId)">
              <td><span class="rank-badge" :class="{ top: (rankBasis === 'determinate' ? grade.rankByDeterminate : grade.rankByTotal) === 1 }">
                {{ rankBasis === 'determinate' ? grade.rankByDeterminate : grade.rankByTotal }}
              </span></td>
              <td class="mono">{{ grade.studentNo }}</td>
              <th scope="row" class="student-name">{{ grade.studentName }}</th>
              <td :data-testid="'seam-' + grade.studentId">
                <span :class="['seam-answer', seamOf(grade.studentId).earned ? 'in-range' : 'out-range']">{{ seamOf(grade.studentId).given }}</span>
              </td>
              <td><span :class="['score-chip', grade.seamEarned ? 'good' : 'zero']" :data-testid="'seam-score-' + grade.studentId">{{ grade.seamEarned }}/1</span></td>
              <td class="mono" :data-testid="'det-' + grade.studentId">{{ grade.determinateEarned }}/{{ grade.determinateFull }}</td>
              <td><strong class="total-score" :data-testid="'total-' + grade.studentId">{{ grade.totalEarned }}/{{ grade.totalFull }}</strong></td>
              <td class="mono muted">9题名次 {{ grade.rankByDeterminate }} · 10题名次 {{ grade.rankByTotal }}</td>
              <td class="attempt-cell"><code>{{ grade.attemptId }}</code><small v-if="grade.attemptCount > 1">重试×{{ grade.attemptCount }} 卷</small></td>
              <td><AppButton class="small-button" :aria-expanded="expandedId === grade.studentId" @click.stop="toggleRow(grade.studentId)">
                {{ expandedId === grade.studentId ? '收起' : '逐题理由' }}
              </AppButton></td>
            </tr>
            <tr v-if="expandedId === grade.studentId" class="detail-row">
              <td colspan="10"><GradeReasons :grade="grade" /></td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
    <p class="table-hint">点击任意行或「逐题理由」查看该生十题判分与引用底单版本的给分理由；同一卷号的重试只采用最新交卷，不重复计分。</p>
  </section>
</template>

<style scoped>
.board-toolbar { display: flex; justify-content: space-between; gap: 16px; align-items: end; flex-wrap: wrap; margin-bottom: 16px; }
.version-picker { max-width: 560px; flex: 1; }
.board-exports { margin: 0; }
.viewing-history { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border: 1px solid var(--warn); background: color-mix(in oklch, var(--warn) 10%, var(--panel)); padding: 11px 15px; margin-bottom: 14px; font-size: 14px; }
.gr-metrics { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); margin-bottom: 16px; }
.gr-metrics .metric { background: var(--panel); padding: 13px 15px; display: grid; gap: 3px; }
.gr-metrics .metric-label { font-size: 12px; color: var(--muted); }
.gr-metrics strong { font-size: 17px; font-family: var(--code); letter-spacing: -.02em; }
.gr-metrics small { font-size: 11px; color: var(--muted); }
.basis-callout { border: 1px solid var(--line); background: var(--panel-strong); padding: 15px 18px; margin-bottom: 16px; display: grid; gap: 8px; }
.basis-callout > .pill { justify-self: start; }
.basis-callout p { margin: 0; font-size: 14px; }
.policy-line { color: var(--fg) !important; }
.rank-switch { display: inline-flex; border: 1px solid var(--line); flex-wrap: wrap; justify-self: start; }
.rank-switch button { min-height: 34px; padding: 6px 14px; background: var(--panel); border: 0; color: var(--muted); font-size: 13px; border-right: 1px solid var(--line); }
.rank-switch button:last-child { border-right: 0; }
.rank-switch button.active { background: var(--accent); color: var(--inverse); font-weight: 600; }
.gr-table-scroll table { font-size: 13.5px; }
.gr-table-scroll tbody tr { cursor: pointer; }
.gr-table-scroll tbody tr.row-expanded { background: color-mix(in oklch, var(--accent-soft) 45%, var(--bg)); }
.rank-badge { display: inline-grid; place-items: center; min-width: 26px; height: 26px; padding: 0 7px; border-radius: 50%; background: var(--panel-strong); border: 1px solid var(--line); font-family: var(--code); font-weight: 600; font-size: 13px; }
.rank-badge.top { background: var(--accent); color: var(--inverse); border-color: var(--accent); }
.student-name { font-size: 15px; }
.mono { font-family: var(--code); }
.seam-answer { font-family: var(--code); font-weight: 600; padding: 2px 9px; border-radius: 2px; }
.seam-answer.in-range { color: var(--good); background: color-mix(in oklch, var(--good) 12%, var(--panel)); }
.seam-answer.out-range { color: var(--warn); background: color-mix(in oklch, var(--warn) 12%, var(--panel)); }
.score-chip { font-family: var(--code); font-weight: 600; padding: 2px 8px; border-radius: 2px; font-size: 13px; }
.score-chip.good { color: var(--good); background: color-mix(in oklch, var(--good) 12%, var(--panel)); }
.score-chip.zero { color: var(--muted); background: var(--panel-strong); }
.total-score { font-family: var(--code); font-size: 16px; color: var(--accent); }
.attempt-cell { display: grid; gap: 2px; }
.attempt-cell code { font-size: 11.5px; color: var(--muted); }
.attempt-cell small { color: var(--accent); }
.detail-row td { padding: 0 !important; background: var(--bg); }
.table-hint { font-size: 12.5px; margin: 10px 2px 0; }
@media (max-width: 1100px) { .gr-metrics { grid-template-columns: repeat(2, minmax(0,1fr)); } }
@media (max-width: 720px) {
  .board-toolbar { flex-direction: column; align-items: stretch; gap: 12px; }
  .version-picker { max-width: none; }
  .board-exports { width: 100%; }
  .board-exports .app-button { flex: 1 1 auto; }
  .gr-metrics { grid-template-columns: minmax(0, 1fr); }
}
</style>
