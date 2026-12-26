#![allow(unexpected_cfgs)]
mod cto;
mod deployment;
mod market;
mod treasury;
use borsh::{BorshDeserialize as Read, BorshSerialize as Write};
use solana_program::{
    account_info::AccountInfo,
    clock::Clock,
    entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction},
    program::{invoke, invoke_signed},
    program_error::ProgramError as Error,
    pubkey,
    pubkey::Pubkey,
    rent::Rent,
    sysvar::Sysvar,
};
use solana_system_interface::instruction as system;
solana_program::entrypoint!(process);
type Key = [u8; 32];
type Result<T> = std::result::Result<T, Error>;
fn ensure(v: bool) -> ProgramResult {
    if v {
        Ok(())
    } else {
        Err(Error::InvalidArgument)
    }
}
fn add(a: u64, b: u64) -> Result<u64> {
    a.checked_add(b).ok_or(Error::ArithmeticOverflow)
}
fn portion(n: u64, bps: u64, carry: &mut u64) -> u64 {
    let v = n as u128 * bps as u128 + *carry as u128;
    *carry = (v % 10000) as u64;
    (v / 10000) as u64
}
#[derive(Read, Write, Clone, Debug, Default)]
pub struct Rules {
    pub mint: Key,
    pub owner: Key,
    pub community: Key,
    pub platform: Key,
    pub reviewer: Key,
    pub worker: Key,
    pub oracle: Key,
    pub voters: [Key; 5],
    pub terms: Key,
    pub platform_bps: u64,
    pub dev_bps: u64,
    pub salary: u64,
    pub period: u64,
    pub cap: u64,
    pub timeout: u64,
    pub job: u64,
    pub deadline: u64,
    pub quorum: u64,
    pub age: u64,
    pub minimum: u64,
    pub start: u64,
    pub target: u64,
    pub liquidity: u64,
    pub sustain: u64,
    pub burn_rate: u64,
    pub second: u64,
    pub first_bps: u64,
}
#[derive(Read, Write, Clone, Debug, Default)]
pub struct State {
    pub r: Rules,
    pub born: u64,
    pub nonce: u64,
    pub paid: u64,
    pub period_id: u64,
    pub spent: u64,
    pub beat: u64,
    pub paused: u64,
    pub reserved: u64,
    pub job_status: u64,
    pub approvals: u64,
    pub proposed: u64,
    pub since: u64,
    pub last: u64,
    pub stage: u64,
    pub carry: u64,
    pub dev_carry: u64,
    pub burn: u64,
    pub total: u64,
    pub sampling: u64,
    pub rent_paid: u64,
    pub price_time: u64,
}
#[derive(Read, Write, Clone, Debug)]
pub enum Action {
    Init(Rules),
    Run,
    Heartbeat,
    Pause,
    Accept,
    Cancel,
    Approve,
    Observe(u64, u64),
    Burn(u64),
}
#[derive(Write, Debug, Default)]
pub struct Out {
    pub platform: u64,
    pub dev: u64,
    pub community: u64,
    pub worker: u64,
    pub offer: u64,
    pub burned: u64,
}
// New vaults that can pay the creator must have a fixed inactivity deadline.
// Existing serialized states keep their original deadline.
pub const CTO_SECONDS: u64 = 7 * 24 * 60 * 60;
impl Rules {
    // Keep the original Zero tag. It now routes the remainder after creator pay.
    fn holder_fees(&self) -> bool {
        self.terms == *b"BUDGET-ZERO-HOLDERS-V1.........." || self.terms == treasury::HOLDERS
    }
    pub fn init(&self, t: u64) -> Result<State> {
        let r = self;
        let z = [0; 32];
        if r.shared() {
            // V2 reuses the disabled proposal and job reserve fields as the
            // mint's spendable and permanently retained balances.
            ensure(
                r.job == 0
                    && r.quorum == 0
                    && r.salary == 0
                    && r.burn_rate == 0
                    && r.second == 0
                    && r.first_bps == 0
                    && (r.target == 0 || r.cap == 0),
            )?;
            if r.terms == treasury::RETAIN {
                ensure(r.dev_bps == 0 && r.timeout == 0 && r.cap == 0 && r.target == 0)?;
            }
        }
        if r.holder_fees() {
            ensure(
                (r.dev_bps == 0 || r.timeout == CTO_SECONDS)
                    && r.job == 0
                    && r.burn_rate == 0
                    && r.salary == 0
                    && r.quorum == 0,
            )?;
        }
        ensure(
            t > 0
                && r.mint != z
                && r.owner != z
                && r.platform != z
                && r.community != z
                && ![r.platform, r.community].contains(&r.owner)
                && r.platform_bps < 10000
                && r.dev_bps <= 10000
                && r.first_bps <= r.dev_bps,
        )?;
        ensure(
            (r.salary == 0 || r.period > 0)
                && (r.dev_bps > 0
                    || (r.salary == 0 && r.cap == 0 && r.timeout == 0 && r.first_bps == 0)),
        )?;
        ensure(
            r.job == 0
                || (r.terms != z
                    && r.worker != z
                    && r.reviewer != z
                    && r.owner != r.worker
                    && r.deadline > 0),
        )?;
        let mut n = 0;
        for (i, k) in r.voters.iter().enumerate() {
            if *k != z {
                ensure(!r.voters[..i].contains(k))?;
                n += 1
            }
        }
        ensure(
            r.quorum <= n
                && (r.target == 0
                    || (r.oracle != z
                        && r.oracle != r.owner
                        && (r.sustain == 0 || r.sustain >= 120)
                        && r.liquidity > 0
                        && r.dev_bps > 0))
                && (r.second == 0 || (r.target > 0 && r.second > r.target)),
        )?;
        Ok(State {
            r: r.clone(),
            born: t,
            beat: t,
            ..State::default()
        })
    }
}
impl State {
    // balance always excludes rent. All amounts are integer lamports or raw mint units.
    pub fn apply(&mut self, who: Key, t: u64, balance: u64, a: Action) -> Result<Out> {
        let mut o = Out::default();
        let r = &self.r;
        ensure(t >= self.born && t >= self.beat && t >= self.last && who != [0; 32])?;
        let age = t - self.born;
        let free = balance
            .checked_sub(add(self.reserved, self.burn)?)
            .ok_or(Error::InsufficientFunds)?;
        match a {
            Action::Init(_) => return Err(Error::AccountAlreadyInitialized),
            Action::Heartbeat | Action::Pause => {
                ensure(who == r.owner && r.timeout > 0 && t - self.beat < r.timeout)?;
                self.paused = matches!(a, Action::Pause) as u64;
                if self.paused == 0 {
                    self.beat = t
                }
            }
            Action::Accept | Action::Cancel => {
                ensure(self.job_status == 0 && r.job > 0)?;
                if matches!(a, Action::Accept) {
                    ensure(who == r.reviewer && self.reserved == r.job && age < r.deadline)?;
                    self.job_status = 1;
                    o.worker = self.reserved;
                } else {
                    ensure(age >= r.deadline || who == r.worker)?;
                    self.job_status = 2;
                    o.community = self.reserved;
                }
                self.reserved = 0;
            }
            Action::Approve => {
                let i = r
                    .voters
                    .iter()
                    .position(|x| *x == who)
                    .ok_or(Error::MissingRequiredSignature)?;
                ensure(
                    r.quorum > 0 && self.approvals & (1 << i) == 0 && free > 0 && free >= r.minimum,
                )?;
                if self.approvals == 0 {
                    self.proposed = free
                }
                self.approvals |= 1 << i;
            }
            Action::Observe(mc, liq) => {
                ensure(who == r.oracle && r.target > 0 && t >= add(self.last, 30)?)?;
                let tier = if liq < r.liquidity || mc < r.target {
                    0
                } else if r.second > 0 && mc >= r.second {
                    2
                } else {
                    1
                };
                if tier != self.sampling || t - self.last > 90 || tier == 0 {
                    self.since = t;
                    self.sampling = tier
                }
                self.last = t;
                if t - self.since >= r.sustain {
                    self.stage = self.stage.max(tier)
                }
            }
            Action::Burn(raw) => {
                ensure(r.burn_rate > 0 && self.burn > 0 && who != r.owner)?;
                let needed = (self.burn as u128 * r.burn_rate as u128).div_ceil(1_000_000_000);
                ensure(needed > 0 && raw as u128 >= needed)?;
                o.offer = self.burn;
                o.burned = raw;
                self.burn = 0;
            }
            Action::Run => {
                if r.shared() {
                    ensure(r.terms != treasury::RETAIN)?;
                    ensure(
                        r.target == 0
                            || self.stage > 0
                            || (r.timeout == CTO_SECONDS && t - self.beat >= CTO_SECONDS),
                    )?;
                }
                ensure(
                    age >= r.age
                        && t >= r.start
                        && free > 0
                        && self.approvals.count_ones() as u64 >= r.quorum,
                )?;
                let gross = if r.quorum == 0 { free } else { self.proposed };
                ensure(gross > 0 && gross <= free && gross >= r.minimum)?;
                self.approvals = 0;
                self.proposed = 0;
                self.total = add(self.total, gross)?;
                o.platform = portion(gross, r.platform_bps, &mut self.carry);
                let mut net = gross - o.platform;
                if self.job_status == 0 && age < r.deadline {
                    let hold = net.min(r.job - self.reserved);
                    self.reserved += hold;
                    net -= hold;
                }
                let rate = if r.timeout > 0 && (self.paused == 1 || t - self.beat >= r.timeout) {
                    0
                } else if r.target == 0 || self.stage >= 2 {
                    r.dev_bps
                } else if self.stage == 0 {
                    0
                } else if r.second > 0 {
                    r.first_bps
                } else {
                    r.dev_bps
                };
                let mut pay = portion(net, rate, &mut self.dev_carry);
                if r.salary > 0 {
                    let id = age / r.period;
                    if self.period_id != id {
                        self.spent = 0;
                        self.period_id = id
                    }
                    pay = pay.min(r.salary - self.spent)
                }
                if r.cap > 0 {
                    let left = r
                        .cap
                        .checked_sub(self.paid)
                        .ok_or(Error::InvalidAccountData)?;
                    if r.shared() {
                        let retained = if left == 0 {
                            net
                        } else {
                            pay.saturating_sub(left)
                        };
                        self.reserved = add(self.reserved, retained)?;
                        net -= retained;
                    }
                    pay = pay.min(left)
                }
                self.paid = add(self.paid, pay)?;
                self.spent = add(self.spent, pay)?;
                o.dev = pay;
                // Previously reserved burn funds stay reserved. New fees go to
                // the committed community wallet after creator inactivity.
                if r.burn_rate == 0 || (r.timeout == CTO_SECONDS && t - self.beat >= CTO_SECONDS) {
                    o.community = net - pay
                } else {
                    self.burn = add(self.burn, net - pay)?
                }
            }
        }
        self.nonce = add(self.nonce, 1)?;
        Ok(o)
    }
}
const PUMP: Pubkey = pubkey!("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const FEES: Pubkey = pubkey!("pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ");
const AMM: Pubkey = pubkey!("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA");
const SOL: Pubkey = pubkey!("So11111111111111111111111111111111111111112");
fn pda(program: &Pubkey, seed: &[u8], mint: &Key) -> Pubkey {
    Pubkey::find_program_address(&[seed, mint], program).0
}
fn locked(s: &[u8], m: &Key, v: &Pubkey) -> bool {
    s.len() >= 114
        && s[..8] == [216, 74, 9, 0, 56, 140, 93, 75]
        && s[10] == 1
        && s[11..43] == *m
        && s[75..80] == [1, 1, 0, 0, 0]
        && s[80..112] == v.to_bytes()
        && s[112..114] == 10000u16.to_le_bytes()
}
fn verify(id: &Pubkey, a: &[AccountInfo], r: &Rules, init: bool) -> ProgramResult {
    let m = &r.mint;
    let curve = &a[2];
    let config = &a[3];
    let pool = &a[4];
    ensure(curve.owner == &PUMP && curve.key == &pda(&PUMP, b"bonding-curve", m))?;
    let c = curve.try_borrow_data()?;
    ensure(
        c.len() >= 115
            && c[..8] == [23, 183, 248, 55, 96, 216, 172, 96]
            && (c[83..115] == [0; 32] || c[83..115] == SOL.to_bytes())
            && c[81..83] == [0; 2],
    )?;
    let creator = if init { r.owner } else { config.key.to_bytes() };
    ensure(c[49..81] == creator)?;
    if !init {
        ensure(
            config.owner == &FEES
                && config.key == &pda(&FEES, b"sharing-config", m)
                && locked(&config.try_borrow_data()?, m, &r.recipient(id, a[1].key)),
        )?;
    }
    if c[48] != 0 {
        let auth = pda(&PUMP, b"pool-authority", m);
        let canonical =
            Pubkey::find_program_address(&[b"pool", &[0, 0], auth.as_ref(), m, SOL.as_ref()], &AMM)
                .0;
        ensure(pool.key == &canonical && pool.owner == &AMM)?;
        let p = pool.try_borrow_data()?;
        ensure(
            p.len() >= 243
                && p[..8] == [241, 154, 109, 4, 17, 177, 109, 188]
                && p[211..243] == creator
                && p[43..75] == *m
                && p[75..107] == SOL.to_bytes(),
        )?;
    }
    Ok(())
}
pub fn process(id: &Pubkey, a: &[AccountInfo], data: &[u8]) -> ProgramResult {
    ensure(
        a.len() >= 2 && a[0].is_signer && a[1].is_writable && !a[1].executable && data.len() >= 9,
    )?;
    let t = u64::try_from(Clock::get()?.unix_timestamp).map_err(|_| Error::InvalidArgument)?;
    if data.starts_with(b"BDGCTO03") {
        return cto::process(id, a, &data[8..], t);
    }
    if data.starts_with(b"BDGPLAN1") {
        return deployment::process(id, a, &data[8..], t);
    }
    if data == b"BDGCOL02!" {
        return treasury::collect(id, a);
    }
    if data.starts_with(b"BDGREC02") {
        return treasury::reconcile(id, a, &data[8..]);
    }
    ensure(a.len() >= 6)?;
    let actor = &a[0];
    let v = &a[1];
    let nonce = u64::from_le_bytes(data[..8].try_into().unwrap());
    let mut action = if data[8] == 9 {
        ensure(a.len() == 18 && data.len() == 185)?;
        let mut bytes = Vec::with_capacity(560);
        for account in &a[6..18] {
            bytes.extend_from_slice(account.key.as_ref());
        }
        bytes.extend_from_slice(&data[9..]);
        Action::Init(Rules::try_from_slice(&bytes).map_err(|_| Error::InvalidInstructionData)?)
    } else {
        Action::try_from_slice(&data[8..]).map_err(|_| Error::InvalidInstructionData)?
    };
    let mut state = if let Action::Init(ref r) = action {
        ensure(
            nonce == 0
                && v.data_is_empty()
                && r.owner == actor.key.to_bytes()
                && a[5].key == &solana_system_interface::program::ID,
        )?;
        ensure(r.dev_bps == 0 || r.timeout == CTO_SECONDS)?;
        verify(id, a, r, true)?;
        r.init(t)?
    } else {
        ensure(v.owner == id)?;
        State::try_from_slice(&v.try_borrow_data()?).map_err(|_| Error::InvalidAccountData)?
    };
    let r = &state.r;
    let (addr, bump) = Pubkey::find_program_address(&[b"budget", &r.mint], id);
    ensure(
        addr == *v.key
            && state.nonce == nonce
            && ![r.owner, r.community, r.worker, r.platform].contains(&addr.to_bytes()),
    )?;
    if matches!(action, Action::Init(_)) {
        if r.holder_fees() {
            ensure(
                r.community == pda(id, b"no-payout", &r.mint).to_bytes()
                    || r.community == pda(id, b"launch", &r.mint).to_bytes(),
            )?;
        }
        if r.timeout == CTO_SECONDS || r.holder_fees() {
            cto::configured(id)?;
        }
        let space = borsh::to_vec(&state)?.len();
        let min = Rent::get()?.minimum_balance(space);
        let signer: &[&[u8]] = &[b"budget", &r.mint, &[bump]];
        state.rent_paid = min.saturating_sub(v.lamports());
        if min > v.lamports() {
            invoke(
                &system::transfer(actor.key, v.key, min - v.lamports()),
                &[actor.clone(), v.clone(), a[5].clone()],
            )?
        }
        invoke_signed(
            &system::allocate(v.key, space as u64),
            &[v.clone(), a[5].clone()],
            &[signer],
        )?;
        invoke_signed(
            &system::assign(v.key, id),
            &[v.clone(), a[5].clone()],
            &[signer],
        )?;
    } else {
        verify(id, a, r, false)?;
        ensure(a.len() >= 9)?;
        for (i, key) in [r.platform, r.owner, r.community, r.worker]
            .iter()
            .enumerate()
        {
            ensure(a[i + 5].key.to_bytes() == *key)?
        }
        if let Action::Observe(mc, liq) = action {
            ensure(mc == 0 && liq == 0 && a.len() == 13 && actor.key.to_bytes() == r.oracle)?;
            let x = market::read(&a[2], &a[4], &r.mint, &a[9..], t)?;
            ensure(x.stamp > state.price_time)?;
            state.price_time = x.stamp;
            action = Action::Observe(x.mc, x.liq);
        }
        let shared_run = state.r.shared() && matches!(action, Action::Run);
        let prior = state.reserved;
        let credit = state.proposed;
        let (a, treasury) = if shared_run {
            let (pool, accounts) = a.split_last().ok_or(Error::NotEnoughAccountKeys)?;
            treasury::checkout(id, pool, v, credit)?;
            (accounts, Some(pool))
        } else {
            (a, None)
        };
        let free = if shared_run {
            add(credit, prior)?
        } else {
            v.lamports()
                .checked_sub(Rent::get()?.minimum_balance(v.data_len()))
                .ok_or(Error::InsufficientFunds)?
        };
        let expired = state.r.timeout == CTO_SECONDS && t >= add(state.beat, CTO_SECONDS)?;
        let credit_holders = matches!(action, Action::Run) && (state.r.holder_fees() || expired);
        let cancel = matches!(action, Action::Cancel);
        let mut o = if matches!(action, Action::Run)
            && pda(id, b"launch", &state.r.mint).to_bytes() == state.r.community
        {
            deployment::routed(id, a, &mut state, t, free)?
        } else {
            state.apply(actor.key.to_bytes(), t, free, action)?
        };
        if credit_holders {
            // A live creator can earn their share. Once the deadline passes
            // the full net amount goes into this same mint-specific reserve.
            ensure(!expired || o.dev == 0)?;
            cto::credit(id, &state.r, a, o.community, t)?;
            o.community = 0;
        }
        if cancel
            && o.community > 0
            && pda(id, b"launch", &state.r.mint).to_bytes() == state.r.community
        {
            let campaign = deployment::read(id, &a[7])?;
            ensure(
                a.len() >= 10
                    && campaign.p.treasury == a[9].key.to_bytes()
                    && campaign.launched > 0,
            )?;
            deployment::send(v, &a[9], o.community)?;
            o.community = 0;
        }
        let paid = [o.platform, o.dev, o.community, o.worker, o.offer]
            .into_iter()
            .try_fold(0u64, add)?;
        let available = v
            .lamports()
            .checked_sub(Rent::get()?.minimum_balance(v.data_len()))
            .ok_or(Error::InsufficientFunds)?;
        if let Some(pool) = treasury {
            let retained = state
                .reserved
                .checked_sub(prior)
                .ok_or(Error::InvalidAccountData)?;
            ensure(add(paid, retained)? <= credit && add(paid, retained)? <= available)?;
            treasury::return_retained(id, pool, v, retained)?;
            state.proposed = 0;
        } else {
            ensure(
                add(paid, add(state.reserved, state.burn)?)? <= available
                    || (state.r.shared() && paid == 0),
            )?;
        }
        if o.offer > 0 {
            ensure(
                a.len() >= 12
                    && a[9].key.to_bytes() == state.r.mint
                    && a[11].key == &pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"),
            )?;
            let ix = Instruction {
                program_id: *a[11].key,
                accounts: vec![
                    AccountMeta::new(*a[10].key, false),
                    AccountMeta::new(*a[9].key, false),
                    AccountMeta::new_readonly(*actor.key, true),
                ],
                data: [&[8u8][..], &o.burned.to_le_bytes()].concat(),
            };
            invoke(
                &ix,
                &[a[10].clone(), a[9].clone(), actor.clone(), a[11].clone()],
            )?;
        }
        for (i, n) in [
            (5, o.platform),
            (6, o.dev),
            (7, o.community),
            (8, o.worker),
            (0, o.offer),
        ] {
            if n > 0 {
                ensure(!a[i].executable && a[i].key != v.key)?;
                let after = add(a[i].lamports(), n)?;
                **v.try_borrow_mut_lamports()? -= n;
                **a[i].try_borrow_mut_lamports()? = after;
            }
        }
        solana_program::log::sol_log_data(&[
            b"BUDGET",
            &state.nonce.to_le_bytes(),
            &borsh::to_vec(&o)?,
        ]);
    }
    state.serialize(&mut &mut v.try_borrow_mut_data()?[..])?;
    Ok(())
}
