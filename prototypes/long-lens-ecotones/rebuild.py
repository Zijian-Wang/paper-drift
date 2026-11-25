from pathlib import Path
import hashlib, subprocess, sys, tempfile
r=Path(__file__).resolve().parent
out=Path(sys.argv[1] if len(sys.argv)>1 else 'Paper_Drift_Bank_and_Long_Lens.html').resolve()
baseline=r/'baseline.html'
assert hashlib.sha256(baseline.read_bytes()).hexdigest()=='3bf53b4a70330dcc3ba05f4eed2da4e6d40a613fdc9c9408256f53fe43398c6b'
with tempfile.TemporaryDirectory() as t:
    a,b=Path(t)/'ecotone.html',Path(t)/'bank.html'
    def patch(script,*args):subprocess.run([sys.executable,str(r/script),*map(str,args)],check=True)
    patch('ecotone/apply.py',baseline,a)
    patch('bank-boulders/apply-bank-boulders.py',a,b)
    patch('lens-prototype.py',b,out,'2.85')
print(hashlib.sha256(out.read_bytes()).hexdigest(),out)
