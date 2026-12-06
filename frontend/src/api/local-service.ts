import { MODULE_BY_KEY } from '@/data/modules'
import { allRows, listRows, resetRows, saveRows } from '@/data/local-store'
import { getDispatchLedger, resetDispatchLedger, saveDispatchLedger } from '@/data/dispatch-ledger'
import type { ActionResult, EntryRow, ModuleMeta, OverviewResult, PageResult } from '@/data/types'
import { domainFor } from '@/domain'
import {
  ALARM_TIME_FIELD,
  MISSION_NO_FIELD,
  planMissionRegistration,
  type FactQuery,
} from '@/domain/dispatch-identity'
import {
  DispatchFlow,
  timestampText,
  type ClaimInput,
  type ClaimInspection,
  type ClaimResult,
  type DebriefSourceMatch,
  type DispatchReceipt,
  type DutyLogInput,
  type DutyLogResult,
  type ReceiptStatus,
  type ReclaimInput,
  type SourceQuery,
  type TransferInput,
  type TransferResult,
} from '@/domain/dispatch-flow'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚']

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) {
    throw new Error(`没有登记名为 ${key} 的业务模块`)
  }
  return meta
}

export function filterRows(rows: EntryRow[], filters: Record<string, string>): EntryRow[] {
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  if (pairs.length === 0) {
    return rows
  }
  return rows.filter((row) =>
    pairs.every(([field, value]) => String(row[field] ?? '').includes(value.trim())),
  )
}

export function listEntries(key: string, filters: Record<string, string> = {}): PageResult {
  const matched = filterRows(listRows(key), filters)
  return { items: matched, total: matched.length, page: 1, size: matched.length }
}

export interface CreateEntryOptions {
  /** 手机恢复旧提交时的客户端幂等令牌（手机提交号）。 */
  submitToken?: string
  actor?: string
}

/**
 * 本地数据服务的默认出动流转引擎：把纯领域引擎接到 localStorage 数据层。
 * 任务/总结行走 rescue-logger:entries，收据台账走 rescue-logger:dispatch-ledger。
 */
const dispatchFlow = new DispatchFlow({
  getMissionRows: () => listRows('mission'),
  saveMissionRows: (rows) => saveRows('mission', rows),
  getDebriefRows: () => listRows('debrief'),
  saveDebriefRows: (rows) => saveRows('debrief', rows),
  getLedger: () => getDispatchLedger(),
  saveLedger: (ledger) => saveDispatchLedger(ledger),
})

export function createEntry(
  key: string,
  values: Record<string, string>,
  options: CreateEntryOptions = {},
): ActionResult {
  const meta = moduleMeta(key)
  const missing = domainFor(key).validate(values)
  if (missing.length) {
    return { ok: false, message: `缺少必填字段：${missing.join('、')}` }
  }
  const normalized = Object.fromEntries(
    meta.fields.map((field) => [field, values[field]?.trim() ?? '']),
  )

  // 任务登记的出动身份去重：手机恢复旧提交 / 同编号重复保存时，
  // 由纯领域规划器同时核对任务编号、报警时间与站点证据；同一笔出动只生效一次。
  // 直接传入原始 values，使同义字段名（如「值班簿编号」）也能参与身份判断。
  const plan = key === 'mission'
    ? planMissionRegistration(listRows(key), values as Record<string, unknown>, options.submitToken)
    : null

  if (plan?.kind === 'duplicate' && plan.existing) {
    const evidence = plan.evidence
    dispatchFlow.recordSubmission({
      token: evidence.submitToken || `identity:${evidence.missionNo}:${evidence.alarmTime}:${evidence.station}:${evidence.dutyLog}`,
      missionNo: evidence.missionNo,
      alarmTime: evidence.alarmTime,
      station: evidence.station,
      rowId: Number(plan.existing.id),
      at: timestampText(),
      duplicated: true,
    })
    return {
      ok: true,
      duplicated: true,
      rowId: Number(plan.existing.id),
      message: plan.message,
    }
  }

  const rows = listRows(key)
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const entry: EntryRow = {
    id,
    ...normalized,
    status: meta.statuses[0],
    pending: true,
    abnormal: false,
  }
  saveRows(key, [...rows, entry])

  if (plan) {
    const evidence = plan.evidence
    dispatchFlow.recordSubmission({
      token: options.submitToken || `identity:${evidence.missionNo}:${evidence.alarmTime}:${evidence.station}:${evidence.dutyLog}`,
      missionNo: evidence.missionNo,
      alarmTime: evidence.alarmTime,
      station: evidence.station,
      rowId: id,
      at: timestampText(),
      duplicated: false,
    })
  }

  return { ok: true, message: `${meta.entity}已登记` }
}

