<script setup lang="ts">
import { computed, ref } from 'vue'
import SectionHead from '../components/SectionHead.vue'
import ScoreBoard from '../components/grading/ScoreBoard.vue'
import ReevalDesk from '../components/grading/ReevalDesk.vue'
import SheetPanel from '../components/grading/SheetPanel.vue'
import AuditTrail from '../components/grading/AuditTrail.vue'
import { useGrading } from '../gradingStore'
import { rowTime } from '../core/workspace'

type TabKey = 'board' | 'desk' | 'sheets' | 'audit'
const tab = ref<TabKey>('board')
const g = useGrading()

const tabs: { key: TabKey; label: string; testid: string }[] = [
  { key: 'board', label: '全班成绩', testid: 'tab-board' },
  { key: 'desk', label: '批卷与交卷', testid: 'tab-desk' },
  { key: 'sheets', label: '底单改签', testid: 'tab-sheets' },
  { key: 'audit', label: '留痕审计', testid: 'tab-audit' },
]

const draft = computed(() => g.state.draft)
const currentVersion = computed(() => g.state.versions.find(v => v.id === g.state.currentVersionId))
function onPublished() {
  tab.value = 'board'
}
</script>

<template>
  <main class="grading-page">
    <SectionHead title="判片重评"
      hint="以已签齿孔复核单为底单，按「认准范围留分」重评整班判片卷；成绩按版本发布，中断恢复同版可见，旧卷重试不重复计分，底单改签可查回上次理由。">
      <div class="head-version" data-testid="page-current-version">
        <StatusPill tone="good">全班当前版 {{ currentVersion?.id }}</StatusPill>
      </div>
    </SectionHead>

    <div v-if="draft" class="resume-banner" role="status" data-testid="resume-banner">
      <span class="resume-dot" aria-hidden="true"></span>
      <div class="resume-text">
        <strong>检测到未完成的重评草稿（{{ draft.draftId }}）</strong>
        <span>草稿更新于 {{ rowTime(draft.updatedAt) }}；恢复后全班仍查看同一版成绩
          <strong>{{ draft.basedOnVersionId }}</strong>，草稿不会改动已发布成绩。</span>
      </div>
      <AppButton class="small-button" primary @click="tab = 'desk'" data-testid="resume-draft">继续重评</AppButton>
    </div>

    <nav class="grading-tabs" role="tablist" aria-label="判片重评工作区" data-testid="grading-tabs">
      <button v-for="item in tabs" :key="item.key" type="button" role="tab" :id="'tab-' + item.key"
        :aria-selected="tab === item.key" :aria-controls="'panel-' + item.key"
        :class="{ active: tab === item.key }" :data-testid="item.testid" @click="tab = item.key">
        {{ item.label }}
        <span v-if="item.key === 'board'" class="tab-badge">{{ g.state.versions.length }}</span>
        <span v-if="item.key === 'audit'" class="tab-badge">{{ g.state.versions.length }}</span>
        <span v-if="item.key === 'sheets'" class="tab-badge">{{ g.state.sheets.length }}</span>
        <span v-if="item.key === 'desk' && draft" class="tab-dot" aria-label="有草稿"></span>
      </button>
    </nav>

    <div :id="'panel-board'" role="tabpanel" aria-labelledby="tab-board" v-if="tab === 'board'">
      <ScoreBoard />
    </div>
    <div :id="'panel-desk'" role="tabpanel" aria-labelledby="tab-desk" v-else-if="tab === 'desk'">
      <ReevalDesk @published="onPublished" />
    </div>
    <div :id="'panel-sheets'" role="tabpanel" aria-labelledby="tab-sheets" v-else-if="tab === 'sheets'">
      <SheetPanel />
    </div>
    <div :id="'panel-audit'" role="tabpanel" aria-labelledby="tab-audit" v-else>
      <AuditTrail />
    </div>

    <footer class="grading-foot">
      数据保存在当前浏览器站点存储（{{ g.state.classLabel }} · {{ g.state.examTitle }}）；
      清理浏览器数据前请先导出成绩与留痕 JSON。
    </footer>
  </main>
</template>

<style scoped>
.head-version { display: flex; align-items: center; }
.grading-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); margin-bottom: 22px; flex-wrap: wrap; }
.grading-tabs button { position: relative; min-height: 44px; padding: 0 20px; background: transparent; border: 0; border-bottom: 2px solid transparent; color: var(--muted); font-size: 15px; font-weight: 600; display: inline-flex; align-items: center; gap: 8px; }
.grading-tabs button.active { color: var(--fg); border-bottom-color: var(--accent); }
.tab-badge { font-family: var(--code); font-size: 11px; background: var(--panel-strong); border: 1px solid var(--line); border-radius: 10px; padding: 1px 7px; color: var(--muted); }
.tab-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--warn); display: inline-block; }
.resume-banner { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; border: 1px solid var(--warn); background: color-mix(in oklch, var(--warn) 9%, var(--panel)); padding: 13px 18px; margin-bottom: 18px; }
.resume-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--warn); flex: none; }
.resume-text { display: grid; gap: 2px; flex: 1; min-width: 260px; font-size: 13.5px; }
.resume-text span { color: var(--muted); }
.grading-foot { margin-top: 26px; padding-top: 16px; border-top: 1px solid var(--line); font-size: 12.5px; color: var(--muted); }
@media (max-width: 720px) {
  .grading-tabs button { padding: 0 12px; font-size: 14px; }
}
</style>
