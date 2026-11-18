const ACCOUNT_STORAGE_KEY = 'mochi-local-accounts'
const SESSION_STORAGE_KEY = 'mochi-local-session'
const TOKEN_STORAGE_KEY = 'mochi-auth-token'
const PBKDF2_ITERATIONS = 210_000
const USERNAME_PATTERN = /^[\p{L}\p{N} ._'’-]{2,30}$/u
const API_BASE_URL = import.meta.env.VITE_API_URL ?? ''

class AuthApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

const requestAuth = async <T,>(path: string, username: string, password: string): Promise<T> => {
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
  } catch {
    throw new Error('Không thể kết nối máy chủ Mochi. Kiểm tra mạng rồi thử lại.')
  }

  const result = await response.json().catch(() => ({})) as { error?: string }
  if (!response.ok) throw new AuthApiError(result.error ?? 'Không thể xác thực tài khoản.', response.status)
  return result as T
}

type AuthResponse = { token: string; username: string }

const saveSession = ({ token, username }: AuthResponse) => {
  localStorage.setItem(TOKEN_STORAGE_KEY, token)
  localStorage.setItem(SESSION_STORAGE_KEY, username)
}

export type LocalAccount = {
  username: string
  storageKey: string
  salt: string
  passwordHash: string
}

const encodeBase64 = (bytes: Uint8Array) => {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}

const decodeBase64 = (value: string) =>
  Uint8Array.from(atob(value), (character) => character.charCodeAt(0))

const hashPassword = async (password: string, salt: Uint8Array) => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const saltBuffer = new ArrayBuffer(salt.byteLength)
  new Uint8Array(saltBuffer).set(salt)
  const result = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBuffer, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  )
  return encodeBase64(new Uint8Array(result))
}

const parseLocalAccount = (value: unknown, legacy = false): LocalAccount => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('username' in value) ||
    !('salt' in value) ||
    !('passwordHash' in value) ||
    typeof value.username !== 'string' ||
    typeof value.salt !== 'string' ||
    typeof value.passwordHash !== 'string' ||
    ('storageKey' in value && typeof value.storageKey !== 'string')
  ) {
    throw new Error('Hồ sơ đã lưu không hợp lệ. Hãy xóa dữ liệu Mochi của trang rồi tạo tài khoản mới.')
  }

  return {
    username: value.username,
    storageKey: 'storageKey' in value && typeof value.storageKey === 'string'
      ? value.storageKey
      : legacy ? 'legacy' : `account-${value.username.trim().toLocaleLowerCase('vi-VN')}`,
    salt: value.salt,
    passwordHash: value.passwordHash,
  }
}

export const getLocalAccounts = (): LocalAccount[] => {
  const stored = localStorage.getItem(ACCOUNT_STORAGE_KEY)
  if (!stored) {
    const legacyStored = localStorage.getItem('mochi-local-account')
    if (!legacyStored) return []
    try {
      return [parseLocalAccount(JSON.parse(legacyStored), true)]
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error('Không đọc được hồ sơ đã lưu trên thiết bị này.', { cause: error })
      }
      throw error
    }
  }

  let accounts: unknown
  try {
    accounts = JSON.parse(stored)
  } catch {
    throw new Error('Không đọc được danh sách hồ sơ đã lưu trên thiết bị này.')
  }

  if (!Array.isArray(accounts)) {
    throw new Error('Danh sách hồ sơ đã lưu không hợp lệ. Hãy xóa dữ liệu Mochi của trang rồi tạo tài khoản mới.')
  }

  return accounts.map((account) => parseLocalAccount(account))
}

export const getSignedInUsername = () => localStorage.getItem(SESSION_STORAGE_KEY)
export const getAuthToken = () => localStorage.getItem(TOKEN_STORAGE_KEY)

export const getSignedInAccountStorageKey = () => {
  const username = getSignedInUsername()
  if (!username) return null
  const normalizedUsername = username.trim().toLocaleLowerCase('vi-VN')
  try {
    const localAccount = getLocalAccounts().find(
      (account) => account.username.trim().toLocaleLowerCase('vi-VN') === normalizedUsername,
    )
    if (localAccount) return localAccount.storageKey
  } catch {
    return `account-${encodeURIComponent(normalizedUsername)}`
  }
  return `account-${encodeURIComponent(normalizedUsername)}`
}

export const createLocalAccount = async (username: string, password: string) => {
  const trimmedUsername = username.trim()
  if (!USERNAME_PATTERN.test(trimmedUsername)) {
    throw new Error('Tên cần dài 2–30 ký tự; chỉ dùng chữ, số, dấu cách hoặc . _ \' -')
  }
  if (password.length < 8 || password.length > 128) {
    throw new Error('Mật khẩu cần có từ 8 đến 128 ký tự.')
  }
  const normalizedUsername = trimmedUsername.toLocaleLowerCase('vi-VN')
  if (getLocalAccounts().some((account) => account.username.trim().toLocaleLowerCase('vi-VN') === normalizedUsername)) {
    throw new Error('Tài khoản này đã có trên thiết bị. Hãy đăng nhập để giữ dữ liệu hiện có.')
  }

  saveSession(await requestAuth<AuthResponse>('signup', trimmedUsername, password))
}

const verifySavedLocalAccountPassword = async (username: string, password: string) => {
  const normalizedUsername = username.trim().toLocaleLowerCase('vi-VN')
  const account = getLocalAccounts().find(
    (savedAccount) => savedAccount.username.trim().toLocaleLowerCase('vi-VN') === normalizedUsername,
  )
  if (!account) {
    throw new Error('Tên tài khoản hoặc mật khẩu chưa chính xác.')
  }
  if (!crypto.subtle) {
    throw new Error('Trình duyệt cần HTTPS hoặc localhost để đăng nhập an toàn.')
  }

  const passwordHash = await hashPassword(password, decodeBase64(account.salt))
  if (passwordHash !== account.passwordHash) {
    throw new Error('Tên tài khoản hoặc mật khẩu chưa chính xác.')
  }

  return account.username
}

export const verifyLocalAccountPassword = async (username: string, password: string) => {
  await requestAuth<AuthResponse>('signin', username.trim(), password)
}

export const signInLocalAccount = async (username: string, password: string) => {
  try {
    const session = await requestAuth<AuthResponse>('signin', username.trim(), password)
    saveSession(session)
    return session.username
  } catch (signInError) {
    if (!(signInError instanceof AuthApiError) || signInError.status !== 401) throw signInError

    try {
      const legacyUsername = await verifySavedLocalAccountPassword(username, password)
      const migratedSession = await requestAuth<AuthResponse>('signup', legacyUsername, password)
      saveSession(migratedSession)
      return migratedSession.username
    } catch (migrationError) {
      if (migrationError instanceof AuthApiError && migrationError.status === 409) throw signInError
      throw migrationError
    }
  }
}

export const signOutLocalAccount = () => {
  const token = getAuthToken()
  if (token) {
    void fetch(`${API_BASE_URL}/api/auth/signout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined)
  }
  localStorage.removeItem(SESSION_STORAGE_KEY)
  localStorage.removeItem(TOKEN_STORAGE_KEY)
}
