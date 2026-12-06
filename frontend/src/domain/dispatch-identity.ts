import type { EntryRow } from '@/data/types'

/**
 * 出动身份（Dispatch Identity）
 * ---------------------------
 * 任务编号（短编号，如 M27）只在单个站点内有意义：两站同一天可能用同一个短编号。
 * 因此「同一笔出动」的判据是复合身份：
 *   任务编号 + 原报警时间 + 站点证据（站点 / 值班簿 / 现场编号）
 * 去重与收队后续（认领、核查、转站、总结回查）都必须同时核对报警时间与站点证据，
 * 缺少证据的一侧按「不冲突」处理，避免把独立出动错位到另一站。
 */

export const MISSION_NO_FIELD = '任务编号'
export const ALARM_TIME_FIELD = '报警时间'
export const STATION_FIELD = '站点'
export const DUTY_LOG_FIELD = '值班簿'
export const SCENE_NO_FIELD = '现场编号'
export const SUBMIT_TOKEN_FIELD = '手机提交号'

/** 收队定位收据与回写任务待办使用的字段名（沿用中文业务字段约定）。 */
export const RECEIPT_NO_FIELD = '收队收据号'
export const ACCEPTED_NO_FIELD = '受理号'
export const CLAIM_STATUS_FIELD = '认领状态'
export const CLAIM_STATION_FIELD = '认领站点'
export const CLAIM_LOG_FIELD = '认领值班簿'
export const CLAIM_OWNER_FIELD = '收队认领人'
export const ORIGINAL_ALARM_FIELD = '原报警时间'
export const SUMMARY_CONFIRM_FIELD = '收队总结确认'
export const SUMMARY_NO_FIELD = '收队总结编号'

/** 验收/历史数据里可能出现的同义字段名，读取时按优先级回退，保证同号记录可回查。 */
export const STATION_FIELD_ALIASES = [STATION_FIELD, '站点名称', '所属站点', '站点编号', '站别']
export const DUTY_LOG_FIELD_ALIASES = [DUTY_LOG_FIELD, '值班簿编号', '值班簿号', '值班日志', '值班簿名称']
export const SCENE_NO_FIELD_ALIASES = [SCENE_NO_FIELD, '现场号', '现场编码']
export const SUBMIT_TOKEN_FIELD_ALIASES = [SUBMIT_TOKEN_FIELD, '手机提交编号', '提交编号', '幂等键']
export const RECEIPT_NO_FIELD_ALIASES = [RECEIPT_NO_FIELD, '收队定位收据号', '收据编号', '定位收据号', '收据号']
export const ACCEPTED_NO_FIELD_ALIASES = [ACCEPTED_NO_FIELD, '受理编号', '受理单号', '受理号码']
export const CLAIM_STATUS_FIELD_ALIASES = [CLAIM_STATUS_FIELD, '处置认领状态', '收队认领状态']
export const ORIGINAL_ALARM_FIELD_ALIASES = [ORIGINAL_ALARM_FIELD, '原始报警时间', ALARM_TIME_FIELD]

/** 按候选字段名取第一个非空值（键名本身也可能是中文业务名）。 */
export function pickField(record: Record<string, unknown> | undefined | null, names: string[]): string {
  if (!record) return ''
  for (const name of names) {
    const value = cleanText(record[name])
    if (value) return value
  }
  return ''
}

/** 一条出动的身份证据（全部为归一化后的字符串）。 */
export interface DispatchEvidence {
  missionNo: string
  alarmTime: string
  /** 归一化站点令牌，如 A站/站A/A → A；无法识别时保留原文。 */
  station: string
  /** 所用值班簿标识（编号或名称）。 */
  dutyLog: string
  /** 现场编号。 */
  sceneNo: string
  /** 手机恢复旧提交时携带的客户端幂等令牌。 */
  submitToken: string
}

