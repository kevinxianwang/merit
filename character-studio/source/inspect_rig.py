"""Measure evaluated world-space feet, seam closure and fingertip distance to the curl surface."""
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from mathutils import Vector
import json
def evaluated(obj):
    dg=bpy.context.evaluated_depsgraph_get()
    return obj.evaluated_get(dg)
def coords(obj):
    eo=evaluated(obj)
    v=np.empty(len(eo.data.vertices)*3,np.float32);eo.data.vertices.foreach_get('co',v)
    return v.reshape(-1,3)
feet=[o for o in model if 'court sneaker' in o.name]
hair=next(o for o in model if 'swept curl sculpture' in o.name)
digits=[o for o in model if o.name in ['R · index','R · middle']]
pose('Idle',1);rest=[coords(o) for o in feet]
audit_results={}
for n,end in [('Idle',73),('IdleScratch',61),('ClickPeace',49)]:
    err=0;seam=0
    pose(n,1);first=[p.matrix.copy() for p in P]
    samples=[]
    for f in range(1,end+1):
        pose(n,f)
        err=max(err,max(float(abs(coords(o)-r).max()) for o,r in zip(feet,rest)))
        if n=='IdleScratch' and f in [19,24,29,34,39]:
            dg=bpy.context.evaluated_depsgraph_get()
            tree=BVHTree.FromObject(hair,dg)
            measures={}
            for digit in digits:
                # The last three rings form the fingertip pad (22 vertices per ring).
                vv=coords(digit)[-68:-2]
                ds=[]
                for pt in vv:
                    loc,normal,face,d=tree.find_nearest(Vector(pt))
                    ds.append(d*(1 if (Vector(pt)-loc).dot(normal)>=0 else -1)*1000)
                measures[digit.name]=[round(min(ds),2),round(max(ds),2)]
            samples.append({'frame':f,'tip_distance_mm':measures})
    seam=max(max(abs(a-b) for r0,r1 in zip(x,y.matrix) for a,b in zip(r0,r1)) for x,y in zip(first,P))
    audit_results[n]=dict(duration=(end-1)/24,max_foot_drift_m=err,endpoint_matrix_error=seam,contact=samples)
(audit/'rig-measurements.json').write_text(json.dumps(audit_results,indent=2))
