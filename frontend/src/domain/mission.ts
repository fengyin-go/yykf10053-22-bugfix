import type { EntryRow } from '@/data/types'

export const MODULE = 'mission'
export const ENTITY = '任务'
export const NAME = '任务登记'
export const OPERATION_TERM = "任务确认"
export const FIELDS = ["任务编号", "报警时间", "事故类型", "事发地点", "负责人", "站点", "值班簿", "现场编号", "附注"]
export const REQUIRED_FIELDS = ["任务编号", "报警时间", "事故类型"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"任务确认": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
