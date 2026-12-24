import numpy as np
JB=[('jpel',None,(.03,1.80,0)),('jsp','jpel',(.15,1.885,0)),('jch','jsp',(.31,1.945,0)),('jnk','jch',(.495,1.985,0)),('jhd','jnk',(.575,2.035,0))]
for s,sd in(('L',-1),('R',1)):
    JB+=[('jua'+s,'jch',(.455,1.945,.165*sd)),('jfa'+s,'jua'+s,(.465,1.69,.225*sd)),('jha'+s,'jfa'+s,(.675,1.605,.065*sd)),
         ('jth'+s,'jpel',(.045,1.77,.085*sd)),('jsh'+s,'jth'+s,(.365,1.50,.205*sd)),('jft'+s,'jsh'+s,(.095,1.20,.255*sd))]
JB+=[('jgog','jhd',(.66,2.10,0))]  # goggles, so they can be pushed up on the helmet
JN=[b[0] for b in JB];JI={n:i for i,n in enumerate(JN)};JP=[-1 if b[1] is None else JI[b[1]] for b in JB];JH=np.array([b[2] for b in JB],float)
# Reins: where each fist holds them, the slack point halfway to the bit, and the loop hanging over the neck
RN=['rnL','rnR','rmL','rmR','rb']
RH=np.array([(.752,1.578,-.058),(.752,1.578,.058),(1.12,1.40,-.200),(1.12,1.40,.200),(.80,1.36,.15)],float)
RI={n:i for i,n in enumerate(RN)}
