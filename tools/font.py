"""One small font file for all four apps: Anek Latin (OFL), weights 400 to 800, with the rupee sign added from its extended set."""
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
import sys
src, out = sys.argv[1], sys.argv[2]
a = TTFont(f"{src}/anek-latin-latin-wght-normal.woff2")
b = TTFont(f"{src}/anek-latin-latin-ext-wght-normal.woff2")
print([(x.axisTag, x.minValue, x.defaultValue, x.maxValue) for x in a["fvar"].axes])
for t in (a, b):
    for tag in t.keys():
        if tag != "GlyphOrder": t[tag]  # read every table before the glyph list changes
    t["gvar"].variations
name, new = b.getBestCmap()[0x20B9], "rupee.in"
g = b["glyf"][name]
assert not g.isComposite(), "composite"
order = a.getGlyphOrder() + [new]
a.setGlyphOrder(order)
a["glyf"].glyphs[new] = g
a["glyf"].glyphOrder = order
a["hmtx"][new] = b["hmtx"][name]
a["gvar"].variations[new] = b["gvar"].variations[name]
if "HVAR" in a: del a["HVAR"]
for t in a["cmap"].tables:
    if t.isUnicode(): t.cmap[0x20B9] = new
small = instancer.instantiateVariableFont(a, {"wght": (400, 500, 800)})
opts = subset.Options()
opts.layout_features = ["kern", "liga", "mark", "mkmk", "ccmp", "locl", "tnum", "lnum"]
opts.flavor = "woff2"
opts.name_IDs = [0, 1, 2, 4, 6, 13, 14]
s = subset.Subsetter(opts)
want = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100)) | {0x20B9, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2212, 0x2190, 0x2192, 0x2039, 0x203A}
s.populate(unicodes=want)
s.subset(small)
small.flavor = "woff2"
small.save(out)
f = TTFont(out)
print(len(f.getGlyphOrder()), "glyphs", [hex(c) for c in want if c not in f.getBestCmap()])
h = f["hhea"]; o = f["OS/2"]
print("upm", f["head"].unitsPerEm, "asc", h.ascent, h.descent, h.lineGap, "typo", o.sTypoAscender, o.sTypoDescender, "cap", getattr(o, "sCapHeight", 0))
print(sorted({r.FeatureTag for r in f["GSUB"].table.FeatureList.FeatureRecord}) if "GSUB" in f else "")
