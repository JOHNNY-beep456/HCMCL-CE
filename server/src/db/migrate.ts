import { createDatabase } from './client.js'

const path = process.env.CE_DATABASE_URL ?? './data/ce.db'
createDatabase(path)
console.log(`[hcmcl-ce] database ready: ${path}`)
