"""Construct artwork-registered surfaces in drafting coordinates, then pass indexed meshes to bpy."""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes

parser = argparse.ArgumentParser()
parser.add_argument("reference", type=Path)
parser.add_argument("cache", type=Path)
args = parser.parse_args()
cache = args.cache
cache.mkdir(parents=True, exist_ok=True)
meta = []
pi = np.pi
mix = lambda a,b,t: a*(1-t)+b*t
sat = lambda x: np.clip(x,0,1)
def smooth(a,b,x):
    t=sat((x-a)/(b-a))
    return t*t*(3-2*t)
def interp(rows,values,r):
    return np.interp(r,rows,values)
def spline(rows,values,r):
    return PchipInterpolator(rows,values)(np.clip(r,min(rows),max(rows)))
def src(name):
    return np.asarray(Image.open(args.reference/'model'/f'{name}.png').convert('RGB')).astype(float)
def sample(im,x,y):
    x,y=np.broadcast_arrays(x,y)
    x=np.clip(x,0,im.shape[1]-1.001); y=np.clip(y,0,im.shape[0]-1.001)
    i=x.astype(int); j=y.astype(int); dx=x-i; dy=y-j
    if im.ndim==3: dx=dx[...,None];dy=dy[...,None]
    return mix(mix(im[j,i],im[j,i+1],dx),mix(im[j+1,i],im[j+1,i+1],dx),dy)
def polygon(im,points):
    m=Image.new('L',(im.shape[1],im.shape[0]))
    ImageDraw.Draw(m).polygon(points,fill=255)
    return np.asarray(m)>0
def filled(im,mask):
    ids=nd.distance_transform_edt(~mask,return_distances=False,return_indices=True)
    return im[tuple(ids)]
def foreground(im):
    return np.max(im,axis=2)-np.min(im,axis=2)>10
def signed(mask):
    return nd.distance_transform_edt(mask)-nd.distance_transform_edt(~mask)
def store(name,verts,faces,uv,texture,part,**extra):
    key=f'{len(meta):02d}'
    np.savez_compressed(cache/(key+'.npz'),v=np.float32(verts),f=np.int32(faces),uv=np.float32(uv))
    if texture is not None:
        Image.fromarray(np.uint8(np.clip(texture,0,255))).save(cache/(key+'.jpg'),quality=94,subsampling=0)
    meta.append(dict(key=key,name=name,part=part,texture=texture is not None,**extra))
def surface(name,fn,color,part,res=(96,65),tex=(768,512),**extra):
    # Row increases downward; UV v increases upward. Every angular seam shares mesh vertices.
    n,m=res
    a,v=np.meshgrid(np.arange(n)*2*pi/n,np.linspace(0,1,m))
    pos=np.stack(fn(a,v),-1)
    idx=np.arange((m-1)*n); i=idx%n;j=idx//n;k=j*n+(i+1)%n
    f=np.stack([idx,k,k+n,idx+n],-1)
    # Explicit triangles and both end caps.
    tri=np.concatenate([f[:,[0,1,2]],f[:,[0,2,3]]])
    U=i/n; V=1-j/(m-1); d=1/n; e=1/(m-1)
    q=np.stack([np.stack([U,V],-1),np.stack([U+d,V],-1),np.stack([U+d,V-e],-1),np.stack([U,V-e],-1)],1)
    uv=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]])
    ids=np.arange(n); nxt=(ids+1)%n
    vtx=np.concatenate([pos.reshape(-1,3),[pos[0].mean(0),pos[-1].mean(0)]])
    caps=np.concatenate([np.stack([ids+n*0,n*m+0*ids,nxt],-1),np.stack([nxt+(m-1)*n,n*m+1+0*ids,ids+(m-1)*n],-1)])
    uv=np.concatenate([uv,np.tile([[[.5,1],[.5,1],[.5,1]]],(n,1,1)),np.tile([[[.5,0],[.5,0],[.5,0]]],(n,1,1))])
    texture=None
    if color:
        w,h=tex
        aa,vv=np.meshgrid((np.arange(w)+.5)*2*pi/w,(np.arange(h)+.5)/h)
        texture=color(aa,vv,*fn(aa,vv))
    if name.startswith('Crewneck · draped'):
        store(name,vtx,np.concatenate([tri,caps[n:]]),np.concatenate([uv[:len(tri)],uv[-n:]]),texture,part,**extra)
    elif name.endswith('rib binding'):
        store(name,vtx,tri,uv[:len(tri)],texture,part,**extra)
    else:
        store(name,vtx,np.concatenate([tri,caps]),uv,texture,part,**extra)

