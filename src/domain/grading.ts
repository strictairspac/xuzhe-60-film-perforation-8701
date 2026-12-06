/**
 * 判片卷全班重评领域模型与纯计算规则。
 *
 * 业务背景：老师以已签的《齿孔复核单》为底单重评整班判片卷。
 * 每卷 10 题、每题 1 分；其中第 10 题（接缝题）问缺孔所在槽位，
 * 已签复核单只能把结论锁定在第 4–5 槽（范围结论，非唯一槽号）。
 * 重评采用“认准范围留分”口径：作答落在底单确认范围内即给该题 1 分；
 * 全班名次按其余 9 道可判准题排定，避免无法判准的题左右名次。
 *
 * 成绩版本（ScoreVersion）一经发布即不可变，且快照所依据的底单版本、
 * 交卷记录与逐题理由，用于底单改签后查回上次给分的理由。
 */

export type GradeVerdict =
  | 'correct'        // 可判准题答对
  | 'wrong'           // 可判准题答错
  | 'blank'           // 未作答
  | 'range-accepted'  // 歧义题作答落在已签复核范围
  | 'out-of-range'    // 歧义题作答超出已签复核范围

export type GradingPolicy = 'range-credit'

export interface QuestionOption {
  value: string
  label: string
}

export interface GradingQuestion {
  id: string
  no: number
  title: string
  type: 'choice' | 'number' | 'slot'
  /** 可判准题的标准答案（规范化后的作答 token） */
  key?: string
  unit?: string
  options?: QuestionOption[]
  /** 是否为无法唯一判准的接缝题 */
  determinate: boolean
  /** 歧义题关联的复核单（具体范围以评分时选定的底单版本为准） */
  basisSheetId?: string
  basisHint?: string
}

export interface Student {
  id: string
  studentNo: string
  name: string
}

/** 一次交卷记录（append-only 流水；同一 paperId 的重试不另立试卷） */
export interface PaperAttempt {
  attemptId: string
  /** 稳定卷号：旧卷重试沿用同一 paperId */
  paperId: string
  studentId: string
  kind: 'original' | 'retry'
  /** 客户端生成的幂等键；同键重复交卷只登记一次 */
  idempotencyKey: string
  submittedAt: string
  answers: Record<string, string>
  note?: string
}

export interface SlotRange {
  min: number
  max: number
}

/** 齿孔复核单的一个签发版本；改签只追加新版本，旧版本保留 */
export interface ReviewSheetVersion {
  sheetId: string
  version: number
  code: string
  signedAt: string
  signer: string
  status: 'effective' | 'superseded'
  /** 本版底单对接缝缺孔槽位的结论 */
  seam: { range: SlotRange; statement: string }
  changeNote?: string
  parentVersion?: number
  attachment?: string
}

export interface QuestionGrade {
  questionId: string
  questionNo: number
  title: string
  given: string
  expected: string
  earned: number
  fullMark: number
  verdict: GradeVerdict
  determinate: boolean
  reason: string
}

export interface StudentGrade {
  studentId: string
  studentNo: string
  studentName: string
  paperId: string
  /** 实际计入本次成绩的交卷记录（该卷最新一次被接受的交卷） */
  attemptId: string
  attemptKind: PaperAttempt['kind']
  /** 该卷累计交卷次数（含重试与重复投递以外的真实交卷） */
  attemptCount: number
  answers: Record<string, string>
  items: QuestionGrade[]
  /** 9 道可判准题得分 / 满分 9（名次依据） */
  determinateEarned: number
  determinateFull: number
  /** 接缝歧义题范围分 / 满分 1 */
  seamEarned: number
  seamFull: number
  /** 重评卷面总分 / 满分 10 */
  totalEarned: number
  totalFull: number
  /** 按可判准 9 题的并列名次（竞赛排名 1,1,3…） */
  rankByDeterminate: number
  /** 按重评总分 10 题的并列名次（仅作对照） */
  rankByTotal: number
}

export type VersionTrigger = 'initial' | 'reeval' | 'paper-retry' | 'sheet-amendment'

export interface ScoreVersion {
  id: string
  seq: number
  publishedAt: string
  publishedBy: string
  trigger: VersionTrigger
  note: string
  sheetId: string
  sheetVersion: number
  sheetCode: string
  sheetStatement: string
  policy: GradingPolicy
  students: StudentGrade[]
}

