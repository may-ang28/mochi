import type { Table } from 'dexie'
import { getAuthToken, getSignedInAccountStorageKey } from './auth'
import { backupPreferenceKeys, type BackupPreferenceKey } from './backup'
import { db, type Budget, type Goal, type GoalContribution, type MochiPointsRecord, type MoneySource, type Task, type Transaction } from './db'

export interface AccountDataSnapshot {
  transactions: Transaction[]
  budgets: Budget[]
  goals: Goal[]
  goalContributions: GoalContribution[]
  tasks: Task[]
  moneySources: MoneySource[]
  points: MochiPointsRecord[]
  preferences: Record<BackupPreferenceKey, string | null>
}

const API_BASE_URL = import.meta.env.VITE_API_URL ?? ''

const getPreferenceStorageKey = (key: string) => {
  const storageKey = getSignedInAccountStorageKey()
  return storageKey && storageKey !== 'legacy' ? `${key}:${storageKey}` : key
}

const authenticatedFetch = async (path: string, init?: RequestInit) => {
  const token = getAuthToken()
  if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
  const response = await fetch(`${API_BASE_URL}/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  })
  if (response.status === 401) throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
  return response
}

export const readLocalSnapshot = async (): Promise<AccountDataSnapshot> => {
  const [transactions, budgets, goals, goalContributions, tasks, moneySources, points] = await Promise.all([
    db.transactions.toArray(),
    db.budgets.toArray(),
    db.goals.toArray(),
    db.goalContributions.toArray(),
    db.tasks.toArray(),
    db.moneySources.toArray(),
    db.points.toArray(),
  ])
  const preferences = Object.fromEntries(backupPreferenceKeys.map((key) => [
    key,
    localStorage.getItem(getPreferenceStorageKey(key)),
  ])) as Record<BackupPreferenceKey, string | null>
  return { transactions, budgets, goals, goalContributions, tasks, moneySources, points, preferences }
}

export const loadCloudSnapshot = async () => {
  const response = await authenticatedFetch('/data')
  if (!response.ok) throw new Error('Không thể tải dữ liệu từ máy chủ Mochi.')
  const result = await response.json() as { data: AccountDataSnapshot | null }
  return result.data
}

export const saveCloudSnapshot = async (data: AccountDataSnapshot) => {
  const response = await authenticatedFetch('/data', {
    method: 'PUT',
    body: JSON.stringify({ data }),
  })
  if (!response.ok) throw new Error('Không thể đồng bộ dữ liệu lên máy chủ Mochi.')
}

export const replaceLocalSnapshot = async (snapshot: AccountDataSnapshot) => {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all([
      db.transactions.clear(),
      db.budgets.clear(),
      db.goals.clear(),
      db.goalContributions.clear(),
      db.tasks.clear(),
      db.moneySources.clear(),
      db.points.clear(),
    ])
    await Promise.all([
      db.transactions.bulkPut(snapshot.transactions),
      db.budgets.bulkPut(snapshot.budgets),
      db.goals.bulkPut(snapshot.goals),
      db.goalContributions.bulkPut(snapshot.goalContributions),
      db.tasks.bulkPut(snapshot.tasks),
      db.moneySources.bulkPut(snapshot.moneySources),
      db.points.bulkPut(snapshot.points),
    ])
  })
  backupPreferenceKeys.forEach((key) => {
    const preference = snapshot.preferences?.[key] ?? null
    const storageKey = getPreferenceStorageKey(key)
    if (preference === null) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, preference)
  })
}

const observeTable = <T>(table: Table<T, number>, onChange: () => void) => {
  table.hook('creating', onChange)
  table.hook('updating', onChange)
  table.hook('deleting', onChange)
  return () => {
    table.hook('creating').unsubscribe(onChange)
    table.hook('updating').unsubscribe(onChange)
    table.hook('deleting').unsubscribe(onChange)
  }
}

export const enableCloudSync = (onError: (message: string) => void) => {
  let timer = 0
  let syncQueue = Promise.resolve()
  const scheduleSync = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      syncQueue = syncQueue.then(async () => saveCloudSnapshot(await readLocalSnapshot()))
        .catch((error: unknown) => {
          onError(error instanceof Error ? error.message : 'Không thể đồng bộ dữ liệu.')
        })
    }, 700)
  }
  const unsubscribe = [
    observeTable(db.transactions, scheduleSync),
    observeTable(db.budgets, scheduleSync),
    observeTable(db.goals, scheduleSync),
    observeTable(db.goalContributions, scheduleSync),
    observeTable(db.tasks, scheduleSync),
    observeTable(db.moneySources, scheduleSync),
    observeTable(db.points, scheduleSync),
  ]

  return () => {
    window.clearTimeout(timer)
    unsubscribe.forEach((removeHooks) => removeHooks())
  }
}