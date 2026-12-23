from paths import REPO, WORK
import bpy,sys,math,random,numpy as np
from mathutils import Vector,Matrix
OUT=WORK+'/imp/'
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=40;s.cycles.use_denoising=False
    s.render.film_transparent=True;s.render.resolution_x=s.render.resolution_y=512;s.view_settings.view_transform='Standard'
    s.cycles.max_bounces=6;s.cycles.transparent_max_bounces=24
    w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.85,1,1);w.node_tree.nodes['Background'].inputs[1].default_value=.9
    l=bpy.data.lights.new('s','SUN');l.energy=3.6;l.angle=.03;l.color=(1,.95,.85);o=bpy.data.objects.new('s',l);o.rotation_euler=(math.radians(48),0,math.radians(-38));s.collection.objects.link(o)
    return s
def shot(s,name,fill=.97):
    bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
    lo=np.full(3,1e9);hi=-lo
    for o in s.objects:
        if o.type=='MESH' and not o.hide_render:
            v=np.empty(len(o.data.vertices)*3,np.float32);o.data.vertices.foreach_get('co',v);v=v.reshape(-1,3)@np.array(o.matrix_world)[:3,:3].T+np.array(o.matrix_world)[:3,3];lo=np.minimum(lo,v.min(0));hi=np.maximum(hi,v.max(0))
    size=max(hi[0]-lo[0],hi[2]-lo[2])/fill;c=bpy.data.cameras.new('c');c.type='ORTHO';c.ortho_scale=size;c.clip_end=1000;o=bpy.data.objects.new('c',c);s.collection.objects.link(o)
    o.location=((lo[0]+hi[0])/2,lo[1]-60,lo[2]+size*.5);o.rotation_euler=(math.pi/2,0,0);s.camera=o;s.render.filepath=OUT+name+'.png';bpy.ops.render.render(write_still=True);print(name,'size',size,(hi-lo).round(1),flush=True)
def leafmat(c,tr=.35):
    m=bpy.data.materials.new('l');m.use_nodes=True;n=m.node_tree;n.nodes.clear();d=n.nodes.new('ShaderNodeBsdfDiffuse');t=n.nodes.new('ShaderNodeBsdfTranslucent');mx=n.nodes.new('ShaderNodeMixShader');out=n.nodes.new('ShaderNodeOutputMaterial');a=n.nodes.new('ShaderNodeVertexColor');a.layer_name='C'
    n.links.new(a.outputs[0],d.inputs[0]);n.links.new(a.outputs[0],t.inputs[0]);mx.inputs[0].default_value=tr;n.links.new(d.outputs[0],mx.inputs[1]);n.links.new(t.outputs[0],mx.inputs[2]);n.links.new(mx.outputs[0],out.inputs[0]);return m
def leaves(s,P,N,size,asp,cols,rng):
    n=len(P);u=rng.normal(size=(n,3));u-=N*(u*N).sum(1,keepdims=True);u/=np.linalg.norm(u,axis=1,keepdims=True);w=np.cross(N,u);sz=size*rng.uniform(.6,1.3,(n,1))
    V=np.stack([P-u*sz,P+w*sz*asp,P+u*sz,P-w*sz*asp],1).reshape(-1,3);me=bpy.data.meshes.new('l');F=np.arange(4*n).reshape(-1,4);me.from_pydata(V.tolist(),[],F.tolist())
    c=np.repeat(cols*rng.uniform(.7,1.3,(n,1)),4,0);a=me.color_attributes.new('C','FLOAT_COLOR','POINT');a.data.foreach_set('color',np.c_[c,np.ones(len(c))].astype(np.float32).ravel());me.materials.append(leafmat(0));o=bpy.data.objects.new('l',me);s.collection.objects.link(o)
def stick(s,a,b,r0,r1,col=(.16,.11,.07)):
    a,b=Vector(a),Vector(b);bpy.ops.mesh.primitive_cone_add(vertices=10,radius1=r0,radius2=r1,depth=(b-a).length,location=(a+b)/2);o=bpy.context.object;o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler();m=bpy.data.materials.new('b');m.use_nodes=True;m.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(*col,1);m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=1;o.data.materials.append(m)
rng=np.random.default_rng(4)
def dirs(n): d=rng.normal(size=(n,3));return d/np.linalg.norm(d,axis=1,keepdims=True)
def blobs(C,R,n,size,col,s,asp=.45,squash=1):
    k=rng.choice(len(C),n,p=R**2/np.sum(R**2));d=dirs(n);r=R[k,None]*rng.uniform(.6,1.08,(n,1))**.5;P=C[k]+d*r*[1,1,squash];N=d+rng.normal(size=(n,3))*.6;N/=np.linalg.norm(N,axis=1,keepdims=True)
    leaves(s,P,N,size,asp,np.array(col)*np.ones((n,1)),rng)
