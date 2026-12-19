using ByteClean.Engine.Models;
using ByteClean.Engine.Services;
using Xunit;

namespace ByteClean.Engine.Tests;

public sealed class EngineTests : IDisposable
{
    private readonly string _tempRoot;

    public EngineTests()
    {
        _tempRoot = Path.Combine(Path.GetTempPath(), $"byteclean_test_{Guid.NewGuid():N}");
        Directory.CreateDirectory(_tempRoot);
    }

    public void Dispose()
    {
        try
        {
            if (Directory.Exists(_tempRoot))
                Directory.Delete(_tempRoot, recursive: true);
        }
        catch { }
    }

    [Fact]
    public void Squarify_MatchesPaperExampleAndConservesArea()
    {
        var rects = TreemapLayout.Squarify(new[] { 6.0, 6.0, 4.0, 3.0, 2.0, 2.0, 1.0 }, new TreemapRect(0, 0, 6, 4));
        Assert.Equal(7, rects.Count);
        Assert.Equal(3.0, rects[0].W, 6);
        Assert.Equal(2.0, rects[0].H, 6);
        Assert.Equal(3.0, rects[1].W, 6);
        Assert.Equal(2.0, rects[1].H, 6);
        double totalArea = rects.Sum(r => r.Area);
        Assert.Equal(24.0, totalArea, 6);
    }

    [Fact]
    public void Scanner_CountsFilesSortsBiggestAndRespectsExclusions()
    {
        var dirA = Directory.CreateDirectory(Path.Combine(_tempRoot, "big"));
        var dirB = Directory.CreateDirectory(Path.Combine(_tempRoot, "small"));
        var skip = Directory.CreateDirectory(Path.Combine(_tempRoot, "skip"));

        File.WriteAllBytes(Path.Combine(dirA.FullName, "a.bin"), new byte[50_000]);
        File.WriteAllBytes(Path.Combine(dirB.FullName, "b.bin"), new byte[10_000]);
        File.WriteAllBytes(Path.Combine(skip.FullName, "s.bin"), new byte[90_000]);

        var opts = new ScanOptions(true, false, new[] { skip.FullName });
        var (tree, summary) = DiskScanner.Scan(_tempRoot, opts, new ScanProgressState(), CancellationToken.None);

        Assert.Equal(2, summary.TotalFiles);
        Assert.Equal(60_000, summary.TotalBytes);
        Assert.Equal("big", tree.Nodes[tree.Root.Children[0]].Name);
    }

    [Fact]
    public void DevJunk_DetectsProjectsAndLeavesInstalledSoftwareAlone()
    {
        // Valid JS project with lockfile
        var web = Directory.CreateDirectory(Path.Combine(_tempRoot, "webapp"));
        File.WriteAllText(Path.Combine(web.FullName, "package.json"), "{}");
        File.WriteAllText(Path.Combine(web.FullName, "package-lock.json"), "{}");
        var webNm = Directory.CreateDirectory(Path.Combine(web.FullName, "node_modules"));
        File.WriteAllBytes(Path.Combine(webNm.FullName, "react.js"), new byte[4096]);

        // Valid .NET project with bin/obj
        var dotnetProj = Directory.CreateDirectory(Path.Combine(_tempRoot, "api"));
        File.WriteAllText(Path.Combine(dotnetProj.FullName, "Api.csproj"), "<Project/>");
        var binDir = Directory.CreateDirectory(Path.Combine(dotnetProj.FullName, "bin"));
        File.WriteAllBytes(Path.Combine(binDir.FullName, "api.dll"), new byte[2048]);

        // Unsafe lookalike: package.json WITHOUT lockfile
        var pkg = Directory.CreateDirectory(Path.Combine(_tempRoot, "published-pkg"));
        File.WriteAllText(Path.Combine(pkg.FullName, "package.json"), "{}");
        var pkgNm = Directory.CreateDirectory(Path.Combine(pkg.FullName, "node_modules"));
        File.WriteAllBytes(Path.Combine(pkgNm.FullName, "x.js"), new byte[1024]);

        // Off-limits VS Code extension
        var ext = Directory.CreateDirectory(Path.Combine(_tempRoot, ".vscode", "extensions", "prettier"));
        File.WriteAllText(Path.Combine(ext.FullName, "package.json"), "{}");
        File.WriteAllText(Path.Combine(ext.FullName, "package-lock.json"), "{}");
        var extNm = Directory.CreateDirectory(Path.Combine(ext.FullName, "node_modules"));
        File.WriteAllBytes(Path.Combine(extNm.FullName, "p.js"), new byte[1024]);

        var (tree, _) = DiskScanner.Scan(_tempRoot, new ScanOptions(true, false), new ScanProgressState(), CancellationToken.None);
        var junk = DevJunkDetector.Find(tree, 0);

        Assert.Equal(2, junk.Count);
        Assert.Contains(junk, j => j.Kind == "node_modules" && j.ProjectName == "webapp");
        Assert.Contains(junk, j => j.Kind == "bin" && j.ProjectName == "api");
    }

