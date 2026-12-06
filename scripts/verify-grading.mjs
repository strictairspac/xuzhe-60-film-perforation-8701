/**
 * 判片重评模块端到端验证（Playwright + 本机 Chromium）。
 * 运行：node scripts/verify-grading.mjs
 * 前置：npm run build && npx vite preview --port 4173 --strictPort
 *
 * 覆盖：
 *  1. 首屏即见 GRD-V1 全班成绩：甲 10/10、乙 9/10，9 题名次并列第一；
 *  2. 开始重评后刷新：草稿恢复、全班仍看 GRD-V1（中断恢复同版）；
 *  3. 旧卷重试交卷 + 同幂等键重放不新增记录、不重复计分，发布 V2 后仍一人一行；
 *  4. 底单改签 v2（范围收窄为第 5 槽）→ 发布 V3 → 审计页可查回 V1 给甲 4 槽给分的旧理由；
 *  5. 刷新后当前版本指针仍为 V3；导出 Markdown 可用；既有四个页面无运行时错误。
 */
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173'
const SHELL = '/home/node/.cache/ms-playwright/chromium_headless_shell-1208/chrome-linux/headless_shell'

let chromium
try {
  ({ chromium } = require('playwright-core'))
} catch {
  ({ chromium } = require('/usr/local/lib/node_modules/@playwright/test/node_modules/playwright-core'))
}

const checks = []
function check(name, condition, extra = '') {
  checks.push({ name, ok: Boolean(condition) })
  console.log(`${condition ? 'PASS' : 'FAIL'} | ${name}${extra ? ' | ' + extra : ''}`)
}

