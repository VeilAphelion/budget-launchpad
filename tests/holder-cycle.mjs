// Isolated Solana bank. Move only this process's clock to the next payout window.
import assert from 'node:assert/strict'
import {demo} from '../engine.mjs'
if (process.env.TEST_DB !== 'yes' || !process.env.PORT) throw Error('Requires an unused QA port')
process.env.MODE='sandbox'
process.env.TEST_RUN='round-'+process.pid+'-'+Date.now()
const origin='http://127.0.0.1:'+process.env.PORT
const base = Date.now
let offset=0
Date.now=()=>base()+offset
await import('../server.mjs')
async function api(path, body){
  const res=await fetch(origin+'/api/'+path,body ? {method:'POST',headers:{Origin:origin,'content-type':'application/json'},body:JSON.stringify(body)}:{})
  const result=await res.json()
  if(!res.ok)throw Error((body?.action||path)+' '+result.error)
  return result
}
const {config:c}=await api('list')
assert.equal(c.network,false)
let p=await api('create',{name:'Reserve round',symbol:'ROUND',kind:'Public',mode:'Dynamic Fees',devBps:1500,holderFees:'1'})
const [alice,bob]=c.voters
const run=async(action,actor,value={})=>{
  p=await api('action/'+p.mint,{actor,action,value,seq:p.events.length})
}
await run('buy',bob,'0.3')
await run('buy',c.owner,'0.1')
for(let i=0;i<8 && p.chain.pending<1300000000;i++){
  await run('buy',alice,'43')
  await run('sell',alice,String(Math.floor(p.vmBalances[alice])-1000000))
}
await run('distribute',alice)
const gross=p.balance
await run('run',alice)
const credit=p.chain.cto.credited
assert.ok(credit>=1e9,'reserve too small: '+credit)
assert.equal(credit+p.state.paid+Math.floor(gross*0.05),gross)
assert.equal(p.chain.cto.paid,0)
const payer=demo('delivery')
await run('autoHolders',payer)
assert.equal(p.chain.cto.round,0)
offset+=21600*1000
await run('autoHolders',payer)
assert.equal(p.chain.cto.round,1)
const snapshot=await api('holders/'+p.mint)
assert.deepEqual(snapshot.rows.map(([k])=>k).sort(),[alice,bob].sort())
await run('autoHolders',payer)
assert.equal(p.chain.cto.paid,credit)
assert.equal(p.chain.cto.cursor,2)
await run('autoHolders',payer)
assert.equal(p.chain.cto.paid,credit)
assert.equal(p.chain.cto.round,1)
console.log('Sharing > holders PASS', {gross,creator:p.state.paid,credit,paid:p.chain.cto.paid,recipients:p.chain.cto.cursor})
process.exit(0)
