export interface Config {
  baseUrl: string
  host: string
  port: number
  sessionSecret: string
  databaseUrl: string
  artifactDir: string
  githubClientId: string
  githubClientSecret: string
  adminGithubIds: Set<string>
}

function number(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const baseUrl = (env.CE_BASE_URL ?? 'http://127.0.0.1:8787').replace(/\/+$/, '')
  return {
    baseUrl,
    // 宝塔等反向代理部署建议绑定 127.0.0.1；Docker 内保持 0.0.0.0。
    host: (env.CE_HOST ?? '0.0.0.0').trim() || '0.0.0.0',
    port: number(env.CE_PORT, 8787),
    sessionSecret: env.CE_SESSION_SECRET ?? 'development-only-change-me',
    databaseUrl: env.CE_DATABASE_URL ?? './data/ce.db',
    artifactDir: env.CE_ARTIFACT_DIR ?? './data/artifacts',
    githubClientId: env.CE_GITHUB_CLIENT_ID ?? '',
    githubClientSecret: env.CE_GITHUB_CLIENT_SECRET ?? '',
    adminGithubIds: new Set((env.CE_ADMIN_GITHUB_IDS ?? '').split(',').map((item) => item.trim()).filter(Boolean))
  }
}