front,side,back=map(src,['body-front','body-profile','body-back'])
def bands(im,mask,lo,hi,left,right):
    rows=np.arange(lo,hi+1)
    bounds=[]
    for r in rows:
        ok=np.where(mask[r] & (np.arange(im.shape[1])>=left(r)) & (np.arange(im.shape[1])<=right(r)))[0]
        bounds.append([ok.min(),ok.max()] if len(ok) else [np.nan,np.nan])
    b=np.array(bounds)
    for i in [0,1]:
        valid=np.isfinite(b[:,i]); b[:,i]=np.interp(rows,rows[valid],b[valid,i])
    return rows,b
def recolor(c):return c
def bodypiece(name,part,rows,lb,rb,sl,sr,backcenter=244,backshift=0,sideweight=1,kind='cloth',sideimg=None,fold=0):
    l,r=np.array(lb),np.array(rb)
    def fn(a,v):
        row=mix(rows[0],rows[-1],v); s=np.sin(a); c=np.cos(a)
        L,R=spline(rows,l,row),spline(rows,r,row)
        f,b=spline(rows,sr,row),spline(rows,sl,row)
        # Fabric compression turns around the leg rather than extruding the silhouette.
        corr=fold*np.sin(a*2+row*.082)*np.sin(a)**2*np.sin(row*.091)
        if part=='Ivory tee':
            corr+=2.8*np.sin(row*.19+2.1*np.sin(a-.45))*smooth(370,432,row)
        elif part=='Jeans':
            corr+=2.3*np.sin(row*.115-2.5*np.sin(a))*smooth(552,648,row)
        x=mix(L,R,(s+1)/2)-265+corr*s
        y=200-mix(b,f,(c+1)/2)-corr*c
        if name.endswith('denim'):
            # Join each leg into the corresponding half of the common seat.
            side_sign=-1 if name.startswith('R') else 1
            edge=L if side_sign<0 else R
            inner=-s*side_sign
            split=1-smooth(520,578,row)
            outer=abs(edge-265)
            px=side_sign*outer*np.maximum(0,(.85-inner)/1.85)
            longitudinal=np.sqrt(sat(1-(px/np.maximum(1,outer))**2))*np.clip(c/.48,-1,1)
            cy=200-(f+b)/2-(f-b)*longitudinal/2
            x=mix(x,px,split);y=mix(y,cy,split)
            tucked=mix(.70,1,smooth(472,493,row))
            x*=tucked;y*=tucked
        if part=='Ivory tee':
            neckline=1-smooth(295,323,row)
            ease=smooth(295,310,row)
            ridge=1.15*np.exp(-((row-300)/2)**2)
            x=mix(x,1+s*(20.4+18*ease+ridge),neckline)
            y=mix(y,3-c*(19.3+12*ease+ridge),neckline)
            row=row+6.5*c*neckline
        return x,y,row
    def color(a,v,x,y,row):
        s=np.sin(a);c=np.cos(a)
        F=sample(front,x+265,row);B=sample(back,backcenter-x+backshift,row)
        S=sample(side if sideimg is None else sideimg,200-y,row)
        if part=='Jeans':
            F=sample(clean_front_denim,x+265,row);B=sample(clean_back_denim,backcenter-x+backshift,row)
        if part=='Ivory tee':
            F=sample(tee_front,x+265,row);B=sample(tee_back,backcenter-x+backshift,row)
        if part=='Cream sneakers':
            F=sample(shoe_front,x+265,row);B=sample(shoe_back,backcenter-x,row);S=sample(shoe_side,200-y,row)
        w=smooth(.62,.96,abs(s))*sideweight
        result=mix(mix(B,F,smooth(-.23,.23,c)[...,None]),S,w[...,None])
        if part=='Ivory tee':
            raw=mix(rows[0],rows[-1],v)
            line=7*np.exp(-((raw-301.4)/.8)**2)
            rib=np.array([237,207,177])+(1.3*np.cos(115*a)-line)[...,None]
            result=mix(result,rib,(1-smooth(304,315,raw))[...,None])
        return result
    surface(name,fn,color,part,(96,max(24,int((rows[-1]-rows[0])/2))),(768,512),kind=kind)

