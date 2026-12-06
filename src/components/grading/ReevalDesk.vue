<script setup lang="ts">
import { computed, ref } from 'vue'
import { useGrading, gradingWorkspace } from '../../gradingStore'
import { useWorkspace } from '../../store'
import { rowTime } from '../../core/workspace'
import { computeStudentGrades, currentEffectiveSheet } from '../../domain/grading'
import SubmissionPanel from './SubmissionPanel.vue'

const emit = defineEmits<{ published: [versionId: string] }>()

const g = useGrading()
const app = useWorkspace()
const isTeacher = computed(() => app.state.role === 'teacher')
const canStart = computed(() => app.state.role !== 'reader')

const actionError = ref('')
const actionOk = ref('')
const confirming = ref(false)
const publishedId = ref('')

const currentVersion = computed(() => g.state.versions.find(v => v.id === g.state.currentVersionId)!)
const draft = computed(() => g.state.draft)
const draftSheets = computed(() =>
  g.state.sheets.filter(s => s.sheetId === currentVersion.value.sheetId).sort((a, b) => b.version - a.version),
)
const draftSheet = computed(() => {
  const d = draft.value
  if (!d) return undefined
  return g.state.sheets.find(s => s.sheetId === d.sheetId && s.version === d.sheetVersion)
})
const previewGrades = computed(() => {
  if (!draft.value || !draftSheet.value) return []
  return computeStudentGrades(g.state, draftSheet.value)
})

function start() {
  actionError.value = gradingWorkspace.startDraft()
  actionOk.value = ''
  confirming.value = false
}
function updateSheet(event: Event) {
  const version = Number((event.target as HTMLSelectElement).value)
  actionError.value = gradingWorkspace.updateDraft({ sheetVersion: version })
}
function updateNote(event: Event) {
  gradingWorkspace.updateDraft({ note: (event.target as HTMLTextAreaElement).value })
}
function discard() {
  actionError.value = gradingWorkspace.discardDraft()
  actionOk.value = ''
  confirming.value = false
}
function publish() {
  if (!isTeacher.value) {
    actionError.value = '发布全班成绩需要「教师」身份，请在右上角演示身份中切换。'
    return
  }
  if (!confirming.value) {
    confirming.value = true
    actionError.value = ''
    return
  }
  const result = gradingWorkspace.publishDraft('教师·周砚', 'reeval')
  confirming.value = false
  if (result.error) {
    actionError.value = result.error
    return
  }
  publishedId.value = result.versionId ?? ''
  actionOk.value = `已发布 ${result.versionId}：全班当前版本已切换；旧版本与给分理由保留可查。`
  emit('published', result.versionId ?? '')
}
</script>

