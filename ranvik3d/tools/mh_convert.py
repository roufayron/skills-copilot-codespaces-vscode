# MakeHuman (CC0) -> compact browser package for the Ranvik character system.
# Output: public/assets/char/human.json + human.bin
import json, os, sys, glob, re
import numpy as np

MH = '/home/user/makehumancommunity/makehuman/makehuman/data'
MPFB = '/home/user/makehumancommunity/mpfb2/src/mpfb/data'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'char')
os.makedirs(OUT, exist_ok=True)
S = 0.1  # decimetres -> metres

# ---------------------------------------------------------------- base mesh
V, VT, faces = [], [], []  # faces: (group, [(v, vt)...])
group = None
for line in open(f'{MH}/3dobjs/base.obj'):
    if line.startswith('v '):
        V.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('vt '):
        VT.append([float(x) for x in line.split()[1:3]])
    elif line.startswith('g '):
        group = line.split()[1]
    elif line.startswith('f '):
        fv = [tuple(int(a) - 1 for a in w.split('/')[:2]) for w in line.split()[1:]]
        faces.append((group, fv))
V = np.array(V, np.float32) * S
VT = np.array(VT, np.float32)
NV = len(V)
print('verts', NV, 'uvs', len(VT), 'faces', len(faces))

groups_v = {}
for g, fv in faces:
    groups_v.setdefault(g, set()).update(v for v, _ in fv)

RENDER = ['body', 'helper-tights', 'helper-skirt', 'helper-hair', 'helper-upper-teeth', 'helper-lower-teeth',
          'helper-tongue', 'helper-l-eyelashes-1', 'helper-l-eyelashes-2', 'helper-r-eyelashes-1', 'helper-r-eyelashes-2']
rkey, remap, ruv, idx, gr = {}, [], [], [], {}
for name in RENDER:
    start = len(idx)
    for g, fv in faces:
        if g != name:
            continue
        ids = []
        for v, t in fv:
            k = (v, t)
            if k not in rkey:
                rkey[k] = len(remap); remap.append(v); ruv.append(VT[t])
            ids.append(rkey[k])
        for i in range(1, len(ids) - 1):
            idx += [ids[0], ids[i], ids[i + 1]]
    gr[name] = [start, len(idx) - start]
