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
        var errors = new List<string>();

        foreach (var rawPath in paths.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(rawPath)) continue;
            var path = Path.GetFullPath(rawPath);
            if (!File.Exists(path) && !Directory.Exists(path)) continue;

            if (IsCriticalSystemPath(path))
            {
                failed++;
                errors.Add($"Blocked protected system path: {path}");
                continue;
            }

            long size = EstimatePathSize(path);
            try
            {
                if (useRecycleBin)
                {
                    if (SendSingleToRecycleBin(path))
                    {
                        freed += size;
                        removed++;
                    }
                    else
                    {
                        failed++;
                        errors.Add($"Could not recycle: {path}");
                    }
                }
                else
                {
                    if (Directory.Exists(path))
                    {
                        Directory.Delete(path, recursive: true);
                    }
                    else if (File.Exists(path))
                    {
                        File.SetAttributes(path, FileAttributes.Normal);
                        File.Delete(path);
                    }
                    freed += size;
                    removed++;
                }
            }
            catch (Exception ex)
            {
                failed++;
                errors.Add($"{path}: {ex.Message}");
            }
        }

        return new CleanActionResultDto(freed, removed, failed, useRecycleBin, errors);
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
