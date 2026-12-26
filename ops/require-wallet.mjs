import { mainnet } from '../authority.mjs'
import { existsSync } from 'node:fs'
const e = process.env
if (
  e.MODE !== 'wallet' ||
  e.TEST_DB ||
  (e.SOLANA_GENESIS && e.SOLANA_GENESIS !== mainnet) ||
  (!e.HELIUS_KEY && !(e.VISION_RPC_URL && (e.VISION_GRPC_URL || e.VISION_WS_URL))) ||
  !e.PUBLIC_ORIGIN ||
  e.PORT !== '4187' ||
  existsSync('.env.local')
)
  throw Error('Production requires isolated mainnet wallet settings')
if (!existsSync('target/debug/budget') || !existsSync('public/app.js'))
  throw Error('Missing native engine or web bundle')
