fn main(){
let mut a=std::env::args().skip(1).collect::<Vec<_>>();
let dll=a.iter().any(|s|s.eq_ignore_ascii_case("/dll")||s.starts_with("@"));
let dir=std::env::var("LIB").unwrap();
for f in [if dll{"dllcrt2.o"}else{"crt2.o"},"libmingw32.a","libmingwex.a","libmsvcrt.a","libkernel32.a","libuser32.a","host.obj","libgcc.a"]{a.push(format!("{dir}/{f}"))}
a.push("/alternatename:__chkstk=___chkstk_ms".into());if dll{a.push("/entry:DllMainCRTStartup".into());}std::process::exit(std::process::Command::new("lld-link.exe").args(a).status().unwrap().code().unwrap())
}



