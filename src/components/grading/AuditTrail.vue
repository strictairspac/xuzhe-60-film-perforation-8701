<script setup lang="ts">
import { computed, ref } from 'vue'
import { useGrading, gradingWorkspace } from '../../gradingStore'
import { rowTime } from '../../core/workspace'
import GradeReasons from './GradeReasons.vue'

const g = useGrading()

const versionId = ref(g.state.currentVersionId)
const sheetKey = ref('')
const confirmReset = ref(false)
const resetMsg = ref('')

const version = computed(
  () => g.state.versions.find(v => v.id === versionId.value) ?? g.state.versions[g.state.versions.length - 1],
)
const versionSheet = computed(() =>
  g.state.sheets.find(s => s.sheetId === version.value.sheetId && s.version === version.value.sheetVersion),
)
const sheetOptions = computed(() =>
  g.state.sheets.slice().sort((a, b) => b.version - a.version).map(sheet => ({
    key: `${sheet.sheetId}#${sheet.version}`,
    label: `${sheet.code} v${sheet.version}（${sheet.status === 'effective' ? '现行' : '已取代'}）`,
    sheet,
  })),
)
const selectedSheetKey = ref(sheetOptions.value[0]?.key ?? '')
const versionsOfSheet = computed(() => {
  const [sheetId, versionText] = selectedSheetKey.value.split('#')
  const sheetVersion = Number(versionText)
  return g.state.versions
    .filter(v => v.sheetId === sheetId && v.sheetVersion === sheetVersion)
    .sort((a, b) => b.seq - a.seq)
})

function resetDemo() {
  if (!confirmReset.value) {
    confirmReset.value = true
    resetMsg.value = ''
    return
  }
  gradingWorkspace.resetDemo()
  confirmReset.value = false
  versionId.value = g.state.currentVersionId
  selectedSheetKey.value = sheetOptions.value[0]?.key ?? ''
  resetMsg.value = '本机演示数据已恢复为初始样例（GRD-V1 / 底单 v1）。'
}
</script>

<template>
  <div class="audit-grid">
    <section class="panel audit-version" data-testid="audit-trail">
      <h2>上次给分理由查回（成绩版本 → 底单 → 逐题理由）</h2>
      <label class="field audit-select"><span>选择已发布成绩版本</span>
        <select v-model="versionId" data-testid="audit-version-select">
          <option v-for="item in [...g.state.versions].sort((a, b) => b.seq - a.seq)" :key="item.id" :value="item.id">
            {{ item.id }} · {{ rowTime(item.publishedAt) }} · 依据 {{ item.sheetCode }} v{{ item.sheetVersion }} · {{ item.publishedBy }}
          </option>
        </select>
      </label>

      <div class="audit-basis">
        <div class="audit-basis-line"><span>成绩版本</span><strong data-testid="audit-version-id">{{ version.id }}</strong>
          <StatusPill :tone="version.id === g.state.currentVersionId ? 'good' : 'neutral'">
            {{ version.id === g.state.currentVersionId ? '全班当前版' : '历史版本（只读留痕）' }}
          </StatusPill></div>
        <div class="audit-basis-line"><span>所依底单</span><strong data-testid="audit-sheet-ref">{{ version.sheetCode }} v{{ version.sheetVersion }}</strong>
          <StatusPill :tone="versionSheet?.status === 'effective' ? 'good' : 'warn'">
            {{ versionSheet?.status === 'effective' ? '该底单版本现行有效' : '该底单版本已被改签取代' }}
          </StatusPill></div>
        <p class="audit-statement"><strong>当时底单结论：</strong>{{ version.sheetStatement }}</p>
        <p class="audit-note"><strong>发布说明：</strong>{{ version.note }}</p>
      </div>

      <div class="audit-students">
        <details v-for="grade in [...version.students].sort((a, b) => a.studentNo.localeCompare(b.studentNo))"
          :key="grade.studentId" class="audit-student" :data-testid="'audit-student-' + grade.studentId"
          :open="grade.studentId === 'C01' || grade.studentId === 'C02'">
          <summary>
            <span class="audit-name">{{ grade.studentName }}（{{ grade.studentNo }}）</span>
            <span class="audit-score">{{ grade.totalEarned }}/{{ grade.totalFull }} · 可判 {{ grade.determinateEarned }}/9 · 接缝 {{ grade.seamEarned }}/1</span>
            <span class="audit-attempt">{{ grade.attemptId }}</span>
          </summary>
          <GradeReasons :grade="grade" />
        </details>
      </div>
    </section>

    <div class="audit-side">
      <section class="panel">
        <h2>底单版本 → 关联成绩</h2>
        <label class="field"><span>选择底单版本</span>
          <select v-model="selectedSheetKey" data-testid="sheet-version-select">
            <option v-for="option in sheetOptions" :key="option.key" :value="option.key">{{ option.label }}</option>
          </select>
        </label>
        <ul v-if="versionsOfSheet.length" class="linked-versions">
          <li v-for="item in versionsOfSheet" :key="item.id" data-testid="linked-version">
            <strong>{{ item.id }}</strong>
            <small>{{ rowTime(item.publishedAt) }} · {{ item.publishedBy }} · 触发：{{ item.trigger }}</small>
            <p>{{ item.note }}</p>
          </li>
        </ul>
        <p v-else class="empty-inline">该底单版本尚未用于发布成绩版本。改签后在「批卷与交卷」选择它重评发布，即可在此追溯。</p>
      </section>

      <section class="panel guarantee-panel">
        <h2>三条连续性保证</h2>
        <ol class="guarantee-list">
          <li><strong>同一版成绩：</strong>每次发布生成不可变版本并切换全班指针；重评草稿单独持久化，中断刷新后恢复草稿，全班仍看原当前版。</li>
          <li><strong>重试不重复计分：</strong>稳定卷号 + 交卷幂等键；同键重放返回原回执，同卷多次交卷只取最新一次计入，成绩表始终一人一行。</li>
          <li><strong>改签可查旧理由：</strong>底单只追加新版本；每个成绩版本固化底单版本、采用交卷与十题理由，改签后仍可逐人查回上次给分依据。</li>
        </ol>
        <div class="reset-row">
          <AppButton :class="confirmReset ? 'primary' : 'secondary'" @click="resetDemo" data-testid="reset-demo">
            {{ confirmReset ? '再次点击确认恢复初始样例' : '重置本机演示数据' }}
          </AppButton>
          <p v-if="resetMsg" class="reset-msg" role="status">{{ resetMsg }}</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.audit-grid { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(300px, .85fr); gap: 20px; align-items: start; }
