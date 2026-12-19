using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public static partial class PcBoostService
{
    [StructLayout(LayoutKind.Sequential)]
    private struct FILETIME
    {
        public uint dwLowDateTime;
        public uint dwHighDateTime;
        public ulong ToUInt64() => ((ulong)dwHighDateTime << 32) | dwLowDateTime;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetSystemTimes(out FILETIME idleTime, out FILETIME kernelTime, out FILETIME userTime);

    [DllImport("psapi.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EmptyWorkingSet(nint hProcess);

    private static (ulong idle, ulong kernel, ulong user)? _lastCpuSample;

    private sealed record BloatPattern(string ProcessName, string DisplayName, string Category, string Description, bool Recommended);

    private static readonly BloatPattern[] KnownBloat =
    {
        new("OneDrive", "Microsoft OneDrive", "Cloud Sync", "Background cloud file sync daemon", false),
        new("Teams", "Microsoft Teams", "Communication", "Heavy Electron/WebView background client", true),
        new("ms-teams", "Microsoft Teams (New)", "Communication", "Background chat & meeting host", true),
        new("Spotify", "Spotify Client", "Media", "Media player & peer helper", true),
        new("Steam", "Steam Client", "Gaming", "Game launcher & overlay service", true),
        new("steamwebhelper", "Steam WebHelper", "Gaming", "Embedded Chromium browser workers for Steam", true),
        new("EpicGamesLauncher", "Epic Games Launcher", "Gaming", "Game store & Unreal updater background process", true),
        new("Discord", "Discord", "Communication", "Voice/chat client consuming idle RAM", false),
        new("Slack", "Slack", "Communication", "Workspace chat background renderer", false),
        new("Zoom", "Zoom Workplace", "Communication", "Video meeting background helper", true),
        new("Skype", "Skype", "Communication", "Background messaging daemon", true),
        new("WidgetService", "Windows Widgets", "OS Bloat", "Windows 11 news/weather widget host", true),
        new("Widgets", "Windows Widgets UI", "OS Bloat", "Background WebView widget panel", true),
        new("PhoneExperienceHost", "Phone Link", "OS Bloat", "Background mobile sync bridge", true),
        new("YourPhone", "Your Phone", "OS Bloat", "Background phone companion", true),
        new("GameBar", "Xbox Game Bar", "Gaming", "Background game overlay host", true),
        new("CCXProcess", "Adobe Creative Cloud", "Updater", "Adobe background sync & license service", true),
        new("AdobeIPCBroker", "Adobe IPC Broker", "Updater", "Adobe inter-process background broker", true),
        new("acrotray", "Adobe Acrobat Tray", "Updater", "PDF tray preloader", true),
        new("jusched", "Java Update Scheduler", "Updater", "Legacy Java update checker", true),
        new("Cortana", "Cortana", "OS Bloat", "Unused assistant background host", true)
    };

    private static readonly HashSet<string> ProtectedProcesses = new(StringComparer.OrdinalIgnoreCase)
    {
        "System", "Idle", "Registry", "smss", "csrss", "wininit", "services", "lsass", "svchost",
        "winlogon", "dwm", "explorer", "fontdrvhost", "sihost", "taskhostw", "ctfmon",
        "RuntimeBroker", "ShellExperienceHost", "StartMenuExperienceHost", "SearchHost",
        "SecurityHealthService", "MsMpEng", "NisSrv", "spoolsv", "audiodg", "conhost",
        "ByteClean.Engine", "Byte-Clean", "electron", "devenv", "Code", "Antigravity"
    };

    public static PcBoostStatusDto GetStatus()
    {
        double cpu = SampleCpuPercent();
        var mem = new RecycleBinHelper.MEMORYSTATUSEX
        {
            dwLength = (uint)Marshal.SizeOf<RecycleBinHelper.MEMORYSTATUSEX>()
        };
        RecycleBinHelper.GlobalMemoryStatusEx(ref mem);
        long total = (long)mem.ullTotalPhys;
        long avail = (long)mem.ullAvailPhys;
        long used = Math.Max(0, total - avail);
        int ramPct = (int)mem.dwMemoryLoad;

        var (planGuid, planName) = GetActivePowerPlan();
        var stoppable = FindStoppableProcesses();

        return new PcBoostStatusDto(
            CpuUsagePercent: Math.Round(cpu, 1),
            TotalRamBytes: total,
            AvailableRamBytes: avail,
            UsedRamBytes: used,
            RamLoadPercent: ramPct,
            PowerPlanName: planName,
            PowerPlanGuid: planGuid,
            IsAdmin: DiskToolsService.IsAdministrator(),
            StoppableProcesses: stoppable
        );
    }

    public static PcBoostResultDto RunBoost(
        IEnumerable<int>? pidsToStop,
        bool trimRam = true,
        bool cleanTemp = true,
        bool flushDns = true,
        string? powerPlan = null)
    {
        var steps = new List<string>();
        var memBefore = new RecycleBinHelper.MEMORYSTATUSEX
        {
            dwLength = (uint)Marshal.SizeOf<RecycleBinHelper.MEMORYSTATUSEX>()
        };
        RecycleBinHelper.GlobalMemoryStatusEx(ref memBefore);
        long availBefore = (long)memBefore.ullAvailPhys;
        int pctBefore = (int)memBefore.dwMemoryLoad;

        // 1. Stop selected unnecessary background processes
        int stopped = 0;
        int failed = 0;
        var pidSet = (pidsToStop ?? Array.Empty<int>()).ToHashSet();
        if (pidSet.Count > 0)
        {
            foreach (var pid in pidSet)
            {
                try
                {
                    using var p = Process.GetProcessById(pid);
                    if (ProtectedProcesses.Contains(p.ProcessName) || p.Id == Environment.ProcessId)
                        continue;

                    string pname = p.ProcessName;
                    try
                    {
                        if (p.MainWindowHandle != nint.Zero)
                        {
                            p.CloseMainWindow();
                            p.WaitForExit(600);
                        }
                    }
                    catch { }

                    if (!p.HasExited)
                    {
                        p.Kill(entireProcessTree: false);
                        p.WaitForExit(1000);
                    }
                    stopped++;
                    steps.Add($"Stopped unnecessary background process: {pname} (PID {pid})");
                }
                catch
                {
                    failed++;
                }
            }
        }

        // 2. Trim working-set memory on idle/accessible user processes via Win32 EmptyWorkingSet
        int trimmedCount = 0;
        if (trimRam)
        {
            int currentSession = Process.GetCurrentProcess().SessionId;
            foreach (var p in Process.GetProcesses())
            {
                try
                {
                    if (p.Id <= 4 || p.SessionId != currentSession) continue;
                    if (p.Id == Environment.ProcessId) continue;
                    if (EmptyWorkingSet(p.Handle)) trimmedCount++;
                }
                catch { }
                finally { p.Dispose(); }
            }
            steps.Add($"Trimmed working-set RAM across {trimmedCount} active session processes.");
        }

        // 3. Fast temp cleanup
        long tempFreed = 0;
        if (cleanTemp)
        {
            var tempRes = RecycleBinHelper.CleanDirectoryTree(Path.GetTempPath(), useRecycleBin: false);
            tempFreed += tempRes.FreedBytes;
            steps.Add($"Cleared {FormatBytes(tempFreed)} of volatile temporary files ({tempRes.RemovedCount} files).");
        }

        // 4. Flush DNS resolver cache
        bool dnsOk = false;
        if (flushDns)
        {
            try
            {
                var psi = new ProcessStartInfo("ipconfig", "/flushdns")
                {
                    CreateNoWindow = true,
                    UseShellExecute = false
                };
                using var proc = Process.Start(psi);
                proc?.WaitForExit(2500);
                dnsOk = proc?.ExitCode == 0;
                if (dnsOk) steps.Add("Flushed Windows DNS resolver cache.");
            }
            catch { }
        }

        // 5. Optional Power Plan switch
        string appliedPlan = string.Empty;
        if (!string.IsNullOrWhiteSpace(powerPlan))
        {
            string? guid = powerPlan.ToLowerInvariant() switch
            {
                "high" => "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c",
                "balanced" => "381b4222-f694-41f0-9685-ff5bb260df2e",
                "powersaver" => "a1841308-3541-4fab-bc81-f71556f20b4a",
                _ => null
            };
            if (guid is not null && TrySetPowerPlan(guid))
            {
                appliedPlan = powerPlan;
                steps.Add($"Switched active Windows Power Plan to {powerPlan}.");
            }
        }

        // Measure memory after boost
        Thread.Sleep(250);
        var memAfter = new RecycleBinHelper.MEMORYSTATUSEX
        {
            dwLength = (uint)Marshal.SizeOf<RecycleBinHelper.MEMORYSTATUSEX>()
        };
        RecycleBinHelper.GlobalMemoryStatusEx(ref memAfter);
        long availAfter = (long)memAfter.ullAvailPhys;
        int pctAfter = (int)memAfter.dwMemoryLoad;
        long ramFreed = Math.Max(0, availAfter - availBefore);

        return new PcBoostResultDto(
            RamFreedBytes: ramFreed,
            TempClearedBytes: tempFreed,
            ProcessesStopped: stopped,
            ProcessesFailed: failed,
            BeforeRamPercent: pctBefore,
            AfterRamPercent: pctAfter,
            DnsFlushed: dnsOk,
            PowerPlanApplied: appliedPlan,
            Steps: steps
        );
    }

    private static List<BloatProcessDto> FindStoppableProcesses()
    {
        var bloatMap = KnownBloat.ToDictionary(b => b.ProcessName, StringComparer.OrdinalIgnoreCase);
        var result = new List<BloatProcessDto>();
        int mySession = Process.GetCurrentProcess().SessionId;

        foreach (var p in Process.GetProcesses())
        {
            try
            {
                if (p.Id <= 4 || p.SessionId != mySession) continue;
                if (ProtectedProcesses.Contains(p.ProcessName)) continue;

                if (bloatMap.TryGetValue(p.ProcessName, out var pattern))
                {
                    result.Add(new BloatProcessDto(
                        Pid: p.Id,
                        Name: p.ProcessName,
                        DisplayName: pattern.DisplayName,
                        Category: pattern.Category,
                        MemoryBytes: p.WorkingSet64,
                        Description: pattern.Description,
                        RecommendedToStop: pattern.Recommended
                    ));
                }
                else if (p.WorkingSet64 > 180 * 1024 * 1024 && p.MainWindowHandle == nint.Zero)
                {
                    // High-RAM headless background helper (>180 MB with no visible window)
                    result.Add(new BloatProcessDto(
                        Pid: p.Id,
                        Name: p.ProcessName,
                        DisplayName: p.ProcessName,
                        Category: "High Memory Background",
                        MemoryBytes: p.WorkingSet64,
                        Description: "Headless background process using over 180 MB RAM.",
                        RecommendedToStop: false
                    ));
                }
            }
            catch { }
            finally { p.Dispose(); }
        }

        return result.OrderByDescending(x => x.MemoryBytes).Take(40).ToList();
    }

    private static double SampleCpuPercent()
    {
        if (!GetSystemTimes(out var idle1, out var kern1, out var user1)) return 0;

        if (_lastCpuSample is null)
        {
            Thread.Sleep(150);
            if (!GetSystemTimes(out var idle2, out var kern2, out var user2)) return 0;
            _lastCpuSample = (idle2.ToUInt64(), kern2.ToUInt64(), user2.ToUInt64());
            return ComputeCpu(idle1.ToUInt64(), kern1.ToUInt64(), user1.ToUInt64(),
                idle2.ToUInt64(), kern2.ToUInt64(), user2.ToUInt64());
        }

        var prev = _lastCpuSample.Value;
        var cur = (idle1.ToUInt64(), kern1.ToUInt64(), user1.ToUInt64());
        _lastCpuSample = cur;
        return ComputeCpu(prev.idle, prev.kernel, prev.user, cur.Item1, cur.Item2, cur.Item3);
    }

    private static double ComputeCpu(ulong idle1, ulong kern1, ulong user1, ulong idle2, ulong kern2, ulong user2)
    {
        ulong idleDelta = idle2 >= idle1 ? idle2 - idle1 : 0;
        ulong totalDelta = (kern2 >= kern1 ? kern2 - kern1 : 0) + (user2 >= user1 ? user2 - user1 : 0);
        if (totalDelta == 0) return 0;
        double busy = (double)(totalDelta - idleDelta) / totalDelta * 100.0;
        return Math.Clamp(busy, 0.0, 100.0);
    }

    private static (string guid, string name) GetActivePowerPlan()
    {
        try
        {
            var psi = new ProcessStartInfo("powercfg", "/getactivescheme")
            {
                RedirectStandardOutput = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var proc = Process.Start(psi);
            if (proc is null) return ("", "Balanced");
            var output = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit(1500);
            var m = Regex.Match(output, @"([0-9a-fA-F\-]{36})\s+\((.+?)\)");
            if (m.Success) return (m.Groups[1].Value, m.Groups[2].Value.Trim());
        }
        catch { }
        return ("", "Balanced");
    }

    private static bool TrySetPowerPlan(string guid)
    {
        try
        {
            var psi = new ProcessStartInfo("powercfg", $"/setactive {guid}")
            {
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var proc = Process.Start(psi);
            proc?.WaitForExit(2000);
            return proc?.ExitCode == 0;
        }
        catch { return false; }
    }

    private static string FormatBytes(long bytes)
    {
        string[] units = { "B", "KB", "MB", "GB" };
        double val = bytes;
        int i = 0;
        while (val >= 1024 && i < units.Length - 1) { val /= 1024; i++; }
        return i == 0 ? $"{bytes} B" : $"{val:F1} {units[i]}";
    }
}
