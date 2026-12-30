# Labelled contact sheet for the owner to check
from PIL import Image
ids='intro brand steel sand robosand redbricks metal10 metal20 metal40 tractor tipper lorry recap contact cementbricks'.split()
import glob
w,h,g=540,960,18; o=Image.new('RGB',(5*(w+g)+g,3*(h+g)+g),'#f3efe6')
for i,k in enumerate(ids): o.paste(Image.open(glob.glob(f'out/full/{k}@*.jpg')[0]).convert('RGB').resize((w,h)),(g+i%5*(w+g),g+i//5*(h+g)))
o.save('out/preview-sheet.jpg',quality=88)
