using System.Text.Json.Serialization;

namespace ByteClean.Engine.Models;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum FileCategory
{
    Folder,
    Video,
    Image,
    Audio,
    Archive,
    Document,
    Code,
    App,
    Other
}

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum NodeKind
{
    Dir,
    File,
    Symlink,
    Other
}

public sealed class TreeNode
{
    public int Id { get; init; }
    public int? ParentId { get; set; }
    public string Name { get; set; } = string.Empty;
    public NodeKind Kind { get; init; }
    public long Size { get; set; }
    public long FileCount { get; set; }
    public long LastWriteUtcTicks { get; init; }
    public bool Unreadable { get; set; }
    public List<int> Children { get; } = new();
}

public sealed class DiskTree
{
    public string RootPath { get; }
    public List<TreeNode> Nodes { get; } = new();

    public DiskTree(string rootPath)
    {
        RootPath = rootPath;
    }

    public TreeNode Root => Nodes[0];

    public string GetFullPath(int nodeId)
    {
        var parts = new List<string>();
        int? cur = nodeId;
        while (cur.HasValue)
        {
            var node = Nodes[cur.Value];
            if (node.ParentId is null)
            {
                parts.Add(RootPath);
                break;
            }
            parts.Add(node.Name);
            cur = node.ParentId;
        }
        parts.Reverse();
        if (parts.Count == 1) return parts[0];
        return Path.Combine(parts.ToArray());
    }

    public IEnumerable<int> Descendants(int startId)
    {
        var stack = new Stack<int>();
        stack.Push(startId);
        while (stack.Count > 0)
        {
            var id = stack.Pop();
            yield return id;
            var children = Nodes[id].Children;
            for (int i = children.Count - 1; i >= 0; i--)
            {
                stack.Push(children[i]);
            }
        }
    }

    public void RecomputeSubtree(int startId)
    {
        var node = Nodes[startId];
        if (node.Kind != NodeKind.Dir) return;
        long totalSize = 0;
        long totalFiles = 0;
        foreach (var childId in node.Children)
        {
            var c = Nodes[childId];
            totalSize += c.Size;
            totalFiles += c.FileCount;
        }
        node.Size = totalSize;
        node.FileCount = totalFiles;
        node.Children.Sort((a, b) => Nodes[b].Size.CompareTo(Nodes[a].Size));
        if (node.ParentId.HasValue)
        {
            RecomputeSubtree(node.ParentId.Value);
        }
    }
}

public sealed record ScanOptions(
    bool OneFileSystem = true,
    bool UseCompressedSize = true,
    string[]? ExcludePaths = null
);

public sealed record ScanSummary(
    string RootPath,
    int RootId,
    long TotalBytes,
    long TotalFiles,
    long Errors,
    long Guarded,
    double Seconds,
    List<CategoryTotalDto> Categories
);

public sealed record CategoryTotalDto(
    FileCategory Category,
    long Size,
    long Files
);

public sealed record NodeChildDto(
    int Id,
    string Name,
    string Path,
    NodeKind Kind,
    FileCategory Category,
    long Size,
    long FileCount,
    bool Unreadable,
    bool HasChildren,
    long LastModifiedUnixMs
);

public sealed record FolderViewDto(
    int Id,
    string Name,
    string Path,
    long Size,
    long FileCount,
    List<BreadcrumbDto> Breadcrumbs,
    List<NodeChildDto> Children,
    List<CategoryTotalDto> Categories
);

public sealed record BreadcrumbDto(int Id, string Name, string Path);

public sealed record TreemapTileDto(
    int Id,
    string Name,
    string Path,
    FileCategory Category,
    long Size,
    long FileCount,
    bool HasChildren,
    int Depth,
    double X,
    double Y,
    double W,
    double H
);

public sealed record DevJunkItemDto(
    int Id,
    string Kind,
    string ProjectName,
    string Description,
    string Path,
    long Size
);

public sealed record DuplicateCopyDto(
    int Id,
    string Path,
    long LastModifiedUnixMs
);

public sealed record DuplicateGroupDto(
    long Size,
    long Wasted,
    string Hash,
    List<DuplicateCopyDto> Copies
);

public sealed record SmartCategoryItemDto(
    string Id,
    string CategoryId,
    string Name,
    string Path,
    long Size,
    long FileCount,
    string Safety,
    string Description,
    bool SelectedByDefault,
    bool RequiresAdmin = false
);

public sealed record SmartCategorySummaryDto(
    string Id,
    string Name,
    string Subtitle,
    string IconKey,
    long Size,
    long FileCount,
    string Safety,
    string Description,
    List<SmartCategoryItemDto> Items
);