def clothcut(im,low,high,minlum,maxdiff):
    yy=np.arange(im.shape[0])[:,None]
    return (yy>=low)&(yy<=high)&(im[:,:,0]>=minlum)&(im[:,:,0]-im[:,:,2]<maxdiff)&(np.ptp(im,axis=2)>10)
def jeanpaint(im,bc):
    yy,xx=np.indices(im.shape[:2]);leg=(abs(xx-bc)<132)&(yy>=482)&(yy<779)
    return filled(im, leg & (np.ptp(im,axis=2)>7) & (im[:,:,0]-im[:,:,2]<35) & (im[:,:,0]<211))
clean_front_denim=jeanpaint(front,265);clean_back_denim=jeanpaint(back,244)
tee_front=filled(front,clothcut(front,295,485,147,96)&(front[:,:,0]-front[:,:,1]<60))
tee_back=filled(back,clothcut(back,294,483,147,96)&(back[:,:,0]-back[:,:,1]<60))
shoe_front=filled(front,clothcut(front,768,862,143,138))
shoe_back=filled(back,clothcut(back,770,862,143,138))
shoe_side=filled(side,clothcut(side,770,862,143,138))
# Frontal trouser boundaries follow the compressed knee folds and turn-ups.
denim=(front[:,:,2]>front[:,:,0]*.95)&foreground(front)
denim|=polygon(front,[(145,738),(246,742),(240,774),(151,769)]) | polygon(front,[(278,741),(378,739),(374,774),(282,773)])
for sign in [-1,1]:
    lo,hi=(lambda r: 125,lambda r:264 if r<545 else 264-(r-545)*.083) if sign<0 else (lambda r:265 if r<545 else 265+(r-545)*.045,lambda r:387)
    rows,edges=bands(front,denim,469,774,lo,hi)
    # The upper length of each leg shares the full seat curvature.
    leg_side=side.copy()
    mask=polygon(side,[(157,478),(263,479),(257,537),(250,607),(243,655),(238,698),(244,725),(231,735),(237,741),(235,766),(218,779),(140,778),(135,759),(128,752),(128,740),(148,731),(136,713),(138,692),(134,676),(137,662),(148,633),(151,588),(155,549),(150,529)])
    nohand=~polygon(side,[(178,475),(233,474),(247,513),(244,525),(226,524),(225,550),(212,557),(186,553),(176,537)])
    leg_side=filled(side,mask & nohand & (side[:,:,0]-side[:,:,2]<35) & (np.ptp(side,axis=2)>7))
    _,se=bands(side,mask,469,774,lambda r:115,lambda r:270)
    which='R' if sign==-1 else 'L'
    # Suppress small color-threshold gaps at the waist and crotch.
    edges[:,0 if sign>0 else 1]=np.where(rows<548,265+(sign*-.8),edges[:,0 if sign>0 else 1])
    for suffix,first,last in [('denim',469,744),('turned cuff',730,774)]:
        ids=(rows>=first)&(rows<=last)
        e=nd.gaussian_filter1d(edges.astype(float),2.8,axis=0)[ids]
        se2=nd.gaussian_filter1d(se.astype(float),2.5,axis=0)[ids]
        if suffix=='turned cuff':e[:,0]-=.8;e[:,1]+=.8;se2[:,0]-=.8;se2[:,1]+=.8
        bodypiece(which+' · '+suffix,'Jeans',rows[ids],e[:,0],e[:,1],se2[:,0],se2[:,1],backshift=0,sideimg=leg_side,fold=2.2)

