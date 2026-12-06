import type { EntryRow } from '@/data/types'
import {
  ACCEPTED_NO_FIELD,
  CLAIM_LOG_FIELD,
  CLAIM_OWNER_FIELD,
  CLAIM_STATUS_FIELD,
  CLAIM_STATION_FIELD,
  DUTY_LOG_FIELD,
  DUTY_LOG_FIELD_ALIASES,
  ORIGINAL_ALARM_FIELD,
  ORIGINAL_ALARM_FIELD_ALIASES,
  RECEIPT_NO_FIELD,
  RECEIPT_NO_FIELD_ALIASES,
  SCENE_NO_FIELD,
  SCENE_NO_FIELD_ALIASES,
  STATION_FIELD,
  STATION_FIELD_ALIASES,
  SUMMARY_CONFIRM_FIELD,
  SUMMARY_NO_FIELD,
  classifyDispatchEvidence,
  cleanText,
  describeEvidence,
  dispatchKey,
  evidenceFromRow,
  filterMissionsByFacts,
  isSameDispatch,
  matchEvidenceQuery,
  normalizeAlarmTime,
  normalizeStation,
  pickField,
  sameStation,
  type DispatchEvidence,
  type FactQuery,
} from './dispatch-identity'

/**
 * 收队定位收据与出动认领流转（纯领域引擎）
 * ----------------------------------------
 * 收队总结跨模块不再只凭「任务编号」字符串挂钩：每张收据都钉住
 * （原编号、原报警时间、站点、所用值班簿、现场编号），
 * 开具/核查/转站/重认/总结确认的结果统一回写到任务待办行与总结行。
 */

export type ReceiptStatus =
  | '已认领' // 收据已开具，A 站领取处置并拿到受理号
  | '归属待核' // 迟到已签值班簿引发归属疑问
  | '原认领续办' // 核查通过，原认领继续办理
  | '已办结' // 原认领办完
  | '已转出待重认' // 原站把已受理处置转给另一站
  | '转站再核中' // 接收站持有新收据，等待重认
  | '已重认' // 接收站完成重认

export interface ReceiptEvent {
  at: string
  type: 'CLAIM' | 'DUTY_LOG' | 'INSPECT' | 'CONTINUE' | 'COMPLETE' | 'TRANSFER' | 'RECLAIM' | 'DEBRIEF_CONFIRM'
  actor?: string
  detail: string
}

export interface TransferRecord {
  fromStation: string
  toStation: string
  dutyLog: string
  alarmTime: string
  sceneNo: string
  reason: string
  actor?: string
  at: string
  targetReceiptNo: string
}

export interface DispatchReceipt {
  receiptNo: string
  missionId: number
  missionNo: string
  /** 两边沿用的既有报警时间（不做格式改造）。 */
  alarmTime: string
  /** 归一化站点令牌。 */
  station: string
  /** 站点原始文案，如「A站」。 */
  stationLabel: string
  dutyLog: string
  sceneNo: string
  /** 指挥中心受理号（已受理处置的案件号，转站时沿用）。 */
  acceptedNo: string
  claimNo: string
  claimant: string
  status: ReceiptStatus
  debriefId?: number
  debriefNo?: string
  /** 转站链：本收据由哪张收据转出 / 转出到哪张收据。 */
  originReceiptNo?: string
  transfer?: TransferRecord
  debriefConfirmedAt?: string
  events: ReceiptEvent[]
  createdAt: string
  updatedAt: string
}

/** 迟到的、已签署的值班簿证据。 */
export interface DutyLogEvidence {
  id: string
  /** 值班簿标识（编号或名称），即站点证据之一。 */
  logNo: string
  station: string
  stationLabel: string
  signedBy?: string
  signed: boolean
  missionNo?: string
  alarmTime?: string
  sceneNo?: string
  arrivedAt: string
  note?: string
}

export interface PhoneSubmissionRecord {
  token: string
  missionNo: string
  alarmTime: string
  station: string
  rowId: number
  at: string
  duplicated: boolean
}

export interface DispatchLedger {
  receipts: DispatchReceipt[]
  dutyLogs: DutyLogEvidence[]
  submissions: PhoneSubmissionRecord[]
  seq: number
}

export function emptyLedger(): DispatchLedger {
  return { receipts: [], dutyLogs: [], submissions: [], seq: 0 }
}

export interface DispatchStore {
  getMissionRows(): EntryRow[]
  saveMissionRows(rows: EntryRow[]): void
  getDebriefRows(): EntryRow[]
  saveDebriefRows(rows: EntryRow[]): void
  getLedger(): DispatchLedger
  saveLedger(ledger: DispatchLedger): void
}

export interface FlowResult {
  ok: boolean
  message: string
}

export interface ClaimInput {
  missionId?: number
  /** 按真实事实定位（编号+报警时间+站点证据）；与 missionId 二选一。 */
  facts?: FactQuery
  missionNo?: string
  alarmTime?: string
  station?: string
  dutyLog?: string
  sceneNo?: string
  claimant?: string
  acceptedNo?: string
  receiptNo?: string
  debriefNo?: string
  experience?: string
  improvement?: string
  note?: string
  actor?: string
  /** 开具收据时是否同时生成一条收队总结并挂钩。默认 true。 */
  createDebrief?: boolean
}

