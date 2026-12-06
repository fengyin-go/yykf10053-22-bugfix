import { emptyLedger, type DispatchLedger } from '@/domain/dispatch-flow'

/**
 * 收队定位收据 / 迟到值班簿 / 手机提交幂等台账的本地持久化。
 * 与业务记录的 `rescue-logger:entries` 分开存放，跨模块流转不污染各模块行结构；
 * 收据号与关键字段同时回写到 mission / debrief 行，列表与导出仍能对上同一出动。
 */
const LEDGER_KEY = 'rescue-logger:dispatch-ledger'

let cache: DispatchLedger | null = null

function cloneLedger(value: DispatchLedger): DispatchLedger {
  return JSON.parse(JSON.stringify(value)) as DispatchLedger
}

function readStorage(): DispatchLedger {
  const fallback = emptyLedger()
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(LEDGER_KEY)
  if (!raw) {
    window.localStorage.setItem(LEDGER_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Partial<DispatchLedger>
    return { ...emptyLedger(), ...parsed }
  } catch {
    window.localStorage.setItem(LEDGER_KEY, JSON.stringify(fallback))
    return fallback
  }
}

export function getDispatchLedger(): DispatchLedger {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function saveDispatchLedger(ledger: DispatchLedger): void {
  cache = ledger
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(LEDGER_KEY, JSON.stringify(cloneLedger(ledger)))
  }
}

export function resetDispatchLedger(): DispatchLedger {
  const ledger = emptyLedger()
  cache = ledger
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEDGER_KEY)
  }
  return ledger
}

export function dispatchLedgerKey(): string {
  return LEDGER_KEY
}
