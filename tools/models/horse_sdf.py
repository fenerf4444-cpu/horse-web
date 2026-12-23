from paths import REPO, WORK
import numpy as np,igl
from scipy.interpolate import PchipInterpolator as PI
from skimage.measure import marching_cubes
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1);return b*(1-h)+a*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
class Grid:
    def __init__(s,lo,hi,h):
        s.lo=np.array(lo,float);s.h=h;s.n=np.ceil((np.array(hi)-lo)/h).astype(int)+1
        s.ax=[lo[i]+np.arange(s.n[i])*h for i in range(3)];s.D=np.full(s.n,9.,np.float32)
    def box(s,lo,hi):
        a=np.clip(np.floor((np.array(lo)-s.lo)/s.h).astype(int),0,s.n);b=np.clip(np.ceil((np.array(hi)-s.lo)/s.h).astype(int)+1,0,s.n)
        sl=tuple(slice(a[i],b[i]) for i in range(3))
        X,Y,Z=np.meshgrid(*[s.ax[i][sl[i]].astype(np.float32) for i in range(3)],indexing='ij');return sl,X,Y,Z
    def add(s,f,lo,hi,k,op='u'):
        m=k*1.2+.02;sl,X,Y,Z=s.box(np.array(lo)-m,np.array(hi)+m)
        if X.size==0:return
        d=f(X,Y,Z)
        if op=='u': s.D[sl]=smin(s.D[sl],d,k)
        else: s.D[sl]=smax(s.D[sl],-d,k)
    # rounded cone (capsule w/ 2 radii); sq = lateral squash (>1 thinner in z)
    def cone(s,a,b,ra,rb,k=.03,sq=1.,op='u',sides=(1,-1)):
        for sd in sides:
            A=np.array(a,float);B=np.array(b,float);A[2]*=sd;B[2]*=sd
            def f(X,Y,Z,A=A,B=B):
                d=B-A;L=(d*d).sum()
                t=np.clip(((X-A[0])*d[0]+(Y-A[1])*d[1]+(Z-A[2])*d[2])/L,0,1)
                r=ra+(rb-ra)*(t*t*(3-2*t))
                return np.sqrt((X-A[0]-t*d[0])**2+(Y-A[1]-t*d[1])**2+((Z-A[2]-t*d[2])*sq)**2)-r
            R=max(ra,rb);s.add(f,np.minimum(A,B)-R,np.maximum(A,B)+R,k,op)
    # ellipsoid, rot = pitch about Z (deg), yaw about Y
    def ell(s,c,r,rot=0,k=.03,yaw=0,op='u',sides=(1,-1)):
        for sd in sides:
            C=np.array(c,float);C[2]*=sd;t=np.radians(rot);y=np.radians(yaw*sd);rr=max(r)
            def f(X,Y,Z,C=C,y=y):
                x=X-C[0];yy=Y-C[1];z=Z-C[2]
                x,z=x*np.cos(y)-z*np.sin(y),x*np.sin(y)+z*np.cos(y)
                u=x*np.cos(t)+yy*np.sin(t);v=-x*np.sin(t)+yy*np.cos(t)
                q=np.sqrt((u/r[0])**2+(v/r[1])**2+(z/r[2])**2)+1e-6
                q2=np.sqrt((u/r[0]**2)**2+(v/r[1]**2)**2+(z/r[2]**2)**2)+1e-6
                return q*(q-1)/q2
            s.add(f,C-rr,C+rr,k,op)
    # loft: axis param along straight p0->p1; tables t:(offsetPerp, halfPerp, halfZ, exponent)
    def loft(s,p0,p1,tab,k,e=2.3):
        p0=np.array(p0,float);p1=np.array(p1,float);d=p1-p0;L=np.linalg.norm(d);u=d/L;n=np.array([-u[1],u[0]])
        T=np.array(tab,float);t=T[:,0];fo,fh,fw=[PI(t,T[:,i]) for i in (1,2,3)]
        fe=PI(t,T[:,4]) if T.shape[1]>4 else None
        R=T[:,2].max()+abs(T[:,1]).max();
        def f(X,Y,Z):
            a=((X-p0[0])*u[0]+(Y-p0[1])*u[1])/L;b=(X-p0[0])*n[0]+(Y-p0[1])*n[1]
            tc=np.clip(a,t[0],t[-1]);h=fh(tc);w=fw(tc);v=(b-fo(tc))
            # egg: widen z lower/upper via exponent
            q=(np.abs(v/h)**e+np.abs(Z/w)**e)**(1/e)
            dd=(q-1)*np.minimum(h,w)*.95
            ov=np.maximum(np.abs(a-tc)*L,0)
            return np.where(ov>0,np.sqrt(np.maximum(dd,0)**2+ov**2)+np.minimum(dd,0)*0,dd).astype(np.float32)
        q0=p0+u*t[0]*L;q1=p0+u*t[-1]*L;lo=np.minimum(q0,q1)-R;hi=np.maximum(q0,q1)+R;W=T[:,3].max()
        s.add(f,[lo[0],lo[1],-W],[hi[0],hi[1],W],k)
    def mesh(s,keep=True):
        from scipy.ndimage import label
        if keep:
            l,n=label(s.D<0);c=np.bincount(l.ravel());c[0]=0;s.D[(l>0)&(l!=c.argmax())]=.01
        v,f,n,_=marching_cubes(s.D,0,spacing=(s.h,)*3);return v+s.lo,f[:,::-1].copy()