export interface ReevalDraft {
  draftId: string
  startedAt: string
  updatedAt: string
  /** 草稿所基于的已发布版本；中断期间全班仍看该版本 */
  basedOnVersionId: string
  sheetId: string
  sheetVersion: number
  policy: GradingPolicy
  note: string
}

export interface GradingState {
  schema: 1
  classLabel: string
  examTitle: string
  fullMarkPerPaper: number
  determinateCount: number
  questions: GradingQuestion[]
  students: Student[]
  attempts: PaperAttempt[]
  sheets: ReviewSheetVersion[]
  versions: ScoreVersion[]
  currentVersionId: string
  draft: ReevalDraft | null
  /** 幂等键 -> 首次登记的交卷记录 */
  receipts: Record<string, { attemptId: string; at: string }>
}

export const POLICY_LABEL: Record<GradingPolicy, string> = {
  'range-credit': '认准范围给分（底单确认槽位区间内作答得 1 分）',
}

export const CLASS_LABEL = '银格放映课 · 胶片判片六班'
export const EXAM_TITLE = '《胶片齿孔定位》判片卷（第 60 期）'
export const SHEET_ID = 'SH-FK60-JC'
export const SHEET_CODE = '齿孔复核单 FK-60-JC-01'
export const TEACHER_NAME = '教师·周砚'
export const REVIEWER_NAME = '复核员·林澈'

/* ---------------------------------- 题目 ---------------------------------- */

export const gradingQuestions: GradingQuestion[] = [
  {
    id: 'Q01', no: 1, determinate: true, type: 'choice', key: 'B',
    title: '登记孔心坐标时，标尺读数的起算基准是？',
    options: [
      { value: 'A', label: '胶片片边' },
      { value: 'B', label: '标尺 0 刻线（原点）' },
      { value: 'C', label: '第一个可见齿孔中心' },
      { value: 'D', label: '画面框边缘' },
    ],
  },
  {
    id: 'Q02', no: 2, determinate: true, type: 'number', key: '7.620', unit: 'mm',
    title: '16 毫米长齿孔的标称孔距是多少？',
  },
  {
    id: 'Q03', no: 3, determinate: true, type: 'number', key: '2', unit: '槽',
    title: '相邻孔心实测间距约 15.26 mm，按 7.620 mm 先验应估计跨几个槽距？',
  },
  {
    id: 'Q04', no: 4, determinate: true, type: 'choice', key: 'A',
    title: '对识别出的槽号，用成对斜率中位数主要估计什么？',
    options: [
      { value: 'A', label: '孔距' },
      { value: 'B', label: '相位' },
      { value: 'C', label: '槽号' },
      { value: 'D', label: '容差' },
    ],
  },
  {
    id: 'Q05', no: 5, determinate: true, type: 'choice', key: 'C',
    title: '用「孔心位置 − 槽号 × 孔距」的中位数估计的是？',
    options: [
      { value: 'A', label: '孔距' },
      { value: 'B', label: '跨槽整数' },
      { value: 'C', label: '相位' },
      { value: 'D', label: '影像质量' },
    ],
  },
  {
    id: 'Q06', no: 6, determinate: true, type: 'choice', key: 'B',
    title: '为什么要靠相位重新分配一次槽号并复估？',
    options: [
      { value: 'A', label: '把所有孔距改成标称值' },
      { value: 'B', label: '修正取整与累积偏差，减少重复槽、跳槽误判' },
      { value: 'C', label: '自动删除超差孔位' },
      { value: 'D', label: '代替实物复核' },
    ],
  },
  {
    id: 'Q07', no: 7, determinate: true, type: 'choice', key: 'A',
    title: '两个孔心被分配到同一槽号时，应判为？',
    options: [
      { value: 'A', label: '重复槽位，告警并交实物复核' },
      { value: 'B', label: '正常现象，无需处理' },
      { value: 'C', label: '孔距变大' },
      { value: 'D', label: '相位为零' },
    ],
  },
  {
    id: 'Q08', no: 8, determinate: true, type: 'choice', key: 'C',
    title: '相邻孔距约为标称值 3 倍、两端之间无观测孔，最合理的判读是？',
    options: [
      { value: 'A', label: '整片胶片被拉伸 3 倍' },
      { value: 'B', label: '标尺失灵' },
      { value: 'C', label: '长跨跳槽，区间内疑缺 2 孔' },
      { value: 'D', label: '孔心坐标重复登记' },
    ],
  },
  {
    id: 'Q09', no: 9, determinate: true, type: 'number', key: '0.045', unit: 'mm',
    title: '接缝严差检查采用的相位误差上限是多少？',
  },
  {
    id: 'Q10', no: 10, determinate: false, type: 'slot',
    title: '接缝题：旧补片接缝处的缺孔位于哪一槽？（沿走片方向计槽号）',
    basisSheetId: SHEET_ID,
    basisHint: '已签复核单复看结论：只能确定为第 4 槽或第 5 槽',
  },
]

