from paths import REPO, WORK
import numpy as np,sys
from scipy.sparse.csgraph import dijkstra
import scipy.sparse as sp
d=np.load(WORK+'/ro.npz');U,TU,F=d['U'],d['TU'],d['F']
E=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]);G=sp.coo_matrix((np.linalg.norm(U[E[:,0]]-U[E[:,1]],axis=1)+1e-6,(E[:,0],E[:,1])),(len(U),)*2).tocsr()
S=dict(h1=247,h2=470,f1=413,f2=178)
def ring(s,a,b):
    q=dijkstra(G,directed=False,indices=S[s]);return np.where((q>=a)&(q<b))[0]
def track(ids): return TU[:,ids].mean(1)   # 15x3 glb coords (x left, y up, z fwd)
R={'tip':(0,7),'heel':(7,14),'fet':(21,28)}
J={}
for k in S:
    J[k]={n:track(ring(k,*r)) for n,r in R.items()}
    J[k]['mid']=track(ring(k,54,75) if k[0]=='h' else ring(k,48,70))
    J[k]['up']=track(ring(k,84,98) if k[0]=='h' else ring(k,88,98))
# body rigid fit (sagittal)
B=np.where((U[:,2]>-85)&(U[:,2]<50)&(U[:,1]>112))[0]
c0=U[B].mean(0);ang=[];cen=[]
for t in range(15):
    a=U[B][:,[2,1]]-c0[[2,1]];b=TU[t,B][:,[2,1]];cb=b.mean(0);b=b-cb
    ang.append(np.arctan2((a[:,0]*b[:,1]-a[:,1]*b[:,0]).sum(),(a*b).sum()));cen.append(cb)
ang=np.array(ang);cen=np.array(cen)
# separate pelvis / chest / neck / head pitch
def pitch(sel):
    r=[]
    for t in range(15):
        a=U[sel][:,[2,1]];a=a-a.mean(0);b=TU[t,sel][:,[2,1]];b=b-b.mean(0);r.append(np.arctan2((a[:,0]*b[:,1]-a[:,1]*b[:,0]).sum(),(a*b).sum()))
    return np.array(r)
pel=pitch(np.where((U[:,2]<-45)&(U[:,2]>-100)&(U[:,1]>110)&(U[:,1]<150))[0]);che=pitch(np.where((U[:,2]>-10)&(U[:,2]<60)&(U[:,1]>105)&(U[:,1]<150))[0])
nec=pitch(np.where((U[:,2]>45)&(U[:,2]<95)&(U[:,1]>140))[0]);hea=pitch(np.where((U[:,2]>105)&(U[:,1]>118))[0])
if __name__=='__main__':
    np.set_printoptions(precision=1,suppress=True,linewidth=200)
    print('body',np.degrees(ang));print('cen',cen.T);print('pel',np.degrees(pel));print('che',np.degrees(che));print('neck',np.degrees(nec));print('head',np.degrees(hea))
    for k in S: print(k,'tip y',J[k]['tip'][:,1],'\n  z',J[k]['tip'][:,2]); 
    for k in S:
        for a,b in(('up','mid'),('mid','fet'),('fet','heel'),('heel','tip')):
            v=J[k][b]-J[k][a];print(k,a,b,'len',np.linalg.norm(v,axis=1).mean().round(1),np.linalg.norm(v,axis=1).std().round(1),np.degrees(np.unwrap(np.arctan2(v[:,1],v[:,2]))))
