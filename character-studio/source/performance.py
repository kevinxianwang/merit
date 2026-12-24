"""Baked FK animation with a two-link reach solution and independent phalanx rotations."""
from mathutils import Euler
P=rig.pose.bones
I=Quaternion((1,0,0,0))
def rot(axis,deg):return Quaternion(Vector(axis).normalized(),math.radians(deg))
def slerp(q,t):return I.slerp(q,t)
def E(t):
    t=max(0,min(t,1));return t*t*(3-2*t)
def ease_at(f,a,b):return E((f-a)/(b-a))
def reach(wrist,pole):
    s=world(bones['upper_arm.R'][0]);e0=world(bones['upper_arm.R'][1]);w0=world(bones['forearm.R'][1])
    A=(e0-s).length;B=(w0-e0).length
    aim=world(wrist)-s;d=min(aim.length,A+B-1e-6);aim.normalize()
    side=world(pole)-s;side-=aim*side.dot(aim);side.normalize()
    along=(A*A-B*B+d*d)/(2*d)
    elbow=s+aim*along+side*math.sqrt(max(0,A*A-along*along))
    w=s+aim*d
    return (e0-s).rotation_difference(elbow-s),(w0-e0).rotation_difference(w-elbow)
def basis(across,down):
    down=Vector(down).normalized();across=Vector(across);across-=down*across.dot(down);across.normalize()
    return Matrix((across,down,across.cross(down))).transposed().to_quaternion()
_,(spread,palmdir,down)=arm(-1)
spread=direction(spread).normalized();down=direction(down).normalized();palm=direction(palmdir).normalized()
handRest=basis(spread,down)
def handq(across,up):
    return basis(across,up)@handRest.inverted()
poses={
 'rest':(I,I,I),
 'lift':(*reach([-159,-74,350],[-173,-15,398]),handq([.66,-.62,-.18],[.20,-.57,.80])),
 'scratchlift':(*reach([-162,-70,347],[-177,-10,391]),handq([.85,.38,-.20],[.18,-.42,.89])),
 'peace':(*reach([-171,-67,285],[-167,-19,374]),handq([.99,.10,.08],[-.14,-.08,1])),
 'contact':(*reach([-193,-34,239],[-183,0,323]),handq([-.13,.98,.08],[.43,.09,.90])),
 'stroke':(*reach([-184,-34,242],[-182,0,329]),handq([-.13,.98,.08],[.46,.105,.88])),
}
def sample_pose(t,keys):
    def tangent(i,channel):
        f,p=keys[i]
        if p not in ['lift','scratchlift'] or i==0 or i==len(keys)-1:return Vector((0,0,0))
        f0,p0=keys[i-1];f1,p1=keys[i+1]
        center=poses[p][channel]
        prev=poses[p0][channel].copy();prev.make_compatible(center)
        nxt=poses[p1][channel].copy();nxt.make_compatible(center)
        return ((center.inverted()@nxt).to_exponential_map()-(center.inverted()@prev).to_exponential_map())/(f1-f0)
    for i,((f0,p0),(f1,p1)) in enumerate(zip(keys,keys[1:])):
        if t<=f1:
            u=(t-f0)/(f1-f0);out=[]
            for channel,(a,b) in enumerate(zip(poses[p0],poses[p1])):
                left=a@Quaternion(tangent(i,channel)*((f1-f0)/3))
                right=b@Quaternion(tangent(i+1,channel)*(-(f1-f0)/3))
                q0=a.slerp(left,u);q1=left.slerp(right,u);q2=right.slerp(b,u)
                out.append(q0.slerp(q1,u).slerp(q1.slerp(q2,u),u))
            return tuple(out)
    return poses['rest']
def local_from_global(name,q,parentq):
    rest=rigdata.bones[name].matrix_local.to_quaternion()
    return rest.inverted()@parentq.inverted()@q@rest
def localrot(name,q):
    rest=rigdata.bones[name].matrix_local.to_quaternion()
    return rest.inverted()@q@rest
def envelope(f,peak,end,fall):
    return ease_at(f,0,peak)*(1-ease_at(f,fall,end))
