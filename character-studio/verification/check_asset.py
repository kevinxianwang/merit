"""Validate the delivered GLB container, embedded textures, joints and actual animation data."""
import hashlib
import json
import math
from pathlib import Path
import struct
here=Path(__file__).resolve().parent
path=here.parent/'preview'/'merit-boy.glb'
raw=path.read_bytes()
magic,version,length=struct.unpack_from('<4sII',raw)
assert magic==b'glTF' and version==2 and length==len(raw)
length,kind=struct.unpack_from('<I4s',raw,12)
assert kind==b'JSON'
g=json.loads(raw[20:20+length])
binary=20+length+8
def array(i):
    a=g['accessors'][i];b=g['bufferViews'][a['bufferView']]
    size={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
    assert a['componentType']==5126
    start=binary+b.get('byteOffset',0)+a.get('byteOffset',0)
    stride=b.get('byteStride',size*4)
    return [struct.unpack_from('<'+'f'*size,raw,start+j*stride) for j in range(a['count'])]
def angular(a,b):return 2*math.acos(min(1,abs(sum(x*y for x,y in zip(a,b)))/(math.sqrt(sum(x*x for x in a)*sum(y*y for y in b)))))
assert len(g['skins'])==1
assert all('bufferView' in im and 'uri' not in im for im in g['images'])
names=[n.get('name') for n in g['nodes']]
joints=[names[i] for i in g['skins'][0]['joints']]
for side in ('R','L'):
    for digit in ('thumb','index','middle','ring','pinky'):
        for segment in (1,2,3):assert f'{digit}.{segment}.{side}' in joints
expected={'Idle':3.,'IdleScratch':2.5,'ClickPeace':2.}
assert set(expected)=={clip['name'] for clip in g['animations']}
report={}
for clip in g['animations']:
    times=[]; animated={};end_error=0
    for ch in clip['channels']:
        sampler=clip['samplers'][ch['sampler']]
        times.extend(t[0] for t in array(sampler['input']))
        points=array(sampler['output']);name=names[ch['target']['node']]
        if ch['target']['path']=='rotation':
            span=max(angular(points[0],p) for p in points)
            if span>1e-4:animated[name]=round(math.degrees(span),2)
            end_error=max(end_error,angular(points[0],points[-1]))
    assert abs(min(times))<1e-5 and abs(max(times)-expected[clip['name']])<1e-4
    assert end_error<1e-3
    assert animated and not any('foot.' in k or 'shin.' in k for k in animated)
    if clip['name']!='Idle':assert 'hand.R' in animated and 'ring.2.R' in animated
    report[clip['name']]={'seconds':max(times),'animated_joints':animated,'endpoint_error_radians':end_error}
tris=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes'] for p in m['primitives'])
result={'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'triangles':tris,'meshes':len(g['meshes']),
        'joints':len(joints),'embedded_images':len(g['images']),'animations':report}
(here/'asset-results.json').write_text(json.dumps(result,indent=2))
print('GLB verified.',len(raw),'bytes,',tris,'triangles,',len(joints),'joints.',expected)
