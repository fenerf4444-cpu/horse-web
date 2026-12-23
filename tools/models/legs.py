import paths
import sys;from ro import load
import numpy as np,scipy.sparse as sp
from scipy.sparse.csgraph import dijkstra,connected_components
P,T,F,A=load()
key={};m=np.array([key.setdefault(tuple(np.round(p,1)),len(key)) for p in P]);U=np.zeros((len(key),3));U[m]=P
TU=np.zeros((15,len(key),3));TU[:,m]=T
E=np.concatenate([m[F[:,[0,1]]],m[F[:,[1,2]]],m[F[:,[2,0]]]]);w=np.linalg.norm(U[E[:,0]]-U[E[:,1]],axis=1)+1e-6
G=sp.coo_matrix((w,(E[:,0],E[:,1])),(len(U),)*2).tocsr()
nc,l=connected_components(G,directed=False);print(nc,np.bincount(l))
y=TU[0]
for name,(z0,y0,sx) in dict(h1=(-115,4,0),h2=(-185,40,0),f1=(50,3,0),f2=(130,32,0)).items():
    s=np.argmin((U[:,2]-z0)**2+(U[:,1]-y0)**2);d=dijkstra(G,directed=False,indices=s)
    ids=np.where(d<130)[0];ids=ids[np.argsort(d[ids])];print(name,s,U[s])
    # bin
    b=(d[ids]//7).astype(int)
    for k in np.unique(b):
        q=ids[b==k];print(k*7,len(q),np.round(U[q].mean(0)),np.round(U[q].std(0)),end=' | ')
    print()
np.savez('ro.npz',U=U,TU=TU,F=m[F])
