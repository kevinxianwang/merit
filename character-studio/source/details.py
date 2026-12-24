"""Raised facial features, hand-directed crest locks, collar and sneaker piping.
Executed by surfaces.py using its shared atlas and drafting-coordinate helpers.
"""
def face_relief(name,xs,upper,lower,height,texsize):
    # Front-facing patch with recessed margins, riding the curved facial sculpt.
    nx,ny=58,17
    def fn(U,V):
        u=mix(xs[0],xs[-1],U)
        r=mix(spline(xs,upper,u),spline(xs,lower,u),V)
        a=np.arcsin(np.clip((u-spline(hr,hc,r))/spline(hr,hw,r),-.999,.999))
        x,y,row=facefn(a,(r-hr[0])/(hr[-1]-hr[0]))
        dome=(np.maximum(0,np.sin(pi*U)*np.sin(pi*V)))**.68
        return np.stack([x,y-(height*dome-.3)*.677,row],-1),u,r
    uu,vv=np.meshgrid(np.linspace(0,1,nx),np.linspace(0,1,ny))
    pp,_,_=fn(uu,vv)
    rows,cols=np.indices((ny-1,nx-1));idx=(rows*nx+cols).ravel()
    faces=np.concatenate([np.stack([idx,idx+1,idx+nx+1],-1),np.stack([idx,idx+nx+1,idx+nx],-1)])
    uv=np.stack([uu.ravel(),1-vv.ravel()],-1)[faces]
    a,b=np.meshgrid(np.linspace(0,1,texsize[0]),np.linspace(0,1,texsize[1]))
    _,u,r=fn(a,b)
    store(name,pp.reshape(-1,3),faces,uv,sample(hf,u,r),'Face',kind='head')
face_relief('R · brown eye and lid',[178,184,201,217,231,244,251],[271,252,237,235,242,256,279],[282,294,305,309,310,304,283],8.5,(256,192))
face_relief('L · brown eye and lid',[315,322,338,351,366,377,381],[278,253,238,235,243,256,274],[283,303,307,306,301,289,278],8.5,(256,192))
face_relief('R · swept brow',[174,184,204,219,234,241],[225,207,194,191,194,204],[228,218,212,210,210,207],5,(192,64))
face_relief('L · swept brow',[318,323,337,352,367,381],[203,192,187,190,199,222],[207,209,207,208,214,226],5,(192,64))
# Closed teardrop sections are transported along individually authored spiral spines.
# Slightly fluted sections and lengthwise striations echo the drawn directional strands.
def lock(name,points,radii,tint):
    pts=np.array(points,float)
    s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))];s/=s[-1]
    path=PchipInterpolator(s,pts,axis=0);dpath=path.derivative()
    samples=np.linspace(0,1,129)
    tangents=dpath(samples)
    tangents/=np.maximum(1e-8,np.linalg.norm(tangents,axis=1,keepdims=True))
    start=np.cross(tangents[0],[0.,1.,0.])
    if np.linalg.norm(start)<.1:start=np.cross(tangents[0],[1.,0.,0.])
    normals=[start/np.linalg.norm(start)]
    for t in tangents[1:]:
        normal=normals[-1]-t*np.dot(normals[-1],t)
        normals.append(normal/max(1e-8,np.linalg.norm(normal)))
    frame=PchipInterpolator(samples,normals,axis=0)
    def fn(a,v):
        cp=path(v);t=dpath(v);t/=np.maximum(np.linalg.norm(t,axis=-1,keepdims=True),1e-6)
        n=frame(v);n-=t*np.sum(n*t,axis=-1,keepdims=True)
        n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-6)
        b=np.cross(t,n)
        rr=np.maximum(.16,spline(s,radii,v))
        flutes=1+.044*np.cos(5*a+v*3)+.025*np.sin(8*a-v*2)
        pp=cp+rr[...,None]*flutes[...,None]*(np.cos(a)[...,None]*n+np.sin(a)[...,None]*b*.83)
        return hairspace(*pp.transpose(2,0,1))
    def color(a,v,x,y,r):
        line=2.1*np.sin(a*17+v*6)+1.6*np.cos(a*31-v*5)+1.2*np.sin(a*59+v*4)
        band=4*np.cos(a*4+v*2)+2.7*np.cos(a*7-v)
        return np.array(tint)+(line+band)[...,None]*np.array([1,.72,.76])
    surface(name,fn,color,'Curls',(27,38),(256,256),kind='head')
