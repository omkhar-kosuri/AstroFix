# Cut recap tiles out of bare (text-free) renders. usage: thumbs.py <dir>
import glob,sys
from PIL import Image
box={'steel':(.0,.36,1,.72),'tractor':(0,.36,1,.86),'tipper':(0,.36,1,.86),'lorry':(0,.36,1,.86)}
for f in glob.glob(sys.argv[1]+'/*@*.jpg'):
    i=f.split('/')[-1].split('@')[0]
    if i in('intro','brand','recap','contact'): continue
    im=Image.open(f);W,H=im.size
    cy={'steel':.55,'sand':.64,'robosand':.64,'redbricks':.58,'cementbricks':.58,'tractor':.62,'tipper':.6,'lorry':.6}.get(i,.66)
    h=W*.66; im.crop((0,int(cy*H-h/2),W,int(cy*H+h/2))).resize((720,475),Image.LANCZOS).save(f'public/thumbs/{i}.jpg',quality=90)
