from paths import REPO, WORK
import numpy as np,sys
from skel import *;import gait as G
S=.985/100
def angs():
    """per frame world pitch angle of each bone relative to bind + body position"""
    un=np.unwrap
    def rel(v,b):  # world seg angle minus bind seg angle, unwrapped near 0
        a=np.arctan2(v[:,1],v[:,2]);a=np.unwrap(np.r_[a,a[:1]])[:15]-b;return a-2*np.pi*np.round(a.mean()/(2*np.pi))
    bind=lambda n:np.arctan2(*(END[IX[n]]-HEAD[IX[n]])[[1,0]])
    A={n:np.zeros(15) for n in N}
    A['body']=(G.pel*.35+G.che*.65)*.85;A['pelvis']=G.pel.copy()-.06;A['chest']=G.che.copy()
    A['neck1']=G.nec*.6-.02;A['neck2']=G.nec*.9-.03;A['neck3']=G.nec*.9;A['head']=G.hea*.9
    rp=lambda ids:None
    cen=G.cen
    def body_pt(z,y,a):  # rigid body point in ro space with segment pitch a around centroid of that segment
        return z,y
    # hips/shoulder points tracked from surrounding verts
    U,TU=G.U,G.TU
    def seg(sel,p):
        c=U[sel][:,[2,1]].mean(0);o=[]
        for t in range(15):
            a=U[sel][:,[2,1]]-c;b=TU[t,sel][:,[2,1]];cb=b.mean(0);b=b-cb;th=np.arctan2((a[:,0]*b[:,1]-a[:,1]*b[:,0]).sum(),(a*b).sum());r=np.array(p)-c
            o.append([0,cb[1]+r[0]*np.sin(th)+r[1]*np.cos(th),cb[0]+r[0]*np.cos(th)-r[1]*np.sin(th)])
        return np.array(o)
    hip=seg(np.where((U[:,2]<-45)&(U[:,2]>-100)&(U[:,1]>110)&(U[:,1]<150))[0],(-62,118))
    sho=seg(np.where((U[:,2]>-10)&(U[:,2]<60)&(U[:,1]>105)&(U[:,1]<150))[0],(62,108))
    for k,s in(('h1','L'),('h2','R'),('f1','R'),('f2','L')):
        j=G.J[k];h=k[0]=='h'
        lo=j['mid'];hf=j['fet'];tip=j['tip'];heel=j['heel']
        d=j['up']-lo;d=d/np.linalg.norm(d,axis=1,keepdims=True)
        up=lo+d*(np.hypot(.342,.385)/S if h else np.hypot(.032,.405)/S)
        o=hip if h else sho
        a,b,c,e,q=(('fem','tib','hcan','hpas','hhoof') if h else ('hum','rad','fcan','fpas','fhoof'))
        A[a+s]=rel(up-o,bind(a+s))*(1. if h else .9);A[b+s]=rel(lo-up,bind(b+s));A[c+s]=rel(hf-lo,bind(c+s))
        mid=(heel+tip)/2;A[e+s]=rel(mid-hf,bind(e+s));A[q+s]=A[e+s]*1.
        if not h: A['scap'+s]=A['chest']+ (A[a+s]-A[a+s].mean())*.22
    for n in('tail1','tail2','tail3','tail4'): A[n]=A['pelvis']*.5-.0
    pos=np.stack([(cen[:,0]-cen[:,0].mean())*S*.5,(cen[:,1])*S],1)
    return A,pos
def fk(A,t):
    R=[];T=[]
    for i,n in enumerate(N):
        a=A[n][t];r=np.array([[np.cos(a),-np.sin(a),0],[np.sin(a),np.cos(a),0],[0,0,1]]);R.append(r)
        p=PAR[i];T.append(HEAD[i].copy() if p<0 else T[p]+R[p]@(HEAD[i]-HEAD[p]))
    return np.array(R),np.array(T)
def skin(V,J,W,R,T):
    o=np.zeros_like(V)
    for k in range(4):
        r=R[J[:,k]];o+=W[:,k:k+1]*(np.einsum('nij,nj->ni',r,V-HEAD[J[:,k]])+T[J[:,k]])
    return o
if __name__=='__main__':
    d=np.load(WORK+'/horse_rig.npz');A,pos=angs();Vs=[];Fs=[];n=0
    fr=[int(x) for x in sys.argv[1].split(',')]
    for c,t in enumerate(fr):
        R,T=fk(A,t);v=skin(d['V0'],d['J0'],d['W0'],R,T)
        ro=min(G.J[k]['tip'][t,1] for k in G.S)*S
        v[:,1]+=max(ro,0)-v[:,1].min()
        v[:,0]+=(c%3)*3.3;v[:,1]-=(c//3)*2.3;Vs.append(v);Fs.append(d['F0']+n);n+=len(v)
    np.savez(WORK+'/pose.npz',V=np.concatenate(Vs),F=np.concatenate(Fs))
