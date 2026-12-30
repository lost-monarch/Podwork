# pc-setup.ps1: sets up this PC to run jobs for the queue. Safe to run again.
#
# In PowerShell as administrator, in the unzipped folder:
#   powershell -ExecutionPolicy Bypass -File .\pc-setup.ps1
# To let the Mac app send jobs straight to this PC, add:
#   -MacIP 192.168.0.60 -MacKey "ssh-ed25519 AAAA..."
# Once the server is ready, add:
#   -ServerIP 192.168.0.50 -ServerKey "ssh-ed25519 AAAA..."
# Each can be given on its own. An address can also be a range, such as 192.168.0.0/24.
param([string]$ServerIP = '', [string]$ServerKey = '', [string]$MacIP = '', [string]$MacKey = '')
$ErrorActionPreference = 'Stop'
$env:WSL_UTF8 = '1'
$distro = 'Ubuntu-24.04'
$home2 = Join-Path $env:USERPROFILE 'ccq'

$me = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as administrator and run this again.' }
if ([bool]$ServerIP -ne [bool]$ServerKey) { throw 'Give -ServerIP and -ServerKey together.' }
if ([bool]$MacIP -ne [bool]$MacKey) { throw 'Give -MacIP and -MacKey together.' }
foreach ($ip in @($ServerIP, $MacIP)) {
    if ($ip -and $ip -notmatch '^\d{1,3}(\.\d{1,3}){3}(/(1[6-9]|2\d|3[0-2]))?$') { throw "That isn't an address I can use: $ip" }
}

Write-Host '== WSL settings'
$conf = Join-Path $env:USERPROFILE '.wslconfig'
$want = "[wsl2]`r`nmemory=24GB`r`nnetworkingMode=mirrored`r`n`r`n[general]`r`ninstanceIdleTimeout=-1`r`n"
if (-not (Test-Path $conf)) {
    [IO.File]::WriteAllText($conf, $want)
    Write-Host 'Written.'
} elseif ([IO.File]::ReadAllText($conf).Trim() -replace "`r", '' -ne ($want.Trim() -replace "`r", '')) {
    Write-Warning "$conf already exists with other settings, so I left it alone. It should contain:`n$want"
}

Write-Host '== Ubuntu'
$ErrorActionPreference = 'Continue'              # wsl writes ordinary messages where errors go
$installed = (& wsl.exe -l -q 2>$null) -contains $distro
if (-not $installed) {
    & wsl.exe --install -d $distro
    Write-Host ''
    Write-Host 'Restart if Windows asks, open Ubuntu once to choose a username and password, then run this script again.' -ForegroundColor Yellow
    exit
}
$linuxUser = (& wsl.exe -d $distro -- whoami | Select-Object -First 1)
if (-not $linuxUser -or $linuxUser.Trim() -eq 'root') { throw 'Open Ubuntu once to choose a username and password, then run this again.' }

# Copied out of Downloads, because the sleep helper keeps running from here.
$files = Join-Path $home2 'files'
[void](New-Item -ItemType Directory -Force $files)
Copy-Item -Force (Join-Path $PSScriptRoot '*') $files

$more = @()
if ($ServerKey) { $more += '--server-key', $ServerKey }
if ($MacKey) { $more += '--mac-key', $MacKey }
& wsl.exe -d $distro --cd $files -- bash ./pc-setup.sh @more
if ($LASTEXITCODE -ne 0) { throw 'The Ubuntu part stopped early. Its last lines above say why.' }
$ErrorActionPreference = 'Stop'

Write-Host '== Sleep settings'
powercfg /change standby-timeout-ac 0
powercfg /setacvalueindex scheme_current 238c9fa8-0aad-41ed-83f4-97be242c8f20 7bc4a2f9-d8fc-4469-b07b-33eb785aaca0 0
powercfg /setactive scheme_current

Write-Host '== Background tasks'
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero)
$tasks = @(
    @{ Name = 'Keep WSL running'; Run = "--headless wsl.exe -d $distro --exec sleep infinity"
       About = 'Comp chem queue: keeps Ubuntu running so the server can send jobs.' }
    @{ Name = 'Comp chem sleep helper'; Run = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$files\ccq_sleep.ps1`""
       About = 'Comp chem queue: puts the PC back to sleep when the queue is empty.' }
)
foreach ($t in $tasks) {
    $action = New-ScheduledTaskAction -Execute conhost.exe -Argument $t.Run
    [void](Register-ScheduledTask -Force -TaskName $t.Name -Description $t.About -Action $action -Trigger $trigger -Settings $settings)
    Stop-ScheduledTask -TaskName $t.Name
    Start-ScheduledTask -TaskName $t.Name
    Write-Host "$($t.Name): started"
}

$allow = @(@{ Rule = 'ccq'; From = $ServerIP; Who = 'server' }, @{ Rule = 'ccq-mac'; From = $MacIP; Who = 'Mac' })
foreach ($a in $allow | Where-Object { $_.From }) {
    Write-Host "== Firewall, $($a.Who)"
    Get-NetFirewallHyperVRule -Name $a.Rule -ErrorAction SilentlyContinue | Remove-NetFirewallHyperVRule
    [void](New-NetFirewallHyperVRule -Name $a.Rule -DisplayName "Comp chem queue ($($a.Who))" -Direction Inbound -Action Allow -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 2222 -RemoteAddresses $a.From)
    Write-Host "$($a.From) can reach port 2222."
}

Write-Host '== Check'
Start-Sleep 15
Get-Content (Join-Path $home2 'helper.json')
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $files 'ccq_sleep.ps1') -Show
powercfg /a
Write-Host 'Done.' -ForegroundColor Green
if (-not ($ServerIP -or $MacIP)) { Write-Host 'Nothing can send jobs yet. Run this again with -MacIP and -MacKey, or -ServerIP and -ServerKey.' }
