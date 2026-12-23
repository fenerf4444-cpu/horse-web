from paths import REPO, WORK
import numpy as np,json,sys,os
from skel import *;from jskel import *;import pose
nb=len(N);TB=nb+len(JN)
rig=np.load(WORK+'/horse_rig.npz');jr=np.load(WORK+'/jockey_rig.npz');tk=np.load(WORK+'/tack.npy',allow_pickle=True).item()
blob=bytearray();meshes={}
def put(a):
    while len(blob)%4: blob.append(0)
    o=len(blob);blob.extend(a.tobytes());return o
def top4(W):
    o=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,o,1);w=w/w.sum(1,keepdims=True);q=np.round(w*255).astype(int);q[:,0]+=255-q.sum(1);return o.astype(np.uint8),q.astype(np.uint8)
import horse_sdf as HS
from scipy.ndimage import map_coordinates
_g=HS.build(.008)
def outward(P,e=.012):
    o=[]
    for i in range(3):
        d=np.zeros(3);d[i]=e;sm=lambda Q:map_coordinates(_g.D,((Q-_g.lo)/_g.h).T,order=1,mode='nearest');o.append(sm(P+d)-sm(P-d))
    n=np.stack(o,1);return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def orient(V,F,Nn):
    fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]);bad=(fn*(Nn[F[:,0]]+Nn[F[:,1]]+Nn[F[:,2]])).sum(1)<0
    F=F.copy();F[bad]=F[bad][:,::-1];print('  flipped',bad.sum(),'/',len(F));return F
