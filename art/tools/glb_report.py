"""Summarise cache glbs: nodes, extras on the root, animations (duration, channels), textures, triangle count.  python glb_report.py export/cache_*.glb"""
import struct, json, sys
def rep(p):
    b = open(p, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); acc = j['accessors']
    tris = 0
    for m in j['meshes']:
        for pr in m['primitives']:
            if 'indices' in pr: tris += acc[pr['indices']]['count'] // 3
    root = [nd for nd in j['nodes'] if nd.get('extras')]
    anims = {}
    for a in j.get('animations', []):
        d = max(acc[s['input']]['max'][0] for s in a['samplers']); anims[a['name']] = (round(d, 3), len(a['channels']), sorted({j['nodes'][c['target']['node']]['name'] for c in a['channels']}))
    imgs = [(i.get('mimeType'), j['bufferViews'][i['bufferView']]['byteLength']) for i in j.get('images', [])]
    return dict(file=p, bytes=len(b), tris=tris, nodes=[nd['name'] for nd in j['nodes']], root_extras=root[0]['extras'] if root else None, root=root[0]['name'] if root else None,
                animations=anims, images=imgs, ext=j.get('extensionsUsed'))
if __name__ == "__main__":
    for p in sys.argv[1:]:
        r = rep(p); print(json.dumps(r, default=str)[:1800])
