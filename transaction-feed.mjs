import { loadPackageDefinition, credentials } from '@grpc/grpc-js'
import { loadSync } from '@grpc/proto-loader'
import { fileURLToPath } from 'node:url'
import bs58 from 'bs58'
import { visionGrpc, visionAuthority, marketSocket } from './rpc.mjs'

// Only the server sees the upstream. All tabs and mint watchers share a stream.
function openVision() {
  const endpoint = new URL(visionGrpc)
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
  if (
    !(
      endpoint.protocol === 'https:' ||
      (local && endpoint.protocol === 'http:')
    ) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/'
  )
    throw Error('Expected a secure gRPC host or a loopback tunnel')
  const { geyser } = loadPackageDefinition(
    loadSync(fileURLToPath(new URL('./ops/geyser.proto', import.meta.url))),
  )
  const client = new geyser.Geyser(
    endpoint.host,
    endpoint.protocol === 'https:'
      ? credentials.createSsl()
      : credentials.createInsecure(),
    visionAuthority ? { 'grpc.default_authority': visionAuthority } : {},
  )
  const call = client.subscribe()
  call.once('close', () => client.close())
  return call
}
export function createFeed(open = openVision) {
  const listeners = new Set()
  let call,
    timer,
    pulse,
    last,
    failures = 0,
    online = false
  let keys = new Map()
  function stop() {
    clearTimeout(timer)
    clearInterval(pulse)
    const old = call
    call = null
    online = false
    old?.cancel()
  }
  function lost() {
    stop()
    for (const sub of listeners) sub.status(false)
    if (listeners.size)
      timer = setTimeout(
        update,
        Math.min(15000, 500 * 2 ** Math.min(failures++, 5)),
      )
  }
  function update() {
    const accounts = new Set([...listeners].flatMap((x) => [...x.addresses]))
    keys = new Map(
      [...accounts].map((a) => [bs58.decode(a).toString('base64'), a]),
    )
    if (!accounts.size) return stop()
    try {
      if (!call) {
        const current = (call = open())
        const close = () => {
          if (call === current) lost()
        }
        current.on('error', close).once('end', close).once('close', close)
        last = Date.now()
        current.on('data', (msg) => {
          if (call !== current) return
          last = Date.now()
          if (msg.ping) current.write({ ping: { id: 1 } })
          if (!online) {
            failures = 0
            online = true
            for (const sub of listeners) sub.status(true)
          }
          const info = msg.transaction?.transaction
          if (
            !info?.meta ||
            info.meta.err ||
            info.isVote ||
            info.signature?.length !== 64
          )
            return
          const all = [
            info.transaction?.message?.accountKeys,
            info.meta.loadedWritableAddresses,
            info.meta.loadedReadonlyAddresses,
          ]
          const matched = new Set()
          for (const group of all)
            for (const k of group ?? []) {
              const address = keys.get(k.toString('base64'))
              if (address) matched.add(address)
            }
          if (!matched.size) return
          const event = {
            signature: bs58.encode(info.signature),
            logs: info.meta.logMessages ?? [],
            slot: Number(msg.transaction.slot),
          }
          for (const address of matched)
            for (const sub of listeners)
              if (sub.addresses.has(address)) sub.log(address, event)
        })
        pulse = setInterval(() => {
          if (Date.now() - last > 35000) return close()
          current.write({ ping: { id: 1 } })
        }, 10000)
      }
      call.write({
        transactions: {
          budget: { vote: false, failed: false, accountInclude: [...accounts] },
        },
        commitment: 1,
      })
      call.write({ ping: { id: 1 } })
    } catch {
      lost()
    }
  }
  return (addresses, { log, status }) => {
    const sub = { addresses: new Set(addresses), log, status }
    listeners.add(sub)
    clearTimeout(timer)
    timer = setTimeout(update, 80)
    if (online)
      queueMicrotask(() => {
        if (online && listeners.has(sub)) status(true)
      })
    return () => {
      if (!listeners.delete(sub)) return
      clearTimeout(timer)
      if (!listeners.size) {
        keys.clear()
        stop()
      } else timer = setTimeout(update, 80)
    }
  }
}
const subscribe = createFeed()
export function watchLogs(addresses, handlers) {
  if (visionGrpc) return subscribe(addresses, handlers)
  // Optional WebSocket transport for installations with no Yellowstone service.
  let socket,
    timer,
    closed = false
  function connect() {
    if (closed) return
    const byId = new Map()
    const ws = (socket = new WebSocket(marketSocket()))
    ws.onopen = () => {
      let id = 0
      function next() {
        if (closed || ws.readyState !== 1 || id === addresses.length) return
        const address = addresses[id++]
        ws.send(
          JSON.stringify({
            jsonrpc: '2.0',
            id,
            method: 'logsSubscribe',
            params: [{ mentions: [address] }, { commitment: 'confirmed' }],
          }),
        )
        timer = setTimeout(next, 85)
      }
      next()
    }
    ws.onmessage = (e) => {
      if (closed) return
      try {
        const msg = JSON.parse(e.data)
        if (msg.error) return ws.close()
        if (msg.id && Number.isInteger(msg.result)) {
          byId.set(msg.result, addresses[msg.id - 1])
          handlers.status(true, addresses[msg.id - 1])
          return
        }
        const value = msg.params?.result?.value
        const key = byId.get(msg.params?.subscription)
        if (key && value && !value.err) handlers.log(key, value)
      } catch {}
    }
    ws.onerror = () => ws.close()
    ws.onclose = () => {
      if (closed) return
      handlers.status(false)
      timer = setTimeout(connect, 4500)
    }
  }
  connect()
  return () => {
    closed = true
    clearTimeout(timer)
    socket?.close()
  }
}
