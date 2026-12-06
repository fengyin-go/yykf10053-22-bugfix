<template>
  <section class="desk" data-testid="dispatch-desk">
    <div class="desk-head">
      <h3>出动身份核对台</h3>
      <p class="desk-rule">
        同一笔出动的判据是 <b>任务编号 + 原报警时间 + 站点证据（站点 / 值班簿 / 现场编号）</b>。
        手机恢复旧提交或重复保存同一笔出动只生效一次；两站同一天可用同一短编号，凭不同报警时间与值班簿各自独立登记。
      </p>
    </div>

    <div v-if="banner" class="desk-banner" :class="`banner-${banner.kind}`" data-testid="desk-banner" role="status">
      {{ banner.text }}
    </div>

    <div class="desk-grid">
      <form class="desk-card" data-testid="phone-submit-form" @submit.prevent="submitPhone">
        <h4>手机登记 / 旧提交恢复</h4>
        <div class="desk-form-grid">
          <label v-for="field in submitFields" :key="field.key" class="desk-field">
            <span>{{ field.label }}</span>
            <input
              v-model="sub[field.key]"
              :data-testid="`dispatch-input-${field.key}`"
              :placeholder="field.placeholder"
            />
          </label>
        </div>
        <div class="desk-actions">
          <button class="btn primary" type="submit" data-testid="dispatch-submit">提交手机登记</button>
          <button class="btn" type="button" data-testid="dispatch-load-scenario" @click="loadScenario">
            载入 M27 双站情景
          </button>
          <button class="btn ghost" type="button" data-testid="dispatch-reset" @click="resetConsole">
            重置核对台
          </button>
        </div>
        <p class="desk-hint">
          相同手机提交号、或编号+报警时间+站点证据完全相同的重发都会命中去重，列表只保留一条出动；可连续点两次「提交手机登记」验证。
        </p>
      </form>

      <form class="desk-card" data-testid="duty-log-form" @submit.prevent="submitDutyLog">
        <h4>迟到的已签值班簿</h4>
        <div class="desk-form-grid">
          <label class="desk-field">
            <span>值班簿标识</span>
            <input v-model="log.logNo" data-testid="duty-log-input-logNo" placeholder="如 B站值班簿-20261206" />
          </label>
          <label class="desk-field">
            <span>站点</span>
            <input v-model="log.station" data-testid="duty-log-input-station" placeholder="如 B站" />
          </label>
          <label class="desk-field">
            <span>签簿人</span>
            <input v-model="log.signedBy" data-testid="duty-log-input-signedBy" placeholder="值班长签名" />
          </label>
          <label class="desk-field">
            <span>任务编号</span>
            <input v-model="log.missionNo" data-testid="duty-log-input-missionNo" placeholder="M27" />
          </label>
          <label class="desk-field">
            <span>报警时间</span>
            <input v-model="log.alarmTime" data-testid="duty-log-input-alarmTime" placeholder="2026-12-06 09:42" />
          </label>
          <label class="desk-field">
            <span>现场编号</span>
            <input v-model="log.sceneNo" data-testid="duty-log-input-sceneNo" placeholder="XB-M27-02" />
          </label>
        </div>
        <div class="desk-actions">
          <button class="btn primary" type="submit" data-testid="duty-log-arrive">登记迟到已签值班簿</button>
        </div>
        <p class="desk-hint">系统会把值班簿事实与每张收队定位收据同时核对报警时间和站点证据：不同报警时间按独立出动处理，同号同时间但站点不同则转入归属待核。</p>
      </form>
    </div>

    <div class="desk-card">
      <h4>同号任务 · 依据真实任务事实回查</h4>
      <form class="desk-filter" @submit.prevent="runTrace">
        <label><span>任务编号</span><input v-model="traceQuery.missionNo" data-testid="trace-filter-missionNo" placeholder="M27" /></label>
        <label><span>报警时间</span><input v-model="traceQuery.alarmTime" data-testid="trace-filter-alarmTime" placeholder="2026-12-06 08:10" /></label>
        <label><span>站点</span><input v-model="traceQuery.station" data-testid="trace-filter-station" placeholder="A站" /></label>
        <label><span>值班簿</span><input v-model="traceQuery.dutyLog" data-testid="trace-filter-dutyLog" placeholder="A站值班簿-20261206" /></label>
        <button class="btn primary" type="submit" data-testid="dispatch-trace">按事实回查</button>
        <button class="btn ghost" type="button" data-testid="trace-clear" @click="clearTrace">全部任务</button>
      </form>
      <div class="table-scroll">
        <table class="data-table desk-table" data-testid="dispatch-trace-table">
          <thead>
            <tr>
              <th>任务 id</th><th>任务编号</th><th>报警时间</th><th>站点</th><th>值班簿</th><th>现场编号</th>
              <th>登记状态</th><th>认领状态</th><th>收队收据</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in traceRows"
              :key="row.id"
              :data-testid="`trace-row-${row.id}`"
              :data-mission-no="String(row['任务编号'] ?? '')"
              :data-station="String(row['站点'] ?? '')"
              :data-alarm="String(row['报警时间'] ?? '')"
            >
              <td>{{ row.id }}</td>
              <td>{{ row['任务编号'] }}</td>
              <td>{{ row['报警时间'] }}</td>
              <td>{{ row['站点'] || '—' }}</td>
              <td>{{ row['值班簿'] || '—' }}</td>
              <td>{{ row['现场编号'] || '—' }}</td>
              <td>{{ row.status }}</td>
              <td>{{ row['认领状态'] || '未认领' }}</td>
              <td>
                <span v-if="row['收队收据号']" class="receipt-chip">{{ row['收队收据号'] }}</span>
                <span v-else>—</span>
              </td>
              <td class="row-actions">
                <button class="link" type="button" :data-testid="`claim-row-${row.id}`" @click="claimRow(row)">
                  领取处置并开收据
                </button>
              </td>
            </tr>
            <tr v-if="!traceRows.length">
              <td colspan="10" class="empty-state">没有符合事实条件的任务</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="desk-card">
      <div class="desk-card-head">
        <h4>收队定位收据 · 认领 / 核查 / 转站</h4>
        <label class="reclaim-name">
          <span>重认人</span>
          <input v-model="reclaimName" data-testid="reclaim-claimant" placeholder="如 B站值班长·陈签" />
        </label>
      </div>
      <div class="table-scroll">
        <table class="data-table desk-table" data-testid="dispatch-receipt-table">
          <thead>
            <tr>
              <th>收据号</th><th>受理号</th><th>任务</th><th>原报警时间</th><th>站点</th><th>值班簿</th>
              <th>状态</th><th>认领人</th><th>后续操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="receipt in receipts"
              :key="receipt.receiptNo"
              :data-testid="`receipt-row-${receipt.receiptNo}`"
              :data-status="receipt.status"
              :data-station="receipt.stationLabel || receipt.station"
            >
              <td class="mono">{{ receipt.receiptNo }}</td>
              <td class="mono">{{ receipt.acceptedNo }}</td>
              <td>{{ receipt.missionNo }}<br /><small>任务 #{{ receipt.missionId }}</small></td>
              <td>{{ receipt.alarmTime }}</td>
              <td>{{ receipt.stationLabel || receipt.station }}</td>
              <td>{{ receipt.dutyLog || '—' }}</td>
              <td><span class="status-pill" :class="statusClass(receipt.status)">{{ receipt.status }}</span></td>
              <td>{{ receipt.claimant || '待重认' }}</td>
              <td class="row-actions desk-actions-cell">
                <button class="link" type="button" :data-testid="`inspect-${receipt.receiptNo}`" @click="inspectReceipt(receipt)">
                  核查原认领
                </button>
                <button
                  v-if="canContinueOriginal(receipt.status)"
                  class="link"
                  type="button"
                  :data-testid="`continue-${receipt.receiptNo}`"
                  @click="continueReceipt(receipt)"
                >
                  续办原认领
                </button>
                <button
                  v-if="canComplete(receipt.status)"
                  class="link"
                  type="button"
                  :data-testid="`complete-${receipt.receiptNo}`"
                  @click="completeReceipt(receipt)"
                >
                  办结原认领
                </button>
                <button
                  class="link"
                  type="button"
                  :data-testid="`transfer-open-${receipt.receiptNo}`"
                  @click="openTransfer(receipt)"
                >
                  转给另一站再核
                </button>
                <button
                  v-if="receipt.status === '转站再核中' || receipt.status === '已转出待重认'"
                  class="link"
                  type="button"
                  :data-testid="`reclaim-${receipt.receiptNo}`"
                  @click="reclaimReceipt(receipt)"
                >
                  本站重认
                </button>
              </td>
            </tr>
            <tr v-if="!receipts.length">
              <td colspan="9" class="empty-state">还没有收队定位收据：先在上方回查任务并「领取处置并开收据」</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="inspection" class="inspection-panel" data-testid="inspection-panel">
        <h5>继续确认核查 · {{ inspection.receipt?.receiptNo }}</h5>
        <p
          class="inspection-conclusion"
          :class="inspection.canContinue ? 'ok-text' : 'warn-text'"
          data-testid="inspection-conclusion"
        >
          {{ inspection.conclusion }}
        </p>
        <ul class="check-list">
          <li v-for="(check, index) in inspection.checks" :key="index" :class="check.pass ? 'check-pass' : 'check-fail'">
            <span class="check-mark">{{ check.pass ? '✓' : '!' }}</span>
            {{ check.label }}：{{ check.detail }}
          </li>
        </ul>
        <div class="desk-actions">
          <button
            v-if="inspection.canContinue"
            class="btn primary"
            type="button"
            data-testid="inspection-continue"
            @click="continueFromInspection"
          >
            续办并推进原认领
          </button>
          <button
            v-if="!inspection.canContinue && inspection.receipt"
            class="btn primary"
            type="button"
            :data-testid="`inspection-transfer-${inspection.receipt.receiptNo}`"
            @click="openTransfer(inspection.receipt)"
          >
            转给 {{ inspection.pendingReclaimStation || '另一站' }} 再核
          </button>
        </div>
      </div>

      <form v-if="transferFor" class="transfer-form" data-testid="transfer-form" @submit.prevent="confirmTransfer">
        <h5>
          转给另一站再核：<span class="mono">{{ transferFor.receiptNo }}</span>
          （受理号 <span class="mono">{{ transferFor.acceptedNo }}</span>）
        </h5>
        <div class="desk-form-grid">
          <label class="desk-field">
            <span>接收站点</span>
            <input v-model="transfer.toStation" data-testid="transfer-to-station" placeholder="B站" required />
          </label>
          <label class="desk-field">
            <span>该站值班簿</span>
            <input v-model="transfer.dutyLog" data-testid="transfer-duty-log" placeholder="B站值班簿-20261206" />
          </label>
          <label class="desk-field">
            <span>原报警时间</span>
            <input v-model="transfer.alarmTime" data-testid="transfer-alarm-time" placeholder="留空沿用原报警时间" />
          </label>
          <label class="desk-field">
            <span>现场编号</span>
            <input v-model="transfer.sceneNo" data-testid="transfer-scene-no" placeholder="XB-M27-02" />
          </label>
          <label class="desk-field wide">
            <span>转站原因</span>
            <input v-model="transfer.reason" data-testid="transfer-reason" placeholder="迟到已签值班簿表明先前登记可能来自接收站" />
          </label>
        </div>
        <div class="desk-actions">
          <button class="btn primary" type="submit" :data-testid="`transfer-confirm-${transferFor.receiptNo}`">
            确认转站再核
          </button>
          <button class="btn ghost" type="button" data-testid="transfer-cancel" @click="transferFor = null">取消</button>
        </div>
      </form>
    </div>

    <div class="desk-card">
      <h4>收队总结来源核对（按站点 · 原报警时间 · 所用值班簿）</h4>
      <form class="desk-filter" @submit.prevent="runSourceQuery">
        <label><span>任务编号</span><input v-model="sourceQuery.missionNo" data-testid="source-filter-missionNo" placeholder="M27" /></label>
        <label><span>站点</span><input v-model="sourceQuery.station" data-testid="source-filter-station" placeholder="A站 / B站" /></label>
        <label><span>原报警时间</span><input v-model="sourceQuery.alarmTime" data-testid="source-filter-alarmTime" /></label>
        <label><span>值班簿</span><input v-model="sourceQuery.dutyLog" data-testid="source-filter-dutyLog" /></label>
        <button class="btn primary" type="submit" data-testid="debrief-source-query">查各站总结</button>
        <button class="btn ghost" type="button" data-testid="source-clear" @click="clearSourceQuery">全部总结</button>
      </form>
      <div class="table-scroll">
        <table class="data-table desk-table" data-testid="debrief-source-table">
          <thead>
            <tr>
              <th>总结编号</th><th>任务编号</th><th>站点</th><th>原报警时间</th><th>值班簿</th>
              <th>收据号</th><th>受理号</th><th>认领状态</th><th>对应任务待办</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="match in sourceMatches"
              :key="match.debrief.id"
              :data-testid="`source-row-${match.debrief.id}`"
              :data-station="String(match.debrief['站点'] ?? '')"
              :data-alarm="String(match.debrief['原报警时间'] ?? '')"
              :data-duty-log="String(match.debrief['值班簿'] ?? '')"
              :data-receipt="String(match.debrief['收队收据号'] ?? '')"
            >
              <td>{{ match.debrief['总结编号'] }}</td>
              <td>{{ match.debrief['任务编号'] }}</td>
              <td>{{ match.debrief['站点'] || '—' }}</td>
              <td>{{ match.debrief['原报警时间'] || '—' }}</td>
              <td>{{ match.debrief['值班簿'] || '—' }}</td>
              <td class="mono">{{ match.debrief['收队收据号'] || '—' }}</td>
              <td class="mono">{{ match.debrief['受理号'] || '—' }}</td>
              <td>{{ match.debrief['认领状态'] || match.debrief.status }}</td>
              <td>{{ match.mission ? `任务 #${match.mission.id}（${match.mission['认领状态'] || '未认领'}）` : '—' }}</td>
            </tr>
            <tr v-if="!sourceMatches.length">
              <td colspan="9" class="empty-state">没有按这些来源事实匹配的收队总结</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import {
  claimDispatch,
  completeOriginalClaim,
  continueOriginalClaim,
  createEntry,
  inspectDispatchClaim,
  listDispatchReceipts,
  loadM27Scenario,
  queryDebriefSources,
  receiveDutyLogEvidence,
  reclaimDispatch,
  resetDispatchConsole,
  traceMissionHistory,
  transferDispatchClaim,
} from '@/api/local-service'
import type { DebriefSourceMatch, ClaimInspection, DispatchReceipt, ReceiptStatus } from '@/domain/dispatch-flow'
import type { EntryRow } from '@/data/types'

