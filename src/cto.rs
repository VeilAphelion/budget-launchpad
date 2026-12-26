use super::*;
use solana_program::hash::hashv;

const TAG: [u8; 8] = *b"BDGCTO03";
const SPACE: usize = 208;
const INTERVAL: u64 = 6 * 3600;
const MINIMUM: u64 = 1_000_000_000;
const SYS: Pubkey = solana_system_interface::program::ID;
#[derive(Read, Write, Default)]
struct Reserve {
    tag: [u8; 8],
    mint: Key,
    creator: Key,
    credited: u64,
    paid: u64,
    first_slot: u64,
    round: u64,
    slot: u64,
    amount: u64,
    weight: u64,
    cursor: u64,
    consumed: u64,
    count: u64,
    head: Key,
    window: u64,
    cutoff: u64,
    settled: u64,
}
impl Reserve {
    // Freeze cumulative inflows before the first credit in each UTC window.
    // A late executor cannot spend deposits from after that boundary.
    fn roll(&mut self, t: u64) -> ProgramResult {
        let start = t - t % INTERVAL;
        ensure(start >= self.window)?;
        if start > self.window {
            self.window = start;
            self.cutoff = self.credited;
        }
        Ok(())
    }
    fn open(&mut self, t: u64, start: u64, amount: u64) -> ProgramResult {
        self.roll(t)?;
        ensure(
            start == self.window
                && start > self.settled
                && self.cursor == self.count
                && amount >= MINIMUM
                && add(self.paid, amount)? == self.cutoff,
        )?;
        self.settled = start;
        Ok(())
    }
}
fn load(id: &Pubkey, a: &AccountInfo) -> Result<Reserve> {
    ensure(a.owner == id && !a.executable && a.is_writable && a.data_len() == SPACE)?;
    let r = Reserve::try_from_slice(&a.try_borrow_data()?)?;
    ensure(r.tag == TAG && *a.key == pda(id, b"cto", &r.mint))?;
    Ok(r)
}
#[inline(never)]
pub fn credit(id: &Pubkey, r: &Rules, a: &[AccountInfo], amount: u64, t: u64) -> ProgramResult {
    if amount == 0 {
        return Ok(());
    }
    let dest = &a[a.len() - 2];
    let sys = &a[a.len() - 1];
    let (addr, bump) = Pubkey::find_program_address(&[b"cto", &r.mint], id);
    ensure(*dest.key == addr && dest.is_writable && !dest.executable && *sys.key == SYS)?;
    let mut x = if dest.owner == &SYS {
        deployment::create(id, &a[0], dest, sys, &[b"cto", &r.mint, &[bump]], SPACE)?;
        Reserve {
            tag: TAG,
            mint: r.mint,
            creator: r.owner,
            first_slot: Clock::get()?.slot,
            ..Reserve::default()
        }
    } else {
        load(id, dest)?
    };
    ensure(x.mint == r.mint && x.creator == r.owner)?;
    x.roll(t)?;
    x.credited = add(x.credited, amount)?;
    deployment::send(&a[1], dest, amount)?;
    x.serialize(&mut &mut dest.try_borrow_mut_data()?[..])?;
    Ok(())
}
pub(super) fn signers(id: &Pubkey) -> Result<[Pubkey; 2]> {
    // Deterministic identities are confined to the two local VM program IDs.
    if *id == pubkey!("HCVekNLcSj651gxBtWFN3mfT7EVF1qwqx6f7b82hV7LX")
        || *id == pubkey!("JBxao2jJwGmt2shtqWzCuA4aGdP5PcA3j6iQe935yEa2")
    {
        return Ok([
            pubkey!("HN2kDq1Q2wq8JetvxcrSKGRUFAbN93X8Bgq1ZETTFSZ3"),
            pubkey!("9Q51sUGmeAnvfYJshWoskbpBG8Pc7wnEFRv6XuvEVxNN"),
        ]);
    }
    let keys = match (option_env!("CTO_SNAPSHOT_A"), option_env!("CTO_SNAPSHOT_B")) {
        (Some(a), Some(b)) => [Pubkey::from_str_const(a), Pubkey::from_str_const(b)],
        _ => return Err(Error::UninitializedAccount),
    };
    ensure(keys[0] != keys[1] && keys.iter().all(|k| k.is_on_curve() && *k != SYS))?;
    Ok(keys)
}
pub fn configured(id: &Pubkey) -> ProgramResult {
    signers(id).map(|_| ())
}
fn number(d: &[u8], i: usize) -> u64 {
    u64::from_le_bytes(d[i..i + 8].try_into().unwrap())
}
#[inline(never)]
pub fn process(id: &Pubkey, a: &[AccountInfo], d: &[u8], t: u64) -> ProgramResult {
    let v = &a[1];
    let mut x = load(id, v)?;
    if d[0] == 0 {
        // Both independent snapshot witnesses sign the exact same message.
        ensure(d.len() == 81 && a.len() == 4 && x.cursor == x.count)?;
        for (signer, expected) in a[2..].iter().zip(signers(id)?) {
            ensure(
                signer.is_signer && *signer.key == expected && expected.to_bytes() != x.creator,
            )?;
        }
        let slot = number(d, 9);
        let now = Clock::get()?.slot;
        ensure(
            number(d, 1) == add(x.round, 1)?
                && slot >= x.first_slot
                && slot > x.slot
                && slot <= now
                && now - slot <= 600,
        )?;
        x.open(t, number(d, 41), number(d, 17))?;
        x.round += 1;
        x.slot = slot;
        x.amount = number(d, 17);
        x.weight = number(d, 25);
        x.count = number(d, 33);
        x.cursor = 0;
        x.consumed = 0;
        x.head.copy_from_slice(&d[49..]);
        ensure(
            x.amount > 0
                && add(x.paid, x.amount)? <= x.credited
                && x.weight > 0
                && x.count > 0
                && x.count <= x.weight
                && x.head != [0; 32],
        )?;
    } else {
        // Consume a prefix of the committed holder list. The executor supplies
        // weights, never arbitrary lamport amounts. No wallet signature needed.
        let n = a.len() - 2;
        ensure(
            d[0] == 1
                && n > 0
                && n <= 16
                && d.len() == 49 + 8 * n
                && x.round == number(d, 1)
                && x.cursor == number(d, 9)
                && add(x.cursor, n as u64)? <= x.count,
        )?;
        let mut head: Key = d[17..49].try_into().unwrap();
        for i in (0..n).rev() {
            head = hashv(&[
                b"BDG-HOLDER-1",
                &x.mint,
                a[2 + i].key.as_ref(),
                &d[49 + i * 8..57 + i * 8],
                &head,
            ])
            .to_bytes();
        }
        ensure(head == x.head)?;
        x.head.copy_from_slice(&d[17..49]);
        for (i, wallet) in a[2..].iter().enumerate() {
            let weight = number(d, 49 + 8 * i);
            let end = add(x.consumed, weight)?;
            ensure(
                weight > 0
                    && end <= x.weight
                    && wallet.key.to_bytes() != x.creator
                    && wallet.key.is_on_curve()
                    && wallet.key != &SYS
                    && wallet.is_writable
                    && !wallet.executable,
            )?;
            let upto = |w: u64| (w as u128 * x.amount as u128 / x.weight as u128) as u64;
            let pay = upto(end) - upto(x.consumed);
            deployment::send(v, wallet, pay)?;
            x.paid = add(x.paid, pay)?;
            x.consumed = end;
            x.cursor += 1;
        }
        ensure(
            (x.cursor == x.count) == (x.consumed == x.weight)
                && (x.cursor == x.count) == (x.head == [0; 32]),
        )?;
    }
    x.serialize(&mut &mut v.try_borrow_mut_data()?[..])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn utc_cutoff_and_threshold() {
        let mut r = Reserve::default();
        r.roll(INTERVAL + 3).unwrap();
        r.credited = MINIMUM - 1;
        let w = 2 * INTERVAL;
        r.roll(w).unwrap();
        assert!(r.open(w, w, MINIMUM - 1).is_err());
        r.credited += 1;
        assert!(r.open(w + 1, w, MINIMUM).is_err());
        let next = w + INTERVAL;
        assert!(r.open(next, next - INTERVAL, MINIMUM).is_err());
        r.roll(next).unwrap();
        r.credited += MINIMUM + 1;
        assert!(r.open(next, next, r.credited).is_err());
        r.open(next, next, MINIMUM).unwrap();
        assert!(r.open(next + 1, next, MINIMUM).is_err());
        r.count = 2;
        r.cursor = 1;
        r.paid = 1;
        assert!(r
            .open(next + INTERVAL, next + INTERVAL, r.credited - 1)
            .is_err());
        r.cursor = 2;
        r.paid = MINIMUM;
        assert!(r.open(next + INTERVAL, next + INTERVAL, MINIMUM).is_err());
        r.open(next + INTERVAL, next + INTERVAL, MINIMUM + 1)
            .unwrap();
    }
}