const browser = await chromium.launch({
  headless: true,
  ...(existsSync(SHELL) ? { executablePath: SHELL } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: 'zh-CN' })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', err => pageErrors.push('pageerror: ' + err.message))
page.on('console', msg => { if (msg.type() === 'error') pageErrors.push('console.error: ' + msg.text()) })

const text = async (selector) => (await page.locator(selector).first().innerText()).replace(/\s+/g, ' ').trim()
const waitForText = async (testid, fragment, timeout = 10000) => {
  await page.waitForFunction(
    ({ id, frag }) => {
      const el = document.querySelector(`[data-testid=${id}]`)
      return el ? el.textContent.includes(frag) : false
    },
    { id: testid, frag: fragment },
    { timeout },
  )
}
const fillTest = async (testid, value) => page.fill(`[data-testid=${testid}]`, value)
const clickTest = async (testid) => page.click(`[data-testid=${testid}]`)
const selectTest = async (testid, value) => page.selectOption(`[data-testid=${testid}]`, value)

try {
  /* ---------------- 1. 首屏全班成绩（种子 GRD-V1，底单 v1 范围 4–5） ---------------- */
  await page.goto(`${BASE}/grading`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid=score-board]', { timeout: 15000 })

  check('页面标题与导航含判片重评', (await page.title()).includes('银格放映课'), await page.title())
  check('顶部显示全班当前版 GRD-V1', (await text('[data-testid=page-current-version]')).includes('GRD-V1'))
  check('版本选择器当前值 GRD-V1', await page.inputValue('[data-testid=version-select]') === 'GRD-V1')
  check('成绩表恰好 8 行（一人一行）', await page.locator('[data-testid^=score-row-]').count() === 8)

  check('甲 总分 10/10', (await text('[data-testid=total-C01]')) === '10/10', await text('[data-testid=total-C01]'))
  check('甲 可判准 9/9', (await text('[data-testid=det-C01]')) === '9/9')
  check('甲 接缝作答第 4 槽', (await text('[data-testid=seam-C01]')).includes('第 4 槽'), await text('[data-testid=seam-C01]'))
  check('甲 接缝范围分 1/1', (await text('[data-testid=seam-score-C01]')) === '1/1')

  check('乙 总分 9/10', (await text('[data-testid=total-C02]')) === '9/10', await text('[data-testid=total-C02]'))
  check('乙 可判准 9/9（名次不受歧义题影响）', (await text('[data-testid=det-C02]')) === '9/9')
  check('乙 接缝作答第 6 槽', (await text('[data-testid=seam-C02]')).includes('第 6 槽'))
  check('乙 接缝范围分 0/1', (await text('[data-testid=seam-score-C02]')) === '0/1')

  check('丁 采用重试卷 ATT-C04-2 且 10/10', (await text('[data-testid=total-C04]')) === '10/10')
  check('戊 初始 8/10（接缝答 3 出范围）', (await text('[data-testid=total-C05]')) === '8/10')
  check('辛 6/10', (await text('[data-testid=total-C08]')) === '6/10')

  await page.click('[data-testid=score-row-C01] .app-button')
  await page.waitForSelector('[data-testid=grade-reasons]', { timeout: 5000 })
  const jiaReasons = await text('[data-testid=grade-reasons]')
  check('甲的理由引用底单 v1 与 4–5 范围并说明给 1 分',
    jiaReasons.includes('FK-60-JC-01 v1') && jiaReasons.includes('第 4–5 槽') && jiaReasons.includes('给 1 分'),
    jiaReasons.slice(0, 120))
  await page.click('[data-testid=score-row-C01] .app-button')

  /* ---------------- 2. 中断恢复：草稿持久化，全班仍看同一版 ---------------- */
  await page.selectOption('.switch-role select', { label: '教师' })
  await clickTest('tab-desk')
  await page.waitForSelector('[data-testid=reeval-desk]')
  await clickTest('start-draft')
  await page.waitForSelector('[data-testid=draft-active]', { timeout: 5000 })
  check('草稿基于 GRD-V1', (await text('[data-testid=desk-current-version]')).includes('GRD-V1'))

  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid=score-board]')
  await page.waitForSelector('[data-testid=resume-banner]', { timeout: 5000 })
  const banner = await text('[data-testid=resume-banner]')
  check('刷新后恢复重评草稿提示', banner.includes('GRD-V1'), banner.slice(0, 100))
  check('恢复后全班当前版仍是 GRD-V1', (await text('[data-testid=page-current-version]')).includes('GRD-V1'))
  check('恢复后甲仍是 10/10（同一版成绩）', (await text('[data-testid=total-C01]')) === '10/10')
  await clickTest('resume-draft')
  await page.waitForSelector('[data-testid=draft-active]')
  check('继续重评回到草稿工作台', await page.isVisible('[data-testid=draft-sheet-select]'))

  /* ---------------- 3. 幂等交卷：重试 + 同键重放不重复计分 ---------------- */
  await selectTest('submit-student', 'C05')
  await page.waitForTimeout(150)
  await fillTest('idempotency-key', 'e2e-idem-wu-001')
  await fillTest('answer-Q10', '5')
  await clickTest('submit-paper')
  await page.waitForSelector('[data-testid=submit-message]', { timeout: 5000 })
  const msg1 = await text('[data-testid=submit-message]')
  check('戊的旧卷重试登记成功并说明不重复计分', msg1.includes('已登记') && msg1.includes('P-C05') && msg1.includes('累计 2 次') && msg1.includes('重复计分'), msg1)

  const countWuAttempts = async () => page.locator('[data-testid=submission-log] tbody tr', { hasText: 'P-C05' }).count()
  check('戊卷交卷流水为 2 条（首次 + 重试）', (await countWuAttempts()) === 2, `count=${await countWuAttempts()}`)

  await clickTest('replay-same-key')
  await page.waitForTimeout(300)
  const msg2 = await text('[data-testid=submit-message]')
  check('同幂等键重放被识别为重复投递', msg2.includes('重复') && msg2.includes('不重复计分'), msg2)
  check('重复重放未新增交卷流水', (await countWuAttempts()) === 2, `count=${await countWuAttempts()}`)

  await clickTest('publish-version')
  await page.waitForTimeout(100)
  await clickTest('publish-version')
  await waitForText('page-current-version', 'GRD-V2')
  await page.waitForSelector('[data-testid=score-board]')
  check('发布后全班当前版切换为 GRD-V2', (await text('[data-testid=page-current-version]')).includes('GRD-V2'))
  check('V2 成绩表仍为 8 行（重试不产生重复学生行）', await page.locator('[data-testid^=score-row-]').count() === 8)
  check('戊重试改答 5 槽后 V2 为 9/10', (await text('[data-testid=total-C05]')) === '9/10', await text('[data-testid=total-C05]'))
  check('戊接缝更新为第 5 槽且范围分 1/1', (await text('[data-testid=seam-C05]')).includes('第 5 槽') && (await text('[data-testid=seam-score-C05]')) === '1/1')
  check('V2 中甲仍为 10/10、乙仍为 9/10', (await text('[data-testid=total-C01]')) === '10/10' && (await text('[data-testid=total-C02]')) === '9/10')

  /* ---------------- 4. 底单改签 v2 → V3 → 审计查回 V1 旧理由 ---------------- */
  await clickTest('tab-sheets')
  await page.waitForSelector('[data-testid=amend-panel]')
  await fillTest('amend-min', '5')
  await fillTest('amend-max', '5')
  await fillTest('amend-statement', '改签：经 JC-04/JC-05 照片与相位复算复核，第 4 槽孔心完好，缺孔确认为第 5 槽。')
  await fillTest('amend-note', 'E2E 改签验证：实物照片确认四槽为正常孔，缺孔唯一落五槽。')
  await clickTest('amend-submit')
  await page.waitForSelector('[data-testid=amend-ok]', { timeout: 5000 })
  check('改签成功提示追加 v2', (await text('[data-testid=amend-ok]')).includes('v2'))
  check('底单时间线有 2 个版本卡片', await page.locator('.sheet-card').count() === 2)
  check('最新底单范围显示第 5 槽', (await text('.sheet-timeline [data-testid=sheet-range]')).includes('第 5 槽'))

  await clickTest('tab-desk')
  await page.waitForSelector('[data-testid=reeval-desk]')
  await clickTest('start-draft')
  await page.waitForSelector('[data-testid=draft-active]')
  check('新草稿默认采用现行底单 v2', await page.inputValue('[data-testid=draft-sheet-select]') === '2')
  await clickTest('publish-version')
  await page.waitForTimeout(100)
  await clickTest('publish-version')
  await waitForText('page-current-version', 'GRD-V3')
  await page.waitForSelector('[data-testid=score-board]')
  check('改签后发布 GRD-V3', (await text('[data-testid=page-current-version]')).includes('GRD-V3'))
  check('V3 中答 4 槽的甲因范围收窄为 5 槽而降为 9/10', (await text('[data-testid=total-C01]')) === '9/10', await text('[data-testid=total-C01]'))
  check('V3 中丁（答 4，重试卷）同为 9/10', (await text('[data-testid=total-C04]')) === '9/10')
  check('V3 中答 5 槽的丙仍为 9/10', (await text('[data-testid=total-C03]')) === '9/10')

  await clickTest('tab-audit')
  await page.waitForSelector('[data-testid=audit-trail]')
  await selectTest('audit-version-select', 'GRD-V1')
  await page.waitForTimeout(200)
  check('审计 V1 所依底单为 v1', (await text('[data-testid=audit-sheet-ref]')).includes('FK-60-JC-01 v1'))
  const auditJiaV1 = await text('[data-testid=audit-student-C01]')
  check('改签后仍能查回 V1 给甲分的旧理由（4–5 范围、给 1 分）',
    auditJiaV1.includes('第 4–5 槽') && auditJiaV1.includes('落在已签复核范围内') && auditJiaV1.includes('给 1 分'),
    auditJiaV1.slice(0, 160))

  await selectTest('audit-version-select', 'GRD-V3')
  await page.waitForTimeout(200)
  const auditJiaV3 = await text('[data-testid=audit-student-C01]')
  check('V3 理由按改签后 v2（仅第 5 槽）判甲出范围不给分',
    auditJiaV3.includes('第 5 槽') && auditJiaV3.includes('超出已签复核范围 第 5 槽') && auditJiaV3.includes('不给分'),
    auditJiaV3.slice(0, 160))

  await page.selectOption('[data-testid=sheet-version-select]', 'SH-FK60-JC#1')
  await page.waitForTimeout(200)
  const linkedV1 = await page.locator('[data-testid=linked-version]').allInnerTexts()
  check('底单 v1 关联 GRD-V1 与 GRD-V2 两个版本', linkedV1.length === 2 && linkedV1.join(' ').includes('GRD-V1') && linkedV1.join(' ').includes('GRD-V2'),
    `n=${linkedV1.length}`)
  await page.selectOption('[data-testid=sheet-version-select]', 'SH-FK60-JC#2')
  await page.waitForTimeout(200)
  const linkedV2 = await page.locator('[data-testid=linked-version]').allInnerTexts()
  check('底单 v2 关联 GRD-V3', linkedV2.length === 1 && linkedV2[0].includes('GRD-V3'))

  /* ---------------- 5. 刷新指针持久化 + 导出 ---------------- */
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('[data-testid=score-board]')
  check('再次刷新后全班当前版仍为 GRD-V3', (await text('[data-testid=page-current-version]')).includes('GRD-V3'))
  check('localStorage 写入判片状态键', await page.evaluate(() => Object.keys(localStorage).some(k => k.includes(':grading:v1'))))

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }),
    page.getByRole('button', { name: '导出 Markdown 报告' }).click(),
  ])
  const dlPath = await download.path()
  const dlText = dlPath ? await (await import('node:fs/promises')).readFile(dlPath, 'utf8') : ''
  check('导出 Markdown 报告文件名与内容正确', download.suggestedFilename().endsWith('.md') && dlText.includes('GRD-V3') && dlText.includes('甲'),
    download.suggestedFilename())

  /* ---------------- 6. 既有四个页面回归 ---------------- */
  for (const [pathName, marker] of [['/', '.hero'], ['/records', '.table-scroll'], ['/workbench', 'h2'], ['/handoff', 'main']]) {
    await page.goto(`${BASE}${pathName}`, { waitUntil: 'networkidle' })
    await page.waitForSelector(marker, { timeout: 10000 })
    check(`既有页面 ${pathName} 正常渲染`, true)
  }
  const navCount = await page.locator('.masthead nav a').count()
  check('顶部导航为 5 个业务模块', navCount === 5, `nav=${navCount}`)
} catch (err) {
  console.error('脚本异常：', err)
  await page.screenshot({ path: '/tmp/grading-verify-failure.png', fullPage: true }).catch(() => {})
  process.exitCode = 2
} finally {
  const realErrors = pageErrors.filter(e => !/Download is starting|favicon/.test(e))
  if (realErrors.length) {
    console.log('\n浏览器错误：')
    for (const e of realErrors.slice(0, 15)) console.log('  ' + e)
  } else {
    console.log('\n浏览器无 pageerror / console error。')
  }
  const failed = checks.filter(c => !c.ok)
  console.log(`\n汇总：${checks.length - failed.length}/${checks.length} 通过`)
  if (failed.length || pageErrors.some(e => !/favicon/.test(e))) process.exitCode = 1
  await browser.close()
}