const emit = defineEmits<{ changed: [] }>()

type BannerKind = 'ok' | 'err' | 'info'
const banner = ref<{ kind: BannerKind; text: string } | null>(null)

function notify(kind: BannerKind, text: string): void {
  banner.value = { kind, text }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败'
}

function nonEmpty(query: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(query).filter(([, value]) => value.trim() !== ''))
}

const submitFields = [
  { key: '任务编号', label: '任务编号（短编号）', placeholder: 'M27' },
  { key: '报警时间', label: '报警时间', placeholder: '2026-12-06 08:10' },
  { key: '事故类型', label: '事故类型', placeholder: '交通事故' },
  { key: '站点', label: '站点', placeholder: 'A站' },
  { key: '值班簿', label: '值班簿', placeholder: 'A站值班簿-20261206' },
  { key: '现场编号', label: '现场编号', placeholder: 'XA-M27-01' },
  { key: '负责人', label: '负责人', placeholder: 'A站值班员' },
  { key: '手机提交号', label: '手机提交号（可选幂等令牌）', placeholder: 'PHONE-M27-A-001' },
]

const sub = ref<Record<string, string>>(
  Object.fromEntries(submitFields.map((field) => [field.key, ''])),
)

const log = ref<Record<string, string>>({
  logNo: '',
  station: '',
  signedBy: '',
  missionNo: '',
  alarmTime: '',
  sceneNo: '',
})

