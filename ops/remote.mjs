import { request } from 'node:https'
import { readFileSync } from 'node:fs'
import { createSecureContext } from 'node:tls'
import { mainnet, verifiedSignature } from '../authority.mjs'

const roles = ['SIGNER', 'CTO_A', 'CTO_B']
export function remoteConfig(env) {
  const origins = roles.map((role) => {
    const url = env[role + '_ORIGIN']
    if (!url?.startsWith('https://') || URL.parse(url)?.origin !== url)
      throw Error('Set exact HTTPS origin for ' + role)
    return url
  })
  if (new Set(origins.map((url) => new URL(url).hostname)).size !== 3)
    throw Error('Use distinct signer hosts')
  const tls = {}
  for (const name of ['ca', 'cert', 'key']) {
    const key = 'KEEPER_TLS_' + name.toUpperCase()
    if (!env[key]) throw Error('Missing ' + key)
    tls[name] = readFileSync(env[key])
  }
  createSecureContext(tls)
  return { origins, tls }
}
function post(url, tls, data) {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        ...tls,
        method: 'POST',
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(10000),
        headers: { 'content-type': 'application/json' },
      },
      (res) => {
        let body = ''
        res.on('error', reject)
        res.on('data', (chunk) => {
          body += chunk
          if (body.length > 1024) res.destroy(Error('Invalid signer response'))
        })
        res.on('end', () => {
          if (res.statusCode !== 200)
            return reject(Error('Signer rejected request'))
          try {
            resolve(JSON.parse(body))
          } catch {
            reject(Error('Malformed signer response'))
          }
        })
      },
    )
    req.on('error', reject)
    req.end(JSON.stringify(data))
  })
}
export function remote(
  role,
  env = process.env,
  config = remoteConfig(env),
  transport = post,
) {
  const index = roles.indexOf(role)
  if (index < 0) throw Error('Unknown signer role')
  return async (bytes, context) => {
    const { actor, action, mint, manifest } = context
    const key =
      index === 0
        ? ['price', 'observe'].includes(action)
          ? env.ORACLE
          : env.OPERATOR
        : env[index === 1 ? 'CTO_SNAPSHOT_A' : 'CTO_SNAPSHOT_B']
    if (
      !actor ||
      actor !== key ||
      !mint ||
      !bytes.length ||
      bytes.length > 1232 ||
      (index !== 0 &&
        (context.network !== mainnet ||
          context.program !== env.PROGRAM_ID ||
          manifest?.mint !== mint ||
          !Number.isSafeInteger(manifest.slot)))
    )
      throw Error('Invalid signer context')
    const message = Buffer.from(bytes)
    const payload = {
      network: mainnet,
      program: env.PROGRAM_ID,
      actor,
      mint,
      message: message.toString('base64'),
      ...(index === 0
        ? { action }
        : { manifest: { mint, slot: manifest.slot } }),
    }
    const { signature } = await transport(
      config.origins[index] + (index === 0 ? '/sign' : '/attest'),
      config.tls,
      payload,
    )
    if (!(await verifiedSignature(actor, message, signature)))
      throw Error('Invalid remote signature')
    return Buffer.from(signature, 'base64')
  }
}