# Crew-neck tee, with a shaped shoulder, fold relief and its own rolled hem.
rows=[295,300,309,320,339,360,381,402,420,433,440,450,458,464,469,476,481,485]
ls=[242,232,216,201,199,205,210,204,205,198,200,202,198,196,197,193,196,211]
rs=[291,301,316,330,331,326,321,327,326,335,335,330,335,337,335,341,338,320]
bs=[194,189,180,174,170,167,170,177,170,164,165,168,164,161,160,156,158,177]
fs=[226,230,237,246,255,264,268,273,272,274,275,270,274,274,272,274,273,256]
shirt_side=filled(side,polygon(side,[(187,297),(223,296),(245,316),(257,344),(270,381),(276,475),(262,482),(224,478),(218,396),(193,368),(175,338)]))
bodypiece('Crewneck · draped cotton','Ivory tee',rows,ls,rs,bs,fs,sideimg=shirt_side,sideweight=.92,fold=1.65)
# Short sleeves follow each upper-arm axis. Their rolled ends are integral profile changes.
for sign in [-1,1]:
    def sleeve(a,v):
        rows=[0,.08,.25,.55,.77,.81,.86,.95,1]
        rad=spline(rows,[4,19,26,28,31,32.5,33,32,29],v)
        dx=(39*v+48)*sign
        r=318+65*v
        return dx+rad*.83*np.sin(a), -1-rad*1.01*np.cos(a),r-sign*rad*.56*np.sin(a)
    def sleeve_color(a,v,x,y,r):
        F=sample(tee_front,265+x,r)
        B=sample(tee_back,244-x,r)
        sideplate=filled(side,clothcut(side,308,394,140,112)&polygon(side,
            [(184,308),(199,307),(216,319),(228,336),(233,359),(237,379),
             (233,390),(225,383),(215,376),(202,373),(185,376),(174,384),
             (171,390),(166,379),(165,362),(167,338),(172,321)]))
        S=sample(sideplate,200-y,r)
        return mix(mix(B,F,smooth(-.25,.25,np.cos(a))[...,None]),S,smooth(.45,.91,abs(np.sin(a)))[...,None])
    surface(('R' if sign==-1 else 'L')+' · rolled sleeve',sleeve,sleeve_color,'Ivory tee',(64,39),(384,256),kind='sleeve')
# Sneakers. Front / side references establish toe length, heel counter, piping and laces.
for sign in [-1,1]:
    center=190 if sign<0 else 341
    rows=[763,770,776,783,791,800,810,820,827,833,837,841,851,857,861]
    widths=[22,28,30,33,35,37,39,42,44,45,47,47,47,45,35]
    sl=[163,157,152,149,147,145,144,143,142,141,140,140,140,143,149]
    sr=[215,221,232,244,254,264,275,288,293,295,297,297,297,292,278]
    bodypiece(('R' if sign<0 else 'L')+' · court sneaker','Cream sneakers',rows,np.array(center)-widths,np.array(center)+widths,sl,sr,sideweight=1)
hf,hp,hb=map(src,['head-front','head-profile','head-back'])
def headspace(u,p,row):
    return (u-265)*.677-4,(p-220)*.677,row*.672+8
def profile_row(r):
    return interp([0,18,136,209,276,310,354,403,452,512],[0,15,126,193,260,296,344,391,450,512],r)
