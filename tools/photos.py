# Crops the collected photos to 720x540 (4:3) WebP and writes them to web/public/food.
# Usage: python3 -I tools/photos.py SOURCE_DIR [tall]     ("tall" makes only the tall ones)
#        python3 -I tools/photos.py small                 (the round ones on the home screen, from the photos already here)
import sys, os
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "public", "food")
if sys.argv[1:] == ["small"]:
    os.makedirs(os.path.join(OUT, "small"), exist_ok=True)
    total = 0
    for name in sorted(f for f in os.listdir(OUT) if f.endswith(".webp") and not f.startswith("hero-")):
        im = Image.open(os.path.join(OUT, name)).convert("RGB")
        w, h = im.size
        f = os.path.join(OUT, "small", name)
        im.crop(((w - h) // 2, 0, (w + h) // 2, h)).resize((264, 264), Image.LANCZOS).save(f, "WEBP", quality=76, method=6)
        total += os.path.getsize(f)
    print(total // 1024, "KB of small photos")
    sys.exit()
S = sys.argv[1]
P = "mcp-remote-browser-blob-"
U = {
 "veg-biryani": ("1798288050051-64x9zi-f2f87365", None), "chicken-biryani": ("1798288076305-bnn2w5-0dbac6b3", None),
 "handi-biryani": ("1798288076305-zctwjh-2590a13c", None), "mutton-biryani": ("1798288076305-43g4ym-3dcabed2", None),
 "butter-chicken": ("1798288076306-2yrcdj-765c6c78", None), "chicken-curry": ("1798288076306-462x9v-4e3f116d", None),
 "curry-spread": ("1798288076306-o0a0sy-66858915", None), "paneer-butter": ("1798288076306-yw5ot9-c92a8c77", None),
 "dumplings": ("1798288081566-ys2gre-51d8bb89", None), "momo-platter": ("1798288081566-q0pdqw-289c13ce", None),
 "chowmein": ("1798288081566-eeo6an-6fbcfa9f", None), "noodles": ("1798288081567-yzl55s-b2b10db8", None),
 "chicken-roll": ("1798288081567-qibap1-df38a785", None), "chicken-tikka": ("1798288081567-tkoedq-3eeba35b", None),
 "roast-chicken": ("1798288081567-u6ele9-e465260c", None), "paneer-tikka": ("1798288110210-gz43vx-2538e9ee", None),
 "steel-thali": ("1798288110210-d6pd5y-74363514", None), "brass-thali": ("1798288603589-1qgmpv-2c4bd0ed", (640, 10, 1400, 580)),
 "masala-dosa": ("1798288110210-v3sv8l-7f19c6c5", None), "idli": ("1798288110211-wf23rx-85cf5b75", None),
 "fried-chicken": ("1798288110211-08unke-4f5398be", None), "fried-rice": ("1798288110211-t13yic-b1e40058", None),
 "samosa": ("1798288114182-10ffww-18195a3f", None), "pav-bhaji": ("1798288114182-xmcjwk-3bbc299a", None),
 "gulab-jamun": ("1798288114183-75lx50-a7eb8e02", None), "cheese-pizza": ("1798288114183-s13ysk-0716b2c0", None),
 "burger": ("1798288114183-yvjbcs-86c570a2", None), "sandwich": ("1798288114183-fxxz01-ec3da0ed", None),
 "fries": ("1798288114184-yoth5g-fddc753b", None), "chocolate-cake": ("1798288118575-pwv9fv-73b62474", None),
 "ice-cream": ("1798288118575-q8jw5z-46f19b06", None), "black-tea": ("1798288118575-c8yaof-3f941b74", None),
 "iced-coffee": ("1798288118575-1a9991-65b0bc86", None), "orange-juice": ("1798288118576-2cpjs3-1c7659db", None),
 "tomato-soup": ("1798288118576-rinsid-0f8478e0", None), "salad": ("1798288118576-elqzsf-4a83daba", None),
 "chicken-pizza": ("1798288163601-yh4z6o-a43b4466", None), "steamed-rice": ("1798288163602-o5mho2-7cb1dd8d", None),
 "chocolate-shake": ("1798288163602-0yvqgo-1dd56e74", None), "steamed-momo": ("1798288163602-o92f2u-d9ef8dfa", None),
 "samosa-platter": ("1798288163603-ud88tm-6208a9f8", None), "wings": ("1798288168578-xf1ol2-2ec8d252", None),
 "chilli-chicken": ("1798288168579-4kjgo4-4462b749", None), "sundae": ("1798288168579-efuho3-06e93d4b", None),
 "brownie": ("1798288168579-hp4wn4-09b0e6b6", None), "pasta": ("1798288168579-2k7m9k-e2e30091", None),
 "paneer-rice": ("1798288168579-pwyesv-76d7000d", None), "pav-bhaji-butter": ("1798288168580-9ob6uh-01832662", None),
 # Wikimedia Commons, 1000x800 screenshots: (left, top, right, bottom)
 "luchi": ("1798288222326-k2nqh6-46738b87", (166, 300, 700, 730)), "alur-dom": ("1798288222326-k2nqh6-46738b87", (190, 4, 560, 290)),
 "kosha-mangsho": ("1798288222326-r8v3wv-73411fd4", (130, 80, 910, 640)), "rosogolla": ("1798288222327-xeeufn-8862361a", (30, 128, 750, 668)),
 "sandesh": ("1798288339199-01vn5o-65edb507", (20, 50, 980, 750)), "mishti-doi": ("1798288292318-r6dt9t-cf524683", (56, 90, 944, 756)),
 "macher-jhol": ("1798288268634-vqr3mc-6365befd", (118, 326, 640, 717)), "egg-roll": ("1798288225285-u10mej-4c8b8ef9", (130, 120, 900, 700)),
 "kulhad-chai": ("1798288603589-j2xj2j-40ad29cb", (470, 262, 960, 630)), "aloo-paratha": ("1798288339199-7wwoaw-55a11de5", (90, 90, 950, 735)),
 "egg-curry": ("1798288292318-67ka4c-f5c618f8", (80, 95, 940, 740)), "phuchka": ("1798288382816-ix3ks7-55d08d97", (60, 40, 900, 670)),
 "chingri-malai": ("1798288404031-qncq0v-8d1c4f02", (202, 170, 798, 617)),
}
# Unsplash again, 1000x1150: the opening photo of the customer app and the top of a dish's panel. Listed in lib/core/photos.js too.
TALL = {
 "mutton-biryani": "1798315311478-k9emff-382a3d4e", "handi-biryani": "1798315351030-y21iy9-978e92df",
 "chicken-biryani": "1798315351031-rlau11-46492512", "butter-chicken": "1798315351031-vwe9of-7719d27f",
 "paneer-butter": "1798315351031-lgum78-3f117934", "paneer-tikka": "1798315351032-rynl9p-d323b78a",
 "brass-thali": "1798315351032-nd8amu-bf2995fb", "masala-dosa": "1798315351032-k70gnz-9977a297",
 "samosa": "1798315357473-nvdyrj-0bda1e4d", "steamed-momo": "1798315357474-irgdbo-f12b854f",
 "cheese-pizza": "1798315357474-ogw1rw-9c75444f", "burger": "1798315357475-2pgg6n-842d3cab",
 "chowmein": "1798315357475-5nttvr-b5621023", "chocolate-cake": "1798315357475-qiq0w1-0fa1de85",
 "chicken-roll": "1798315357475-abi2vs-5ebb5bbe", "idli": "1798315371674-nhyymq-16957012",
 "pav-bhaji": "1798315371675-xzq0rh-9f905153", "chilli-chicken": "1798315371675-18t7g2-f42dd0c8",
 "sundae": "1798315371675-5k0qe8-3e021383", "gulab-jamun": "1798315371676-byig95-43949c6f",
 "fried-chicken": "1798315371676-km3pt1-318413be",
}
os.makedirs(os.path.join(OUT, "tall"), exist_ok=True)
size = 0
for name, x in TALL.items():
    im = Image.open(os.path.join(S, P + x + ".jpg")).convert("RGB")
    w, h = im.size
    f = os.path.join(OUT, "tall", name + ".webp")
    im.crop((3, 3, w - 3, h - 3)).resize((960, 1104), Image.LANCZOS).save(f, "WEBP", quality=72, method=6)
    size += os.path.getsize(f)
print(len(TALL), "tall photos", size // 1024, "KB")
if sys.argv[2:] == ["tall"]: sys.exit()
W, H = 720, 540
def fit(im, box):
    im = im.convert("RGB")
    if box: im = im.crop(box)
    w, h = im.size
    r = W / H
    if w / h > r: nw = int(h * r); x = (w - nw) // 2; im = im.crop((x, 0, x + nw, h))
    else: nh = int(w / r); y = (h - nh) // 2; im = im.crop((0, y, w, y + nh))
    return im.resize((W, H), Image.LANCZOS)
total = 0
for name, (x, box) in U.items():
    im = fit(Image.open(os.path.join(S, P + x + ".jpg")), box)
    f = os.path.join(OUT, name + ".webp")
    im.save(f, "WEBP", quality=74, method=6)
    total += os.path.getsize(f)
HERO = {"hero-paneer": ("1798288601693-2xlfv9-36bbc686", None, 1280), "hero-samosa": ("1798288601694-ajm4jn-fa318418", None, 1280)}
for name, (x, box, w) in HERO.items():
    im = Image.open(os.path.join(S, P + x + ".jpg")).convert("RGB")
    if box: im = im.crop(box)
    im = im.resize((w, round(im.size[1] * w / im.size[0])), Image.LANCZOS)
    f = os.path.join(OUT, name + ".webp"); im.save(f, "WEBP", quality=76, method=6); total += os.path.getsize(f)
print(len(U) + len(HERO), "photos", total // 1024, "KB")
