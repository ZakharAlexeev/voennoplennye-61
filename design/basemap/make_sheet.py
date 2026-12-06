"""Неподвижный слой «лист бумаги» поверх карты: texture/map-sheet.jpg (умножение)."""
import numpy as np, sys
from PIL import Image
from scipy import ndimage as nd
rng=np.random.default_rng(3)
W,H=1492,1592; S=2
PAPER=np.array([214,199,172],float)
def noise(h,w,s):
    n=nd.gaussian_filter(rng.standard_normal((h,w)),s,mode='wrap'); return n/(n.std()+1e-9)
P=np.ones((H,W,3))*PAPER
lo,mid,fine=noise(H,W,110),noise(H,W,22),noise(H,W,.7)
fib=nd.gaussian_filter(rng.standard_normal((H,W)),(0.6,3.5)); fib/=fib.std()
P+=lo[...,None]*np.array([9,9,8]); P+=np.clip(mid,0,None)[...,None]*np.array([-5,-8,-10.5])
P+=fine[...,None]*3.2+fib[...,None]*2.2
yy,xx=np.mgrid[0:H,0:W]
for _ in range(3):
    cx,cy,r=rng.uniform(.1,.9)*W,rng.uniform(.15,.9)*H,rng.uniform(.05,.14)*W
    d=np.hypot(xx-cx,(yy-cy)/rng.uniform(.7,1.2))-r
    P-=(np.exp(-(d/(2.2*S))**2)*.9+np.where(d<0,.25,0))[...,None]*np.array([5,7,11])
e=np.minimum.reduce([xx,W-1-xx,yy,H-1-yy]).astype(float)
P-=np.exp(-e/(16*S))[...,None]*np.array([22,27,34])
for axis,pos in ((1,.51),(0,.53)):
    L=W if axis==1 else H; c=pos*L
    wob=nd.gaussian_filter(rng.standard_normal(H if axis==1 else W),40)*25*S
    d=(np.arange(L)[None,:]-c-wob[:,None]) if axis==1 else (np.arange(L)[:,None]-c-wob[None,:])
    P+=(-np.exp(-(d/(.9*S))**2)*20+np.exp(-((d-2.2*S)/(1.6*S))**2)*7-np.exp(-((d+3*S)/(5*S))**2)*5)[...,None]
M=P/PAPER*248          # средний тон ≈ белый, чтобы при умножении карта не темнела
Image.fromarray(np.clip(M,0,255).astype('uint8')).save(sys.argv[1] if len(sys.argv)>1 else 'map-sheet.jpg',quality=82,optimize=True)
