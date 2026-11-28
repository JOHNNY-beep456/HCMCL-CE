import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { SCHEMA_SQL } from './schema.js'

export type Row = Record<string, unknown>

export interface Db {
  all<T = Row>(sql: string, params?: unknown[]): T[]
  get<T = Row>(sql: string, params?: unknown[]): T | undefined
  run(sql: string, params?: unknown[]): void
  close(): void
}

/** 使用 Node 内置 SQLite；`:memory:` 供测试，文件路径会自动创建父目录。 */
export function createDatabase(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const sqlite = new DatabaseSync(path)
  sqlite.exec('PRAGMA journal_mode = WAL')
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec(SCHEMA_SQL)
  return {
    all<T = Row>(sql: string, params: unknown[] = []): T[] {
      const statement = sqlite.prepare(sql)
      statement.setReturnArrays(false)
      return statement.all(...(params as never[])) as T[]
    },
    get<T = Row>(sql: string, params: unknown[] = []): T | undefined {
      const statement = sqlite.prepare(sql)
      statement.setReturnArrays(false)
      return statement.get(...(params as never[])) as T | undefined
    },
    run(sql: string, params: unknown[] = []): void {
      sqlite.prepare(sql).run(...(params as never[]))
    },
    close(): void { sqlite.close() }
  }
}
