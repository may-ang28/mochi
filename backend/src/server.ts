import 'dotenv/config'
import argon2 from 'argon2'
import cors from 'cors'
import { createHash, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import express from 'express'
import type { ErrorRequestHandler } from 'express'
import rateLimit from 'express-rate-limit'
import { Pool, type PoolClient } from 'pg'

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0)
const app = express()
app.set('trust proxy', trustProxyHops)
const PORT = Number(process.env.PORT || 3000)
const DATABASE_URL = process.env.DATABASE_URL
const MIGRATION_DATABASE_URL = process.env.MIGRATION_DATABASE_URL
const MIGRATION_SCHEMA_OWNER = process.env.MIGRATION_SCHEMA_OWNER
const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME || 'mochi_session'
const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 30)
const SESSION_COOKIE_SAME_SITE = (process.env.SESSION_COOKIE_SAME_SITE || 'lax').toLowerCase()
const isProduction = process.env.NODE_ENV === 'production'
const cookieSecure = isProduction ||
  SESSION_COOKIE_SAME_SITE === 'none' ||
  process.env.SESSION_COOKIE_SECURE?.toLowerCase() !== 'false'
const poolMax = Number(process.env.PG_POOL_MAX || 5)
const EXPECTED_SEARCH_PATH = 'pg_catalog,public,pg_temp'
const SEARCH_PATH_OPTION = '-c search_path=pg_catalog,public,pg_temp'
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
)
let runtimePool: Pool | undefined
const createPool = (connectionString: string) => new Pool({
  connectionString,
  max: poolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
})
const getRuntimePool = () => {
  if (!runtimePool) throw new Error('Runtime PostgreSQL pool has not been initialized.')
  return runtimePool
}

const assertSafeSearchPath = async (client: PoolClient) => {
  const result = await client.query<{
    search_path: string
    current_user: string
    session_user: string
    effective_schemas: string[]
  }>(
    `SELECT
      current_setting('search_path') AS search_path,
      current_user,
      session_user,
      current_schemas(true) AS effective_schemas`,
  )

  const actualSearchPath = result.rows[0]?.search_path
    .split(',')
    .map((schema) => schema.trim())
    .join(',')

  if (actualSearchPath !== EXPECTED_SEARCH_PATH) {
    console.error('Search path diagnostic:', result.rows[0])
    throw new Error(
      'PostgreSQL search_path must be exactly pg_catalog, public, pg_temp.',
    )
  }
}

