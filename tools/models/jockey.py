from paths import REPO, WORK
import numpy as np,sys
from horse_sdf import Grid,smin,smax
from jskel import *
import fast_simplification as fs
from scipy.ndimage import map_coordinates,gaussian_filter
from weights import ss
# part ids: 0 silk torso,1 sleeve,2 breeches,3 boot,4 skin,5 helmet cap,6 helmet peak/black,7 goggle lens,8 glove,9 whip,10 collar/white
class G2(Grid):
    parts=[];ks=[];cur=0
    def add(s,f,lo,hi,k,op='u'):
        s.ks.append(k);s.parts.append((s.cur,f,np.array(lo)-.1,np.array(hi)+.1,op));super().add(f,lo,hi,k,op)
g=G2([-.25,1.05,-.42],[1.05,2.30,.42],.0045)
P=lambda n:JH[JI[n]]
def side(a): return (a[0],a[1],abs(a[2]))
# torso (silk): pelvis->chest loft with back roundness
g.cur=0
g.loft([.05,1.80],[.50,1.965],[[-.02,.0,.085,.115],[.2,.012,.098,.125],[.45,.022,.112,.148],[.7,.018,.118,.168],[.9,.008,.098,.165],[1.05,.0,.062,.09]],.05,e=2.2)
g.ell([.43,1.95,.135],[.075,.07,.075],20,.05)
g.cur=2
g.ell([-.01,1.80,.055],[.115,.108,.10],-20,.05)       # glutes in white breeches
g.ell([.04,1.79,0],[.10,.09,.12],20,.05,sides=(1,))
g.cone(side(P('jthR')),side(P('jshR')),.096,.062,.04)
g.ell([.20,1.655,.15],[.15,.075,.07],-40,.03)
g.ell([.365,1.505,.205],[.055,.055,.052],0,.02)
g.cone(side(P('jshR')),(.29,1.42,.216),.056,.055,.02)
g.cur=3
g.cone((.315,1.445,.212),side(P('jftR')),.0605,.040,.012)
g.ell([.215,1.35,.232],[.052,.10,.05],-40,.02)
g.cone(side(P('jftR')),(.235,1.158,.275),.040,.034,.02)
g.ell([.075,1.185,.253],[.036,.034,.032],0,.02)
g.cur=1
g.cone(side(P('juaR')),side(P('jfaR')),.066,.050,.04)
g.ell([.45,1.89,.19],[.058,.09,.055],10,.03)
g.cone(side(P('jfaR')),(.635,1.622,.093),.050,.036,.02)
g.ell([.63,1.624,.096],[.03,.033,.033],0,.012)   # cuff
g.cur=8
g.ell([.685,1.602,.060],[.050,.038,.032],-20,.012)
g.ell([.705,1.622,.040],[.028,.018,.016],-10,.01)
g.cur=4
g.cone((.48,1.985,0),(.575,2.03,0),.056,.052,.03,sides=(1,))
g.ell([.640,2.060,0],[.088,.092,.070],-25,.02,sides=(1,))
g.ell([.690,2.010,0],[.052,.044,.047],-25,.025,sides=(1,))   # jaw
g.ell([.737,2.050,0],[.017,.024,.012],-30,.012,sides=(1,))  # nose
g.ell([.700,2.034,.036],[.028,.026,.022],-30,.02)
g.cur=5
g.ell([.618,2.105,0],[.122,.098,.094],-14,.006,sides=(1,))
g.cur=6
def peak(X,Y,Z):
    a=np.radians(-22);x=(X-.72)*np.cos(a)+(Y-2.105)*np.sin(a);y=-(X-.72)*np.sin(a)+(Y-2.105)*np.cos(a)
    q=np.sqrt((x/.075)**2+(Z/.082)**2);return np.maximum((q-1)*.07,np.abs(y+.012*(Z/.08)**2*4)-.006).astype(np.float32)
g.add(peak,[.62,2.03,-.1],[.82,2.16,.1],.006)
g.cone((.60,2.03,.074),(.665,1.975,.05),.008,.007,.006)   # chin strap
g.cur=7
g.ell([.722,2.066,.026],[.020,.024,.034],-28,.008)
g.cur=10
g.cone((.482,1.98,0),(.505,1.99,0),.064,.062,.01,sides=(1,))
U=g
def evalpart(p):
    q=Grid([-.25,1.05,-.42],[1.05,2.30,.42],.005)
    for (pp,f,lo,hi,op),k in zip(g.parts,g.ks):
        if pp==p: Grid.add(q,f,lo+.1,hi-.1,k,op)
    q.D=gaussian_filter(q.D,.8);return q
def samp(D,P,sc=1): return map_coordinates(D.D,((P-D.lo)/D.h).T,order=1,mode='nearest')
def grad(q,P,e=.004):
    o=[]
    for i in range(3):
        d=np.zeros(3);d[i]=e;o.append(samp(q,P+d)-samp(q,P-d))
    n=np.stack(o,1);return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
