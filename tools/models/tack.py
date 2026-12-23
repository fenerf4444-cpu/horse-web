from paths import REPO, WORK
import numpy as np,sys
from skel import *;import horse_sdf as H
from weights import ss
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
rng=np.random.default_rng(7)
g=H.build(.006);rig=np.load(WORK+'/horse_rig.npz')
sd=lambda P:map_coordinates(g.D,((P-g.lo)/g.h).T,order=1,mode='nearest')
Wf=np.zeros((len(rig['V0']),len(N)));np.put_along_axis(Wf,rig['J0'],rig['W0'],1);tree=cKDTree(rig['V0'])
def wts(P):
    d,i=tree.query(P,k=4);q=1/(d+2e-3);q/=q.sum(1,keepdims=True);return (Wf[i]*q[:,:,None]).sum(1)
def cast(O,D,far=.6):
    """first exit of surface from inside origin O along D (march from outside in)"""
    t=np.full(len(O),far);
    n=200;ts=np.linspace(far,0,n);hit=np.full(len(O),0.);done=np.zeros(len(O),bool);prev=sd(O+D*far)
    for k in range(1,n):
        v=sd(O+D*ts[k]);m=(~done)&(v<0);f=prev/(prev-v+1e-9);hit[m]=(ts[k-1]+(ts[k]-ts[k-1])*f)[m];done|=m;prev=v
    return hit
class Mesh:
    def __init__(s): s.V=[];s.F=[];s.UV=[];s.C=[];s.W=[];s.n=0
    def grid(s,P,uv,col,W=None,flip=False):
        a,b=P.shape[:2];s.V.append(P.reshape(-1,3));s.UV.append(uv.reshape(-1,2));s.C.append(np.broadcast_to(np.array(col,float),(a*b,len(col))) if np.ndim(col)==1 else col.reshape(a*b,-1))
        s.W.append(wts(P.reshape(-1,3)) if W is None else W.reshape(a*b,-1))
        i=np.arange(a*b).reshape(a,b);q=[i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]];q=[x.ravel() for x in q]
        f=np.concatenate([np.stack([q[0],q[1],q[2]],1),np.stack([q[0],q[2],q[3]],1)]);f=f[:,::-1] if flip else f
        s.F.append(f+s.n);s.n+=a*b
    def out(s):
        V=np.concatenate(s.V);F=np.concatenate(s.F);n=np.zeros_like(V);fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
        for k in range(3): np.add.at(n,F[:,k],fn)
        # weld normals of coincident verts
        _,inv=np.unique(np.round(V,4),axis=0,return_inverse=True);inv=inv.ravel();m=np.zeros((inv.max()+1,3));np.add.at(m,inv,n);n=m[inv]
        n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9);return dict(V=V,F=F,N=n,UV=np.concatenate(s.UV),C=np.concatenate(s.C),W=np.concatenate(s.W))
def wrap(p0,p1,us,ths,off,center=lambda u:0.):
    """rays around axis p0->p1 (sagittal). theta 90=up(perp), 0=+z right"""
    p0=np.array(p0,float);p1=np.array(p1,float);d=(p1-p0);u=d/np.linalg.norm(d);n=np.array([-u[1],u[0],0]);
    U,T=np.meshgrid(us,np.radians(ths),indexing='ij');O=p0+U[...,None]*d;D=np.cos(T)[...,None]*np.array([0,0,1.])+np.sin(T)[...,None]*n
    t=cast(O.reshape(-1,3),D.reshape(-1,3)).reshape(U.shape);return O+D*(t+off if np.isscalar(off) else t+off(U,np.degrees(T)))[...,None]
def uvg(us,ths): 
    a,b=np.meshgrid(np.linspace(0,1,len(us)),np.linspace(0,1,len(ths)),indexing='ij');return np.stack([a,b],-1)