.audit-select { margin-bottom: 14px; }
.audit-basis { border: 1px solid var(--line); background: var(--panel-strong); padding: 14px 17px; display: grid; gap: 8px; margin-bottom: 16px; }
.audit-basis-line { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 14px; }
.audit-basis-line > span:first-child { color: var(--muted); min-width: 64px; font-size: 13px; }
.audit-basis-line strong { font-family: var(--code); }
.audit-statement, .audit-note { margin: 0; font-size: 13.5px; color: var(--fg); }
.audit-students { display: grid; gap: 10px; }
.audit-student { border: 1px solid var(--line); background: var(--bg); }
.audit-student summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 16px; }
.audit-student summary::-webkit-details-marker { display: none; }
.audit-student summary::before { content: '▸'; color: var(--accent); font-size: 12px; }
.audit-student[open] summary::before { content: '▾'; }
.audit-name { font-weight: 600; font-size: 15px; }
.audit-score { font-family: var(--code); font-size: 13.5px; color: var(--accent); font-weight: 600; }
.audit-attempt { margin-left: auto; font-family: var(--code); font-size: 11.5px; color: var(--muted); }
.audit-student :deep(.grade-reasons) { border-top: 1px solid var(--line); }
.audit-side { display: grid; gap: 20px; }
.linked-versions { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 10px; }
.linked-versions li { border: 1px solid var(--line); background: var(--bg); padding: 11px 14px; display: grid; gap: 4px; }
.linked-versions strong { font-family: var(--code); color: var(--accent); }
.linked-versions small { color: var(--muted); }
.linked-versions p { margin: 2px 0 0; font-size: 13px; }
.empty-inline { font-size: 13px; margin: 10px 0 0; }
.guarantee-list { margin: 0; padding-left: 20px; display: grid; gap: 10px; color: var(--muted); font-size: 13.5px; }
.guarantee-list strong { color: var(--fg); }
.reset-row { margin-top: 16px; display: grid; gap: 8px; }
.reset-msg { margin: 0; font-size: 13px; color: var(--good); }
@media (max-width: 980px) { .audit-grid { grid-template-columns: minmax(0,1fr); } }
</style>
