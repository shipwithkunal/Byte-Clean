using System.Diagnostics;
using ByteClean.Engine.Models;
using Microsoft.Win32;

namespace ByteClean.Engine.Services;

public static class PrivacyCleaner
{
    public static List<PrivacyItemDto> Scan()
    {
        var items = new List<PrivacyItemDto>();
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);

        bool chromeRunning = IsProcessRunning("chrome");
        bool edgeRunning = IsProcessRunning("msedge");
        bool braveRunning = IsProcessRunning("brave");
        bool ffRunning = IsProcessRunning("firefox");

        void CheckChromium(string idPrefix, string appName, string profileDir, bool running)
        {
            if (!Directory.Exists(profileDir)) return;
            AddPrivacyFile(items, $"{idPrefix}-history", appName, "Browsing History",
                Path.Combine(profileDir, "History"), running, "Removes visited URLs & download history.", true);
            AddPrivacyFile(items, $"{idPrefix}-cookies", appName, "Cookies & Site Data",
                Path.Combine(profileDir, "Network", "Cookies"), running, "Signs you out of active websites.", false);
            AddPrivacyFile(items, $"{idPrefix}-webdata", appName, "Autofill & Form Data",
                Path.Combine(profileDir, "Web Data"), running, "Removes saved form autofill entries.", false);
            AddPrivacyFile(items, $"{idPrefix}-topsites", appName, "Top Sites & Shortcuts",
                Path.Combine(profileDir, "Top Sites"), running, "Clears frequent site tiles.", true);
            AddPrivacyDir(items, $"{idPrefix}-sessions", appName, "Session Tabs",
                Path.Combine(profileDir, "Sessions"), running, "Clears open/recent tab session state.", false);
        }

        CheckChromium("chrome", "Google Chrome", Path.Combine(localAppData, "Google", "Chrome", "User Data", "Default"), chromeRunning);
        CheckChromium("edge", "Microsoft Edge", Path.Combine(localAppData, "Microsoft", "Edge", "User Data", "Default"), edgeRunning);
        CheckChromium("brave", "Brave Browser", Path.Combine(localAppData, "BraveSoftware", "Brave-Browser", "User Data", "Default"), braveRunning);

        var ffProfiles = Path.Combine(appData, "Mozilla", "Firefox", "Profiles");
        if (Directory.Exists(ffProfiles))
        {
            foreach (var prof in Directory.EnumerateDirectories(ffProfiles))
            {
                var pName = Path.GetFileName(prof);
                AddPrivacyFile(items, $"ff-{pName}-places", $"Firefox ({pName})", "History & Bookmarks DB",
                    Path.Combine(prof, "places.sqlite"), ffRunning, "Browsing history database (caution: also stores bookmarks).", false);
                AddPrivacyFile(items, $"ff-{pName}-cookies", $"Firefox ({pName})", "Cookies",
                    Path.Combine(prof, "cookies.sqlite"), ffRunning, "Signs you out of sites.", false);
                AddPrivacyFile(items, $"ff-{pName}-forms", $"Firefox ({pName})", "Form History",
                    Path.Combine(prof, "formhistory.sqlite"), ffRunning, "Removes saved search & form inputs.", true);
            }
        }

        // Windows privacy traces
        AddPrivacyDir(items, "win-recent", "Windows Explorer", "Recent Documents & Quick Access",
            Path.Combine(appData, "Microsoft", "Windows", "Recent"), false,
            "Clears recently opened file shortcuts.", true);

        int runMruCount = CountRegistryValues(@"Software\Microsoft\Windows\CurrentVersion\Explorer\RunMRU");
        if (runMruCount > 0)
        {
            items.Add(new PrivacyItemDto(
                Id: "win-run-mru",
                AppName: "Windows Shell",
                DataType: "Win+R Run History",
                Path: @"HKCU\...\Explorer\RunMRU",
                Size: runMruCount * 128L,
                FileCount: runMruCount,
                BrowserRunning: false,
                RiskNote: "Clears commands typed in the Windows Run dialog.",
                SelectedByDefault: true
            ));
        }

