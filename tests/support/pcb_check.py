"""Independent checks of CircuitLab's PCB exports, with third-party parsers (not our code):
  kiutils  - reads the .kicad_pcb the way KiCad's own file format is documented
  pygerber - parses and renders the Gerber layers
Usage: python3 -I pcb_check.py <dir with board.kicad_pcb and the fab files> <board name>
Prints one JSON object. Exit code 2 if a parser is missing."""
import json, os, re, sys
try:
    from kiutils.board import Board
    from pygerber.gerberx3.api.v2 import GerberFile
    from PIL import Image
except Exception as e:  # pragma: no cover
    print(json.dumps({"missing": str(e)})); sys.exit(2)

d, name = sys.argv[1], sys.argv[2]
out = {}
b = Board.from_file(os.path.join(d, "board.kicad_pcb"))
out["kicad"] = {
    "version": b.version,
    "nets": sorted(n.name for n in b.nets if n.name),
    "footprints": sorted((f.properties.get("Reference") if hasattr(f, "properties") and isinstance(f.properties, dict) and f.properties.get("Reference") else next((t.text for t in f.graphicItems if getattr(t, "type", None) == "reference"), "?"), f.libId, round(f.position.X, 4), round(f.position.Y, 4), f.position.angle or 0, len(f.pads)) for f in b.footprints),
    "segments": len([t for t in b.traceItems if type(t).__name__ == "Segment"]),
    "vias": len([t for t in b.traceItems if type(t).__name__ == "Via"]),
    "pad_nets": sorted(f"{p.number}:{p.net.name if p.net else ''}" for f in b.footprints for p in f.pads),
}

def layer(suffix):
    path = next(os.path.join(d, f) for f in os.listdir(d) if f.endswith(suffix))
    p = GerberFile.from_str(open(path).read()).parse()
    return p, p.get_info()

edge, ei = layer("Edge_Cuts.gm1")
out["edge"] = {"min_x": float(ei.min_x_mm), "min_y": float(ei.min_y_mm), "w": float(ei.width_mm), "h": float(ei.height_mm)}

DPMM = 40
holes = []
drl = open(next(os.path.join(d, f) for f in os.listdir(d) if f.endswith("PTH.drl"))).read()
tools, cur = {}, None
for line in drl.splitlines():
    m = re.match(r"^T(\d+)C([\d.]+)$", line)
    if m: tools[m.group(1)] = float(m.group(2)); continue
    m = re.match(r"^T(\d+)$", line)
    if m: cur = m.group(1); continue
    m = re.match(r"^X(-?[\d.]+)Y(-?[\d.]+)$", line)
    if m and cur in tools: holes.append((float(m.group(1)), float(m.group(2)), tools[cur]))
out["holes"] = len(holes)

for side in ("F_Cu.gtl", "B_Cu.gbl"):
    p, info = layer(side)
    png = os.path.join(d, side + ".png")
    p.render_raster(png, dpmm=DPMM)
    im = Image.open(png).convert("RGB")
    def copper(x, y):
        px = int(round((x - float(info.min_x_mm)) * DPMM)); py = int(round((float(info.max_y_mm) - y) * DPMM))
        if not (0 <= px < im.size[0] and 0 <= py < im.size[1]): return False
        return sum(im.getpixel((px, py))) > 60
    bad = []
    for (x, y, dd) in holes:
        r = dd / 2 + 0.05  # just outside the hole: the annular ring must be copper all round
        ring = all(copper(x + r * c, y + r * s) for c, s in ((1, 0), (-1, 0), (0, 1), (0, -1), (0.7071, 0.7071), (-0.7071, -0.7071)))
        if not (copper(x, y) and ring): bad.append([x, y, dd])
    out[side] = {"misaligned": bad, "bbox": [float(info.min_x_mm), float(info.min_y_mm), float(info.max_x_mm), float(info.max_y_mm)]}
print(json.dumps(out))
