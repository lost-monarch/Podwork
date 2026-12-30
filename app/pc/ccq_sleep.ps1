# ccq_sleep.ps1: runs in Windows, in the background, from sign-in.
# Puts the PC to sleep when the queue asks, but only if the queue woke it and nobody is using it.
# Also reports how busy the PC is when a sender asks.
#
#   powershell -ExecutionPolicy Bypass -File ccq_sleep.ps1 -Show     prints what it sees, then ends
param([switch]$Show, [string]$Dir = "$env:USERPROFILE\ccq")
$ErrorActionPreference = 'Stop'

# --- talking to Windows ---
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace Ccq -Name Native -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
[DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
[DllImport("powrprof.dll")] public static extern uint CallNtPowerInformation(int level, IntPtr inBuf, uint inLen, out uint outBuf, uint outLen);
public static double IdleSeconds() {
    LASTINPUTINFO i = new LASTINPUTINFO();
    i.cbSize = (uint)Marshal.SizeOf(i);
    if (!GetLastInputInfo(ref i)) return 0;
    return unchecked((uint)Environment.TickCount - i.dwTime) / 1000.0;
}

// CPU use. Reading the system's process list needs no special rights, even for protected programs like antivirus.
[DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
[DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int kind, IntPtr buf, int len, out int needed);

// kernel time already includes idle time
public static long[] CpuTimes() {
    long i, k, u;
    if (!GetSystemTimes(out i, out k, out u)) throw new Exception("Windows did not report its CPU times");
    return new long[] { i, k + u };
}

public static System.Collections.Generic.Dictionary<string, long> ProcessTimes() {
    int len = 1 << 20;
    for (int tries = 0; tries < 6; tries++) {
        IntPtr buf = Marshal.AllocHGlobal(len);
        try {
            int needed, status = NtQuerySystemInformation(5, buf, len, out needed);
            if (status == 0) return ReadProcesses(buf, Math.Min(needed, len));
            if (status != unchecked((int)0xC0000004)) throw new Exception("Windows did not list its programs");
            len = Math.Max(len * 2, needed + 65536);
        } finally { Marshal.FreeHGlobal(buf); }
    }
    throw new Exception("Windows did not list its programs");
}

// "id/start time/name" -> CPU time so far. Offsets are those of the 64-bit SYSTEM_PROCESS_INFORMATION.
public static System.Collections.Generic.Dictionary<string, long> ReadProcesses(IntPtr buf, int len) {
    var found = new System.Collections.Generic.Dictionary<string, long>();
    long at = 0;
    while (at + 88 <= len) {
        IntPtr p = new IntPtr(buf.ToInt64() + at);
        long id = Marshal.ReadInt64(p, 80), text = Marshal.ReadInt64(p, 64) - buf.ToInt64();
        int bytes = (ushort)Marshal.ReadInt16(p, 56);
        if (id != 0 && bytes > 0 && text >= 0 && text + bytes <= len) {
            string name = Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + text), bytes / 2);
            found[id + "/" + Marshal.ReadInt64(p, 32) + "/" + name] = Marshal.ReadInt64(p, 40) + Marshal.ReadInt64(p, 48);
        }
        int next = Marshal.ReadInt32(p, 0);
        if (next <= 0) break;
        at += next;
    }
    return found;
}
'@

function Get-Signals {
    $quns = 0; $exec = [uint32]0
    [void][Ccq.Native]::SHQueryUserNotificationState([ref]$quns)
    [void][Ccq.Native]::CallNtPowerInformation(16, [IntPtr]::Zero, 0, [ref]$exec, 4)
    # Sunshine only opens its video, control and audio ports (47998 to 48000) while someone is streaming.
    $udp = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveUdpListeners()
    @{
        idle       = [Ccq.Native]::IdleSeconds()
        stream     = [bool]($udp | Where-Object { $_.Port -ge 47998 -and $_.Port -le 48000 })
        fullscreen = $quns -in 2, 3, 4
        keepawake  = ($exec -band 3) -ne 0
    }
}

function Get-CpuSample { @{ cpu = [Ccq.Native]::CpuTimes(); programs = [Ccq.Native]::ProcessTimes() } }

function Invoke-Sleep { [Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false) }
# --- end of talking to Windows ---

