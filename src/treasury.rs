//! Shared SOL account for V2. Mint ledgers hold terms and counters only.
//! An unsolicited transfer cannot be attributed to the next collecting mint.
use super::*;

pub const FEES_V2: Key = *b"BUDGET-SHARED-FEES-V2...........";
pub const HOLDERS: Key = *b"BUDGET-SHARED-HOLDERS-V2........";
pub const RETAIN: Key = *b"BUDGET-SHARED-RETAIN-V2.........";
const SEED: &[u8] = b"budget-treasury-v2";
const TAG: &[u8] = b"BDGTRS02";
const SPACE: usize = 16;

impl Rules {
    pub fn shared(&self) -> bool {
        matches!(self.terms, FEES_V2 | HOLDERS | RETAIN)
    }
    pub fn recipient(&self, id: &Pubkey, legacy: &Pubkey) -> Pubkey {
        if self.shared() {
            Pubkey::find_program_address(&[SEED], id).0
        } else {
            *legacy
        }
    }
}

fn liability(id: &Pubkey, account: &AccountInfo) -> Result<u64> {
    ensure(
        account.key == &Pubkey::find_program_address(&[SEED], id).0
            && account.owner == id
            && account.is_writable
            && !account.executable
            && account.data_len() == SPACE,
    )?;
    let data = account.try_borrow_data()?;
    ensure(&data[..8] == TAG)?;
    let n = u64::from_le_bytes(data[8..].try_into().unwrap());
    ensure(account.lamports() >= add(Rent::get()?.minimum_balance(SPACE), n)?)?;
    Ok(n)
}
fn store(pool: &AccountInfo, n: u64) -> ProgramResult {
    ensure(pool.lamports() >= add(Rent::get()?.minimum_balance(SPACE), n)?)?;
    pool.try_borrow_mut_data()?[8..].copy_from_slice(&n.to_le_bytes());
    Ok(())
}

// Funds leave the shared account only inside a mint-specific Run instruction.
// Any failed payout rolls back the debit and all downstream transfers.
pub fn checkout(
    id: &Pubkey,
    pool: &AccountInfo,
    ledger: &AccountInfo,
    amount: u64,
) -> ProgramResult {
    let total = liability(id, pool)?;
    ensure(amount > 0 && amount <= total)?;
    deployment::send(pool, ledger, amount)?;
    store(pool, total - amount)
}
pub fn return_retained(
    id: &Pubkey,
    pool: &AccountInfo,
    ledger: &AccountInfo,
    amount: u64,
) -> ProgramResult {
    if amount == 0 {
        return Ok(());
    }
    let total = liability(id, pool)?;
    deployment::send(ledger, pool, amount)?;
    store(pool, add(total, amount)?)
}

