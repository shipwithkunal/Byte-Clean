using System.Diagnostics;
using ByteClean.Engine.Models;
using Microsoft.Win32;

namespace ByteClean.Engine.Services;

public static class AppUninstaller
{
    public static List<InstalledAppDto> ListApps(bool includeSystem = false)
    {
        var map = new Dictionary<string, InstalledAppDto>(StringComparer.OrdinalIgnoreCase);

        ReadUninstallHive(map, Registry.LocalMachine, @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", includeSystem);
        ReadUninstallHive(map, Registry.LocalMachine, @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall", includeSystem);
        ReadUninstallHive(map, Registry.CurrentUser, @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", includeSystem);

        return map.Values
            .OrderByDescending(a => a.EstimatedSizeBytes)
            .ThenBy(a => a.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public static (bool started, string message) LaunchUninstall(string id)
    {
        var app = ListApps(true).FirstOrDefault(a => a.Id == id);
        if (app is null) return (false, "Application entry not found.");

        var raw = !string.IsNullOrWhiteSpace(app.UninstallString) ? app.UninstallString : app.QuietUninstallString;
        if (string.IsNullOrWhiteSpace(raw)) return (false, "No uninstaller command registered for this app.");

        try
        {
            var (exe, args) = SplitCommand(raw);
            var psi = new ProcessStartInfo(exe, args) { UseShellExecute = true };
            Process.Start(psi);
            return (true, $"Launched uninstaller for {app.Name}.");
        }
        catch (Exception ex)
        {
            return (false, $"Failed to launch uninstaller: {ex.Message}");
        }
    }

    public static List<string> FindOrphanAppFolders()
    {
        var apps = ListApps(true);
        var installedNames = apps
            .Select(a => a.Name.ToLowerInvariant())
            .ToList();
        var installedPublishers = apps
            .Select(a => a.Publisher.ToLowerInvariant())
            .Where(p => p.Length > 3)
            .ToHashSet();

        var candidates = new List<string>();
        var ignore = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Microsoft", "Windows", "Temp", "Packages", "Programs", "ConnectedDevicesPlatform",
            "D3DSCache", "Publishers", "PeerDistRepub", "MicrosoftEdge", "Google", "Mozilla",
            "NuGet", "npm-cache", "pip", "uv", "Yarn", "pnpm", "CrashDumps", "IconCache",
            "ElevatedDiagnostics", "squirrel", "VirtualStore"
        };

        foreach (var root in new[]
        {
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)
        })
        {
            if (string.IsNullOrEmpty(root) || !Directory.Exists(root)) continue;
            try
            {
                foreach (var dir in Directory.EnumerateDirectories(root))
                {
                    var name = Path.GetFileName(dir);
                    if (ignore.Contains(name) || name.StartsWith('.')) continue;
                    var lower = name.ToLowerInvariant();
                    bool matchesApp = installedNames.Any(n => n.Contains(lower) || lower.Contains(n.Split(' ')[0]));
                    bool matchesPub = installedPublishers.Any(p => p.Contains(lower) || lower.Contains(p.Split(' ')[0]));
                    if (!matchesApp && !matchesPub)
                    {
                        candidates.Add(dir);
                    }
                }
            }
            catch { }
        }
        return candidates.Take(60).ToList();
    }

    private static void ReadUninstallHive(
        Dictionary<string, InstalledAppDto> map, RegistryKey hive, string subKeyPath, bool includeSystem)
    {
        try
        {
            using var root = hive.OpenSubKey(subKeyPath);
            if (root is null) return;

            foreach (var subName in root.GetSubKeyNames())
            {
                try
                {
                    using var sub = root.OpenSubKey(subName);
                    if (sub is null) continue;
                    var displayName = sub.GetValue("DisplayName")?.ToString()?.Trim();
                    if (string.IsNullOrWhiteSpace(displayName)) continue;

                    bool sysComp = Convert.ToInt32(sub.GetValue("SystemComponent") ?? 0) == 1;
                    if (sysComp && !includeSystem) continue;

                    var uninstall = sub.GetValue("UninstallString")?.ToString() ?? string.Empty;
                    var quietUninstall = sub.GetValue("QuietUninstallString")?.ToString() ?? string.Empty;
                    if (string.IsNullOrWhiteSpace(uninstall) && string.IsNullOrWhiteSpace(quietUninstall)) continue;

                    long estKb = 0;
                    if (sub.GetValue("EstimatedSize") is int kb) estKb = kb;
                    else if (long.TryParse(sub.GetValue("EstimatedSize")?.ToString(), out var parsedKb)) estKb = parsedKb;

                    var publisher = sub.GetValue("Publisher")?.ToString()?.Trim() ?? "Unknown";
                    var version = sub.GetValue("DisplayVersion")?.ToString()?.Trim() ?? "";
                    var installDate = FormatInstallDate(sub.GetValue("InstallDate")?.ToString());
                    var installLoc = sub.GetValue("InstallLocation")?.ToString()?.Trim() ?? "";

                    if (!map.ContainsKey(displayName))
                    {
                        map[displayName] = new InstalledAppDto(
                            Id: $"{hive.Name}:{subName}",
                            Name: displayName,
                            Publisher: publisher,
                            Version: version,
                            EstimatedSizeBytes: estKb * 1024L,
                            InstallDate: installDate,
                            InstallLocation: installLoc,
                            UninstallString: uninstall,
                            QuietUninstallString: quietUninstall,
                            RegistryPath: $@"{hive.Name}\{subKeyPath}\{subName}",
                            IsSystemComponent: sysComp
                        );
                    }
                }
                catch { }
            }
        }
        catch { }
    }

    private static string FormatInstallDate(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.Length != 8) return raw ?? "";
        return $"{raw[..4]}-{raw[4..6]}-{raw[6..8]}";
    }

    private static (string exe, string args) SplitCommand(string cmd)
    {
        cmd = cmd.Trim();
        if (cmd.StartsWith('"'))
        {
            int end = cmd.IndexOf('"', 1);
            if (end > 1)
            {
                return (cmd.Substring(1, end - 1), cmd[(end + 1)..].Trim());
            }
        }
        // Handle MsiExec.exe /I{GUID}
        int idx = cmd.IndexOf(' ');
        if (idx > 0 && File.Exists(cmd[..idx]) || cmd.StartsWith("MsiExec", StringComparison.OrdinalIgnoreCase))
        {
            return idx > 0 ? (cmd[..idx], cmd[(idx + 1)..].Trim()) : (cmd, "");
        }
        return (cmd, "");
    }
}
