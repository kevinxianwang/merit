"""Run inside Blender with the delivered scene open."""
import bpy,json
from pathlib import Path
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
images=[i for i in bpy.data.images if i.source=='FILE']
assert images and all(i.packed_file is not None for i in images)
assert len(rig.data.bones)==53
actions={a.name:list(a.frame_range) for a in bpy.data.actions}
assert actions=={'Idle':[1,73],'IdleScratch':[1,61],'ClickPeace':[1,49]}
for collection in ('Ivory tee','Jeans','Cream sneakers','Curls','Skin','Face'):
    assert len(bpy.data.collections[collection].objects)>0
scene=bpy.context.scene
assert scene.render.fps==24 and rig.animation_data.action.name=='Idle'
result=dict(blender=bpy.app.version_string,packed_images=len(images),bones=len(rig.data.bones),
            mesh_objects=sum(o.type=='MESH' for o in scene.objects),actions=actions)
(Path(bpy.data.filepath).parent/'verification'/'native-results.json').write_text(json.dumps(result,indent=2))
print(result)
