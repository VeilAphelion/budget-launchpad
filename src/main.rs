use borsh::BorshDeserialize;
use budget::{Action, State};
fn decode(x: &str) -> Vec<u8> {
    (0..x.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&x[i..i + 2], 16).unwrap())
        .collect()
}
fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let t = args[1].parse().unwrap();
    let amount = args[2].parse().unwrap();
    let who = decode(&args[3]).try_into().unwrap();
    let action = Action::try_from_slice(&decode(&args[4])).unwrap();
    let (s, o) = match action {
        Action::Init(r) => (r.init(t).expect("invalid fee policy"), Default::default()),
        a => {
            let mut s = State::try_from_slice(&decode(&args[5])).unwrap();
            let o = s.apply(who, t, amount, a).expect("conditions not met");
            (s, o)
        }
    };
    for b in borsh::to_vec(&(s, o)).unwrap() {
        print!("{b:02x}")
    }
}
