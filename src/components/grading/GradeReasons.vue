<script setup lang="ts">
import { computed } from 'vue'
import { useGrading } from '../../gradingStore'
import { rowTime } from '../../core/workspace'
import type { StudentGrade, GradeVerdict } from '../../domain/grading'

const props = defineProps<{ grade: StudentGrade }>()
const g = useGrading()

const attempts = computed(() =>
  g.state.attempts
    .filter(attempt => attempt.paperId === props.grade.paperId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
)

const verdictLabel: Record<GradeVerdict, string> = {
  correct: '答对',
  wrong: '答错',
  blank: '未答',
  'range-accepted': '范围认分',
  'out-of-range': '超出范围',
}
</script>

<template>
  <div class="grade-reasons" data-testid="grade-reasons">
    <div class="reason-head">
      <strong>{{ grade.studentName }}（{{ grade.studentNo }}）</strong>
      <span>重评 <b class="mono">{{ grade.totalEarned }}/{{ grade.totalFull }}</b> · 可判准
        <b class="mono">{{ grade.determinateEarned }}/{{ grade.determinateFull }}</b> · 接缝范围分
        <b class="mono">{{ grade.seamEarned }}/{{ grade.seamFull }}</b>
      </span>
    </div>
    <p class="attempt-line">
      采用交卷 <code>{{ grade.attemptId }}</code>（{{ grade.attemptKind === 'retry' ? '旧卷重试' : '首次交卷' }}，卷号
      <code>{{ grade.paperId }}</code>）；该卷共 {{ grade.attemptCount }} 次交卷记录，评分只取最新一次，不重复计分。
      <span v-if="attempts.length > 1" class="attempt-history">
        历次：<span v-for="(attempt, index) in attempts" :key="attempt.attemptId">
          <code>{{ attempt.attemptId }}</code>（{{ rowTime(attempt.submittedAt) }}{{ index === 0 ? '·采用' : '·未累加' }}）{{ index < attempts.length - 1 ? '；' : '' }}
        </span>
      </span>
    </p>
    <ol class="reason-list">
      <li v-for="item in grade.items" :key="item.questionId" :class="['reason-item', 'tone-' + item.verdict]">
        <div class="reason-q">
          <span class="q-no">Q{{ String(item.questionNo).padStart(2, '0') }}</span>
          <span class="q-title">{{ item.title }}</span>
          <StatusPill :tone="item.earned === 1 ? 'good' : item.verdict === 'blank' ? 'neutral' : 'warn'">
            {{ verdictLabel[item.verdict] }} · {{ item.earned }}/{{ item.fullMark }}
          </StatusPill>
        </div>
        <p class="reason-text">{{ item.reason }}</p>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.grade-reasons { display: grid; gap: 12px; padding: 18px 20px; background: var(--bg); border-inline-start: 3px solid var(--accent); }
.reason-head { display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: baseline; font-size: 15px; }
.reason-head .mono, .attempt-line code, .reason-q .q-no { font-family: var(--code); }
.attempt-line { margin: 0; font-size: 13px; }
.attempt-history { display: inline; }
.reason-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.reason-item { border: 1px solid var(--line); background: var(--panel); padding: 10px 13px; display: grid; gap: 5px; }
.reason-item.tone-range-accepted { border-inline-start: 3px solid var(--good); }
.reason-item.tone-correct { border-inline-start: 3px solid var(--good); }
.reason-item.tone-wrong, .reason-item.tone-out-of-range { border-inline-start: 3px solid var(--warn); }
.reason-item.tone-blank { border-inline-start: 3px solid var(--line); }
.reason-q { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.q-no { font-size: 12px; color: var(--accent); font-weight: 600; }
.q-title { font-weight: 600; font-size: 14px; flex: 1; min-width: 220px; }
.reason-text { margin: 0; font-size: 13px; line-height: 1.6; color: var(--fg); }
</style>