/** 按真实任务事实回查时使用的条件；空字段表示不限制。 */
export interface FactQuery {
  missionNo?: string
  alarmTime?: string
  station?: string
  dutyLog?: string
  sceneNo?: string
  submitToken?: string
}

export function cleanText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
}

/** 短编号归一：去空白；保留大小写（M27 与 m27 在业务上不擅自合并）。 */
export function normalizeCode(value: unknown): string {
  return cleanText(value)
}

/**
 * 报警时间归一：统一分隔符、补齐月日、秒级精度归到分钟。
 * 只做字符串层面的归一，不做时区换算，保证「沿用既有报警时间」。
 */
export function normalizeAlarmTime(value: unknown): string {
  let text = cleanText(value)
  if (!text) return ''
  text = text
    .replace(/[Tt]/g, ' ')
    .replace(/\//g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  text = text.replace(/^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/u, (_m, year: string, month: string, day: string, rest: string) => {
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}${rest}`
  })
  text = text.replace(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}):\d{2}(?:\.\d+)?$/u, '$1')
  return text
}

/** 站点归一：容忍「A站 / 站A / A / A站（指挥中心）」等写法。 */
export function normalizeStation(value: unknown): string {
  let text = cleanText(value)
  if (!text) return ''
  text = text.replace(/[（(][^）)]*[）)]/g, '').trim()
  const prefix = text.match(/^站\s*([A-Za-z0-9一-龥]+)$/u)
  const suffix = text.match(/^([A-Za-z0-9一-龥]+)\s*站$/u)
  if (prefix) text = prefix[1]
  else if (suffix) text = suffix[1]
  return /^[A-Za-z0-9]+$/u.test(text) ? text.toUpperCase() : text
}

export function normalizeDutyLog(value: unknown): string {
  return cleanText(value)
}

export function evidenceFromValues(values: Record<string, unknown>): DispatchEvidence {
  return {
    missionNo: normalizeCode(pickField(values, [MISSION_NO_FIELD, '任务编号', '编号'])),
    alarmTime: normalizeAlarmTime(pickField(values, [ALARM_TIME_FIELD, '报警时间', '告警时间'])),
    station: normalizeStation(pickField(values, STATION_FIELD_ALIASES)),
    dutyLog: normalizeDutyLog(pickField(values, DUTY_LOG_FIELD_ALIASES)),
    sceneNo: cleanText(pickField(values, SCENE_NO_FIELD_ALIASES)),
    submitToken: cleanText(pickField(values, SUBMIT_TOKEN_FIELD_ALIASES)),
  }
}

export function evidenceFromRow(row: EntryRow): DispatchEvidence {
  return evidenceFromValues(row as Record<string, unknown>)
}

export function sameAlarmTime(a: unknown, b: unknown): boolean {
  const left = normalizeAlarmTime(a)
  const right = normalizeAlarmTime(b)
  return Boolean(left) && left === right
}

export function sameStation(a: unknown, b: unknown): boolean {
  const left = normalizeStation(a)
  const right = normalizeStation(b)
  return Boolean(left) && Boolean(right) && left === right
}

function toEvidence(value: DispatchEvidence | Record<string, unknown>): DispatchEvidence {
  return 'missionNo' in value && 'alarmTime' in value && typeof (value as DispatchEvidence).missionNo === 'string'
    ? (value as DispatchEvidence)
    : evidenceFromValues(value as Record<string, unknown>)
}

/**
 * 站点证据是否相容：
 * - 双方都写明站点时，站点令牌必须一致；
 * - 双方都给出值班簿 / 现场编号时，也必须一致；
 * - 任一侧缺少某项证据时，该项不构成冲突（旧记录可能没有这些字段）。
 */
export function sameSiteEvidence(a: DispatchEvidence | Record<string, unknown>, b: DispatchEvidence | Record<string, unknown>): boolean {
  const ea = toEvidence(a)
  const eb = toEvidence(b)
  if (ea.station && eb.station && ea.station !== eb.station) return false
  if (ea.dutyLog && eb.dutyLog && ea.dutyLog !== eb.dutyLog) return false
  if (ea.sceneNo && eb.sceneNo && ea.sceneNo !== eb.sceneNo) return false
  return true
}

/**
 * 是否同一笔出动：短编号相同 + 报警时间相同 + 站点证据相容。
 * 这是去重与收队定位的唯一身份判据。
 */
export function isSameDispatch(
  a: DispatchEvidence | Record<string, unknown> | EntryRow,
  b: DispatchEvidence | Record<string, unknown> | EntryRow,
): boolean {
  const ea = toEvidence(a as Record<string, unknown>)
  const eb = toEvidence(b as Record<string, unknown>)
  if (!ea.missionNo || ea.missionNo !== eb.missionNo) return false
  if (!sameAlarmTime(ea.alarmTime, eb.alarmTime)) return false
  return sameSiteEvidence(ea, eb)
}

/** 同一短编号下，两条身份证据的核对结论。 */
export type EvidenceVerdict = 'same' | 'conflict' | 'separate'

/**
 * 核对一条迟到值班簿证据与一张收队定位收据：
 * - separate：编号或报警时间不同 → 另一笔独立出动；
 * - conflict：同号同报警时刻，但站点/值班簿证据相冲突，或收据尚未钉站点而迟到簿给出明确站点；
 * - same：站点证据相容且一致（含值班簿相同）→ 相互佐证。
 */
export function classifyDispatchEvidence(receipt: DispatchEvidence, log: DispatchEvidence): EvidenceVerdict {
  if (!receipt.missionNo || !log.missionNo || receipt.missionNo !== log.missionNo) return 'separate'
  if (!sameAlarmTime(receipt.alarmTime, log.alarmTime)) return 'separate'
  if (receipt.dutyLog && log.dutyLog && receipt.dutyLog === log.dutyLog) return 'same'
  const stationClash = Boolean(receipt.station && log.station && receipt.station !== log.station)
  const logClash = Boolean(receipt.dutyLog && log.dutyLog && receipt.dutyLog !== log.dutyLog)
  if (stationClash || logClash) return 'conflict'
  // 原认领收据没有钉住站点证据，而迟到的已签值班簿带有明确站点：
  // 这条新证据可能把先前登记指向另一站，必须进入归属待核。
  if (!receipt.station && log.station) return 'conflict'
  return 'same'
}

/** 复合身份键：把全部已知站点证据拼起来，用于收据/台账去重与分组。 */
export function dispatchKey(evidence: DispatchEvidence): string {
  return [
    evidence.missionNo,
    evidence.alarmTime,
    evidence.station || '?',
    evidence.dutyLog || '?',
    evidence.sceneNo || '?',
  ].join('｜')
}

/** 按事实条件匹配一条任务行（空条件跳过）。 */
export function matchMissionFacts(row: EntryRow, query: FactQuery): boolean {
  return matchEvidenceQuery(evidenceFromRow(row), query)
}

export function matchEvidenceQuery(evidence: DispatchEvidence, query: FactQuery): boolean {
  if (query.missionNo !== undefined && query.missionNo.trim() !== '' && normalizeCode(query.missionNo) !== evidence.missionNo) {
    return false
  }
  if (query.alarmTime !== undefined && query.alarmTime.trim() !== '' && !sameAlarmTime(query.alarmTime, evidence.alarmTime)) {
    return false
  }
  if (query.station !== undefined && query.station.trim() !== '' && !sameStation(query.station, evidence.station)) {
    return false
  }
  if (query.dutyLog !== undefined && query.dutyLog.trim() !== '' && normalizeDutyLog(query.dutyLog) !== evidence.dutyLog) {
    return false
  }
  if (query.sceneNo !== undefined && query.sceneNo.trim() !== '' && cleanText(query.sceneNo) !== evidence.sceneNo) {
    return false
  }
  if (query.submitToken !== undefined && query.submitToken.trim() !== '' && cleanText(query.submitToken) !== evidence.submitToken) {
    return false
  }
  return true
}

/** 依据真实任务事实回查任务行。 */
export function filterMissionsByFacts(rows: EntryRow[], query: FactQuery): EntryRow[] {
  return rows.filter((row) => matchMissionFacts(row, query))
}

/**
 * 手机恢复旧提交 / 重复保存时寻找已存在的同一笔出动：
 * 先认手机提交令牌（同一手机提交的幂等），再认复合出动身份。
 */
export function findDuplicateMission(rows: EntryRow[], input: DispatchEvidence): EntryRow | undefined {
  if (input.submitToken) {
    const byToken = rows.find((row) => cleanText(row[SUBMIT_TOKEN_FIELD]) === input.submitToken)
    if (byToken) return byToken
  }
  return rows.find((row) => isSameDispatch(evidenceFromRow(row), input))
}

/** 同一短编号的全部历史记录（用于「历史同号记录依据真实事实回查」）。 */
export function traceSameNumber(rows: EntryRow[], missionNo: string): EntryRow[] {
  const code = normalizeCode(missionNo)
  return rows.filter((row) => normalizeCode(row[MISSION_NO_FIELD]) === code)
}

export interface MissionRegistrationPlan {
  kind: 'create' | 'duplicate'
  evidence: DispatchEvidence
  existing?: EntryRow
  /** 去重命中时给调用方/界面的中文回执。 */
  message: string
}

/**
 * 任务登记落盘前的统一去重规划：
 * 用「编号 + 报警时间 + 站点证据」（以及可选手机提交令牌）判断是新建还是复用既有出动。
 * 纯函数，不碰存储，服务层与验收脚本都可以直接调用。
 */
export function planMissionRegistration(
  rows: EntryRow[],
  values: Record<string, unknown>,
  submitToken?: string,
): MissionRegistrationPlan {
  const evidence = evidenceFromValues(values)
  if (submitToken) evidence.submitToken = cleanText(submitToken)
  const existing = findDuplicateMission(rows, evidence)
  if (existing) {
    return {
      kind: 'duplicate',
      evidence,
      existing,
      message: `重复提交未新增任务：同一笔出动（${evidence.missionNo} / 报警时间 ${evidence.alarmTime}${
        evidence.station ? ` / 站点 ${evidence.station}` : ''
      }${evidence.dutyLog ? ` / 值班簿 ${evidence.dutyLog}` : ''}）已登记为任务 #${existing.id}，只保留一条出动`,
    }
  }
  return { kind: 'create', evidence, message: '' }
}

/** 给人看的身份摘要，用于回执与界面提示。 */
export function describeEvidence(value: unknown): string {
  const evidence = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const parts: string[] = []
  const no = cleanText(evidence.missionNo ?? evidence[MISSION_NO_FIELD])
  const alarm = normalizeAlarmTime(evidence.alarmTime ?? evidence[ALARM_TIME_FIELD] ?? evidence[ORIGINAL_ALARM_FIELD])
  const station = cleanText(evidence.station ?? evidence[STATION_FIELD] ?? evidence[CLAIM_STATION_FIELD])
  const log = cleanText(evidence.dutyLog ?? evidence[DUTY_LOG_FIELD] ?? evidence[CLAIM_LOG_FIELD])
  const scene = cleanText(evidence.sceneNo ?? evidence[SCENE_NO_FIELD])
  if (no) parts.push(`编号 ${no}`)
  if (alarm) parts.push(`报警时间 ${alarm}`)
  if (station) parts.push(`站点 ${station}`)
  if (log) parts.push(`值班簿 ${log}`)
  if (scene) parts.push(`现场编号 ${scene}`)
  return parts.join('，') || '身份证据不全'
}