#[inline(never)]
pub fn collect(id: &Pubkey, a: &[AccountInfo]) -> ProgramResult {
    ensure(a.len() == 18 && a[1].owner == id)?;
    let mut s = State::try_from_slice(&a[1].try_borrow_data()?)?;
    ensure(s.r.shared() && a[1].key == &pda(id, b"budget", &s.r.mint))?;
    verify(id, a, &s.r, false)?;
    // Pump distribute_creator_fees_v2 with one SOL shareholder. Forward
    // only the fixed instruction and account privileges for this mint.
    let ix = &a[5..];
    let pool = &ix[12];
    let (addr, bump) = Pubkey::find_program_address(&[SEED], id);
    ensure(
        *pool.key == addr
            && ix[0].key == a[0].key
            && ix[1].key.to_bytes() == s.r.mint
            && ix[2].key == a[2].key
            && ix[3].key == a[3].key
            && ix[7].key == &PUMP
            && ix[5].key == &solana_system_interface::program::ID
            && ix[9].key == &SOL,
    )?;
    initialize(id, &a[0], pool, &ix[5], bump)?;
    let total = liability(id, pool)?;
    let before = pool.lamports();
    let accounts = ix
        .iter()
        .enumerate()
        .map(|(i, account)| AccountMeta {
            pubkey: *account.key,
            is_writable: matches!(i, 0 | 4 | 8 | 12),
            is_signer: i == 0,
        })
        .collect();
    invoke(
        &Instruction {
            program_id: PUMP,
            accounts,
            data: vec![255, 203, 19, 79, 244, 68, 8, 159, 0],
        },
        ix,
    )?;
    let amount = pool
        .lamports()
        .checked_sub(before)
        .ok_or(Error::InsufficientFunds)?;
    credit(&mut s, &a[1], pool, total, amount)
}
fn initialize<'a>(
    id: &Pubkey,
    payer: &AccountInfo<'a>,
    pool: &AccountInfo<'a>,
    sys: &AccountInfo<'a>,
    bump: u8,
) -> ProgramResult {
    if pool.owner == &solana_system_interface::program::ID {
        // The payer covers the entire rent floor even if a direct distribution
        // reached the PDA before its first program-mediated collection.
        let previous = pool.lamports().min(Rent::get()?.minimum_balance(SPACE));
        deployment::create(id, payer, pool, sys, &[SEED, &[bump]], SPACE)?;
        if previous > 0 {
            invoke(
                &system::transfer(payer.key, pool.key, previous),
                &[payer.clone(), pool.clone(), sys.clone()],
            )?;
        }
        pool.try_borrow_mut_data()?[..8].copy_from_slice(TAG);
    }
    Ok(())
}
fn credit(
    s: &mut State,
    ledger: &AccountInfo,
    pool: &AccountInfo,
    total: u64,
    amount: u64,
) -> ProgramResult {
    ensure(amount > 0)?;
    store(pool, add(total, amount)?)?;
    if s.r.terms == RETAIN {
        s.reserved = add(s.reserved, amount)?;
    } else {
        s.proposed = add(s.proposed, amount)?;
    }
    s.nonce = add(s.nonce, 1)?;
    s.serialize(&mut &mut ledger.try_borrow_mut_data()?[..])?;
    solana_program::log::sol_log_data(&[b"BUDGET-CREDIT", &s.r.mint, &amount.to_le_bytes()]);
    Ok(())
}

// Pump also allows direct third-party distributions. The receiver cannot
// observe the source of a plain SOL deposit. Both independent witnesses must
// certify one finalized transaction, and only unassigned SOL can be credited.
#[inline(never)]
pub fn reconcile(id: &Pubkey, a: &[AccountInfo], data: &[u8]) -> ProgramResult {
    ensure(a.len() == 10 && data.len() == 40 && a[1].owner == id)?;
    let mut s = State::try_from_slice(&a[1].try_borrow_data()?)?;
    ensure(s.r.shared() && a[1].key == &pda(id, b"budget", &s.r.mint))?;
    verify(id, a, &s.r, false)?;
    for (w, key) in a[8..].iter().zip(cto::signers(id)?) {
        ensure(w.is_signer && *w.key == key)?;
    }
    let (address, bump) = Pubkey::find_program_address(&[SEED], id);
    ensure(*a[5].key == address)?;
    initialize(id, &a[0], &a[5], &a[7], bump)?;
    let total = liability(id, &a[5])?;
    let amount = u64::from_le_bytes(data[..8].try_into().unwrap());
    let digest = &data[8..];
    let (receipt, rb) = Pubkey::find_program_address(&[b"budget-receipt", digest], id);
    ensure(*a[6].key == receipt)?;
    deployment::create(
        id,
        &a[0],
        &a[6],
        &a[7],
        &[b"budget-receipt", digest, &[rb]],
        40,
    )?;
    let mut record = a[6].try_borrow_mut_data()?;
    record[..32].copy_from_slice(&s.r.mint);
    record[32..].copy_from_slice(&amount.to_le_bytes());
    drop(record);
    credit(&mut s, &a[1], &a[5], total, amount)
}
