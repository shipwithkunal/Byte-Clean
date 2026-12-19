using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using ByteClean.Engine.Models;
using ByteClean.Engine.Services;

namespace ByteClean.Engine;

public static class Program
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false
    };

    private static readonly ReaderWriterLockSlim TreeLock = new();
    private static DiskTree? _activeTree;
    private static CancellationTokenSource? _scanCts;
    private static readonly object WriteLock = new();

    public static async Task<int> Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--server")
        {
            await RunServerAsync();
            return 0;
        }

        return RunCli(args);
    }

    private static async Task RunServerAsync()
    {
        var utf8NoBom = new System.Text.UTF8Encoding(encoderShouldEmitUTF8Identifier: false);
        Console.InputEncoding = utf8NoBom;
        Console.OutputEncoding = utf8NoBom;

        Emit(new { @event = "ready", version = "1.0.0", author = "Kunal Turkar" });

        while (true)
        {
            var line = await Console.In.ReadLineAsync();
            if (line is null) break;
            line = line.TrimStart('\uFEFF').Trim();
            if (string.IsNullOrWhiteSpace(line)) continue;

            JsonNode? req;
            try
            {
                req = JsonNode.Parse(line);
            }
            catch (Exception ex)
            {
                Emit(new { id = (string?)null, error = $"Invalid JSON: {ex.Message}" });
                continue;
            }

            var id = req?["id"]?.ToString();
            var method = req?["method"]?.GetValue<string>() ?? "";
            var p = req?["params"] as JsonObject ?? new JsonObject();

            if (method == "cancel_scan")
            {
                _scanCts?.Cancel();
                EmitResponse(id, new { cancelled = true });
                continue;
            }

            if (method == "scan")
            {
                _ = Task.Run(() => HandleScan(id, p));
                continue;
            }

            _ = Task.Run(() => DispatchRequest(id, method, p));
        }
    }

    private static void HandleScan(string? id, JsonObject p)
    {
        _scanCts?.Cancel();
        var cts = new CancellationTokenSource();
        _scanCts = cts;

        try
        {
            var path = p["path"]?.GetValue<string>() ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            bool useCompressed = p["useCompressedSize"]?.GetValue<bool>() ?? true;
            var excludes = p["excludePaths"]?.AsArray()
                .Select(x => x?.GetValue<string>() ?? "")
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .ToArray();

            var progress = new ScanProgressState();
            var (tree, summary) = DiskScanner.Scan(
                path,
                new ScanOptions(true, useCompressed, excludes),
                progress,
                cts.Token,
                (files, bytes, current, sec) =>
                {
                    Emit(new
                    {
                        @event = "scan_progress",
                        files,
                        bytes,
                        current,
                        seconds = Math.Round(sec, 2)
                    });
                });

            TreeLock.EnterWriteLock();
            try
            {
                _activeTree = tree;
            }
            finally
            {
                TreeLock.ExitWriteLock();
            }

            EmitResponse(id, summary);
        }
        catch (OperationCanceledException)
        {
            EmitError(id, "Scan cancelled");
        }
        catch (Exception ex)
        {
            EmitError(id, ex.Message);
        }
    }

    private static void DispatchRequest(string? id, string method, JsonObject p)
    {
        try
        {
            object? result = method switch
            {
                "overview" => GetOverviewData(),
                "drives" => SmartCleaner.GetDrivesOverview(),
                "smart_scan" => GetSmartScanWithStartup(),
                "smart_clean" => SmartCleaner.CleanSelected(
                    ReadStringArray(p["itemIds"]),
                    p["useRecycleBin"]?.GetValue<bool>() ?? true),
                "list_dir" => HandleListDir(p["nodeId"]?.GetValue<int>() ?? 0),
                "treemap" => HandleTreemap(
                    p["nodeId"]?.GetValue<int>() ?? 0,
                    p["width"]?.GetValue<double>() ?? 900,
                    p["height"]?.GetValue<double>() ?? 520),
                "dev_junk" => HandleDevJunk(p["nodeId"]?.GetValue<int>() ?? 0),
                "duplicates" => HandleDuplicates(
                    p["nodeId"]?.GetValue<int>() ?? 0,
                    p["minSize"]?.GetValue<long>() ?? 1_000_000),
                "large_files" => HandleLargeFiles(
                    p["nodeId"]?.GetValue<int>() ?? 0,
                    p["minSize"]?.GetValue<long>() ?? 50 * 1024 * 1024,
                    p["minAgeDays"]?.GetValue<int>() ?? 0),
                "trash_nodes" => HandleTrashNodes(
                    ReadIntArray(p["nodeIds"]),
                    p["useRecycleBin"]?.GetValue<bool>() ?? true),
                "trash_paths" => RecycleBinHelper.DeletePaths(
                    ReadStringArray(p["paths"]),
                    p["useRecycleBin"]?.GetValue<bool>() ?? true),
                "startup_list" => StartupManager.ListEntries(),
                "startup_toggle" => new
                {
                    ok = StartupManager.SetEnabled(
                        p["entryId"]?.GetValue<string>() ?? "",
                        p["enabled"]?.GetValue<bool>() ?? true)
                },
                "privacy_scan" => PrivacyCleaner.Scan(),
                "privacy_clean" => PrivacyCleaner.Clean(ReadStringArray(p["ids"])),
                "apps_list" => AppUninstaller.ListApps(p["includeSystem"]?.GetValue<bool>() ?? false),
                "apps_uninstall" => HandleAppUninstall(p["appId"]?.GetValue<string>() ?? ""),
                "apps_leftovers" => AppUninstaller.FindOrphanAppFolders(),
                "disk_health" => DiskToolsService.GetPhysicalDisks(),
                "system_footprint" => DiskToolsService.GetSystemFootprint(),
                "top_processes" => DiskToolsService.GetTopProcesses(p["count"]?.GetValue<int>() ?? 20),
                "empty_and_shortcuts" => DiskToolsService.FindEmptyDirsAndBrokenShortcuts(
                    p["path"]?.GetValue<string>() ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
                "shred_files" => DiskToolsService.ShredFiles(
                    ReadStringArray(p["paths"]),
                    p["passes"]?.GetValue<int>() ?? 2),
                "empty_recycle_bin" => new { ok = RecycleBinHelper.EmptyRecycleBin() },
                "boost_status" => PcBoostService.GetStatus(),
                "boost_run" => PcBoostService.RunBoost(
                    ReadIntArray(p["pidsToStop"]),
                    p["trimRam"]?.GetValue<bool>() ?? true,
                    p["cleanTemp"]?.GetValue<bool>() ?? true,
                    p["flushDns"]?.GetValue<bool>() ?? true,
                    p["powerPlan"]?.GetValue<string>()),
                "disk_benchmark" => DiskRepairService.BenchmarkDrive(
                    p["drive"]?.GetValue<string>() ?? "C:\\",
                    p["sizeMb"]?.GetValue<int>() ?? 64),
                "troubleshoot_health" => DiskRepairService.CheckTroubleshootHealth(),
                "run_diagnostic" => DiskRepairService.RunDiagnostic(
                    p["toolId"]?.GetValue<string>() ?? "",
                    p["drive"]?.GetValue<string>() ?? "C:"),
                "open_path" => HandleOpenPath(p["path"]?.GetValue<string>() ?? "", revealOnly: false),
                "reveal_path" => HandleOpenPath(p["path"]?.GetValue<string>() ?? "", revealOnly: true),
                "ping" => new { ok = true, isAdmin = DiskToolsService.IsAdministrator() },
                _ => throw new InvalidOperationException($"Unknown method: {method}")
            };

            EmitResponse(id, result);
        }
        catch (Exception ex)
        {
            EmitError(id, ex.Message);
        }
    }

    private static object GetOverviewData()
    {
        List<StartupEntryDto> startup = new();
        SmartScanResultDto? smart = null;
        List<DriveOverviewDto> drives = new();
        (string Hostname, string OsCaption, string OsBuild, bool IsAdmin) host = default;
        PcBoostStatusDto? boost = null;

        Parallel.Invoke(
            () => startup = StartupManager.ListEntries(),
            () => drives = SmartCleaner.GetDrivesOverview(),
            () => host = DiskToolsService.GetHostInfo(),
            () => boost = PcBoostService.GetStatus()
        );

        int highImpact = startup.Count(s => s.Enabled && s.Impact == "High");
        smart = SmartCleaner.Scan(highImpact);

        var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var places = new[]
        {
            new { id = "home", name = "User Home", path = userProfile },
            new { id = "downloads", name = "Downloads", path = Path.Combine(userProfile, "Downloads") },
            new { id = "desktop", name = "Desktop", path = Environment.GetFolderPath(Environment.SpecialFolder.Desktop) },
            new { id = "documents", name = "Documents", path = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments) }
        }.Where(p => Directory.Exists(p.path)).ToList();

        return new
        {
            smart,
            drives,
            places,
            boost,
            startupHighImpact = highImpact,
            startupTotal = startup.Count,
            hostname = host.Hostname,
            osCaption = host.OsCaption,
            osBuild = host.OsBuild,
            isAdmin = host.IsAdmin
        };
    }

    private static SmartScanResultDto GetSmartScanWithStartup()
    {
        int high = StartupManager.ListEntries().Count(s => s.Enabled && s.Impact == "High");
        return SmartCleaner.Scan(high);
    }

    private static FolderViewDto HandleListDir(int nodeId)
    {
        TreeLock.EnterReadLock();
        try
        {
            var tree = RequireTree();
            if (nodeId < 0 || nodeId >= tree.Nodes.Count) nodeId = 0;
            var node = tree.Nodes[nodeId];

            var breadcrumbs = new List<BreadcrumbDto>();
            int? cur = nodeId;
            while (cur.HasValue)
            {
                var n = tree.Nodes[cur.Value];
                breadcrumbs.Add(new BreadcrumbDto(n.Id, n.ParentId is null ? tree.RootPath : n.Name, tree.GetFullPath(n.Id)));
                cur = n.ParentId;
            }
            breadcrumbs.Reverse();

            var children = node.Children
                .Select(cid =>
                {
                    var c = tree.Nodes[cid];
                    return new NodeChildDto(
                        Id: c.Id,
                        Name: c.Name,
                        Path: tree.GetFullPath(c.Id),
                        Kind: c.Kind,
                        Category: FileCategorizer.Of(tree, c.Id),
                        Size: c.Size,
                        FileCount: c.FileCount,
                        Unreadable: c.Unreadable,
                        HasChildren: c.Children.Count > 0,
                        LastModifiedUnixMs: new DateTimeOffset(DateTime.SpecifyKind(new DateTime(c.LastWriteUtcTicks), DateTimeKind.Utc)).ToUnixTimeMilliseconds()
                    );
                })
                .ToList();

            return new FolderViewDto(
                Id: node.Id,
                Name: node.ParentId is null ? tree.RootPath : node.Name,
                Path: tree.GetFullPath(nodeId),
                Size: node.Size,
                FileCount: node.FileCount,
                Breadcrumbs: breadcrumbs,
                Children: children,
                Categories: FileCategorizer.ComputeTotals(tree, nodeId)
            );
        }
        finally
        {
            TreeLock.ExitReadLock();
        }
    }

    private static List<TreemapTileDto> HandleTreemap(int nodeId, double width, double height)
    {
        TreeLock.EnterReadLock();
        try
        {
            var tree = RequireTree();
            if (nodeId < 0 || nodeId >= tree.Nodes.Count) nodeId = 0;
            return TreemapLayout.ComputeLayout(tree, nodeId, width, height);
        }
        finally
        {
            TreeLock.ExitReadLock();
        }
    }

    private static List<DevJunkItemDto> HandleDevJunk(int nodeId)
    {
        TreeLock.EnterReadLock();
        try
        {
            var tree = RequireTree();
            if (nodeId < 0 || nodeId >= tree.Nodes.Count) nodeId = 0;
            return DevJunkDetector.Find(tree, nodeId);
        }
        finally
        {
            TreeLock.ExitReadLock();
        }
    }

    private static List<DuplicateGroupDto> HandleDuplicates(int nodeId, long minSize)
    {
        TreeLock.EnterReadLock();
        try
        {
            var tree = RequireTree();
            if (nodeId < 0 || nodeId >= tree.Nodes.Count) nodeId = 0;
            return DuplicateFinder.Find(tree, nodeId, minSize);
        }
        finally
        {
            TreeLock.ExitReadLock();
        }
    }

    private static List<LargeOrStaleFileDto> HandleLargeFiles(int nodeId, long minSize, int minAgeDays)
    {
        TreeLock.EnterReadLock();
        try
        {
            var tree = RequireTree();
            if (nodeId < 0 || nodeId >= tree.Nodes.Count) nodeId = 0;
            return DiskToolsService.FindLargeOrStaleFiles(tree, nodeId, minSize, minAgeDays);
        }
        finally
        {
            TreeLock.ExitReadLock();
        }
    }

    private static CleanActionResultDto HandleTrashNodes(IEnumerable<int> nodeIds, bool useRecycleBin)
    {
        var paths = new List<(int id, string path, int? parentId)>();
        TreeLock.EnterReadLock();
        try
        {
            var tree = RequireTree();
            foreach (var id in nodeIds.Distinct())
            {
                if (id > 0 && id < tree.Nodes.Count)
                {
                    paths.Add((id, tree.GetFullPath(id), tree.Nodes[id].ParentId));
                }
            }
        }
        finally
        {
            TreeLock.ExitReadLock();
        }

        var result = RecycleBinHelper.DeletePaths(paths.Select(x => x.path), useRecycleBin);

        // Prune removed nodes from active tree
        TreeLock.EnterWriteLock();
        try
        {
            if (_activeTree is not null)
            {
                var parents = new HashSet<int>();
                foreach (var item in paths)
                {
                    if (!File.Exists(item.path) && !Directory.Exists(item.path) && item.parentId.HasValue)
                    {
                        _activeTree.Nodes[item.parentId.Value].Children.Remove(item.id);
                        parents.Add(item.parentId.Value);
                    }
                }
                foreach (var pid in parents)
                {
                    _activeTree.RecomputeSubtree(pid);
                }
            }
        }
        finally
        {
            TreeLock.ExitWriteLock();
        }

        return result;
    }

    private static object HandleAppUninstall(string appId)
    {
        var (started, message) = AppUninstaller.LaunchUninstall(appId);
        return new { started, message };
    }

    private static object HandleOpenPath(string path, bool revealOnly)
    {
        if (string.IsNullOrWhiteSpace(path)) return new { ok = false };
        try
        {
            if (revealOnly && File.Exists(path))
            {
                Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{path}\"") { UseShellExecute = true });
            }
            else if (Directory.Exists(path) || File.Exists(path))
            {
                Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
            }
            return new { ok = true };
        }
        catch (Exception ex)
        {
            return new { ok = false, error = ex.Message };
        }
    }

    private static DiskTree RequireTree()
    {
        return _activeTree ?? throw new InvalidOperationException("No folder has been scanned yet.");
    }

    private static IEnumerable<string> ReadStringArray(JsonNode? node)
    {
        if (node is not JsonArray arr) return Array.Empty<string>();
        return arr.Select(x => x?.GetValue<string>() ?? "").Where(s => !string.IsNullOrWhiteSpace(s));
    }

    private static IEnumerable<int> ReadIntArray(JsonNode? node)
    {
        if (node is not JsonArray arr) return Array.Empty<int>();
        var list = new List<int>();
        foreach (var x in arr)
        {
            if (x is not null && int.TryParse(x.ToString(), out int v)) list.Add(v);
        }
        return list;
    }

    private static void EmitResponse(string? id, object? data)
    {
        Emit(new { id, result = data });
    }

    private static void EmitError(string? id, string error)
    {
        Emit(new { id, error });
    }

    private static void Emit(object payload)
    {
        var json = JsonSerializer.Serialize(payload, JsonOpts);
        lock (WriteLock)
        {
            Console.Out.WriteLine(json);
            Console.Out.Flush();
        }
    }

    private static int RunCli(string[] args)
    {
        if (args.Length == 0 || args[0] is "-h" or "--help")
        {
            Console.WriteLine("Byte-Clean Engine CLI (Developed by Kunal Turkar)");
            Console.WriteLine("Usage:");
            Console.WriteLine("  byteclean scan <path>              Scan folder & list largest items");
            Console.WriteLine("  byteclean junk <path> [--clean]    Find developer junk (--clean moves to Recycle Bin)");
            Console.WriteLine("  byteclean dupes <path>             Find byte-exact duplicate files");
            Console.WriteLine("  byteclean smart-scan               Scan Windows temp, browser caches, & Recycle Bin");
            Console.WriteLine("  byteclean disk-health              Inspect physical drives & SMART health");
            Console.WriteLine("  byteclean boost                    Trim RAM, clear volatile temp & flush DNS");
            Console.WriteLine("  byteclean bench [drive]            Run 64 MB sequential read/write benchmark");
            Console.WriteLine("  byteclean --server                 Start NDJSON stdio server for Electron UI");
            return 0;
        }

        string cmd = args[0].ToLowerInvariant();
        string target = args.Length > 1 && !args[1].StartsWith('-') ? args[1] : ".";

        switch (cmd)
        {
            case "smart-scan":
            {
                var res = SmartCleaner.Scan();
                Console.WriteLine($"Health Score: {res.HealthScore}/100 ({res.HealthLabel}) | Reclaimable: {FormatSize(res.TotalReclaimableBytes)}");
                foreach (var c in res.Categories)
                    Console.WriteLine($"  {c.Name,-26} {FormatSize(c.Size),10}  ({c.FileCount} items)");
                return 0;
            }
            case "smart-clean":
            {
                var idsRaw = args.Length > 1 ? args[1] : "";
                var ids = idsRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                bool recycle = args.Contains("--recycle");
                SmartCleaner.Scan();
                var res = SmartCleaner.CleanSelected(ids, recycle);
                int outIdx = Array.IndexOf(args, "--out");
                if (outIdx >= 0 && outIdx + 1 < args.Length)
                {
                    File.WriteAllText(args[outIdx + 1], JsonSerializer.Serialize(res, JsonOpts));
                }
                Console.WriteLine($"Cleaned {FormatSize(res.FreedBytes)} ({res.RemovedCount} removed, {res.SkippedInUseCount} locked, {res.AccessDeniedCount} denied)");
                return 0;
            }
            case "disk-health":
            {
                foreach (var d in DiskToolsService.GetPhysicalDisks())
                    Console.WriteLine($"{d.Model} [{d.InterfaceType}/{d.MediaType}] - {FormatSize(d.SizeBytes)} - Health: {d.HealthStatus}");
                return 0;
            }
            case "scan":
            {
                var (tree, sum) = DiskScanner.Scan(target, new ScanOptions(), new ScanProgressState(), CancellationToken.None);
                Console.WriteLine($"Scanned {sum.RootPath} in {sum.Seconds:F2}s: {sum.TotalFiles:N0} files, {FormatSize(sum.TotalBytes)}");
                foreach (var cid in tree.Root.Children.Take(20))
                {
                    var n = tree.Nodes[cid];
                    Console.WriteLine($"  {FormatSize(n.Size),10}  {n.Name}{(n.Kind == NodeKind.Dir ? "\\" : "")}");
                }
                return 0;
            }
            case "junk":
            {
                bool clean = args.Contains("--clean");
                var (tree, sum) = DiskScanner.Scan(target, new ScanOptions(), new ScanProgressState(), CancellationToken.None);
                var items = DevJunkDetector.Find(tree, 0);
                Console.WriteLine($"Scanned {sum.RootPath} ({sum.TotalFiles:N0} files). Found {items.Count} junk folders ({FormatSize(items.Sum(i => i.Size))}):");
                foreach (var item in items)
                    Console.WriteLine($"  {FormatSize(item.Size),10}  [{item.Kind}] {item.Path}");
                if (clean && items.Count > 0)
                {
                    var res = RecycleBinHelper.MoveToRecycleBin(items.Select(i => i.Path));
                    Console.WriteLine($"Moved {res.RemovedCount} folders ({FormatSize(res.FreedBytes)}) to Recycle Bin.");
                }
                return 0;
            }
            case "dupes":
            {
                var (tree, _) = DiskScanner.Scan(target, new ScanOptions(), new ScanProgressState(), CancellationToken.None);
                var groups = DuplicateFinder.Find(tree, 0, 1_000_000);
                Console.WriteLine($"Found {groups.Count} duplicate groups ({FormatSize(groups.Sum(g => g.Wasted))} wasted):");
                foreach (var g in groups.Take(30))
                {
                    Console.WriteLine($"\n{g.Copies.Count} copies of {FormatSize(g.Size)}:");
                    foreach (var c in g.Copies) Console.WriteLine($"  {c.Path}");
                }
                return 0;
            }
            case "boost":
            {
                var status = PcBoostService.GetStatus();
                var pids = status.StoppableProcesses.Where(p => p.RecommendedToStop).Select(p => p.Pid);
                var res = PcBoostService.RunBoost(pids, trimRam: true, cleanTemp: true, flushDns: true);
                Console.WriteLine($"PC Boost complete: RAM {res.BeforeRamPercent}% -> {res.AfterRamPercent}% | Freed {FormatSize(res.RamFreedBytes)} RAM + {FormatSize(res.TempClearedBytes)} Temp | Stopped {res.ProcessesStopped} processes");
                return 0;
            }
            case "bench":
            {
                var drive = target == "." ? "C:\\" : target;
                var res = DiskRepairService.BenchmarkDrive(drive, 64);
                Console.WriteLine($"Drive {res.Drive} ({res.TestSizeMb} MB): Write {res.SeqWriteMBps} MB/s | Read {res.SeqReadMBps} MB/s ({res.Seconds}s)");
                return 0;
            }
            default:
                Console.Error.WriteLine($"Unknown command: {cmd}");
                return 1;
        }
    }

    private static string FormatSize(long bytes)
    {
        string[] units = { "B", "KB", "MB", "GB", "TB" };
        double val = bytes;
        int idx = 0;
        while (val >= 1024 && idx < units.Length - 1)
        {
            val /= 1024;
            idx++;
        }
        return idx == 0 ? $"{bytes} B" : $"{val:F1} {units[idx]}";
    }
}