# palette ids: 0 leather black,1 white,2 accent,3 metal,4 eye
cloth,leather,hood,wraps,hair=Mesh(),Mesh(),Mesh(),Mesh(),Mesh()
A0,A1=(-.18,1.24,0),(.36,1.24,0)
us=np.linspace(-.20,.80,17);th=np.linspace(-2,182,37)
P=wrap(A0,A1,us,th,.014);cloth.grid(P,uvg(us,th),[0,0,0],flip=False)
# racing saddle
us=np.linspace(.32,.80,13);th=np.linspace(34,146,25)
def so(U,T):
    c=1-np.abs(T-90)/56;x=(U-.32)/.48
    return .022+.028*np.clip(c,0,1)**.7*(1.0+1.1*(2*x-1)**4*ss(.35,.8,c))
P=wrap(A0,A1,us,th,so);leather.grid(P,uvg(us,th),[0,0,0])
us=np.linspace(.50,.62,3);th=np.linspace(-215,35,40);P=wrap(A0,A1,us,th,.016);leather.grid(P,uvg(us,th),[1,0,0])
# breastplate band
for r in(0,):
    us=np.linspace(0,1,34);
    pts=[]
    for u in us:
        a=np.pi*(u-.5)*1.02;pts.append((.30+.30*np.cos(a),1.16,-.40*np.sin(a)*.62))
    pts=np.array(pts);ce=np.array([.36,1.16,0]);D=pts-ce;D/=np.linalg.norm(D,axis=1,keepdims=True);rows=[]
    for dy in(-.018,.018): 
        O=np.repeat(ce[None],34,0)+[0,dy,0];t=cast(O,D);rows.append(O+D*(t+.009)[:,None])
    leather.grid(np.stack(rows,0),uvg([0,1],us),[2,0,0],flip=True)
# head frame
def hp(f,u,z=0): return H.head_to_world(np.array([[f,u,z]]))[0]
ax0,ax1=hp(.10,.333),hp(.215,.296)
def ring(m,t,w,off,col,ths=np.linspace(-180,180,33),skew=0):
    us=np.array([t-w,t+w]);P=wrap(ax0,ax1,us,ths,off);m.grid(P,uvg(us,ths),col)
ring(leather,.60,.028,.006,[0,0,0])                      # noseband
ring(leather,-.03,.022,.007,[0,0,0],np.linspace(18,162,25))   # browband
# cheek straps: from bit to behind the ear
for s in(1,-1):
    a=np.array([.196,.288]);b=np.array([.100,.372]);k=np.linspace(0,1,14);L=a+(b-a)*k[:,None];nn=np.array([-(b-a)[1],(b-a)[0]]);nn/=np.linalg.norm(nn);rows=[]
    for w in(-.0022,.0022):
        q=L+nn*w;O=np.array([hp(x,y,0) for x,y in q]);D=np.tile([0,0,1.*s],(14,1));t=cast(O,D,.3);rows.append(O+D*(t+.006)[:,None])
    leather.grid(np.stack(rows),uvg([0,1],k),[0,0,0],flip=s<0)
    # bit ring
    c=hp(.196,.287,0);t=cast(c[None],np.array([[0,0,1.*s]]),.3)[0];c=c+[0,0,s*(t+.008)];aa=np.linspace(0,2*np.pi,13);R=np.stack([np.stack([c[0]+r*np.cos(aa),c[1]+r*np.sin(aa),np.full(13,c[2])],1) for r in(.026,.034)]);leather.grid(R,uvg([0,1],aa),[3,0,0],flip=s>0)
    # eyes
    e=hp(.1385,.3465,0);t=cast(e[None],np.array([[0,0,1.*s]]),.3)[0];r=.0195;e=e+[0,0,s*(t-r*.80)];tt=np.linspace(0,np.pi,9);pp=np.linspace(0,2*np.pi,13);Tt,Pp=np.meshgrid(tt,pp,indexing='ij')
    S=np.stack([e[0]+r*1.12*np.sin(Tt)*np.cos(Pp),e[1]+r*.92*np.cos(Tt),e[2]+r*np.sin(Tt)*np.sin(Pp)],-1);leather.grid(S,uvg(tt,pp),[4,0,0],flip=False)
    print('eye',e,'bit',c)
