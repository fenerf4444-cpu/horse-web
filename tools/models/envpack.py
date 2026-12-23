from paths import REPO, WORK
import numpy as np,cv2,os
O=REPO+'/src/assets/race/';os.makedirs(O,exist_ok=True)
T=[cv2.imread(f'imp/{n}.png',-1) for n in 'cypress poplar pine palm broad island_tree_01 tree_small_02 bush'.split()]
def bleed(i):
    a=i[...,3:].astype(np.float32)/255;c=i[...,:3]*a;o=i[...,:3].astype(np.float32).copy();fill=np.zeros_like(c);w=np.zeros_like(a)
    for s in(2,6,20,60):
        b=cv2.GaussianBlur(c,(0,0),s);k=cv2.GaussianBlur(a,(0,0),s)[...,None];m=(w<.02)&(k>.004);fill=np.where(m,b/np.maximum(k,1e-4),fill);w=np.maximum(w,k*1.)
    o=o*a+fill*(1-a);return np.dstack([np.clip(o,0,255).astype(np.uint8),i[...,3]])
T=[bleed(t) for t in T];A=np.vstack([np.hstack(T[:4]),np.hstack(T[4:])]);cv2.imwrite(O+'trees.webp',A,[cv2.IMWRITE_WEBP_QUALITY,80])
C=cv2.imread('imp/crowd.png',-1);cv2.imwrite(O+'crowd.webp',C,[cv2.IMWRITE_WEBP_QUALITY,90])
for n,s in(('turf','turf'),('baseball_playground','dirt'),('dirty_concrete','concrete')):
    d=cv2.imread(f'dl/tex/{n}_d.jpg');N=cv2.imread(f'dl/tex/{n}_n.jpg')
    if s=='concrete': d=cv2.resize(d,(512,512),interpolation=3);cv2.imwrite(O+s+'_d.jpg',d,[1,78]);continue
    cv2.imwrite(O+s+'_d.jpg',d,[1,80]);cv2.imwrite(O+s+'_n.jpg',cv2.resize(N,(512,512),interpolation=3) if s=='turf' else N,[1,82])
S=dict(day=('kloofendal_48d_partly_cloudy_puresky',.62,(1,1,1),1.05),sunset=('industrial_sunset_puresky',.5,(1.12,.98,.84),1.25),overcast=('kloofendal_overcast_puresky',.5,(1,1,1.02),1),night=('qwantani_night_puresky',.085,(.62,.8,1.35),1.1),dusk=('qwantani_late_afternoon_puresky',.42,(1.08,1,.9),1.1))
for k,(f,e,t,sat) in S.items():
    a=cv2.imread(f'dl/hdr/{f}.hdr',cv2.IMREAD_ANYDEPTH|cv2.IMREAD_COLOR)[:544,:,::-1];a=np.nan_to_num(a,posinf=6e4);l=a.mean(-1);a=a*e*.62/np.median(l[:512])*np.array(t,np.float32)
    g=a.mean(-1,keepdims=True);a=np.maximum(g+(a-g)*sat,0);b=(a*(2.51*a+.03))/(a*(2.43*a+.59)+.14);b=np.clip(b,0,1)**(1/2.2);b=(b*255+np.random.default_rng(0).uniform(-.5,.5,b.shape)).clip(0,255).astype(np.uint8)
    cv2.imwrite(O+f'sky_{k}.jpg',b[...,::-1],[1,82]);cv2.imwrite(f'sk_{k}.png',b[::4,::4,::-1])
