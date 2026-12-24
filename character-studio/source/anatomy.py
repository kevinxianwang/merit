"""Neutral skeleton and shared landmarks in front-elevation drafting coordinates."""
import numpy as np

def unit(x):
    x=np.array(x,dtype=float)
    return x/np.linalg.norm(x)
DIGITS=['index','middle','ring','pinky']
def arm(sign):
    label='R' if sign==-1 else 'L'
    shoulder=np.array([sign*59.,1,332])
    elbow=np.array([sign*105.,-4,409])
    wrist=np.array([sign*149.,-12,472])
    digit=unit([sign*.22,-.015,1])
    across=unit([-sign*.44,-.898,-.097])
    across=unit(across-digit*np.dot(across,digit))
    palm=unit(np.cross(across,digit))*sign
    # Rotate the palm so its inward face points toward the thigh.
    if palm[0]*sign>0:palm=-palm
    knuckle=wrist+digit*36
    bones={}
    def chain(name,a,b,parent):
        bones[name+'.'+label]=(a,b,parent)
    chain('upper_arm',shoulder,elbow,'clavicle.'+label)
    chain('forearm',elbow,wrist,'upper_arm.'+label)
    chain('hand',wrist,knuckle,'forearm.'+label)
    for i,name in enumerate(DIGITS):
        length=[37,40,35,28][i]
        offset=[13.5,4.6,-4.8,-13.6][i]
        start=knuckle+offset*across+digit*[0,2,1,-2][i]
        for j,(ratio,bend) in enumerate(zip([.44,.32,.24],[.01,.16,.34])):
            direction=unit(digit+palm*bend+across*(1.4-i)*.045)
            end=start+length*ratio*direction
            chain(f'{name}.{j+1}',start,end,('hand' if j==0 else f'{name}.{j}')+'.'+label)
            start=end
    start=wrist+digit*11+across*10+palm*1.5
    for j,(length,direction) in enumerate([(15,across*.77+digit*.46+palm*.20),(13,across*.35+digit*.76+palm*.35),(10,digit*.80-across*.12+palm*.40)]):
        end=start+length*unit(direction)
        chain(f'thumb.{j+1}',start,end,('hand' if j==0 else f'thumb.{j}')+'.'+label)
        start=end
    return bones,(across,palm,digit)
def skeleton():
    bones={'root':([0,0,490],[0,0,456],None),'spine':([0,0,456],[0,0,390],'root'),
           'chest':([0,0,390],[0,0,319],'spine'),'neck':([0,0,319],[0,0,279],'chest'),
           'head':([0,0,279],[0,0,94],'neck')}
    for sign,side in [(-1,'R'),(1,'L')]:
        bones['clavicle.'+side]=([0,0,319],[sign*59,1,332],'chest')
        bones.update(arm(sign)[0])
        a,b,_=bones['forearm.'+side]
        for j,t in enumerate([.42,.72],1):
            bones[f'forearm_roll{j}.'+side]=(a+(b-a)*t,b,'forearm.'+side)
        bones['thigh.'+side]=([sign*44,0,475],[sign*58,-4,625],'root')
        bones['shin.'+side]=([sign*58,-4,625],[sign*74,10,776],'thigh.'+side)
        bones['foot.'+side]=([sign*74,10,776],[sign*74,-61,835],'shin.'+side)
    return bones