<template>
  <div class="desk-grid">
    <section class="panel reeval-panel" data-testid="reeval-desk">
      <h2>重评工作流</h2>
      <p class="desk-intro">
        以已签齿孔复核单为底单重新演算整班。开始重评只会生成<strong>草稿</strong>：中断、刷新或切换页面后草稿仍在，
        全班看到的始终是已发布的同一版成绩；确认无误后由教师发布为不可变的新版本。
      </p>

      <div class="current-basis">
        <span class="metric-label">全班当前可见版本</span>
        <strong data-testid="desk-current-version">{{ currentVersion.id }}</strong>
        <small>{{ rowTime(currentVersion.publishedAt) }} · 依据 {{ currentVersion.sheetCode }} v{{ currentVersion.sheetVersion }}</small>
      </div>

      <div v-if="!draft" class="draft-idle">
        <p>当前没有进行中的重评草稿。可先在下方登记/重试交卷，再开始重评；也可直接按现行底单重算。</p>
        <div class="actions">
          <AppButton primary :disabled="!canStart" data-testid="start-draft" @click="start">开始新一轮重评</AppButton>
          <span v-if="!canStart" class="feedback-inline">访客仅可查看，不能发起重评。</span>
        </div>
        <p v-if="actionError" class="feedback" role="alert">{{ actionError }}</p>
      </div>

      <div v-else class="draft-active" data-testid="draft-active">
        <div class="draft-banner">
          <StatusPill tone="warn">草稿进行中 · 未发布</StatusPill>
          <span>基于 <strong>{{ draft.basedOnVersionId }}</strong>；中断恢复后全班仍看该版。</span>
          <small>草稿开始 {{ rowTime(draft.startedAt) }} · 更新 {{ rowTime(draft.updatedAt) }}</small>
        </div>

        <label class="field"><span>本次采用的底单版本 <small>改签后可选择新版本；历史版本理由不受影响</small></span>
          <select :value="draft.sheetVersion" data-testid="draft-sheet-select" @change="updateSheet">
            <option v-for="sheet in draftSheets" :key="sheet.version" :value="sheet.version">
              {{ sheet.code }} v{{ sheet.version }}（{{ sheet.status === 'effective' ? '现行有效' : '已取代' }}）·
              接缝 {{ sheet.seam.range.min === sheet.seam.range.max ? `第 ${sheet.seam.range.min} 槽` : `第 ${sheet.seam.range.min}–${sheet.seam.range.max} 槽` }} ·
              {{ rowTime(sheet.signedAt) }}
            </option>
          </select>
        </label>

        <div v-if="draftSheet" class="draft-sheet-statement">
          <strong>底单结论：</strong>{{ draftSheet.seam.statement }}
        </div>

        <label class="field"><span>发布说明（写入版本留痕）</span>
          <textarea rows="2" :value="draft.note" placeholder="例如：纳入戊同学旧卷重试；按改签后 v2 范围重新给分。" @input="updateNote" /></label>

        <div class="preview-block">
          <h3>草稿预览（仅教师可见，未发布）</h3>
          <div class="table-scroll">
            <table class="preview-table">
              <thead><tr><th>姓名</th><th>接缝作答</th><th>可判准/9</th><th>范围分/1</th><th>重评总分/10</th><th>9题名次</th></tr></thead>
              <tbody>
                <tr v-for="grade in previewGrades" :key="grade.studentId">
                  <th scope="row">{{ grade.studentName }}</th>
                  <td>{{ grade.items.find(i => !i.determinate)?.given }}</td>
                  <td class="mono">{{ grade.determinateEarned }}/9</td>
                  <td class="mono">{{ grade.seamEarned }}/1</td>
                  <td><strong class="mono">{{ grade.totalEarned }}/10</strong></td>
                  <td class="mono">{{ grade.rankByDeterminate }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="actions action-row">
          <AppButton primary :disabled="!isTeacher" data-testid="publish-version" @click="publish">
            {{ confirming ? '再次点击确认发布（不可变新版本）' : '发布为新成绩版本' }}
          </AppButton>
          <AppButton @click="discard">放弃草稿</AppButton>
          <span v-if="!isTeacher" class="feedback-inline">发布需「教师」身份（右上角切换）。</span>
        </div>
        <p v-if="actionError" class="feedback" role="alert" data-testid="desk-error">{{ actionError }}</p>
        <p v-if="actionOk" class="publish-ok" role="status" data-testid="publish-ok">{{ actionOk }}<RouterLink class="app-link" to="/grading">前往成绩榜查看 →</RouterLink></p>
      </div>
    </section>

    <SubmissionPanel />
  </div>
</template>

<style scoped>
.desk-grid { display: grid; gap: 20px; }
.desk-intro { margin-bottom: 16px; }
.current-basis { display: grid; gap: 3px; border: 1px solid var(--line); background: var(--panel-strong); padding: 13px 16px; margin-bottom: 16px; }
.current-basis .metric-label { font-size: 12px; color: var(--muted); }
.current-basis strong { font-family: var(--code); font-size: 18px; color: var(--accent); }
.current-basis small { color: var(--muted); }
.draft-idle p { font-size: 14px; }
.feedback-inline { font-size: 13px; color: var(--warn); }
.draft-active { display: grid; gap: 14px; }
.draft-banner { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border: 1px solid var(--warn); background: color-mix(in oklch, var(--warn) 9%, var(--panel)); padding: 11px 15px; font-size: 14px; }
.draft-banner small { color: var(--muted); width: 100%; }
.draft-sheet-statement { font-size: 13.5px; background: var(--bg); border: 1px solid var(--line); padding: 11px 14px; }
.preview-block h3 { margin-bottom: 8px; font-size: 15px; }
.preview-table { font-size: 13px; }
.preview-table th, .preview-table td { padding: 8px 12px; }
.publish-ok { margin: 0; color: var(--good); font-size: 14px; display: grid; gap: 6px; }
</style>
