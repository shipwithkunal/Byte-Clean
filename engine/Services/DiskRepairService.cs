using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Security.Cryptography;
using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public static class DiskRepairService
{
    public static DiskSpeedResultDto BenchmarkDrive(string driveRoot, int testSizeMb = 64)
    {
        testSizeMb = Math.Clamp(testSizeMb, 16, 256);
        var root = Path.GetPathRoot(driveRoot) ?? "C:\\";
        if (!Directory.Exists(root))
            throw new DirectoryNotFoundException($"Drive not found: {root}");

        string benchDir = Path.Combine(Path.GetTempPath(), "ByteCleanBench");
        // Prefer testing directly on the selected drive if writable, otherwise temp fallback
        string candidateDir = Path.Combine(root, ".byteclean_bench_tmp");
        string activeDir;
        try
        {
            Directory.CreateDirectory(candidateDir);
            activeDir = candidateDir;
        }
        catch
        {
            Directory.CreateDirectory(benchDir);
            activeDir = benchDir;
        }

        string testFile = Path.Combine(activeDir, $"speed_{Guid.NewGuid():N}.bin");
        byte[] buffer = new byte[1024 * 1024]; // 1 MB chunk
        RandomNumberGenerator.Fill(buffer);

        var totalSw = Stopwatch.StartNew();
        double writeMBps = 0;
        double readMBps = 0;

        try
        {
            // Sequential Write (WriteThrough flushes past write-back cache)
            var wSw = Stopwatch.StartNew();
            using (var fs = new FileStream(testFile, FileMode.Create, FileAccess.Write, FileShare.None, buffer.Length, FileOptions.WriteThrough))
            {
                for (int i = 0; i < testSizeMb; i++)
                {
                    fs.Write(buffer, 0, buffer.Length);
                }
                fs.Flush(flushToDisk: true);
            }
            wSw.Stop();
            writeMBps = testSizeMb / Math.Max(0.001, wSw.Elapsed.TotalSeconds);

            // Sequential Read
            var rSw = Stopwatch.StartNew();
            using (var fs = new FileStream(testFile, FileMode.Open, FileAccess.Read, FileShare.Read, buffer.Length, FileOptions.SequentialScan))
            {
                while (fs.Read(buffer, 0, buffer.Length) > 0) { }
            }
            rSw.Stop();
            readMBps = testSizeMb / Math.Max(0.001, rSw.Elapsed.TotalSeconds);
        }
        finally
        {
            try { if (File.Exists(testFile)) File.Delete(testFile); } catch { }
            try { if (Directory.Exists(candidateDir) && !Directory.EnumerateFileSystemEntries(candidateDir).Any()) Directory.Delete(candidateDir); } catch { }
        }

        totalSw.Stop();
        return new DiskSpeedResultDto(
            Drive: root.TrimEnd('\\'),
            SeqWriteMBps: Math.Round(writeMBps, 1),
            SeqReadMBps: Math.Round(readMBps, 1),
            Seconds: Math.Round(totalSw.Elapsed.TotalSeconds, 2),
            TestSizeMb: testSizeMb
        );
    }

    public static TroubleshootHealthDto CheckTroubleshootHealth()
    {
        bool wuRunning = IsServiceRunning("wuauserv");
        bool bitsRunning = IsServiceRunning("bits");
        bool cryptRunning = IsServiceRunning("cryptsvc");

        bool netOk = false;
        long latency = -1;
        try
        {
            using var ping = new Ping();
            var reply = ping.Send("1.1.1.1", 1500);
            if (reply.Status == IPStatus.Success)
            {
                netOk = true;
                latency = reply.RoundtripTime;
            }
        }
        catch { }

        var brokenPaths = new List<string>();
        foreach (var target in new[] { EnvironmentVariableTarget.User, EnvironmentVariableTarget.Machine })
        {
            var raw = Environment.GetEnvironmentVariable("PATH", target);
            if (string.IsNullOrWhiteSpace(raw)) continue;
            foreach (var entry in raw.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                var expanded = Environment.ExpandEnvironmentVariables(entry);
                if (!Directory.Exists(expanded))
                {
                    brokenPaths.Add($"[{target}] {entry}");
                }
            }
        }

        var recs = new List<string>();
        if (!wuRunning) recs.Add("Windows Update service (wuauserv) is stopped.");
        if (!netOk) recs.Add("Network ping to 1.1.1.1 failed — try flushing DNS or checking adapter settings.");
        if (brokenPaths.Count > 0) recs.Add($"{brokenPaths.Count} broken folder entries found in system/user PATH.");
        if (!DiskToolsService.IsAdministrator()) recs.Add("Some deep disk repair commands (SFC / DISM RestoreHealth) require Administrator elevation.");
        if (recs.Count == 0) recs.Add("Core Windows servicing, network connectivity, and PATH look healthy.");

        return new TroubleshootHealthDto(
            IsAdmin: DiskToolsService.IsAdministrator(),
            WindowsUpdateRunning: wuRunning,
            BitsRunning: bitsRunning,
            CryptSvcRunning: cryptRunning,
            InternetReachable: netOk,
            LatencyMs: latency,
            BrokenPathEntries: brokenPaths.Distinct().Take(40).ToList(),
            Recommendations: recs
        );
    }

    public static DiagnosticCommandResultDto RunDiagnostic(string toolId, string driveLetter = "C:")
    {
        var cleanDrive = (Path.GetPathRoot(driveLetter) ?? "C:\\").TrimEnd('\\');
        if (!cleanDrive.EndsWith(':')) cleanDrive = "C:";

        (string title, string exe, string args, bool needsAdmin) spec = toolId switch
        {
            "chkdsk_scan" => ($"CHKDSK Online Scan ({cleanDrive})", "chkdsk.exe", $"{cleanDrive} /scan", true),
            "sfc_verify" => ("System File Integrity Verify (SFC)", "sfc.exe", "/verifyonly", true),
            "sfc_scannow" => ("System File Repair (SFC /scannow)", "sfc.exe", "/scannow", true),
            "dism_check" => ("DISM Component Store CheckHealth", "dism.exe", "/Online /Cleanup-Image /CheckHealth", true),
            "dism_scan" => ("DISM Component Store ScanHealth", "dism.exe", "/Online /Cleanup-Image /ScanHealth", true),
            "dism_restore" => ("DISM Component Store RestoreHealth", "dism.exe", "/Online /Cleanup-Image /RestoreHealth", true),
            "dism_analyze" => ("DISM WinSxS Size Analysis", "dism.exe", "/Online /Cleanup-Image /AnalyzeComponentStore", true),
            "defrag_analyze" => ($"Analyze Drive Fragmentation / TRIM ({cleanDrive})", "defrag.exe", $"{cleanDrive} /A", true),
            "defrag_optimize" => ($"Optimize & TRIM Drive ({cleanDrive})", "defrag.exe", $"{cleanDrive} /O", true),
            "flush_dns" => ("Flush DNS & Reset ARP/NetBIOS", "ipconfig.exe", "/flushdns", false),
            "net_diagnostics" => ("Network Adapter & DNS Summary", "ipconfig.exe", "/all", false),
            "wu_services" => ("Inspect Windows Update Services", "sc.exe", "query wuauserv", false),
            _ => throw new InvalidOperationException($"Unknown diagnostic tool: {toolId}")
        };

        var sw = Stopwatch.StartNew();
        if (spec.needsAdmin && !DiskToolsService.IsAdministrator())
        {
            // Try running directly first for commands that sometimes report gracefully, or inform clearly
            return new DiagnosticCommandResultDto(
                ToolId: toolId,
                Title: spec.title,
                ExitCode: 5,
                RequiresAdmin: true,
                Status: "RequiresAdmin",
                Seconds: 0,
                Output: $"'{spec.exe} {spec.args}' requires Windows Administrator privileges.\nUse 'Run Elevated in Terminal' to execute with UAC elevation, or relaunch Byte-Clean as Administrator."
            );
        }

        try
        {
            var psi = new ProcessStartInfo(spec.exe, spec.args)
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var proc = Process.Start(psi) ?? throw new InvalidOperationException($"Could not start {spec.exe}");
            string stdout = proc.StandardOutput.ReadToEnd();
            string stderr = proc.StandardError.ReadToEnd();
            proc.WaitForExit(120_000);
            sw.Stop();

            string combined = string.Join("\n", new[] { stdout.Trim(), stderr.Trim() }.Where(s => !string.IsNullOrEmpty(s)));
            if (string.IsNullOrWhiteSpace(combined)) combined = $"Completed with exit code {proc.ExitCode}.";

            return new DiagnosticCommandResultDto(
                ToolId: toolId,
                Title: spec.title,
                ExitCode: proc.ExitCode,
                RequiresAdmin: spec.needsAdmin,
                Status: proc.ExitCode == 0 ? "Healthy / Completed" : $"Exit Code {proc.ExitCode}",
                Seconds: Math.Round(sw.Elapsed.TotalSeconds, 2),
                Output: combined
            );
        }
        catch (Exception ex)
        {
            sw.Stop();
            return new DiagnosticCommandResultDto(
                ToolId: toolId,
                Title: spec.title,
                ExitCode: -1,
                RequiresAdmin: spec.needsAdmin,
                Status: "Error",
                Seconds: Math.Round(sw.Elapsed.TotalSeconds, 2),
                Output: ex.Message
            );
        }
    }

    private static bool IsServiceRunning(string serviceName)
    {
        try
        {
            var psi = new ProcessStartInfo("sc.exe", $"query {serviceName}")
            {
                RedirectStandardOutput = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var proc = Process.Start(psi);
            if (proc is null) return false;
            var outText = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit(1500);
            return outText.Contains("RUNNING", StringComparison.OrdinalIgnoreCase);
        }
        catch { return false; }
    }
}