const traceQuery = ref<Record<string, string>>({})
const traceRows = ref<EntryRow[]>([])
const receipts = ref<DispatchReceipt[]>([])
const sourceQuery = ref<Record<string, string>>({})
const sourceMatches = ref<DebriefSourceMatch[]>([])
const inspection = ref<ClaimInspection | null>(null)
const reclaimName = ref('')
const transferFor = ref<DispatchReceipt | null>(null)
const transfer = ref({
  toStation: 'B站',
  dutyLog: '',
  alarmTime: '',
  sceneNo: '',
  reason: '',
})

function refresh(): void {
  traceRows.value = traceMissionHistory(nonEmpty(traceQuery.value))
  receipts.value = listDispatchReceipts()
  sourceMatches.value = queryDebriefSources(nonEmpty(sourceQuery.value))
  emit('changed')
}

onMounted(refresh)

async function submitPhone(): Promise<void> {
  banner.value = null
  try {
    const token = sub.value['手机提交号']?.trim() || undefined
    const created = createEntry('mission', { ...sub.value }, { submitToken: token })
    if (!created.ok) {
      notify('err', created.message)
      return
    }
    notify(
      created.duplicated ? 'info' : 'ok',
      created.duplicated
        ? `${created.message}（可再次提交验证：列表不会增加）`
        : `${created.message}，出动身份已按编号+报警时间+站点证据登记`,
    )
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

async function submitDutyLog(): Promise<void> {
  banner.value = null
  try {
    const result = receiveDutyLogEvidence({
      logNo: log.value.logNo,
      station: log.value.station,
      signedBy: log.value.signedBy,
      signed: true,
      missionNo: log.value.missionNo,
      alarmTime: log.value.alarmTime,
      sceneNo: log.value.sceneNo,
    })
    notify(result.ok ? (result.conflicts.length ? 'err' : 'ok') : 'err', result.message)
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function runTrace(): void {
  refresh()
}

function clearTrace(): void {
  traceQuery.value = {}
  refresh()
}

function claimRow(row: EntryRow): void {
  banner.value = null
  try {
    const result = claimDispatch({
      missionId: Number(row.id),
      claimant: sub.value['负责人']?.trim() || String(row['负责人'] ?? ''),
      createDebrief: true,
    })
    notify(result.ok ? (result.duplicated ? 'info' : 'ok') : 'err', result.message)
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function inspectReceipt(receipt: DispatchReceipt): void {
  try {
    inspection.value = inspectDispatchClaim(receipt.receiptNo)
    notify(inspection.value.canContinue ? 'ok' : 'err', inspection.value.conclusion)
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function continueReceipt(receipt: DispatchReceipt): void {
  try {
    const result = continueOriginalClaim(receipt.receiptNo, reclaimName.value || receipt.claimant)
    inspection.value = result
    notify(result.ok ? 'ok' : 'err', result.message)
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function completeReceipt(receipt: DispatchReceipt): void {
  try {
    const result = completeOriginalClaim(receipt.receiptNo, reclaimName.value || receipt.claimant)
    notify(result.ok ? 'ok' : 'err', result.message)
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function continueFromInspection(): void {
  if (!inspection.value?.receipt) return
  continueReceipt(inspection.value.receipt)
}

function openTransfer(receipt: DispatchReceipt): void {
  transferFor.value = receipt
  transfer.value = {
    toStation: receipt.stationLabel?.includes('A') ? 'B站' : 'A站',
    dutyLog: '',
    alarmTime: '',
    sceneNo: '',
    reason: '',
  }
}

function confirmTransfer(): void {
  if (!transferFor.value) return
  try {
    const result = transferDispatchClaim({
      receiptId: transferFor.value.receiptNo,
      toStation: transfer.value.toStation,
      dutyLog: transfer.value.dutyLog,
      alarmTime: transfer.value.alarmTime,
      sceneNo: transfer.value.sceneNo,
      reason: transfer.value.reason,
      actor: reclaimName.value || '核对台',
    })
    notify(result.ok ? 'ok' : 'err', result.message)
    if (result.ok) transferFor.value = null
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function reclaimReceipt(receipt: DispatchReceipt): void {
  try {
    const claimant = reclaimName.value.trim() || `${receipt.stationLabel || receipt.station}重认人`
    const result = reclaimDispatch({ receiptId: receipt.receiptNo, claimant })
    notify(result.ok ? 'ok' : 'err', result.message)
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function runSourceQuery(): void {
  refresh()
}

function clearSourceQuery(): void {
  sourceQuery.value = {}
  refresh()
}

function loadScenario(): void {
  banner.value = null
  try {
    const result = loadM27Scenario()
    traceQuery.value = { missionNo: 'M27' }
    sourceQuery.value = {}
    inspection.value = result.inspection.ok ? result.inspection : null
    const dupText = result.duplicateResend.duplicated ? 'A 站相同手机提交重发已去重（A 站仅一条 M27 出动）' : 'A 站首条登记已建立'
    notify(
      result.claim.ok ? 'ok' : 'err',
      `M27 双站情景已载入：${dupText}；B 站凭不同报警时间与值班簿独立登记 M27；A 站收据 ${result.claim.receipt?.receiptNo ?? '—'} 已取得受理号 ${result.claim.receipt?.acceptedNo ?? '—'}；迟到值班簿核查结论：${result.inspection.canContinue ? '原认领可续办' : `需 ${result.inspection.pendingReclaimStation ?? '另一站'} 重认`}`,
    )
    refresh()
  } catch (error) {
    notify('err', errorText(error))
  }
}

function resetConsole(): void {
  resetDispatchConsole()
  banner.value = null
  inspection.value = null
  transferFor.value = null
  traceQuery.value = {}
  sourceQuery.value = {}
  reclaimName.value = ''
  for (const field of submitFields) sub.value[field.key] = ''
  for (const key of Object.keys(log.value)) log.value[key] = ''
  refresh()
  notify('info', '核对台已重置：收据台账清空，任务登记与收队总结回到示例数据')
}

function statusClass(status: ReceiptStatus): string {
  if (status === '已办结' || status === '已重认') return 'pill-ok'
  if (status === '归属待核' || status === '已转出待重认' || status === '转站再核中') return 'pill-warn'
  return 'pill-info'
}

function canContinueOriginal(status: ReceiptStatus): boolean {
  return status === '已认领' || status === '归属待核' || status === '原认领续办'
}

function canComplete(status: ReceiptStatus): boolean {
  return status === '原认领续办' || status === '已认领' || status === '归属待核'
}
</script>