def ao(P,n):
    s=0;w=0
    for d,k in((.015,1.),(.035,.8),(.07,.6)): s=s+k*np.clip(samp(U,P+n*d)/d,0,1);w+=k
    return s/w
def seg(v,a,b):
    ab=b-a;t=np.clip((v-a)@ab/(ab@ab),0,1);return np.linalg.norm(v-a-t[:,None]*ab,axis=1)
def weights(v,pid):
    W=np.zeros((len(v),len(JN)))
    H=lambda n:JH[JI[n]]
    # spine by x
    b=[(.09,.07,'jpel','jsp'),(.235,.08,'jsp','jch'),(.50,.035,'jch','jnk'),(.575,.03,'jnk','jhd')]
    rem=np.ones(len(v))
    for x,r,a,_ in b:
        t=ss(-r,r,v[:,0]-x+(v[:,1]-1.9)*.35);W[:,JI[a]]=rem*(1-t);rem*=t
    W[:,JI['jhd']]+=rem
    hd=np.isin(pid,(4,5,6,7))&(v[:,1]>1.985)&(v[:,0]>.56);W[hd]=0;W[hd,JI['jhd']]=1
    for s,sd in(('L',-1),('R',1)):
        z=v[:,2]*sd
        def two(a,b,c,r1,r2,L,endp):
            pa,pb,pc=H(a),H(b),H(c);d1=(pb-pa)/np.linalg.norm(pb-pa);d2=(pc-pb)/np.linalg.norm(pc-pb);m=d1+d2;m/=np.linalg.norm(m)
            t=ss(-r1,r1,(v-pb)@m);d3=endp-pc;d3=d3/np.linalg.norm(d3)+d2;d3/=np.linalg.norm(d3);u=ss(-r2,r2,(v-pc)@d3)
            u=u*t
            W[:]*=(1-L)[:,None];W[:,JI[a]]+=L*(1-t);W[:,JI[b]]+=L*(t-u);W[:,JI[c]]+=L*u
        arm=(np.isin(pid,(1,8,9))&(z>0));da=seg(v,H('jua'+s),H('jfa'+s));
        L=np.where(arm,1-ss(-.05,.06,(v[:,1]-1.93)-(z-.16)*.6),0.);L=np.where(arm&(v[:,1]<1.86),1.,L)
        two('jua'+s,'jfa'+s,'jha'+s,.05,.025,L,np.array([.73,1.6,.05*sd]))
        leg=np.isin(pid,(2,3))&(z>0)
        a=H('jth'+s);d=(H('jsh'+s)-a);d/=np.linalg.norm(d);L=np.where(leg|((pid==0)&(z>0)&(v[:,1]<1.76)),ss(-.03,.11,(v-a)@d+0.02)*ss(-.01,.05,z),0.);L=np.where((pid==3)&(z>0),1.,L)
        two('jth'+s,'jsh'+s,'jft'+s,.05,.03,L,np.array([.25,1.15,.275*sd]))
    return W/np.maximum(W.sum(1,keepdims=True),1e-9)
out={};BUD={0:1500,1:1300,2:1500,3:1100,4:900,5:800,6:260,7:200,8:560,10:160}
Q={p:evalpart(p) for p in BUD};M={p:q.mesh(False) for p,q in Q.items()}
for k,sc in enumerate((1,.3,.11)):
    R=[[],[],[],[],[],[],[]];n0=0
    for p in BUD:
        if k==2 and p in(6,7,10):continue
        if k==1 and p==10: continue
        v,f=M[p];v,f=fs.simplify(v.astype(np.float32),f.astype(np.int32),target_count=max(40,int(BUD[p]*sc)),agg=6);v=v.astype(float);M[p]=(v,f)
        n=grad(Q[p],v);A=ao(v,n)
        # cull fully buried faces
        ins=samp(U,v)<-.034;f=f[~ins[f].all(1)];us=np.unique(f);mp=np.full(len(v),-1);mp[us]=np.arange(len(us));v,n,A=v[us],n[us],A[us];f=mp[f]
        pid=np.full(len(v),p);W=weights(v,pid)
        for L,x in zip(R,(v,f+n0,n,A,pid,W)): L.append(x)
        n0+=len(v)
    v,f,n,A,pid,W=[np.concatenate(x) for x in R[:6]]
    o=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,o,1);w/=w.sum(1,keepdims=True)
    out.update({f'V{k}':v,f'F{k}':f,f'N{k}':n,f'A{k}':A,f'P{k}':pid,f'J{k}':o,f'W{k}':w});print(v.shape,f.shape)
C=np.array([[.75,.05,.08],[.95,.8,.1],[.85,.85,.85],[.03,.03,.03],[.6,.35,.25],[.75,.05,.08],[.02,.02,.02],[.05,.08,.12],[.05,.05,.05],[.1,.1,.1],[.9,.9,.9]])
out['V']=out['V0'];out['F']=out['F0'];out['C']=C[out['P0']]
np.savez(WORK+'/jockey_rig.npz',**out)