export interface ClaimResult extends FlowResult {
  duplicated?: boolean
  receipt?: DispatchReceipt
  mission?: EntryRow
  debrief?: EntryRow
}

export interface DutyLogInput {
  logNo: string
  station: string
  signedBy?: string
  signed?: boolean
  missionNo?: string
  alarmTime?: string
  sceneNo?: string
  note?: string
  actor?: string
}

export interface DutyLogResult extends FlowResult {
  evidence?: DutyLogEvidence
  conflicts: DispatchReceipt[]
  corroborated: DispatchReceipt[]
  separate: DispatchReceipt[]
}

export interface InspectionCheck {
  label: string
  pass: boolean
  detail: string
}

export interface ClaimInspection extends FlowResult {
  receipt?: DispatchReceipt
  canContinue: boolean
  pendingReclaimStation?: string
  checks: InspectionCheck[]
  conflicts: DutyLogEvidence[]
  conclusion: string
}

export interface TransferInput {
  receiptId: string
  toStation: string
  dutyLog?: string
  alarmTime?: string
  sceneNo?: string
  reason?: string
  actor?: string
  claimant?: string
  createDebrief?: boolean
}

export interface TransferResult extends FlowResult {
  original?: DispatchReceipt
  receipt?: DispatchReceipt
  debrief?: EntryRow
}

export interface ReclaimInput {
  receiptId: string
  claimant: string
  note?: string
  actor?: string
}

export interface SourceQuery extends FactQuery {
  receiptNo?: string
}

export interface DebriefSourceMatch {
  debrief: EntryRow
  receipt: DispatchReceipt | null
  mission: EntryRow | null
}