        items.Add(new PrivacyItemDto(
            Id: "win-dns-cache",
            AppName: "Windows Network",
            DataType: "DNS Resolver Cache",
            Path: "ipconfig /flushdns",
            Size: 0,
            FileCount: 1,
            BrowserRunning: false,
            RiskNote: "Flushes cached domain lookups locally.",
            SelectedByDefault: true
        ));

        return items;
    }

    public static CleanActionResultDto Clean(IEnumerable<string> ids)
    {
        var all = Scan().ToDictionary(i => i.Id, StringComparer.OrdinalIgnoreCase);
        long freed = 0;
        int removed = 0;
        int failed = 0;
        var errors = new List<string>();
        var filesToDelete = new List<string>();

        foreach (var id in ids)
        {
            if (!all.TryGetValue(id, out var item)) continue;
            if (item.Id == "win-run-mru")
            {
                try
                {
                    using var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\RunMRU", writable: true);
                    if (key is not null)
                    {
                        foreach (var v in key.GetValueNames()) key.DeleteValue(v, false);
                    }
                    removed++;
                }
                catch (Exception ex) { failed++; errors.Add(ex.Message); }
                continue;
            }

            if (item.Id == "win-dns-cache")
            {
                try
                {
                    var psi = new ProcessStartInfo("ipconfig", "/flushdns")
                    {
                        CreateNoWindow = true,
                        UseShellExecute = false
                    };
                    using var proc = Process.Start(psi);
                    proc?.WaitForExit(3000);
                    removed++;
                }
                catch (Exception ex) { failed++; errors.Add(ex.Message); }
                continue;
            }

            if (item.BrowserRunning)
            {
                failed++;
                errors.Add($"{item.AppName} is currently running. Close it before cleaning {item.DataType}.");
                continue;
            }

            if (Directory.Exists(item.Path))
            {
                try { filesToDelete.AddRange(Directory.EnumerateFileSystemEntries(item.Path)); }
                catch (Exception ex) { failed++; errors.Add(ex.Message); }
            }
            else if (File.Exists(item.Path))
            {
                filesToDelete.Add(item.Path);
            }
        }

        if (filesToDelete.Count > 0)
        {
            var res = RecycleBinHelper.DeletePaths(filesToDelete, useRecycleBin: true);
            freed += res.FreedBytes;
            removed += res.RemovedCount;
            failed += res.FailedCount;
            errors.AddRange(res.Errors);
        }

        return new CleanActionResultDto(freed, removed, failed, true, errors);
    }

    private static void AddPrivacyFile(List<PrivacyItemDto> list, string id, string app, string dataType,
        string path, bool running, string note, bool selectedByDefault)
    {
        if (!File.Exists(path)) return;
        long len = 0;
        try { len = new FileInfo(path).Length; } catch { }
        list.Add(new PrivacyItemDto(id, app, dataType, path, len, 1, running, note, selectedByDefault));
    }

    private static void AddPrivacyDir(List<PrivacyItemDto> list, string id, string app, string dataType,
        string path, bool running, string note, bool selectedByDefault)
    {
        if (!Directory.Exists(path)) return;
        long len = 0;
        int count = 0;
        try
        {
            foreach (var f in new DirectoryInfo(path).EnumerateFiles("*", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true }))
            {
                len += f.Length;
                count++;
            }
        }
        catch { }
        if (count == 0) return;
        list.Add(new PrivacyItemDto(id, app, dataType, path, len, count, running, note, selectedByDefault));
    }

    private static int CountRegistryValues(string subKey)
    {
        try
        {
            using var k = Registry.CurrentUser.OpenSubKey(subKey);
            return k?.GetValueNames().Count(n => n != "MRUList") ?? 0;
        }
        catch { return 0; }
    }

    private static bool IsProcessRunning(string name)
    {
        try { return Process.GetProcessesByName(name).Length > 0; }
        catch { return false; }
    }
}
