"""Assemble the inspected registration and key-pose plates from the supplied art and renders."""
from pathlib import Path
import sys
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[1]
ref=Path(sys.argv[1]);v=root/'verification'
def plate(entries,dest,cols,width,height):
    canvas=Image.new('RGB',(cols*width,((len(entries)+cols-1)//cols)*(height+29)),(225,220,211))
    draw=ImageDraw.Draw(canvas)
    for i,(p,label) in enumerate(entries):
        im=Image.open(p).convert('RGBA')
        if im.getextrema()[3][0]<255:
            im=im.crop(im.getchannel('A').getbbox())
        else:
            import numpy as np
            rgb=np.array(im.convert('RGB'),dtype=float)
            yy,xx=np.where((rgb.max(-1)-rgb.min(-1))>16)
            if len(xx):im=im.crop((xx.min(),yy.min(),xx.max()+1,yy.max()+1))
        if im.getextrema()[3][0]<255:
            bg=Image.new('RGBA',im.size,(126,125,123,255));bg.alpha_composite(im);im=bg
        factor=min((width-14)/im.width,(height-14)/im.height)
        im=im.resize((round(im.width*factor),round(im.height*factor)),Image.Resampling.LANCZOS)
        x=(i%cols)*width;y=(i//cols)*(height+29)
        draw.rectangle((x,y,x+width-1,y+height-1),fill=(126,125,123))
        canvas.paste(im.convert('RGB'),(x+(width-im.width)//2,y+(height-im.height)//2))
        draw.text((x+9,y+height+7),label,fill=(45,38,37))
    canvas.save(dest,quality=92)
angles=[('front','front'),('profile','side'),('back','back'),('three-quarter','three-quarter')]
plate([(ref/'model'/f'body-{src}.png','Reference / '+name) for src,name in angles]+
      [(root/'artwork'/f'{name}.png','Blender / '+name) for _,name in angles],
      v/'turnaround-comparison.jpg',4,260,355)
for n in ['Idle','IdleScratch','ClickPeace']:
    files=sorted((v/'D').glob(n+'-*.png'))
    plate([(p,n+' / frame '+p.stem.split('-')[-1]) for p in files],v/(n+'-poses.jpg'),len(files),150,200)
