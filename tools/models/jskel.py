import numpy as np
JB=[('jpel',None,(.03,1.80,0)),('jsp','jpel',(.15,1.885,0)),('jch','jsp',(.31,1.945,0)),('jnk','jch',(.495,1.985,0)),('jhd','jnk',(.575,2.035,0))]
for s,sd in(('L',-1),('R',1)):
    JB+=[('jua'+s,'jch',(.455,1.945,.165*sd)),('jfa'+s,'jua'+s,(.465,1.69,.225*sd)),('jha'+s,'jfa'+s,(.675,1.605,.065*sd)),
         ('jth'+s,'jpel',(.045,1.77,.085*sd)),('jsh'+s,'jth'+s,(.365,1.50,.205*sd)),('jft'+s,'jsh'+s,(.095,1.20,.255*sd))]
JN=[b[0] for b in JB];JI={n:i for i,n in enumerate(JN)};JP=[-1 if b[1] is None else JI[b[1]] for b in JB];JH=np.array([b[2] for b in JB],float)