export const seamQuestion = gradingQuestions.find(q => !q.determinate)!

/* --------------------------------- 全班名册 --------------------------------- */

export const gradingStudents: Student[] = [
  { id: 'C01', studentNo: '2026-0601', name: '甲' },
  { id: 'C02', studentNo: '2026-0602', name: '乙' },
  { id: 'C03', studentNo: '2026-0603', name: '丙' },
  { id: 'C04', studentNo: '2026-0604', name: '丁' },
  { id: 'C05', studentNo: '2026-0605', name: '戊' },
  { id: 'C06', studentNo: '2026-0606', name: '己' },
  { id: 'C07', studentNo: '2026-0607', name: '庚' },
  { id: 'C08', studentNo: '2026-0608', name: '辛' },
]

const ALL_NINE_CORRECT: Record<string, string> = {
  Q01: 'B', Q02: '7.620', Q03: '2', Q04: 'A', Q05: 'C',
  Q06: 'B', Q07: 'A', Q08: 'C', Q09: '0.045',
}

function answers(overrides: Record<string, string>): Record<string, string> {
  return { ...ALL_NINE_CORRECT, ...overrides }
}

/** 首份已签底单：接缝结论仅锁定 4–5 槽 */
export const seedSheetV1: ReviewSheetVersion = {
  sheetId: SHEET_ID,
  version: 1,
  code: SHEET_CODE,
  signedAt: '2026-12-04T16:20:00+08:00',
  signer: REVIEWER_NAME,
  status: 'effective',
  seam: {
    range: { min: 4, max: 5 },
    statement: '接缝补片处缺孔经两次相位复看与照片比对，孔位只能锁定在第 4 槽或第 5 槽；第 4、5 槽之间的补片边界使唯一槽号无法确认。',
  },
  attachment: '复核照片 JC-04/JC-05、相位复算快照 RUN-JC-60',
}

/**
 * 预置交卷流水。丁（C04）持有同一卷号 P-C04 的两次交卷：
 * 首次作答有误，旧卷重试后改答；重评只采用最新一次，全卷只计一次。
 */
export const seedAttempts: PaperAttempt[] = [
  {
    attemptId: 'ATT-C01-1', paperId: 'P-C01', studentId: 'C01', kind: 'original',
    idempotencyKey: 'seed-idem-C01-1', submittedAt: '2026-12-05T17:40:00+08:00',
    answers: answers({ Q10: '4' }), note: '当堂交卷。',
  },
  {
    attemptId: 'ATT-C02-1', paperId: 'P-C02', studentId: 'C02', kind: 'original',
    idempotencyKey: 'seed-idem-C02-1', submittedAt: '2026-12-05T17:42:00+08:00',
    answers: answers({ Q10: '6' }), note: '当堂交卷。',
  },
  {
    attemptId: 'ATT-C03-1', paperId: 'P-C03', studentId: 'C03', kind: 'original',
    idempotencyKey: 'seed-idem-C03-1', submittedAt: '2026-12-05T17:45:00+08:00',
    answers: answers({ Q09: '0.160', Q10: '5' }),
    note: '严差阈值误填为常规容差 0.160 mm。',
  },
  {
    attemptId: 'ATT-C04-1', paperId: 'P-C04', studentId: 'C04', kind: 'original',
    idempotencyKey: 'seed-idem-C04-1', submittedAt: '2026-12-05T18:05:00+08:00',
    answers: answers({ Q03: '3', Q10: '6' }),
    note: '首次交卷：把 15.26 mm 误估为跨 3 槽，接缝填 6 槽。',
  },
  {
    attemptId: 'ATT-C04-2', paperId: 'P-C04', studentId: 'C04', kind: 'retry',
    idempotencyKey: 'seed-idem-C04-2', submittedAt: '2026-12-05T20:40:00+08:00',
    answers: answers({ Q03: '2', Q10: '4' }),
    note: '旧卷重试：沿用原卷号 P-C04，按复核范围改答 Q03=2、接缝=4。',
  },
  {
    attemptId: 'ATT-C05-1', paperId: 'P-C05', studentId: 'C05', kind: 'original',
    idempotencyKey: 'seed-idem-C05-1', submittedAt: '2026-12-05T17:48:00+08:00',
    answers: answers({ Q02: '7.605', Q10: '3' }),
    note: '标称孔距误用短孔距备查方案 7.605 mm。',
  },
  {
    attemptId: 'ATT-C06-1', paperId: 'P-C06', studentId: 'C06', kind: 'original',
    idempotencyKey: 'seed-idem-C06-1', submittedAt: '2026-12-05T17:50:00+08:00',
    answers: answers({ Q05: 'A', Q10: '' }),
    note: '接缝题留空。',
  },
  {
    attemptId: 'ATT-C07-1', paperId: 'P-C07', studentId: 'C07', kind: 'original',
    idempotencyKey: 'seed-idem-C07-1', submittedAt: '2026-12-05T17:52:00+08:00',
    answers: answers({ Q08: 'A', Q10: '5' }),
    note: '长跨误判为整片拉伸。',
  },
  {
    attemptId: 'ATT-C08-1', paperId: 'P-C08', studentId: 'C08', kind: 'original',
    idempotencyKey: 'seed-idem-C08-1', submittedAt: '2026-12-05T17:55:00+08:00',
    answers: answers({ Q02: '7.605', Q04: 'B', Q09: '0.160', Q10: '6' }),
    note: '多处概念混淆。',
  },
]

