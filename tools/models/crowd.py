import paths
# Spectator sprite atlas: tiny SDF figures, R=top G=trousers B=skin luminance, A=coverage
import numpy as np,cv2
W,H=128,256;SS=2
rng=np.random.default_rng(3)
def ren(sit,arms,hair,build,hat):
    # metres; view width 1.0 x 2.0
    n=(H*SS)//2;xs=(np.arange(n//2)+.5)/(n//2)-.5;ys=2-(np.arange(n)+.5)/n*2;zs=np.linspace(.62,-.3,110)
    X,Y,Z=np.meshgrid(xs,ys,zs,indexing='ij');X=X.transpose(1,0,2);Y=Y.transpose(1,0,2);Z=Z.transpose(1,0,2)
    D=np.full((4,)+X.shape,9.,np.float32)
    def sm(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1);return b*(1-h)+a*h-k*h*(1-h)
    def cone(p,a,b,r0,r1,k=.03):
        a=np.array(a);b=np.array(b);d=b-a;t=np.clip(((X-a[0])*d[0]+(Y-a[1])*d[1]+(Z-a[2])*d[2])/(d@d),0,1)
        q=np.sqrt((X-a[0]-t*d[0])**2+(Y-a[1]-t*d[1])**2+(Z-a[2]-t*d[2])**2)-(r0+(r1-r0)*t);D[p]=sm(D[p],q,k)
    def ell(p,c,r,k=.03):
        q=np.sqrt(((X-c[0])/r[0])**2+((Y-c[1])/r[1])**2+((Z-c[2])/r[2])**2);D[p]=sm(D[p],(q-1)*min(r),k)
    b=build;hy=.62 if sit else .95;lean=.06 if sit else 0
    for s in(-1,1):
        if sit:
            cone(1,(.1*s*b,hy-.02,0),(.13*s,hy+.0,.42),.095*b,.07);cone(1,(.13*s,hy,.42),(.13*s,.12,.4),.068,.05);ell(3,(.13*s,.05,.46),(.05,.05,.12))
        else:
            cone(1,(.09*s*b,hy,0),(.1*s,.5,.02),.095*b,.065);cone(1,(.1*s,.5,.02),(.11*s,.09,-.02),.062,.045);ell(3,(.11*s,.05,.04),(.05,.05,.12))
    ell(1,(0,hy,0),(.16*b,.11,.12*b))
    cone(0,(0,hy+.1,.0),(0,hy+.42,lean),.13*b,.14*b,.05);ell(0,(0,hy+.40,lean),(.2*b,.13,.11*b),.05);
    sy=hy+.46;hd=hy+.70
    for s,(el,ha) in zip((-1,1),arms):
        sh=(.19*s*b,sy,lean);e=(el[0]*s,sy+el[1],lean+el[2]);h=(ha[0]*s,sy+ha[1],lean+ha[2]);cone(0,sh,e,.056*b,.047);m=tuple(np.array(e)+(np.array(h)-np.array(e))*.8);cone(0,e,m,.045,.036);cone(2,m,h,.03,.032);ell(2,h,(.04,.05,.035))
    cone(2,(0,sy+.03,lean),(0,hd-.05,lean+.02),.055,.052);ell(2,(0,hd,lean+.03),(.078,.112,.095));ell(2,(0,hd-.015,lean+.125),(.014,.022,.02),.01)
    if hair==0: ell(3,(0,hd+.035,lean+.005),(.084,.092,.095))
    if hair==1: ell(3,(0,hd+.03,lean+.0),(.092,.1,.095));ell(3,(0,hd-.09,lean-.04),(.105,.14,.06),.05)
    if hat: ell(0,(0,hd+.055,lean+.02),(.094,.075,.105),.01);ell(0,(0,hd+.045,lean+.13),(.075,.012,.06),.01)
    A=D.min(0);hit=A<0;any_=hit.any(2);i=hit.argmax(2)
    gy,gx,gz=np.gradient(A,2/n,1/(n//2),abs(zs[1]-zs[0]));I=np.indices(i.shape);t=lambda a:a[I[0],I[1],i]
    N=np.dstack([t(gx),-t(gy),-t(gz)]);N/=np.linalg.norm(N,axis=2,keepdims=True)+1e-6
    dep=np.where(any_,zs[i],-.3).astype(np.float32);ao=np.clip(1-3.2*np.clip(cv2.GaussianBlur(dep,(0,0),9)-dep,0,1),.35,1)
    L=np.array([-.45,.7,.55]);L/=np.linalg.norm(L);sh=(.34+.26*N[...,1]*.5+.13+.62*np.clip(N@L,0,1))*ao
    p=np.take_along_axis(D,i[None,...,None],3)[...,0].argmin(0)
    # face hint: eyes
    fx,fy=np.meshgrid(xs,ys);eye=((np.abs(np.abs(fx)-.03)<.012)&(np.abs(fy-hd-.012)<.008))|((np.abs(fx)<.028)&(np.abs(fy-hd+.058)<.007));sh=np.where(eye&(p==2),sh*.45,sh)
    out=np.zeros(i.shape+(4,),np.float32)
    for k in range(3): out[...,k]=np.where((p==k)&any_,sh,0)
    out[...,3]=any_;return cv2.resize(out,(W,H),interpolation=cv2.INTER_AREA)
dn=((.27,-.27,.03),(.24,-.5,.16));lap=((.26,-.25,.08),(.08,-.36,.3));clap=((.27,-.2,.12),(.025,-.05,.32));up=((.30,.17,.03),(.27,.45,.05));fist=((.33,.02,.12),(.27,.27,.14));vee=((.36,.12,0),(.46,.42,.02));ph=((.22,-.18,.15),(.05,.17,.3));hip=((.33,-.22,-.02),(.17,-.37,.08))
C=[(1,(lap,lap),0,1,0),(1,(clap,clap),1,.95,0),(1,(lap,fist),0,1.08,1),(1,(ph,ph),1,.95,0),(0,(dn,dn),0,1,0),(0,(clap,clap),1,.93,0),(0,(up,up),0,1.02,0),(0,(vee,vee),1,.95,0),
   (0,(dn,fist),0,1.1,1),(0,(hip,dn),1,.95,0),(0,(clap,clap),0,1.05,1),(0,(fist,fist),0,1,0),(0,(ph,ph),0,1,0),(0,(up,dn),1,.92,0),(0,(vee,up),0,1.05,1),(0,(dn,ph),1,.95,0)]
from concurrent.futures import ProcessPoolExecutor as E
if __name__=='__main__':
    with E(4) as e: T=list(e.map(ren,*zip(*C)))
    a=np.vstack([np.hstack(T[:8]),np.hstack(T[8:])]);a=np.clip(a,0,1);cv2.imwrite('imp/crowd.png',(a[...,[2,1,0,3]]*255).astype(np.uint8));bg=np.full(a.shape[:2]+(3,),.5);pal=[(.8,.15,.12),(.12,.15,.25),(.85,.6,.45)]
    c=sum(a[...,k:k+1]*np.array(pal[k]) for k in range(3));v=(c+(1-a[...,3:])*bg)**(1/2.2);cv2.imwrite('crowd.jpg',(v[...,::-1]*255).astype(np.uint8))