# head mapping: scan(fwd,up,|x|) -> world
HS=3.62;HSZ=2.95;HP=np.array([.092,.372]);HROT=np.radians(-4.);HW=np.array([1.205,1.735])
def head_to_world(P):
    a=(P[:,0]-HP[0])*HS;b=(P[:,1]-HP[1])*HS;c,s=np.cos(HROT),np.sin(HROT)
    return np.stack([HW[0]+a*c-b*s,HW[1]+a*s+b*c,P[:,2]*HSZ],1)
def world_to_head(X,Y,Z):
    a=X-HW[0];b=Y-HW[1];c,s=np.cos(HROT),np.sin(HROT)
    return (a*c+b*s)/HS+HP[0],(-a*s+b*c)/HS+HP[1],np.abs(Z)/HSZ
def build(h=.006):
    g=Grid([-1.0,-.02,-.36],[1.75,2.0,.36],h)
    # ---- torso loft along x: t in metres
    g.loft([0,1.24],[1,1.24],[ # x, offset(center y -1.24), halfheight, halfwidth
     [-.80,.05,.10,.09],[-.70,.045,.225,.20],[-.55,.035,.295,.262],[-.40,.03,.285,.268],[-.24,.02,.262,.243],[-.05,-.02,.288,.260],[.12,-.05,.315,.262],[.28,-.045,.335,.235],[.42,-.03,.335,.205],[.55,-.03,.27,.175],[.66,-.05,.17,.12]],.02,e=2.25)
    # withers ridge / spine
    g.ell([.36,1.505,0],[.27,.085,.07],-3,.10,sides=(1,))
    g.ell([-.46,1.50,0],[.26,.06,.12],4,.07,sides=(1,))
    # ---- neck
    g.loft([.42,1.24],[1.20,1.68],[[-.12,.03,.25,.13],[.05,.03,.27,.155],[.25,.03,.235,.128],[.5,.03,.192,.102],[.75,.018,.165,.09],[.95,-.012,.155,.088],[1.06,-.015,.13,.08]],.10,e=2.1)
    # brachiocephalic + splenius relief
    g.cone([.60,1.16,.105],[1.10,1.565,.062],.062,.036,.035)
    g.cone([.52,1.42,.085],[1.02,1.70,.05],.06,.04,.04)
    # breast
    g.ell([.60,1.09,.08],[.105,.13,.09],-20,.06)
    # ---- shoulder/forelimb
    g.ell([.46,1.28,.158],[.12,.25,.062],-26,.045)     # scapula mass
    g.ell([.39,1.16,.170],[.145,.125,.068],-35,.03)    # triceps
    g.ell([.55,1.11,.145],[.085,.12,.072],20,.045)     # pt of shoulder / biceps
    fz=.150
    g.cone([.40,1.03,fz],[.425,.86,fz],.095,.074,.04)   # elbow -> forearm
    g.ell([.45,.86,fz+.008],[.062,.125,.055],3,.02)   # extensor belly
    g.ell([.385,.87,fz],[.048,.11,.048],-4,.018)         # flexor belly
    g.cone([.425,.86,fz],[.44,.575,fz-.004],.066,.036,.025,1.05)
    g.cone([.44,.60,fz-.004],[.442,.50,fz-.004],.0415,.037,.012,1.02)   # carpus
    g.ell([.462,.545,fz-.004],[.026,.045,.036],0,.012)
    g.ell([.402,.535,fz-.004],[.018,.028,.018],0,.012)   # accessory carpal
    g.cone([.445,.50,fz-.004],[.445,.225,fz-.004],.0265,.0235,.018)  # cannon
    g.cone([.418,.49,fz-.004],[.419,.225,fz-.004],.0145,.015,.008)   # tendons
    g.ell([.437,.197,fz-.004],[.036,.036,.031],0,.014)   # fetlock
    g.ell([.411,.187,fz-.004],[.018,.022,.022],0,.010)
    g.cone([.443,.185,fz-.004],[.492,.095,fz-.004],.0265,.030,.012)   # pastern
    # ---- hindlimb
    hz=.150
    g.ell([-.56,1.24,.155],[.215,.255,.105],12,.045)    # gluteal/biceps femoris mass
    g.ell([-.665,1.13,.135],[.115,.24,.088],12,.04)     # semitendinosus
    g.ell([-.42,1.13,.16],[.15,.215,.088],-24,.045)   # quadriceps
    g.ell([-.325,.995,.155],[.07,.085,.062],-20,.055)     # stifle
    g.cone([-.42,1.05,hz],[-.545,.76,hz-.004],.128,.062,.06,1.12) # gaskin
    g.ell([-.505,.88,hz+.012],[.066,.135,.05],-30,.02)
    g.ell([-.44,.88,hz],[.045,.115,.045],-30,.018)
    g.cone([-.535,.79,hz-.004],[-.648,.60,hz-.006],.056,.034,.02,1.05)
    g.cone([-.585,.86,hz-.004],[-.703,.628,hz-.006],.034,.0205,.03)     # achilles -> point of hock
    g.cone([-.70,.625,hz-.006],[-.672,.535,hz-.006],.024,.027,.014)
    g.ell([-.648,.575,hz-.006],[.044,.058,.037],20,.014)      # hock
    g.cone([-.655,.545,hz-.006],[-.648,.225,hz-.006],.031,.0245,.02)
    g.cone([-.684,.52,hz-.006],[-.676,.225,hz-.006],.0155,.015,.008)
    g.ell([-.655,.197,hz-.006],[.036,.037,.031],0,.014)
    g.ell([-.682,.187,hz-.006],[.018,.022,.022],0,.010)
    g.cone([-.649,.185,hz-.006],[-.603,.095,hz-.006],.0265,.030,.012)
    # groove definition (carves)
    g.ell([.30,1.27,.262],[.018,.20,.030],-28,.022,op='s')     # behind scapula
    g.ell([-.27,1.12,.235],[.022,.16,.03],-18,.03,op='s')      # flank
    g.ell([-.615,1.10,.262],[.010,.19,.028],8,.02,op='s')     # hamstring groove
    g.cone([.66,1.13,.115],[1.08,1.51,.082],.012,.010,.02,op='s')  # jugular
    g.ell([.475,1.10,.242],[.012,.10,.022],-30,.018,op='s')
    # organic blend: soften torso/neck seams, keep limbs crisp
    from scipy.ndimage import gaussian_filter
    B=gaussian_filter(g.D,.017/h);y=g.ax[1][None,:,None];x=g.ax[0][:,None,None]
    w=np.clip((y-.86)/.22,0,1);w=w*w*(3-2*w);g.D[:]=g.D*(1-w)+B*w
    # hooves: truncated cones, cut flat
    def hoof(cx,z):
        for sd in (1,-1):
            def f(X,Y,Z):
                t=np.clip(Y/.085,0,1);r=.060-.020*t
                x=X-(cx-.050*t);zz=(Z-sd*z)*1.08
                q=np.sqrt(np.where(x>0,x*.92,x*1.12)**2+zz**2)-r
                return np.maximum(q*.95,np.maximum(-Y,Y-.088)).astype(np.float32)
            g.add(f,[cx-.13,-.01,sd*z-.08],[cx+.08,.1,sd*z+.08],.006)
    hoof(.532,fz-.004);hoof(-.562,hz-.006)
    # ---- head from CC0 scan (Poly Haven "horse_head"), mirrored clean half
    d=np.load(WORK+'/hd.npz');V,F=d['V'],d['F'];S=np.stack([-V[:,1],V[:,2],V[:,0]],1)
    sl,X,Y,Z=g.box([1.02,1.2,-.2],[1.75,2.0,.2]);a,b,c=world_to_head(X,Y,Z)
    Q=np.stack([a.ravel(),b.ravel(),c.ravel()],1).astype(np.float64)
    near=(Q[:,0]>.03)&(Q[:,1]>.262)&(Q[:,0]<.24)&(Q[:,1]>.25)&(Q[:,1]<.435)&(Q[:,2]<.06)
    dd=np.full(len(Q),.2);r=igl.signed_distance(Q[near],S.astype(np.float64),F.astype(np.int64),sign_type=igl.SIGNED_DISTANCE_TYPE_FAST_WINDING_NUMBER)
    dd[near]=r[0]*3.2;print('head sd',dd.min())
    cut=((.082-(b.ravel()-.33)*-.05)-a.ravel())*3.4
    dd=smax(dd,cut,.05).reshape(X.shape).astype(np.float32)
    g.D[sl]=smin(g.D[sl],dd,.045)
    return g
if __name__=='__main__':
    import sys,time;t=time.time();h=float(sys.argv[1]) if len(sys.argv)>1 else .008
    v,f=build(h).mesh();np.savez(WORK+'/h_raw.npz',V=v,F=f);print(v.shape,f.shape,time.time()-t)
