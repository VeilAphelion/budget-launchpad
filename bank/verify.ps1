param([switch]$Browser,[string[]]$Cases)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
if (!(Test-Path '../.tools/vm-py/solders')) { throw 'Install solders==0.29.0 into .tools/vm-py' }
$env:PYTHONPATH=(Resolve-Path '../.tools/vm-py').Path
if (!$env:VM_PYTHON) {$env:VM_PYTHON=(Resolve-Path (Join-Path (Split-Path (Get-Command node).Source) '../../python/python.exe')).Path}
$hash=(Get-FileHash ../budget.so).Hash
if ((Get-FileHash budget.so).Hash -ne $hash) {throw 'VM binary mismatch'}
$results=@()
if(!$Cases) {
 $Cases='normal shared static market salary switch cto ctoDisabled ctoExtended ctoFuture ctoMarket escrow multisig burn keeper devlock linear steps private auto50 auto10 refund deadline nft conditions auction partial expiration earn holder takeover rollback dynamic permanent devwallet devburn devportion poolwallet poolburn poolportion sharing-burn sharing-lock milestones-burn milestones-lock zero-burn zero-lock' -split ' '
 if($Browser){$Cases='browser browserwallet browserlock browserburn browserportion' -split ' '}
}
foreach($case in $Cases){
 if($case -notmatch '^[a-zA-Z0-9-]+$'){throw 'Invalid case'}
 $out = "qa-$case.log"
 node wallet.cjs $case *> $out
 $ok=($LASTEXITCODE -eq 0 -and (Select-String -Path $out -SimpleMatch "PASS $case" -Quiet))
 $results+=@{name=$case;passed=$ok}
 Write-Output "$case $ok"
}
if ((Get-FileHash budget.so).Hash -ne $hash) {throw 'Binary changed mid-run'}
$label=if($Browser){'browser'}else{'contracts'}
if ($Cases.Count -lt 5) {$label='partial'}
@{sha256=$hash;utc=[datetime]::UtcNow.ToString("o");cases=$results} | ConvertTo-Json -Depth 6 | Set-Content "qa-$label.json" -Encoding ascii
if($results.Where({!$_.passed}).Count){throw 'Some VM cases failed'}


}finally{Pop-Location}
