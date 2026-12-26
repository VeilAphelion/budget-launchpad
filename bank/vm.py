"""Isolated LiteSVM transport. Only local transactions, with signature verification."""
import sys, json, traceback
from base64 import b64decode, b64encode
from pathlib import Path
from solders.account import Account
from solders.pubkey import Pubkey
from solders.rent import Rent
from solders.litesvm import LiteSVM
from solders.transaction import VersionedTransaction
from solders.transaction_metadata import FailedTransactionMetadata

vm = LiteSVM()
key = Pubkey.from_string


def encode(data):
    return b64encode(data).decode()


def dump(a):
    return [a.lamports, str(a.owner), encode(a.data),a.executable] if a else None


# Synthetic Pyth PriceUpdateV2 for this isolated VM only. No network reads or writes.
def local_price(stamp, mode='valid'):
    price = bytearray(134)
    price[:8]=bytes.fromhex('22f123639d7ef4cd')
    price[40] = 0 if mode=='partial' else 1
    price[41:73]=bytes.fromhex('ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d')
    if mode=='wrong-feed': price[42]=0
    price[73:81]=(15000000000).to_bytes(8,'little')
    price[81:89]=(1000000000 if mode=='uncertain' else 1000000).to_bytes(8,'little')
    price[89:93]=(-8).to_bytes(4,'little',signed=True)
    price[93:101]=max(0,stamp-(100 if mode=='stale' else 0)).to_bytes(8,'little')
    owner=key('rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp') if mode!='wrong-owner' else Pubkey.default()
    vm.set_account(key('7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE'), Account(10000000,bytes(price),owner))

def run(op, **p):
    if op == 'init':
        if p.get('lab'): vm.with_blockhash_check(False)
        vm.set_rent(Rent(p['rate']))
        vm.warp_to_slot(p['slot'])
        vm.add_program(key(p['program']), Path(p.get('binary','vault.so')).read_bytes())
        for owner, lamports in p['fund'].items():
            vm.airdrop(key(owner), lamports)
    elif op == 'load':
        for address, data in p['accounts'].items():
            if isinstance(data, str):
                vm.add_program(key(address), Path(data).read_bytes())
            elif data:
                lamports, owner, raw = data
                vm.set_account(key(address), Account(lamports, b64decode(raw), key(owner)))
    elif op == 'get':
        return [dump(vm.get_account(key(k))) for k in p['keys']]
    elif op == 'seats':
        return [[str(k), dump(a)] for k, a in vm.get_program_accounts(key(p['program']))
                if len(a.data) == 192 and a.data[32:64] == bytes(key(p['mint']))
                and a.data[160:168] == bytes(8)]
    elif op == 'holders':
        return [[str(k), dump(a)] for k, a in vm.get_program_accounts(key(p['token']))
                if a.data[:32] == bytes(key(p['mint'])) and len(a.data) >= 165]
    elif op == 'clock':
        c = vm.get_clock()
        c.unix_timestamp=p['time']
        vm.set_clock(c)
        local_price(c.unix_timestamp)
    elif op == 'advance':
        vm.warp_to_slot(p['slot'])
        if p.get('lab'): vm.set_slot_hashes([(p['slot'],vm.latest_blockhash())])
    elif op == 'hash':
        vm.expire_blockhash()
        return str(vm.latest_blockhash())
    elif op == 'simulate':
        local_price(vm.get_clock().unix_timestamp,p.get('fixture','valid'))
        vm.with_sigverify(False)
        try:
            r=vm.simulate_transaction(VersionedTransaction.from_bytes(b64decode(p['tx'])))
        finally:
            vm.with_sigverify(True)
            local_price(vm.get_clock().unix_timestamp)
        if isinstance(r,FailedTransactionMetadata):
            return dict(error=str(r.err()),logs=r.meta().logs()[-10:])
        if p.get('post'):
            accounts = {str(k): dump(a) for k, a in r.post_accounts()}
            return dict(ok=True, logs=r.meta().logs(), accounts=[accounts.get(k) for k in p['post']])
        return dict(ok=True, logs=r.meta().logs())
    elif op == 'send':
        c = vm.get_clock()
        c.unix_timestamp = p['time']
        vm.set_clock(c)
        local_price(c.unix_timestamp)
        tx = VersionedTransaction.from_bytes(b64decode(p['tx']))
        r = vm.send_transaction(tx)
        if isinstance(r, FailedTransactionMetadata):
            return dict(error=str(r.err()), logs=r.meta().logs()[-18:])
        groups = []
        for index, arr in enumerate(r.inner_instructions()):
            instructions = []
            for inner in arr:
                i = inner.instruction()
                instructions.append(dict(programIdIndex=i.program_id_index,
                                         accounts=list(i.accounts), data=encode(i.data)))
            groups.append(dict(index=index, instructions=instructions))
        return dict(cu=r.compute_units_consumed(), groups=groups)
    else:
        raise ValueError(op)


for line in sys.stdin:
    try:
        result = run(**json.loads(line))
    except Exception:
        result = dict(exception=traceback.format_exc())
    print(json.dumps(result), flush=True)

