<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGrading, gradingWorkspace } from '../../gradingStore'
import { useWorkspace } from '../../store'
import { rowTime } from '../../core/workspace'
import { gradingQuestions } from '../../domain/grading'
import type { PaperAttempt } from '../../domain/grading'

const g = useGrading()
const app = useWorkspace()
const canSubmit = computed(() => app.state.role === 'operator' || app.state.role === 'teacher')

const studentId = ref(g.state.students[4]?.id ?? g.state.students[0].id)
const kind = ref<PaperAttempt['kind']>('retry')
const idempotencyKey = ref(crypto.randomUUID())
const note = ref('')
const answers = ref<Record<string, string>>({})
const message = ref('')
const messageTone = ref<'good' | 'warn' | 'error'>('good')
const lastKey = ref('')

const selectedStudent = computed(() => g.state.students.find(s => s.id === studentId.value)!)
const paperId = computed(() => `P-${studentId.value}`)
const studentAttempts = computed(() =>
  g.state.attempts.filter(a => a.paperId === paperId.value).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
)
const latestAnswers = computed(() => studentAttempts.value[0]?.answers ?? {})

function refillFromLatest() {
  answers.value = Object.fromEntries(gradingQuestions.map(q => [q.id, latestAnswers.value[q.id] ?? '']))
  kind.value = studentAttempts.value.length > 0 ? 'retry' : 'original'
}

watch(studentId, refillFromLatest, { immediate: true })

const logRows = computed(() => [...g.state.attempts].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).slice(0, 12))

function setMessage(text: string, tone: 'good' | 'warn' | 'error' = 'good') {
  message.value = text
  messageTone.value = tone
}

function submit(useSameKey = false) {
  if (!canSubmit.value) {
    setMessage('当前身份仅可查看；请切换到录入员或教师后登记交卷。', 'error')
    return
  }
  const key = useSameKey ? lastKey.value || idempotencyKey.value : idempotencyKey.value.trim()
  if (!useSameKey) lastKey.value = idempotencyKey.value.trim()
  const result = gradingWorkspace.submitPaper({
    studentId: studentId.value,
    kind: kind.value,
    idempotencyKey: key,
    answers: { ...answers.value },
    note: note.value,
  })
  if (result.error) {
    setMessage(result.error, 'error')
    return
  }
  setMessage(result.message, result.duplicated ? 'warn' : 'good')
  if (!result.duplicated && !useSameKey) {
    // 成功登记后换新键，便于下一份卷；“同键重放”仍可用上一次的键
    idempotencyKey.value = crypto.randomUUID()
  }
}

function newKey() {
  idempotencyKey.value = crypto.randomUUID()
  message.value = ''
}
</script>

