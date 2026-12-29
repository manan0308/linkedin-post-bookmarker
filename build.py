"""Package the browser library and its companion Chrome extension."""
import argparse
from pathlib import Path
import shutil
import zipfile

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
    for name in ['library.css', 'library.js', 'store.js', 'web.js', 'icons/icon48.png']:
        target = out / name
        target.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(ROOT / name, target)

    html = (ROOT / 'library.html').read_text(encoding='utf-8')
    html = html.replace('<body>', '<body class="web">')
    html = html.replace('<!-- web policy -->', '''<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">''')
    html = html.replace('<!-- web scripts -->', '''<script src="store.js"></script>
    <script src="web.js"></script>''')
    html = html.replace('<script src=', '<script data-cfasync="false" src=')
    (out / 'index.html').write_text(html, encoding='utf-8')
    print('Library:', out / 'index.html')
    print('Unpackable extension:', archive)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'dist')
    build(parser.parse_args().out)
