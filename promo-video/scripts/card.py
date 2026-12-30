import sys, numpy as np
from PIL import Image, ImageFilter
im=Image.open(sys.argv[1]).convert('RGB'); print(im.size)
s=im.size[0]/1300
src=[(52,84),(1223,43),(1254,703),(69,762)]
W,H=1600,900
dst=[(0,0),(W,0),(W,H),(0,H)]
A=[];b=[]
for (x,y),(u,v) in zip(dst,src):
    u*=s;v*=s
    A+= [[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]; b+=[u,v]
c=np.linalg.solve(np.array(A,float),np.array(b,float))
# pad below: the photo cuts the card's lower-left corner
pad=Image.new('RGB',(im.size[0],im.size[1]+60),(22,30,140)); pad.paste(im,(0,0))
out=pad.transform((W,H),Image.PERSPECTIVE,c,Image.BICUBIC)
out=out.crop((10,10,W-10,H-14)); out.save('public/card.jpg',quality=93)
g=np.asarray(im.crop([int(v*s) for v in (565,150,742,360)]).resize((885,1050),Image.LANCZOS).convert('L').filter(ImageFilter.GaussianBlur(3))).astype(float)
a=np.clip((125-g)/45,0,1)
e=np.zeros(g.shape+(4,),np.uint8); e[...,:3]=(255,205,110); e[...,3]=(a*255).astype(np.uint8)
Image.fromarray(e).save('public/emblem.png')
