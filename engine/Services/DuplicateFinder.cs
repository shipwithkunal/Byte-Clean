using System.Collections.Concurrent;
using System.Security.Cryptography;
using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public static class DuplicateFinder
{
    private const int PartialSize = 64 * 1024;

    public static List<DuplicateGroupDto> Find(DiskTree tree, int startId, long minSize = 1_000_000, int maxGroups = 500)
    {
        long threshold = Math.Max(1, minSize);

        // Pass 1: group by exact file size (no disk reads)
        var bySize = new Dictionary<long, List<int>>();
        foreach (var id in tree.Descendants(startId))
        {
            var node = tree.Nodes[id];
            if (node.Kind == NodeKind.File && node.Size >= threshold)
            {
                if (!bySize.TryGetValue(node.Size, out var list))
                {
                    list = new List<int>();
                    bySize[node.Size] = list;
                }
                list.Add(id);
            }
        }

        var groups = bySize.Values.Where(g => g.Count > 1).ToList();
        if (groups.Count == 0) return new List<DuplicateGroupDto>();

        // Pass 2: hash first 64 KB in parallel
        var afterStart = Refine(groups, id => HashStart(tree.GetFullPath(id)));

        // Pass 3: hash full file in parallel
        var afterFull = RefineWithKey(afterStart, id => HashAll(tree.GetFullPath(id)));

        var results = new List<DuplicateGroupDto>(afterFull.Count);
        foreach (var (hash, ids) in afterFull)
        {
            // Keep the copy with the shortest/cleanest path depth first
            var copyItems = ids
                .Select(id => new
                {
                    Id = id,
                    Path = tree.GetFullPath(id),
                    Node = tree.Nodes[id]
                })
                .OrderBy(x => x.Path.Count(c => c == '\\' || c == '/'))
                .ThenBy(x => x.Path.Length)
                .Select(x => new DuplicateCopyDto(
                    x.Id,
                    x.Path,
                    new DateTimeOffset(DateTime.SpecifyKind(new DateTime(x.Node.LastWriteUtcTicks), DateTimeKind.Utc)).ToUnixTimeMilliseconds()
                ))
                .ToList();

            long fileSize = tree.Nodes[ids[0]].Size;
            long wasted = fileSize * (copyItems.Count - 1);
            results.Add(new DuplicateGroupDto(fileSize, wasted, hash, copyItems));
        }

        return results
            .OrderByDescending(g => g.Wasted)
            .Take(maxGroups)
            .ToList();
    }

    private static List<List<int>> Refine(List<List<int>> groups, Func<int, string?> keyFn)
    {
        var output = new ConcurrentBag<List<int>>();
        Parallel.ForEach(groups, group =>
        {
            var split = new Dictionary<string, List<int>>();
            var keyed = new ConcurrentBag<(string key, int id)>();
            Parallel.ForEach(group, id =>
            {
                var k = keyFn(id);
                if (k is not null) keyed.Add((k, id));
            });

            foreach (var (k, id) in keyed)
            {
                if (!split.TryGetValue(k, out var list))
                {
                    list = new List<int>();
                    split[k] = list;
                }
                list.Add(id);
            }

            foreach (var g in split.Values)
            {
                if (g.Count > 1) output.Add(g);
            }
        });
        return output.ToList();
    }

    private static List<(string hash, List<int> ids)> RefineWithKey(List<List<int>> groups, Func<int, string?> keyFn)
    {
        var output = new ConcurrentBag<(string hash, List<int> ids)>();
        Parallel.ForEach(groups, group =>
        {
            var split = new Dictionary<string, List<int>>();
            var keyed = new ConcurrentBag<(string key, int id)>();
            Parallel.ForEach(group, id =>
            {
                var k = keyFn(id);
                if (k is not null) keyed.Add((k, id));
            });

            foreach (var (k, id) in keyed)
            {
                if (!split.TryGetValue(k, out var list))
                {
                    list = new List<int>();
                    split[k] = list;
                }
                list.Add(id);
            }

            foreach (var kv in split)
            {
                if (kv.Value.Count > 1) output.Add((kv.Key, kv.Value));
            }
        });
        return output.ToList();
    }

    private static string? HashStart(string path)
    {
        try
        {
            using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            byte[] buffer = new byte[PartialSize];
            int filled = 0;
            while (filled < buffer.Length)
            {
                int n = fs.Read(buffer, filled, buffer.Length - filled);
                if (n == 0) break;
                filled += n;
            }
            var hash = SHA256.HashData(buffer.AsSpan(0, filled));
            return Convert.ToHexStringLower(hash);
        }
        catch
        {
            return null;
        }
    }

    private static string? HashAll(string path)
    {
        try
        {
            using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 131072);
            using var sha = SHA256.Create();
            var hash = sha.ComputeHash(fs);
            return Convert.ToHexStringLower(hash);
        }
        catch
        {
            return null;
        }
    }
}
