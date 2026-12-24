import numpy as np
fz,hz=.146,.146
BONES=[('body',None,(-.05,1.36,0)),('pelvis','body',(-.36,1.38,0)),('chest','body',(.22,1.36,0)),
('neck1','chest',(.50,1.33,0)),('neck2','neck1',(.76,1.49,0)),('neck3','neck2',(1.0,1.62,0)),('head','neck3',(1.165,1.70,0)),
('earL','head',(1.215,1.795,-.075)),('earR','head',(1.215,1.795,.075)),
('tail1','pelvis',(-.78,1.44,0)),('tail2','tail1',(-.90,1.30,0)),('tail3','tail2',(-.95,1.08,0)),('tail4','tail3',(-.965,.82,0))]
for s,sd in(('L',-1),('R',1)):
    BONES+=[('scap'+s,'chest',(.40,1.42,.13*sd)),('hum'+s,'scap'+s,(.565,1.10,fz*sd)),('rad'+s,'hum'+s,(.408,.95,fz*sd)),('fcan'+s,'rad'+s,(.440,.545,fz*sd)),('fpas'+s,'fcan'+s,(.437,.195,fz*sd)),('fhoof'+s,'fpas'+s,(.490,.09,fz*sd)),
            ('fem'+s,'pelvis',(-.50,1.22,.14*sd)),('tib'+s,'fem'+s,(-.33,.97,hz*sd)),('hcan'+s,'tib'+s,(-.672,.585,hz*sd)),('hpas'+s,'hcan'+s,(-.655,.195,hz*sd)),('hhoof'+s,'hpas'+s,(-.602,.09,hz*sd))]
# Lower jaw and a tongue in three joints (see mouth.py)
BONES+=[('hjaw','head',(1.40,1.445,0)),('tng1','hjaw',(1.480,1.411,0)),('tng2','tng1',(1.545,1.383,0)),('tng3','tng2',(1.580,1.367,0))]
N=[b[0] for b in BONES];IX={n:i for i,n in enumerate(N)};PAR=[-1 if b[1] is None else IX[b[1]] for b in BONES];HEAD=np.array([b[2] for b in BONES],float)
TIP={'head':(1.62,1.42,0),'earL':(1.24,1.92,-.09),'earR':(1.24,1.92,.09),'tail4':(-.96,.5,0),'pelvis':(-.72,1.38,0),'body':(-.05,1.36,0),'hjaw':(1.60,1.35,0),'tng3':(1.61,1.355,0)}
for s,sd in(('L',-1),('R',1)): TIP['fhoof'+s]=(.55,.0,fz*sd);TIP['hhoof'+s]=(-.545,.0,hz*sd)
CH={'chest':'neck1','neck1':'neck2','neck2':'neck3','neck3':'head','tail1':'tail2','tail2':'tail3','tail3':'tail4','tng1':'tng2','tng2':'tng3'}
for s in 'LR': CH.update({a+s:b+s for a,b in(('scap','hum'),('hum','rad'),('rad','fcan'),('fcan','fpas'),('fpas','fhoof'),('fem','tib'),('tib','hcan'),('hcan','hpas'),('hpas','hhoof'))})
END=np.array([TIP[n] if n in TIP else HEAD[IX[CH[n]]] for n in N])