def mesh(name,V,F,Nn,W,color,uv=None):
    if name in('cloth','hood','wraps','leather'):
        o=outward(V);k=(Nn*o).sum(1);
        if name!='leather': Nn=o
        else: Nn=np.where((k<-.2)[:,None],-Nn,Nn)
    if name=='hair':
        o=outward(V);tail=(V[:,0]<-.6)[:,None];c=np.array([-.93,0,0]);r=V-c;r[:,1]=.25*0+.08;r/=np.linalg.norm(r,axis=1,keepdims=True);Nn=np.where(tail,r,o)
    F=orient(V,F,Nn)
    J,w=top4(W);n=len(V)
    m=dict(n=n,i=int(F.size),pos=put(np.round(V*8000).astype('<i2')),nor=put(np.round(np.c_[Nn,np.zeros(n)]*127).astype(np.int8)),ji=put(J),jw=put(w),col=put(np.round(np.clip(np.c_[color,np.zeros((n,max(0,4-color.shape[1])))],0,255)).astype(np.uint8)),idx=put(F.astype('<u2')))
    if uv is not None: m['uv']=put(np.round(np.clip(uv,0,1)*65535).astype('<u2'))
    meshes[name]=m;print(name,n,F.size//3)
def full(J,W,off): 
    o=np.zeros((len(J),TB));np.put_along_axis(o,J+off,W,1);return o
for k in range(3):
    mesh(f'body{k}',rig[f'V{k}'],rig[f'F{k}'],rig[f'N{k}'],full(rig[f'J{k}'],rig[f'W{k}'],0),(rig[f'A{k}'][:,None]*255))
    mesh(f'jockey{k}',jr[f'V{k}'],jr[f'F{k}'],jr[f'N{k}'],full(jr[f'J{k}'],jr[f'W{k}'],nb),np.c_[jr[f'A{k}']*255,jr[f'P{k}']])
pad=lambda W:np.c_[W,np.zeros((len(W),len(JN)))]
L=tk['leather'];LV,LF,LN,LW,LC=[L['V']],[L['F']],[L['N']],[pad(L['W'])],[L['C'][:,0]];n=len(L['V'])
def ribbon(a,b,ba,bb,wid,up,col,seg=10,sag=.0,both=True):
    global n
    a=np.array(a,float);b=np.array(b,float);up=np.array(up,float);t=np.linspace(0,1,seg);P=a+(b-a)*t[:,None];P[:,1]-=sag*np.sin(np.pi*t)
    for off in((up*wid,-up*wid),(np.cross(up,(b-a)/np.linalg.norm(b-a))*wid,)*1+(-np.cross(up,(b-a)/np.linalg.norm(b-a))*wid,)):
        V=np.concatenate([P+off[0],P+off[1]]);i=np.arange(seg-1);F=np.concatenate([np.stack([i,i+1,i+seg+1],1),np.stack([i,i+seg+1,i+seg],1)]);nn=np.cross(V[1]-V[0],V[seg]-V[0]);nn/=np.linalg.norm(nn)
        W=np.zeros((2*seg,TB));W[:,ba]=np.r_[1-t,1-t];W[:,bb]+=np.r_[t,t]
        LV.append(V);LF.append(F+n);LN.append(np.tile(nn,(2*seg,1)));LW.append(W);LC.append(np.full(2*seg,col));n+=2*seg
for s,sd in(('L',-1),('R',1)):
    h=nb+JI['jha'+s]
    ribbon((.70,1.60,.055*sd),(1.559,1.402,.082*sd),h,IX['head'],.0095,(0,1,0),0,14,.045)
    ribbon((.13,1.46,.235*sd),(.165,1.165,.268*sd),IX['chest'],nb+JI['jft'+s],.011,(1,0,0),0,4)
    ribbon((.165,1.175,.268*sd),(.165,1.14,.268*sd),nb+JI['jft'+s],nb+JI['jft'+s],.045,(1,0,0),3,2)
mesh('leather',np.concatenate(LV),np.concatenate(LF),np.concatenate(LN),np.concatenate(LW),np.c_[np.concatenate(LC)])
for k in('cloth','hood','wraps'): m=tk[k];mesh(k,m['V'],m['F'],m['N'],pad(m['W']),m['C'],m['UV'])
m=tk['hair'];mesh('hair',m['V'],m['F'],m['N'],pad(m['W']),m['C']*255,m['UV'])
for s,sd in(('L',-1),('R',1)): # whip: from hand backwards/up
    a=np.array([.70,1.615,.062*sd]);b=a+np.array([-.60,.20,.20*sd]);LV2=[];k=np.linspace(0,1,8);r=.0075*(1-.55*k)+.011*(k>.86);d=(b-a)/np.linalg.norm(b-a);u=np.cross(d,[0,0,1]);u/=np.linalg.norm(u);v=np.cross(d,u);an=np.arange(6)/6*2*np.pi
    R=np.cos(an)[:,None]*u+np.sin(an)[:,None]*v;V=(a+(b-a)*k[:,None])[:,None]+R[None]*r[:,None,None];i=np.arange(48).reshape(8,6);j=np.roll(i,-1,1);F=np.concatenate([np.stack([i[:-1],i[1:],j[1:]],-1).reshape(-1,3),np.stack([i[:-1],j[1:],j[:-1]],-1).reshape(-1,3)]);W=np.zeros((48,TB));W[:,nb+JI['jha'+s]]=1
    mesh('whip'+s,V.reshape(-1,3),F,np.tile(R,(8,1,1)).reshape(-1,3),W,np.full((48,1),0.))
A,pos=pose.angs();S=pose.S
clear=[max(0,min(pose.G.J[k]['tip'][t,1] for k in pose.G.S)*S) for t in range(15)]
hdr=dict(v=1,scale=1/8000,bones=[dict(n=a,p=p,h=[round(float(x),4) for x in h]) for a,p,h in zip(N,PAR,HEAD)]+[dict(n=a,p=(p+nb if p>=0 else -1),h=[round(float(x),4) for x in h]) for a,p,h in zip(JN,JP,JH)],
 gait=dict(ch={k:[round(float(x),4) for x in v] for k,v in A.items() if np.abs(v).max()>1e-6},x=[round(float(x),4) for x in pos[:,0]],y=[round(float(x-1.36),4) for x in pos[:,1]],clear=[round(c,4) for c in clear]),meshes=meshes)
h=json.dumps(hdr,separators=(',',':')).encode();h+=b' '*((4-len(h)%4)%4)
out=REPO+'/src/assets/thoroughbred.bin';os.makedirs(os.path.dirname(out),exist_ok=True)
open(out,'wb').write(b'HRS1'+np.array([len(h)],'<u4').tobytes()+h+bytes(blob));print(os.path.getsize(out),'gait y',hdr['gait']['y'],'clear',hdr['gait']['clear'])