# A cranial vault under the removable coiffure, with a broad malar arc,
# forward muzzle, orbital bowls, convex eye surfaces, nose bridge and chin.
hr=[44,65,97,140,183,225,258,277,297,319,338,356,373,388,398,403]
hw=[1,73,116,142,149,145,137,129,124,121,115,102,86,62,35,2]
hc=[259,260,262,264,266,270,273,275,277,277,277,278,279,279,279,279]
ff=[194,136,111,97,93,98,99,99,98,90,80,78,79,93,117,143]
bb=[211,281,325,355,372,381,379,367,359,344,320,291,264,234,190,145]
face_poly=[(167,308),(177,286),(170,264),(172,238),(181,217),(198,199),(224,186),(242,168),(254,150),(269,151),(285,143),(310,138),(329,142),(353,157),(375,178),(390,207),(395,238),(395,276),(391,324),(385,349),(369,371),(340,391),(305,401),(271,405),(231,397),(196,378),(171,350),(161,330)]
face_mask=polygon(hf,face_poly)&foreground(hf)
# Trim the hanging forelock from the skin paint while keeping the brows and eyes.
face_mask&=~polygon(hf,[(238,213),(249,203),(259,179),(258,148),(270,122),(314,120),(310,152),(305,180),(292,202),(270,217),(247,220)])
# Extend only clean skin into the previously occluded temples. Keep the
# original eyes and mouth within their registered facial landmark windows.
skinpaint=face_mask&(hf[:,:,0]>166)&(hf[:,:,0]-hf[:,:,1]>39)&(hf[:,:,1]-hf[:,:,2]>21)
face_tex=filled(hf,skinpaint)
for feature in [[(175,255),(184,240),(200,230),(225,231),(244,245),(255,269),(254,312),(179,312)],
                [(311,271),(320,246),(335,231),(358,230),(375,244),(384,264),(382,312),(312,312)],
                [(243,324),(329,324),(329,354),(243,354)]]:
    m=polygon(hf,feature);face_tex[m]=hf[m]

def gauss(x,y,ox,oy,sx,sy):
    return np.exp(-((x-ox)/sx)**2-((y-oy)/sy)**2)
def facefn(a,v):
    row=mix(hr[0],hr[-1],v); c=np.cos(a)
    u=spline(hr,hc,row)+spline(hr,hw,row)*np.sin(a)
    f=spline(hr,ff,row);b=spline(hr,bb,row)
    # Front superellipse broadens the face without flattening the profile.
    p=(b+f)/2-(b-f)/2*np.sign(c)*abs(c)**.78
    d=0
    for ux in [214,344]:
        d+=8*gauss(u,row,ux,271,44,46)-14*gauss(u,row,ux,275,32,33)
        d-=7*gauss(u,row,ux,215,42,18)
    d-=20*gauss(u,row,286,310,16,12)+11*gauss(u,row,284,292,12,25)
    d-=9*gauss(u,row,203,318,41,30)+9*gauss(u,row,350,317,34,30)
    smile=347-.011*(u-286)**2
    d+=2.8*np.exp(-((row-smile)/2.8)**2)*np.exp(-((u-286)/36)**6)
    p+=d*smooth(.05,.7,c)
    return headspace(u,p,row+35*(1-smooth(44,139,row)))
def facecolor(a,v,x,y,r):
    u=(x+4)/.677+265;row=(r-8)/.672
    rgb=sample(face_tex,u,row)
    return mix(np.broadcast_to([241,151,84],rgb.shape),rgb,smooth(-.09,.51,np.cos(a))[...,None])
surface('Face · orbital, cheek and muzzle sculpt',facefn,facecolor,'Face',(150,133),(1024,680),kind='head')
for sign in [-1,1]:
    cx=137 if sign==-1 else 411
    def ear(a,v):
        t=pi*v;c=np.cos(a); s=np.sin(a)
        row=321-41*np.cos(t)
        u=cx+np.sin(t)*29*s+sign*(319-row)*.18
        # Offset the pinna from the skull, excavate the concha and raise its helix.
        rr=((u-cx)/24)**2+((row-321)/32)**2
        p=245-np.sin(t)*20*c-sign*(u-cx)*.56
        p+=smooth(0,.8,c)*(9*np.exp(-rr*2)-4*np.exp(-((np.sqrt(rr)-.75)/.19)**2))
        return headspace(u,p,row)
    def earcolor(a,v,x,y,r):
        u=(x+4)/.677+265;row=(r-8)/.672
        col=sample(hf,u,row)
        bad=(col[...,0]<155)|(col[...,0]-col[...,2]<55)
        base=np.where(bad[...,None],[235,144,74],col)
        sy=(y/.677+220-245)*1.45+250
        sidecol=sample(hp,np.clip(sy,218,277),np.clip(profile_row(row),277,351))
        return mix(base,sidecol,(smooth(.45,.92,sign*np.sin(a))*.88)[...,None])
    surface(('R' if sign==-1 else 'L')+' · pinna',ear,earcolor,'Face',(64,49),(256,192),kind='head')
