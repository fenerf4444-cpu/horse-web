from paths import REPO, WORK
import json,struct,numpy as np
def load(p=REPO+'/tools/models/reference-gallop.glb'):
    d=open(p,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); b=d[28+n:]
    def acc(i):
        a=j['accessors'][i];bv=j['bufferViews'][a['bufferView']];o=bv.get('byteOffset',0)+a.get('byteOffset',0)
        t={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']];k={'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']]
        return np.frombuffer(b,t,a['count']*k,o).reshape(-1,k)
    pr=j['meshes'][0]['primitives'][0]
    P=acc(pr['attributes']['POSITION']).astype(float); F=acc(pr['indices']).reshape(-1,3) if 'indices' in pr else np.arange(len(P)).reshape(-1,3)
    T=[P+acc(t['POSITION']) for t in pr['targets']]
    an=j['animations'][0]; 
    return P,np.array(T),F,[ (acc(s['input']).ravel(),acc(s['output']).reshape(-1,len(T))) for s in an['samplers']]
if __name__=='__main__':
    P,T,F,A=load();print(P.min(0),P.max(0),T.shape,F.shape,A[0][0]);print(np.round(A[0][1],1)[:16])
    import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
    fig,ax=plt.subplots(4,4,figsize=(22,18));ax=ax.ravel()
    for i in range(15):
        ax[i].triplot(T[i][:,2],T[i][:,1],F,lw=.4);ax[i].set_aspect('equal');ax[i].set_title(i);ax[i].set_xlim(-160,160);ax[i].set_ylim(-5,215)
    ax[15].triplot(P[:,2],P[:,1],F,lw=.4);ax[15].set_aspect('equal');plt.tight_layout();plt.savefig('ro.png',dpi=60)