# hood: cheeks+forehead with eye hole left by alpha (uv based) 
us=np.linspace(-.24,.52,20);th=np.linspace(-180,180,49);P=wrap(ax0,ax1,us,th,.0075)
# don't follow the ears: limit radius on top
O=np.array(ax0)+us[:,None]*(np.array(ax1)-np.array(ax0));rad=np.linalg.norm(P-O[:,None],axis=-1);med=np.minimum(rad,.165);P=O[:,None]+(P-O[:,None])*(med/rad)[...,None]
hood.grid(P,uvg(us,th),[0,0,0])
# bandages (4 legs)
for nm,(x,z,y0,y1) in {'f':(.437,.146,.235,.485),'h':(-.660,.144,.235,.505)}.items():
    for s in(1,-1):
        us=np.linspace(0,1,7);th=np.linspace(-180,180,15);P=wrap((x,y0,z*s),(x+(-.004 if nm=='f' else -.006),y1,z*s),us,th,.006)
        cc=np.array([x,0,z*s]);d=P-cc;d[...,1]=0;r=np.linalg.norm(d,axis=-1);k=np.minimum(r,.052)/r;P[...,0]=cc[0]+d[...,0]*k;P[...,2]=cc[2]+d[...,2]*k
        wraps.grid(P,uvg(us,th),[0 if nm=='f' else 1,0,0])
# ---- hair cards. C=(rootiness 0..1 , rand, kind)
def crest(t):  # t 0 withers ..1 poll -> top surface point
    x=.40+t*(1.17-.40);o=np.array([[x,1.35+ (x-.4)*.42,0]]);h=cast(o,np.array([[0,1.,0]]),.45);return o[0]+[0,h[0],0]
nM=64
for i in range(nM):
    t=(i+.5)/nM;p=crest(t*.99);p2=crest(min(1,t*.99+.02));tan=(p2-p);tan/=np.linalg.norm(tan);L=.17*(.75+.4*rng.random())*(1-.35*(t<.12));wd=.034+.014*rng.random();sdr=1 if rng.random()<.86 else -1
    k=np.linspace(0,1,6);rows=[]
    lay=.006+.022*rng.random();back=.25+.35*rng.random()
    for e in(-1,1):
        base=p+tan*e*wd*.6-[0,.012,0];q=[]
        for kk in k:
            # drape down side: move along z out then down, resample to surface
            y=base[1]+.012+.018*np.sin(min(kk*3,1)*np.pi)-L*max(0,kk-.12);x=base[0]-back*L*kk;z=.004+.09*np.sqrt(kk)
            o=np.array([[x,y,0]]);zz=cast(o,np.array([[0,0,1.*sdr]]),.3)[0]
            z=max(min(z,zz+.004),zz+lay*(.3+kk)) if kk>.1 else .004
            q.append([x,y,sdr*z])
        rows.append(q)
    rows=np.array(rows);uv=np.stack(np.meshgrid([0.,1.],k,indexing='ij'),-1);uv[...,0]=(uv[...,0]+rng.integers(0,4))/4
    C=np.stack([np.broadcast_to(k,(2,6)),np.full((2,6),rng.random()),np.zeros((2,6))],-1);rt=np.repeat(rows[:,:1],6,1);hair.grid(rows,uv,C,W=wts(rt.reshape(-1,3)))
