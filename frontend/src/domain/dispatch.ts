/**
 * 出动身份与收队定位（S11）统一领域出口。
 *
 * 业务规则：
 * 1. 同一笔出动 = 任务编号 + 原报警时间 + 站点证据（站点 / 值班簿 / 现场编号）；
 *    手机恢复旧提交或重复保存同一笔出动只生效一次。
 * 2. 两站同一天可用同一短编号（如 M27），报警时间或站点证据不同即为独立出动。
 * 3. 收队总结凭「收队定位收据」跨模块挂钩任务待办；迟到值班簿触发归属核查，
 *    已受理处置可办完原认领，或转给另一站再核、由该站重认。
 * 4. 按站点、原报警时间、所用值班簿回查总结，保证站 B 历史不会误归到站 A。
 *
 * 带持久化的读写门面在 `@/api/local-service`（createEntry / claimDispatch / ...），
 * 本桶只导出纯领域规则与引擎，便于在任意运行时（浏览器 / Node 验收脚本）复用。
 */

export * from './dispatch-identity'
export * from './dispatch-flow'

import { DispatchFlow } from './dispatch-flow'
import type { DispatchStore } from './dispatch-flow'

/** 引擎别名：语义化名称，便于验收脚本按「出动服务」接入。 */
export const DispatchService = DispatchFlow

export function createDispatchService(store: DispatchStore): DispatchFlow {
  return new DispatchFlow(store)
}
