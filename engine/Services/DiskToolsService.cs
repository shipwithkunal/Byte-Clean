using System.Diagnostics;
using System.Management;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text.RegularExpressions;
using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public static class DiskToolsService
{
    public static List<PhysicalDiskDto> GetPhysicalDisks()
    {
        var disks = new List<PhysicalDiskDto>();
        // Primary: MSFT_PhysicalDisk gives accurate NVMe/SSD MediaType & HealthStatus
        try
        {
            using var searcher = new ManagementObjectSearcher(@"\\.\root\Microsoft\Windows\Storage",
                "SELECT DeviceId, FriendlyName, MediaType, BusType, SerialNumber, Size, HealthStatus, OperationalStatus, FirmwareVersion FROM MSFT_PhysicalDisk");
            foreach (ManagementObject obj in searcher.Get())
            {
                int media = Convert.ToInt32(obj["MediaType"] ?? 0);
                string mediaStr = media switch
                {
                    3 => "HDD",
                    4 => "SSD",
                    5 => "SCM",
                    _ => "Unspecified"
                };
                int bus = Convert.ToInt32(obj["BusType"] ?? 0);
                string busStr = bus switch
                {
                    17 => "NVMe",
                    11 => "SATA",
                    7 => "USB",
                    3 => "ATA",
                    10 => "SAS",
                    8 => "RAID",
                    _ => $"Bus-{bus}"
                };
                int health = Convert.ToInt32(obj["HealthStatus"] ?? 0);
                string healthStr = health switch
                {
                    0 => "Healthy",
                    1 => "Warning",
                    2 => "Unhealthy",
                    _ => "Unknown"
                };
                var opArr = obj["OperationalStatus"] as ushort[];
                string opStr = opArr is { Length: > 0 } && opArr[0] == 2 ? "OK" : "Degraded/Other";

                disks.Add(new PhysicalDiskDto(
                    DeviceId: obj["DeviceId"]?.ToString() ?? "0",
                    Model: obj["FriendlyName"]?.ToString()?.Trim() ?? "Physical Disk",
                    MediaType: bus == 17 ? "NVMe SSD" : mediaStr,
                    InterfaceType: busStr,
                    SerialNumber: obj["SerialNumber"]?.ToString()?.Trim() ?? "",
                    SizeBytes: Convert.ToInt64(obj["Size"] ?? 0L),
                    HealthStatus: healthStr,
                    OperationalStatus: opStr,
                    FirmwareVersion: obj["FirmwareVersion"]?.ToString()?.Trim() ?? "",
                    TemperatureCelsius: null,
                    WearLevelPercent: null
                ));
            }
        }
        catch
        {
            // Fallback to Win32_DiskDrive
            try
            {
                using var searcher = new ManagementObjectSearcher("SELECT Index, Model, MediaType, InterfaceType, SerialNumber, Size, Status, FirmwareRevision FROM Win32_DiskDrive");
                foreach (ManagementObject obj in searcher.Get())
                {
                    disks.Add(new PhysicalDiskDto(
                        DeviceId: obj["Index"]?.ToString() ?? "0",
                        Model: obj["Model"]?.ToString()?.Trim() ?? "Disk Drive",
                        MediaType: obj["MediaType"]?.ToString()?.Trim() ?? "Fixed Disk",
                        InterfaceType: obj["InterfaceType"]?.ToString()?.Trim() ?? "SATA",
                        SerialNumber: obj["SerialNumber"]?.ToString()?.Trim() ?? "",
                        SizeBytes: Convert.ToInt64(obj["Size"] ?? 0L),
                        HealthStatus: (obj["Status"]?.ToString() == "OK") ? "Healthy" : (obj["Status"]?.ToString() ?? "Unknown"),
                        OperationalStatus: obj["Status"]?.ToString() ?? "OK",
                        FirmwareVersion: obj["FirmwareRevision"]?.ToString()?.Trim() ?? "",
                        TemperatureCelsius: null,
                        WearLevelPercent: null
                    ));
                }
            }
            catch { }
        }

        // Try reading SMART reliability counters (Temperature & Wear) if available
        try
        {
            using var rel = new ManagementObjectSearcher(@"\\.\root\Microsoft\Windows\Storage",
                "SELECT DeviceId, Temperature, Wear FROM MSFT_StorageReliabilityCounter");
            foreach (ManagementObject r in rel.Get())
            {
                var id = r["DeviceId"]?.ToString();
                var idx = disks.FindIndex(d => d.DeviceId == id);
                if (idx >= 0)
                {
                    int? temp = r["Temperature"] is not null ? Convert.ToInt32(r["Temperature"]) : null;
                    int? wear = r["Wear"] is not null ? Convert.ToInt32(r["Wear"]) : null;
                    var old = disks[idx];
                    disks[idx] = old with { TemperatureCelsius = temp, WearLevelPercent = wear };
                }
            }
        }
        catch { }

        return disks;
    }

    private static readonly Lazy<(string Hostname, string OsCaption, string OsBuild, bool IsAdmin)> CachedHostInfo =
        new(() =>
        {
            string osCaption = $"Windows {Environment.OSVersion.Version.Major}";
            string osBuild = Environment.OSVersion.Version.Build.ToString();
            try
            {
                using var s = new ManagementObjectSearcher("SELECT Caption, BuildNumber FROM Win32_OperatingSystem");
                foreach (ManagementObject o in s.Get())
                {
                    osCaption = o["Caption"]?.ToString()?.Trim() ?? osCaption;
                    osBuild = o["BuildNumber"]?.ToString()?.Trim() ?? osBuild;
                    break;
                }
            }
            catch { }
            return (Environment.MachineName, osCaption, osBuild, IsAdministrator());
        });

    public static (string Hostname, string OsCaption, string OsBuild, bool IsAdmin) GetHostInfo() => CachedHostInfo.Value;

    public static SystemFootprintDto GetSystemFootprint()
    {
        var mem = new RecycleBinHelper.MEMORYSTATUSEX
        {
            dwLength = (uint)System.Runtime.InteropServices.Marshal.SizeOf<RecycleBinHelper.MEMORYSTATUSEX>()
        };
        RecycleBinHelper.GlobalMemoryStatusEx(ref mem);

        var sysDrive = Path.GetPathRoot(Environment.SystemDirectory) ?? "C:\\";
        var winDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        long pagefile = 0, hiberfil = 0, wuCache = 0, winSxs = 0, rbBytes = 0, rbItems = 0, vssUsed = 0, vssMax = 0;

        Parallel.Invoke(
            () => pagefile = SafeFileSize(Path.Combine(sysDrive, "pagefile.sys")),
            () => hiberfil = SafeFileSize(Path.Combine(sysDrive, "hiberfil.sys")),
            () => wuCache = QuickDirSize(Path.Combine(winDir, "SoftwareDistribution", "Download")),
            () => winSxs = QuickDirSizeShallowEstimate(Path.Combine(winDir, "WinSxS"), maxFiles: 6000),
            () => (rbBytes, rbItems) = RecycleBinHelper.QueryRecycleBin(),
            () => (vssUsed, vssMax) = QueryVssStorage()
        );

        var host = GetHostInfo();

        return new SystemFootprintDto(
            TotalRamBytes: (long)mem.ullTotalPhys,
            AvailableRamBytes: (long)mem.ullAvailPhys,
            PagefileBytes: pagefile,
            HibernationFileBytes: hiberfil,
            HibernationEnabled: hiberfil > 0,
            WindowsUpdateCacheBytes: wuCache,
            WinSxSBytes: winSxs,
            RecycleBinBytes: rbBytes,
            RecycleBinItems: rbItems,
            VssShadowStorageUsedBytes: vssUsed,
            VssShadowStorageMaxBytes: vssMax,
            Hostname: host.Hostname,
            OsCaption: host.OsCaption,
            OsBuild: host.OsBuild,
            IsAdmin: host.IsAdmin
        );
    }

    public static List<ProcessMemoryDto> GetTopProcesses(int count = 20)
    {
        var list = new List<ProcessMemoryDto>();
        foreach (var p in Process.GetProcesses())
        {
            try
            {
                string? exe = null;
                try { exe = p.MainModule?.FileName; } catch { }
                list.Add(new ProcessMemoryDto(p.Id, p.ProcessName, p.WorkingSet64, p.PrivateMemorySize64, exe));
            }
            catch { }
            finally { p.Dispose(); }
        }
        return list.OrderByDescending(x => x.WorkingSetBytes).Take(count).ToList();
    }

    public static List<LargeOrStaleFileDto> FindLargeOrStaleFiles(
        DiskTree tree, int startId, long minSizeBytes, int minAgeDays, int maxResults = 200)
    {
        var nowUtc = DateTime.UtcNow;
        var results = new List<LargeOrStaleFileDto>();

        foreach (var id in tree.Descendants(startId))
        {
            var n = tree.Nodes[id];
            if (n.Kind != NodeKind.File || n.Size < minSizeBytes) continue;

            var modUtc = new DateTime(n.LastWriteUtcTicks, DateTimeKind.Utc);
            int ageDays = Math.Max(0, (int)(nowUtc - modUtc).TotalDays);
            if (ageDays < minAgeDays) continue;

            results.Add(new LargeOrStaleFileDto(
                Id: id,
                Name: n.Name,
                Path: tree.GetFullPath(id),
                Category: FileCategorizer.FromName(n.Name),
                Size: n.Size,
                LastModifiedUnixMs: new DateTimeOffset(modUtc).ToUnixTimeMilliseconds(),
                AgeDays: ageDays
            ));
        }

        return results.OrderByDescending(r => r.Size).Take(maxResults).ToList();
    }

    public static List<EmptyDirOrShortcutDto> FindEmptyDirsAndBrokenShortcuts(string rootPath, int maxResults = 300)
    {
        var results = new List<EmptyDirOrShortcutDto>();
        if (!Directory.Exists(rootPath)) return results;

        var stack = new Stack<string>();
        stack.Push(Path.GetFullPath(rootPath));

        while (stack.Count > 0 && results.Count < maxResults)
        {
            var dir = stack.Pop();
            if (RecycleBinHelper.IsCriticalSystemPath(dir) && !string.Equals(dir, Path.GetFullPath(rootPath), StringComparison.OrdinalIgnoreCase))
                continue;

            try
            {
                var info = new DirectoryInfo(dir);
                if ((info.Attributes & FileAttributes.ReparsePoint) != 0) continue;

                var entries = info.GetFileSystemInfos();
                if (entries.Length == 0 && !string.Equals(dir, Path.GetFullPath(rootPath), StringComparison.OrdinalIgnoreCase))
                {
                    results.Add(new EmptyDirOrShortcutDto("EmptyFolder", dir, "", "Directory has 0 files and 0 subfolders"));
                    continue;
                }

                foreach (var entry in entries)
                {
                    if (results.Count >= maxResults) break;
                    if (entry is DirectoryInfo sub)
                    {
                        stack.Push(sub.FullName);
                    }
                    else if (entry is FileInfo fi && string.Equals(fi.Extension, ".lnk", StringComparison.OrdinalIgnoreCase))
                    {
                        var target = TryResolveShortcutTarget(fi.FullName);
                        if (!string.IsNullOrEmpty(target) && !File.Exists(target) && !Directory.Exists(target))
                        {
                            results.Add(new EmptyDirOrShortcutDto("BrokenShortcut", fi.FullName, target, "Shortcut target no longer exists"));
                        }
                    }
                }
            }
            catch { }
        }
        return results;
    }

    public static CleanActionResultDto ShredFiles(IEnumerable<string> paths, int passes = 2)
    {
        passes = Math.Clamp(passes, 1, 3);
        long freed = 0;
        int removed = 0;
        int failed = 0;
        var errors = new List<string>();

        foreach (var raw in paths.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(raw) || !File.Exists(raw)) continue;
            var full = Path.GetFullPath(raw);
            if (RecycleBinHelper.IsCriticalSystemPath(full))
            {
                failed++;
                errors.Add($"Blocked shredding protected path: {full}");
                continue;
            }

            try
            {
                File.SetAttributes(full, FileAttributes.Normal);
                long length = new FileInfo(full).Length;
                byte[] buffer = new byte[65536];

                using (var fs = new FileStream(full, FileMode.Open, FileAccess.Write, FileShare.None))
                {
                    for (int pass = 0; pass < passes; pass++)
                    {
                        fs.Position = 0;
                        long remaining = length;
                        while (remaining > 0)
                        {
                            int chunk = (int)Math.Min(buffer.Length, remaining);
                            if (pass == passes - 1)
                                Array.Clear(buffer, 0, chunk);
                            else
                                RandomNumberGenerator.Fill(buffer.AsSpan(0, chunk));
                            fs.Write(buffer, 0, chunk);
                            remaining -= chunk;
                        }
                        fs.Flush(flushToDisk: true);
                    }
                }

                // Obfuscate filename before unlink
                var dir = Path.GetDirectoryName(full) ?? ".";
                var tempName = Path.Combine(dir, $"_shred_{Guid.NewGuid():N}.tmp");
                File.Move(full, tempName);
                File.Delete(tempName);

                freed += length;
                removed++;
            }
            catch (Exception ex)
            {
                failed++;
                errors.Add($"{full}: {ex.Message}");
            }
        }

        return new CleanActionResultDto(freed, removed, failed, false, errors);
    }

    public static bool IsAdministrator()
    {
        try
        {
            using var identity = WindowsIdentity.GetCurrent();
            var principal = new WindowsPrincipal(identity);
            return principal.IsInRole(WindowsBuiltInRole.Administrator);
        }
        catch { return false; }
    }

    private static long SafeFileSize(string path)
    {
        try
        {
            if (File.Exists(path)) return new FileInfo(path).Length;
        }
        catch { }
        return 0;
    }

    private static long QuickDirSize(string path)
    {
        if (!Directory.Exists(path)) return 0;
        long sum = 0;
        try
        {
            foreach (var f in new DirectoryInfo(path).EnumerateFiles("*", new System.IO.EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true }))
                sum += f.Length;
        }
        catch { }
        return sum;
    }

    private static long QuickDirSizeShallowEstimate(string path, int maxFiles)
    {
        if (!Directory.Exists(path)) return 0;
        long sum = 0;
        int count = 0;
        try
        {
            foreach (var f in new DirectoryInfo(path).EnumerateFiles("*", new System.IO.EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true }))
            {
                sum += f.Length;
                if (++count >= maxFiles) break;
            }
        }
        catch { }
        return sum;
    }

    private static (long used, long max) QueryVssStorage()
    {
        try
        {
            var psi = new ProcessStartInfo("vssadmin", "list shadowstorage")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            using var proc = Process.Start(psi);
            if (proc is null) return (0, 0);
            var text = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit(2000);
            var usedMatch = Regex.Match(text, @"Used Shadow Copy Storage space:\s+([\d.,]+)\s*(B|KB|MB|GB|TB)", RegexOptions.IgnoreCase);
            var maxMatch = Regex.Match(text, @"Maximum Shadow Copy Storage space:\s+([\d.,]+)\s*(B|KB|MB|GB|TB)", RegexOptions.IgnoreCase);
            return (ParseSizeMatch(usedMatch), ParseSizeMatch(maxMatch));
        }
        catch { return (0, 0); }
    }

    private static long ParseSizeMatch(Match m)
    {
        if (!m.Success) return 0;
        if (!double.TryParse(m.Groups[1].Value.Replace(",", ""), out double num)) return 0;
        return m.Groups[2].Value.ToUpperInvariant() switch
        {
            "KB" => (long)(num * 1024),
            "MB" => (long)(num * 1024 * 1024),
            "GB" => (long)(num * 1024 * 1024 * 1024),
            "TB" => (long)(num * 1024L * 1024 * 1024 * 1024),
            _ => (long)num
        };
    }

    private static string TryResolveShortcutTarget(string lnkPath)
    {
        try
        {
            var shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType is null) return string.Empty;
            dynamic? shell = Activator.CreateInstance(shellType);
            if (shell is null) return string.Empty;
            dynamic shortcut = shell.CreateShortcut(lnkPath);
            string target = shortcut.TargetPath ?? string.Empty;
            return target;
        }
        catch { return string.Empty; }
    }
}