for name in sys.argv[1:]:
    s=reset()
    if name.startswith('gltf:'):
        nm=name[5:];bpy.ops.import_scene.gltf(filepath=WORK+f'/dl/{nm}/m.gltf')
        ms=[o for o in s.objects if o.type=='MESH'];print([ (o.name,len(o.data.polygons)) for o in ms])
        if len(ms)>1 and nm!='island_tree_01' and nm!='island_tree_02':
            for o in ms[1:]: o.hide_render=True
        shot(s,nm)
    elif name=='cypress':
        n=60000;z=rng.uniform(0,1,n)**.8;prof=np.clip(np.sin(np.pi*np.clip(z*.86+.13,0,1))**.7,0,1)*1.05*(1+.13*np.sin(z*40+rng.integers(0,6,n)));a=rng.uniform(0,2*np.pi,n);r=prof*(1+.12*np.sin(a*5+z*22)+.08*np.sin(a*11-z*31))*rng.uniform(.72,1.03,n);P=np.c_[r*np.cos(a),r*np.sin(a),.35+z*9.5];N=np.c_[np.cos(a),np.sin(a),np.full(n,.3)]+rng.normal(size=(n,3))*.4;N/=np.linalg.norm(N,axis=1,keepdims=True)
        leaves(s,P,N,.11,.4,np.array([.055,.105,.035])*np.ones((n,1)),rng);stick(s,(0,0,0),(0,0,2),.16,.1);shot(s,name)
    elif name=='poplar':
        C=[];R=[]
        for i in range(60):
            z=rng.uniform(1.8,14.2);w=1.45*np.sin(np.pi*np.clip((z-.8)/14.4,0,1))**.8;a=rng.uniform(0,6.28);C.append([w*.55*np.cos(a),w*.55*np.sin(a),z]);R.append(.35+w*.5)
        blobs(np.array(C),np.array(R),70000,.15,[.12,.19,.045],s,.6,1.5);stick(s,(0,0,0),(0,0,12),.22,.05,(.3,.27,.22));shot(s,name)
    elif name=='pine':
        C=[];R=[]
        for i in range(46):
            a=rng.uniform(0,6.28);r=4.6*rng.uniform(0,1)**.5;C.append([r*np.cos(a),r*np.sin(a),8.3+1.5*(1-(r/4.9)**2)+rng.normal()*.2]);R.append(1.25)
        C=np.array(C);blobs(C,np.array(R),90000,.16,[.075,.135,.04],s,.16,.6);stick(s,(0,0,0),(.4,0,5.6),.34,.22,(.24,.13,.08))
        for c in C[::2]: stick(s,(.4,0,5.5),c,.12,.03,(.24,.13,.08))
        shot(s,name)
    elif name=='broad':
        C=[];R=[]
        for i in range(210):
            d=dirs(1)[0];d[2]=abs(d[2])*1.15-.35 if rng.random()<.8 else d[2]
            q=d*[4.3,4.3,4.0]*rng.uniform(.3,1)**.4*(1+.16*math.sin(3*math.atan2(d[1],d[0])+1))+[0,0,6.6]
            if q[2]<4.6: continue
            C.append(q);R.append(rng.uniform(.35,.95))
        blobs(np.array(C),np.array(R),80000,.15,[.105,.155,.04],s,.55,.7);stick(s,(0,0,0),(.1,0,6),.36,.22,(.12,.095,.07))
        for k in range(11):
            a=k*1.9;stick(s,(.05,0,2.4+.15*k),(3.2*math.cos(a),3.2*math.sin(a),6+.25*k),.17,.04,(.12,.095,.07))
        shot(s,name)
    elif name=='bush':
        C=np.c_[rng.uniform(-1.5,1.5,40),rng.uniform(-.7,.7,40),rng.uniform(.1,1.35,40)+rng.normal(size=40)*.1];C[:,2]*=1-.25*np.abs(C[:,0]/1.5)**2
        blobs(C,rng.uniform(.25,.55,40),60000,.055,[.085,.15,.04],s,.55,.9);shot(s,name)
    elif name=='palm':
        t=np.linspace(0,1,14);pts=[(.5*math.sin(u*1.4),0,7.6*u) for u in t]
        for i in range(13): stick(s,pts[i],pts[i+1],.24-.06*t[i],.21-.06*t[i],(.14,.105,.07))
        top=np.array(pts[-1]);Ps=[];Ns=[];Us=[];cols=[]
        V=[];F=[];Cc=[]
        for k in range(46):
            a=k*2.39996;el=np.interp(k,[0,45],[1.25,-.55]);L=3.3*rng.uniform(.85,1.1);h=np.array([math.cos(a),math.sin(a),0.]);dead=k>41
            for j in range(56):
                u=(j+3)/58;p=top+h*L*u*math.cos(el*(1-u*.4))+np.array([0,0,1])*(L*u*math.sin(el)-1.35*u*u*L*.5);sd=np.cross(h,[0,0,1.]);ll=.62*math.sin(math.pi*min(1,u*.86+.12))**.6
                for sg in(-1,1):
                    d=sd*sg*.85+h*.5+np.array([0,0,-.38+rng.normal()*.12]);d/=np.linalg.norm(d);w=h*.028;b=len(V);V+= [p-w,p+w,p+d*ll];F.append((b,b+1,b+2));Cc+=[np.array([.3,.22,.09] if dead else [.13,.2,.05])*rng.uniform(.75,1.25)]*3
        me=bpy.data.meshes.new('p');me.from_pydata([tuple(v) for v in V],[],F);a=me.color_attributes.new('C','FLOAT_COLOR','POINT');a.data.foreach_set('color',np.c_[np.array(Cc),np.ones(len(V))].astype(np.float32).ravel());me.materials.append(leafmat(0));s.collection.objects.link(bpy.data.objects.new('p',me));shot(s,name)