print('render verts', len(remap), 'tris', len(idx) // 3)

# per original vertex: which render vertices (for normals) — done at runtime from remap

# ---------------------------------------------------------------- targets
def read_target(path):
    ii, dd = [], []
    for line in open(path):
        if line[0] == '#' or not line.strip():
            continue
        p = line.split()
        ii.append(int(p[0])); dd.append([float(p[1]), float(p[2]), float(p[3])])
    return np.array(ii, np.int64), np.array(dd, np.float32).reshape(-1, 3) * S

def dense(path):
    i, d = read_target(path)
    D = np.zeros((NV, 3), np.float32); D[i] = d
    return D

# macro targets (adults only: young/old)
macro_files = []
T = f'{MH}/targets'
for f in sorted(glob.glob(f'{T}/macrodetails/*.target')):
    macro_files.append(f)
for sub in ['height', 'proportions']:
    macro_files += sorted(glob.glob(f'{T}/macrodetails/{sub}/*.target'))
macro_files += sorted(glob.glob(f'{T}/breast/female-*.target'))
def keep_macro(f):
    n = os.path.basename(f)
    if not re.search(r'(^|-)(young|old)(-|\.)', n): return False
    if ('/height/' in f or '/breast/' in f or '/proportions/' in f) and 'averagemuscle-averageweight' not in n: return False
    return True
macro_files = [f for f in macro_files if keep_macro(f)]
print('macro targets', len(macro_files))
# detail targets (modeling modifiers) + expression units
mods = json.load(open(f'{MH}/modifiers/modeling_modifiers.json'))
SKIP_GROUPS = {'macrodetails', 'macrodetails-universal', 'macrodetails-height', 'macrodetails-proportions', 'genitals', 'armslegs-asym'}
detail = [('macro:' + os.path.basename(f)[:-7], f) for f in macro_files]  # (name, path)
modlist = []  # slider descriptors
for g in mods:
    if g['group'] in SKIP_GROUPS:
        continue
    for m in g['modifiers']:
        if 'target' not in m:
            continue
        base = m['target']
        if 'min' in m:
            lo, hi = f"{base}-{m['min']}", f"{base}-{m['max']}"
            ok = [p for p in (lo, hi) if os.path.exists(f"{T}/{g['group']}/{p}.target")]
            if len(ok) != 2:
                continue
            detail += [(lo, f"{T}/{g['group']}/{lo}.target"), (hi, f"{T}/{g['group']}/{hi}.target")]
            modlist.append({'g': g['group'], 'id': f"{base}|{m['min']}|{m['max']}", 'lo': lo, 'hi': hi})
        else:
            p = f"{T}/{g['group']}/{base}.target"
            if os.path.exists(p):
                detail.append((base, p)); modlist.append({'g': g['group'], 'id': base, 'hi': base})
for f in sorted(glob.glob(f'{MPFB}/targets/expression/units/caucasian/*.target.gz')):
    import gzip, tempfile
    nm = 'expr-' + os.path.basename(f)[:-10]
    tmp = f'/tmp/{nm}.target'
    open(tmp, 'wb').write(gzip.open(f).read())
    detail.append((nm, tmp))
seen = set(); detail = [d for d in detail if not (d[0] in seen or seen.add(d[0]))]
print('detail targets', len(detail))
d_idx, d_val, d_tab = [], [], []
for nm, p in detail:
    i, d = read_target(p)
    keep = np.abs(d).max(axis=1) > 0.00005
    i, d = i[keep], d[keep]
    sc = max(float(np.abs(d).max()) if len(d) else 0.0, 1e-9) / 32767.0
    d_tab.append({'n': nm, 'o': int(sum(len(x) for x in d_idx)), 'c': int(len(i)), 's': sc})
    o = np.argsort(i); i, d = i[o], d[o]
    d_idx.append(np.diff(np.concatenate([[0], i])).astype(np.uint16)); d_val.append(np.round(d / sc).astype(np.int16).T.copy())
d_idx = np.concatenate(d_idx); d_val = np.concatenate([v.reshape(-1) for v in d_val])
print('detail entries', len(d_idx))

# ---------------------------------------------------------------- rig
rig = json.load(open(f'{MPFB}/rigs/standard/rig.mixamo.json'))
cube_v = {}
for g, fv in faces:
    if g.startswith('joint-'):
        cube_v.setdefault(g, set()).update(v for v, _ in fv)
def joint_ref(e):
    if e['strategy'] == 'CUBE':
        return sorted(cube_v[e['cube_name']])
    return e['vertex_indices']
bones = []
order = []
bdict = rig['bones']
def visit(n):
    if n in order: return
    p = bdict[n]['parent']
    if p: visit(p)
    order.append(n)
for n in bdict: visit(n)
for n in order:
    b = bdict[n]
    bones.append({'name': n.replace('mixamorig:', ''), 'parent': b['parent'].replace('mixamorig:', '') if b['parent'] else None,
                  'h': joint_ref(b['head']), 't': joint_ref(b['tail']), 'roll': b['roll']})
bi = {b['name']: i for i, b in enumerate(bones)}
W = json.load(open(f'{MPFB}/rigs/standard/weights.mixamo.json'))['weights']
wl = [[] for _ in range(NV)]
for bn, lst in W.items():
    for v, w in lst:
        wl[v].append((w, bi[bn.replace('mixamorig:', '')]))
has = np.array([len(x) > 0 for x in wl])
# helpers without weights: copy from nearest weighted body vertex
body_ids = np.array(sorted(groups_v['body']))
wb = body_ids[has[body_ids]]
miss = np.where(~has)[0]
P = V[wb]
nn = np.zeros(0, int) if len(miss) == 0 else np.concatenate([np.argmin(((V[miss[a:a + 512], None, :] - P[None]) ** 2).sum(-1), axis=1) for a in range(0, len(miss), 512)])
for m, j in zip(miss, nn):
    wl[m] = list(wl[wb[j]])
print('weighted', has.sum(), 'filled', len(miss))
sk_i = np.zeros((NV, 4), np.uint8); sk_w = np.zeros((NV, 4), np.uint8)
for v, lst in enumerate(wl):
    lst = sorted(lst, reverse=True)[:4]
    tot = sum(w for w, _ in lst) or 1
    q = [int(round(255 * w / tot)) for w, _ in lst]
    if q: q[0] += 255 - sum(q)
    for k, (w, b) in enumerate(lst):
        sk_i[v, k] = b; sk_w[v, k] = q[k]

# ---------------------------------------------------------------- eyes (high-poly proxy)
def mhclo(path):
    refs, ws, offs, scales = [], [], [], {}
    on = False
    for line in open(path):
        p = line.split()
        if not p or p[0] == '#': continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'):
            scales[p[0][0]] = [int(p[1]), int(p[2]), float(p[3]) * S]
        if p[0] == 'verts': on = True; continue
        if on and len(p) == 9:
            refs.append([int(x) for x in p[:3]]); ws.append([float(x) for x in p[3:6]]); offs.append([float(x) * S for x in p[6:9]])
        elif on and len(p) == 1:
            refs.append([int(p[0])] * 3); ws.append([1, 0, 0]); offs.append([0, 0, 0])
    return refs, ws, offs, scales
er, ew, eo, es = mhclo(f'{MH}/eyes/high-poly/high-poly.mhclo')
ev, evt, ef = [], [], []
for line in open(f'{MH}/eyes/high-poly/high-poly.obj'):
    if line.startswith('v '): ev.append(line.split()[1:4])
    elif line.startswith('vt '): evt.append([float(x) for x in line.split()[1:3]])
    elif line.startswith('f '): ef.append([tuple(int(a) - 1 for a in w.split('/')[:2]) for w in line.split()[1:]])
ekey, eremap, euv, eidx = {}, [], [], []
for fv in ef:
    ids = []
    for v, t in fv:
        if (v, t) not in ekey:
            ekey[(v, t)] = len(eremap); eremap.append(v); euv.append(evt[t])
        ids.append(ekey[(v, t)])
    for i in range(1, len(ids) - 1):
        eidx += [ids[0], ids[i], ids[i + 1]]
print('eye proxy verts', len(er), 'render', len(eremap))

# ---------------------------------------------------------------- brow / lash proxies (MakeHuman system assets, CC0)
MHA = '/home/user/mhassets/base'
proxies = []
def load_proxy(kind, name):
    d = f'{MHA}/{kind}/{name}'
    refs, ws, offs, scales = mhclo(f'{d}/{name}.mhclo')
    vt, fs = [], []
    for line in open(f'{d}/{name}.obj'):
        if line.startswith('vt '): vt.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('f '): fs.append([tuple(int(a) - 1 for a in w.split('/')[:2]) for w in line.split()[1:]])
    key, rmap, ruv, ix = {}, [], [], []
    for f in fs:
        ids = []
        for v, t in f:
            if (v, t) not in key: key[(v, t)] = len(rmap); rmap.append(v); ruv.append(vt[t])
            ids.append(key[(v, t)])
        for i in range(1, len(ids) - 1): ix += [ids[0], ids[i], ids[i + 1]]
    # skin weights: blend of the reference vertices
    si = np.zeros((len(refs), 4), np.uint8); sw = np.zeros((len(refs), 4), np.uint8)
    for k, (r, w) in enumerate(zip(refs, ws)):
        acc = {}
        for rv, ww in zip(r, w):
            for q in range(4):
                if sk_w[rv, q]: acc[int(sk_i[rv, q])] = acc.get(int(sk_i[rv, q]), 0.0) + float(ww) * int(sk_w[rv, q])
        top = sorted(acc.items(), key=lambda x: -x[1])[:4]; tot = sum(x[1] for x in top) or 1
        for q, (b, ww) in enumerate(top): si[k, q] = b; sw[k, q] = round(255 * ww / tot)
    pre = f'px_{name}_'
    proxies.append({'name': name, 'kind': kind, 'nr': len(rmap), 'scale': scales, 'tex': name})
    return pre, dict(ref=np.array(refs, np.uint16), w=np.array(ws, np.float32), off=np.array(offs, np.float32), remap=np.array(rmap, np.uint16), uv=np.array(ruv, np.float32), index=np.array(ix, np.uint16), si=si, sw=sw)
PROXY_DATA = [load_proxy('eyebrows', 'eyebrow%03d' % i) for i in range(1, 13)] + [load_proxy('eyelashes', 'eyelashes%02d' % i) for i in range(1, 5)]

# ---------------------------------------------------------------- pack
buf = bytearray(); table = {}
def put(name, arr):
    global buf
    while len(buf) % 4: buf.append(0)
    a = np.ascontiguousarray(arr)
    table[name] = [len(buf), int(a.size), str(a.dtype)]
    buf += a.tobytes()
put('base', V.astype(np.float32))
put('remap', np.array(remap, np.uint16))
put('uv', np.array(ruv, np.float32))
put('index', np.array(idx, np.uint16 if len(remap) < 65536 else np.uint32))
put('skinIndex', sk_i); put('skinWeight', sk_w)
put('dIdx', d_idx); put('dVal', d_val)
put('eyeRef', np.array(er, np.uint16)); put('eyeW', np.array(ew, np.float32)); put('eyeOff', np.array(eo, np.float32))
put('eyeRemap', np.array(eremap, np.uint16)); put('eyeUv', np.array(euv, np.float32)); put('eyeIndex', np.array(eidx, np.uint16))
# nipple / areola vertices: those moved by the nipple targets, grown by one ring; flattened under clothes
nip = set()
for tn in ['nipple-size-incr', 'nipple-size-decr', 'nipple-point-incr', 'nipple-point-decr']:
    i, d = read_target(f'{T}/breast/{tn}.target')
    nip |= set(i[np.abs(d).max(axis=1) > 0.0002].tolist())
put('nipcore', np.array(sorted(nip), np.uint16))
crotch = set()
for tn in ['bulge-incr', 'bulge-decr']:
    i, d = read_target(f'{T}/pelvis/{tn}.target')
    crotch |= set(i[np.abs(d).max(axis=1) > 0.0005].tolist())
crotch &= groups_v['body']
print('crotch verts', len(crotch))
put('crotch', np.array(sorted(crotch), np.uint16))
adj = {}
for g, fv in faces:
    if g != 'body': continue
    vs = [v for v, _ in fv]
    for a_ in vs: adj.setdefault(a_, set()).update(vs)
for _ in range(1):
    nip |= {n for v in list(nip) for n in adj.get(v, ())}
print('nipple verts', len(nip))
put('nipples', np.array(sorted(nip), np.uint16))
for pre, d in PROXY_DATA:
    for k, a in d.items(): put(pre + k, a)
meta = {'proxies': proxies, 'nv': NV, 'nr': len(remap), 'groups': gr, 'buffers': table, 'detail': d_tab,
        'modifiers': modlist, 'bones': bones, 'eyeScale': es, 'eyeNr': len(eremap)}
import gzip
open(f'{OUT}/human.pak', 'wb').write(gzip.compress(bytes(buf), 9))
print('gz MB', os.path.getsize(f'{OUT}/human.pak') / 1e6)
json.dump(meta, open(f'{OUT}/human.json', 'w'), separators=(',', ':'))
print('bin MB', len(buf) / 1e6, 'json KB', os.path.getsize(f'{OUT}/human.json') / 1e3)
