from paths import REPO, WORK
import numpy as np,igl,bpy,sys
from skel import *
import fast_simplification as fs
from scipy.ndimage import map_coordinates
import horse_sdf as H
from scipy.spatial import cKDTree
g=H.build(.005);V,F=g.mesh();print('hi',V.shape)
def grad(P):
    q=(P-g.lo)/g.h;e=.8;o=[]
    for i in range(3):
        a=q.copy();b=q.copy();a[:,i]+=e;b[:,i]-=e
        o.append(map_coordinates(g.D,a.T,order=1,mode='nearest')-map_coordinates(g.D,b.T,order=1,mode='nearest'))
    n=np.stack(o,1);return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def ao(P,Nn):
    # SDF ambient occlusion, several distances
    s=0;w=0
    for d,k in((.02,1.),(.045,.8),(.09,.6),(.16,.4)):
        v=map_coordinates(g.D,(((P+Nn*d)-g.lo)/g.h).T,order=1,mode='nearest');s+=k*np.clip(v/d,0,1);w+=k
    return s/w
def lod(target):
    # split so head keeps more density: scale head region up before simplification
    c=np.array([1.35,1.66,0]);W=V.copy();m=np.clip((V[:,0]-1.12)/.12,0,1)[:,None]
    legs=np.clip((.75-V[:,1])/.2,0,1)[:,None]
    v,f=fs.simplify(W.astype(np.float32),F.astype(np.int32),target_count=target,agg=4)
    v=v.astype(float);
    # drop degenerate, compute normals from SDF
    n=grad(v);return v,f,n,ao(v,n)
L=[lod(t) for t in (13500,4200)]
v2,f2=fs.simplify(L[1][0].astype(np.float32),L[1][1].astype(np.int32),target_count=1400,agg=8);v2=v2.astype(float);n2=grad(v2);L.append((v2,f2,n2,ao(v2,n2)))
for v,f,n,a in L: print(v.shape,f.shape,a.min(),a.mean())
from weights import weights
v,f,n,a=L[0];W=weights(v)
# smooth weights over mesh graph
import scipy.sparse as sp
E=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]);A=sp.coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),(len(v),)*2).tocsr();A=((A+A.T)>0).astype(float);A=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
torso=np.clip((v[:,1]-.75)/.25,0,1)[:,None]
W/=np.maximum(W.sum(1,keepdims=True),1e-9)
for _ in range(6): W=W*(1-.5*torso)+(A@W)*.5*torso
t=cKDTree(v)
def top4(W):
    o=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,o,1);w/=w.sum(1,keepdims=True);return o,w
out={}
for k,(v_,f_,n_,a_) in enumerate(L):
    if k: 
        d,i=t.query(v_,k=3);q=1/(d+1e-4);q/=q.sum(1,keepdims=True);w_=(W[i]*q[:,:,None]).sum(1)
    else:w_=W
    o,w=top4(w_);out.update({f'V{k}':v_,f'F{k}':f_,f'N{k}':n_,f'A{k}':a_,f'J{k}':o,f'W{k}':w})
np.savez(WORK+'/horse_rig.npz',**out)