/* ---------------------------------- 评分引擎 ---------------------------------- */

export function normalizeAnswer(raw: string | number | undefined | null): string {
  return String(raw ?? '').trim()
}

export function answerDisplay(question: GradingQuestion, given: string): string {
  const value = normalizeAnswer(given)
  if (!value) return '未作答'
  if (question.options) {
    const option = question.options.find(item => item.value === value)
    if (option) return `${option.value}．${option.label}`
  }
  return question.unit ? `${value} ${question.unit}` : value
}

function answersEqual(question: GradingQuestion, given: string): boolean {
  const expected = normalizeAnswer(question.key)
  const actual = normalizeAnswer(given)
  if (question.type === 'number') {
    const a = Number(actual)
    const b = Number(expected)
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-9
  }
  return actual.toLowerCase() === expected.toLowerCase()
}

function slotText(range: SlotRange): string {
  return range.min === range.max ? `第 ${range.min} 槽` : `第 ${range.min}–${range.max} 槽`
}

/** 单题判分；理由始终引用所采用的底单版本，供审计查回 */
export function gradeQuestion(
  question: GradingQuestion,
  givenRaw: string,
  sheet: ReviewSheetVersion,
): QuestionGrade {
  const given = normalizeAnswer(givenRaw)
  const fullMark = 1
  const basisRef = `${sheet.code} v${sheet.version}`

  if (question.determinate) {
    const expectedLabel = question.options
      ? answerDisplay(question, question.key ?? '')
      : (question.unit ? `${question.key} ${question.unit}` : String(question.key ?? ''))
    if (!given) {
      return {
        questionId: question.id, questionNo: question.no, title: question.title,
        given: '未作答', expected: expectedLabel, earned: 0, fullMark, verdict: 'blank', determinate: true,
        reason: `第 ${question.no} 题为可判准题，标准答案为「${expectedLabel}」；该卷未作答，按 0 分计。`,
      }
    }
    if (answersEqual(question, given)) {
      return {
        questionId: question.id, questionNo: question.no, title: question.title,
        given: answerDisplay(question, given), expected: expectedLabel, earned: 1, fullMark,
        verdict: 'correct', determinate: true,
        reason: `第 ${question.no} 题作答「${answerDisplay(question, given)}」与标准答案「${expectedLabel}」一致，得 1 分。`,
      }
    }
    return {
      questionId: question.id, questionNo: question.no, title: question.title,
      given: answerDisplay(question, given), expected: expectedLabel, earned: 0, fullMark,
      verdict: 'wrong', determinate: true,
      reason: `第 ${question.no} 题作答「${answerDisplay(question, given)}」与标准答案「${expectedLabel}」不符，得 0 分。`,
    }
  }

  // 接缝歧义题：以所选底单版本的范围结论为准
  const range = sheet.seam.range
  const rangeLabel = slotText(range)
  if (!given) {
    return {
      questionId: question.id, questionNo: question.no, title: question.title,
      given: '未作答', expected: `底单确认范围 ${rangeLabel}`, earned: 0, fullMark,
      verdict: 'blank', determinate: false,
      reason: `接缝题依据${basisRef}：${sheet.seam.statement} 按“认准范围留分”口径，未作答无法体现范围判断，得 0 分。`,
    }
  }
  const slot = Number(given)
  const isSlot = Number.isInteger(slot) && slot > 0
  if (isSlot && slot >= range.min && slot <= range.max) {
    const narrowed = range.min === range.max
    return {
      questionId: question.id, questionNo: question.no, title: question.title,
      given: `第 ${slot} 槽`, expected: `底单确认范围 ${rangeLabel}`, earned: 1, fullMark,
      verdict: 'range-accepted', determinate: false,
      reason: `接缝题依据${basisRef}（${sheet.signedAt.slice(0, 10)} ${sheet.signer}签发）：复看结论为${rangeLabel}${narrowed ? '（改签后唯一槽位）' : '，无法再唯一确定'}。该生答第 ${slot} 槽，落在已签复核范围内，属于“认准范围”，按重评口径给 1 分。`,
    }
  }
  const why = !isSlot ? `作答“${given}”不是有效槽号` : `答第 ${slot} 槽，超出已签复核范围 ${rangeLabel}`
  return {
    questionId: question.id, questionNo: question.no, title: question.title,
    given: isSlot ? `第 ${slot} 槽` : given, expected: `底单确认范围 ${rangeLabel}`, earned: 0, fullMark,
    verdict: 'out-of-range', determinate: false,
    reason: `接缝题依据${basisRef}：复看仅确认${rangeLabel}。${why}，不能认定其认准了复核范围，按口径不给分（该题不计入名次依据的 9 题）。`,
  }
}