export function runAction(key: string, id: number, action: string): ActionResult {
  const meta = moduleMeta(key)
  const target = domainFor(key).actionTarget(action)
  if (!target) {
    return { ok: false, message: `${meta.entity}没有登记「${action}」这个动作` }
  }
  const rows = listRows(key)
  const index = rows.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${id} 的${meta.entity}` }
  }
  const hold = meta.hold
  if (hold && action === hold.action) {
    const link = rows[index][hold.match_field]
    if (!link || listRows(hold.source).some(row => row[hold.match_field] === link && row.status === hold.source_status)) {
      return { ok: false, message: hold.message }
    }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  const updated: EntryRow = {
    ...rows[index],
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  saveRows(key, next)

  // 收队总结确认后，把收队定位收据的确认结果跨模块回写到任务待办。
  if (key === 'debrief' && action === '总结确认') {
    try {
      dispatchFlow.applyDebriefConfirmation(updated)
    } catch (error) {
      // 回写失败不应让总结本身的确认丢失，错误信息随回执返回。
      return {
        ok: true,
        message: `${meta.entity}已${action}，当前状态「${target}」；但收据回写任务待办失败：${
          error instanceof Error ? error.message : '未知错误'
        }`,
      }
    }
  }

  return { ok: true, message: `${meta.entity}已${action}，当前状态「${target}」` }
}

export function resetModule(key: string): PageResult {
  resetRows(key)
  return listEntries(key)
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function exportEntries(
  key: string,
  filters: Record<string, string> = {},
): { filename: string; content: string } {
  const meta = moduleMeta(key)
  const header = ['id', ...meta.fields, 'status']
  const lines = [header.map(csvCell).join(',')]
  for (const row of filterRows(listRows(key), filters)) {
    lines.push([row.id, ...meta.fields.map((field) => row[field] ?? ''), row.status].map(csvCell).join(','))
  }
  // 开头加 UTF-8 BOM（U+FEFF），保证 Excel 打开中文 CSV 不乱码。
  return { filename: `${meta.key}.csv`, content: `﻿${lines.join('\n')}` }
}

export function downloadEntries(key: string, filters: Record<string, string> = {}): void {
  const { filename, content } = exportEntries(key, filters)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function loadOverview(): OverviewResult {
  const rows = allRows()
  const modules = [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = rows[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter((row) => row.pending).length,
      abnormal: entries.filter((row) => row.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
    { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
    { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
  ]
  return { cards, modules }
}

// ===================== 出动身份 / 收队定位收据跨模块接口 =====================

/** 按任务编号、报警时间、站点证据回查任务待办中的同号记录。 */
export function traceMissionHistory(query: FactQuery = {}): EntryRow[] {
  return dispatchFlow.traceMissions(query)
}

/** 开具收队定位收据并领取处置（结果回写任务待办，可同时生成总结）。 */
export function claimDispatch(input: ClaimInput): ClaimResult {
  return dispatchFlow.claim(input)
}

/** 登记迟到的已签值班簿，自动比对既有收据的身份事实。 */
export function receiveDutyLogEvidence(input: DutyLogInput): DutyLogResult {
  return dispatchFlow.receiveDutyLog(input)
}

/** 继续确认：核查原认领能否续办，或需要哪个站重认。 */
export function inspectDispatchClaim(receiptId: string): ClaimInspection {
  return dispatchFlow.inspectClaim(receiptId)
}

/** 核查通过后续办原认领。 */
export function continueOriginalClaim(receiptId: string, actor?: string): ClaimInspection {
  return dispatchFlow.continueOriginalClaim(receiptId, actor)
}

/** 办完原认领。 */
export function completeOriginalClaim(receiptId: string, actor?: string): ClaimResult & { receipt?: DispatchReceipt } {
  return dispatchFlow.completeOriginalClaim(receiptId, actor)
}

/** 把已受理处置转给另一站再核，生成接收站新收据。 */
export function transferDispatchClaim(input: TransferInput): TransferResult {
  return dispatchFlow.transferClaim(input)
}

/** 接收站凭本站值班簿完成重认。 */
export function reclaimDispatch(input: ReclaimInput): ClaimResult {
  return dispatchFlow.reclaimDispatch(input)
}

/** 列出收队定位收据（可按站点/状态/编号过滤）。 */
export function listDispatchReceipts(filter: { station?: string; status?: ReceiptStatus; missionNo?: string } = {}): DispatchReceipt[] {
  return dispatchFlow.listReceipts(filter)
}

/** 按站点、原报警时间、所用值班簿查询各站收队总结及其收据/任务。 */
export function queryDebriefSources(query: SourceQuery = {}): DebriefSourceMatch[] {
  return dispatchFlow.queryDebriefSources(query)
}

/** 重置出动核对台：收据台账清空，任务/总结回到示例数据。 */
export function resetDispatchConsole(): void {
  resetDispatchLedger()
  resetRows('mission')
  resetRows('debrief')
  // 同步刷新数据层缓存引用（resetRows 已写缓存，这里仅确保台账缓存一致）。
  saveDispatchLedger(getDispatchLedger())
}

export interface M27ScenarioResult {
  firstSubmit: ActionResult
  duplicateResend: ActionResult
  stationB: ActionResult
  stationARow?: EntryRow
  stationBRow?: EntryRow
  claim: ClaimResult
  lateDutyLog: DutyLogResult
  inspection: ClaimInspection
}

/**
 * 载入题述 M27 双站情景（幂等：重复点击不会制造重复任务或重复收据）：
 * A 站 M27 同一报警时间重发相同手机提交 → 只登记一条；
 * B 站凭 B 站值班簿、不同报警时间与现场编号独立登记 M27；
 * A 站收队领取历史 M27 并取得受理号；迟到的 B 站已签值班簿入账并给出核查结论。
 */
export function loadM27Scenario(): M27ScenarioResult {
  const stationA = {
    [MISSION_NO_FIELD]: 'M27',
    [ALARM_TIME_FIELD]: '2026-12-06 08:10',
    事故类型: '两车相撞救援',
    事发地点: 'A 站辖区绕城东段',
    负责人: 'A站值班员·周明',
    站点: 'A站',
    值班簿: 'A站值班簿-20261206',
    现场编号: 'XA-M27-01',
    附注: '手机旧提交恢复',
  }
  const stationB = {
    [MISSION_NO_FIELD]: 'M27',
    [ALARM_TIME_FIELD]: '2026-12-06 09:42',
    事故类型: '两车相撞救援',
    事发地点: 'B 站辖区临港匝道',
    负责人: 'B站值班员·李海',
    站点: 'B站',
    值班簿: 'B站值班簿-20261206',
    现场编号: 'XB-M27-02',
    附注: 'B站值班簿补录',
  }

  const firstSubmit = createEntry('mission', stationA, { submitToken: 'PHONE-M27-A-001' })
  const duplicateResend = createEntry('mission', { ...stationA, 附注: '手机恢复旧提交重发' }, { submitToken: 'PHONE-M27-A-001' })
  const stationBResult = createEntry('mission', stationB, { submitToken: 'PHONE-M27-B-001' })

  const stationARow = traceMissionHistory({
    missionNo: 'M27',
    alarmTime: stationA[ALARM_TIME_FIELD],
    station: 'A站',
    dutyLog: stationA['值班簿'],
  })[0]
  const stationBRow = traceMissionHistory({
    missionNo: 'M27',
    alarmTime: stationB[ALARM_TIME_FIELD],
    station: 'B站',
    dutyLog: stationB['值班簿'],
  })[0]

  const claim = claimDispatch({
    missionId: stationARow?.id,
    facts: stationARow
      ? undefined
      : { missionNo: 'M27', alarmTime: stationA[ALARM_TIME_FIELD], station: 'A站', dutyLog: stationA['值班簿'] },
    claimant: 'A站收队·周明',
    createDebrief: true,
    experience: 'A 站 M27 出动处置完成，凭收队定位收据核对编号、报警时间与 A 站值班簿。',
    note: '情景载入：A 站收队已领取历史 M27 处置',
  })

  const lateDutyLog = receiveDutyLogEvidence({
    logNo: stationB['值班簿'],
    station: 'B站',
    signedBy: 'B站值班长·陈签',
    signed: true,
    missionNo: 'M27',
    alarmTime: stationB[ALARM_TIME_FIELD],
    sceneNo: stationB['现场编号'],
    note: '另一张已签值班簿迟到',
  })

  const inspection = claim.receipt
    ? inspectDispatchClaim(claim.receipt.receiptNo)
    : ({ ok: false, message: 'A 站收据未生成', canContinue: false, checks: [], conflicts: [], conclusion: '' } as ClaimInspection)

  return {
    firstSubmit,
    duplicateResend,
    stationB: stationBResult,
    stationARow,
    stationBRow,
    claim,
    lateDutyLog,
    inspection,
  }
}

// 兼容按业务名词直接调用的别名，方便仓外验收脚本以中文语义接入。
export const 登记出动 = createEntry
export const 回查同号任务 = traceMissionHistory
export const 领取处置开具收据 = claimDispatch
export const 登记迟到值班簿 = receiveDutyLogEvidence
export const 核查原认领 = inspectDispatchClaim
export const 续办原认领 = continueOriginalClaim
export const 办结原认领 = completeOriginalClaim
export const 转给另一站再核 = transferDispatchClaim
export const 另一站重认 = reclaimDispatch
export const 按来源查总结 = queryDebriefSources
