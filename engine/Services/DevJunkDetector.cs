using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public interface IJunkDetector
{
    string Name { get; }
    string Description { get; }
    bool Matches(DiskTree tree, int nodeId);
}

public sealed record ProjectArtifactDetector(
    string Folder,
    string[] NextTo,
    string[] Contains,
    string Description
) : IJunkDetector
{
    public string Name => Folder;

    public bool Matches(DiskTree tree, int nodeId)
    {
        var node = tree.Nodes[nodeId];
        if (node.Kind != NodeKind.Dir || !string.Equals(node.Name, Folder, StringComparison.OrdinalIgnoreCase))
            return false;
        if (node.ParentId is null) return false;
        int parentId = node.ParentId.Value;

        if (!HasChild(tree, parentId, NextTo)) return false;
        if (!HasChild(tree, nodeId, Contains)) return false;
        return !DevJunkDetector.IsOffLimits(tree, parentId);
    }

    private static bool HasChild(DiskTree tree, int folderId, string[] names)
    {
        if (names.Length == 0) return true;
        foreach (var childId in tree.Nodes[folderId].Children)
        {
            var childName = tree.Nodes[childId].Name;
            foreach (var n in names)
            {
                if (string.Equals(childName, n, StringComparison.OrdinalIgnoreCase))
                    return true;
            }
        }
        return false;
    }
}

public sealed record ProjectArtifactByExtensionDetector(
    string Folder,
    string[] NextToExtensions,
    string Description
) : IJunkDetector
{
    public string Name => Folder;

    public bool Matches(DiskTree tree, int nodeId)
    {
        var node = tree.Nodes[nodeId];
        if (node.Kind != NodeKind.Dir || !string.Equals(node.Name, Folder, StringComparison.OrdinalIgnoreCase))
            return false;
        if (node.ParentId is null) return false;
        int parentId = node.ParentId.Value;

        bool foundProject = false;
        foreach (var siblingId in tree.Nodes[parentId].Children)
        {
            var sib = tree.Nodes[siblingId];
            if (sib.Kind != NodeKind.File) continue;
            var ext = Path.GetExtension(sib.Name);
            if (NextToExtensions.Any(e => string.Equals(ext, e, StringComparison.OrdinalIgnoreCase)))
            {
                foundProject = true;
                break;
            }
        }
        return foundProject && !DevJunkDetector.IsOffLimits(tree, parentId);
    }
}

public sealed record KnownCacheDetector(
    string Name,
    string[] SuffixSegments,
    string Description
) : IJunkDetector
{
    public bool Matches(DiskTree tree, int nodeId)
    {
        var node = tree.Nodes[nodeId];
        if (node.Kind != NodeKind.Dir || node.ParentId is null) return false;
        if (!string.Equals(node.Name, SuffixSegments[^1], StringComparison.OrdinalIgnoreCase))
            return false;

        int? cur = nodeId;
        for (int i = SuffixSegments.Length - 1; i >= 0; i--)
        {
            if (cur is null) return false;
            if (!string.Equals(tree.Nodes[cur.Value].Name, SuffixSegments[i], StringComparison.OrdinalIgnoreCase))
                return false;
            cur = tree.Nodes[cur.Value].ParentId;
        }
        return true;
    }
}

public static class DevJunkDetector
{
    private static readonly string[] JsPkg = { "package.json" };
    private static readonly string[] JsLocks =
    {
        "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb"
    };
    private static readonly string[] GradleFiles =
    {
        "build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts"
    };
    private static readonly string[] DotNetExts = { ".csproj", ".fsproj", ".vbproj" };

