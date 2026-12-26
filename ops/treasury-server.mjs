import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { treasuryStatus, preview } from '../treasury.mjs'
import { readConnection, redact } from '../rpc.mjs'
import { createRelay } from '../jito.mjs'
import { mainnet } from '../authority.mjs'

const rpc = readConnection()
const relay = createRelay()
const host = '127.0.0.1:4207'
const files = new Map([
  ['/', './treasury.html'],
  ['/review.js', './review.js'],
  ['/fee-policy.js', '../fee-policy.js'],
  ['/wallet-send.js', '../wallet-send.js'],
  ['/web3.js', '../node_modules/@solana/web3.js/lib/index.iife.min.js'],
])
createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.headers.host !== host) {
    res.writeHead(403)
    return res.end()
  }
  try {
    if (req.method === 'GET' && files.has(req.url)) {
      res.setHeader(
        'Content-Type',
        req.url === '/'
          ? 'text/html; charset=utf-8'
          : 'text/javascript; charset=utf-8',
      )
      return res.end(readFileSync(new URL(files.get(req.url), import.meta.url)))
    }
    res.setHeader('Content-Type', 'application/json')
    if (req.method === 'GET' && req.url === '/status')
      return res.end(JSON.stringify(await treasuryStatus(rpc)))
    if (
      req.method === 'POST' &&
      ['/preview', '/jito'].includes(req.url) &&
      req.headers.origin === 'http://' + host &&
      req.headers['content-type'] === 'application/json'
    ) {
      let body = ''
      for await (const part of req) {
        body += part
        if (body.length > 4096) throw Error('Request too large.')
      }
      const payload = JSON.parse(body)
      const answer =
        req.url === '/preview'
          ? relay.issue(
              { ...(await preview(rpc, payload)), expires: Date.now() + 45000 },
              mainnet,
            )
          : await relay.submit(payload)
      return res.end(JSON.stringify(answer))
    }
    res.writeHead(404)
    res.end()
  } catch (err) {
    res.statusCode = 400
    res.end(JSON.stringify({ error: redact(err.message) }))
  }
}).listen(4207, '127.0.0.1', () =>
  console.log('Treasury review http://' + host),
)