def perform(action,N):
    act=bpy.data.actions.new(action);act.use_fake_user=True
    rig.animation_data_create();rig.animation_data.action=act
    for p in P:p.matrix_basis=Matrix.Identity(4);p.rotation_mode='QUATERNION'
    last={};previous_roll=0.
    for t in range(N+1):
        f=t+1
        anim={}
        if action=='Idle':
            breath=.5-.5*math.cos(2*math.pi*t/N)
            for name,axis,degrees in [('spine',(1,0,0),-.42),('chest',(1,0,0),.84),('neck',(1,0,0),-.24),('clavicle.R',(0,1,0),.38),('clavicle.L',(0,1,0),-.38)]:
                anim[name]=localrot(name,rot(axis,degrees*breath))
        else:
            peace=action=='ClickPeace'
            keys=([(0,'rest'),(5,'lift'),(12,'peace'),(35,'peace'),(42,'lift'),(48,'rest')] if peace else
                  [(0,'rest'),(8,'scratchlift'),(18,'contact'),(23,'stroke'),(28,'contact'),(33,'stroke'),(38,'contact'),(45,'contact'),(52,'scratchlift'),(60,'rest')])
            up,fore,hand=sample_pose(t,keys)
            gain=envelope(t,12 if peace else 18,N,35 if peace else 45)
            chest=rot((0,0,1),(-2.3 if peace else -3.8)*gain)@rot((0,1,0),1.5*gain)
            clav=chest@rot((0,1,0),5.8*gain)
            anim['chest']=localrot('chest',chest)
            anim['clavicle.R']=local_from_global('clavicle.R',clav,chest)
            anim['upper_arm.R']=local_from_global('upper_arm.R',up,clav)
            # Distribute pronation through the length of the radius and ulna.
            # Each neighboring blend spans only part of the large scratch-hand turn.
            ar,br,_=bones['forearm.R'];axis=direction(br-ar).normalized()
            relative=fore.inverted()@hand
            twist=2*math.atan2(Vector(relative.axis).dot(axis)*math.sin(relative.angle/2),math.cos(relative.angle/2))
            while twist-previous_roll>math.pi:twist-=2*math.pi
            while twist-previous_roll<-math.pi:twist+=2*math.pi
            previous_roll=twist
            base_fore=fore@Quaternion(axis,twist*.12)
            anim['forearm.R']=local_from_global('forearm.R',base_fore,up)
            for j,alpha in enumerate([.55,1.],1):
                n=f'forearm_roll{j}.R'
                anim[n]=local_from_global(n,fore@Quaternion(axis,twist*alpha),base_fore)
            anim['hand.R']=local_from_global('hand.R',hand,base_fore)
            anim['neck']=localrot('neck',rot((0,1,0),(-2.5 if peace else -6.3)*gain))
            anim['head']=localrot('head',rot((0,0,1),(-1.5 if peace else -4)*gain))
            # Keep the opposite arm hanging while the upper body counterbalances.
            anim['upper_arm.L']=local_from_global('upper_arm.L',slerp(chest,.24),chest)
            form=envelope(t,12 if peace else 18,N,35 if peace else 45)
            stroke=(math.sin(math.pi*(t-18)/10)**2 if 18<=t<=38 else 0)
            for i,n in enumerate(DIGITS+['thumb']):
                curls=([0,-2,64,70,29] if peace else [18,22,28,33,24])
                curl=curls[i]*form+(0 if peace else [12,13,8,4,0][i]*stroke)
                # Align bend toward the inward palm; opposing thumb gets its own bend plane.
                axis=down.cross(palm).normalized() if i<4 else (down.cross(palm+spread*.7)).normalized()
                for j in range(1,4):
                    name=f'{n}.{j}.R'
                    splay=([13,-9,-4,-7,-61] if peace else [4,1,-3,-5,-8])[i]*form
                    q=rot(axis,curl*[.92,1.04,.73][j-1])
                    if j==1:q=rot(down.cross(spread),splay)@q
                    anim[name]=localrot(name,q)
        for n,q in anim.items():
            if n in last:q.make_compatible(last[n])
            last[n]=q.copy();p=P[n];p.rotation_quaternion=q;p.keyframe_insert('rotation_quaternion',frame=f,group=n)
    for curve in act.fcurves:
        for key in curve.keyframe_points:key.interpolation='LINEAR'
    return act
