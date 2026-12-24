"""Rebuild the independent character from the original zip and a Blender executable."""
import argparse
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('reference', type=Path, help='Merit-Boy-v3.zip or extracted Merit-Boy-v3 directory')
parser.add_argument('--blender', default='blender')
parser.add_argument('--checks', action='store_true', help='Also render stages A through D')
args = parser.parse_args()
source = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix='merit-boy-build-') as temp:
    work = Path(temp)
    ref = args.reference.resolve()
    if ref.is_file():
        with zipfile.ZipFile(ref) as archive:
            for entry in archive.infolist():
                target = (work / entry.filename).resolve()
                if not target.is_relative_to(work.resolve()): raise ValueError('Invalid archive path')
            archive.extractall(work)
        ref = work / 'Merit-Boy-v3'
    if not (ref / 'model' / 'head-front.png').is_file():
        parser.error('Expected the original model, sheets and pose folders.')
    cache = work / 'surfaces'
    subprocess.run([sys.executable, source / 'surfaces.py', ref, cache], check=True)
    for stage in (['A','B','C','D'] if args.checks else []) + ['final']:
        subprocess.run([args.blender, '--background', '--factory-startup', '--disable-autoexec',
                        '--python-exit-code','1', '--python', source / 'build.py', '--', cache, stage], check=True)
