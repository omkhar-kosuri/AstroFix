import sys
from PIL import Image
out,cols,w,*fs=sys.argv[1:]; cols=int(cols);w=int(w);h=w*16//9
o=Image.new('RGB',(cols*w,-(-len(fs)//cols)*h))
for i,f in enumerate(fs): o.paste(Image.open(f).convert('RGB').resize((w,h),Image.LANCZOS),(i%cols*w,i//cols*h))
o.save(out,quality=90)
