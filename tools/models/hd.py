from paths import REPO, WORK
import bpy,numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=WORK+'/dl/hd/m.gltf')
o=[o for o in bpy.context.scene.objects if o.type=='MESH'][0];me=o.data;me.calc_loop_triangles()
V=np.array([o.matrix_world@v.co for v in me.vertices]);F=np.array([t.vertices for t in me.loop_triangles])
np.savez(WORK+'/hd.npz',V=V,F=F)
import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
fig,ax=plt.subplots(1,2,figsize=(20,12));
ax[0].triplot(-V[:,1],V[:,2],F,lw=.25);ax[0].set_xticks(np.arange(-.12,.24,.02));ax[0].set_yticks(np.arange(0,.44,.02));ax[0].grid();ax[0].set_aspect('equal')
ax[1].triplot(V[:,0],V[:,2],F,lw=.25);ax[1].set_aspect('equal');ax[1].grid();plt.tight_layout();plt.savefig(WORK+'/hd.png',dpi=65)
