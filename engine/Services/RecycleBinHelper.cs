using System.Runtime.InteropServices;
using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public static partial class RecycleBinHelper
{
    private const uint FO_DELETE = 0x0003;
    private const ushort FOF_SILENT = 0x0004;
    private const ushort FOF_NOCONFIRMATION = 0x0010;
    private const ushort FOF_ALLOWUNDO = 0x0040;
    private const ushort FOF_NOERRORUI = 0x0400;

    private const uint SHERB_NOCONFIRMATION = 0x00000001;
    private const uint SHERB_NOPROGRESSUI = 0x00000002;
    private const uint SHERB_NOSOUND = 0x00000004;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct SHFILEOPSTRUCTW
    {
        public nint hwnd;
        public uint wFunc;
        public nint pFrom;
        public nint pTo;
        public ushort fFlags;
        [MarshalAs(UnmanagedType.Bool)]
        public bool fAnyOperationsAborted;
        public nint hNameMappings;
        [MarshalAs(UnmanagedType.LPWStr)]
        public string? lpszProgressTitle;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SHQUERYRBINFO
    {
        public uint cbSize;
        public long i64Size;
        public long i64NumItems;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;
    }

    [DllImport("shell32.dll", EntryPoint = "SHFileOperationW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern int SHFileOperationW(ref SHFILEOPSTRUCTW lpFileOp);

    [DllImport("shell32.dll", EntryPoint = "SHQueryRecycleBinW", CharSet = CharSet.Unicode)]
    private static extern int SHQueryRecycleBinW(string? pszRootPath, ref SHQUERYRBINFO pSHQueryRBInfo);

    [DllImport("shell32.dll", EntryPoint = "SHEmptyRecycleBinW", CharSet = CharSet.Unicode)]
    private static extern int SHEmptyRecycleBinW(nint hwnd, string? pszRootPath, uint dwFlags);

    [DllImport("kernel32.dll", EntryPoint = "GetCompressedFileSizeW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern uint GetCompressedFileSizeW(string lpFileName, out uint lpFileSizeHigh);

    [DllImport("kernel32.dll", EntryPoint = "GlobalMemoryStatusEx", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    public static long GetPhysicalFileSize(string fullPath, long logicalLength)
    {
        try
        {
            uint low = GetCompressedFileSizeW(fullPath, out uint high);
            if (low == 0xFFFFFFFF)
            {
                int err = Marshal.GetLastWin32Error();
                if (err != 0) return logicalLength;
            }
            return ((long)high << 32) | low;
        }
        catch
        {
            return logicalLength;
        }
    }

    public static (long bytes, long items) QueryRecycleBin(string? rootPath = null)
    {
        var info = new SHQUERYRBINFO { cbSize = (uint)Marshal.SizeOf<SHQUERYRBINFO>() };
        int hr = SHQueryRecycleBinW(rootPath, ref info);
        return hr == 0 ? (Math.Max(0, info.i64Size), Math.Max(0, info.i64NumItems)) : (0, 0);
    }

    public static bool EmptyRecycleBin(string? rootPath = null)
    {
        int hr = SHEmptyRecycleBinW(nint.Zero, rootPath, SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND);
        return hr == 0;
    }

    public static CleanActionResultDto MoveToRecycleBin(IEnumerable<string> paths)
    {
        return DeletePaths(paths, useRecycleBin: true);
    }

    public static CleanActionResultDto DeletePaths(IEnumerable<string> paths, bool useRecycleBin)
    {
        long freed = 0;
        int removed = 0;
        int failed = 0;
        int skippedInUse = 0;
        var errors = new List<string>();

        var validPaths = paths
            .Where(p => !string.IsNullOrWhiteSpace(p))
            .Select(Path.GetFullPath)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Where(p => File.Exists(p) || Directory.Exists(p))
            .ToList();

        var allowed = new List<string>(validPaths.Count);
        foreach (var path in validPaths)
        {
            if (IsCriticalSystemPath(path))
            {
                failed++;
                errors.Add($"Blocked protected system path: {path}");
            }
            else
            {
                allowed.Add(path);
            }
        }

        if (allowed.Count == 0)
        {
            return new CleanActionResultDto(0, 0, failed, useRecycleBin, errors, 0);
        }

        if (useRecycleBin)
        {
            // Fast path: batch paths in groups of 80 for SHFileOperationW (1 kernel shell call per batch)
            foreach (var chunk in allowed.Chunk(80))
            {
                var sizeMap = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
                foreach (var p in chunk) sizeMap[p] = EstimatePathSize(p);

                if (SendBatchToRecycleBin(chunk))
                {
                    foreach (var p in chunk)
                    {
                        if (!File.Exists(p) && !Directory.Exists(p))
                        {
                            freed += sizeMap[p];
                            removed++;
                        }
                        else
                        {
                            skippedInUse++;
                        }
                    }
                    continue;
                }

                // Batch hit a locked file or long path: fall back per-item so unlocked items still succeed
                foreach (var p in chunk)
                {
                    if (SendSingleToRecycleBin(p) && !File.Exists(p) && !Directory.Exists(p))
                    {
                        freed += sizeMap[p];
                        removed++;
                    }
                    else if (Directory.Exists(p))
                    {
                        // Recursively recycle/clean unlocked files inside partially-locked directory
                        var sub = CleanDirectoryTree(p, useRecycleBin: true);
                        freed += sub.FreedBytes;
                        removed += sub.RemovedCount;
                        skippedInUse += sub.SkippedInUseCount;
                    }
                    else
                    {
                        skippedInUse++;
                    }
                }
            }
        }
        else
        {
            Parallel.ForEach(allowed, path =>
            {
                if (Directory.Exists(path))
                {
                    var sub = CleanDirectoryTree(path, useRecycleBin: false);
                    Interlocked.Add(ref freed, sub.FreedBytes);
                    Interlocked.Add(ref removed, sub.RemovedCount);
                    Interlocked.Add(ref skippedInUse, sub.SkippedInUseCount);
                    try
                    {
                        if (Directory.Exists(path) && !Directory.EnumerateFileSystemEntries(path).Any())
                            Directory.Delete(path, false);
                    }
                    catch { }
                }
                else if (File.Exists(path))
                {
                    long len = 0;
                    try
                    {
                        var fi = new FileInfo(path);
                        len = fi.Length;
                        if ((fi.Attributes & FileAttributes.ReadOnly) != 0)
                            fi.Attributes = FileAttributes.Normal;
                        fi.Delete();
                        Interlocked.Add(ref freed, len);
                        Interlocked.Increment(ref removed);
                    }
                    catch
                    {
                        Interlocked.Increment(ref skippedInUse);
                    }
                }
            });
        }

        return new CleanActionResultDto(freed, removed, failed, useRecycleBin, errors, skippedInUse);
    }

    public static CleanActionResultDto CleanDirectoryTree(
        string dirPath,
        bool useRecycleBin,
        string? filePattern = null,
        IReadOnlyCollection<string>? excludePrefixes = null)
    {
        if (!Directory.Exists(dirPath))
            return new CleanActionResultDto(0, 0, 0, useRecycleBin, new List<string>(), 0, 0);

        long freed = 0;
        int removed = 0;
        int skippedInUse = 0;
        int accessDenied = 0;
        var errors = new List<string>();

        var fileOpts = new EnumerationOptions
        {
            RecurseSubdirectories = filePattern is null,
            IgnoreInaccessible = true,
            AttributesToSkip = FileAttributes.ReparsePoint
        };

        List<FileInfo> files;
        try
        {
            files = new DirectoryInfo(dirPath)
                .EnumerateFiles(filePattern ?? "*", fileOpts)
                .Where(f => !IsExcludedPrefix(f.FullName, excludePrefixes))
                .ToList();
        }
        catch (UnauthorizedAccessException)
        {
            return new CleanActionResultDto(0, 0, 1, useRecycleBin, new List<string> { $"Administrator permission required: {dirPath}" }, 0, 1);
        }
        catch (Exception ex)
        {
            return new CleanActionResultDto(0, 0, 1, useRecycleBin, new List<string> { ex.Message }, 0, 0);
        }

        if (useRecycleBin && files.Count > 0 && files.Count <= 250 && filePattern is null)
        {
            foreach (var chunk in files.Select(f => f.FullName).Chunk(80))
            {
                var lengths = chunk.ToDictionary(p => p, p =>
                {
                    try { return new FileInfo(p).Length; } catch { return 0L; }
                });
                if (SendBatchToRecycleBin(chunk))
                {
                    foreach (var p in chunk)
                    {
                        if (!File.Exists(p))
                        {
                            freed += lengths[p];
                            removed++;
                        }
                        else skippedInUse++;
                    }
                }
                else
                {
                    foreach (var p in chunk)
                    {
                        if (SendSingleToRecycleBin(p) && !File.Exists(p))
                        {
                            freed += lengths[p];
                            removed++;
                        }
                        else skippedInUse++;
                    }
                }
            }
        }
        else
        {
            Parallel.ForEach(files, new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount }, fi =>
            {
                try
                {
                    long len = fi.Length;
                    if ((fi.Attributes & (FileAttributes.ReadOnly | FileAttributes.Hidden | FileAttributes.System)) != 0)
                        fi.Attributes = FileAttributes.Normal;
                    fi.Delete();
                    Interlocked.Add(ref freed, len);
                    Interlocked.Increment(ref removed);
                }
                catch (UnauthorizedAccessException)
                {
                    Interlocked.Increment(ref accessDenied);
                }
                catch (IOException)
                {
                    Interlocked.Increment(ref skippedInUse);
                }
                catch
                {
                    Interlocked.Increment(ref skippedInUse);
                }
            });
        }

        if (filePattern is null)
        {
            // Remove emptied subdirectories bottom-up
            try
            {
                var dirs = Directory.EnumerateDirectories(dirPath, "*", new EnumerationOptions
                {
                    RecurseSubdirectories = true,
                    IgnoreInaccessible = true,
                    AttributesToSkip = FileAttributes.ReparsePoint
                })
                .Where(d => !IsExcludedPrefix(d, excludePrefixes))
                .OrderByDescending(d => d.Length)
                .ToList();

                foreach (var d in dirs)
                {
                    try
                    {
                        if (!Directory.EnumerateFileSystemEntries(d).Any())
                            Directory.Delete(d, false);
                    }
                    catch { }
                }
            }
            catch { }
        }

        return new CleanActionResultDto(freed, removed, 0, useRecycleBin, errors, skippedInUse, accessDenied);
    }

    private static bool IsExcludedPrefix(string fullPath, IReadOnlyCollection<string>? excludePrefixes)
    {
        if (excludePrefixes is null || excludePrefixes.Count == 0) return false;
        foreach (var prefix in excludePrefixes)
        {
            if (string.IsNullOrWhiteSpace(prefix)) continue;
            if (fullPath.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }

    private static bool SendBatchToRecycleBin(IReadOnlyList<string> paths)
    {
        if (paths.Count == 0) return true;
        // SHFileOperationW expects single-null between paths and double-null at end
        string multiNull = string.Join("\0", paths) + "\0\0";
        nint ptr = Marshal.StringToHGlobalUni(multiNull);
        try
        {
            var op = new SHFILEOPSTRUCTW
            {
                hwnd = nint.Zero,
                wFunc = FO_DELETE,
                pFrom = ptr,
                pTo = nint.Zero,
                fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI,
                fAnyOperationsAborted = false,
                hNameMappings = nint.Zero,
                lpszProgressTitle = null
            };
            int result = SHFileOperationW(ref op);
            return result == 0 && !op.fAnyOperationsAborted;
        }
        finally
        {
            Marshal.FreeHGlobal(ptr);
        }
    }

    private static bool SendSingleToRecycleBin(string path)
    {
        // SHFileOperation expects double-null-terminated string
        string doubleNull = path + "\0\0";
        nint ptr = Marshal.StringToHGlobalUni(doubleNull);
        try
        {
            var op = new SHFILEOPSTRUCTW
            {
                hwnd = nint.Zero,
                wFunc = FO_DELETE,
                pFrom = ptr,
                pTo = nint.Zero,
                fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI,
                fAnyOperationsAborted = false,
                hNameMappings = nint.Zero,
                lpszProgressTitle = null
            };
            int result = SHFileOperationW(ref op);
            return result == 0 && !op.fAnyOperationsAborted;
        }
        finally
        {
            Marshal.FreeHGlobal(ptr);
        }
    }

    public static bool IsCriticalSystemPath(string path)
    {
        var norm = Path.GetFullPath(path).TrimEnd('\\').ToLowerInvariant();
        if (norm.Length <= 3 && norm.EndsWith(':')) return true; // Drive root like C:
        var winDir = Environment.GetFolderPath(Environment.SpecialFolder.Windows).TrimEnd('\\').ToLowerInvariant();
        var sys32 = Path.Combine(winDir, "system32");
        var prog = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles).TrimEnd('\\').ToLowerInvariant();
        var prog86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86).TrimEnd('\\').ToLowerInvariant();
        var userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile).TrimEnd('\\').ToLowerInvariant();

        string[] exactProtected = { winDir, sys32, prog, prog86, userProfile, @"c:\users", @"c:\programdata" };
        return exactProtected.Any(p => !string.IsNullOrEmpty(p) && norm == p);
    }

    public static long EstimatePathSize(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                var fi = new FileInfo(path);
                return fi.Length;
            }
            if (Directory.Exists(path))
            {
                long sum = 0;
                var opts = new EnumerationOptions
                {
                    RecurseSubdirectories = true,
                    IgnoreInaccessible = true,
                    AttributesToSkip = FileAttributes.ReparsePoint
                };
                foreach (var f in new DirectoryInfo(path).EnumerateFiles("*", opts))
                {
                    sum += f.Length;
                }
                return sum;
            }
        }
        catch
        {
            // Best-effort estimate
        }
        return 0;
    }
}