/** 每个稳定卷号取最新一次被接受的交卷；重试与重复投递都不会产生第二份成绩 */
export function latestAttempts(attempts: PaperAttempt[]): Map<string, PaperAttempt> {
  const latest = new Map<string, PaperAttempt>()
  for (const attempt of attempts) {
    const existing = latest.get(attempt.paperId)
    if (!existing || attempt.submittedAt >= existing.submittedAt ||
      (attempt.submittedAt === existing.submittedAt && attempt.attemptId > existing.attemptId)) {
      latest.set(attempt.paperId, attempt)
    }
  }
  return latest
}

function competitionRanks(values: number[]): number[] {
  return values.map(value => 1 + values.filter(other => other > value).length)
}

/** 按指定底单版本对全班完整评一次 */
export function computeStudentGrades(state: Pick<GradingState, 'students' | 'questions' | 'attempts'>, sheet: ReviewSheetVersion): StudentGrade[] {
  const latest = latestAttempts(state.attempts)
  const attemptCountByPaper = new Map<string, number>()
  for (const attempt of state.attempts) {
    attemptCountByPaper.set(attempt.paperId, (attemptCountByPaper.get(attempt.paperId) ?? 0) + 1)
  }

  const grades: StudentGrade[] = state.students.map(student => {
    const paperId = `P-${student.id}`
    const attempt = latest.get(paperId)
    if (!attempt) throw new Error(`名册学生 ${student.name} 缺少交卷记录`)
    const items = state.questions.map(question => gradeQuestion(question, attempt.answers[question.id] ?? '', sheet))
    const determinateItems = items.filter(item => item.determinate)
    const seamItems = items.filter(item => !item.determinate)
    const determinateEarned = determinateItems.reduce((sum, item) => sum + item.earned, 0)
    const seamEarned = seamItems.reduce((sum, item) => sum + item.earned, 0)
    const determinateFull = determinateItems.reduce((sum, item) => sum + item.fullMark, 0)
    const seamFull = seamItems.reduce((sum, item) => sum + item.fullMark, 0)
    return {
      studentId: student.id,
      studentNo: student.studentNo,
      studentName: student.name,
      paperId,
      attemptId: attempt.attemptId,
      attemptKind: attempt.kind,
      attemptCount: attemptCountByPaper.get(paperId) ?? 1,
      answers: { ...attempt.answers },
      items,
      determinateEarned,
      determinateFull,
      seamEarned,
      seamFull,
      totalEarned: determinateEarned + seamEarned,
      totalFull: determinateFull + seamFull,
      rankByDeterminate: 0,
      rankByTotal: 0,
    }
  })

  const byDeterminate = competitionRanks(grades.map(grade => grade.determinateEarned))
  const byTotal = competitionRanks(grades.map(grade => grade.totalEarned))
  grades.forEach((grade, index) => {
    grade.rankByDeterminate = byDeterminate[index]
    grade.rankByTotal = byTotal[index]
  })
  return grades
}

