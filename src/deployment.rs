use super::*;
use solana_program::{
    hash::hashv,
    sysvar::instructions::{load_current_index_checked, load_instruction_at_checked},
};
const TOKEN: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const SPL: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA: Pubkey = pubkey!("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYS: Pubkey = solana_system_interface::program::ID;
const ZERO: Key = [0; 32];
// Serialized in deployment.mjs in precisely the same order. No instruction to edit a plan.
#[derive(Read, Write, Default)]
pub struct Plan {
    pub mint: Key,
    pub owner: Key,
    pub policy: Key,
    pub root: Key,
    pub gate: Key,
    pub collection: Key,
    pub previous: Key,
    pub team: [Key; 3],
    pub oracle: Key,
    pub treasury: Key,
    pub future: Key,
    pub issuance: Key,
    pub mode: u64,
    pub maximum: u64,
    pub minimum: u64,
    pub limit: u64,
    pub count: u64,
    pub deadline: u64,
    pub start: u64,
    pub quorum: u64,
    pub dev: u64,
    pub vest: u64,
    pub duration: u64,
    pub lock: u64,
    pub rate: u64,
    pub commit: u64,
    pub reveal: u64,
    pub hold: u64,
    pub collateral: u64,
    pub expiry: u64,
    // Tagged by vest: Earn (3) uses an expiry flag, partial burn (6)
    // stores the exact share in basis points. Keep existing plan bytes stable.
    pub forfeit: u64,
    pub liquidity: u64,
    pub sustain: u64,
    pub takeover: u64,
    pub future_bps: u64,
    pub buyback: u64,
    pub slip: u64,
    pub thresholds: [u64; 4],
    pub steps: [u64; 4],
    pub max_tax: u64,
}
#[derive(Read, Write, Default)]
pub struct Campaign {
    pub p: Plan,
    pub issued: u64,
    pub cancelled: u64,
    pub users: u64,
    pub deposited: u64,
    pub votes: u64,
    pub launched: u64,
    pub received: u64,
    pub dev_tokens: u64,
    pub claimed: u64,
    pub accepted: u64,
    pub tier_total: [u64; 8],
    pub revealed: u64,
    pub stage: u64,
    pub since: u64,
    pub last: u64,
    pub sampling: u64,
    pub burned: u64,
    pub takeover_votes: u64,
    pub funded: u64,
    pub spent: u64,
    pub buy_fund: u64,
    pub repurchased: u64,
    pub mc: u64,
    pub quote: u64,
    pub tax: u64,
    pub future_carry: u64,
    // Keep the existing account layout. The legacy first-vote timestamp was
    // informational only. Buyback campaigns use this slot for the last fill.
    pub action_at: u64,
    pub peak: u64,
    pub remaining: u64,
    pub price_time: u64,
    pub refunded: u64,
    pub distributed: u64,
    pub recycled: u64,
    pub takeover_amount: u64,
    pub launch_slot: u64,
}
#[derive(Read, Write, Default)]
struct Seat {
    participant: Key,
    mint: Key,
    commitment: Key,
    asset: Key,
    deposit: u64,
    offset: u64,
    tier: u64,
    returned: u64,
    claimed: u64,
    pledged: u64,
    withdrawn: u64,
    joined: u64,
}
fn prop(amount: u64, num: u64, den: u64) -> Result<u64> {
    ensure(den > 0)?;
    u64::try_from((amount as u128 * num as u128) / den as u128)
        .map_err(|_| Error::ArithmeticOverflow)
}
fn at(data: &[u8], i: usize) -> Result<u64> {
    Ok(u64::from_le_bytes(
        data.get(i..i + 8)
            .ok_or(Error::InvalidInstructionData)?
            .try_into()
            .unwrap(),
    ))
}
fn address(id: &Pubkey, seed: &[u8], mint: &Key) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[seed, mint], id)
}
fn wallet(owner: &Pubkey, mint: &Key, token: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[owner.as_ref(), token.as_ref(), mint], &ATA).0
}
pub(super) fn create<'a>(
    id: &Pubkey,
    payer: &AccountInfo<'a>,
    a: &AccountInfo<'a>,
    sys: &AccountInfo<'a>,
    seeds: &[&[u8]],
    len: usize,
) -> ProgramResult {
    ensure(a.data_is_empty() && sys.key == &SYS && a.owner == &SYS)?;
    let cost = Rent::get()?
        .minimum_balance(len)
        .saturating_sub(a.lamports());
    transfer(payer, a, sys, cost)?;
    let accounts = [a.clone(), sys.clone()];
    invoke_signed(&system::allocate(a.key, len as u64), &accounts, &[seeds])?;
    invoke_signed(&system::assign(a.key, id), &accounts, &[seeds])
}
fn transfer<'a>(
    from: &AccountInfo<'a>,
    to: &AccountInfo<'a>,
    sys: &AccountInfo<'a>,
    n: u64,
) -> ProgramResult {
    if n == 0 {
        return Ok(());
    }
    ensure(sys.key == &SYS)?;
    invoke(
        &system::transfer(from.key, to.key, n),
        &[from.clone(), to.clone(), sys.clone()],
    )
}
pub fn send(from: &AccountInfo, to: &AccountInfo, n: u64) -> ProgramResult {
    if n == 0 {
        return Ok(());
    }
    ensure(
        !to.executable
            && from.key != to.key
            && from.lamports() >= add(Rent::get()?.minimum_balance(from.data_len()), n)?,
    )?;
    let v = add(to.lamports(), n)?;
    **from.try_borrow_mut_lamports()? -= n;
    **to.try_borrow_mut_lamports()? = v;
    Ok(())
}
fn tokens<'a>(
    from: &AccountInfo<'a>,
    dest: &AccountInfo<'a>,
    authority: &AccountInfo<'a>,
    token: &AccountInfo<'a>,
    n: u64,
    burn: bool,
    seeds: &[&[u8]],
) -> ProgramResult {
    ensure(n > 0 && [SPL, TOKEN].contains(token.key) && from.key != dest.key)?;
    let ix = Instruction {
        program_id: *token.key,
        accounts: vec![
            AccountMeta::new(*from.key, false),
            AccountMeta::new(*dest.key, false),
            AccountMeta::new_readonly(*authority.key, true),
        ],
        data: [&[if burn { 8u8 } else { 3 }][..], &n.to_le_bytes()].concat(),
    };
    let infos = [from.clone(), dest.clone(), authority.clone(), token.clone()];
    if seeds.is_empty() {
        invoke(&ix, &infos)
    } else {
        invoke_signed(&ix, &infos, &[seeds])
    }
}
fn valid(p: &Plan, t: u64) -> ProgramResult {
    ensure(
        p.deadline > t
            && p.start < p.deadline
            && p.mode <= 4
            && p.policy != ZERO
            && p.treasury != ZERO
            && p.treasury != p.owner
            && p.future_bps <= 10000
            && p.slip <= 1000
            && p.vest <= 6,
    )?;
    ensure(
        p.maximum >= p.minimum
            && p.maximum <= 500_000_000_000
            && p.dev <= 500_000_000_000
            && (p.dev + p.maximum == 0 || p.rate > 0),
    )?;
    ensure(
        p.mode == 0
            || (p.limit > 0
                && p.minimum > 0
                && p.limit <= p.maximum
                && p.count > 0
                && p.minimum >= p.count),
    )?;
    ensure(p.issuance != ZERO && p.owner != ZERO && p.mint != ZERO && p.max_tax <= 10000)?;
    ensure(
        p.mode != 0
            || (p.maximum == 0
                && p.count == 0
                && p.minimum == 0
                && p.gate == ZERO
                && p.previous == ZERO
                && p.root == ZERO
                && p.collection == ZERO),
    )?;
    ensure(p.mode != 1 || p.root != ZERO)?;
    ensure(p.mode != 2 || p.gate != ZERO)?;
    if p.mode == 2 && p.commit == HOLDER_TIERS {
        ensure(p.vest != 2 && p.collateral == 0 && p.hold > 0)?;
        holder_cap(p, 0)?;
    }
    ensure(p.collection == ZERO || p.gate == ZERO)?;
    ensure((p.vest == 6 || p.forfeit <= 1) && (p.vest < 3 || p.dev > 0))?;
    ensure(p.mode != 3 || p.limit >= 8)?;
    ensure(p.previous != p.mint && p.collection != p.mint)?;
    ensure(p.mode != 3 || (p.commit > t && p.reveal > p.commit && p.deadline > p.reveal))?;
    ensure(
        p.dev == 0
            || match p.vest {
                0 | 1 => p.duration > 0,
                2 => p.steps[0] > 0 && p.steps.windows(2).all(|x| x[0] < x[1]),
                3 => p.expiry > 0,
                4 | 5 => p.duration == 0 && p.expiry == 0 && p.forfeit == 0,
                6 => p.duration == 0 && p.expiry == 0 && (1..10000).contains(&p.forfeit),
                _ => false,
            },
    )?;
    ensure(p.quorum <= 3 && ((p.takeover == 0) || p.quorum > 0))?;
    for i in 0..3 {
        if p.team[i] != ZERO {
            ensure(!p.team[..i].contains(&p.team[i]))?
        }
    }
    ensure(p.team.iter().filter(|k| **k != ZERO).count() >= p.quorum as usize)?;
    ensure(p.future_bps == 0 || (p.future != ZERO && p.future != p.mint))?;
    ensure(
        (p.vest != 3 && p.buyback == 0)
            || (p.liquidity > 0
                && p.sustain >= 120
                && p.oracle != ZERO
                && p.oracle != p.owner
                && p.thresholds[0] > 0
                && p.thresholds.windows(2).all(|x| x[0] < x[1])),
    )?;
    ensure(p.gate == ZERO || p.gate != p.mint)?;
    // 1/2 preserve dynamic burn/lock. 3/4 spend only the policy remainder.
    ensure(p.buyback <= 4 && p.sustain <= 31_536_000)
}
// The auction commit timestamp is unused in Holders. Preserve legacy plan size,
// vesting fields for Earn and old fixed tiers for untagged plans.
const HOLDER_TIERS: u64 = 0x42444731;
fn holder_cap(p: &Plan, stake: u64) -> Result<u64> {
    if p.commit != HOLDER_TIERS {
        return Ok(match stake {
            5_000_000_000_000.. => 2_000_000_000,
            1_000_000_000_000.. => 1_000_000_000,
            500_000_000_000.. => 500_000_000,
            100_000_000_000.. => 100_000_000,
            _ => 0,
        });
    }
    let (mut last, mut prev, mut cap) = (0, 0, 0);
    let mut end = false;
    for pair in p.steps {
        if pair == 0 {
            end = true;
            continue;
        }
        let tokens = pair / 1_000_000;
        let limit = (pair % 1_000_000) * 1_000_000;
        ensure(
            !end && tokens > last
                && tokens <= 1_000_000_000
                && limit > prev
                && limit <= 500_000_000_000,
        )?;
        if stake >= tokens * 1_000_000 {
            cap = limit
        }
        last = tokens;
        prev = limit;
    }
    ensure(prev > 0 && p.limit == prev.min(p.maximum))?;
    Ok(cap)
}
#[cfg(test)]
#[test]
fn holder_boundaries() {
    let mut p = Plan {
        commit: HOLDER_TIERS,
        steps: [100_000_123, 200_000_321, 0, 0],
        limit: 321_000_000,
        maximum: 1_000_000_000,
        ..Plan::default()
    };
    assert_eq!(holder_cap(&p, 99_999_999).unwrap(), 0);
    assert_eq!(holder_cap(&p, 100_000_000).unwrap(), 123_000_000);
    assert_eq!(holder_cap(&p, 200_000_000).unwrap(), 321_000_000);
    p.steps[1] = 99_000_321;
    assert!(holder_cap(&p, 0).is_err());
    p.steps = [100_000_123, 0, 200_000_321, 0];
    assert!(holder_cap(&p, 0).is_err());
}
pub fn read(id: &Pubkey, v: &AccountInfo) -> Result<Box<Campaign>> {
    ensure(v.owner == id)?;
    let c = Box::new(Campaign::try_from_slice(&v.try_borrow_data()?)?);
    ensure(address(id, b"launch", &c.p.mint).0 == *v.key)?;
    Ok(c)
}
// Reconcile each liability independently. Depositors never underwrite a fee action.
const SPONSOR_WINDOW: u64 = 30 * 86_400;
fn cover(c: &Campaign, v: &AccountInfo, credit: u64) -> ProgramResult {
    let used = if c.launched == 0 {
        0
    } else {
        c.accepted
            .checked_sub(c.p.dev)
            .ok_or(Error::InvalidArgument)?
    };
    let refunds = c
        .deposited
        .checked_sub(add(used, c.refunded)?)
        .ok_or(Error::InvalidArgument)?;
    let future = c
        .funded
        .checked_sub(add(c.spent, c.recycled)?)
        .ok_or(Error::InvalidArgument)?;
    let due = add(add(refunds, future)?, c.buy_fund)?;
    ensure(
        add(v.lamports(), credit)? >= add(Rent::get()?.minimum_balance(v.data_len()), due)?
            && add(c.distributed, c.dev_tokens)? <= c.received
            && add(c.claimed, c.remaining)? <= c.dev_tokens,
    )
}
fn write<T: Write>(a: &AccountInfo, v: &T) -> ProgramResult {
    v.serialize(&mut &mut a.try_borrow_mut_data()?[..])?;
    Ok(())
}
fn seat(id: &Pubkey, m: &Key, who: &Pubkey, v: &AccountInfo) -> Result<Seat> {
    ensure(
        v.owner == id && Pubkey::find_program_address(&[b"seat", m, who.as_ref()], id).0 == *v.key,
    )?;
    let s = Seat::try_from_slice(&v.try_borrow_data()?)?;
    ensure(s.participant == who.to_bytes() && s.mint == *m)?;
    Ok(s)
}
fn fill(c: &Campaign, s: &Seat) -> Result<(u64, u64)> {
    if c.p.mode != 3 {
        return Ok((s.offset, s.deposit));
    }
    if s.tier == 0 {
        return Ok((0, 0));
    }
    let higher: u64 = c.tier_total[s.tier as usize..].iter().sum();
    let start = add(higher, s.offset)?.min(c.p.maximum);
    Ok((start, prop(s.deposit, s.tier, 8)?.min(c.p.maximum - start)))
}
fn vested(c: &Campaign, t: u64) -> Result<u64> {
    let age = t.checked_sub(c.launched).ok_or(Error::InvalidArgument)?;
    let p = &c.p;
    match p.vest {
        1 => prop(c.dev_tokens, age.min(p.duration), p.duration),
        2 => prop(
            c.dev_tokens,
            p.steps.iter().filter(|v| **v <= age).count() as u64,
            4,
        ),
        3 => prop(
            c.dev_tokens,
            [0, 10, 25, 50, 75, 100][c.stage as usize],
            100,
        ),
        0 => Ok(if age >= p.duration { c.dev_tokens } else { 0 }),
        _ => Err(Error::InvalidArgument),
    }
}
#[inline(never)]
fn claim(id: &Pubkey, c: &mut Campaign, a: &[AccountInfo], t: u64, op: u8) -> ProgramResult {
    let p = &c.p;
    let who = &a[0];
    ensure(c.launched > 0 && a.len() >= 7)?;
    let (_, bump) = address(id, b"buyer", &p.mint);
    let buyer = &a[3];
    ensure(
        *buyer.key == address(id, b"buyer", &p.mint).0
            && a[4].key == &wallet(buyer.key, &p.mint, &TOKEN)
            && a[6].key == &TOKEN,
    )?;
    // A third party may pay to deliver a participant's allocation. The
    // original seat and canonical destination, never the payer, determine who gets it.
    let recipient = if op == 16 {
        ensure(a.len() == 8 && matches!(p.mode, 1 | 2))?;
        a[7].key
    } else {
        who.key
    };
    let burn = op == 9;
    let n = if op == 7 || burn {
        let available = vested(c, t)?;
        if burn {
            ensure(
                p.vest == 3 && p.forfeit == 1 && t - c.launched >= p.expiry && c.remaining == 0,
            )?;
            c.remaining = c.dev_tokens - available;
            c.burned = add(c.burned, c.remaining)?;
            c.remaining
        } else {
            ensure(who.key.to_bytes() == p.owner)?;
            let n = available
                .checked_sub(c.claimed)
                .ok_or(Error::InvalidArgument)?;
            c.claimed = available;
            n
        }
    } else {
        let mut s = seat(id, &p.mint, recipient, &a[2])?;
        ensure(t - c.launched >= p.lock && s.claimed == 0)?;
        let (start, amt) = fill(c, &s)?;
        let n = prop(c.received, start + amt, c.accepted)? - prop(c.received, start, c.accepted)?;
        s.claimed = n;
        c.distributed = add(c.distributed, n)?;
        write(&a[2], &s)?;
        n
    };
    ensure(n > 0)?;
    if burn {
        ensure(a[5].key.to_bytes() == p.mint)?;
    } else {
        ensure(*a[5].key == wallet(recipient, &p.mint, &TOKEN) && a[5].owner == &TOKEN)?;
        let dst = a[5].try_borrow_data()?;
        ensure(
            dst.len() >= 165
                && dst[..32] == p.mint
                && dst[32..64] == recipient.to_bytes()
                && dst[108] == 1,
        )?;
    }
    tokens(
        &a[4],
        &a[5],
        buyer,
        &a[6],
        n,
        burn,
        &[b"buyer", &p.mint, &[bump]],
    )
}
// A system-owned PDA signs only Pump trades, never arbitrary caller-provided instructions.
#[inline(never)]
fn purchase<'a>(
    id: &Pubkey,
    c: &mut Campaign,
    a: &[AccountInfo<'a>],
    source: &AccountInfo<'a>,
    amount: u64,
    min: u64,
    first: bool,
    amm: bool,
) -> Result<u64> {
    let p = &c.p;
    let (who, bump) = address(id, b"buyer", &p.mint);
    ensure(a.len() == 17 && amount > 0 && min > 0)?;
    let (buyer, base, quote, asset, venue, program) = if amm {
        (1, 3, 4, 5, 0, AMM)
    } else {
        (8, 1, 2, 9, 5, PUMP)
    };
    ensure(
        a[16].key == &program
            && a[buyer].key == &who
            && a[base].key.to_bytes() == p.mint
            && a[quote].key == &SOL
            && a[asset].key == &wallet(&who, &p.mint, &TOKEN),
    )?;
    let venue_key = if amm {
        let auth = pda(&PUMP, b"pool-authority", &p.mint);
        Pubkey::find_program_address(
            &[b"pool", &[0, 0], auth.as_ref(), &p.mint, SOL.as_ref()],
            &AMM,
        )
        .0
    } else {
        pda(&PUMP, b"bonding-curve", &p.mint)
    };
    ensure(a[venue].key == &venue_key)?;
    if first {
        let curve = a[5].try_borrow_data()?;
        ensure(
            !amm && at(&curve, 32)? == 0
                && at(&curve, 166)? == Clock::get()?.slot
                && a[0].owner == &PUMP,
        )?;
        c.tax = if curve.get(174..206) == Some(who.as_ref()) {
            0
        } else {
            at(&a[0].try_borrow_data()?, 1096)?
        };
        ensure(c.tax <= p.max_tax)?;
    }
    let before = {
        let tokens = a[asset].try_borrow_data()?;
        ensure(
            a[asset].owner == &TOKEN
                && tokens.len() >= 165
                && tokens[..32] == p.mint
                && tokens[32..64] == who.to_bytes()
                && tokens[108] == 1
                && tokens[72..76] == [0; 4],
        )?;
        at(&tokens, 64)?
    };
    let data = if amm {
        [
            &[194, 171, 28, 70, 104, 77, 91, 47][..],
            &amount.to_le_bytes(),
            &min.to_le_bytes(),
        ]
        .concat()
    } else {
        [
            &[225, 247, 80, 30, 213, 179, 132, 136][..],
            &amount.to_le_bytes(),
            &min.to_le_bytes(),
            &[0],
        ]
        .concat()
    };
    let mut ix = Instruction {
        program_id: program,
        accounts: a
            .iter()
            .enumerate()
            .map(|(i, x)| AccountMeta {
                pubkey: *x.key,
                is_writable: x.is_writable,
                is_signer: i == buyer,
            })
            .collect(),
        data,
    };
    // Include both sides of the direct lamport movement at the CPI boundary.
    let mut infos = a.to_vec();
    ix.accounts.push(AccountMeta::new(*source.key, false));
    infos.push(source.clone());
    invoke_signed(&ix, &infos, &[&[b"buyer", &p.mint, &[bump]]])?;
    let gained = at(&a[asset].try_borrow_data()?, 64)?
        .checked_sub(before)
        .ok_or(Error::InvalidArgument)?;
    ensure(gained >= min)?;
    Ok(gained)
}
fn dev_split(p: &Plan, total: u64) -> Result<(u64, u64)> {
    ensure(total > 0)?;
    let burned = match p.vest {
        4 => 0,
        5 => total,
        6 => {
            ensure((1..10000).contains(&p.forfeit))?;
            let n = prop(total, p.forfeit, 10000)?;
            ensure(n > 0 && n < total)?;
            n
        }
        _ => return Err(Error::InvalidArgument),
    };
    Ok((burned, total - burned))
}
#[inline(never)]
fn settle_dev(id: &Pubkey, c: &mut Campaign, a: &[AccountInfo]) -> ProgramResult {
    let p = &c.p;
    let (_, bump) = address(id, b"buyer", &p.mint);
    let (burned, sent) = dev_split(p, c.dev_tokens)?;
    ensure(a[25].key == &TOKEN)?;
    let seeds: &[&[u8]] = &[b"buyer", &p.mint, &[bump]];
    if sent > 0 {
        let dst = &a[26];
        ensure(*dst.key == wallet(a[0].key, &p.mint, &TOKEN) && dst.owner == &TOKEN)?;
        let data = dst.try_borrow_data()?;
        ensure(
            data.len() >= 165 && data[..32] == p.mint && data[32..64] == p.owner && data[108] == 1,
        )?;
        drop(data);
        tokens(&a[17], dst, &a[4], &a[25], sent, false, seeds)?;
    }
    if burned > 0 {
        tokens(&a[17], &a[6], &a[4], &a[25], burned, true, seeds)?;
    }
    c.claimed = sent;
    c.remaining = burned;
    c.burned = add(c.burned, burned)?;
    Ok(())
}
#[inline(never)]
fn activate(id: &Pubkey, c: &mut Campaign, a: &[AccountInfo], t: u64) -> ProgramResult {
    ensure(
        a.len() >= 8
            && c.launched == 0
            && c.cancelled == 0
            && t < c.p.deadline
            && t >= c.p.start
            && a[0].key.to_bytes() == c.p.owner,
    )?;
    let p = &c.p;
    let orders = &a[7];
    let index = load_current_index_checked(orders)? as usize;
    let first = load_instruction_at_checked(0, orders)?;
    ensure(
        index >= 4
            && hashv(&[&first.data]).to_bytes() == p.issuance
            && first.program_id == PUMP
            && a[6].is_signer
            && a[6].key.to_bytes() == p.mint
            && a[6].owner == &TOKEN
            && first
                .data
                .starts_with(&[214, 144, 76, 236, 95, 139, 49, 180])
            && first.accounts.first().map(|k| k.pubkey.to_bytes()) == Some(p.mint)
            && load_instruction_at_checked(index, orders)?.program_id == *id,
    )?;
    for i in 1..index {
        let ix = load_instruction_at_checked(i, orders)?;
        ensure([FEES, *id, ATA, SPL, TOKEN, SYS].contains(&ix.program_id))?;
    }
    let fee = &a[2];
    ensure(fee.owner == id && fee.key == &pda(id, b"budget", &p.mint))?;
    let state = State::try_from_slice(&fee.try_borrow_data()?)?;
    ensure(
        state.born == t
            && state.nonce == 0
            && state.r.mint == p.mint
            && state.r.owner == p.owner
            && hashv(&[&borsh::to_vec(&state.r)?]).to_bytes() == p.policy
            && state.r.community == a[1].key.to_bytes()
            && (!state.r.holder_fees()
                || (p.buyback == 0
                    && p.future_bps == 0
                    && p.takeover == 0
                    && p.treasury == pda(id, b"no-payout", &p.mint).to_bytes()))
            && state.r.burn_rate == 0
            && (p.takeover == 0 || (state.r.timeout == p.takeover && state.r.quorum == 0))
            && match p.buyback {
                0 => true,
                1 | 2 => state.r.target == 0 && state.r.dev_bps > 0,
                3 | 4 => {
                    state.r.salary == 0
                        && state.r.cap == 0
                        && state.r.job == 0
                        && state.r.quorum == 0
                        && p.takeover == 0
                        && p.future_bps == 0
                        && (state.r.target > 0 || state.r.dev_bps < 10000)
                }
                _ => false,
            },
    )?;
    ensure(
        a[3].key == &pda(&FEES, b"sharing-config", &p.mint)
            && a[3].owner == &FEES
            && locked(
                &a[3].try_borrow_data()?,
                &p.mint,
                &state.r.recipient(id, fee.key),
            ),
    )?;
    ensure(c.votes.count_ones() >= p.quorum as u32)?;
    let total = if p.mode == 3 {
        ensure(t >= p.reveal)?;
        c.tier_total.iter().sum::<u64>().min(p.maximum)
    } else {
        c.deposited
    };
    ensure(
        total >= p.minimum
            && if p.mode == 3 {
                c.revealed >= p.count
            } else {
                c.users >= p.count
            },
    )?;
    c.accepted = add(total, p.dev)?;
    if c.accepted > 0 {
        let buyer = &a[4];
        let expected = match p.vest {
            4 | 6 => 27,
            5 => 26,
            _ => 25,
        };
        ensure(
            a.len() == expected
                && buyer.key == &address(id, b"buyer", &p.mint).0
                && a[5].key == &SYS,
        )?;
        let initial = buyer.lamports();
        // Owner covers the volume account and rent buffer, isolated from deposits.
        transfer(&a[0], buyer, &a[5], add(p.dev, 10_000_000)?)?;
        send(&a[1], buyer, total)?;
        let minimum = u64::try_from((c.accepted as u128 * p.rate as u128).div_ceil(1_000_000_000))
            .map_err(|_| Error::ArithmeticOverflow)?
            .max(c.accepted);
        c.received = purchase(id, c, &a[8..25], &a[1], c.accepted, minimum, true, false)?;
        c.dev_tokens = c.received - prop(c.received, total, c.accepted)?;
        if matches!(c.p.vest, 4..=6) {
            settle_dev(id, c, a)?;
        }
        let left = buyer
            .lamports()
            .checked_sub(initial)
            .ok_or(Error::InsufficientFunds)?
            .min(10_000_000);
        if left > 0 {
            let (_, bump) = address(id, b"buyer", &c.p.mint);
            invoke_signed(
                &system::transfer(buyer.key, a[0].key, left),
                &[buyer.clone(), a[0].clone(), a[5].clone()],
                &[&[b"buyer", &c.p.mint, &[bump]]],
            )?
        }
    }
    c.launched = t;
    c.launch_slot = Clock::get()?.slot;
    Ok(())
}