for i in range(9): # forelock
    z=(rng.random()-.5)*.055;a=hp(.104+.004*rng.random(),.392,0);b=hp(.150+.012*rng.random(),.352,0);k=np.linspace(0,1,5);rows=[]
    for e in(-1,1):
        q=[]
        for kk in k:
            m=a+(b-a)*kk;zz=z*(1+.6*kk)+e*.014;o=np.array([[m[0],m[1]-.06,zz]]);h=cast(o,np.array([[0.35,.94,0]]),.25)[0];q.append(o[0]+np.array([.35,.94,0])*(h+.006+.006*rng.random()))
        rows.append(q)
    rows=np.array(rows);uv=np.stack(np.meshgrid([0.,1.],k,indexing='ij'),-1);uv[...,0]=(uv[...,0]+rng.integers(0,4))/4;W=np.zeros((10,len(N)));W[:,IX['head']]=1
    hair.grid(rows,uv,np.stack([np.broadcast_to(k*.4,(2,5)),np.full((2,5),rng.random()),np.zeros((2,5))],-1),W=W)
tb=np.array([HEAD[IX['tail1']]+[.03,.02,0],HEAD[IX['tail2']],HEAD[IX['tail3']],HEAD[IX['tail4']],TIP['tail4']])
from scipy.interpolate import PchipInterpolator as PI
tc=PI([0,.22,.48,.76,1],tb)
for i in range(46):
    ph=rng.random()*2*np.pi;st=rng.random()*.22;en=.72+.28*rng.random();k=np.linspace(0,1,8);s_=st+(en-st)*k;rad=(.018+.062*np.sin(np.clip(s_*1.05,0,1)*np.pi)**.8)*(.45+.75*rng.random());c=tc(s_);w=.040+.02*rng.random();rows=[]
    for e in(-1,1):
        a=ph+e*w/np.maximum(rad,.03)*.5*np.where(True,1,1);rows.append(np.stack([c[:,0]+np.cos(a)*rad*.8,c[:,1]+rad*0,np.sin(a)*rad*.9],1))
    rows=np.array(rows);uv=np.stack(np.meshgrid([0.,1.],k,indexing='ij'),-1);uv[...,0]=(uv[...,0]+rng.integers(0,4))/4
    kn=np.array([.0,.22,.48,.76]);W=np.zeros((2,8,len(N)))
    for j,sv in enumerate(s_):
        q=np.interp(sv,[0.05,.24,.5,.78],[0,1,2,3]);lo=int(np.floor(q));fr=q-lo;W[:,j,IX[f'tail{lo+1}']]+=1-fr
        if fr>0:W[:,j,IX[f'tail{lo+2}']]+=fr
    hair.grid(rows,uv,np.stack([np.broadcast_to(k,(2,8)),np.full((2,8),rng.random()),np.ones((2,8))],-1),W=W)
np.save(WORK+'/tack.npy',{k:m.out() for k,m in dict(cloth=cloth,leather=leather,hood=hood,wraps=wraps,hair=hair).items()},allow_pickle=True)
for k,m in dict(cloth=cloth,leather=leather,hood=hood,wraps=wraps,hair=hair).items(): print(k,sum(len(f) for f in m.F))
# preview
o=np.load(WORK+'/tack.npy',allow_pickle=True).item();col=dict(cloth=(.8,.6,.05),leather=(.03,.03,.03),hood=(.6,.02,.05),wraps=(.8,.8,.8),hair=(.02,.015,.012));Vs=[rig['V0']];Fs=[rig['F0']];Cs=[np.tile([.2,.08,.035],(len(rig['V0']),1))];n=len(Vs[0])
j=np.load(WORK+'/jockey_rig.npz')
sk=set(sys.argv[1:])
for k,m in o.items():
    if k in sk: continue
    Vs.append(m['V']);Fs.append(m['F']+n);Cs.append(np.tile(col[k],(len(m['V']),1)));n+=len(m['V'])
Vs.append(j['V']);Fs.append(j['F']+n);Cs.append(j['C']**2)
np.savez(WORK+'/full.npz',V=np.concatenate(Vs),F=np.concatenate(Fs),C=np.concatenate(Cs))
