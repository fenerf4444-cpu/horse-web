import numpy as np
from skel import *
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def chain(v,names,rad):
    P=[HEAD[IX[n]] for n in names]+[END[IX[names[-1]]]]
    w=np.zeros((len(v),len(names)));rem=np.ones(len(v))
    for i in range(1,len(names)):
        a=P[i]-P[i-1];b=P[i+1]-P[i];d=a/np.linalg.norm(a)+b/np.linalg.norm(b);d[2]=0;d/=np.linalg.norm(d)
        t=ss(-rad[i-1],rad[i-1],(v-P[i])@d);w[:,i-1]=rem*(1-t);rem=rem*t
    w[:,-1]=rem;return w
def segd(v,names):
    d=np.full(len(v),9.)
    P=[HEAD[IX[n]] for n in names]+[END[IX[names[-1]]]]
    for a,b in zip(P[:-1],P[1:]):
        ab=b-a;t=np.clip((v-a)@ab/(ab@ab),0,1);d=np.minimum(d,np.linalg.norm(v-a-t[:,None]*ab,axis=1))
    return d
def weights(v):
    W=np.zeros((len(v),len(N)));tn=['pelvis','body','chest','neck1','neck2','neck3','head']
    # torso chain on explicit planes
    J=[((-.22,1.36),(1,0),.22),((.14,1.36),(1,0),.22),((.50,1.31),(.8,.6),.17),((.76,1.49),(.85,.53),.12),((1.0,1.62),(.85,.53),.10),((1.135,1.70),(.97,.05),.055)]
    rem=np.ones(len(v))
    for i,(p,d,r) in enumerate(J):
        t=ss(-r,r,(v[:,0]-p[0])*d[0]+(v[:,1]-p[1])*d[1]);W[:,IX[tn[i]]]=rem*(1-t);rem=rem*t
    W[:,IX['head']]=rem
    for s,sd in(('L',-1),('R',1)):
        z=v[:,2]*sd;up=np.stack([v[:,0],v[:,1],v[:,2]],1)
        f=[a+s for a in('scap','hum','rad','fcan','fpas','fhoof')];c=chain(v,f,[.12,.075,.05,.03,.02])
        d=segd(v,f);L=ss(1.40,1.02,v[:,1])*ss(.0,.09,z)*(1-ss(.12,.24,d));L=np.maximum(L,ss(.92,.80,v[:,1])*(1-ss(.11,.17,d))*ss(.0,.04,z));c*=L[:,None]
        h=[a+s for a in('fem','tib','hcan','hpas','hhoof')];c2=chain(v,h,[.09,.06,.032,.02])
        d2=segd(v,h);L2=ss(1.46,1.06,v[:,1])*ss(-.005,.085,z)*(1-ss(.17,.33,d2));L2=np.maximum(L2,ss(.98,.82,v[:,1])*(1-ss(.14,.22,d2))*ss(.0,.04,z));c2*=L2[:,None]
        W*=(1-L)[:,None];W*=(1-L2)[:,None]
        for i,n in enumerate(f): W[:,IX[n]]+=c[:,i]
        for i,n in enumerate(h): W[:,IX[n]]+=c2[:,i]
        e=ss(.0,.05,v[:,1]-1.80)*(np.abs(v[:,2]*sd-.075)<.075)*(v[:,0]>1.13)*(v[:,0]<1.30)
        W*=(1-e)[:,None];W[:,IX['ear'+s]]+=e
    return W/W.sum(1,keepdims=True)
