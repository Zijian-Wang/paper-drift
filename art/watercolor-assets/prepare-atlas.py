from PIL import Image
from pathlib import Path
import numpy as np
P=Path(__file__).parent
im=Image.open(P/'river-watercolor-atlas.png').convert('RGBA')
assert im.size==(1448,1086)
atlas=Image.new('RGBA',(512,256))
entries=[(0,0,'reed-a'),(0,1,'reed-b'),(0,2,'reed-c'),(0,3,'reed-d'),(1,1,'leaf-sprig'),(1,3,'moss-wash'),(2,0,'warm-pebbles'),(2,3,'cool-pebbles')]
for i,(row,col,_) in enumerate(entries):
 sprite=im.crop((col*362,row*362,(col+1)*362,(row+1)*362))
 mask=sprite.getchannel('A').point(lambda n:255 if n>=29 else 0)
 box=mask.getbbox(); sprite=sprite.crop(tuple(max(0,b-8) if j<2 else min(362,b+8) for j,b in enumerate(box)))
 sprite.thumbnail((112,112),Image.Resampling.LANCZOS)
 atlas.paste(sprite,((i%4)*128+(128-sprite.width)//2,(i//4)*128+(128-sprite.height)//2))
atlas.save(P/'river-watercolor-atlas-4x2.png',optimize=True)
# Procedural native seamless cold-press paper: periodic filtered noise and fine fiber relief.
def prep_paper():
 rng=np.random.default_rng(641); N=256; U=np.fft.fftfreq(N); u,v=np.meshgrid(U,U); f=np.sqrt(u*u+v*v)
 def field(minf,maxf,strength=1,xstretch=1):
  g=np.sqrt((u*xstretch)**2+v*v)
  flt=np.exp(-((g/maxf)**2))*(1-np.exp(-((g/minf)**2)))
  q=np.real(np.fft.ifft2(np.fft.fft2(rng.normal(size=(N,N)))*flt))
  return q/q.std()*strength
 pits=field(.049,.16); fibres=field(.061,.28,1,2.3); medium=field(.018,.10); broad=field(.008,.035)
 relief=2.0*pits+1.3*fibres+2.55*medium+1.6*broad
 light=np.roll(relief,1,axis=0)-np.roll(relief,-1,axis=1)
 hue=-2.1*np.maximum(0,medium)
 val=np.clip(127+relief*2.4+light*3.2+hue,68,197)
 rgb=np.tile(val[:,:,None],(1,1,3)).astype('uint8')
 Image.fromarray(rgb).save(P/'cold-press-overlay-256.png',optimize=True)
 warmbase=np.array([240,232,210])[None,None,:]
 warm=np.clip(warmbase+(val[:,:,None]-127)*.71,0,255).astype('uint8')
 Image.fromarray(warm).save(P/'cold-press-sheet-256.png',optimize=True)
prep_paper()
