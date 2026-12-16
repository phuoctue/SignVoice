"""Keep Windows locks intact; certify the two ARM substitutions with gates A/B."""
from pathlib import Path
import platform
import subprocess
import sys

arm=platform.machine()=='aarch64'
for name,source,old,new in (
    ('main','ai_service/requirements-lock.txt','0.10.32','1.0.0'),
    ('word','ai_service/gesturesign_runtime/requirements-lock.txt','0.10.21','0.10.18'),
):
    subprocess.run([sys.executable,'-m','venv','/opt/'+name],check=True)
    lock=Path(source).read_text()
    assert lock.count('mediapipe=='+old)==1
    if arm:lock=lock.replace('mediapipe=='+old,'mediapipe=='+new)
    # astunparse needs wheel; Windows venv tooling did not appear in the lock.
    if name=='main':lock+='\nwheel==0.48.0\n'
    target=Path('/tmp/'+name+'-requirements.txt')
    target.write_text(lock)
    python='/opt/'+name+'/bin/python'
    subprocess.run([python,'-m','pip','install','--no-cache-dir','--no-compile',
                    '--only-binary=:all:','-r',str(target)],check=True)
    subprocess.run([python,'-m','pip','check'],check=True)
    target.unlink()