def neck(a,v):
    r=268+48*v
    rad=spline([268,277,289,304,316],[23,21,19.6,19.5,17.6],r)
    return 1+np.sin(a)*rad,3-np.cos(a)*rad*.92,r
def neckcol(a,v,x,y,r):
    c=sample(front,265+x,r)
    return np.broadcast_to([233,143,76],c.shape)+3*np.cos(a)[...,None]
surface('Neck',neck,neckcol,'Skin',(56,29),(256,160),kind='neck')

# Layered hair volume. Each cross section is bounded by three calibrated outlines.
# Signed photographic masks cut the crest openings and bang tips. Local tonal relief
# models the valleys and raised ribbons of each lock on the entire outer shell.
hm=[]
for im in [hf,hp,hb]:
    m=(im[:,:,0]<154)&(im[:,:,0]-im[:,:,1]>5)&(im[:,:,2]>im[:,:,1]*.64)
    hm.append(m)
hm[0]&=~polygon(hf,[(174,233),(185,209),(208,193),(235,187),(242,192),(245,208),(239,214),(239,227),(311,228),(313,190),(331,182),(351,185),(377,202),(383,220),(389,235),(384,274),(376,305),(383,331),(175,331)])
hm[1]&=~polygon(hp,[(88,180),(115,167),(141,172),(161,193),(165,211),(154,232),(159,260),(158,286),(153,305),(80,314)])
# Exclude the back curls visible below the cheeks from the frontal fringe.
hm[0]&=~polygon(hf,[(102,333),(152,312),(174,289),(380,294),(399,305),(440,341),(444,427),(102,427)])
hm[1]&=~polygon(hp,[(168,274),(195,306),(222,282),(258,265),(281,277),(294,306),(282,337),(260,357),(227,365),(193,365),(162,345)])
hm=[nd.binary_closing(nd.binary_opening(m,iterations=1),iterations=1) for m in hm]
hairimgs=[filled(im,nd.binary_erosion(m & (im[:,:,0]<112) & (im[:,:,0]-im[:,:,1]>9),iterations=1)) for im,m in zip([hf,hp,hb],hm)]
hairdist=[signed(m) for m in hm]
base_rows=[9,16,26,39,52,74,97,125,151,181,205,237,270,298,330,359,380,397,412]
widths=[5,80,104,119,132,155,172,191,200,213,216,210,199,184,165,140,111,73,1]
depth=[3,72,88,117,137,154,169,180,187,196,195,191,181,176,159,135,105,69,1]
def hairspace(u,p,r):
    # Calibrate the temple's front-to-back setback from the profile sheet.
    stop=interp([130,180,218,255,301,339],[94,129,163,184,195,187],r)
    lateral=smooth(49,99,abs(u-273))*smooth(137,219,r)
    p=p+lateral*.70*5*np.logaddexp(0,(stop-p)/5)
    return headspace(u,p,r)
def hairproj(u,p,r):
    a=np.arctan2((u-258)/206,(258-p)/191)
    q=np.sin(a);c=np.cos(a)
    # Rear reference has its own registration; x reverses on the back camera.
    return a,[(u,r),(p,profile_row(r)),(507-u,interp([0,16,210,405,512],[0,16,210,409,512],r))]
def hairweights(a):
    c=np.cos(a)
    front=smooth(.26,.68,c);back=smooth(.25,.68,-c)
    return front,1-front-back,back
def hairfield(u,p,r):
    a,points=hairproj(u,p,r);weights=hairweights(a)
    rx=spline(base_rows,widths,r); ry=spline(base_rows,depth,r)
    cx=interp(base_rows,[252,252,252,253,255,257,258,258,258,258,258,258,258,260,260,260,258,255,253],r)
    cy=interp([9,60,180,290,412],[254,253,259,267,276],r)
    radial=(1-np.sqrt(((u-cx)/rx)**2+((p-cy)/ry)**2))*np.minimum(rx,ry)
    relief=0; cutting=0
    for w,pt,sdf,contrast in zip(weights,points,hairdist,reliefs):
        relief+=w*sample(contrast,*pt)
        cutting+=w*sample(sdf,*pt)
    shell=radial+relief
    # Curved body of each lock recedes into its hairline and its outer contour.
    return np.minimum(shell,cutting*.89+np.clip(radial,-8,8)*.36)
