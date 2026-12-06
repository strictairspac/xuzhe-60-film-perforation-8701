<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useGrading, gradingWorkspace } from '../../gradingStore'
import { useWorkspace } from '../../store'
import { rowTime } from '../../core/workspace'
import { currentEffectiveSheet, REVIEWER_NAME } from '../../domain/grading'

const g = useGrading()
const app = useWorkspace()
const canAmend = computed(() => app.state.role === 'reviewer' || app.state.role === 'teacher')

const sheets = computed(() => g.state.sheets.slice().sort((a, b) => b.version - a.version))
const effective = computed(() => currentEffectiveSheet(g.state))

const form = reactive({
  rangeMin: effective.value.seam.range.min,
  rangeMax: effective.value.seam.range.max,
  statement: effective.value.seam.statement,
  changeNote: '',
  signer: REVIEWER_NAME,
})
const error = ref('')
const ok = ref('')

function amend() {
  error.value = gradingWorkspace.amendSheet({ ...form })
  if (error.value) {
    ok.value = ''
    return
  }
  ok.value = `底单已改签并追加为 v${g.state.sheets.reduce((max, s) => Math.max(max, s.version), 0)}；旧版本与依据它发布的成绩版本、逐题理由均保留。请到「批卷与交卷」选择新版本重评并发布。`
  form.changeNote = ''
}
</script>

<template>
  <div class="sheet-grid">
    <section class="panel sheet-timeline" data-testid="sheet-panel">
      <h2>已签齿孔复核单（底单版本链）</h2>
      <p class="sheet-intro">底单是全班给分的唯一依据。改签不覆盖旧单：每次改签追加新版本，旧版标记「已被取代」；任何历史成绩版本都快照了它所用的底单版本与逐题理由。</p>
      <ol class="sheet-list">
        <li v-for="sheet in sheets" :key="`${sheet.sheetId}-${sheet.version}`" :class="['sheet-card', sheet.status]">
          <div class="sheet-card-head">
            <strong class="sheet-code">{{ sheet.code }}</strong>
            <StatusPill :tone="sheet.status === 'effective' ? 'good' : 'neutral'">
              v{{ sheet.version }} · {{ sheet.status === 'effective' ? '现行有效（已签）' : '已被改签取代' }}
            </StatusPill>
          </div>
          <div class="sheet-meta">{{ rowTime(sheet.signedAt) }} · 签发人 {{ sheet.signer }}</div>
          <div class="sheet-range" data-testid="sheet-range">
            接缝缺孔范围：<b>{{ sheet.seam.range.min === sheet.seam.range.max ? `第 ${sheet.seam.range.min} 槽` : `第 ${sheet.seam.range.min}–${sheet.seam.range.max} 槽` }}</b>
          </div>
          <p class="sheet-statement">{{ sheet.seam.statement }}</p>
          <p v-if="sheet.changeNote" class="sheet-change"><strong>改签说明：</strong>{{ sheet.changeNote }}</p>
          <p v-if="sheet.parentVersion" class="sheet-parent">承接 v{{ sheet.parentVersion }} 改签；归档材料：{{ sheet.attachment }}</p>
          <p v-else class="sheet-parent">归档材料：{{ sheet.attachment }}</p>
        </li>
      </ol>
    </section>

    <section class="panel amend-panel" data-testid="amend-panel">
      <h2>改签底单</h2>
      <p>实物复核若把接缝槽位进一步收窄或更正，在此登记改签。改签后旧版给分理由仍可在「留痕审计」查回。</p>
      <form class="form-grid" novalidate @submit.prevent="amend">
        <div class="form-grid compact">
          <label class="field"><span>范围下限槽号</span><input v-model.number="form.rangeMin" type="number" min="1" max="99" step="1" data-testid="amend-min" :disabled="!canAmend" /></label>
          <label class="field"><span>范围上限槽号</span><input v-model.number="form.rangeMax" type="number" min="1" max="99" step="1" data-testid="amend-max" :disabled="!canAmend" /></label>
        </div>
        <label class="field"><span>改签后的复核结论</span>
          <textarea v-model="form.statement" rows="3" :disabled="!canAmend" data-testid="amend-statement" /></label>
        <label class="field"><span>改签说明（依据与过程，必填）</span>
          <textarea v-model="form.changeNote" rows="3" :disabled="!canAmend" placeholder="例如：重新比对 JC-04/JC-05 照片，确认第 4 槽孔心完好、补片遮挡的是第 5 槽。" data-testid="amend-note" /></label>
        <label class="field"><span>改签签署人</span><input v-model="form.signer" :disabled="!canAmend" /></label>
        <div class="actions">
          <AppButton primary type="submit" :disabled="!canAmend" data-testid="amend-submit">签署并追加底单版本</AppButton>
        </div>
        <p v-if="error" class="feedback" role="alert" data-testid="amend-error">{{ error }}</p>
        <p v-if="ok" class="amend-ok" role="status" data-testid="amend-ok">{{ ok }}</p>
        <p v-if="!canAmend" class="feedback">改签底单需复核员或教师身份，请在右上角切换演示身份。</p>
      </form>
    </section>
  </div>
</template>

<style scoped>
.sheet-grid { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(300px, .9fr); gap: 20px; align-items: start; }
.sheet-intro { font-size: 14px; }
.sheet-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 14px; }
.sheet-card { border: 1px solid var(--line); background: var(--bg); padding: 16px 18px; display: grid; gap: 7px; }
.sheet-card.superseded { opacity: .78; background: var(--panel-strong); }
.sheet-card-head { display: flex; justify-content: space-between; gap: 10px; align-items: center; flex-wrap: wrap; }
.sheet-code { font-size: 16px; }
.sheet-meta { font-size: 12.5px; color: var(--muted); }
.sheet-range { font-size: 15px; }
.sheet-range b { font-family: var(--code); color: var(--accent); font-size: 17px; }
.sheet-statement { margin: 0; font-size: 13.5px; color: var(--fg); }
.sheet-change { margin: 0; font-size: 13px; padding: 9px 12px; background: color-mix(in oklch, var(--warn) 9%, var(--panel)); border-left: 3px solid var(--warn); }
.sheet-parent { margin: 0; font-size: 12px; color: var(--muted); }
.amend-panel form { margin-top: 6px; }
.amend-ok { margin: 0; color: var(--good); font-size: 13.5px; padding: 10px 13px; border: 1px solid var(--good); background: color-mix(in oklch, var(--good) 8%, var(--panel)); }
@media (max-width: 980px) { .sheet-grid { grid-template-columns: minmax(0,1fr); } }
</style>
