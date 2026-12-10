"""Independent 3MF check with trimesh (not our code). Usage: python3 -I threemf_check.py file.3mf
Every object in the file must be watertight on its own (3MF requires manifold meshes). Prints JSON:
objects, all_watertight, total volume (mm^3), overall extents."""
import json, sys
try:
    import trimesh
except Exception as e:
    print(json.dumps({"missing": str(e)})); sys.exit(2)
scene = trimesh.load(sys.argv[1], force="scene", process=False)
geoms = list(scene.dump()) if hasattr(scene, "dump") else [scene]
lo = [min(g.bounds[0][i] for g in geoms) for i in range(3)]
hi = [max(g.bounds[1][i] for g in geoms) for i in range(3)]
print(json.dumps({"objects": len(geoms), "all_watertight": all(bool(g.is_watertight) for g in geoms), "volume": float(sum(g.volume for g in geoms)), "extents": [hi[i] - lo[i] for i in range(3)]}))