public sealed record SmartScanResultDto(
    long TotalReclaimableBytes,
    long TotalItems,
    int HealthScore,
    string HealthLabel,
    string ScannedAtIso,
    double Seconds,
    List<SmartCategorySummaryDto> Categories
);

public sealed record DriveOverviewDto(
    string Name,
    string Label,
    string Format,
    string DriveType,
    long TotalBytes,
    long FreeBytes,
    long UsedBytes,
    long AppsBytes,
    long SystemBytes,
    long PersonalBytes,
    long OtherBytes,
    bool IsSystemDrive
);

public sealed record StartupEntryDto(
    string Id,
    string Name,
    string Publisher,
    string Command,
    string Location,
    string Scope,
    string Impact,
    bool Enabled,
    string RegistryKey,
    string RegistryValueName
);

public sealed record PrivacyItemDto(
    string Id,
    string AppName,
    string DataType,
    string Path,
    long Size,
    int FileCount,
    bool BrowserRunning,
    string RiskNote,
    bool SelectedByDefault
);

public sealed record InstalledAppDto(
    string Id,
    string Name,
    string Publisher,
    string Version,
    long EstimatedSizeBytes,
    string InstallDate,
    string InstallLocation,
    string UninstallString,
    string QuietUninstallString,
    string RegistryPath,
    bool IsSystemComponent
);

public sealed record PhysicalDiskDto(
    string DeviceId,
    string Model,
    string MediaType,
    string InterfaceType,
    string SerialNumber,
    long SizeBytes,
    string HealthStatus,
    string OperationalStatus,
    string FirmwareVersion,
    int? TemperatureCelsius,
    int? WearLevelPercent
);

public sealed record SystemFootprintDto(
    long TotalRamBytes,
    long AvailableRamBytes,
    long PagefileBytes,
    long HibernationFileBytes,
    bool HibernationEnabled,
    long WindowsUpdateCacheBytes,
    long WinSxSBytes,
    long RecycleBinBytes,
    long RecycleBinItems,
    long VssShadowStorageUsedBytes,
    long VssShadowStorageMaxBytes,
    string Hostname,
    string OsCaption,
    string OsBuild,
    bool IsAdmin
);

public sealed record ProcessMemoryDto(
    int Pid,
    string Name,
    long WorkingSetBytes,
    long PrivateBytes,
    string? ExecutablePath
);

public sealed record LargeOrStaleFileDto(
    int Id,
    string Name,
    string Path,
    FileCategory Category,
    long Size,
    long LastModifiedUnixMs,
    int AgeDays
);

public sealed record EmptyDirOrShortcutDto(
    string Kind,
    string Path,
    string TargetPath,
    string Reason
);

public sealed record CleanActionResultDto(
    long FreedBytes,
    int RemovedCount,
    int FailedCount,
    bool UsedRecycleBin,
    List<string> Errors,
    int SkippedInUseCount = 0,
    int AccessDeniedCount = 0,
    List<string>? NeedsAdminIds = null
);

public sealed record BloatProcessDto(
    int Pid,
    string Name,
    string DisplayName,
    string Category,
    long MemoryBytes,
    string Description,
    bool RecommendedToStop
);

public sealed record PcBoostStatusDto(
    double CpuUsagePercent,
    long TotalRamBytes,
    long AvailableRamBytes,
    long UsedRamBytes,
    int RamLoadPercent,
    string PowerPlanName,
    string PowerPlanGuid,
    bool IsAdmin,
    List<BloatProcessDto> StoppableProcesses
);

public sealed record PcBoostResultDto(
    long RamFreedBytes,
    long TempClearedBytes,
    int ProcessesStopped,
    int ProcessesFailed,
    int BeforeRamPercent,
    int AfterRamPercent,
    bool DnsFlushed,
    string PowerPlanApplied,
    List<string> Steps
);

public sealed record DiskSpeedResultDto(
    string Drive,
    double SeqWriteMBps,
    double SeqReadMBps,
    double Seconds,
    int TestSizeMb
);

public sealed record DiagnosticCommandResultDto(
    string ToolId,
    string Title,
    int ExitCode,
    bool RequiresAdmin,
    string Status,
    double Seconds,
    string Output
);

public sealed record TroubleshootHealthDto(
    bool IsAdmin,
    bool WindowsUpdateRunning,
    bool BitsRunning,
    bool CryptSvcRunning,
    bool InternetReachable,
    long LatencyMs,
    List<string> BrokenPathEntries,
    List<string> Recommendations
);
