import paths
import json,urllib.request,os,sys,subprocess
from concurrent.futures import ThreadPoolExecutor as T
def j(a): return json.loads(subprocess.check_output(['curl','-s','https://api.polyhaven.com/files/'+a]))
J=[]
for t in 'raked_dirt leafy_grass sparse_grass grass_path_2 park_sand baseball_playground aerial_grass_rock dirty_concrete dirt'.split():
    d=j(t);
    for k,n in(('Diffuse','d'),('nor_gl','n')): J.append((d[k]['1k']['jpg']['url'],f'dl/tex/{t}_{n}.jpg'))
for h in 'kloofendal_48d_partly_cloudy_puresky industrial_sunset_puresky kloofendal_overcast_puresky qwantani_night_puresky qwantani_dusk_2_puresky kloofendal_43d_clear_puresky qwantani_late_afternoon_puresky'.split():
    J.append((j(h)['hdri']['2k']['hdr']['url'],f'dl/hdr/{h}.hdr'))
g=j('horse_head')['gltf']['1k']['gltf'];J.append((g['url'],'dl/hd/m.gltf'));J+=[(x['url'],f'dl/hd/{n}') for n,x in g['include'].items()]
for m in 'island_tree_01 island_tree_02 tree_small_02 shrub_02'.split():
    g=j(m)['gltf']['1k']['gltf'];J.append((g['url'],f'dl/{m}/m.gltf'));J+=[(x['url'],f'dl/{m}/{n}') for n,x in g['include'].items()]
for _,p in J: os.makedirs(os.path.dirname(p),exist_ok=True)
with T(8) as e: r=list(e.map(lambda a:subprocess.call(['curl','-s','-o',a[1],a[0]]),J))
print(len(J),sum(r))
