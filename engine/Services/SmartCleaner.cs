using System.Collections.Concurrent;
using System.Diagnostics;
using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public static class SmartCleaner
{
    private static readonly object CacheLock = new();
    private static SmartScanResultDto? _cachedScan;
    private static (long apps, long sys, long personal, DateTimeOffset at)? _cachedSysBreakdown;

    private sealed record ScanTarget(
        string Id,
        string CategoryId,
        string Name,
        string Path,
        string Safety,
        string Description,
        bool SelectedByDefault,
        string? FilePattern = null,
        bool NeedsAdmin = false
    );

    private static IReadOnlyCollection<string> GetSelfProtectedTempPrefixes()
    {
        var list = new List<string>();
        var userTemp = Path.GetTempPath().TrimEnd('\\');
        try
        {
            var baseDir = Path.GetFullPath(AppContext.BaseDirectory).TrimEnd('\\');
            if (baseDir.StartsWith(userTemp, StringComparison.OrdinalIgnoreCase))
            {
                // Climb to the top-level subfolder inside %TEMP% (e.g. %TEMP%\3NY5O75BZe...)
                var rel = baseDir.Substring(userTemp.Length).TrimStart('\\');
                var topFolder = rel.Split('\\', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
                if (!string.IsNullOrEmpty(topFolder))
                    list.Add(Path.Combine(userTemp, topFolder));
            }
            var netExtract = Path.Combine(userTemp, ".net", "ByteClean.Engine");
            list.Add(netExtract);
        }
        catch { }
        return list.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }

    public static SmartScanResultDto Scan(int startupHighImpactCount = 0)
    {
        var sw = Stopwatch.StartNew();
        var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var winDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        var userTemp = Path.GetTempPath().TrimEnd('\\');

        bool isAdmin = DiskToolsService.IsAdministrator();
        var protectedPrefixes = GetSelfProtectedTempPrefixes();

        var targets = new List<ScanTarget>
        {
            new("user-temp", "temp", "User Temp folder", userTemp, "Safe",
                "Temporary files created by user applications and installers.", true),
            new("win-temp", "temp", "Windows Temp", Path.Combine(winDir, "Temp"), "Safe",
                "System-wide temporary installer and service files.", true, null, true),
            new("crash-dumps", "temp", "User Crash Dumps", Path.Combine(localAppData, "CrashDumps"), "Safe",
                "Application crash memory dump files (.dmp).", true),
            new("win-minidump", "temp", "Windows Minidumps", Path.Combine(winDir, "Minidump"), "Safe",
                "Kernel BSOD minidump diagnostics.", true, null, true),
            new("d3d-cache", "temp", "DirectX Shader Cache", Path.Combine(localAppData, "D3DSCache"), "Safe",
                "Compiled Direct3D graphics shaders (rebuilt automatically).", true),
            new("thumb-cache", "temp", "Windows Thumbnail Cache",
                Path.Combine(localAppData, "Microsoft", "Windows", "Explorer"), "Safe",
                "Cached Explorer image/video thumbnails.", true, "thumbcache_*.db"),
            new("wer-queue", "temp", "Windows Error Reports",
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Microsoft", "Windows", "WER", "ReportQueue"),
                "Safe", "Queued Windows error report telemetry archives.", true, null, true),

            new("chrome-cache", "browser", "Google Chrome Cache",
                Path.Combine(localAppData, "Google", "Chrome", "User Data", "Default", "Cache", "Cache_Data"), "Safe",
                "Cached web images, scripts, and media files.", true),
            new("chrome-code-cache", "browser", "Chrome Code Cache",
                Path.Combine(localAppData, "Google", "Chrome", "User Data", "Default", "Code Cache"), "Safe",
                "Cached web scripts and compiled bytecode.", true),
            new("edge-cache", "browser", "Microsoft Edge Cache",
                Path.Combine(localAppData, "Microsoft", "Edge", "User Data", "Default", "Cache", "Cache_Data"), "Safe",
                "Cached web images, scripts, and media files.", true),
            new("edge-code-cache", "browser", "Edge Code Cache",
                Path.Combine(localAppData, "Microsoft", "Edge", "User Data", "Default", "Code Cache"), "Safe",
                "Cached web scripts and compiled bytecode.", true),
            new("brave-cache", "browser", "Brave Browser Cache",
                Path.Combine(localAppData, "BraveSoftware", "Brave-Browser", "User Data", "Default", "Cache", "Cache_Data"), "Safe",
                "Cached web images, scripts, and media files.", true),
            new("brave-code-cache", "browser", "Brave Code Cache",
                Path.Combine(localAppData, "BraveSoftware", "Brave-Browser", "User Data", "Default", "Code Cache"), "Safe",
                "Cached web scripts and compiled bytecode.", true),

            new("wu-download", "system", "Windows Update Downloads",
                Path.Combine(winDir, "SoftwareDistribution", "Download"), "Moderate",
                "Downloaded Windows Update payloads already installed or pending.", false, null, true),
            new("win-prefetch", "system", "Windows Prefetch",
                Path.Combine(winDir, "Prefetch"), "Moderate",
                "App launch pre-load hints; Windows rebuilds active entries.", false, null, true),
            new("win-logs", "system", "Windows CBS & Update Logs",
                Path.Combine(winDir, "Logs", "CBS"), "Moderate",
                "Component-Based Servicing diagnostic logs.", false, null, true),
            new("win-panther", "system", "Windows Setup & Upgrade Logs",
                Path.Combine(winDir, "Panther"), "Moderate",
                "Windows installation and feature-update log archives.", false, null, true),

            new("dev-npm-win", "devcache", "npm Cache (Local)",
                Path.Combine(localAppData, "npm-cache"), "Safe", "Downloaded npm tarballs.", true),
            new("dev-npm-home", "devcache", "npm _cacache",
                Path.Combine(userProfile, ".npm", "_cacache"), "Safe", "npm content cache.", true),
            new("dev-pip", "devcache", "pip Package Cache",
                Path.Combine(localAppData, "pip", "Cache"), "Safe", "Downloaded Python pip wheels.", true),
            new("dev-uv", "devcache", "uv Package Cache",
                Path.Combine(localAppData, "uv", "cache"), "Safe", "Python uv resolver/wheel cache.", true),
            new("dev-nuget", "devcache", "NuGet HTTP v3 Cache",
                Path.Combine(localAppData, "NuGet", "v3-cache"), "Safe", ".NET NuGet download cache.", true),
            new("dev-yarn", "devcache", "Yarn Cache",
                Path.Combine(localAppData, "Yarn", "Cache"), "Safe", "Yarn package download cache.", true),
            new("dev-pnpm", "devcache", "pnpm Store",
                Path.Combine(localAppData, "pnpm", "store"), "Moderate", "Global pnpm store (re-downloaded on install).", false)
        };

        var ffProfiles = Path.Combine(localAppData, "Mozilla", "Firefox", "Profiles");
        if (Directory.Exists(ffProfiles))
        {
            foreach (var prof in Directory.EnumerateDirectories(ffProfiles))
            {
                targets.Add(new ScanTarget(
                    $"ff-cache-{Path.GetFileName(prof)}",
                    "browser",
                    $"Firefox Cache ({Path.GetFileName(prof)})",
                    Path.Combine(prof, "cache2"),
                    "Safe",
                    "Cached web images, scripts, and media files.",
                    true));
            }
        }

        var foundItems = new ConcurrentBag<SmartCategoryItemDto>();
        Parallel.ForEach(targets, new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount }, t =>
        {
            if (t.FilePattern is not null)
            {
                if (!Directory.Exists(t.Path)) return;
                long bytes = 0, count = 0;
                try
                {
                    foreach (var f in new DirectoryInfo(t.Path).EnumerateFiles(t.FilePattern))
                    {
                        bytes += f.Length;
                        count++;
                    }
                }
                catch { }
                if (bytes > 0 || count > 0)
                {
                    foundItems.Add(new SmartCategoryItemDto(
                        t.Id, t.CategoryId, t.Name, Path.Combine(t.Path, t.FilePattern),
                        bytes, count, t.Safety, t.Description, t.SelectedByDefault));
                }
                return;
            }

            if (!Directory.Exists(t.Path)) return;
            var (b, c, listingDenied) = MeasureDirectory(t.Path, protectedPrefixes);
            bool reqAdmin = t.NeedsAdmin && !isAdmin;

            // Skip tiny 4-byte browser lock stubs when nothing meaningful is cached
            if (t.CategoryId == "browser" && b < 1024) return;

            if (b > 0 || c > 0 || (listingDenied && t.NeedsAdmin))
            {
                foundItems.Add(new SmartCategoryItemDto(
                    t.Id, t.CategoryId, t.Name, t.Path,
                    b, c, t.Safety,
                    listingDenied ? $"{t.Description} (Administrator elevation needed to inspect & clean)" : t.Description,
                    t.SelectedByDefault && !reqAdmin,
                    reqAdmin));
            }
        });

        var byCat = foundItems.GroupBy(i => i.CategoryId).ToDictionary(g => g.Key, g => g.ToList());
        List<SmartCategoryItemDto> GetCat(string id) => byCat.TryGetValue(id, out var l) ? l : new List<SmartCategoryItemDto>();

        var (rbBytes, rbItems) = RecycleBinHelper.QueryRecycleBin();
        var rbList = new List<SmartCategoryItemDto>();
        if (rbBytes > 0 || rbItems > 0)
        {
            rbList.Add(new SmartCategoryItemDto(
                Id: "recycle-bin-all",
                CategoryId: "recycle",
                Name: "Windows Recycle Bin",
                Path: "shell:RecycleBinFolder",
                Size: rbBytes,
                FileCount: rbItems,
                Safety: "Safe",
                Description: "Files you already deleted that are still consuming space.",
                SelectedByDefault: true
            ));
        }

        var categories = new List<SmartCategorySummaryDto>
        {
            BuildCategory("temp", "Temporary files", "System and app leftovers", "file", "Safe",
                "Leftover installer files, temp dumps, shader caches, and Explorer thumbnails.", GetCat("temp")),
            BuildCategory("browser", "Browser cache", "Cached images and website files", "globe", "Safe",
                "Temporary cached web media across Chrome, Edge, Brave, and Firefox.", GetCat("browser")),
            BuildCategory("recycle", "Recycle Bin", "Files you've already deleted", "trash", "Safe",
                "Soft-deleted files waiting in the Windows Recycle Bin.", rbList),
            BuildCategory("devcache", "Package & dev caches", "npm, pip, NuGet, uv, and Yarn caches", "terminal", "Safe",
                "Developer package download caches that tools automatically restore.", GetCat("devcache")),
            BuildCategory("system", "System & update caches", "Windows Update payloads, prefetch & logs", "shield", "Moderate",
                "OS-level caches and logs; review before cleaning (may require Administrator).", GetCat("system"))
        };

        long totalReclaimable = categories.Sum(c => c.Size);
        long totalFiles = categories.Sum(c => c.FileCount);

        int score = ComputeHealthScore(totalReclaimable, startupHighImpactCount);
        string label = score >= 85 ? "Good" : score >= 65 ? "Fair" : "Needs cleanup";
        sw.Stop();

        var result = new SmartScanResultDto(
            TotalReclaimableBytes: totalReclaimable,
            TotalItems: totalFiles,
            HealthScore: score,
            HealthLabel: label,
            ScannedAtIso: DateTimeOffset.Now.ToString("o"),
            Seconds: Math.Round(sw.Elapsed.TotalSeconds, 2),
            Categories: categories
        );

        lock (CacheLock) { _cachedScan = result; }
        return result;
    }

    public static CleanActionResultDto CleanSelected(IEnumerable<string> itemIds, bool useRecycleBin)
    {
        SmartScanResultDto? scan;
        lock (CacheLock) { scan = _cachedScan; }
        scan ??= Scan();
        var allItems = scan.Categories.SelectMany(c => c.Items).ToDictionary(i => i.Id, StringComparer.OrdinalIgnoreCase);

        bool isAdmin = DiskToolsService.IsAdministrator();
        var protectedPrefixes = GetSelfProtectedTempPrefixes();

        long freed = 0;
        int removed = 0;
        int failed = 0;
        int skippedInUse = 0;
        int accessDenied = 0;
        var needsAdminIds = new List<string>();
        var errors = new List<string>();
        var idList = itemIds.Distinct(StringComparer.OrdinalIgnoreCase).ToList();

        foreach (var id in idList)
        {
            if (!allItems.TryGetValue(id, out var item)) continue;

            if (item.Id == "recycle-bin-all")
            {
                if (RecycleBinHelper.EmptyRecycleBin())
                {
                    freed += item.Size;
                    removed += (int)Math.Max(1, item.FileCount);
                }
                else if (item.Size > 0)
                {
                    failed++;
                    errors.Add("Recycle Bin could not be emptied (some items may be in use).");
                }
                continue;
            }

            if (item.Path.Contains('*'))
            {
                var dir = Path.GetDirectoryName(item.Path);
                var pattern = Path.GetFileName(item.Path);
                if (dir is not null && Directory.Exists(dir))
                {
                    var res = RecycleBinHelper.CleanDirectoryTree(dir, useRecycleBin: false, filePattern: pattern, excludePrefixes: protectedPrefixes);
                    freed += res.FreedBytes;
                    removed += res.RemovedCount;
                    failed += res.FailedCount;
                    skippedInUse += res.SkippedInUseCount;
                    accessDenied += res.AccessDeniedCount;
                    errors.AddRange(res.Errors);
                }
                continue;
            }

            if (Directory.Exists(item.Path))
            {
                bool recycleTemp = useRecycleBin && item.CategoryId == "devcache";
                var res = RecycleBinHelper.CleanDirectoryTree(item.Path, useRecycleBin: recycleTemp, excludePrefixes: protectedPrefixes);
                freed += res.FreedBytes;
                removed += res.RemovedCount;
                failed += res.FailedCount;
                skippedInUse += res.SkippedInUseCount;
                accessDenied += res.AccessDeniedCount;
                errors.AddRange(res.Errors);

                if ((res.AccessDeniedCount > 0 || item.RequiresAdmin) && !isAdmin)
                {
                    needsAdminIds.Add(item.Id);
                }
            }
            else if (File.Exists(item.Path))
            {
                var res = RecycleBinHelper.DeletePaths(new[] { item.Path }, useRecycleBin);
                freed += res.FreedBytes;
                removed += res.RemovedCount;
                failed += res.FailedCount;
                skippedInUse += res.SkippedInUseCount;
                accessDenied += res.AccessDeniedCount;
                errors.AddRange(res.Errors);
            }
        }

        lock (CacheLock) { _cachedScan = null; }
        return new CleanActionResultDto(freed, removed, failed, useRecycleBin, errors, skippedInUse, accessDenied,
            needsAdminIds.Distinct(StringComparer.OrdinalIgnoreCase).ToList());
    }

    public static List<DriveOverviewDto> GetDrivesOverview()
    {
        var list = new List<DriveOverviewDto>();
        var sysDrive = Path.GetPathRoot(Environment.SystemDirectory)?.TrimEnd('\\') ?? "C:";

        foreach (var d in DriveInfo.GetDrives())
        {
            try
            {
                if (!d.IsReady || (d.DriveType != DriveType.Fixed && d.DriveType != DriveType.Removable))
                    continue;

                long total = d.TotalSize;
                long free = d.AvailableFreeSpace;
                long used = Math.Max(0, total - free);
                bool isSys = d.Name.StartsWith(sysDrive, StringComparison.OrdinalIgnoreCase);

                long apps = 0, sys = 0, personal = 0, other = 0;
                if (isSys && used > 0)
                {
                    var cached = _cachedSysBreakdown;
                    if (cached.HasValue && (DateTimeOffset.UtcNow - cached.Value.at).TotalSeconds < 60)
                    {
                        apps = cached.Value.apps;
                        sys = cached.Value.sys;
                        personal = cached.Value.personal;
                    }
                    else
                    {
                        long pf = 0, pf86 = 0, win = 0, usr = 0;
                        Parallel.Invoke(
                            () => pf = QuickFolderBytes(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), 1),
                            () => pf86 = QuickFolderBytes(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), 1),
                            () => win = QuickFolderBytes(Environment.GetFolderPath(Environment.SpecialFolder.Windows), 0),
                            () => usr = QuickFolderBytes(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), 1)
                        );
                        apps = Math.Min(used, pf + pf86);
                        sys = Math.Min(Math.Max(0, used - apps), win);
                        personal = Math.Min(Math.Max(0, used - apps - sys), usr);
                        _cachedSysBreakdown = (apps, sys, personal, DateTimeOffset.UtcNow);
                    }
                    other = Math.Max(0, used - apps - sys - personal);
                }
                else
                {
                    personal = (long)(used * 0.65);
                    other = Math.Max(0, used - personal);
                }

                list.Add(new DriveOverviewDto(
                    Name: d.Name.TrimEnd('\\'),
                    Label: string.IsNullOrWhiteSpace(d.VolumeLabel) ? (isSys ? "Windows" : "Local Disk") : d.VolumeLabel,
                    Format: d.DriveFormat,
                    DriveType: d.DriveType.ToString(),
                    TotalBytes: total,
                    FreeBytes: free,
                    UsedBytes: used,
                    AppsBytes: apps,
                    SystemBytes: sys,
                    PersonalBytes: personal,
                    OtherBytes: other,
                    IsSystemDrive: isSys
                ));
            }
            catch
            {
                // Ignore inaccessible drives
            }
        }
        return list;
    }

    private static long QuickFolderBytes(string folderPath, int maxDepth)
    {
        if (string.IsNullOrEmpty(folderPath) || !Directory.Exists(folderPath)) return 0;
        long total = 0;
        int count = 0;
        try
        {
            var opts = new EnumerationOptions
            {
                IgnoreInaccessible = true,
                RecurseSubdirectories = true,
                MaxRecursionDepth = Math.Max(1, maxDepth),
                AttributesToSkip = FileAttributes.ReparsePoint
            };
            foreach (var f in new DirectoryInfo(folderPath).EnumerateFiles("*", opts))
            {
                total += f.Length;
                if (++count >= 8000) break;
            }
        }
        catch { }
        return total;
    }

    private static SmartCategorySummaryDto BuildCategory(
        string id, string name, string subtitle, string iconKey, string safety, string description, List<SmartCategoryItemDto> items)
    {
        return new SmartCategorySummaryDto(
            Id: id,
            Name: name,
            Subtitle: subtitle,
            IconKey: iconKey,
            Size: items.Sum(i => i.Size),
            FileCount: items.Sum(i => i.FileCount),
            Safety: safety,
            Description: description,
            Items: items.OrderByDescending(i => i.Size).ToList()
        );
    }

    private static (long bytes, long count, bool listingDenied) MeasureDirectory(string path, IReadOnlyCollection<string>? excludePrefixes = null)
    {
        long bytes = 0;
        long count = 0;
        bool listingDenied = false;
        try
        {
            // Probe top-level access to detect folders blocked without Admin (e.g. C:\Windows\Prefetch, C:\Windows\Temp)
            try
            {
                using var probe = Directory.EnumerateFileSystemEntries(path).GetEnumerator();
                probe.MoveNext();
            }
            catch (UnauthorizedAccessException)
            {
                listingDenied = true;
            }

            var opts = new EnumerationOptions
            {
                RecurseSubdirectories = true,
                IgnoreInaccessible = true,
                AttributesToSkip = FileAttributes.ReparsePoint
            };
            foreach (var f in new DirectoryInfo(path).EnumerateFiles("*", opts))
            {
                if (excludePrefixes is not null && excludePrefixes.Any(p => f.FullName.StartsWith(p, StringComparison.OrdinalIgnoreCase)))
                    continue;
                bytes += f.Length;
                count++;
            }
        }
        catch (UnauthorizedAccessException)
        {
            listingDenied = true;
        }
        catch { }
        return (bytes, count, listingDenied);
    }

    private static int ComputeHealthScore(long reclaimableBytes, int startupHighImpact)
    {
        int score = 100;
        // Deduct up to 22 points for reclaimable junk
        double gb = reclaimableBytes / (1024.0 * 1024.0 * 1024.0);
        score -= (int)Math.Min(22, Math.Round(gb * 2.0));

        // Deduct up to 15 points for low system drive free space
        try
        {
            var sysRoot = Path.GetPathRoot(Environment.SystemDirectory) ?? "C:\\";
            var di = new DriveInfo(sysRoot);
            if (di.IsReady && di.TotalSize > 0)
            {
                double freePct = (double)di.AvailableFreeSpace / di.TotalSize * 100.0;
                if (freePct < 10) score -= 18;
                else if (freePct < 20) score -= 9;
                else if (freePct < 30) score -= 3;
            }
        }
        catch { }

        // Deduct up to 10 points for high-impact startup apps
        score -= Math.Min(10, startupHighImpact * 2);

        return Math.Clamp(score, 20, 100);
    }
}
