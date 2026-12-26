//! Prices for SOL-paired Pump assets. No instruction supplies a price or reserve.
use super::*;
const RECEIVER: Pubkey = pubkey!("rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp");
const SOL_USD: Pubkey = pubkey!("7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE");
const FEED: Key = [
    239, 13, 139, 111, 218, 44, 235, 164, 29, 161, 93, 64, 149, 209, 218, 57, 42, 13, 47, 142, 208,
    198, 199, 188, 15, 76, 250, 200, 194, 128, 181, 109,
];
const TOKEN: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const SPL: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
fn num(d: &[u8], at: usize) -> Result<u64> {
    Ok(u64::from_le_bytes(
        d.get(at..at + 8)
            .ok_or(Error::InvalidAccountData)?
            .try_into()
            .unwrap(),
    ))
}
fn usd(data: &[u8], t: u64) -> Result<(u64, u64)> {
    // Anchor discriminator, Full verification, SOL/USD, exponent -8.
    ensure(
        data.len() == 134
            && data[..8] == [34, 241, 35, 99, 157, 126, 244, 205]
            && data[40] == 1
            && data[41..73] == FEED
            && data[89..93] == (-8i32).to_le_bytes(),
    )?;
    let px = num(data, 73)?;
    let conf = num(data, 81)?;
    let stamp = num(data, 93)?;
    ensure(
        px > 0
            && px <= i64::MAX as u64
            && (conf as u128) * 50 < px as u128
            && stamp <= add(t, 5)?
            && t <= add(stamp, 60)?,
    )?;
    // Lower bound for USD thresholds.
    Ok((px - conf, stamp))
}
fn scaled(a: u64, b: u64, den: u64) -> Result<u64> {
    ensure(den != 0)?;
    u64::try_from((a as u128 * b as u128) / den as u128).map_err(|_| Error::ArithmeticOverflow)
}
pub struct Sample {
    pub mc: u64,
    pub liq: u64,
    pub real_quote: u64,
    pub quote: u64,
    pub stamp: u64,
    pub migrated: bool,
}
#[inline(never)]
pub fn read(
    curve: &AccountInfo,
    pool: &AccountInfo,
    m: &Key,
    a: &[AccountInfo],
    t: u64,
) -> Result<Sample> {
    ensure(
        a.len() >= 4
            && a[0].key.to_bytes() == *m
            && a[0].owner == &TOKEN
            && a[1].key == &SOL_USD
            && a[1].owner == &RECEIVER
            && !a[1].executable,
    )?;
    let (px, stamp) = usd(&a[1].try_borrow_data()?, t)?;
    let md = a[0].try_borrow_data()?;
    ensure(md.len() >= 82 && md[44] == 6 && md[45] == 1 && md[46..50] == [0; 4])?;
    let supply = num(&md, 36)?;
    ensure(curve.key == &pda(&PUMP, b"bonding-curve", m) && curve.owner == &PUMP)?;
    let d = curve.try_borrow_data()?;
    let cfg = pda(&FEES, b"sharing-config", m);
    ensure(
        d.len() >= 115
            && d[..8] == [23, 183, 248, 55, 96, 216, 172, 96]
            && d[49..81] == cfg.to_bytes()
            && d[81..83] == [0; 2]
            && (d[83..115] == [0; 32] || d[83..115] == SOL.to_bytes()),
    )?;
    let migrated = d[48] == 1;
    let (base, quote, real) = if migrated {
        let auth = pda(&PUMP, b"pool-authority", m);
        let canonical =
            Pubkey::find_program_address(&[b"pool", &[0, 0], auth.as_ref(), m, SOL.as_ref()], &AMM)
                .0;
        ensure(pool.key == &canonical && pool.owner == &AMM)?;
        let p = pool.try_borrow_data()?;
        ensure(
            p.len() >= 245
                && p[..8] == [241, 154, 109, 4, 17, 177, 109, 188]
                && p[43..75] == *m
                && p[75..107] == SOL.to_bytes()
                && p[211..243] == cfg.to_bytes()
                && p[243..245] == [0; 2],
        )?;
        // Signed virtual quote affects spot valuation, never the liquidity floor.
        let virtual_quote = if p.len() == 245 {
            0i128
        } else {
            i128::from_le_bytes(
                p.get(245..261)
                    .ok_or(Error::InvalidAccountData)?
                    .try_into()
                    .unwrap(),
            )
        };
        let mut reserves = [0u64; 2];
        for (i, (owner, mint)) in [(TOKEN, *m), (SPL, SOL.to_bytes())].iter().enumerate() {
            let v = &a[i + 2];
            let data = v.try_borrow_data()?;
            ensure(
                v.owner == owner
                    && v.key.to_bytes() == p[139 + 32 * i..171 + 32 * i]
                    && data.len() >= 165
                    && data[..32] == *mint
                    && data[32..64] == pool.key.to_bytes()
                    && data[108] == 1,
            )?;
            reserves[i] = num(&data, 64)?;
        }
        (
            reserves[0],
            u64::try_from(
                virtual_quote
                    .checked_add(reserves[1] as i128)
                    .ok_or(Error::ArithmeticOverflow)?,
            )
            .map_err(|_| Error::ArithmeticOverflow)?,
            reserves[1],
        )
    } else {
        (num(&d, 8)?, num(&d, 16)?, num(&d, 32)?)
    };
    ensure(base > 0 && quote > 0 && supply > 0)?;
    let unit = 100_000_000_000_000_000u64;
    let mc = scaled(scaled(quote, supply, base)?, px, unit)?;
    Ok(Sample {
        mc,
        liq: scaled(real, px, unit)?,
        real_quote: real,
        quote: scaled(base, 1_000_000_000, quote)?,
        stamp,
        migrated,
    })
}
