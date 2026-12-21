"""Write the reviewed translations into the project: build.py src (server), build.py ios-native (app)."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

parts = sys.argv[1:] or ['src']
with tempfile.TemporaryDirectory() as folder:
    out = Path(folder) / 'out'
    for script in ('preview.py', 'check_preview.py'):
        subprocess.run([sys.executable, f'localization/{script}', str(out)], check=True)
    for part in parts:
        shutil.copytree(out / 'preview' / part, part, dirs_exist_ok=True)
