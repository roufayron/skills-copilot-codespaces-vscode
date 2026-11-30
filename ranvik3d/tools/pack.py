# Package dist/ for the artifact host: binaries -> .b64.txt, inline CSS, write ranvik.html
import base64, glob, os, re, sys
D = os.path.join(os.path.dirname(__file__), '..', 'dist')
for ext in ('glb', 'fbx', 'hdr', 'pak'):
    for f in glob.glob(f'{D}/assets/**/*.{ext}', recursive=True):
        open(f + '.b64.txt', 'w').write(base64.b64encode(open(f, 'rb').read()).decode())
        os.remove(f)
html = open(f'{D}/index.html', encoding='utf-8').read()
css_files = re.findall(r'<link rel="stylesheet" crossorigin href="\./(assets/[^"]+\.css)">', html)
css = ''.join(open(f'{D}/{c}', encoding='utf-8').read() for c in css_files)
js = re.search(r'<script type="module" crossorigin src="\./(assets/[^"]+\.js)"></script>', html).group(1)
head = re.search(r'<head>(.*)</head>', html, re.S).group(1)
head = re.sub(r'\s*<script[^>]*></script>', '', head)
head = re.sub(r'\s*<link rel="stylesheet" crossorigin[^>]*>', '', head)
head = re.sub(r'<meta charset="utf-8">\s*', '', head)
head = re.sub(r'<meta name="viewport"[^>]*>\s*', '', head)
head = head.replace('<title>Серафим · Ранвик</title>', '<title>Ранвик</title>\n<link rel="artifact-thumbnail" href="thumb.jpg">')
body = re.search(r'<body>(.*)</body>', html, re.S).group(1).strip()
out = head.strip() + '\n<style>\n' + css + '\n</style>\n' + body + f'\n<script type="module" src="./{js}"></script>\n'
open(f'{D}/ranvik.html', 'w', encoding='utf-8').write(out)
for c in css_files: os.remove(f'{D}/{c}')
print('ok', js, len(out))

# prune assets that no source file mentions
src = ''.join(open(f, encoding='utf-8').read() for f in glob.glob(os.path.join(os.path.dirname(__file__), '..', 'src', '**', '*.js'), recursive=True))
removed = 0
for f in glob.glob(f'{D}/assets/**/*', recursive=True):
    if os.path.isdir(f) or f.endswith('.js') or 'LICENSE' in f or re.search(r'/char/(skin|eyes|brows|cloth)/', f): continue
    name = os.path.basename(f).split('.')[0]
    stem = re.sub(r'_(diff|nor_gl|arm|rough|disp)$', '', name)
    if name not in src and stem not in src:
        os.remove(f); removed += 1
print('pruned', removed)