fn collateral_mint(data: &[u8], program: &Pubkey) -> ProgramResult {
    ensure(
        [SPL, TOKEN].contains(program)
            && data.len() >= 82
            && data[45] == 1
            && data[46..50] == [0u8; 4],
    )?;
    if data.len() == 82 {
        return Ok(());
    }
    ensure(*program == TOKEN && data.len() >= 166 && data[165] == 1)?;
    // Only Token-2022 MetadataPointer and TokenMetadata are supported.
    let mut tlv = &data[166..];
    while !tlv.is_empty() {
        if tlv.iter().all(|b| *b == 0) {
            break;
        }
        ensure(tlv.len() >= 4 && matches!(u16::from_le_bytes([tlv[0], tlv[1]]), 18 | 19))?;
        let size = u16::from_le_bytes([tlv[2], tlv[3]]) as usize;
        tlv = tlv.get(4 + size..).ok_or(Error::InvalidAccountData)?;
    }
    Ok(())
}
fn collection(data: &[u8], mint: &Key, expected: &Key) -> ProgramResult {
    ensure(data.len() > 69 && data[0] == 4 && data[33..65] == *mint)?;
    let mut k = 65usize;
    for _ in 0..3 {
        let n = u32::from_le_bytes(
            data.get(k..k + 4)
                .ok_or(Error::InvalidArgument)?
                .try_into()
                .unwrap(),
        );
        k += 4 + n as usize;
    }
    k += 2;
    if data.get(k) == Some(&1) {
        k += 4 + 34
            * u32::from_le_bytes(
                data.get(k + 1..k + 5)
                    .ok_or(Error::InvalidArgument)?
                    .try_into()
                    .unwrap(),
            ) as usize
    }
    k += 3;
    for _ in 0..2 {
        if data.get(k) == Some(&1) {
            k += 1
        }
        k += 1
    }
    ensure(data.get(k..k + 2) == Some(&[1, 1]) && data.get(k + 2..k + 34) == Some(&expected[..]))
}
#[inline(never)]
fn join(id: &Pubkey, c: &mut Campaign, a: &[AccountInfo], t: u64, d: &[u8]) -> ProgramResult {
    ensure(a.len() >= 4 && d.len() >= 49 && (d.len() - 49) % 32 == 0)?;
    let p = &c.p;
    let who = &a[0];
    let key = who.key.to_bytes();
    let n = at(d, 1)?;
    let stake = at(d, 9)?;
    ensure(
        p.mode != 0
            && c.cancelled == 0
            && c.launched == 0
            && t < p.deadline
            && n > 0
            && n <= p.limit
            && who.key.to_bytes() != p.owner,
    )?;
    if p.root != ZERO {
        let mut node = hashv(&[who.key.as_ref()]).to_bytes();
        for sib in d[49..].chunks_exact(32) {
            node = if &node[..] < sib {
                hashv(&[&node, sib])
            } else {
                hashv(&[sib, &node])
            }
            .to_bytes()
        }
        ensure(node == p.root)?;
    }
    let (k, bump) = Pubkey::find_program_address(&[b"seat", &p.mint, &key], id);
    ensure(k == *a[2].key)?;
    let mut s = Seat {
        participant: key,
        mint: p.mint,
        deposit: n,
        offset: c.deposited,
        joined: t,
        ..Seat::default()
    };
    create(
        id,
        who,
        &a[2],
        &a[3],
        &[b"seat", &p.mint, &key, &[bump]],
        borsh::to_vec(&s)?.len(),
    )?;
    if p.previous != ZERO {
        ensure(a.len() >= 6)?;
        let prev = read(id, &a[4])?;
        let old = seat(id, &p.previous, who.key, &a[5])?;
        ensure(prev.p.mint == p.previous && prev.launched > 0 && fill(&prev, &old)?.1 > 0)?;
    }
    if p.gate != ZERO || p.collection != ZERO {
        ensure(a.len() >= 11 && stake > 0)?;
        let asset = a[6].key.to_bytes();
        let program = a[9].key;
        collateral_mint(&a[6].try_borrow_data()?, program)?;
        for (ix, holder) in [(7, who.key), (8, a[2].key)] {
            let data = a[ix].try_borrow_data()?;
            ensure(
                a[ix].owner == program
                    && data.len() >= 165
                    && data[..32] == asset
                    && data[32..64] == holder.to_bytes()
                    && data[108] == 1,
            )?;
        }
        ensure(
            a[6].owner == program
                && a[6].data_len() >= 82
                && a[6].try_borrow_data()?[45] == 1
                && a[7].key == &wallet(who.key, &asset, program)
                && a[8].key == &wallet(a[2].key, &asset, program),
        )?;
        if p.collection != ZERO {
            let mpl = pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
            ensure(
                program == &SPL
                    && a[6].try_borrow_data()?[..4] == [0; 4]
                    && a[6].data_len() == 82
                    && a[6].try_borrow_data()?[44] == 0
                    && at(&a[6].try_borrow_data()?, 36)? == 1
                    && stake == 1
                    && a[10].owner == &mpl
                    && a[10].key
                        == &Pubkey::find_program_address(
                            &[b"metadata", mpl.as_ref(), &asset],
                            &mpl,
                        )
                        .0,
            )?;
            collection(&a[10].try_borrow_data()?, &asset, &p.collection)?;
        } else {
            ensure(asset == p.gate && stake >= p.collateral)?;
            if p.mode == 2 {
                ensure(a[6].try_borrow_data()?[44] == 6)?;
                ensure(n <= holder_cap(p, stake)?)?
            }
        }
        let before = at(&a[8].try_borrow_data()?, 64)?;
        tokens(&a[7], &a[8], who, &a[9], stake, false, &[])?;
        ensure(at(&a[8].try_borrow_data()?, 64)? == add(before, stake)?)?;
        s.asset = asset;
        s.pledged = stake
    }
    c.deposited = add(c.deposited, n)?;
    c.users = add(c.users, 1)?;
    if p.mode == 3 {
        ensure(n == p.limit && t < p.commit && d[17..49] != ZERO)?;
        s.commitment.copy_from_slice(&d[17..49]);
    } else {
        ensure(c.deposited <= p.maximum)?
    }
    transfer(who, &a[1], &a[3], n)?;
    write(&a[2], &s)
}
fn vote(team: &[Key; 3], who: &Key, votes: &mut u64) -> ProgramResult {
    let i = team
        .iter()
        .position(|k| k == who)
        .ok_or(Error::InvalidArgument)?;
    ensure(*votes & (1 << i) == 0)?;
    *votes |= 1 << i;
    Ok(())
}
#[inline(never)]
pub fn process(id: &Pubkey, a: &[AccountInfo], d: &[u8], t: u64) -> ProgramResult {
    ensure(a.len() >= 2 && a[0].is_signer && !d.is_empty())?;
    let who = &a[0];
    let v = &a[1];
    let op = d[0];
    ensure(matches!(op, 0 | 1 | 4) || d.len() == 1)?;
    if op == 0 {
        let p = Plan::try_from_slice(&d[1..])?;
        valid(&p, t)?;
        ensure(
            a.len() == 4
                && a[2].is_signer
                && a[2].data_is_empty()
                && a[2].key.to_bytes() == p.mint
                && p.owner == who.key.to_bytes(),
        )?;
        let (addr, bump) = address(id, b"launch", &p.mint);
        ensure(
            addr == *v.key
                && p.owner != p.mint
                && a[2].owner == &SYS
                && ![
                    addr,
                    pda(id, b"budget", &p.mint),
                    pda(id, b"buyer", &p.mint),
                    pda(id, b"cto", &p.mint),
                ]
                .iter()
                .any(|k| k.to_bytes() == p.treasury),
        )?;
        let c = Box::new(Campaign {
            p,
            ..Campaign::default()
        });
        create(
            id,
            who,
            v,
            &a[3],
            &[b"launch", &c.p.mint, &[bump]],
            borsh::to_vec(&*c)?.len(),
        )?;
        return write(v, &*c);
    }
    let mut c = read(id, v)?;
    cover(&c, v, 0)?;
    ensure(t >= c.launched)?;
    let p = &c.p;
    let m = p.mint;
    let key = who.key.to_bytes();
    match op {
        1 => join(id, &mut c, a, t, d)?,
        2 => {
            ensure(c.launched == 0 && c.cancelled == 0 && p.owner == key)?;
            c.cancelled = 1
        }
        3 => {
            ensure(c.launched == 0 && c.cancelled == 0 && p.quorum > 0 && t < p.deadline)?;
            vote(&c.p.team, &key, &mut c.votes)?
        }
        4 | 5 | 6 => {
            ensure(a.len() >= 3)?;
            let mut s = seat(id, &m, who.key, &a[2])?;
            let expired = c.launched == 0 && (c.cancelled != 0 || t >= p.deadline);
            if op == 4 {
                ensure(
                    c.cancelled == 0
                        && p.mode == 3
                        && t >= p.commit
                        && t < p.reveal
                        && s.tier == 0
                        && d.len() == 41,
                )?;
                let tier = at(d, 1)?;
                ensure(
                    (1..=8).contains(&tier)
                        && hashv(&[&m, &key, &s.deposit.to_le_bytes(), &d[1..]]).to_bytes()
                            == s.commitment,
                )?;
                s.tier = tier;
                s.offset = c.tier_total[tier as usize - 1];
                c.tier_total[tier as usize - 1] = add(s.offset, prop(s.deposit, tier, 8)?)?;
                c.revealed += 1;
            } else if op == 5 {
                ensure(s.returned == 0 && (expired || c.launched > 0))?;
                let n = if expired {
                    s.deposit
                } else {
                    s.deposit - fill(&c, &s)?.1
                };
                ensure(n > 0)?;
                send(v, who, n)?;
                s.returned = n;
                c.refunded = add(c.refunded, n)?;
            } else {
                ensure(
                    a.len() >= 6
                        && s.withdrawn == 0
                        && s.pledged > 0
                        && (expired || (c.launched > 0 && t - c.launched >= p.hold)),
                )?;
                let (_, bump) = Pubkey::find_program_address(&[b"seat", &m, &key], id);
                ensure(
                    *a[3].key == wallet(a[2].key, &s.asset, a[5].key)
                        && *a[4].key == wallet(who.key, &s.asset, a[5].key),
                )?;
                tokens(
                    &a[3],
                    &a[4],
                    &a[2],
                    &a[5],
                    s.pledged,
                    false,
                    &[b"seat", &m, &key, &[bump]],
                )?;
                s.withdrawn = s.pledged;
            }
            write(&a[2], &s)?
        }
        7 | 8 | 9 | 16 => claim(id, &mut c, a, t, op)?,
        10 => activate(id, &mut c, a, t)?,
        11 => observe(id, &mut c, a, t, d)?,
        12 => {
            ensure(
                c.launched > 0
                    && p.takeover > 0
                    && a.len() >= 3
                    && a[2].owner == id
                    && a[2].key == &pda(id, b"budget", &m),
            )?;
            let state = State::try_from_slice(&a[2].try_borrow_data()?)?;
            ensure(state.r.timeout == p.takeover && t >= add(state.beat, p.takeover)?)?;
            if c.takeover_votes == 0 {
                let held = add(
                    add(state.burn, state.reserved)?,
                    Rent::get()?.minimum_balance(a[2].data_len()),
                )?;
                c.takeover_amount = a[2]
                    .lamports()
                    .checked_sub(held)
                    .ok_or(Error::InsufficientFunds)?;
                ensure(c.takeover_amount > 0 && c.takeover_amount >= state.r.minimum)?;
            }
            if p.buyback == 0 && c.action_at == 0 {
                c.action_at = t
            }
            vote(&c.p.team, &key, &mut c.takeover_votes)?
        }
        13 => {
            ensure(c.funded > c.spent && a.len() >= 5 && p.future != ZERO && c.launched > 0)?;
            ensure(a.len() >= 6 && a[5].owner == id && a[5].key == &pda(id, b"budget", &p.mint))?;
            let source = State::try_from_slice(&a[5].try_borrow_data()?)?;
            let mut dest = read(id, &a[2])?;
            ensure(
                dest.p.owner != p.owner
                    || (source.r.cap == 0
                        && source.r.dev_bps > 0
                        && (source.r.timeout != super::CTO_SECONDS
                            || t < add(source.beat, super::CTO_SECONDS)?)),
            )?;
            ensure(
                dest.launch_slot > c.launch_slot
                    && dest.launched > 0
                    && dest.p.mint == p.future
                    && dest.p.owner == a[3].key.to_bytes()
                    && a[4].owner == id
                    && a[4].key == &pda(id, b"budget", &p.future),
            )?;
            ensure(t < add(c.launched, SPONSOR_WINDOW)?)?;
            let target = State::try_from_slice(&a[4].try_borrow_data()?)?;
            ensure(target.r.owner == dest.p.owner && target.r.mint == p.future)?;
            let max = target
                .rent_paid
                .min(Rent::get()?.minimum_balance(a[4].data_len()));
            let n = (c.funded - c.spent).min(max.saturating_sub(dest.issued));
            ensure(n > 0)?;
            send(v, &a[3], n)?;
            dest.issued = add(dest.issued, n)?;
            write(&a[2], &*dest)?;
            c.spent += n
        }
        14 => buyback(id, &mut c, a, t)?,
        15 => {
            ensure(
                c.launched > 0
                    && t >= add(c.launched, SPONSOR_WINDOW)?
                    && a.len() == 3
                    && a[2].key.to_bytes() == p.treasury
                    && c.recycled == 0
                    && c.funded > c.spent,
            )?;
            c.recycled = c.funded - c.spent;
            send(v, &a[2], c.recycled)?
        }
        _ => return Err(Error::InvalidInstructionData),
    }
    cover(&c, v, 0)?;
    write(v, &*c)
}