const assertPoolSearchPath = async (pool: Pool) => {
  const client = await pool.connect()
  try {
    await assertSafeSearchPath(client)
  } finally {
    client.release()
  }
}
const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' },
})
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Quá nhiều lần đăng nhập. Vui lòng thử lại sau.' },
})
const usernamePattern = /^[\p{L}\p{N} ._'’-]{2,30}$/u
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')
const normalizeUsername = (username: string) => username.trim().toLocaleLowerCase('vi-VN')
const isSafeRoleName = (roleName: string) =>
  roleName.length <= 63 && roleName === roleName.trim() && /^[A-Za-z_][A-Za-z0-9_]*$/.test(roleName)
const getCookieSessionToken = (request: express.Request) => {
  const cookie = request.header('cookie')?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`))
  if (!cookie) return ''
  try {
    return decodeURIComponent(cookie.slice(SESSION_COOKIE_NAME.length + 1))
  } catch {
    return ''
  }
}

const getSessionToken = (request: express.Request) => {
  const authorization = request.header('authorization')
  if (authorization?.startsWith('Bearer ')) return authorization.slice(7)
  return getCookieSessionToken(request)
}

const setSessionCookie = (response: express.Response, token: string) => {
  const sameSite = ['lax', 'strict', 'none'].includes(SESSION_COOKIE_SAME_SITE)
    ? SESSION_COOKIE_SAME_SITE as 'lax' | 'strict' | 'none'
    : 'lax'
  response.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: cookieSecure,
    sameSite,
    path: '/',
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  })
}

const clearSessionCookie = (response: express.Response) => {
  response.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: cookieSecure,
    sameSite: SESSION_COOKIE_SAME_SITE as 'lax' | 'strict' | 'none',
    path: '/',
  })
}

type AuthenticatedUser = { id: string; username: string }
const userDataTables = [
  'transactions',
  'budgets',
  'goals',
  'goal_contributions',
  'tasks',
  'money_sources',
  'mochi_points',
  'user_preferences',
]
const expectedRlsExpression = "user_id = NULLIF(current_setting('app.user_id', true), '')::uuid"
const normalizeRlsExpression = (expression: string | null) =>
  expression
    ?.replace(/::(?:text|uuid)\b/gi, '')
    .replace(/[\s()]/g, '')
    .toLowerCase() ?? ''
const normalizedExpectedRlsExpression = normalizeRlsExpression(expectedRlsExpression)

const withUserTransaction = async <T>(
  user: AuthenticatedUser,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> => {
  const client = await getRuntimePool().connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT set_config('app.user_id', $1, true)", [user.id])
    const result = await operation(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

const assertNonPrivilegedRole = async (pool: Pool) => {
  const result = await pool.query<{
    has_bypass_rls: boolean
    has_superuser: boolean
    can_create_database: boolean
    can_create_temp_objects: boolean
    can_create_roles: boolean
  }>(`
    WITH RECURSIVE effective_roles(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname = current_user
      UNION
      SELECT memberships.roleid
      FROM pg_auth_members AS memberships
      JOIN effective_roles ON memberships.member = effective_roles.role_oid
    )
    SELECT
      COALESCE(bool_or(roles.rolbypassrls), false) AS has_bypass_rls,
      COALESCE(bool_or(roles.rolsuper), false) AS has_superuser,
      COALESCE(bool_or(roles.rolcreatedb), false) AS can_create_database,
      COALESCE(bool_or(roles.rolcreaterole), false) AS can_create_roles
    FROM effective_roles
    JOIN pg_roles AS roles ON roles.oid = effective_roles.role_oid
  `)
  const role = result.rows[0]
  if (
    !role || role.has_bypass_rls || role.has_superuser ||
    role.can_create_database || role.can_create_roles
  ) {
    throw new Error('Application and migration roles must not have SUPERUSER, BYPASSRLS, CREATEDB, or CREATEROLE.')
  }
}

const assertUserDataRlsPolicies = async (pool: Pool) => {
  const result = await pool.query<{
    table_name: string
    rls_enabled: boolean
    rls_forced: boolean
    policy_count: number
    using_expression: string | null
    check_expression: string | null
    policy_is_expected: boolean
  }>(`
    SELECT expected.table_name,
      COALESCE(bool_or(c.relrowsecurity), false) AS rls_enabled,
      COALESCE(bool_or(c.relforcerowsecurity), false) AS rls_forced,
      COUNT(p.policyname)::integer AS policy_count,
      COALESCE(bool_and(
        p.policyname = 'account_isolation'
        AND p.permissive = 'PERMISSIVE'
        AND p.cmd = 'ALL'
        AND p.roles = ARRAY['public']::name[]
      ), false) AS policy_is_expected,
      MIN(p.qual) AS using_expression,
      MIN(p.with_check) AS check_expression
    FROM unnest($1::text[]) AS expected(table_name)
    LEFT JOIN pg_class c
      ON c.relname = expected.table_name
      AND c.relkind = 'r'
      AND c.relnamespace = 'public'::regnamespace
    LEFT JOIN pg_policies p
      ON p.schemaname = 'public'
      AND p.tablename = expected.table_name
    GROUP BY expected.table_name
  `, [userDataTables])
  const unsafeTables = result.rows.filter((table) =>
    !table.rls_enabled ||
    !table.rls_forced ||
    table.policy_count !== 1 ||
    !table.policy_is_expected ||
    normalizeRlsExpression(table.using_expression) !== normalizedExpectedRlsExpression ||
    normalizeRlsExpression(table.check_expression) !== normalizedExpectedRlsExpression,
  )
  if (unsafeTables.length > 0) {
    throw new Error(`RLS is missing or incomplete for: ${unsafeTables.map((table) => table.table_name).join(', ')}`)
  }
}

const assertRuntimeRolePrivileges = async (pool: Pool) => {
  const roleResult = await pool.query<{
    can_create_database: boolean
    can_create_temp_objects: boolean
    can_create_schema: boolean
    can_use_schema: boolean
    can_connect_database: boolean
    can_create_roles: boolean
    can_create_databases: boolean
    owns_public_objects: boolean
  }>(`
    WITH RECURSIVE effective_roles(role_oid) AS (
      SELECT oid FROM pg_roles WHERE rolname = current_user
      UNION
      SELECT memberships.roleid
      FROM pg_auth_members AS memberships
      JOIN effective_roles ON memberships.member = effective_roles.role_oid
    )
    SELECT
      has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_database,
      has_database_privilege(current_user, current_database(), 'TEMPORARY') AS can_create_temp_objects,
      has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_schema,
      has_schema_privilege(current_user, 'public', 'USAGE') AS can_use_schema,
      has_database_privilege(current_user, current_database(), 'CONNECT') AS can_connect_database,
      COALESCE(bool_or(roles.rolcreaterole), false) AS can_create_roles,
      COALESCE(bool_or(roles.rolcreatedb), false) AS can_create_databases,
      EXISTS (
        SELECT 1
        FROM pg_namespace AS schemas
        WHERE schemas.nspname <> 'information_schema'
          AND left(schemas.nspname, 3) <> 'pg_'
          AND (
            schemas.nspowner IN (SELECT role_oid FROM effective_roles)
            OR has_schema_privilege(current_user, schemas.oid, 'CREATE')
          )
      ) OR EXISTS (
        SELECT 1
        FROM pg_class AS objects
        JOIN pg_namespace AS namespaces ON namespaces.oid = objects.relnamespace
        WHERE namespaces.nspname <> 'information_schema'
          AND left(namespaces.nspname, 3) <> 'pg_'
          AND objects.relkind IN ('r', 'p', 'v', 'm', 'S', 'f', 'i', 'I', 'c')
          AND objects.relowner IN (SELECT role_oid FROM effective_roles)
      ) OR EXISTS (
        SELECT 1
        FROM pg_proc AS routines
        JOIN pg_namespace AS namespaces ON namespaces.oid = routines.pronamespace
        WHERE namespaces.nspname <> 'information_schema'
          AND left(namespaces.nspname, 3) <> 'pg_'
          AND routines.proowner IN (SELECT role_oid FROM effective_roles)
      ) OR EXISTS (
        SELECT 1
        FROM pg_type AS types
        JOIN pg_namespace AS namespaces ON namespaces.oid = types.typnamespace
        WHERE namespaces.nspname <> 'information_schema'
          AND left(namespaces.nspname, 3) <> 'pg_'
          AND types.typowner IN (SELECT role_oid FROM effective_roles)
      ) AS owns_public_objects
    FROM effective_roles
    JOIN pg_roles AS roles ON roles.oid = effective_roles.role_oid
  `)
  const role = roleResult.rows[0]
  if (
    !role || !role.can_use_schema || !role.can_connect_database ||
    role.can_create_database ||
    role.can_create_schema || role.can_create_roles ||
    role.can_create_databases || role.owns_public_objects
  ) {
    throw new Error('Runtime PostgreSQL role must not have DDL privileges or own public objects.')
  }

  const privilegeResult = await pool.query<{
    table_name: string
    column_name: string
    can_select: boolean
    can_insert: boolean
    can_update: boolean
    can_delete: boolean
    can_truncate: boolean
    can_reference: boolean
    can_trigger: boolean
  }>(`
    SELECT relations.relname AS table_name,
      attributes.attname AS column_name,
      has_column_privilege(current_user, relations.oid, attributes.attnum, 'SELECT') AS can_select,
      has_column_privilege(current_user, relations.oid, attributes.attnum, 'INSERT') AS can_insert,
      has_column_privilege(current_user, relations.oid, attributes.attnum, 'UPDATE') AS can_update,
      has_table_privilege(current_user, relations.oid, 'DELETE') AS can_delete,
      has_table_privilege(current_user, relations.oid, 'TRUNCATE') AS can_truncate,
      has_table_privilege(current_user, relations.oid, 'REFERENCES') AS can_reference,
      has_table_privilege(current_user, relations.oid, 'TRIGGER') AS can_trigger
    FROM pg_class AS relations
    JOIN pg_namespace AS namespaces ON namespaces.oid = relations.relnamespace
    JOIN pg_attribute AS attributes ON attributes.attrelid = relations.oid
    WHERE namespaces.nspname = 'public'
      AND relations.relname IN ('users', 'sessions')
      AND attributes.attnum > 0
      AND NOT attributes.attisdropped
  `)
  const allowedPrivileges: Record<string, string[]> = {
    'users.id': ['SELECT'],
    'users.username': ['SELECT', 'INSERT'],
    'users.username_normalized': ['SELECT', 'INSERT'],
    'users.password_hash': ['SELECT', 'INSERT'],
    'sessions.user_id': ['SELECT', 'INSERT'],
    'sessions.token_hash': ['SELECT', 'INSERT'],
    'sessions.expires_at': ['SELECT', 'INSERT'],
    'sessions.revoked_at': ['SELECT', 'UPDATE'],
  }
  const privilegeErrors: string[] = []
  for (const column of privilegeResult.rows) {
    const key = `${column.table_name}.${column.column_name}`
    const allowed = allowedPrivileges[key] ?? []
    const actual = [
      column.can_select ? 'SELECT' : null,
      column.can_insert ? 'INSERT' : null,
      column.can_update ? 'UPDATE' : null,
      column.can_delete ? 'DELETE' : null,
    ].filter((privilege): privilege is string => privilege !== null)
    const missing = allowed.filter((privilege) => !actual.includes(privilege))
    const excessive = actual.filter((privilege) => !allowed.includes(privilege))
    if (missing.length) privilegeErrors.push(`${key} missing ${missing.join('/')}`)
    if (excessive.length) privilegeErrors.push(`${key} excessive ${excessive.join('/')}`)
    if (column.can_truncate || column.can_reference || column.can_trigger) {
      privilegeErrors.push(`${key} has an unnecessary table privilege`)
    }
  }
  const checkedColumns = new Set(privilegeResult.rows.map((column) => `${column.table_name}.${column.column_name}`))
  for (const column of Object.keys(allowedPrivileges)) {
    if (!checkedColumns.has(column)) privilegeErrors.push(`${column} is missing from the auth schema`)
  }
  if (privilegeErrors.length) {
    throw new Error(`Runtime auth table privileges are invalid: ${privilegeErrors.join(', ')}`)
  }

  const financialPrivileges = await pool.query<{
    table_name: string
    can_select: boolean
    can_insert: boolean
    can_update: boolean
    can_delete: boolean
    can_truncate: boolean
    can_reference: boolean
    can_trigger: boolean
  }>(`
    SELECT relations.relname AS table_name,
      has_table_privilege(current_user, relations.oid, 'SELECT') AS can_select,
      has_table_privilege(current_user, relations.oid, 'INSERT') AS can_insert,
      has_table_privilege(current_user, relations.oid, 'UPDATE') AS can_update,
      has_table_privilege(current_user, relations.oid, 'DELETE') AS can_delete,
      has_table_privilege(current_user, relations.oid, 'TRUNCATE') AS can_truncate,
      has_table_privilege(current_user, relations.oid, 'REFERENCES') AS can_reference,
      has_table_privilege(current_user, relations.oid, 'TRIGGER') AS can_trigger
    FROM pg_class AS relations
    JOIN pg_namespace AS namespaces ON namespaces.oid = relations.relnamespace
    WHERE namespaces.nspname = 'public'
      AND relations.relname = ANY($1::text[])
      AND relations.relkind IN ('r', 'p')
  `, [userDataTables])
  const unexpectedFinancialGrants = financialPrivileges.rows.filter((table) =>
    table.can_select || table.can_insert || table.can_update || table.can_delete ||
    table.can_truncate || table.can_reference || table.can_trigger,
  )
  if (unexpectedFinancialGrants.length) {
    throw new Error(
      `Runtime financial table grants are premature while data APIs are disabled: ${unexpectedFinancialGrants.map((table) => table.table_name).join(', ')}`,
    )
  }
}

const validatePoolConfiguration = () => {
  if (!Number.isSafeInteger(poolMax) || poolMax < 1 || poolMax > 50) {
    throw new Error('PG_POOL_MAX must be an integer from 1 to 50.')
  }
}

const validateConfiguration = () => {
  validatePoolConfiguration()
  if (allowedOrigins.has('*')) throw new Error('CORS_ORIGINS must contain explicit origins, not a wildcard.')
  if (allowedOrigins.size === 0) throw new Error('CORS_ORIGINS must include at least one allowed origin.')
  for (const origin of allowedOrigins) {
    let parsedOrigin: URL
    try {
      parsedOrigin = new URL(origin)
    } catch {
      throw new Error(`Invalid CORS origin: ${origin}`)
    }
    if (!['http:', 'https:'].includes(parsedOrigin.protocol) || parsedOrigin.origin !== origin) {
      throw new Error(`CORS_ORIGINS entries must be exact http(s) origins: ${origin}`)
    }
  }
  if (!cookieSecure && [...allowedOrigins].some((origin) => origin.startsWith('https://'))) {
    throw new Error('Secure cookies are required when HTTPS origins are allowed.')
  }
  if (!['lax', 'strict', 'none'].includes(SESSION_COOKIE_SAME_SITE)) {
    throw new Error('SESSION_COOKIE_SAME_SITE must be lax, strict, or none.')
  }
  if (
    process.env.SESSION_COOKIE_SECURE !== undefined &&
    !['true', 'false'].includes(process.env.SESSION_COOKIE_SECURE.toLowerCase())
  ) {
    throw new Error('SESSION_COOKIE_SECURE must be true or false.')
  }
  if (!Number.isSafeInteger(SESSION_TTL_DAYS) || SESSION_TTL_DAYS < 1 || SESSION_TTL_DAYS > 365) {
    throw new Error('SESSION_TTL_DAYS must be an integer from 1 to 365.')
  }
  if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
    throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.')
  }
  if (isProduction && trustProxyHops < 1) {
    throw new Error('TRUST_PROXY_HOPS must match the Render proxy topology in production.')
  }
}

const csrfProtection = (
  request: express.Request,
  response: express.Response,
  next: express.NextFunction,
) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next()

  const origin = request.header('origin')
  const hasCookieSession = Boolean(getCookieSessionToken(request))
  if (origin && allowedOrigins.has(origin)) return next()
  if (!origin && !hasCookieSession) return next()

  return response.status(403).json({ error: 'Origin không được phép cho yêu cầu này.' })
}

const authenticate = async (
  request: express.Request,
  response: express.Response,
  next: express.NextFunction,
) => {
  const token = getSessionToken(request)
  if (!token) {
    clearSessionCookie(response)
    return response.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' })
  }

  try {
    const result = await getRuntimePool().query<AuthenticatedUser>(`
      SELECT users.id, users.username
      FROM public.sessions
      JOIN public.users ON users.id = sessions.user_id
      WHERE sessions.token_hash = $1
        AND sessions.expires_at > NOW()
        AND sessions.revoked_at IS NULL
    `, [tokenHash(token)])
    if (result.rowCount !== 1) {
      clearSessionCookie(response)
      return response.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' })
    }

    response.locals.user = result.rows[0]
    response.locals.sessionToken = token
    return next()
  } catch (error) {
    return next(error)
  }
}

const issueSession = async (userId: string) => {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
  await getRuntimePool().query(
    'INSERT INTO public.sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash(token), expiresAt],
  )
  return token
}

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin))
  },
  credentials: true,
}))
app.use('/api', apiRateLimit)
app.use('/api', csrfProtection)
app.use(express.json({ limit: '2mb' }))

app.get('/', (_request, response) => {
  response.json({ message: 'Mochi backend is running.' })
})

app.get('/api/health', async (_request, response, next) => {
  try {
    await getRuntimePool().query('SELECT 1')
    response.json({ status: 'ok', message: 'Mochi API and PostgreSQL are working.' })
  } catch (error) {
    next(error)
  }
})

app.post('/api/auth/signup', authRateLimit, async (request, response, next) => {
  const username = typeof request.body?.username === 'string' ? request.body.username.trim() : ''
  const password = typeof request.body?.password === 'string' ? request.body.password : ''
  if (!usernamePattern.test(username)) {
    return response.status(400).json({ error: 'Tên cần dài 2–30 ký tự; chỉ dùng chữ, số, dấu cách hoặc . _ \' -' })
  }
  if (password.length < 8 || password.length > 128) {
    return response.status(400).json({ error: 'Mật khẩu cần có từ 8 đến 128 ký tự.' })
  }

  const client = await getRuntimePool().connect()
  try {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id })
    await client.query('BEGIN')
    const userResult = await client.query<{ id: string; username: string }>(`
      INSERT INTO public.users (username, username_normalized, password_hash)
      VALUES ($1, $2, $3)
      RETURNING id, username
    `, [username, normalizeUsername(username), passwordHash])
    const user = userResult.rows[0]
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
    await client.query(
      'INSERT INTO public.sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, tokenHash(token), expiresAt],
    )
    await client.query('COMMIT')
    setSessionCookie(response, token)
    return response.status(201).json({ token, username: user.username })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      return response.status(409).json({ error: 'Tên tài khoản này đã được sử dụng.' })
    }
    return next(error)
  } finally {
    client.release()
  }
})

app.post('/api/auth/signin', authRateLimit, async (request, response, next) => {
  const username = typeof request.body?.username === 'string' ? request.body.username.trim() : ''
  const password = typeof request.body?.password === 'string' ? request.body.password : ''
  if (!username || password.length > 128) {
    return response.status(401).json({ error: 'Tên tài khoản hoặc mật khẩu chưa chính xác.' })
  }

  try {
    const result = await getRuntimePool().query<{ id: string; username: string; password_hash: string }>(`
      SELECT id, username, password_hash
      FROM public.users
      WHERE username_normalized = $1
    `, [normalizeUsername(username)])
    const user = result.rows[0]
    if (!user || !(await argon2.verify(user.password_hash, password))) {
      return response.status(401).json({ error: 'Tên tài khoản hoặc mật khẩu chưa chính xác.' })
    }

    const token = await issueSession(user.id)
    setSessionCookie(response, token)
    return response.json({ token, username: user.username })
  } catch (error) {
    return next(error)
  }
})

app.get('/api/auth/session', authenticate, (_request, response) => {
  const user = response.locals.user as AuthenticatedUser
  response.json({ username: user.username })
})

app.post('/api/auth/signout', authenticate, async (_request, response, next) => {
  try {
    const user = response.locals.user as AuthenticatedUser
    await withUserTransaction(user, (client) => client.query(
      `UPDATE public.sessions
       SET revoked_at = NOW()
       WHERE token_hash = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [tokenHash(response.locals.sessionToken as string), user.id],
    ))
    clearSessionCookie(response)
    return response.status(204).end()
  } catch (error) {
    return next(error)
  }
})