reliefs=[]
for im in hairimgs:
    lum=im@np.array([.32,.49,.19])
    reliefs.append(np.clip((nd.gaussian_filter(lum,1.8)-nd.gaussian_filter(lum,13))*.52+(nd.gaussian_filter(lum,5)-48)*.12,-13,12))
step=3.
axes=[np.arange(28,488,step),np.arange(43,492,step),np.arange(5,424,step)]
vol=np.empty(tuple(map(len,axes)),np.float32)
u,p=np.meshgrid(axes[0],axes[1],indexing='ij')
for j,r in enumerate(axes[2]):
    vol[:,:,j]=hairfield(u,p,np.full_like(u,r))
for dim in range(3):
    sl=[slice(None)]*3
    for edge in [0,-1]:
        sl[dim]=edge;vol[tuple(sl)]=-10
vol=nd.gaussian_filter(vol,.65)
verts,faces,_,_=marching_cubes(vol,0,spacing=(step,step,step),allow_degenerate=False)
verts+=np.array([ax[0] for ax in axes])
u,p,r=verts.T
a,pts=hairproj(u,p,r)
uv0=np.stack([(a/(2*pi))%1,(415-r)/410],-1)
uv=uv0[faces].copy()
cross=uv[:,:,0].ptp(1)>.5 if np.__version__.startswith('1.') else np.ptp(uv[:,:,0],axis=1)>.5
uv[:,:,0]+=cross[:,None] & (uv[:,:,0]<.5)
# Rasterize a cylindrical texture from the OUTERMOST surface, retaining a compact
# texture independent of tessellation. Interior cap texels borrow adjacent paint.
from scipy.spatial import cKDTree
W,H=1200,640
ai=(uv0[:,0]*W).astype(int)%W; ri=np.clip(((1-uv0[:,1])*H).astype(int),0,H-1)
bucket=(ri//3)*((W+2)//3)+ai//3
radius=(u-258)**2+(p-258)**2
order=np.lexsort((-radius,bucket)); keep=order[np.r_[True,np.diff(bucket[order])!=0]]
au=np.linspace(0,2*pi,W,endpoint=False)+pi/W
rv=np.arange(H)
A,R=np.meshgrid(au,rv)
def cyl(ang,row):
    return np.stack([np.sin(ang)*193,np.cos(ang)*193,row],-1)
tree=cKDTree(cyl(a[keep],r[keep]))
qr=5+(R+.5)*410/H
dist,ids=tree.query(cyl(A,qr).reshape(-1,3),k=4)
weights=1/np.maximum(dist,.2)**2
xyz=(verts[keep[ids]]*weights[:,:,None]).sum(1)/weights.sum(1)[:,None]
U,P,Z=xyz.reshape(H,W,3).transpose(2,0,1)
an,pts=hairproj(U,P,Z)
color=sum(w[...,None]*sample(im,*pt) for w,pt,im in zip(hairweights(an),pts,hairimgs))
# Leave room around the cap for the loose peripheral curls. The anterior
# contact surface remains registered to the temple pose.
inset=.08*smooth(106,162,abs(u-258))*smooth(167,230,p)
core_u=258+(u-258)*(1-inset)
store('Hair · swept curl sculpture',np.stack(hairspace(core_u,p,r+31*(1-smooth(14,97,r))),-1),faces,uv,color,'Curls',kind='head')
from anatomy import arm,unit,DIGITS
def capsule(P,start,end,r1,r2):
    d=end-start;t=sat(np.sum((P-start)*d,axis=-1)/np.dot(d,d))
    return mix(r1,r2,t)-np.linalg.norm(P-(start+t[...,None]*d),axis=-1)
def union(a,b,k):
    h=sat(.5+.5*(a-b)/k)
    return mix(b,a,h)+k*h*(1-h)
for sign,side_name in [(-1,'R'),(1,'L')]:
    bones,(spread,inward,down)=arm(sign)
    def bone(n):return bones[n+'.'+side_name][:2]
    shoulder,elbow=bone('upper_arm'); _,wrist=bone('forearm')
    # Continuous implicit skin includes deltoid, elbow, thenar pad, webs and all digits.
    steps=1.8
    axes=[np.arange(-207 if sign<0 else 30,-30 if sign<0 else 207,steps),np.arange(-62,49,steps),np.arange(301,559,steps)]
    X,Y,Z=np.meshgrid(*axes,indexing='ij');P=np.stack([X,Y,Z],-1)
    bicep=mix(shoulder,elbow,.48);fore=mix(elbow,wrist,.33)
    field=capsule(P,shoulder,bicep,14,19.6)
    for a,b,r1,r2,k in [(bicep,elbow,19.6,15,4),(elbow,fore,15,16.7,4),(fore,wrist,16.7,10.8,3)]:
        field=union(field,capsule(P,a,b,r1,r2),k)
    center=wrist+down*21
    q=P-center
    palm=(1-np.sqrt((np.sum(q*spread,-1)/18.7)**2+(np.sum(q*inward,-1)/10.8)**2+(np.sum(q*down,-1)/25)**2))*11
    field=union(field,palm,4.2)
    verts,faces,_,_=marching_cubes(field.astype('f'),0,spacing=(steps,)*3,allow_degenerate=False)
    verts+=np.array([ax[0] for ax in axes])
    store(side_name+' · arm and five-digit hand',verts,faces,np.empty((0,)),None,'Skin',kind='arm')
    # Digits overlap the palm only at their roots. Dedicated longitudinal
    # topology prevents a closed rest-hand web from stretching across a posed V.
    for name in DIGITS+['thumb']:
        starts=[bone(f'{name}.{j}')[0] for j in range(1,4)]
        tip=bone(f'{name}.3')[1]
        joints=np.array([*starts,tip])
        lengths=np.linalg.norm(np.diff(joints,axis=0),axis=1)
        arclength=np.r_[0,np.cumsum(lengths)]
        radius={'index':4.8,'middle':5.0,'ring':4.7,'pinky':4.15,'thumb':5.8}[name]
        curve=PchipInterpolator(arclength,joints,axis=0)
        def finger(a,v):
            t=mix(-3,arclength[-1]+radius*.7,v)
            tc=np.clip(t,0,arclength[-1]);cp=curve(tc)
            tangent=curve.derivative()(tc);tangent/=np.linalg.norm(tangent,axis=-1,keepdims=True)
            cp+=tangent*(t-tc)[...,None]
            sideaxis=np.cross(tangent,inward)
            sideaxis/=np.maximum(1e-6,np.linalg.norm(sideaxis,axis=-1,keepdims=True))
            normal=np.cross(sideaxis,tangent)
            rr=radius*spline([0,.10,.35,.47,.58,.72,.82,.91,.95,.98,1],
                          [.66,.98,.88,.94,.83,.85,.78,.73,.6,.37,.035],v)
            pos=cp+rr[...,None]*(np.sin(a)[...,None]*sideaxis+np.cos(a)[...,None]*normal*.85)
            return tuple(pos.transpose(2,0,1))
        def pigment(a,v,x,y,row):
            # A soft nail plate on the dorsal distal phalanx.
            ang=np.arccos(np.clip(-np.cos(a),-1,1))
            plate=1-smooth(.78,1.04,(ang/.93)**2+((v-.839)/.095)**2)
            return mix(np.broadcast_to([242,154,84],plate.shape+(3,)),
                       np.broadcast_to([247,179,122],plate.shape+(3,)),plate[...,None])
        surface(side_name+' · '+name,finger,pigment,'Skin',(22,32),(112,96),kind='digit',digit=name)
exec((Path(__file__).parent/'details.py').read_text(),globals())
(cache/'manifest.json').write_text(json.dumps(meta,indent=2))
print('Constructed',len(meta),'surfaces;',sum(len(np.load(cache/(m['key']+'.npz'))['f']) for m in meta),'triangles')
