# The far mountains: runs ranges.c (needs cc) and packs what it sees for the graphics card. python3 from Blender: blender/ranges.py [look ...] [grid=2048] [keep=folder with earlier results]
import gzip, os, subprocess, sys, tempfile, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); from bc3 import save
OUT = os.path.join(HERE, '..', 'models'); opt = dict(a.split('=') for a in sys.argv[1:] if '=' in a); looks = [a for a in sys.argv[1:] if '=' not in a] or ['firs', 'oaks', 'front', 'pass', 'coast', 'corniche', 'timber', 'salt', 'via', 'ring', 'mesa']
tmp = opt.get('keep') or tempfile.mkdtemp(); exe = tempfile.mktemp(); subprocess.check_call(['cc', '-O3', '-ffast-math', '-o', exe, os.path.join(HERE, 'ranges.c'), '-lm'])
todo = [] if 'pack' in opt else list(looks); run = []
while todo or run: # two at a time
    while todo and len(run) < 2: run.append(subprocess.Popen([exe, todo.pop(0), tmp, opt.get('grid', '2048')]))
    if run.pop(0).wait(): sys.exit('a range failed')
for l in looks:
    if l in ('firs', 'oaks'): save(np.fromfile(f'{tmp}/{l}.g', np.uint8).reshape(1024, 1024, 4)[::-1].astype(np.float32) / 255, l, False, OUT); continue
    W, H = (4096, 2048) if l == 'front' else (8192, 768); a = np.fromfile(f'{tmp}/{l}.g', np.uint8).reshape(2, -1, H, W, 4); name = 'front' if l == 'front' else 'far_' + l
    for q, n in zip(a, 'ab'):
        for k, e in enumerate(q): save(e[::-1].astype(np.float32) / 255, f'{name}{k}_{n}' if len(q) > 1 else f'{name}_{n}', False, OUT)
    open(f'{OUT}/{name}.gz', 'wb').write(gzip.compress(open(f'{tmp}/{l}.h', 'rb').read(), 9))
