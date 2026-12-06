import {
  createScoreVersion,
  currentEffectiveSheet,
  SHEET_ID,
  TEACHER_NAME,
} from '../domain/grading'
import type {
  GradingState,
  PaperAttempt,
  ReevalDraft,
  ReviewSheetVersion,
  VersionTrigger,
} from '../domain/grading'
import { freshGradingState, readGradingState, writeGradingState } from './gradingStorage'

export interface SubmitPaperInput {
  studentId: string
  kind: PaperAttempt['kind']
  idempotencyKey: string
  answers: Record<string, string>
  note?: string
}

export interface SubmitPaperResult {
  error?: string
  duplicated?: boolean
  attempt?: PaperAttempt
  message: string
}

export interface PublishResult {
  error?: string
  versionId?: string
}

export interface AmendSheetInput {
  rangeMin: number
  rangeMax: number
  statement: string
  changeNote: string
  signer: string
}

function nowIso() {
  return new Date().toISOString()
}

function newId(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
}

/**
 * 判片重评工作区：
 * - 状态整包持久化，刷新/中断恢复后仍是同一批已发布成绩版本；
 * - 交卷以幂等键去重、以稳定卷号归并，重试绝不重复计分；
 * - 底单改签只追加版本，成绩版本快照底单版本与逐题理由。
 */
