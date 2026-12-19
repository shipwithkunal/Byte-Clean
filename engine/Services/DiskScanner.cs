using System.Diagnostics;
using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public sealed class ScanProgressState
{
    private long _files;
    private long _bytes;
    private long _errors;
    private long _guarded;
    private volatile string _current = string.Empty;

    public long Files => Interlocked.Read(ref _files);
    public long Bytes => Interlocked.Read(ref _bytes);
    public long Errors => Interlocked.Read(ref _errors);
    public long Guarded => Interlocked.Read(ref _guarded);
    public string Current => _current;

    public void AddFile(long bytes)
    {
        Interlocked.Increment(ref _files);
        Interlocked.Add(ref _bytes, bytes);
    }

    public void AddError() => Interlocked.Increment(ref _errors);
    public void AddGuarded() => Interlocked.Increment(ref _guarded);
    public void SetCurrent(string path) => _current = path;
}

internal sealed class TempEntry
{
    public string Name { get; init; } = string.Empty;
    public NodeKind Kind { get; init; }
    public long Size { get; set; }
    public long FileCount { get; set; }
    public long LastWriteUtcTicks { get; init; }
    public bool Unreadable { get; set; }
    public List<TempEntry> Children { get; set; } = new();
}

public static class DiskScanner
{
    private static readonly HashSet<string> DefaultGuardedWinNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "System Volume Information",
        "$Recycle.Bin",
        "WinSxS"
    };

    public static (DiskTree tree, ScanSummary summary) Scan(
        string rootPath,
        ScanOptions options,
        ScanProgressState progress,
        CancellationToken ct,
        Action<long, long, string, double>? onTick = null)
    {
        var fullRoot = Path.GetFullPath(rootPath);
        if (!Directory.Exists(fullRoot))
        {
            throw new DirectoryNotFoundException($"Folder not found: {fullRoot}");
        }

        var excludes = new HashSet<string>(
            (options.ExcludePaths ?? Array.Empty<string>()).Select(p => Path.GetFullPath(p).TrimEnd('\\')),
            StringComparer.OrdinalIgnoreCase);

        var sw = Stopwatch.StartNew();
        using var timerCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        Task? ticker = null;
        if (onTick is not null)
        {
            ticker = Task.Run(async () =>
            {
                while (!timerCts.Token.IsCancellationRequested)
                {
                    onTick(progress.Files, progress.Bytes, progress.Current, sw.Elapsed.TotalSeconds);
                    try { await Task.Delay(120, timerCts.Token); } catch { break; }
                }
            });
        }

        TempEntry rootEntry;
        try
        {
            rootEntry = ScanDirectory(fullRoot, fullRoot, excludes, options, progress, ct, depth: 0);
        }
        finally
        {
            timerCts.Cancel();
            if (ticker is not null)
            {
                try { ticker.Wait(250); } catch { }
            }
        }

        ct.ThrowIfCancellationRequested();

        var tree = FlattenTree(fullRoot, rootEntry);
        var categories = FileCategorizer.ComputeTotals(tree, 0);
        sw.Stop();

        var summary = new ScanSummary(
            RootPath: fullRoot,
            RootId: 0,
            TotalBytes: tree.Root.Size,
            TotalFiles: tree.Root.FileCount,
            Errors: progress.Errors,
            Guarded: progress.Guarded,
            Seconds: Math.Round(sw.Elapsed.TotalSeconds, 2),
            Categories: categories
        );
        return (tree, summary);
    }

    private static TempEntry ScanDirectory(
        string dirPath,
        string displayName,
        HashSet<string> excludes,
        ScanOptions options,
        ScanProgressState progress,
        CancellationToken ct,
        int depth)
    {
        ct.ThrowIfCancellationRequested();
        if (depth <= 3) progress.SetCurrent(dirPath);

        var dirInfo = new DirectoryInfo(dirPath);
        var entry = new TempEntry
        {
            Name = displayName,
            Kind = NodeKind.Dir,
            LastWriteUtcTicks = dirInfo.LastWriteTimeUtc.Ticks
        };

        FileSystemInfo[] items;
        try
        {
            items = dirInfo.GetFileSystemInfos();
        }
        catch
        {
            progress.AddError();
            entry.Unreadable = true;
            return entry;
        }

        if (items.Length == 0) return entry;

        var childBag = new System.Collections.Concurrent.ConcurrentBag<TempEntry>();
        bool parallelize = depth <= 4 && items.Length >= 12;

        void ProcessItem(FileSystemInfo fsi)
        {
            if (ct.IsCancellationRequested) return;
            var full = fsi.FullName.TrimEnd('\\');
            if (excludes.Contains(full)) return;

            bool isReparse = (fsi.Attributes & FileAttributes.ReparsePoint) != 0;
            if (isReparse)
            {
                // Avoid infinite symlink/junction loops on Windows (like Documents and Settings)
                childBag.Add(new TempEntry
                {
                    Name = fsi.Name,
                    Kind = NodeKind.Symlink,
                    Size = 0,
                    FileCount = 1,
                    LastWriteUtcTicks = fsi.LastWriteTimeUtc.Ticks
                });
                progress.AddFile(0);
                return;
            }

            if (fsi is DirectoryInfo subDir)
            {
                if (DefaultGuardedWinNames.Contains(subDir.Name) && depth <= 2)
                {
                    progress.AddGuarded();
                    childBag.Add(new TempEntry
                    {
                        Name = subDir.Name,
                        Kind = NodeKind.Dir,
                        Size = 0,
                        FileCount = 0,
                        LastWriteUtcTicks = subDir.LastWriteTimeUtc.Ticks,
                        Unreadable = true
                    });
                    return;
                }

                var sub = ScanDirectory(subDir.FullName, subDir.Name, excludes, options, progress, ct, depth + 1);
                childBag.Add(sub);
            }
            else if (fsi is FileInfo fi)
            {
                long size = 0;
                try
                {
                    long len = fi.Length;
                    bool isCompressedOrSparse = (fi.Attributes & (FileAttributes.Compressed | FileAttributes.SparseFile)) != 0;
                    size = (options.UseCompressedSize && isCompressedOrSparse && len > 0)
                        ? RecycleBinHelper.GetPhysicalFileSize(fi.FullName, len)
                        : len;
                }
                catch
                {
                    progress.AddError();
                }

                progress.AddFile(size);
                childBag.Add(new TempEntry
                {
                    Name = fi.Name,
                    Kind = NodeKind.File,
                    Size = size,
                    FileCount = 1,
                    LastWriteUtcTicks = fi.LastWriteTimeUtc.Ticks
                });
            }
        }

        if (parallelize)
        {
            Parallel.ForEach(items, new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Environment.ProcessorCount }, ProcessItem);
        }
        else
        {
            foreach (var item in items)
            {
                ProcessItem(item);
            }
        }

        var children = childBag.ToList();
        children.Sort((a, b) => b.Size.CompareTo(a.Size));
        entry.Children = children;
        entry.Size = children.Sum(c => c.Size);
        entry.FileCount = children.Sum(c => c.FileCount);
        return entry;
    }

    private static DiskTree FlattenTree(string rootPath, TempEntry rootEntry)
    {
        var tree = new DiskTree(rootPath);

        int AddNode(TempEntry item, int? parentId)
        {
            int id = tree.Nodes.Count;
            var node = new TreeNode
            {
                Id = id,
                ParentId = parentId,
                Name = item.Name,
                Kind = item.Kind,
                Size = item.Size,
                FileCount = item.FileCount,
                LastWriteUtcTicks = item.LastWriteUtcTicks,
                Unreadable = item.Unreadable
            };
            tree.Nodes.Add(node);

            if (item.Children.Count > 0)
            {
                var childIds = new List<int>(item.Children.Count);
                foreach (var child in item.Children)
                {
                    childIds.Add(AddNode(child, id));
                }
                node.Children.AddRange(childIds);
            }
            return id;
        }

        AddNode(rootEntry, null);
        return tree;
    }
}