export function timestampText(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function compactTimestamp(date = new Date()): string {
  return timestampText(date).replace(/[-: ]/g, '')
}

function receiptEvidence(receipt: DispatchReceipt): DispatchEvidence {
  return {
    missionNo: receipt.missionNo,
    alarmTime: receipt.alarmTime,
    station: receipt.station,
    dutyLog: receipt.dutyLog,
    sceneNo: receipt.sceneNo,
    submitToken: '',
  }
}

function nextId(rows: EntryRow[]): number {
  return Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
}

function fail(message: string): ClaimResult {
  return { ok: false, message }
}

/**
 * 出动身份与收队流转引擎。所有持久化都经过 DispatchStore，
 * 便于在浏览器 localStorage 与纯内存测试之间复用同一套规则。
 */
export class DispatchFlow {
  constructor(private readonly store: DispatchStore) {}

  // ---------- 回查 ----------

  traceMissions(query: FactQuery = {}): EntryRow[] {
    return filterMissionsByFacts(this.store.getMissionRows(), query)
  }

  listReceipts(filter: { station?: string; status?: ReceiptStatus; missionNo?: string } = {}): DispatchReceipt[] {
    return this.store
      .getLedger()
      .receipts.filter((receipt) => {
        if (filter.station && !sameStation(filter.station, receipt.stationLabel || receipt.station)) return false
        if (filter.status && receipt.status !== filter.status) return false
        if (filter.missionNo && cleanText(filter.missionNo) !== receipt.missionNo) return false
        return true
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
  }

  getReceipt(receiptNo: string): DispatchReceipt | undefined {
    return this.store.getLedger().receipts.find((item) => item.receiptNo === receiptNo)
  }

  /** 按站点、原报警时间、所用值班簿回查各站收队总结，保证同号不串站。 */
  queryDebriefSources(query: SourceQuery = {}): DebriefSourceMatch[] {
    const ledger = this.store.getLedger()
    const missions = this.store.getMissionRows()
    return this.store
      .getDebriefRows()
      .map((debrief) => {
        const evidence: DispatchEvidence = {
          missionNo: pickField(debrief as Record<string, unknown>, ['任务编号', '任务号', '关联任务编号']),
          alarmTime: normalizeAlarmTime(pickField(debrief as Record<string, unknown>, ORIGINAL_ALARM_FIELD_ALIASES)),
          station: normalizeStation(pickField(debrief as Record<string, unknown>, STATION_FIELD_ALIASES.concat([CLAIM_STATION_FIELD]))),
          dutyLog: pickField(debrief as Record<string, unknown>, DUTY_LOG_FIELD_ALIASES.concat([CLAIM_LOG_FIELD])),
          sceneNo: pickField(debrief as Record<string, unknown>, SCENE_NO_FIELD_ALIASES),
          submitToken: '',
        }
        if (!matchEvidenceQuery(evidence, query)) return null
        const receiptNo = pickField(debrief as Record<string, unknown>, RECEIPT_NO_FIELD_ALIASES)
        const receipt =
          ledger.receipts.find((item) => item.receiptNo === receiptNo) ??
          ledger.receipts.find((item) => Number(item.debriefId) === Number(debrief.id)) ??
          null
        const mission = receipt
          ? missions.find((row) => Number(row.id) === Number(receipt.missionId)) ?? null
          : filterMissionsByFacts(missions, {
              missionNo: evidence.missionNo,
              alarmTime: evidence.alarmTime,
              station: evidence.station,
              dutyLog: evidence.dutyLog,
            })[0] ?? null
        return { debrief, receipt, mission } as DebriefSourceMatch
      })
      .filter((item): item is DebriefSourceMatch => item !== null)
  }

  // ---------- 认领 / 开具收队定位收据 ----------

  claim(input: ClaimInput): ClaimResult {
    const rows = this.store.getMissionRows()
    let target: EntryRow | undefined
    if (input.missionId !== undefined && input.missionId !== null) {
      target = rows.find((row) => Number(row.id) === Number(input.missionId))
    } else if (input.facts) {
      const matches = filterMissionsByFacts(rows, input.facts)
      if (matches.length === 0) {
        return fail(`没有找到同时符合任务编号、报警时间与站点证据的任务（${describeEvidence(input.facts)}），不能开具收队定位收据`)
      }
      if (matches.length > 1) {
        return fail(`同号任务按现有事实命中 ${matches.length} 条，请补充站点、值班簿或现场编号后再定位，避免错位到另一站`)
      }
      target = matches[0]
    } else {
      return fail('认领处置需要指定任务 id，或提供任务编号+报警时间+站点证据')
    }
    if (!target) {
      return fail(`没有找到编号为 ${input.missionId} 的任务待办`)
    }

    const rowEvidence = evidenceFromRow(target)
    const evidence: DispatchEvidence = {
      missionNo: cleanText(input.missionNo) || rowEvidence.missionNo,
      alarmTime: normalizeAlarmTime(input.alarmTime) || rowEvidence.alarmTime,
      station: normalizeStation(input.station) || rowEvidence.station,
      dutyLog: cleanText(input.dutyLog) || rowEvidence.dutyLog,
      sceneNo: cleanText(input.sceneNo) || rowEvidence.sceneNo,
      submitToken: rowEvidence.submitToken,
    }
    if (!evidence.missionNo || !evidence.alarmTime) {
      return fail('认领定位失败：原编号与原报警时间缺一不可')
    }
    const stationLabel =
      cleanText(input.station) ||
      cleanText(target[STATION_FIELD]) ||
      (evidence.station ? `${evidence.station}站` : '')
    const claimant = cleanText(input.claimant) || cleanText(target['负责人']) || '收队负责人'
    const now = timestampText()
    const compact = compactTimestamp()

    const ledger = this.store.getLedger()
    const identityKey = dispatchKey(evidence)
    const existing = ledger.receipts.find((receipt) => dispatchKey(receiptEvidence(receipt)) === identityKey)
    if (existing) {
      const mission = this.patchMission(target.id, {
        [RECEIPT_NO_FIELD]: existing.receiptNo,
        [ACCEPTED_NO_FIELD]: existing.acceptedNo,
        [CLAIM_STATUS_FIELD]: existing.status,
        [CLAIM_STATION_FIELD]: existing.stationLabel || stationLabel,
        [CLAIM_LOG_FIELD]: existing.dutyLog,
        [CLAIM_OWNER_FIELD]: existing.claimant,
      })
      const updatedMission = mission.find((row) => Number(row.id) === Number(target!.id))
      return {
        ok: true,
        duplicated: true,
        message: `该出动已开具收队定位收据 ${existing.receiptNo}（受理号 ${existing.acceptedNo}），原认领继续有效，不重复开收据`,
        receipt: existing,
        mission: updatedMission,
      }
    }

    ledger.seq += 1
    const seq = String(ledger.seq).padStart(2, '0')
    const receiptNo = input.receiptNo || `SJ-${evidence.station || 'X'}-${evidence.missionNo}-${compact}-${seq}`
    const acceptedNo = input.acceptedNo || `SL-${compact.slice(0, 8)}-${evidence.station || 'X'}-${evidence.missionNo}-${seq}`
    const claimNo = `RL-${evidence.station || 'X'}-${evidence.missionNo}-${seq}`

    const receipt: DispatchReceipt = {
      receiptNo,
      missionId: Number(target.id),
      missionNo: evidence.missionNo,
      alarmTime: evidence.alarmTime,
      station: evidence.station,
      stationLabel,
      dutyLog: evidence.dutyLog,
      sceneNo: evidence.sceneNo,
      acceptedNo,
      claimNo,
      claimant,
      status: '已认领',
      events: [
        {
          at: now,
          type: 'CLAIM',
          actor: input.actor || claimant,
          detail: `${stationLabel || '本站'}收队领取历史 ${evidence.missionNo} 处置，凭（${describeEvidence(evidence)}）开具收队定位收据，取得受理号 ${acceptedNo}`,
        },
      ],
      createdAt: now,
      updatedAt: now,
    }
    ledger.receipts.push(receipt)
    this.store.saveLedger(ledger)

    // 确认结果回写到任务待办：同一收据号把待办与总结清单绑成同一次出动。
    const missionRows = this.patchMission(target.id, {
      [STATION_FIELD]: stationLabel || cleanText(target[STATION_FIELD]),
      [DUTY_LOG_FIELD]: evidence.dutyLog || cleanText(target[DUTY_LOG_FIELD]),
      [SCENE_NO_FIELD]: evidence.sceneNo || cleanText(target[SCENE_NO_FIELD]),
      [RECEIPT_NO_FIELD]: receiptNo,
      [ACCEPTED_NO_FIELD]: acceptedNo,
      [CLAIM_STATION_FIELD]: stationLabel,
      [CLAIM_LOG_FIELD]: evidence.dutyLog,
      [CLAIM_OWNER_FIELD]: claimant,
      [CLAIM_STATUS_FIELD]: '已认领',
    })
    const updatedMission = missionRows.find((row) => Number(row.id) === Number(target!.id))

    let debrief: EntryRow | undefined
    if (input.createDebrief !== false) {
      const debriefRows = this.store.getDebriefRows()
      const debriefId = nextId(debriefRows)
      const debriefNo = input.debriefNo || `DEBR-${evidence.missionNo}-${evidence.station || 'X'}-${seq}`
      debrief = {
        id: debriefId,
        status: '待确认',
        pending: true,
        abnormal: false,
        总结编号: debriefNo,
        任务编号: evidence.missionNo,
        经验记录:
          cleanText(input.experience) ||
          `收队定位收据 ${receiptNo}：${stationLabel || '本站'} ${evidence.missionNo}（报警时间 ${evidence.alarmTime}${
            evidence.dutyLog ? `，值班簿 ${evidence.dutyLog}` : ''
          }${evidence.sceneNo ? `，现场编号 ${evidence.sceneNo}` : ''}）同一次出动的收队总结`,
        改进建议: cleanText(input.improvement),
        负责人: claimant,
        [STATION_FIELD]: stationLabel,
        [ORIGINAL_ALARM_FIELD]: evidence.alarmTime,
        [DUTY_LOG_FIELD]: evidence.dutyLog,
        [SCENE_NO_FIELD]: evidence.sceneNo,
        [RECEIPT_NO_FIELD]: receiptNo,
        [ACCEPTED_NO_FIELD]: acceptedNo,
        [CLAIM_STATUS_FIELD]: '已认领',
        附注: cleanText(input.note) || `关联任务 #${target.id}；收队定位收据 ${receiptNo}；受理号 ${acceptedNo}`,
      }
      this.store.saveDebriefRows([...debriefRows, debrief])
      receipt.debriefId = debriefId
      receipt.debriefNo = debriefNo
      receipt.updatedAt = timestampText()
      this.store.saveLedger(ledger)
    }

    return {
      ok: true,
      message: `已领取 ${evidence.missionNo} 处置并取得受理号 ${acceptedNo}，收队定位收据 ${receiptNo} 已回写任务待办${debrief ? `，并生成总结 ${String(debrief['总结编号'])}` : ''}`,
      receipt,
      mission: updatedMission,
      debrief,
    }
  }

  // ---------- 迟到的已签值班簿 ----------

  receiveDutyLog(input: DutyLogInput): DutyLogResult {
    const logNo = cleanText(input.logNo)
    const stationLabel = cleanText(input.station)
    if (!logNo || !stationLabel) {
      return { ok: false, message: '登记值班簿需要值班簿标识与站点', conflicts: [], corroborated: [], separate: [] }
    }
    const ledger = this.store.getLedger()
    const duplicatedLog = ledger.dutyLogs.find((item) => item.logNo === logNo && item.stationLabel === stationLabel)
    if (duplicatedLog) {
      return {
        ok: true,
        message: `值班簿 ${logNo} 已登记过（${duplicatedLog.arrivedAt}），不重复入账`,
        evidence: duplicatedLog,
        conflicts: [],
        corroborated: [],
        separate: [],
      }
    }

    ledger.seq += 1
    const now = timestampText()
    const evidence: DutyLogEvidence = {
      id: `LOG-${String(ledger.seq).padStart(3, '0')}`,
      logNo,
      station: normalizeStation(stationLabel),
      stationLabel,
      signedBy: cleanText(input.signedBy) || undefined,
      signed: input.signed !== false,
      missionNo: cleanText(input.missionNo) || undefined,
      alarmTime: normalizeAlarmTime(input.alarmTime) || undefined,
      sceneNo: cleanText(input.sceneNo) || undefined,
      arrivedAt: now,
      note: cleanText(input.note) || undefined,
    }
    ledger.dutyLogs.push(evidence)

    const logEvidence: DispatchEvidence = {
      missionNo: evidence.missionNo ?? '',
      alarmTime: evidence.alarmTime ?? '',
      station: evidence.station,
      dutyLog: logNo,
      sceneNo: evidence.sceneNo ?? '',
      submitToken: '',
    }

    const conflicts: DispatchReceipt[] = []
    const corroborated: DispatchReceipt[] = []
    const separate: DispatchReceipt[] = []
    const touchedMissionIds = new Set<number>()

    for (const receipt of ledger.receipts) {
      if (evidence.missionNo && receipt.missionNo !== evidence.missionNo) continue
      const verdict = classifyDispatchEvidence(receiptEvidence(receipt), logEvidence)
      if (verdict === 'same') {
        corroborated.push(receipt)
        receipt.events.push({
          at: now,
          type: 'DUTY_LOG',
          actor: input.actor || evidence.signedBy,
          detail: `迟到的已签值班簿 ${logNo}（${stationLabel}${evidence.signedBy ? `，签簿人 ${evidence.signedBy}` : ''}）与收据定位一致，佐证原认领归属`,
        })
      } else if (verdict === 'conflict') {
        conflicts.push(receipt)
        if (receipt.status === '已认领' || receipt.status === '原认领续办') {
          receipt.status = '归属待核'
        }
        receipt.events.push({
          at: now,
          type: 'DUTY_LOG',
          actor: input.actor || evidence.signedBy,
          detail: `迟到已签值班簿 ${logNo} 显示同号 ${receipt.missionNo}、同报警时间 ${receipt.alarmTime} 的登记可能来自 ${stationLabel}，与收据 ${receipt.receiptNo}（${receipt.stationLabel || receipt.station || '站点未钉'}）的站点证据不相容，转入归属待核`,
        })
        touchedMissionIds.add(receipt.missionId)
        this.patchMission(receipt.missionId, { [CLAIM_STATUS_FIELD]: '归属待核' })
      } else {
        separate.push(receipt)
        receipt.events.push({
          at: now,
          type: 'DUTY_LOG',
          actor: input.actor || evidence.signedBy,
          detail: `迟到值班簿 ${logNo} 的报警时间/站点证据（${describeEvidence(logEvidence)}）对应另一笔独立出动，不改变收据 ${receipt.receiptNo} 的原认领归属`,
        })
      }
      receipt.updatedAt = now
    }

    this.store.saveLedger(ledger)
    if (touchedMissionIds.size) {
      // patchMission 已逐次落盘；这里确保台账与待办一致。
      this.store.saveMissionRows(this.store.getMissionRows())
    }

    let message = `已登记迟到${evidence.signed ? '已签' : ''}值班簿 ${logNo}（${stationLabel}）`
    if (conflicts.length) {
      message += `；发现 ${conflicts.length} 张收据存在站点归属冲突，需核查原认领续办或转${stationLabel}再核`
    } else if (corroborated.length) {
      message += '；与既有收队定位收据一致，佐证原归属'
    } else if (separate.length) {
      message += '；与既有同号收据分属不同报警时间/站点，按独立出动保留'
    }
    return { ok: true, message, evidence, conflicts, corroborated, separate }
  }

  // ---------- 核查原认领能否续办 ----------

  inspectClaim(receiptId: string): ClaimInspection {
    const ledger = this.store.getLedger()
    const receipt = ledger.receipts.find((item) => item.receiptNo === receiptId)
    if (!receipt) {
      return { ok: false, message: `没有找到收据 ${receiptId}`, canContinue: false, checks: [], conflicts: [], conclusion: '' }
    }
    const checks: InspectionCheck[] = []
    const mission = this.store.getMissionRows().find((row) => Number(row.id) === receipt.missionId)
    if (mission) {
      const consistent = isSameDispatch(evidenceFromRow(mission), receiptEvidence(receipt))
      checks.push({
        label: '收据与任务待办的身份事实一致',
        pass: consistent,
        detail: consistent
          ? `任务 #${mission.id} 的编号/报警时间/站点证据与收据 ${receipt.receiptNo} 一致`
          : `任务 #${mission.id} 现存事实（${describeEvidence(evidenceFromRow(mission))}）与收据（${describeEvidence(receiptEvidence(receipt))}）不一致`,
      })
    } else {
      checks.push({ label: '收据关联的任务待办存在', pass: false, detail: `任务 #${receipt.missionId} 已不在任务登记中` })
    }

    const conflictingLogs: DutyLogEvidence[] = []
    const supportingLogs: DutyLogEvidence[] = []
    for (const log of ledger.dutyLogs) {
      if (log.missionNo && log.missionNo !== receipt.missionNo) continue
      const logEvidence: DispatchEvidence = {
        missionNo: log.missionNo ?? receipt.missionNo,
        alarmTime: normalizeAlarmTime(log.alarmTime) || receipt.alarmTime,
        station: log.station,
        dutyLog: log.logNo,
        sceneNo: log.sceneNo ?? '',
        submitToken: '',
      }
      const verdict = classifyDispatchEvidence(receiptEvidence(receipt), logEvidence)
      if (verdict === 'same') {
        supportingLogs.push(log)
        checks.push({ label: `值班簿 ${log.logNo} 佐证原认领`, pass: true, detail: `${log.stationLabel}${log.signedBy ? ` / 签簿人 ${log.signedBy}` : ''} 的报警时间与站点证据一致` })
      } else if (verdict === 'conflict') {
        conflictingLogs.push(log)
        const unpinned = !receipt.station && !receipt.dutyLog
        checks.push({
          label: `值班簿 ${log.logNo} 指向${log.stationLabel || '另一站点'}`,
          pass: false,
          detail: unpinned
            ? `原收据未钉站点证据；迟到已签值班簿显示同号 ${receipt.missionNo}、同报警时间 ${receipt.alarmTime} 的登记可能来自 ${log.stationLabel}（${log.logNo}）`
            : `同号 ${receipt.missionNo}、同报警时间 ${receipt.alarmTime}，站点证据为 ${log.stationLabel}（${log.logNo}），与收据 ${receipt.stationLabel || receipt.station} 不相容`,
        })
      } else if (log.alarmTime) {
        checks.push({
          label: `值班簿 ${log.logNo} 属于独立出动`,
          pass: true,
          detail: `其报警时间 ${normalizeAlarmTime(log.alarmTime)} 与收据报警时间 ${receipt.alarmTime} 不同，不构成归属冲突`,
        })
      }
    }

    const missionConsistent = checks[0]?.pass ?? false
    const canContinue = missionConsistent && conflictingLogs.length === 0
    const pendingStation = conflictingLogs
      .map((log) => log.stationLabel || log.station)
      .find(Boolean)
    const conclusion = canContinue
      ? `核查通过：收据 ${receipt.receiptNo} 的原认领（${receipt.stationLabel || receipt.station}，受理号 ${receipt.acceptedNo}）与任务事实及值班簿证据相符，原认领可以续办并办结；其他站点的同号出动按各自报警时间与值班簿独立保留。`
      : `核查未通过：迟到已签值班簿显示该处置可能归属 ${pendingStation || '另一站点'}，原认领不能直接续办；可将受理号 ${receipt.acceptedNo} 转给 ${pendingStation || '另一站'} 再核，由该站重认后办结。`

    receipt.events.push({ at: timestampText(), type: 'INSPECT', detail: `继续确认核查：${canContinue ? '原认领可续办' : `需 ${pendingStation || '另一站'} 重认`}` })
    receipt.updatedAt = timestampText()
    this.store.saveLedger(ledger)

    return { ok: true, receipt, canContinue, pendingReclaimStation: pendingStation, checks, conflicts: conflictingLogs, conclusion, message: conclusion }
  }

  /** 继续确认：核查通过才允许原认领续办。 */
  continueOriginalClaim(receiptId: string, actor?: string): ClaimInspection {
    const inspection = this.inspectClaim(receiptId)
    if (!inspection.ok || !inspection.receipt) return inspection
    if (!inspection.canContinue) {
      return { ...inspection, ok: false, message: inspection.conclusion }
    }
    const ledger = this.store.getLedger()
    const receipt = ledger.receipts.find((item) => item.receiptNo === receiptId)
    if (!receipt) return inspection
    receipt.status = '原认领续办'
    receipt.events.push({ at: timestampText(), type: 'CONTINUE', actor: actor || receipt.claimant, detail: '原认领核查通过，继续办理本次收队处置' })
    receipt.updatedAt = timestampText()
    this.store.saveLedger(ledger)
    this.patchMission(receipt.missionId, { [CLAIM_STATUS_FIELD]: '原认领续办' })
    return { ...inspection, receipt, message: `原认领 ${receipt.receiptNo} 已续办：${inspection.conclusion}` }
  }

  /** 办完原认领（核查通过后）。 */
  completeOriginalClaim(receiptId: string, actor?: string): ClaimResult & { receipt?: DispatchReceipt } {
    const inspection = this.inspectClaim(receiptId)
    if (!inspection.ok || !inspection.receipt) return { ok: false, message: inspection.message }
    if (!inspection.canContinue) {
      return { ok: false, message: `${inspection.conclusion} 请先走「转给另一站再核」。` }
    }
    const ledger = this.store.getLedger()
    const receipt = ledger.receipts.find((item) => item.receiptNo === receiptId)
    if (!receipt) return { ok: false, message: `没有找到收据 ${receiptId}` }
    receipt.status = '已办结'
    receipt.events.push({ at: timestampText(), type: 'COMPLETE', actor: actor || receipt.claimant, detail: `原认领处置办完，受理号 ${receipt.acceptedNo} 闭环` })
    receipt.updatedAt = timestampText()
    this.store.saveLedger(ledger)
    this.patchMission(receipt.missionId, { [CLAIM_STATUS_FIELD]: '已办结', 收队处置状态: '已办结' })
    return { ok: true, receipt, message: `收据 ${receipt.receiptNo} 的原认领已办完，任务待办已回写「已办结」` }
  }

  // ---------- 转给另一站再核 ----------

  transferClaim(input: TransferInput): TransferResult {
    const ledger = this.store.getLedger()
    const original = ledger.receipts.find((item) => item.receiptNo === input.receiptId)
    if (!original) return { ok: false, message: `没有找到收据 ${input.receiptId}` }
    const toLabel = cleanText(input.toStation)
    if (!toLabel) return { ok: false, message: '转站需要指定接收站点' }
    if (sameStation(toLabel, original.stationLabel || original.station)) {
      return { ok: false, message: `接收站点 ${toLabel} 与原认领站点相同，无需转站` }
    }

    const toStationToken = normalizeStation(toLabel)
    const targetEvidence: DispatchEvidence = {
      missionNo: original.missionNo,
      alarmTime: normalizeAlarmTime(input.alarmTime) || original.alarmTime,
      station: toStationToken,
      dutyLog: cleanText(input.dutyLog),
      sceneNo: cleanText(input.sceneNo),
      submitToken: '',
    }

    // 优先把新收据定位到事实相符的另一站任务行（如 B 站独立 M27）；
    // 找不到时仍挂在原历史任务行上，由接收站重认后校正归属。
    const factMatches = filterMissionsByFacts(this.store.getMissionRows(), {
      missionNo: targetEvidence.missionNo,
      alarmTime: targetEvidence.alarmTime,
      station: targetEvidence.station,
      dutyLog: targetEvidence.dutyLog || undefined,
      sceneNo: targetEvidence.sceneNo || undefined,
    })
    let targetMissionId = original.missionId
    if (factMatches.length === 1) {
      targetMissionId = Number(factMatches[0].id)
      const rowEvidence = evidenceFromRow(factMatches[0])
      if (!targetEvidence.dutyLog) targetEvidence.dutyLog = rowEvidence.dutyLog
      if (!targetEvidence.sceneNo) targetEvidence.sceneNo = rowEvidence.sceneNo
      if (targetEvidence.alarmTime === original.alarmTime && rowEvidence.alarmTime) {
        targetEvidence.alarmTime = rowEvidence.alarmTime
      }
    } else if (factMatches.length > 1) {
      return { ok: false, message: '接收站事实命中多条同号任务，请补全值班簿/报警时间后再转' }
    }

    const now = timestampText()
    const compact = compactTimestamp()
    ledger.seq += 1
    const seq = String(ledger.seq).padStart(2, '0')
    const targetReceiptNo = `SJ-${toStationToken || 'X'}-${original.missionNo}-${compact}-${seq}`

    original.status = '已转出待重认'
    original.transfer = {
      fromStation: original.stationLabel || original.station,
      toStation: toLabel,
      dutyLog: targetEvidence.dutyLog,
      alarmTime: targetEvidence.alarmTime,
      sceneNo: targetEvidence.sceneNo,
      reason: cleanText(input.reason) || '迟到值班簿表明先前登记可能来自接收站',
      actor: input.actor,
      at: now,
      targetReceiptNo,
    }
    original.events.push({
      at: now,
      type: 'TRANSFER',
      actor: input.actor || original.claimant,
      detail: `已受理处置（受理号 ${original.acceptedNo}）从 ${original.stationLabel || original.station} 转给 ${toLabel} 再核：${original.transfer.reason}；新收据 ${targetReceiptNo}`,
    })
    original.updatedAt = now

    const targetReceipt: DispatchReceipt = {
      receiptNo: targetReceiptNo,
      missionId: targetMissionId,
      missionNo: original.missionNo,
      alarmTime: targetEvidence.alarmTime,
      station: toStationToken,
      stationLabel: toLabel,
      dutyLog: targetEvidence.dutyLog,
      sceneNo: targetEvidence.sceneNo,
      acceptedNo: original.acceptedNo, // 同一已受理案件，受理号沿用
      claimNo: `RL-${toStationToken || 'X'}-${original.missionNo}-${seq}`,
      claimant: cleanText(input.claimant),
      status: '转站再核中',
      originReceiptNo: original.receiptNo,
      events: [
        {
          at: now,
          type: 'TRANSFER',
          actor: input.actor,
          detail: `接收 ${original.receiptNo} 转来的 ${original.missionNo} 处置（受理号 ${original.acceptedNo}），按（${describeEvidence(targetEvidence)}）等待 ${toLabel} 重认`,
        },
      ],
      createdAt: now,
      updatedAt: now,
    }
    ledger.receipts.push(targetReceipt)
    this.store.saveLedger(ledger)

    // 原站待办保留原收据与「已转出」痕迹；接收站任务待办回写新收据。
    this.patchMission(original.missionId, { [CLAIM_STATUS_FIELD]: '已转出待重认' })
    this.patchMission(targetMissionId, {
      [STATION_FIELD]: toLabel,
      [DUTY_LOG_FIELD]: targetEvidence.dutyLog,
      [SCENE_NO_FIELD]: targetEvidence.sceneNo,
      [RECEIPT_NO_FIELD]: targetReceiptNo,
      [ACCEPTED_NO_FIELD]: original.acceptedNo,
      [CLAIM_STATION_FIELD]: toLabel,
      [CLAIM_LOG_FIELD]: targetEvidence.dutyLog,
      [CLAIM_STATUS_FIELD]: '转站再核中',
    })

    let debrief: EntryRow | undefined
    if (input.createDebrief !== false) {
      const debriefRows = this.store.getDebriefRows()
      const debriefId = nextId(debriefRows)
      const debriefNo = `DEBR-${original.missionNo}-${toStationToken || 'X'}-${seq}`
      debrief = {
        id: debriefId,
        status: '待确认',
        pending: true,
        abnormal: false,
        总结编号: debriefNo,
        任务编号: original.missionNo,
        经验记录: `转站再核总结（收据 ${targetReceiptNo}，源自 ${original.receiptNo}）：${toLabel} 依据值班簿 ${targetEvidence.dutyLog || '—'}、报警时间 ${targetEvidence.alarmTime} 核实 ${original.missionNo} 出动归属。`,
        改进建议: '',
        负责人: cleanText(input.claimant) || toLabel,
        [STATION_FIELD]: toLabel,
        [ORIGINAL_ALARM_FIELD]: targetEvidence.alarmTime,
        [DUTY_LOG_FIELD]: targetEvidence.dutyLog,
        [SCENE_NO_FIELD]: targetEvidence.sceneNo,
        [RECEIPT_NO_FIELD]: targetReceiptNo,
        [ACCEPTED_NO_FIELD]: original.acceptedNo,
        [CLAIM_STATUS_FIELD]: '转站再核中',
        附注: `由 ${original.stationLabel || original.station} 收据 ${original.receiptNo} 转入；受理号 ${original.acceptedNo}`,
      }
      this.store.saveDebriefRows([...debriefRows, debrief])
      targetReceipt.debriefId = debriefId
      targetReceipt.debriefNo = debriefNo
      targetReceipt.updatedAt = timestampText()
      this.store.saveLedger(ledger)
    }

    return {
      ok: true,
      message: `已将受理号 ${original.acceptedNo} 的处置转给 ${toLabel} 再核，新收队定位收据 ${targetReceiptNo}（原收据 ${original.receiptNo} 保留为转出记录），等待 ${toLabel} 重认`,
      original,
      receipt: targetReceipt,
      debrief,
    }
  }

  /** 接收站依据本站值班簿完成重认，结果回写任务待办与总结。 */
  reclaimDispatch(input: ReclaimInput): ClaimResult {
    const claimant = cleanText(input.claimant)
    if (!claimant) return { ok: false, message: '重认需要记录重认人' }
    const ledger = this.store.getLedger()
    const receipt = ledger.receipts.find((item) => item.receiptNo === input.receiptId)
    if (!receipt) return { ok: false, message: `没有找到收据 ${input.receiptId}` }
    if (receipt.status === '已重认' || receipt.status === '已办结') {
      return { ok: true, duplicated: true, message: `收据 ${receipt.receiptNo} 已由 ${receipt.claimant} 重认，不重复登记`, receipt }
    }
    const now = timestampText()
    receipt.status = '已重认'
    receipt.claimant = claimant
    receipt.events.push({
      at: now,
      type: 'RECLAIM',
      actor: claimant,
      detail: `${receipt.stationLabel || receipt.station} 依据值班簿 ${receipt.dutyLog || '—'}、原报警时间 ${receipt.alarmTime}、现场编号 ${receipt.sceneNo || '—'} 完成重认`,
    })
    if (input.note) receipt.events.push({ at: now, type: 'RECLAIM', actor: claimant, detail: input.note })
    receipt.updatedAt = now
    this.store.saveLedger(ledger)

    this.patchMission(receipt.missionId, {
      [CLAIM_OWNER_FIELD]: claimant,
      [CLAIM_STATUS_FIELD]: '已重认',
      [CLAIM_STATION_FIELD]: receipt.stationLabel || receipt.station,
      [CLAIM_LOG_FIELD]: receipt.dutyLog,
    })
    if (receipt.debriefId !== undefined) {
      const debriefRows = this.store.getDebriefRows().map((row) =>
        Number(row.id) === Number(receipt.debriefId)
          ? { ...row, [CLAIM_STATUS_FIELD]: '已重认', 负责人: cleanText(row['负责人']) || claimant }
          : row,
      )
      this.store.saveDebriefRows(debriefRows)
    }
    return { ok: true, message: `${receipt.stationLabel || receipt.station} 已凭本站值班簿重认 ${receipt.missionNo}（收据 ${receipt.receiptNo}），任务待办与总结清单已同步`, receipt }
  }

  /** 收队总结执行「总结确认」后的跨模块回写（由 local-service 动作钩子调用）。 */
  applyDebriefConfirmation(debriefRow: EntryRow): void {
    const ledger = this.store.getLedger()
    const rowRecord = debriefRow as Record<string, unknown>
    const receiptNo = pickField(rowRecord, RECEIPT_NO_FIELD_ALIASES)
    let receipt = ledger.receipts.find((item) => item.receiptNo === receiptNo)
    if (!receipt) {
      const evidence = {
        missionNo: pickField(rowRecord, ['任务编号', '任务号']),
        alarmTime: normalizeAlarmTime(pickField(rowRecord, ORIGINAL_ALARM_FIELD_ALIASES)),
        station: normalizeStation(pickField(rowRecord, STATION_FIELD_ALIASES)),
        dutyLog: pickField(rowRecord, DUTY_LOG_FIELD_ALIASES),
        sceneNo: pickField(rowRecord, SCENE_NO_FIELD_ALIASES),
        submitToken: '',
      }
      receipt = ledger.receipts.find((item) => isSameDispatch(receiptEvidence(item), evidence))
    }
    if (!receipt) return
    const now = timestampText()
    receipt.debriefId = Number(debriefRow.id)
    receipt.debriefNo = cleanText(debriefRow['总结编号']) || receipt.debriefNo
    receipt.debriefConfirmedAt = now
    receipt.events.push({
      at: now,
      type: 'DEBRIEF_CONFIRM',
      actor: cleanText(debriefRow['负责人']),
      detail: `收队总结 ${receipt.debriefNo} 已确认，确认结果回写任务待办（收据 ${receipt.receiptNo}）`,
    })
    receipt.updatedAt = now
    this.store.saveLedger(ledger)
    this.patchMission(receipt.missionId, {
      [SUMMARY_CONFIRM_FIELD]: '已确认',
      [SUMMARY_NO_FIELD]: receipt.debriefNo ?? '',
    })
  }

  // ---------- 手机提交幂等台账 ----------

  recordSubmission(record: PhoneSubmissionRecord): void {
    const ledger = this.store.getLedger()
    if (record.token && ledger.submissions.some((item) => item.token === record.token)) return
    ledger.submissions.push(record)
    this.store.saveLedger(ledger)
  }

  // ---------- 内部：任务行补丁并落盘 ----------

  private patchMission(id: number, patch: Record<string, string | number | boolean>): EntryRow[] {
    const rows = this.store.getMissionRows().map((row) => (Number(row.id) === Number(id) ? { ...row, ...patch } : row))
    this.store.saveMissionRows(rows)
    return rows
  }
}