fn observe(id: &Pubkey, c: &mut Campaign, a: &[AccountInfo], t: u64, _d: &[u8]) -> ProgramResult {
    let p = &c.p;
    ensure(
        c.launched > 0
            && (p.vest == 3 || p.buyback > 0)
            && a.len() == 10
            && a[0].key.to_bytes() == p.oracle
            && t >= add(c.last, 30)?,
    )?;
    check_route(id, &p.mint, &a[8], &a[9])?;
    let x = market::read(&a[2], &a[3], &p.mint, &a[4..8], t)?;
    ensure(x.stamp > c.price_time)?;
    c.price_time = x.stamp;
    let (mc, quote, migrated) = (x.mc, x.quote, x.migrated);
    if x.liq < p.liquidity || mc == 0 || quote == 0 {
        c.quote = 0;
        c.since = t;
        c.last = t;
        c.mc = 0;
        c.sampling = 100;
        return Ok(());
    }
    let tier = p.thresholds.iter().filter(|v| **v <= mc).count() as u64;
    let sample = tier + if migrated { 10 } else { 0 };
    if sample != c.sampling || t - c.last > 90 || c.last == 0 {
        c.since = t;
        c.sampling = sample
    }
    c.mc = mc;
    c.quote = quote;
    c.last = t;
    c.peak = c.peak.max(mc);
    if migrated
        && t - c.since >= p.sustain
        && (p.vest != 3 || p.forfeit == 0 || t - c.launched < p.expiry)
    {
        c.stage = c.stage.max(tier + 1)
    }

    Ok(())
}
fn check_route(id: &Pubkey, m: &Key, config: &AccountInfo, vault: &AccountInfo) -> ProgramResult {
    let state = State::try_from_slice(&vault.try_borrow_data()?)?;
    ensure(
        *vault.key == pda(id, b"budget", m)
            && vault.owner == id
            && !vault.executable
            && config.owner == &FEES
            && *config.key == pda(&FEES, b"sharing-config", m)
            && locked(
                &config.try_borrow_data()?,
                m,
                &state.r.recipient(id, vault.key),
            ),
    )
}
fn market(c: &Campaign, t: u64) -> ProgramResult {
    ensure(
        c.last > 0
            && t <= add(c.price_time, 90)?
            && t <= c.last + 90
            && c.last >= add(c.since, c.p.sustain)?
            && c.quote > 0,
    )
}
const BUY_START: u64 = 100_000_000;
const BUY_MAX: u64 = 500_000_000;
const BUY_INTERVAL: u64 = 60;
const BUY_SLIPPAGE: u64 = 300;

