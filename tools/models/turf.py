import paths
import numpy as np,cv2
rng=np.random.default_rng(1);S=1024;K=2
img=np.zeros((S,S,3),np.float32);h=np.zeros((S,S),np.float32)
img[:]=(.10,.13,.055)
n=70000;P=rng.uniform(0,S,(n,2));order=np.linspace(0,1,n)
big=cv2.GaussianBlur(cv2.resize(rng.normal(size=(16,16)).astype(np.float32),(S,S),interpolation=cv2.INTER_CUBIC),(0,0),20,borderType=cv2.BORDER_WRAP if False else cv2.BORDER_REFLECT)
# seamless low-frequency noise
fx=np.fft.fftfreq(S)[:,None]*S;fy=np.fft.fftfreq(S)[None]*S;f=np.hypot(fx,fy)
def noise(a,b): 
    g=np.fft.ifft2(np.fft.fft2(rng.normal(size=(S,S)))*np.exp(-(f/b)**2)*(1-np.exp(-(f/a)**2))).real;return (g/g.std()).astype(np.float32)
hue=noise(2,14);
for i in range(n):
    x,y=P[i];a=rng.normal(np.pi/2,1.1);L=rng.uniform(14,34);c=rng.normal()*.5;t=order[i]
    w=rng.uniform(1.6,3.2);u=hue[int(y)%S,int(x)%S]*.5+rng.normal()*.7
    col=np.array([.21,.30,.09])*(.45+.75*t)*rng.uniform(.8,1.2)*np.array([1+.16*u,1+.04*u,1-.1*u])
    if rng.random()<.035: col=np.array([.42,.38,.2])*(.6+.5*t)
    pts=[(x,y),(x+np.cos(a)*L*.5,y+np.sin(a)*L*.5),(x+np.cos(a+c)*L,y+np.sin(a+c)*L)]
    for ox in(0,-S if x>S/2 else S):
        for oy in(0,-S if y>S/2 else S):
            q=[(int((p[0]+ox)*16),int((p[1]+oy)*16)) for p in pts]
            if all(not(-40*16<p[0]<(S+40)*16 and -40*16<p[1]<(S+40)*16) for p in q): continue
            for k in(0,1):
                cv2.line(img,q[k],q[k+1],(col*(.8+.35*k)).tolist(),max(1,int(round(w-k))),cv2.LINE_AA,4);cv2.line(h,q[k],q[k+1],float(t*.8+.2*k),max(1,int(round(w-k))),cv2.LINE_AA,4)
def save(img,h,name,st):
    b=lambda a,s:cv2.GaussianBlur(np.pad(a,16,mode='wrap'),(0,0),s)[16:-16,16:-16]
    H=b(h,1.0);gx=(np.roll(H,-1,1)-np.roll(H,1,1))*st;gy=(np.roll(H,-1,0)-np.roll(H,1,0))*st
    N=np.dstack([-gx,gy,np.ones_like(gx)]);N/=np.linalg.norm(N,axis=2,keepdims=True)
    c=np.clip(img,0,1)**(1/2.2);cv2.imwrite(f'dl/tex/{name}_d.jpg',(c[...,::-1]*255).astype(np.uint8),[1,86]);cv2.imwrite(f'dl/tex/{name}_n.jpg',((N[...,::-1]*.5+.5)*255).astype(np.uint8),[1,86])
save(img,h,'turf',2.2)