    // Safety guard matching Roomy's OFF_LIMITS + Windows system/toolchain roots
    private static readonly string[][] OffLimitsRuns =
    {
        new[] { "node_modules" },
        new[] { "site-packages" },
        new[] { "dist-packages" },
        new[] { "mise", "installs" },
        new[] { ".nvm", "versions" },
        new[] { "nvm" },
        new[] { "fnm", "node-versions" },
        new[] { ".fnm", "node-versions" },
        new[] { "pnpm", "global" },
        new[] { ".bun", "install" },
        new[] { ".pyenv", "versions" },
        new[] { ".rustup" },
        new[] { ".pub-cache" },
        new[] { "fvm", "versions" },
        new[] { "Android", "sdk" },
        new[] { "google-cloud-sdk" },
        new[] { ".vscode", "extensions" },
        new[] { ".vscode-server" },
        new[] { ".cursor", "extensions" },
        new[] { "Program Files" },
        new[] { "Program Files (x86)" },
        new[] { "Windows" },
        new[] { "$Recycle.Bin" },
        new[] { ".Trash" }
    };

    public static IReadOnlyList<IJunkDetector> DefaultDetectors() => new IJunkDetector[]
    {
        new ProjectArtifactDetector("node_modules", JsLocks, Array.Empty<string>(),
            "JavaScript packages. Run `npm install` or `pnpm install` to restore."),
        new ProjectArtifactDetector("target", new[] { "Cargo.toml" }, Array.Empty<string>(),
            "Rust Cargo build output. Rebuilt by `cargo build`."),
        new ProjectArtifactByExtensionDetector("bin", DotNetExts,
            ".NET build output folder. Rebuilt by `dotnet build`."),
        new ProjectArtifactByExtensionDetector("obj", DotNetExts,
            ".NET intermediate build folder. Rebuilt by `dotnet restore` / `dotnet build`."),
        new ProjectArtifactDetector(".venv", Array.Empty<string>(), new[] { "pyvenv.cfg" },
            "Python virtual environment. Recreate with `python -m venv`."),
        new ProjectArtifactDetector("venv", Array.Empty<string>(), new[] { "pyvenv.cfg" },
            "Python virtual environment. Recreate with `python -m venv`."),
        new ProjectArtifactDetector("__pycache__", Array.Empty<string>(), Array.Empty<string>(),
            "Compiled Python bytecode. Python regenerates it automatically."),
        new ProjectArtifactDetector(".pytest_cache", Array.Empty<string>(), Array.Empty<string>(),
            "Pytest cache folder. Regenerated on next test run."),
        new ProjectArtifactDetector(".mypy_cache", Array.Empty<string>(), Array.Empty<string>(),
            "Mypy type-check cache."),
        new ProjectArtifactDetector(".ruff_cache", Array.Empty<string>(), Array.Empty<string>(),
            "Ruff linter cache."),
        new ProjectArtifactDetector(".next", JsPkg, Array.Empty<string>(),
            "Next.js build cache. Regenerated by `next dev` / `next build`."),
        new ProjectArtifactDetector(".nuxt", JsPkg, Array.Empty<string>(),
            "Nuxt build output."),
        new ProjectArtifactDetector(".svelte-kit", JsPkg, Array.Empty<string>(),
            "SvelteKit build output."),
        new ProjectArtifactDetector(".parcel-cache", JsPkg, Array.Empty<string>(),
            "Parcel bundler cache."),
        new ProjectArtifactDetector(".turbo", JsPkg, Array.Empty<string>(),
            "Turborepo local build cache."),
        new ProjectArtifactDetector("build", GradleFiles, Array.Empty<string>(),
            "Gradle build output. Rebuilt by `gradle build`."),
        new ProjectArtifactDetector(".gradle", GradleFiles, Array.Empty<string>(),
            "Gradle per-project cache."),
        new ProjectArtifactDetector("Pods", new[] { "Podfile" }, Array.Empty<string>(),
            "CocoaPods dependencies. Restored via `pod install`."),
        new ProjectArtifactDetector(".dart_tool", new[] { "pubspec.yaml" }, Array.Empty<string>(),
            "Dart/Flutter tool output. Restored via `flutter pub get`."),
        new ProjectArtifactDetector(".zig-cache", new[] { "build.zig" }, Array.Empty<string>(),
            "Zig build cache."),
        new KnownCacheDetector("npm cache", new[] { ".npm", "_cacache" },
            "Global npm download cache."),
        new KnownCacheDetector("npm cache (Windows)", new[] { "AppData", "Local", "npm-cache" },
            "Global Windows npm cache."),
        new KnownCacheDetector("pnpm store", new[] { "AppData", "Local", "pnpm", "store" },
            "Global pnpm content-addressable store."),
        new KnownCacheDetector("Yarn cache", new[] { "AppData", "Local", "Yarn", "Cache" },
            "Global Yarn download cache."),
        new KnownCacheDetector("Cargo registry", new[] { ".cargo", "registry" },
            "Downloaded Rust crates cache."),
        new KnownCacheDetector("Gradle caches", new[] { ".gradle", "caches" },
            "Downloaded Gradle dependencies."),
        new KnownCacheDetector("pip cache", new[] { "AppData", "Local", "pip", "Cache" },
            "Downloaded Python pip wheels and archives."),
        new KnownCacheDetector("uv cache", new[] { "AppData", "Local", "uv", "cache" },
            "Python uv package manager cache."),
        new KnownCacheDetector("NuGet cache", new[] { ".nuget", "packages" },
            "Global NuGet package cache (restored by `dotnet restore`)."),
        new KnownCacheDetector("NuGet HTTP cache", new[] { "AppData", "Local", "NuGet", "v3-cache" },
            "NuGet v3 HTTP download cache.")
    };

