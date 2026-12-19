using ByteClean.Engine.Models;

namespace ByteClean.Engine.Services;

public sealed record TreemapRect(double X, double Y, double W, double H)
{
    public double Area => W * H;
}

public sealed record TreemapOptions(
    int MaxDepth = 8,
    double MinSide = 3.0,
    double Padding = 1.5,
    double Header = 16.0,
    double LabelWidth = 64.0,
    double LabelHeight = 40.0
);

public static class TreemapLayout
{
    public static List<TreemapRect> Squarify(IReadOnlyList<double> sizes, TreemapRect rect)
    {
        double total = sizes.Sum();
        if (sizes.Count == 0 || total <= 0.0 || rect.Area <= 0.0)
        {
            return Enumerable.Repeat(new TreemapRect(rect.X, rect.Y, 0.0, 0.0), sizes.Count).ToList();
        }

        double scale = rect.Area / total;
        var areas = sizes.Select(s => s * scale).ToArray();
        var result = new List<TreemapRect>(areas.Length);
        var free = rect;
        int start = 0;

        while (start < areas.Length)
        {
            double side = Math.Min(free.W, free.H);
            if (side <= 0)
            {
                while (result.Count < areas.Length)
                    result.Add(new TreemapRect(free.X, free.Y, 0, 0));
                break;
            }

            int end = start + 1;
            double sum = areas[start];
            double current = Worst(areas, start, end, sum, side);

            while (end < areas.Length)
            {
                double nextSum = sum + areas[end];
                double next = Worst(areas, start, end + 1, nextSum, side);
                if (next > current) break;
                sum = nextSum;
                current = next;
                end++;
            }

            free = LayRow(areas, start, end, sum, free, result);
            start = end;
        }

        return result;
    }

    private static double Worst(double[] areas, int start, int end, double sum, double side)
    {
        double min = double.MaxValue;
        double max = 0.0;
        for (int i = start; i < end; i++)
        {
            double a = areas[i];
            if (a < min) min = a;
            if (a > max) max = a;
        }
        if (min <= 0 || sum <= 0 || side <= 0) return double.MaxValue;
        double sum2 = sum * sum;
        double side2 = side * side;
        return Math.Max(side2 * max / sum2, sum2 / (side2 * min));
    }

    private static TreemapRect LayRow(double[] areas, int start, int end, double sum, TreemapRect free, List<TreemapRect> outRects)
    {
        if (free.W >= free.H)
        {
            double thickness = free.H > 0 ? sum / free.H : 0;
            double y = free.Y;
            for (int i = start; i < end; i++)
            {
                double h = thickness > 0 ? areas[i] / thickness : 0;
                outRects.Add(new TreemapRect(free.X, y, thickness, h));
                y += h;
            }
            return new TreemapRect(free.X + thickness, free.Y, Math.Max(0, free.W - thickness), free.H);
        }
        else
        {
            double thickness = free.W > 0 ? sum / free.W : 0;
            double x = free.X;
            for (int i = start; i < end; i++)
            {
                double w = thickness > 0 ? areas[i] / thickness : 0;
                outRects.Add(new TreemapRect(x, free.Y, w, thickness));
                x += w;
            }
            return new TreemapRect(free.X, free.Y + thickness, free.W, Math.Max(0, free.H - thickness));
        }
    }

    public static List<TreemapTileDto> ComputeLayout(DiskTree tree, int folderId, double width, double height, TreemapOptions? options = null)
    {
        options ??= new TreemapOptions();
        var tiles = new List<TreemapTileDto>(256);
        string rootPath = tree.GetFullPath(folderId);
        LayoutChildren(tree, folderId, rootPath, new TreemapRect(0, 0, width, height), 1, options, tiles, maxTiles: 1800);
        return tiles;
    }

    private static void LayoutChildren(
        DiskTree tree,
        int folderId,
        string folderPath,
        TreemapRect rect,
        int depth,
        TreemapOptions opt,
        List<TreemapTileDto> tiles,
        int maxTiles)
    {
        if (depth > opt.MaxDepth || tiles.Count >= maxTiles) return;

        var children = tree.Nodes[folderId].Children
            .Where(c => tree.Nodes[c].Size > 0)
            .ToList();
        if (children.Count == 0) return;

        var sizes = children.Select(c => (double)tree.Nodes[c].Size).ToList();
        var rects = Squarify(sizes, rect);

        for (int i = 0; i < children.Count; i++)
        {
            if (tiles.Count >= maxTiles) break;
            var childId = children[i];
            var r = rects[i];
            if (r.W < opt.MinSide || r.H < opt.MinSide) continue;

            var node = tree.Nodes[childId];
            var fullPath = Path.Combine(folderPath, node.Name);
            tiles.Add(new TreemapTileDto(
                Id: childId,
                Name: node.Name,
                Path: fullPath,
                Category: FileCategorizer.Of(tree, childId),
                Size: node.Size,
                FileCount: node.FileCount,
                HasChildren: node.Children.Count > 0,
                Depth: depth,
                X: Math.Round(r.X, 2),
                Y: Math.Round(r.Y, 2),
                W: Math.Round(r.W, 2),
                H: Math.Round(r.H, 2)
            ));

            if (node.Children.Count == 0) continue;

            double top = (r.W >= opt.LabelWidth && r.H >= opt.LabelHeight) ? opt.Header : opt.Padding;
            var inner = new TreemapRect(
                r.X + opt.Padding,
                r.Y + top,
                r.W - 2.0 * opt.Padding,
                r.H - top - opt.Padding
            );
            if (inner.W >= opt.MinSide && inner.H >= opt.MinSide)
            {
                LayoutChildren(tree, childId, fullPath, inner, depth + 1, opt, tiles, maxTiles);
            }
        }
    }
}
