param([switch]$Sbf, [switch]$Compact)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$env:Path="$HOME/.cargo/bin;$env:Path"
if($Compact -and !$Sbf){throw 'Use -Compact with -Sbf'}
if(!$Compact){
  $env:CARGO_TARGET_DIR="$env:TEMP/budget-01a29b44"
  cargo build --locked
  if($LASTEXITCODE){throw 'Native build failed'}
  Copy-Item "$env:CARGO_TARGET_DIR/debug/budget.exe" .
  node build.mjs
  if($LASTEXITCODE){throw 'Web build failed'}
}
if($Sbf){
  if(!(Test-Path '.tools/rust/bin/rustc.exe')){throw 'Anza platform tools v1.59 missing in .tools'}
  $D="$env:TEMP/budget-sbf-01a29b44/lib"
  New-Item -ItemType Directory -Force $D | Out-Null
  Copy-Item "$HOME/.rustup/toolchains/stable-x86_64-pc-windows-gnullvm/lib/rustlib/x86_64-pc-windows-gnullvm/lib/self-contained/*" $D
  Get-ChildItem "$D/lib*.a" | ForEach-Object {Copy-Item $_.FullName "$D/$($_.BaseName.Substring(3)).lib"}
  .tools/llvm/bin/clang.exe -c windows/host.c -o "$D/host.obj"
  Copy-Item (gcc -print-libgcc-file-name) $D
  rustc windows/link.rs -o "$D/host-link.exe"
  $env:Path="$(Resolve-Path .tools/rust/bin);$(Resolve-Path .tools/llvm/bin);$env:Path"
  $env:RUSTC="$(Resolve-Path .tools/rust/bin/rustc.exe)"
  $env:RUSTC_BOOTSTRAP='1'
  $env:CARGO_TARGET_DIR="$env:TEMP/budget-sbf-01a29b44"
  $env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER="lld-link.exe"
  $env:CARGO_TARGET_SBPF_SOLANA_SOLANA_LINKER="ld.lld.exe"
  $env:LIB="$env:TEMP/budget-sbf-01a29b44/lib"
  $env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER="$env:LIB/host-link.exe"
  $env:CARGO_TARGET_SBPF_SOLANA_SOLANA_RUSTFLAGS="-C link-arg=--shared -C link-arg=--entry=entrypoint -C link-arg=--strip-all"
  if($Compact){
    $env:CARGO_TARGET_DIR="$env:TEMP/budget-cost-eval-01a29b44"
    $env:CARGO_TARGET_SBPF_SOLANA_SOLANA_RUSTFLAGS += ' -Zlocation-detail=none -Zfmt-debug=none -Zmerge-functions=aliases'
    cargo build '-Zbuild-std=std,panic_abort' '-Zbuild-std-features=optimize_for_size' --profile compact --lib --target sbpf-solana-solana --locked
    if($LASTEXITCODE){throw 'Compact SBF build failed'}
    Copy-Item "$env:CARGO_TARGET_DIR/sbpf-solana-solana/compact/budget.so" .tools/budget-compact.so
    Get-FileHash .tools/budget-compact.so
    return
  }
  cargo build --release --lib --target sbpf-solana-solana --locked
  if($LASTEXITCODE){throw 'SBF build failed'}
  Copy-Item "$env:CARGO_TARGET_DIR/sbpf-solana-solana/release/budget.so" .
  Copy-Item budget.so bank
  Get-FileHash budget.so
}