export function createGradingWorkspace() {
  let current: GradingState = readGradingState() ?? freshGradingState()
  const observers = new Set<() => void>()

  function commit(next: GradingState): string {
    const error = writeGradingState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },

    /** 开始一轮重评草稿；草稿不影响全班当前可见版本 */
    startDraft(sheetVersion?: number): string {
      if (current.draft) return '已有进行中的重评草稿，请先发布或放弃。'
      const currentVersion = current.versions.find(v => v.id === current.currentVersionId)
      if (!currentVersion) return '当前没有已发布成绩版本，无法建立重评草稿。'
      const sheet = currentEffectiveSheet(current)
      const draft: ReevalDraft = {
        draftId: newId('DRF'),
        startedAt: nowIso(),
        updatedAt: nowIso(),
        basedOnVersionId: currentVersion.id,
        sheetId: sheet.sheetId,
        sheetVersion: sheetVersion ?? sheet.version,
        policy: 'range-credit',
        note: '',
      }
      return commit({ ...current, draft })
    },

    updateDraft(patch: Partial<Pick<ReevalDraft, 'sheetVersion' | 'note'>>): string {
      if (!current.draft) return '重评草稿不存在。'
      const draft: ReevalDraft = { ...current.draft, ...patch, updatedAt: nowIso() }
      const sheet = current.sheets.find(s => s.sheetId === draft.sheetId && s.version === draft.sheetVersion)
      if (!sheet) return '所选底单版本不存在。'
      return commit({ ...current, draft })
    },

    discardDraft(): string {
      if (!current.draft) return ''
      return commit({ ...current, draft: null })
    },

    /** 登记一次交卷；同幂等键重放返回原回执，同卷重试只更新评分取用的最新交卷 */
    submitPaper(input: SubmitPaperInput): SubmitPaperResult {
      const key = input.idempotencyKey.trim()
      if (!key) return { message: '', error: '请填写交卷幂等键（用于防止重复交卷计分）。' }
      const student = current.students.find(s => s.id === input.studentId)
      if (!student) return { message: '', error: '请选择在册学生。' }
      if (!Object.values(input.answers).some(value => String(value ?? '').trim() !== '')) {
        return { message: '', error: '答卷不能为空。' }
      }

      const existingByKey = current.attempts.find(attempt => attempt.idempotencyKey === key)
      const receipt = current.receipts[key]
      const existing = existingByKey ?? (receipt ? current.attempts.find(a => a.attemptId === receipt.attemptId) : undefined)
      if (existing) {
        return {
          duplicated: true,
          attempt: existing,
          message: `同一交卷键已登记（${existing.attemptId}），本次为重放/重试投递，不重复计分。`,
        }
      }

      const paperId = `P-${student.id}`
      const paperCountBefore = current.attempts.filter(a => a.paperId === paperId).length
      const attempt: PaperAttempt = {
        attemptId: newId('ATT'),
        paperId,
        studentId: student.id,
        kind: input.kind,
        idempotencyKey: key,
        submittedAt: nowIso(),
        answers: { ...input.answers },
        note: input.note?.trim() || undefined,
      }
      const error = commit({
        ...current,
        attempts: [...current.attempts, attempt],
        receipts: { ...current.receipts, [key]: { attemptId: attempt.attemptId, at: attempt.submittedAt } },
      })
      if (error) return { message: '', error }
      return {
        attempt,
        message: `已登记${input.kind === 'retry' ? '旧卷重试' : '交卷'} ${attempt.attemptId}（卷号 ${paperId}，该卷累计 ${paperCountBefore + 1} 次交卷）；成绩按同一卷号取最新一次，不会重复计分。`,
      }
    },

    /** 发布草稿对应的新成绩版本：整包追加版本并切换全班指针（原子提交） */
    publishDraft(publishedBy = TEACHER_NAME, trigger: VersionTrigger = 'reeval'): PublishResult {
      const draft = current.draft
      if (!draft) return { error: '没有进行中的重评草稿。' }
      const sheet = current.sheets.find(s => s.sheetId === draft.sheetId && s.version === draft.sheetVersion)
      if (!sheet) return { error: '草稿引用的底单版本不存在。' }
      const seq = current.versions.reduce((max, v) => Math.max(max, v.seq), 0) + 1
      const versionId = `GRD-V${seq}`
      const note = draft.note.trim() || (
        sheet.version === currentEffectiveSheet(current).version
          ? '按当前已签底单重新评阅并发布。'
          : `依据改签后的 ${sheet.code} v${sheet.version} 重新评阅并发布；历史版本与上次给分理由保留可查。`
      )
      try {
        const version = createScoreVersion(current, {
          id: versionId,
          seq,
          publishedAt: nowIso(),
          publishedBy,
          trigger,
          note,
          sheetId: draft.sheetId,
          sheetVersion: draft.sheetVersion,
        })
        const error = commit({ ...current, versions: [...current.versions, version], currentVersionId: versionId, draft: null })
        if (error) return { error }
        return { versionId }
      } catch (err) {
        return { error: err instanceof Error ? err.message : '发布失败，请检查底单与答卷。' }
      }
    },

    /** 底单改签：追加新版本并把旧版本标记为已取代；旧成绩版本的理由原样保留 */
    amendSheet(input: AmendSheetInput): string {
      const min = Math.floor(Number(input.rangeMin))
      const max = Math.floor(Number(input.rangeMax))
      if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max > 99 || min > max) {
        return '槽位范围无效：请填写 1–99 的整数，且下限不大于上限。'
      }
      const statement = input.statement.trim()
      const changeNote = input.changeNote.trim()
      if (!statement) return '请填写改签后对接缝槽位的复核结论。'
      if (!changeNote) return '请填写改签说明（依据的新照片/复核过程），以便追溯。'
      const signer = input.signer.trim() || '复核员·林澈'

      const sameSheet = current.sheets.filter(sheet => sheet.sheetId === SHEET_ID)
      const nextVersion = sameSheet.reduce((max, sheet) => Math.max(max, sheet.version), 0) + 1
      const amended: ReviewSheetVersion = {
        sheetId: SHEET_ID,
        version: nextVersion,
        code: '齿孔复核单 FK-60-JC-01',
        signedAt: nowIso(),
        signer,
        status: 'effective',
        seam: { range: { min, max }, statement },
        changeNote,
        parentVersion: nextVersion - 1,
        attachment: '改签依据：新复核照片与相位复算记录（页面登记）',
      }
      const sheets = current.sheets.map(sheet =>
        sheet.sheetId === SHEET_ID && sheet.status === 'effective' ? { ...sheet, status: 'superseded' as const } : sheet,
      )
      return commit({ ...current, sheets: [...sheets, amended] })
    },

    /** 恢复首次打开时的演示样例（会清除本机重评状态） */
    resetDemo(): string {
      return commit(freshGradingState())
    },
  }
}

export const gradingWorkspace = createGradingWorkspace()