export function findSheet(state: Pick<GradingState, 'sheets'>, sheetId: string, version: number): ReviewSheetVersion | undefined {
  return state.sheets.find(sheet => sheet.sheetId === sheetId && sheet.version === version)
}

export function currentEffectiveSheet(state: Pick<GradingState, 'sheets'>, sheetId = SHEET_ID): ReviewSheetVersion {
  const versions = state.sheets.filter(sheet => sheet.sheetId === sheetId).sort((a, b) => b.version - a.version)
  return versions[0]!
}

export interface CreateVersionInput {
  id: string
  seq: number
  publishedAt: string
  publishedBy: string
  trigger: VersionTrigger
  note: string
  sheetId: string
  sheetVersion: number
}

/** 用选定底单版本演算并组装一个不可变成绩版本 */
export function createScoreVersion(state: GradingState, input: CreateVersionInput): ScoreVersion {
  const sheet = findSheet(state, input.sheetId, input.sheetVersion)
  if (!sheet) throw new Error(`底单版本不存在：${input.sheetId} v${input.sheetVersion}`)
  return {
    id: input.id,
    seq: input.seq,
    publishedAt: input.publishedAt,
    publishedBy: input.publishedBy,
    trigger: input.trigger,
    note: input.note,
    sheetId: sheet.sheetId,
    sheetVersion: sheet.version,
    sheetCode: sheet.code,
    sheetStatement: sheet.seam.statement,
    policy: 'range-credit',
    students: computeStudentGrades(state, sheet),
  }
}

/* --------------------------------- 初始演示状态 --------------------------------- */

export function seedGradingState(): GradingState {
  const receipts: GradingState['receipts'] = {}
  for (const attempt of seedAttempts) {
    receipts[attempt.idempotencyKey] = { attemptId: attempt.attemptId, at: attempt.submittedAt }
  }
  const base: GradingState = {
    schema: 1,
    classLabel: CLASS_LABEL,
    examTitle: EXAM_TITLE,
    fullMarkPerPaper: 10,
    determinateCount: gradingQuestions.filter(q => q.determinate).length,
    questions: gradingQuestions,
    students: gradingStudents,
    attempts: structuredClone(seedAttempts),
    sheets: [structuredClone(seedSheetV1)],
    versions: [],
    currentVersionId: '',
    draft: null,
    receipts,
  }
  const v1 = createScoreVersion(base, {
    id: 'GRD-V1', seq: 1, publishedAt: '2026-12-06T10:05:00+08:00',
    publishedBy: TEACHER_NAME, trigger: 'initial',
    note: '依据已签齿孔复核单 FK-60-JC-01 v1 重评全班；接缝题按“认准范围给分”口径，名次按 9 道可判准题排定。',
    sheetId: SHEET_ID, sheetVersion: 1,
  })
  base.versions = [v1]
  base.currentVersionId = v1.id
  return base
}

/* --------------------------------- 报告与导出 --------------------------------- */

export function versionById(state: GradingState, id: string): ScoreVersion | undefined {
  return state.versions.find(version => version.id === id)
}

export function scoreSummary(version: ScoreVersion) {
  const count = version.students.length
  const totalSum = version.students.reduce((sum, s) => sum + s.totalEarned, 0)
  const determinateSum = version.students.reduce((sum, s) => sum + s.determinateEarned, 0)
  const seamAccepted = version.students.filter(s => s.seamEarned === 1).length
  return {
    count,
    averageTotal: count ? totalSum / count : 0,
    averageDeterminate: count ? determinateSum / count : 0,
    seamAccepted,
  }
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso))
}

