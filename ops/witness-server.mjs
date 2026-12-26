// One isolated instance per witness, with its own trusted archive and signing backend.
import { createServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { witness } from '../witness.mjs'
import { conn, programIdentity } from '../chain.mjs'
import { checkIdentity, releaseIssues } from '../release-config.mjs'
import { mainnet } from '../authority.mjs'
const env = process.env
const issues = releaseIssues(env, readFileSync('budget.so'))
if (issues.length) throw Error(issues.join(', '))
if (!['A', 'B'].includes(env.WITNESS_ROLE)) throw Error('Choose witness A or B')
const { archive, sign } = await import(
  pathToFileURL(resolve(env.WITNESS_BACKEND))
)
if (typeof archive !== 'function' || typeof sign !== 'function')
  throw Error('Archive and signing backend required')
const reviewer = witness({
  rpc: conn,
  network: mainnet,
  program: env.PROGRAM_ID,
  payer: env.OPERATOR,
  actor: env['CTO_SNAPSHOT_' + env.WITNESS_ROLE],
  attestors: [env.CTO_SNAPSHOT_A, env.CTO_SNAPSHOT_B],
  archive,
  sign,
  verifyProgram: async (id) => checkIdentity(await programIdentity(id), env),
})
const tls = {
  key: readFileSync(env.WITNESS_TLS_KEY),
  cert: readFileSync(env.WITNESS_TLS_CERT),
  ca: readFileSync(env.WITNESS_CLIENT_CA),
  requestCert: true,
  rejectUnauthorized: true,
}
if (!env.KEEPER_CLIENT_FINGERPRINT)
  throw Error('Pin the keeper client certificate fingerprint')
createServer(tls, async (req, res) => {
  if (
    req.socket.getPeerCertificate().fingerprint256 !==
      env.KEEPER_CLIENT_FINGERPRINT ||
    req.method !== 'POST' ||
    req.url !== '/attest' ||
    req.headers['content-type'] !== 'application/json'
  ) {
    res.writeHead(403)
    return res.end()
  }
  try {
    let body = ''
    for await (const part of req) {
      body += part
      if (body.length > 4096) throw Error('Request too large')
    }
    const { message, ...context } = JSON.parse(body)
    const signature = await reviewer.attest(
      Buffer.from(message, 'base64'),
      context,
    )
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({ signature: Buffer.from(signature).toString('base64') }),
    )
  } catch {
    res.writeHead(400)
    res.end()
  }
}).listen(Number(env.WITNESS_PORT || 8443), env.WITNESS_BIND || '127.0.0.1')