function Get-Now { [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }

function Write-Json($name, $data) {
    try {
        $tmp = Join-Path $Dir "$name.new"
        [IO.File]::WriteAllText($tmp, (ConvertTo-Json -InputObject $data -Compress -Depth 4))
        Move-Item -Force $tmp (Join-Path $Dir $name)
    } catch { }                                  # Linux was reading it. The next round writes it again.
}

# How busy the whole PC is, over 2 seconds, and up to 3 programs using the most. WSL's own process is left out.
function Get-Load {
    $a = Get-CpuSample
    Start-Sleep 2
    $b = Get-CpuSample
    $all = $b.cpu[1] - $a.cpu[1]
    if ($all -le 0) { throw 'no CPU time passed' }
    $busy = 100 * (1 - ($b.cpu[0] - $a.cpu[0]) / $all)
    $use = @{}
    foreach ($key in $b.programs.Keys) {
        $name = $key.Split('/', 3)[2] -replace '\.exe$', ''
        if ($name -like 'vmmem*') { continue }
        $before = [long]0
        [void]$a.programs.TryGetValue($key, [ref]$before)
        $use[$name] += $b.programs[$key] - $before
    }
    # Two plain lists, because Windows PowerShell can write lists inside lists to JSON wrongly.
    [string[]]$names = @(); [int[]]$shares = @()
    foreach ($e in @($use.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 3)) {
        $share = [int][Math]::Round(100 * $e.Value / $all)
        if ($share -ge 1) { $names += $e.Key; $shares += $share }
    }
    @{ cpu = [int][Math]::Round([Math]::Max(0, [Math]::Min(100, $busy))); names = $names; shares = $shares }
}

# Why the PC shouldn't sleep now, or nothing if it may.
function Get-Reason($s, $needed) {
    if ($s.stream) { return 'a Moonlight stream is running' }
    if ($s.fullscreen) { return 'a full-screen app or game is open' }
    if ($s.keepawake) { return 'a program is asking Windows to stay awake' }
    $idle = [Math]::Min($s.idle, (Get-Now) - $script:lastActive)
    if ($idle -lt $needed) { return "it was last used $([int][Math]::Floor($idle / 60)) min ago" }
}

$lastActive = 0
if ($Show) {
    $s = Get-Signals
    "Idle for:                {0:N0} seconds" -f $s.idle
    "Moonlight stream:        $($s.stream)"
    "Full-screen app or game: $($s.fullscreen)"
    "Program keeping awake:   $($s.keepawake)"
    $l = Get-Load
    "CPU use now:             $($l.cpu)%  $($l.names -join ', ')"
    exit
}

[void](New-Item -ItemType Directory -Force $Dir)
$request = Join-Path $Dir 'sleep.request'
$loadRequest = Join-Path $Dir 'load.request'
Remove-Item -Force $request, $loadRequest -ErrorAction SilentlyContinue   # never act on an old request
$tick = 0; $resumed = 0; $last = Get-Now

while ($true) {
    try {
        $now = Get-Now
        if ($now - $last -gt 12) {               # the clock jumped, so the PC was asleep
            $resumed = $now
            Remove-Item -Force $request -ErrorAction SilentlyContinue
        }
        $last = $now
        $s = Get-Signals
        if ($s.stream -or $s.fullscreen) { $lastActive = $now }
        $tick++
        Write-Json 'helper.json' @{ tick = $tick; resumed = $resumed; awake_for = $now - $resumed }

        if (Test-Path $loadRequest) {
            $r = [IO.File]::ReadAllText($loadRequest) | ConvertFrom-Json
            Remove-Item -Force $loadRequest
            try {
                $l = Get-Load
                Write-Json 'load.result' @{ id = $r.id; cpu = $l.cpu; names = $l.names; shares = $l.shares }
            } catch {
                Write-Json 'load.result' @{ id = $r.id; error = "couldn't measure: $($_.Exception.Message)" }
            }
        }

        if (Test-Path $request) {
            $r = [IO.File]::ReadAllText($request) | ConvertFrom-Json
            Remove-Item -Force $request
            $why = Get-Reason $s $r.idle
            if ($resumed -eq 0 -or $r.resumed -ne $resumed) {
                Write-Json 'sleep.result' @{ id = $r.id; not_ours = $true }
            } elseif ($why) {
                Write-Json 'sleep.result' @{ id = $r.id; in_use = $why }
            } else {
                $ok = Invoke-Sleep
                $slept = $false
                for ($i = 0; $ok -and -not $slept -and $i -lt 10; $i++) {
                    $slept = (Get-Now) - $last -gt 8
                    if (-not $slept) { $last = Get-Now; Start-Sleep 2 }
                }
                if ($slept) {
                    $resumed = Get-Now
                    Write-Json 'sleep.result' @{ id = $r.id; slept = $true }
                } else {
                    Write-Json 'sleep.result' @{ id = $r.id; error = 'Windows did not go to sleep when asked' }
                }
                $last = Get-Now
            }
        }
    } catch { }                                  # one bad round must not end the helper
    for ($i = 0; $i -lt 10 -and -not (Test-Path $loadRequest); $i++) { Start-Sleep -Milliseconds 500 }
}