    [Fact]
    public void Duplicates_FindsExactCopiesAndIgnoresLookalikes()
    {
        var data = Enumerable.Range(0, 150_000).Select(i => (byte)(i % 251)).ToArray();
        var almost = (byte[])data.Clone();
        almost[^1] ^= 0xFF; // same size, same first 64KB, differs at last byte

        Directory.CreateDirectory(Path.Combine(_tempRoot, "backup", "deep"));
        File.WriteAllBytes(Path.Combine(_tempRoot, "photo.jpg"), data);
        File.WriteAllBytes(Path.Combine(_tempRoot, "backup", "deep", "photo.jpg"), data);
        File.WriteAllBytes(Path.Combine(_tempRoot, "photo-edited.jpg"), almost);

        var (tree, _) = DiskScanner.Scan(_tempRoot, new ScanOptions(true, false), new ScanProgressState(), CancellationToken.None);
        var dupes = DuplicateFinder.Find(tree, 0, minSize: 1000);

        Assert.Single(dupes);
        Assert.Equal(2, dupes[0].Copies.Count);
        Assert.Equal(150_000, dupes[0].Wasted);
        // Shortest path comes first so it is kept by default
        Assert.EndsWith("photo.jpg", dupes[0].Copies[0].Path);
        Assert.DoesNotContain("backup", dupes[0].Copies[0].Path);
    }

    [Fact]
    public void SafetyGuard_BlocksCriticalSystemPaths()
    {
        Assert.True(RecycleBinHelper.IsCriticalSystemPath(@"C:\"));
        Assert.True(RecycleBinHelper.IsCriticalSystemPath(Environment.GetFolderPath(Environment.SpecialFolder.Windows)));
        Assert.True(RecycleBinHelper.IsCriticalSystemPath(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles)));
        Assert.True(RecycleBinHelper.IsCriticalSystemPath(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)));
        Assert.False(RecycleBinHelper.IsCriticalSystemPath(_tempRoot));
    }

    [Fact]
    public void TempClean_DeletesUnlockedFilesAndSkipsLockedOnesGracefully()
    {
        var tempDir = Directory.CreateDirectory(Path.Combine(_tempRoot, "temps"));
        var subDir = Directory.CreateDirectory(Path.Combine(tempDir.FullName, "nested"));
        File.WriteAllBytes(Path.Combine(tempDir.FullName, "junk1.tmp"), new byte[8192]);
        File.WriteAllBytes(Path.Combine(subDir.FullName, "junk2.log"), new byte[4096]);
        var lockedPath = Path.Combine(tempDir.FullName, "inuse.lock");
        File.WriteAllBytes(lockedPath, new byte[2048]);

        using var lockStream = new FileStream(lockedPath, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
        var res = RecycleBinHelper.CleanDirectoryTree(tempDir.FullName, useRecycleBin: false);

        Assert.Equal(2, res.RemovedCount);
        Assert.Equal(8192 + 4096, res.FreedBytes);
        Assert.Equal(1, res.SkippedInUseCount);
        Assert.True(File.Exists(lockedPath));
        Assert.False(Directory.Exists(subDir.FullName));
    }

    [Fact]
    public void TempClean_RespectsExcludedRuntimePrefix()
    {
        var tempDir = Directory.CreateDirectory(Path.Combine(_tempRoot, "temps2"));
        var runtimeDir = Directory.CreateDirectory(Path.Combine(tempDir.FullName, "active_portable"));
        var runtimeDll = Path.Combine(runtimeDir.FullName, "engine.dll");
        var junkFile = Path.Combine(tempDir.FullName, "stale.tmp");
        File.WriteAllBytes(runtimeDll, new byte[4096]);
        File.WriteAllBytes(junkFile, new byte[2048]);

        var res = RecycleBinHelper.CleanDirectoryTree(tempDir.FullName, useRecycleBin: false, excludePrefixes: new[] { runtimeDir.FullName });

        Assert.Equal(1, res.RemovedCount);
        Assert.Equal(2048, res.FreedBytes);
        Assert.True(File.Exists(runtimeDll));
        Assert.False(File.Exists(junkFile));
    }

    [Fact]
    public void PcBoostAndTroubleshoot_ReturnValidSystemTelemetry()
    {
        var boost = PcBoostService.GetStatus();
        Assert.True(boost.TotalRamBytes > 0);
        Assert.InRange(boost.RamLoadPercent, 1, 100);

        var health = DiskRepairService.CheckTroubleshootHealth();
        Assert.NotEmpty(health.Recommendations);
    }
}
