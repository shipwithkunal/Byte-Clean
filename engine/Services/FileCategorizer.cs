using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public static class FileCategorizer
{
    private static readonly HashSet<string> VideoExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "mp4", "mov", "mkv", "avi", "webm", "m4v", "wmv", "flv", "ts", "mts"
    };

    private static readonly HashSet<string> ImageExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "jpg", "jpeg", "png", "gif", "heic", "webp", "tif", "tiff", "bmp", "raw",
        "cr2", "nef", "arw", "dng", "psd", "svg", "ico", "avif"
    };

    private static readonly HashSet<string> AudioExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "mp3", "wav", "flac", "aac", "m4a", "ogg", "opus", "aiff", "wma"
    };

    private static readonly HashSet<string> ArchiveExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "zip", "tar", "gz", "tgz", "bz2", "xz", "zst", "7z", "rar", "dmg", "iso",
        "img", "pkg", "deb", "rpm", "msi", "cab", "vhd", "vhdx"
    };

    private static readonly HashSet<string> DocumentExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "txt",
        "md", "rtf", "epub", "csv", "log", "xml"
    };

    private static readonly HashSet<string> CodeExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "rs", "c", "h", "cpp", "hpp", "js", "ts", "tsx", "jsx", "py", "go",
        "java", "kt", "swift", "rb", "php", "cs", "json", "toml", "yaml", "yml",
        "html", "css", "scss", "sh", "ps1", "sql", "o", "a", "rlib", "rmeta",
        "pyc", "class", "jar", "wasm", "pdb", "obj", "lib"
    };

    private static readonly HashSet<string> AppExt = new(StringComparer.OrdinalIgnoreCase)
    {
        "exe", "dll", "so", "dylib", "app", "appimage", "apk", "ipa", "msix", "appx", "sys"
    };

    public static FileCategory FromName(string name)
    {
        var ext = Path.GetExtension(name);
        if (string.IsNullOrEmpty(ext)) return FileCategory.Other;
        var clean = ext.TrimStart('.');
        if (VideoExt.Contains(clean)) return FileCategory.Video;
        if (ImageExt.Contains(clean)) return FileCategory.Image;
        if (AudioExt.Contains(clean)) return FileCategory.Audio;
        if (ArchiveExt.Contains(clean)) return FileCategory.Archive;
        if (DocumentExt.Contains(clean)) return FileCategory.Document;
        if (CodeExt.Contains(clean)) return FileCategory.Code;
        if (AppExt.Contains(clean)) return FileCategory.App;
        return FileCategory.Other;
    }

    public static FileCategory Of(DiskTree tree, int nodeId)
    {
        var node = tree.Nodes[nodeId];
        return node.Kind == NodeKind.Dir ? FileCategory.Folder : FromName(node.Name);
    }

    public static List<CategoryTotalDto> ComputeTotals(DiskTree tree, int startId)
    {
        var map = new Dictionary<FileCategory, (long size, long files)>();
        foreach (var id in tree.Descendants(startId))
        {
            var node = tree.Nodes[id];
            if (node.Kind == NodeKind.Dir) continue;
            var cat = FromName(node.Name);
            map.TryGetValue(cat, out var cur);
            map[cat] = (cur.size + node.Size, cur.files + 1);
        }

        return map
            .Where(kv => kv.Value.files > 0)
            .OrderByDescending(kv => kv.Value.size)
            .Select(kv => new CategoryTotalDto(kv.Key, kv.Value.size, kv.Value.files))
            .ToList();
    }
}
