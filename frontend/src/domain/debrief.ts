import type { EntryRow } from '@/data/types'

export const MODULE = 'debrief'
export const ENTITY = '总结'
export const NAME = '收队总结'
export const OPERATION_TERM = "总结确认"
export const FIELDS = ["总结编号", "任务编号", "经验记录", "改进建议", "负责人", "站点", "原报警时间", "值班簿", "收队收据号", "受理号", "认领状态", "附注"]
export const REQUIRED_FIELDS = ["总结编号", "任务编号", "经验记录"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"总结确认": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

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