    public static bool IsOffLimits(DiskTree tree, int nodeId)
    {
        var segments = new List<string>();
        int? cur = nodeId;
        while (cur.HasValue)
        {
            var n = tree.Nodes[cur.Value];
            if (n.ParentId is null)
            {
                // Also split root path segments so scanning C:\Program Files still protects it
                var rootParts = n.Name.Split(new[] { '\\', '/' }, StringSplitOptions.RemoveEmptyEntries);
                for (int i = rootParts.Length - 1; i >= 0; i--)
                    segments.Add(rootParts[i]);
                break;
            }
            segments.Add(n.Name);
            cur = n.ParentId;
        }
        segments.Reverse();

        foreach (var run in OffLimitsRuns)
        {
            if (segments.Count < run.Length) continue;
            for (int i = 0; i <= segments.Count - run.Length; i++)
            {
                bool match = true;
                for (int j = 0; j < run.Length; j++)
                {
                    if (!string.Equals(segments[i + j], run[j], StringComparison.OrdinalIgnoreCase))
                    {
                        match = false;
                        break;
                    }
                }
                if (match) return true;
            }
        }
        return false;
    }

    public static List<DevJunkItemDto> Find(DiskTree tree, int startId, IReadOnlyList<IJunkDetector>? detectors = null)
    {
        detectors ??= DefaultDetectors();
        var found = new List<DevJunkItemDto>();
        var stack = new Stack<int>();
        stack.Push(startId);

        while (stack.Count > 0)
        {
            var id = stack.Pop();
            foreach (var childId in tree.Nodes[id].Children)
            {
                var child = tree.Nodes[childId];
                if (child.Kind != NodeKind.Dir) continue;

                IJunkDetector? matched = null;
                foreach (var d in detectors)
                {
                    if (d.Matches(tree, childId))
                    {
                        matched = d;
                        break;
                    }
                }

                if (matched is not null)
                {
                    var fullPath = tree.GetFullPath(childId);
                    var projectName = tree.Nodes[id].ParentId is null ? tree.Nodes[id].Name : tree.Nodes[id].Name;
                    found.Add(new DevJunkItemDto(
                        Id: childId,
                        Kind: matched.Name,
                        ProjectName: projectName,
                        Description: matched.Description,
                        Path: fullPath,
                        Size: child.Size
                    ));
                }
                else
                {
                    // Don't recurse into matched junk folder so nested node_modules aren't double counted
                    stack.Push(childId);
                }
            }
        }

        found.Sort((a, b) => b.Size.CompareTo(a.Size));
        return found;
    }
}