fn buy_slice(fund: u64, real_quote: u64, last: u64, now: u64) -> Result<u64> {
    ensure(fund >= BUY_START && (last == 0 || now >= add(last, BUY_INTERVAL)?))?;
    // 0.5% of the verified SOL reserve, rounded down to whole lamports.
    let amount = fund.min(BUY_MAX).min(real_quote / 200);
    ensure(amount > 0)?;
    Ok(amount)
}
#[inline(never)]
fn buyback(id: &Pubkey, c: &mut Campaign, a: &[AccountInfo], t: u64) -> ProgramResult {
    market(c, t)?;
    ensure(
        c.p.buyback > 0
            && c.buy_fund > 0
            && a.len() == 30
            && a[2].key == &TOKEN
            && a[3].key.to_bytes() == c.p.mint,
    )?;
    let amm = c.sampling >= 10;
    check_route(id, &c.p.mint, &a[28], &a[29])?;
    let x = market::read(&a[22], &a[23], &c.p.mint, &a[24..28], t)?;
    ensure(
        x.liq >= c.p.liquidity
            && x.migrated == amm
            && x.quote > 0
            && x.mc > 0
            && x.stamp >= c.price_time,
    )?;
    let n = buy_slice(c.buy_fund, x.real_quote, c.action_at, t)?;
    let slip = c.p.slip.min(BUY_SLIPPAGE);
    let min = u64::try_from(
        (n as u128 * c.quote.max(x.quote) as u128)
            .checked_mul((10000 - slip) as u128)
            .ok_or(Error::ArithmeticOverflow)?
            .div_ceil(10_000_000_000_000),
    )
    .map_err(|_| Error::ArithmeticOverflow)?;
    let trade = &a[5..22];
    let buyer = &trade[if amm { 1 } else { 8 }];
    let (expected, bump) = address(id, b"buyer", &c.p.mint);
    ensure(*buyer.key == expected && a[4].key == &SYS)?;
    let initial = buyer.lamports();
    transfer(&a[0], buyer, &a[4], 10_000_000)?;
    if amm {
        let wsol = &trade[6];
        ensure(wsol.key == &wallet(trade[1].key, &SOL.to_bytes(), &SPL) && trade[10].key == &SPL)?;
        let buyer = &trade[1];
        ensure(*buyer.key == address(id, b"buyer", &c.p.mint).0 && a[4].key == &SYS)?;
        send(&a[1], buyer, n)?;
        let mut wrap = system::transfer(buyer.key, wsol.key, n);
        wrap.accounts.push(AccountMeta::new(*a[1].key, false));
        invoke_signed(
            &wrap,
            &[buyer.clone(), wsol.clone(), a[1].clone(), a[4].clone()],
            &[&[b"buyer", &c.p.mint, &[address(id, b"buyer", &c.p.mint).1]]],
        )?;
        invoke(
            &Instruction {
                program_id: SPL,
                accounts: vec![AccountMeta::new(*wsol.key, false)],
                data: vec![17],
            },
            &[wsol.clone(), trade[10].clone(), a[1].clone()],
        )?
    } else {
        send(&a[1], &trade[8], n)?
    }
    let gained = purchase(id, c, trade, &a[1], n, min, false, amm)?;
    let left = buyer
        .lamports()
        .checked_sub(initial)
        .ok_or(Error::InsufficientFunds)?
        .min(10_000_000);
    if left > 0 {
        invoke_signed(
            &system::transfer(buyer.key, a[0].key, left),
            &[buyer.clone(), a[0].clone(), a[4].clone()],
            &[&[b"buyer", &c.p.mint, &[bump]]],
        )?
    }
    if matches!(c.p.buyback, 1 | 3) {
        let (_, bump) = address(id, b"buyer", &c.p.mint);
        tokens(
            &trade[if amm { 5 } else { 9 }],
            &a[3],
            &trade[if amm { 1 } else { 8 }],
            &a[2],
            gained,
            true,
            &[b"buyer", &c.p.mint, &[bump]],
        )?;
        c.burned = add(c.burned, gained)?
    }
    c.repurchased = add(c.repurchased, gained)?;
    c.buy_fund = c.buy_fund.checked_sub(n).ok_or(Error::ArithmeticOverflow)?;
    c.action_at = t;
    Ok(())
}
#[inline(never)]
pub fn routed(id: &Pubkey, a: &[AccountInfo], s: &mut State, t: u64, free: u64) -> Result<Out> {
    let mut c = read(id, &a[7])?;
    ensure(
        c.launched > 0
            && c.p.mint == s.r.mint
            && a.len() >= 10
            && a[9].key.to_bytes() == c.p.treasury
            && c.p.treasury != s.r.owner,
    )?;
    let rate = s.r.dev_bps;
    let automatic = c.p.takeover == 0
        && s.r.timeout == super::CTO_SECONDS
        && t >= add(s.beat, super::CTO_SECONDS)?;
    let inactive = c.p.takeover > 0 && t >= add(s.beat, c.p.takeover)?;
    if inactive {
        ensure(c.takeover_votes.count_ones() >= c.p.quorum as u32)?;
        ensure(c.takeover_amount > 0 && c.takeover_amount <= free)?;
        c.takeover_votes = 0;
    } else if !automatic && matches!(c.p.buyback, 1 | 2) {
        market(&c, t)?;
        s.r.dev_bps = [1000, 3000, 5000, 7000][((c.sampling % 10) as usize).min(3)].min(rate)
    }
    let mut out = s.apply(
        a[0].key.to_bytes(),
        t,
        if inactive {
            add(c.takeover_amount, add(s.burn, s.reserved)?)?
        } else {
            free
        },
        Action::Run,
    )?;
    if inactive {
        c.takeover_amount = 0;
    }
    s.r.dev_bps = rate;
    // Late distributions belong to the independent mint reserve. Never
    // credit the treasury chosen in the creator's launch plan here.
    if inactive || automatic || s.r.holder_fees() {
        write(&a[7], &*c)?;
        return Ok(out);
    }
    let mut rem = out.community;
    if c.p.future_bps > 0 && t < add(c.launched, SPONSOR_WINDOW)? {
        let max = Rent::get()?.minimum_balance(a[1].data_len());
        let sponsor =
            portion(rem, c.p.future_bps, &mut c.future_carry).min(max.saturating_sub(c.funded));
        rem -= sponsor;
        c.funded += sponsor;
    }
    if c.p.buyback > 0 {
        c.buy_fund = add(c.buy_fund, rem)?;
        rem = 0
    }
    send(&a[1], &a[9], rem)?;
    out.community -= rem;
    cover(&c, &a[7], out.community)?;
    write(&a[7], &*c)?;
    Ok(out)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn automatic_buyback_boundaries() {
        let deep = 100_000_000_000;
        assert!(buy_slice(0, deep, 0, 100).is_err());
        assert!(buy_slice(BUY_START - 1, deep, 0, 100).is_err());
        assert_eq!(buy_slice(BUY_START, deep, 0, 100).unwrap(), BUY_START);
        assert!(buy_slice(BUY_MAX, 199, 0, 100).is_err());
        assert_eq!(
            buy_slice(BUY_START, 3_000_000_199, 0, 100).unwrap(),
            15_000_000
        );
        assert!(buy_slice(BUY_MAX, deep, 100, 159).is_err());
        assert_eq!(buy_slice(u64::MAX, u64::MAX, 100, 160).unwrap(), BUY_MAX);
        assert!(buy_slice(BUY_MAX, deep, u64::MAX, 160).is_err());
        let mut fund = 5_000_000_000;
        let mut last = 0;
        for i in 1..=10 {
            let t = i * 60;
            fund -= buy_slice(fund, deep, last, t).unwrap();
            last = t;
            assert!(buy_slice(fund, deep, last, t).is_err());
        }
        assert_eq!(fund, 0);
    }
    #[test]
    fn collateral_filter_requires_unfrozen_standard_mint() {
        let mut d = vec![0u8; 82];
        d[45] = 1;
        assert!(collateral_mint(&d, &SPL).is_ok());
        d[46] = 1;
        assert!(collateral_mint(&d, &SPL).is_err());
        d[46] = 0;
        d.resize(170, 0);
        d[165] = 1;
        d[166] = 18;
        assert!(collateral_mint(&d, &TOKEN).is_ok());
        d[166] = 1;
        assert!(collateral_mint(&d, &TOKEN).is_err());
        d[166] = 19;
        d[168] = 5;
        assert!(collateral_mint(&d, &TOKEN).is_err());
    }
    #[test]
    fn allocation_conserves_supply_and_deposits() {
        for max in 8..160u64 {
            let mut c = Campaign::default();
            c.p.mode = 3;
            c.p.maximum = max;
            let mut positions = Vec::new();
            for tier in [1, 3, 8, 6, 2, 7, 3, 4, 5, 8] {
                let idx = tier as usize - 1;
                positions.push(Seat {
                    deposit: 32,
                    tier,
                    offset: c.tier_total[idx],
                    ..Seat::default()
                });
                c.tier_total[idx] += 32 * tier / 8;
            }
            let mut deposit = 0;
            let mut received = 0;
            let out = 19281155323457u64;
            for s in positions {
                let (offset, n) = fill(&c, &s).unwrap();
                deposit += n;
                received += prop(out, offset + n, max).unwrap() - prop(out, offset, max).unwrap();
            }
            assert_eq!(deposit, max);
            assert_eq!(received, out);
        }
    }
    #[test]
    fn partial_dev_burn_conserves_tokens() {
        let mut p = Plan {
            vest: 6,
            ..Default::default()
        };
        for share in [0, 10000, u64::MAX] {
            p.forfeit = share;
            assert!(dev_split(&p, 100000).is_err());
        }
        for share in [1, 2500, 3333, 7500, 9999] {
            p.forfeit = share;
            assert!(dev_split(&p, 1).is_err());
            for n in [10001, u64::MAX] {
                let (burned, sent) = dev_split(&p, n).unwrap();
                assert_eq!(burned + sent, n);
                assert_eq!(burned as u128, n as u128 * share as u128 / 10000);
            }
        }
    }
    #[test]
    fn vesting_is_monotonic_and_capped() {
        for vest in 0..=3 {
            let mut c = Campaign::default();
            c.p.vest = vest;
            c.p.duration = 100;
            c.p.steps = [10, 20, 30, 40];
            c.launched = 1000;
            c.dev_tokens = 99;
            let mut last = 0;
            for age in 0..=100 {
                c.stage = age / 20;
                let n = vested(&c, c.launched + age).unwrap();
                assert!(n >= last && n <= c.dev_tokens);
                last = n
            }
            assert_eq!(last, c.dev_tokens);
        }
    }
}