lock('Crown · high left quiff',[(261,211,79),(231,220,77),(206,230,59),(207,239,40),(222,247,24),(246,254,19)],[8,20,17,12,6,.2],[54,33,40])
lock('Crown · high right quiff',[(285,229,94),(321,236,80),(346,248,56),(338,258,36),(317,270,24),(287,278,24)],[9,22,19,13,7,.25],[56,35,40])
lock('Crown · falling wave',[(284,186,95),(247,181,75),(204,184,86),(174,199,80),(159,216,59),(177,231,38)],[6,16,21,17,8,.2],[55,34,42])
lock('Temple · right flick',[(139,218,171),(112,216,146),(102,222,115),(105,232,84),(119,244,68)],[7,17,14,7,.2],[49,31,34])
lock('Temple · left flick',[(372,219,135),(404,233,132),(421,244,111),(414,253,91)],[8,16,11,.2],[53,32,37])
lock('Temple · low right flick',[(114,196,187),(89,209,202),(67,224,198),(50,234,180),(53,241,160),(62,245,150)],[7,15,14,10,4,.2],[49,31,37])
lock('Temple · low left flick',[(401,203,185),(426,216,199),(450,231,196),(466,242,179),(466,250,163),(459,253,150)],[7,15,14,10,4,.2],[51,32,38])

# Tapered round laces span the vamp, tracking its curvature in elevation and depth.
for sg,code,center in [(-1,'R',190),(1,'L',341)]:
    for j,(line,w) in enumerate([(782,17),(793,21),(805,23)]):
        def lace(a,v):
            u=(v*2-1)*w
            row=line-3.6*np.sin(pi*v)+2.4*(v-.5)
            rws=[763,770,776,783,791,800,810,820,827,833,837,841,851,857,861]
            width=spline(rws,[22,28,30,33,35,37,39,42,44,45,47,47,47,45,35],row)
            rear=spline(rws,[163,157,152,149,147,145,144,143,142,141,140,140,140,143,149],row)
            toe=spline(rws,[215,221,232,244,254,264,275,288,293,295,297,297,297,292,278],row)
            y=200-(toe+rear)/2-(toe-rear)/2*np.sqrt(sat(1-(u/width)**2))
            radius=2.12*(.68+.32*np.sin(pi*v))
            return center-265+u,y-2-radius*np.cos(a),row+radius*np.sin(a)
        def lacecol(a,v,x,y,r):
            return np.array([236,205,166])+(1.7*np.cos(6*a+80*v))[...,None]
        surface(f'{code} · lace {j+1}',lace,lacecol,'Cream sneakers',(12,36),(80,80),kind='shoe')
lock('Forelock · right temple sweep',[(168,119,160),(152,97,182),(140,98,222),(141,113,263),(151,115,292),(169,123,304)],[6,15,15,12,7,.25],[51,31,37])
lock('Forelock · left temple sweep',[(365,116,159),(385,109,193),(393,115,229),(401,127,267),(401,137,288),(393,150,306)],[6,13,14,12,6,.25],[52,32,37])
lock('Crown · overlapping front ribbon',[(302,104,103),(275,95,87),(247,96,78),(219,100,86),(186,106,95),(159,121,88),(146,140,69)],[4,12,17,18,15,8,.25],[54,34,42])

lock('Temple · loose right curl',[(116,215,235),(88,229,251),(65,244,255),(49,253,246),(45,260,235),(49,263,224)],[6,14,14,9,4,.25],[49,30,36])
lock('Temple · loose left curl',[(405,219,225),(434,235,238),(456,245,241),(471,250,232),(475,254,221),(472,258,210)],[6,14,13,9,4,.25],[50,31,37])
lock('Occiput · upturned curl',[(239,425,206),(258,443,231),(273,459,236),(279,471,222),(280,470,204)],[8,15,13,8,.25],[51,33,38])
lock('Crown · rear arc',[(238,293,86),(232,320,75),(228,334,58),(237,331,42),(250,313,32),(266,288,30)],[8,18,15,10,5,.25],[54,33,40])