<template>
  <section class="panel submission-panel" data-testid="submission-panel">
    <div class="panel-title-row">
      <div><h2>交卷登记 · 旧卷重试</h2><p>同一卷号（如 <code>P-C05</code>）的重试沿用原卷；每个交卷带幂等键，同键重放只返回原回执。成绩按卷号取最新一次交卷，<strong>绝不按交卷次数累加</strong>。</p></div>
    </div>

    <form class="submission-form" novalidate @submit.prevent="submit(false)">
      <div class="form-grid compact">
        <label class="field"><span>学生</span>
          <select v-model="studentId" :disabled="!canSubmit" data-testid="submit-student">
            <option v-for="student in g.state.students" :key="student.id" :value="student.id">{{ student.name }}（{{ student.studentNo }}）</option>
          </select>
        </label>
        <label class="field"><span>交卷类型</span>
          <select v-model="kind" :disabled="!canSubmit">
            <option value="original">首次交卷</option>
            <option value="retry">旧卷重试（同卷号）</option>
          </select>
        </label>
        <label class="field form-wide"><span>交卷幂等键 <small>同一键重复提交视为同一次交卷</small></span>
          <input v-model="idempotencyKey" :disabled="!canSubmit" data-testid="idempotency-key" />
        </label>
      </div>

      <fieldset class="answer-grid" :disabled="!canSubmit">
        <legend>答卷作答（可改后登记重试）</legend>
        <label v-for="question in gradingQuestions" :key="question.id" class="answer-cell">
          <span class="answer-qno">Q{{ String(question.no).padStart(2, '0') }}{{ !question.determinate ? ' · 接缝歧义题' : '' }}</span>
          <input v-model="answers[question.id]" :placeholder="question.type === 'slot' ? '槽号，如 4' : question.type === 'number' ? '数值' : '选项字母'"
            :data-testid="'answer-' + question.id" />
        </label>
      </fieldset>

      <label class="field"><span>交卷备注</span><input v-model="note" :disabled="!canSubmit" placeholder="例如：旧卷取回后复核改答" /></label>

      <div class="actions action-row">
        <AppButton primary type="submit" :disabled="!canSubmit" data-testid="submit-paper">登记交卷</AppButton>
        <AppButton type="button" :disabled="!canSubmit || !lastKey" data-testid="replay-same-key" @click="submit(true)">以同一幂等键再交一次</AppButton>
        <AppButton type="button" :disabled="!canSubmit" @click="newKey">换新幂等键</AppButton>
        <AppButton type="button" :disabled="!canSubmit" @click="refillFromLatest">载入该卷最新作答</AppButton>
      </div>
      <p v-if="message" class="submit-message" :class="'tone-' + messageTone" role="status" data-testid="submit-message">{{ message }}</p>
      <p v-if="!canSubmit" class="feedback">当前为访客身份，交卷登记已锁定；请在右上角切换到录入员或教师。</p>
    </form>

    <div class="submission-log-wrap">
      <h3>交卷流水（append-only，最近 12 条）</h3>
      <div class="table-scroll" data-testid="submission-log">
        <table>
          <thead><tr><th>时间</th><th>学生</th><th>卷号</th><th>类型</th><th>交卷号</th><th>幂等键</th><th>备注</th></tr></thead>
          <tbody>
            <tr v-for="attempt in logRows" :key="attempt.attemptId" :data-testid="'attempt-row-' + attempt.attemptId">
              <td class="mono">{{ rowTime(attempt.submittedAt) }}</td>
              <td>{{ g.state.students.find(s => s.id === attempt.studentId)?.name }}</td>
              <td class="mono">{{ attempt.paperId }}</td>
              <td><StatusPill :tone="attempt.kind === 'retry' ? 'warn' : 'neutral'">{{ attempt.kind === 'retry' ? '旧卷重试' : '首次' }}</StatusPill></td>
              <td class="mono">{{ attempt.attemptId }}</td>
              <td class="mono key-cell">{{ attempt.idempotencyKey }}</td>
              <td>{{ attempt.note || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="table-hint">当前选中学生 {{ selectedStudent.name }} 已有 {{ studentAttempts.length }} 条交卷记录；重评发布时只采用最新一条（{{ studentAttempts[0]?.attemptId ?? '—' }}）。</p>
    </div>
  </section>
</template>

<style scoped>
.panel-title-row h2 { margin-bottom: 4px; }
.submission-form { display: grid; gap: 13px; }
.answer-grid { border: 1px solid var(--line); padding: 12px 14px; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.answer-grid legend { padding: 0 6px; font-size: 13px; font-weight: 600; color: var(--fg); }
.answer-cell { display: grid; gap: 4px; font-size: 12px; color: var(--muted); }
.answer-qno { font-family: var(--code); }
.answer-cell input { min-height: 36px; padding: 6px 9px; font-family: var(--code); }
.submit-message { margin: 0; padding: 10px 14px; font-size: 13.5px; border: 1px solid currentColor; }
.submit-message.tone-good { color: var(--good); background: color-mix(in oklch, var(--good) 8%, var(--panel)); }
.submit-message.tone-warn { color: var(--warn); background: color-mix(in oklch, var(--warn) 8%, var(--panel)); }
.submit-message.tone-error { color: var(--warn); background: color-mix(in oklch, var(--warn) 10%, var(--panel)); }
.submission-log-wrap { margin-top: 22px; display: grid; gap: 8px; }
.key-cell { max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
.table-hint { font-size: 12.5px; margin: 0; }
</style>
