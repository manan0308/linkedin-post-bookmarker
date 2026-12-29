"""Produce a static sample library and an unpackable Chrome extension ZIP."""
import argparse
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILES = [
    'manifest.json', 'background.js', 'store.js', 'content.js', 'content.css',
    'popup.html', 'popup.js', 'popup.css', 'library.html', 'library.js', 'library.css',
    'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png'
]

def build(out):
    out = out.resolve()
    if out == ROOT:
        raise ValueError("Use a separate output directory")
    out.mkdir(exist_ok=True, parents=True)
    archive = out / 'linkedin-post-bookmarker.zip'
    with zipfile.ZipFile(archive, 'w') as package:
        for name in FILES:
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            package.writestr(entry, (ROOT / name).read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
    for name in ['library.css', 'library.js', 'store.js', 'icons/icon48.png', 'demo/sample.css', 'demo/sample.js']:
        target = out / name
        target.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(ROOT / name, target)

    html = (ROOT / 'library.html').read_text(encoding='utf-8')
    html = html.replace('<title>LinkedIn Post Library</title>', '''<title>LinkedIn Post Bookmarker · Sample library</title>
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
    <link rel="stylesheet" href="demo/sample.css">''')
    html = html.replace('<body>', '<body data-demo>\n' + (ROOT / 'demo/banner.html').read_text(encoding='utf-8'))
    html = html.replace('Your private LinkedIn library', 'Sample library')
    html = html.replace('Everything is stored locally in Chrome.', 'Fictional posts only. Refresh to start over.')
    html = html.replace('Save a post from LinkedIn or try a different search.', 'Try another search, choose All posts or reset the demo.')
    html = '\n'.join(line for line in html.splitlines() if not any(
        part in line for part in ('id="import-json"', 'id="import-file"', 'https://www.linkedin.com/')
    ))
    html = html.replace('<script src="library.js"></script>', '''<script src="store.js"></script>
    <script src="demo/sample.js"></script>
    <script src="library.js"></script>''')
    html = html.replace('<script src=', '<script data-cfasync="false" src=')
    (out / 'index.html').write_text(html + '\n', encoding='utf-8')
    print('Sample library:', out / 'index.html')
    print('Unpackable extension:', archive)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'dist')
    build(parser.parse_args().out)