actions={name:perform(name,n) for name,n in [('Idle',72),('IdleScratch',60),('ClickPeace',48)]}
def pose(name,frame):
    for p in P:p.matrix_basis=Matrix.Identity(4)
    rig.animation_data.action=actions[name];scene.frame_set(frame);bpy.context.view_layer.update()
if stage in ['C','D']:
    dest=audit/stage;dest.mkdir(exist_ok=True)
    checks=([('ClickPeace',13,-12),('IdleScratch',24,-30),('ClickPeace',7,75)] if stage=='C' else
            [(n,f,0) for n,fs in [('Idle',[1,37,73]),('IdleScratch',[1,9,19,24,29,34,39,53,61]),('ClickPeace',[1,6,13,36,43,49])] for f in fs])
    for n,f,a in checks:
        pose(n,f);camera(a);render(dest/f'{n}-{f:02d}.png',320,392)
    if stage=='C':
        exec((src/'inspect_rig.py').read_text(),globals())
        for n,f in [('ClickPeace',16),('IdleScratch',24)]:
            pose(n,f);camera(0,1.055,.65);render(dest/(n+'-detail.png'),720,560)
    sys.exit(0)
pose('Idle',1)
for name,a in actions.items():
    nla=rig.animation_data.nla_tracks.new();nla.name=name;nla.strips.new(name,1,a);nla.mute=True
# Use separate NLA tracks so exported clip names are stable.
scene.frame_start=1;scene.frame_end=73
camera(0)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active;space.region_3d.view_perspective='CAMERA';space.overlay.show_overlays=False
            space.shading.color_type='TEXTURE';space.shading.light='STUDIO'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Merit Boy.blend'),compress=True)
if stage=='final' or stage=='export':
    # Keep full editing density in the saved blend. Simplify the web representation
    # with the armature disabled, preserving UV charts and deform vertex groups.
    for o in model:
        o.select_set(True)
        faces=len(o.data.polygons)
        count=34000 if 'swept curl sculpture' in o.name else 8500 if 'orbital' in o.name else 3900 if 'denim' in o.name else 3200 if 'arm and' in o.name else 2800 if 'draped' in o.name else 1500
        if faces>count:
            dec=o.modifiers.new('Web topology','DECIMATE');dec.ratio=count/faces
            bpy.context.view_layer.objects.active=o
            bpy.ops.object.modifier_move_to_index(modifier=dec.name,index=0)
            bpy.ops.object.modifier_apply(modifier=dec.name)
    bpy.context.view_layer.objects.active=rig
    bpy.ops.export_scene.gltf(filepath=str(out/'preview'/'merit-boy.glb'),export_format='GLB',use_selection=True,
        export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_anim_slide_to_zero=True,
        export_optimize_animation_keep_anim_armature=False,
        export_yup=True,export_cameras=False,export_lights=False,export_materials='EXPORT',
        export_extras=False,export_all_influences=False)
if stage=='final':
    pose('Idle',1);studio_views(out/'artwork',[('front',0),('side',-90),('back',180),('three-quarter',-34)],880,1024)
    camera(-16,1.15,.58);render(out/'artwork'/'portrait.png',840,840)
    # True animated previews of the final deforming mesh, rendered locally.
    for n,last in [('Idle',73),('IdleScratch',61),('ClickPeace',49)]:
        pose(n,1);camera(-4);scene.frame_start=1;scene.frame_end=last-1
        scene.render.resolution_x=360;scene.render.resolution_y=432;scene.cycles.samples=3
        scene.render.film_transparent=False;scene.render.image_settings.file_format='FFMPEG'
        scene.render.ffmpeg.format='MPEG4';scene.render.ffmpeg.codec='H264';scene.render.ffmpeg.constant_rate_factor='HIGH'
        scene.render.filepath=str(out/'motion'/(n+'.mp4'));bpy.ops.render.render(animation=True)