/** 生成可归档的 Markdown 重评报告（与页面、引擎同源） */
export function renderMarkdownReport(state: GradingState, version: ScoreVersion): string {
  const summary = scoreSummary(version)
  const rows = [...version.students].sort(
    (a, b) => a.rankByDeterminate - b.rankByDeterminate || a.studentNo.localeCompare(b.studentNo),
  )
  const lines: string[] = []
  lines.push(`# ${state.examTitle} · 全班重评报告`)
  lines.push('')
  lines.push(`- 班级：${state.classLabel}（${summary.count} 人）`)
  lines.push(`- 成绩版本：${version.id}（第 ${version.seq} 版，${formatTime(version.publishedAt)} 由 ${version.publishedBy} 发布）`)
  lines.push(`- 给分底单：${version.sheetCode} v${version.sheetVersion}（${formatTime(state.sheets.find(s => s.sheetId === version.sheetId && s.version === version.sheetVersion)?.signedAt ?? version.publishedAt)} 签发）`)
  lines.push(`- 底单接缝结论：${version.sheetStatement}`)
  lines.push('- 评分口径：每卷 10 题各 1 分、满分 10；接缝题依底单范围“认准范围留分”，作答落在确认槽位区间得 1 分，否则 0 分。')
  lines.push('- 名次口径：按其余 9 道可判准题（满分 9）排并列名次，歧义题不左右名次；按 10 题总分的名次仅作对照。')
  lines.push(`- 班均：重评总分 ${summary.averageTotal.toFixed(2)} / 10；可判准题 ${summary.averageDeterminate.toFixed(2)} / 9；接缝范围认分 ${summary.seamAccepted} 人。`)
  lines.push('')
  lines.push('## 各人得分与满分')
  lines.push('')
  lines.push('| 名次(可判9题) | 学号 | 姓名 | 接缝作答 | 接缝范围分/1 | 可判准题/9 | 重评得分/满分 | 对照名次(10题) | 采用交卷 |')
  lines.push('|---|---|---|---|---|---|---|---|---|')
  for (const grade of rows) {
    const seam = grade.items.find(item => !item.determinate)!
    lines.push(
      `| ${grade.rankByDeterminate} | ${grade.studentNo} | ${grade.studentName} | ${seam.given} | ${grade.seamEarned} | ` +
      `${grade.determinateEarned}/${grade.determinateFull} | **${grade.totalEarned}/${grade.totalFull}** | ${grade.rankByTotal} | ` +
      `${grade.attemptId}${grade.attemptCount > 1 ? `（该卷共 ${grade.attemptCount} 次交卷）` : ''} |`,
    )
  }
  lines.push('')
  lines.push('## 逐题给分理由（上次给分依据，随版本固化）')
  lines.push('')
  for (const grade of [...version.students].sort((a, b) => a.studentNo.localeCompare(b.studentNo))) {
    lines.push(`### ${grade.studentName}（${grade.studentNo}）— 重评 ${grade.totalEarned}/${grade.totalFull}，可判准 ${grade.determinateEarned}/9`)
    lines.push(`采用交卷：${grade.attemptId}（${grade.attemptKind === 'retry' ? '旧卷重试' : '首次交卷'}，卷号 ${grade.paperId}，该卷累计 ${grade.attemptCount} 次交卷，不重复计分）。`)
    for (const item of grade.items) {
      lines.push(`- Q${String(item.questionNo).padStart(2, '0')}（${item.earned}/${item.fullMark}）${item.reason}`)
    }
    lines.push('')
  }
  lines.push('## 底单改签与版本追溯')
  lines.push('')
  for (const sheet of [...state.sheets].sort((a, b) => a.version - b.version)) {
    lines.push(`- ${sheet.code} v${sheet.version}（${sheet.status === 'effective' ? '现行有效' : '已被改签取代'}，${formatTime(sheet.signedAt)} ${sheet.signer}）：${sheet.seam.statement}${sheet.changeNote ? ` 改签说明：${sheet.changeNote}` : ''}`)
  }
  lines.push('')
  for (const ver of [...state.versions].sort((a, b) => a.seq - b.seq)) {
    lines.push(`- ${ver.id} ← ${ver.sheetCode} v${ver.sheetVersion}：${formatTime(ver.publishedAt)} 发布（触发：${ver.trigger}）。${ver.note}`)
  }
  lines.push('')
  return lines.join('\n')
}

export function renderVersionJson(state: GradingState, version: ScoreVersion): string {
  return JSON.stringify({
    report: state.examTitle + ' · 全班重评',
    class: state.classLabel,
    exportedAt: new Date().toISOString(),
    currentVersionId: state.currentVersionId,
    version,
    sheets: state.sheets,
    attempts: state.attempts,
  }, null, 2)
}
