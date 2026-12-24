"""Blender 4.3+ entry point. Run with --python-exit-code 1 --python build.py -- CACHE STAGE."""
import sys, json, math
from pathlib import Path
import bpy, bmesh, numpy as np
from mathutils import Vector, Matrix, Quaternion
src=Path(__file__).resolve().parent
sys.path.insert(0,str(src))
from anatomy import skeleton,arm,DIGITS
out=src.parent
cache=Path(sys.argv[sys.argv.index('--')+1])
stage=sys.argv[sys.argv.index('--')+2] if len(sys.argv)>sys.argv.index('--')+2 else 'final'
items=json.loads((cache/'manifest.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=24
bpy.context.preferences.filepaths.save_version=0
scale=1.4/844
def world(p):
    return Vector((p[0]*scale,p[1]*scale,(862-p[2])*scale))
def direction(p):return Vector((p[0],p[1],-p[2]))
def collection(name):
    c=bpy.data.collections.get(name)
    if c is None:
        c=bpy.data.collections.new(name);scene.collection.children.link(c)
    return c
def move(obj,group):
    for c in list(obj.users_collection):c.objects.unlink(obj)
    collection(group).objects.link(obj)
def linear(n):
    v=n/255.
    return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
def material(name,color,rough=.77):
    mat=bpy.data.materials.new(name);mat.diffuse_color=(*map(linear,color),1);mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=mat.diffuse_color
    bs.inputs['Roughness'].default_value=rough;bs.inputs['Specular IOR Level'].default_value=.21
    return mat
clay=material('Porcelain · silhouette study',[206,186,165])
skin=material('Skin · apricot',[242,154,84],.68)
bones=skeleton()
rigdata=bpy.data.armatures.new('Merit • deform skeleton')
rig=bpy.data.objects.new('Merit Boy | Rig',rigdata)
collection('Skeleton').objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name,(head,tail,parent) in bones.items():
    b=rigdata.edit_bones.new(name);b.head=world(head);b.tail=world(tail)
    if parent:
        b.parent=rigdata.edit_bones[parent]
        b.use_connect=(b.head-b.parent.tail).length<1e-6
bpy.ops.object.mode_set(mode='OBJECT')
rig.show_in_front=True;rigdata.display_type='STICK'
def soft(lo,hi,value):
    t=np.clip((value-lo)/(hi-lo),0,1);return t*t*(3-2*t)
def dist_to_line(points,start,end):
    start=np.array(start);v=np.array(end)-start
    t=np.clip(((points-start)@v)/np.dot(v,v),0,1)
    return np.linalg.norm(points-start-t[:,None]*v,axis=1)
def influences(m,v):
    x,y,row=v.T;side='R' if m['name'].startswith('R') else 'L'
    one=np.ones(len(v));part=m['part'];kind=m['kind']
    if kind=='head':return {'head':one}
    if kind=='neck':
        w=soft(278,310,row)
        return {'neck':1-w,'chest':w}
    if part=='Cream sneakers':return {'foot.'+side:one}
    if part=='Jeans':
        thigh=soft(483,545,row);shin=soft(594,655,row)
        return {'root':1-thigh,'thigh.'+side:thigh*(1-shin),'shin.'+side:shin}
    if kind=='digit':
        ns=[f"{m['digit']}.{j}.{side}" for j in range(1,4)]
        base=np.array(bones[ns[0]][0]);tip=np.array(bones[ns[-1]][1])
        axis=(tip-base)/np.linalg.norm(tip-base)
        d=(v-base)@axis
        joints=[(np.array(bones[n][0])-base)@axis for n in ns]
        f1=soft(-3.5,3.5,d);f2=soft(joints[1]-3.0,joints[1]+3.0,d);f3=soft(joints[2]-2.5,joints[2]+2.5,d)
        return {'hand.'+side:1-f1,ns[0]:f1*(1-f2),ns[1]:f2*(1-f3),ns[2]:f3}
    if kind=='arm':
        names=[n+'.'+side for n in ['upper_arm','forearm','hand']]
        dd=np.stack([dist_to_line(v,*bones[n][:2]) for n in names],1)
        # The falloff tightens at the finger webs, keeping adjacent digits independent.
        sigma=np.interp(row,[335,405,439,470,497,509,550],[22,16,16,11,8,3.8,2.6])
        score=-(dd**2)/(2*sigma[:,None]**2)
        W=np.exp(score-score.max(1)[:,None])
        groups=dict(zip(names,W.T))
        fore='forearm.'+side
        a,b,_=bones[fore];d=b-a;t=np.clip(((v-a)@d)/np.dot(d,d),0,1)
        mid=soft(.10,.60,t);end=soft(.49,.91,t);base=groups[fore].copy()
        groups[fore]=base*(1-mid)
        groups['forearm_roll1.'+side]=base*mid*(1-end)
        groups['forearm_roll2.'+side]=base*mid*end
        return groups
    if kind=='sleeve':
        u=soft(38,81,abs(x))*.77+soft(328,378,row)*.23
        return {'upper_arm.'+side:u,'clavicle.'+side:(1-u)*.64,'chest':(1-u)*.36}
    pelvis=soft(413,482,row);cl=soft(28,65,abs(x))*(1-soft(328,390,row))*.76
    return {'root':pelvis,'spine':(1-pelvis)*.35*(1-cl),'chest':(1-pelvis)*.65*(1-cl),
            'clavicle.R':cl*(x<0),'clavicle.L':cl*(x>=0)}
def weights(obj,groups):
    names=list(groups);W=np.column_stack([groups[n] for n in names])
    ids=np.argsort(-W,axis=1)[:,:4];w=np.take_along_axis(W,ids,axis=1)
    w[w<.002*w[:,0,None]]=0;w/=w.sum(1)[:,None]
    vg=[obj.vertex_groups.new(name=n) for n in names]
    for j,group in enumerate(vg):
        row,col=np.where((ids==j)&(w>0))
        rigid=row[w[row,col]>.999999]
        if len(rigid):group.add(rigid.tolist(),1,'REPLACE')
        for i,c in zip(row[w[row,col]<=.999999],col[w[row,col]<=.999999]):
            group.add([int(i)],float(w[i,c]),'REPLACE')
model=[]
for m in items:
    data=np.load(cache/(m['key']+'.npz'));v=data['v'];faces=data['f']
    xyz=v*scale;xyz[:,2]=(862-v[:,2])*scale
    mesh=bpy.data.meshes.new(m['name']);mesh.from_pydata(xyz.tolist(),[],faces.tolist());mesh.update()
    if m['texture']:
        layer=mesh.uv_layers.new(name='Artwork UV');layer.data.foreach_set('uv',data['uv'].ravel())
    mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),dtype=bool))
    # Recompute winding consistently including both loft caps and implicit volumes.
    bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(mesh);bm.free()
    obj=bpy.data.objects.new(m['name'],mesh);collection(m['part']).objects.link(obj)
    if stage=='A':mat=clay
    elif m['texture']:
        mat=material(m['name']+' · artwork',[208,177,149],.74 if m['part']!='Curls' else .57)
        tree=mat.node_tree;tex=tree.nodes.new('ShaderNodeTexImage');tex.location=(-340,260)
        tex.image=bpy.data.images.load(str(cache/(m['key']+'.jpg')));tex.image.name=m['name']+' | pigment';tex.image.pack()
        tree.links.new(tex.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Base Color'])
    else:mat=skin
    mesh.materials.append(mat)
    weights(obj,influences(m,v))
    # Reduce fine implicit triangulation before the deform modifier is installed.
    if m['kind']=='arm' or m['part']=='Curls':
        dec=obj.modifiers.new('Optimize sculpt topology','DECIMATE')
        dec.ratio=.30 if m['kind']=='arm' else .58
        bpy.context.view_layer.objects.active=obj
        bpy.ops.object.modifier_apply(modifier=dec.name)
    mod=obj.modifiers.new('Merit skeleton','ARMATURE');mod.object=rig
    obj.parent=rig;model.append(obj)
def track(obj,target):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def area(name,pos,power,size,color,target=(0,0,.82)):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color
    light=bpy.data.objects.new(name,d);collection('Studio').objects.link(light);light.location=pos;track(light,target)
area('Window | key',(-2.7,-3.5,4.2),175,3.2,(1,.94,.88))
area('Bounce | fill',(2.8,-2,2.3),105,3.3,(.85,.90,1))
area('Softbox | rim',(1.2,2.7,3.8),150,2.2,(1,.93,.84))
scene.world=bpy.data.worlds.new('Neutral cyclorama');scene.world.use_nodes=True
bg=scene.world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.8,.8,.8,1);bg.inputs[1].default_value=.66
camdata=bpy.data.cameras.new('Portrait');cam=bpy.data.objects.new('Portrait camera',camdata);collection('Studio').objects.link(cam)
scene.camera=cam;camdata.type='ORTHO'
def camera(angle=0,target=.70,ortho=1.55):
    a=math.radians(angle);cam.location=(3.8*math.sin(a),-3.8*math.cos(a),target+.035);track(cam,(0,0,target));camdata.ortho_scale=ortho
camera()
scene.render.engine='CYCLES';scene.cycles.samples=9;scene.cycles.use_denoising=True
scene.render.film_transparent=True;scene.view_settings.view_transform='Standard'
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.render.resolution_percentage=100
def render(path,w=540,h=680):
    scene.render.resolution_x=w;scene.render.resolution_y=h;scene.render.filepath=str(path);bpy.ops.render.render(write_still=True)
def studio_views(prefix,angles,w,h):
    for label,a in angles:
        camera(a); render(prefix/f'{label}.png',w,h)
audit=out/'verification'
if stage in ['A','B']:
    p=audit/stage;p.mkdir(exist_ok=True)
    studio_views(p,[('front',0),('side',-90),('back',180),('three-quarter',-34)],352,432)
    if stage=='B':
        camera(-16,1.16,.54);render(p/'portrait.png',520,520)
    sys.exit(0)
exec((src/'performance.py').read_text(),globals())