app.all('/api/data', (_request, response) => {
  response.setHeader('Retry-After', '0')
  return response.status(503).json({
    error: 'Đồng bộ dữ liệu cloud đang tạm khóa cho đến khi hoàn tất cơ chế merge an toàn.',
  })
})

app.post('/api/chat', (_request, response) => {
  return response.status(503).json({
    error: 'Endpoint trò chuyện tạm thời bị vô hiệu hóa cho đến khi có xác thực.',
  })
})

const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error)

  const errorStatus = typeof error === 'object' && error !== null && 'status' in error
    ? error.status
    : undefined
  const status = typeof errorStatus === 'number' && errorStatus >= 400 && errorStatus < 500
    ? errorStatus
    : 500
  if (status >= 500) console.error('Mochi request failed.')
  return response.status(status).json({
    error: status >= 500 ? 'Đã xảy ra lỗi máy chủ.' : 'Yêu cầu không hợp lệ.',
  })
}
app.use(errorHandler)

const assertSchemaOwnerReady = async (client: PoolClient) => {
  const schemaResult = await client.query<{
    is_no_login: boolean
    owns_public_schema: boolean
    can_create_in_public: boolean
  }>(`
    SELECT NOT owner_role.rolcanlogin AS is_no_login,
      schema.nspowner = owner_role.oid AS owns_public_schema,
      has_schema_privilege(current_user, schema.oid, 'CREATE') AS can_create_in_public
    FROM pg_namespace AS schema
    JOIN pg_roles AS owner_role ON owner_role.rolname = current_user
    WHERE schema.nspname = 'public'
  `)
  const schema = schemaResult.rows[0]
  if (!schema || !schema.is_no_login || !schema.owns_public_schema || !schema.can_create_in_public) {
    throw new Error('MIGRATION_SCHEMA_OWNER must be NOLOGIN, own public, and have CREATE there.')
  }

  const relationResult = await client.query<{
    relation_name: string
    relation_kind: string
    owned_by_schema_owner: boolean
  }>(`
    SELECT relations.relname AS relation_name,
      relations.relkind AS relation_kind,
      relations.relowner = owner_role.oid AS owned_by_schema_owner
    FROM pg_class AS relations
    JOIN pg_namespace AS namespaces ON namespaces.oid = relations.relnamespace
    JOIN pg_roles AS owner_role ON owner_role.rolname = current_user
    WHERE namespaces.nspname = 'public'
      AND relations.relname = ANY($1::text[])
      AND relations.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
  `, [[
    'users', 'sessions', 'money_sources', 'transactions', 'budgets', 'goals',
    'goal_contributions', 'tasks', 'mochi_points', 'user_preferences', 'schema_migrations',
  ]])
  const foreignOwnedRelations = relationResult.rows
    .filter((relation) => !relation.owned_by_schema_owner || relation.relation_kind !== 'r')
  if (foreignOwnedRelations.length) {
    throw new Error(
      `Migration relations must be ordinary tables owned by the schema owner: ${foreignOwnedRelations.map((relation) => relation.relation_name).join(', ')}`,
    )
  }

  const functionResult = await client.query<{ function_name: string; owned_by_schema_owner: boolean }>(`
    SELECT routines.proname AS function_name,
      routines.proowner = owner_role.oid AS owned_by_schema_owner
    FROM pg_proc AS routines
    JOIN pg_namespace AS namespaces ON namespaces.oid = routines.pronamespace
    JOIN pg_roles AS owner_role ON owner_role.rolname = current_user
    WHERE namespaces.nspname = 'public'
      AND routines.proname = ANY($1::text[])
  `, [[
    'enforce_goal_contribution_transaction_match',
    'enforce_transaction_goal_contribution_match',
    'enforce_opening_balance_transaction_match',
    'enforce_referenced_opening_balance_transaction_match',
  ]])
  const foreignOwnedFunctions = functionResult.rows.filter((functionRecord) =>
    !functionRecord.owned_by_schema_owner,
  )
  if (foreignOwnedFunctions.length) {
    throw new Error(
      `Schema owner must own existing migration functions: ${foreignOwnedFunctions.map((functionRecord) => functionRecord.function_name).join(', ')}`,
    )
  }
}

