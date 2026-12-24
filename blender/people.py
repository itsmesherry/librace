# The bystanders at the roadside: runs people.c (needs cc) for each of the sixteen and packs them for the graphics card. python3 from Blender: blender/people.py [folder for a look at them]
import os, subprocess, sys, tempfile, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); from bc3 import save
OUT = os.path.join(HERE, '..', 'models'); exe = tempfile.mktemp(); subprocess.check_call(['cc', '-O3', '-ffast-math', '-o', exe, os.path.join(HERE, 'people.c'), '-lm'])
run = [subprocess.Popen([exe, str(i)], stdout=subprocess.PIPE) for i in range(16)]; P = [np.frombuffer(r.communicate()[0], np.float32).reshape(2, 512, 256, 4) for r in run]
if len(sys.argv) > 1: [p.tofile(f'{sys.argv[1]}/{i}.raw') for i, p in enumerate(P)]
for k, name in enumerate(['people_c', 'people_n']):  # colour and how solid; direction left-right and up, open sky, how solid. Eight across, two down
    a = np.concatenate([np.concatenate([P[r * 8 + i][k] for i in range(8)], 1) for r in range(2)], 0).copy()
    for _ in range(10):  # carry the colours a little past the outline, so that no edge is dark
        w = (a[..., 3:] > 0).astype(np.float32); s = sum(np.roll(a[..., :3] * w, d, x) for d, x in [(1, 0), (-1, 0), (1, 1), (-1, 1)]); n = sum(np.roll(w, d, x) for d, x in [(1, 0), (-1, 0), (1, 1), (-1, 1)])
        f = (w == 0) & (n > 0); a[..., :3] = np.where(f, s / np.maximum(n, 1), a[..., :3]); a[..., 3:] = np.where(f, 1e-6, a[..., 3:])
    if not k: a[..., :3] = np.clip(a[..., :3], 0, 1) ** (1 / 2.2)
    save(a, name, True, OUT)
