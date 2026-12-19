using System.Diagnostics;
using ByteClean.Engine.Models;
using Microsoft.Win32;

namespace ByteClean.Engine.Services;

public static class StartupManager
{
    private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunOnceKeyPath = @"Software\Microsoft\Windows\CurrentVersion\RunOnce";
    private const string ApprovedRunPath = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    private const string ApprovedStartupFolderPath = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder";

    public static List<StartupEntryDto> ListEntries()
    {
        var entries = new List<StartupEntryDto>();

        ReadRunKey(entries, Registry.CurrentUser, "HKCU", RunKeyPath, ApprovedRunPath, "Current User");
        ReadRunKey(entries, Registry.LocalMachine, "HKLM", RunKeyPath, ApprovedRunPath, "All Users");
        ReadRunKey(entries, Registry.LocalMachine, "HKLM32", @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run",
            @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32", "All Users (32-bit)");
        ReadRunKey(entries, Registry.CurrentUser, "HKCU-Once", RunOnceKeyPath, ApprovedRunPath, "RunOnce");

        ReadStartupFolder(entries, Environment.GetFolderPath(Environment.SpecialFolder.Startup),
            Registry.CurrentUser, ApprovedStartupFolderPath, "Startup Folder (User)");
        ReadStartupFolder(entries, Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup),
            Registry.LocalMachine, ApprovedStartupFolderPath, "Startup Folder (Common)");

        return entries
            .OrderByDescending(e => e.Impact == "High")
            .ThenByDescending(e => e.Enabled)
            .ThenBy(e => e.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public static bool SetEnabled(string id, bool enabled)
    {
        var entries = ListEntries();
        var item = entries.FirstOrDefault(e => e.Id == id);
        if (item is null) return false;

        if (item.Location.StartsWith("Startup Folder", StringComparison.OrdinalIgnoreCase))
        {
            var root = item.Scope == "Startup Folder (Common)" ? Registry.LocalMachine : Registry.CurrentUser;
            return WriteStartupApproved(root, ApprovedStartupFolderPath, item.RegistryValueName, enabled);
        }
        else
        {
            var root = item.RegistryKey.StartsWith("HKLM", StringComparison.OrdinalIgnoreCase)
                ? Registry.LocalMachine
                : Registry.CurrentUser;
            var approvedSubKey = item.RegistryKey.StartsWith("HKLM32", StringComparison.OrdinalIgnoreCase)
                ? @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32"
                : ApprovedRunPath;
            return WriteStartupApproved(root, approvedSubKey, item.RegistryValueName, enabled);
        }
    }

    private static bool WriteStartupApproved(RegistryKey hive, string subKey, string valueName, bool enabled)
    {
        try
        {
            using var key = hive.CreateSubKey(subKey, writable: true);
            if (key is null) return false;
            var data = new byte[12];
            data[0] = enabled ? (byte)0x02 : (byte)0x03;
            if (!enabled)
            {
                BitConverter.GetBytes(DateTime.UtcNow.ToFileTimeUtc()).CopyTo(data, 4);
            }
            key.SetValue(valueName, data, RegistryValueKind.Binary);
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static void ReadRunKey(
        List<StartupEntryDto> list, RegistryKey hive, string hiveTag,
        string subKeyPath, string approvedPath, string scope)
    {
        try
        {
            using var runKey = hive.OpenSubKey(subKeyPath);
            if (runKey is null) return;
            using var approvedKey = hive.OpenSubKey(approvedPath);

            foreach (var name in runKey.GetValueNames())
            {
                var cmd = runKey.GetValue(name)?.ToString();
                if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(cmd)) continue;

                bool enabled = ReadApprovedState(approvedKey, name);
                var exePath = ExtractExePath(cmd);
                var publisher = GetPublisher(exePath);
                var impact = EstimateImpact(name, cmd, exePath);

                list.Add(new StartupEntryDto(
                    Id: $"{hiveTag}:{name}",
                    Name: name,
                    Publisher: publisher,
                    Command: cmd,
                    Location: $@"{hiveTag}\{subKeyPath}",
                    Scope: scope,
                    Impact: impact,
                    Enabled: enabled,
                    RegistryKey: $@"{hiveTag}\{subKeyPath}",
                    RegistryValueName: name
                ));
            }
        }
        catch { }
    }

    private static void ReadStartupFolder(
        List<StartupEntryDto> list, string folderPath, RegistryKey hive, string approvedPath, string scope)
    {
        if (string.IsNullOrEmpty(folderPath) || !Directory.Exists(folderPath)) return;
        try
        {
            using var approvedKey = hive.OpenSubKey(approvedPath);
            foreach (var file in Directory.EnumerateFiles(folderPath))
            {
                var fileName = Path.GetFileName(file);
                if (string.Equals(fileName, "desktop.ini", StringComparison.OrdinalIgnoreCase)) continue;
                bool enabled = ReadApprovedState(approvedKey, fileName);
                list.Add(new StartupEntryDto(
                    Id: $"FOLDER:{scope}:{fileName}",
                    Name: Path.GetFileNameWithoutExtension(file),
                    Publisher: GetPublisher(file),
                    Command: file,
                    Location: scope,
                    Scope: scope,
                    Impact: EstimateImpact(fileName, file, file),
                    Enabled: enabled,
                    RegistryKey: scope,
                    RegistryValueName: fileName
                ));
            }
        }
        catch { }
    }

    private static bool ReadApprovedState(RegistryKey? approvedKey, string valueName)
    {
        if (approvedKey is null) return true;
        try
        {
            if (approvedKey.GetValue(valueName) is byte[] bytes && bytes.Length >= 1)
            {
                // 0x02 or 0x06 = enabled; odd values like 0x03 / 0x07 = disabled
                return (bytes[0] % 2) == 0;
            }
        }
        catch { }
        return true;
    }

    private static string ExtractExePath(string cmd)
    {
        cmd = cmd.Trim();
        if (cmd.StartsWith('"'))
        {
            int end = cmd.IndexOf('"', 1);
            if (end > 1) return cmd.Substring(1, end - 1);
        }
        int space = cmd.IndexOf(' ');
        return space > 0 ? cmd.Substring(0, space) : cmd;
    }

    private static string GetPublisher(string exePath)
    {
        try
        {
            if (!string.IsNullOrWhiteSpace(exePath) && File.Exists(exePath))
            {
                var info = FileVersionInfo.GetVersionInfo(exePath);
                if (!string.IsNullOrWhiteSpace(info.CompanyName)) return info.CompanyName.Trim();
            }
        }
        catch { }
        return "Unknown Publisher";
    }

    private static string EstimateImpact(string name, string cmd, string exePath)
    {
        var lower = $"{name} {cmd}".ToLowerInvariant();
        string[] heavyHints =
        {
            "docker", "teams", "steam", "epic", "discord", "spotify", "onedrive",
            "adobe", "creative cloud", "slack", "zoom", "update", "chrome", "edge", "javaw", "electron"
        };
        if (heavyHints.Any(h => lower.Contains(h))) return "High";
        try
        {
            if (File.Exists(exePath) && new FileInfo(exePath).Length > 15_000_000) return "High";
        }
        catch { }
        if (lower.Contains("tray") || lower.Contains("helper") || lower.Contains("sync")) return "Medium";
        return "Low";
    }
}