const migrations = [{
  version: 1,
  name: '001_initial.sql',
  file: resolve(__dirname, '../migrations/001_initial.sql'),
}, {
  version: 2,
  name: '002_financial_integrity.sql',
  file: resolve(__dirname, '../migrations/002_financial_integrity.sql'),
}]

const runMigrations = async (pool: Pool, schemaOwner: string) => {
  if (!isSafeRoleName(schemaOwner)) {
    throw new Error('MIGRATION_SCHEMA_OWNER must be a simple PostgreSQL role name.')
  }
  const client = await pool.connect()
  try {
    const membership = await client.query<{ can_set_role: boolean }>(
      'SELECT pg_has_role(current_user, $1::name, \'MEMBER\') AS can_set_role',
      [schemaOwner],
    )
    if (!membership.rows[0]?.can_set_role) {
      throw new Error('Migration login must be a member of MIGRATION_SCHEMA_OWNER.')
    }
    await client.query(`SET ROLE "${schemaOwner}"`)
    console.log('Checkpoint 1: SET ROLE completed')
    await assertSafeSearchPath(client)
    console.log('Checkpoint 2: search_path checked')
    await assertSchemaOwnerReady(client)
    console.log('Checkpoint 3: schema owner checked')
    const schemaOwnerRole = await client.query<{
      rolbypassrls: boolean
      rolsuper: boolean
      rolcreatedb: boolean
      rolcreaterole: boolean
    }>(`
      SELECT rolbypassrls, rolsuper, rolcreatedb, rolcreaterole
      FROM pg_roles
      WHERE rolname = current_user
    `)
    const ownerRole = schemaOwnerRole.rows[0]
    if (
      !ownerRole || ownerRole.rolbypassrls || ownerRole.rolsuper ||
      ownerRole.rolcreatedb || ownerRole.rolcreaterole
    ) {
      throw new Error('Schema owner role must not have SUPERUSER, BYPASSRLS, CREATEDB, or CREATEROLE.')
    }
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version integer PRIMARY KEY,
        name text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT NOW()
      )
    `)
    console.log('Checkpoint 4: migration table created')
    for (const migration of migrations) {
      const sql = await readFile(migration.file, 'utf8')
      await client.query('BEGIN')
try {
  await client.query('SET LOCAL search_path TO public, pg_catalog, pg_temp')
  await client.query('SELECT pg_advisory_xact_lock($1)', [1_047_202_026])
        console.log('Checkpoint 6: advisory lock acquired')
        console.log('Checkpoint 7: before checking migration ledger')
        const applied = await client.query(
          'SELECT 1 FROM public.schema_migrations WHERE version = $1',
          [migration.version],
        )
        console.log('Checkpoint 8: migration ledger checked')
        if (applied.rowCount) {
          await client.query('COMMIT')
          console.log(`Migration ${migration.name} already applied.`)
          continue
        }
        console.log('Checkpoint 9: applying migration', migration.name)
        await client.query(sql)
        console.log('Checkpoint 10: migration SQL completed')
        await client.query(
          'INSERT INTO public.schema_migrations (version, name) VALUES ($1, $2)',
          [migration.version, migration.name],
        )
        await client.query('COMMIT')
        console.log(`Applied migration ${migration.name}.`)
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
    }
  } finally {
    client.release()
  }
}

const start = async () => {
  if (process.argv[2] === 'migrate') {
    if (!MIGRATION_DATABASE_URL) {
      throw new Error('MIGRATION_DATABASE_URL must be configured for the migration command.')
    }
    if (!MIGRATION_SCHEMA_OWNER) {
      throw new Error('MIGRATION_SCHEMA_OWNER must be configured for the migration command.')
    }
    validatePoolConfiguration()
    if (!isSafeRoleName(MIGRATION_SCHEMA_OWNER)) {
      throw new Error('MIGRATION_SCHEMA_OWNER must be a simple PostgreSQL role name.')
    }
    const migrationPool = createPool(MIGRATION_DATABASE_URL)
    migrationPool.on('error', () => {
      console.error('Mochi PostgreSQL migration client error.')
    })
    try {
      await assertPoolSearchPath(migrationPool)
      await assertNonPrivilegedRole(migrationPool)
      await runMigrations(migrationPool, MIGRATION_SCHEMA_OWNER)
    } finally {
      await migrationPool.end()
    }
    return
  }

  validateConfiguration()
  if (!DATABASE_URL) throw new Error('DATABASE_URL must be configured for the backend runtime.')
  runtimePool = createPool(DATABASE_URL)
  runtimePool.on('error', () => {
    console.error('Mochi PostgreSQL runtime client error.')
  })
  await runtimePool.query('SELECT 1')
  await assertPoolSearchPath(runtimePool)
  await assertNonPrivilegedRole(runtimePool)
  await assertRuntimeRolePrivileges(runtimePool)
  await assertUserDataRlsPolicies(runtimePool)
  const server = app.listen(PORT, () => {
    console.log(`Mochi backend listening on port ${PORT}`)
  })
  const shutdown = () => {
    server.close(() => {
      void runtimePool?.end().finally(() => process.exit(0))
    })
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}


void start().catch((error: unknown) => {
  console.error('Mochi backend startup failed:', error)
  void Promise.resolve(runtimePool?.end()).finally(() => process.exit(1))
})

