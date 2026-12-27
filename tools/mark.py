"""Draws Agamani's brand into web/src/shared/mark.js: the pot on wheels, and the name in Baloo Da 2 ExtraBold (OFL) letters.
Run it after changing a shape, then tools/icons.mjs for the app icons and the share picture.
Usage: pip install skia-pathops fonttools brotli && npm pack @fontsource/baloo-da-2 && tar xf fontsource-*.tgz
       python3 tools/mark.py package/files/baloo-da-2-latin-800-normal.woff2"""
import sys
from pathlib import Path
import pathops
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

num = lambda v: f"{v:.2f}".rstrip("0").rstrip(".").replace("-0.", "-.").replace("0.", ".", 1) if abs(v) < 1 and v else f"{v:.2f}".rstrip("0").rstrip(".")
K = 0.5523


def circle(x, y, r):
    p, k = pathops.Path(), r * K
    p.moveTo(x + r, y)
    p.cubicTo(x + r, y + k, x + k, y + r, x, y + r)
    p.cubicTo(x - k, y + r, x - r, y + k, x - r, y)
    p.cubicTo(x - r, y - k, x - k, y - r, x, y - r)
    p.cubicTo(x + k, y - r, x + r, y - k, x + r, y)
    p.close()
    return p


def shape(*steps):
    p = pathops.Path()
    for name, *a in steps:
        getattr(p, name)(*a)
    return p


def line(width, *steps):
    p = shape(*steps)
    p.stroke(width, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    p.convertConicsToQuads()
    return p


def soft(p, by):
    """The same shape with its corners rounded."""
    edge = pathops.Path(p)
    edge.stroke(by, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    edge.convertConicsToQuads()
    return pathops.op(p, edge, pathops.PathOp.UNION)


def join(*parts):
    out = pathops.Path()
    for p in parts:
        out = pathops.op(out, p, pathops.PathOp.UNION)
    return out


def cut(p, *holes):
    for h in holes:
        p = pathops.op(p, h, pathops.PathOp.DIFFERENCE)
    return p


def svg(p, move=(0, 0)):
    pen = SVGPathPen(None, num)
    p.draw(TransformPen(pen, (1, 0, 0, 1, *move)))
    return pen.getCommands()


# ---------- the pot, on a square of 100 ----------
WHEELS = [(38.6, 82.4), (69.4, 82.4)]
lid = soft(shape(("moveTo", 33.4, 33.2), ("cubicTo", 35, 25.4, 43, 21.2, 54, 21.2), ("cubicTo", 65, 21.2, 73, 25.4, 74.6, 33.2), ("close",)), 3.2)
rim = line(8.8, ("moveTo", 29.4, 42.4), ("lineTo", 78.6, 42.4))
belly = soft(shape(("moveTo", 35.4, 52), ("lineTo", 72.6, 52), ("cubicTo", 78.6, 55.6, 82, 60.8, 82, 66.5), ("cubicTo", 82, 77.2, 69.5, 85.9, 54, 85.9), ("cubicTo", 38.5, 85.9, 26, 77.2, 26, 66.5), ("cubicTo", 26, 60.8, 29.4, 55.6, 35.4, 52), ("close",)), 3.2)
smile = line(4.8, ("moveTo", 44, 61.2), ("quadTo", 54, 71.4, 64, 61.2))
body = cut(join(circle(54, 16.4, 5), lid, rim, belly), smile, *(circle(x, y, 11.2) for x, y in WHEELS))
lines = join(*(line(4.8, ("moveTo", a, y), ("lineTo", b, y)) for a, b, y in ((10.4, 17.2, 57), (5.6, 15.6, 67.4), (11.6, 20.4, 77.8))))
wheel = cut(circle(0, 0, 7.6), circle(0, 0, 2.8))
tyre = cut(wheel, *(circle(x, y, 1.15) for x, y in ((0, -5.2), (4.5, 2.6), (-4.5, 2.6))))  # small holes, so turning shows
POT = (3.2, 11.4, 83.6, 90)

# ---------- the name ----------
font = TTFont(sys.argv[1])
glyphs, cmap, hmtx, scale = font.getGlyphSet(), font.getBestCmap(), font["hmtx"], 100 / font["head"].unitsPerEm
pen, box, x = SVGPathPen(None, num), None, 0
for ch in "agamani":
    g, at = cmap[ord(ch)], (scale, 0, 0, -scale, x, 0)
    glyphs[g].draw(TransformPen(pen, at))
    b = BoundsPen(None)
    glyphs[g].draw(TransformPen(b, at))
    box = b.bounds if box is None else (min(box[0], b.bounds[0]), min(box[1], b.bounds[1]), max(box[2], b.bounds[2]), max(box[3], b.bounds[3]))
    x += hmtx[g][0] * scale
name = pen.getCommands()

# ---------- both on one line ----------
tall, gap, middle = 96, 17, -30
k = tall / (POT[3] - POT[1])
right = (POT[2] - POT[0]) * k + gap - box[0]
top = middle - tall / 2
whole = (0, min(top, box[1]), right + box[2], max(top + tall, box[3]))
view = lambda b: " ".join(num(v) for v in (b[0], b[1], b[2] - b[0], b[3] - b[1]))
out = f'''// Agamani's brand: a smiling cooking pot on wheels, and the name in Baloo Da 2 ExtraBold letters (OFL). Drawn by tools/mark.py.
/** The pot. Its smile and the gaps round its wheels are real holes, so it works on any colour. */
export const POT = {{
  box: "{view(POT)}",
  body: "{svg(body)}",
  lines: "{svg(lines)}",
  wheels: {str([list(w) for w in WHEELS])},
  wheel: "{svg(wheel)}",
  tyre: "{svg(tyre)}"
}};
export const NAME = {{
  box: "{view(box)}",
  path: "{name}"
}};
/** The pot and the name on one line. */
export const BRAND = {{
  box: "{view(whole)}",
  pot: "translate({num(-POT[0] * k)} {num(top - POT[1] * k)}) scale({num(k)})",
  name: "translate({num(right)} 0)"
}};

/** The same drawings as plain markup, for icons, the opening screen and pages without React. */
export const potShape = ({{ fill = "#fff", wheel = "#ff9a24", tyre = false }} = {{}}) =>
  `<path class="pot-lines" fill="${{fill}}" d="${{POT.lines}}"/><path class="pot-body" fill="${{fill}}" d="${{POT.body}}"/>` +
  POT.wheels
    .map(
      at =>
        `<g transform="translate(${{at.join(" ")}})"><path class="pot-wheel" fill="${{wheel}}" d="${{tyre ? POT.tyre : POT.wheel}}"/></g>`
    )
    .join("");
export const brandShape = ({{ fill = "#fff", ...rest }} = {{}}) =>
  `<g transform="${{BRAND.pot}}">${{potShape({{ fill, ...rest }})}}</g><path class="brand-name" transform="${{BRAND.name}}" fill="${{fill}}" d="${{NAME.path}}"/>`;
'''
Path(__file__).parent.parent.joinpath("web/src/shared/mark.js").write_text(out)
print("wrote mark.js,", len(out), "bytes")
