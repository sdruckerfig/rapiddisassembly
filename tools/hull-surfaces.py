"""Bake seamless hull plating and a small prefiltered orbital reflection probe."""
from io import BytesIO
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

out = Path(__file__).resolve().parents[1] / 'public/hulls'
size = 1536
rng = np.random.default_rng(91821)
paint = Image.new('L', (size, size), 185)
height = Image.new('L', paint.size, 142)
exposed = Image.new('L', paint.size, 0)
p, h, metal = [ImageDraw.Draw(i) for i in (paint, height, exposed)]
# Staggered sheets, seals, flush fasteners, inspection ports and fin slots.
for row in range(8):
    y = row * 192
    for column in range(-1, 5):
        x = column * 384 + (row % 2) * 192
        tone = int(rng.integers(169, 207))
        outline = [(x+3,y+3),(x+289,y+3),(x+307,y+19),(x+381,y+19),
                   (x+381,y+188),(x+229,y+188),(x+216,y+178),(x+3,y+178)]
        p.polygon(outline,fill=tone,outline=82,width=3)
        h.polygon(outline,fill=157,outline=56,width=4)
        for dx,dy in [(12,12),(278,12),(370,29),(370,178),(15,166)]:
            at=(x+dx-2,y+dy-2,x+dx+2,y+dy+2)
            p.ellipse(at,fill=93);h.ellipse(at,fill=87);metal.ellipse(at,fill=195)
        style=(row+column)%4
        if style==0:
            for k in range(13):
                rect=(x+39+k*9,y+48,x+43+k*9,y+110)
                p.rectangle(rect,fill=66);h.rectangle(rect,fill=85);metal.rectangle(rect,fill=208)
        if style==1:
            hatch=(x+180,y+45,x+316,y+133)
            p.rounded_rectangle(hatch,8,fill=tone-13,outline=72,width=4)
            h.rounded_rectangle(hatch,8,fill=163,outline=74,width=4)
            p.rectangle((x+187,y+82,x+205,y+93),fill=94)
        for k in range(3):
            p.rectangle((x+17,y+135+k*4,x+35+k*5,y+136+k*4),fill=105)
# Periodic low-frequency mottling, with fine abrasion on top of the paint.
grain=rng.normal(0,2.7,(size,size)).astype('float32')
coarse=rng.integers(62,192,(48,48),dtype='uint8')
wrapped=np.pad(coarse,1,mode='wrap')
mottle=np.asarray(Image.fromarray(wrapped).resize((1600,1600),Image.Resampling.BICUBIC),dtype=float)[32:-32,32:-32]
for i in range(1400):
    x,y=rng.integers(0,size,2);length=int(rng.integers(2,22));dy=int(rng.integers(-3,4))
    p.line((x,y,x+length,y+dy),fill=int(rng.integers(107,172)))
    metal.line((x,y,x+length,y+dy),fill=175)
relief=np.array(height.filter(ImageFilter.GaussianBlur(.85)),float)
base=np.asarray(paint,float)+grain+(mottle-128)*.13
def u8(values): return np.clip(values,0,255).astype('uint8')
Image.fromarray(u8(np.stack([base*1.035,base*1.011,base*.967],axis=-1))).save(out/'flight-plating.jpg',quality=92)
dx=(np.roll(relief,-1,1)-np.roll(relief,1,1))*.022
dy=(np.roll(relief,-1,0)-np.roll(relief,1,0))*.022
normal=np.stack([-dx,dy,np.ones_like(dx)],axis=-1)
normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
Image.fromarray(u8(127.5+127.5*normal)).save(out/'flight-normal.png',optimize=True)
wear=np.asarray(exposed,float)/255
ao=np.minimum(255,165+relief*.58)
rough=155+(mottle-128)*.34+grain*.85-wear*55
conductive=98+wear*146+(mottle-128)*.14
Image.fromarray(u8(np.stack([ao,rough,conductive],axis=-1))).save(out/'flight-orm.jpg',quality=92,subsampling=0)

# Screen-printed hull identifiers, mapped once onto the outside of each boom.
markings=Image.new('RGBA',(512,1024),(0,0,0,0))
ink=ImageDraw.Draw(markings)
for index in range(10):
    top=index*100
    family='KF' if index<5 else 'SV'
    ink.polygon([(14,top+20),(48,top+50),(14,top+80),(30,top+50)],fill=(226,174,98,255))
    ink.text((60,top+8),f'{family}  /  {index%5+1:02d}',font=ImageFont.load_default(size=62),fill=(225,223,202,255))
    for j in range(13):
        ink.rectangle((405+j*6,top+28,407+j*6,top+65-(j%3)*6),fill=(220,212,183,255))
markings.save(out/'registries.png')

# Analytic area lights broaden with each mip. RGBD retains the bright metal glints.
width=128
chunks=[]; offsets=[]; offset=0
for mip in range(8):
    n=width>>mip
    u,v=np.meshgrid((np.arange(n)+.5)*2/n-1,(np.arange(n)+.5)*2/n-1)
    one=np.ones_like(u)
    for axes in [(one,-v,-u),(-one,-v,u),(u,one,v),(u,-one,-v),(u,-v,one),(-u,-v,-one)]:
        direction=np.stack(axes,axis=-1)
        direction/=np.linalg.norm(direction,axis=-1,keepdims=True)
        roughness=(mip/7)**2
        radiance=np.full((n,n,3),.045)
        sources=[((.44,.79,.42),(9.5,8.2,6.5),.018),((-.36,-.62,.70),(.30,.48,.77),.48),
                 ((-.9,.32,-.31),(1.45,1.85,2.3),.09),((.1,.72,-.69),(.8,.67,.49),.19)]
        for axis,rgb,spread in sources:
            axis=np.array(axis);axis/=np.linalg.norm(axis)
            variance=spread**2+roughness**2*.5
            energy=np.exp((direction@axis-1)/variance)*spread**2/variance
            radiance+=energy[:,:,None]*rgb
        d=np.clip(np.floor(255/np.max(radiance,axis=2)),1,255)/255
        rgb=np.clip((radiance*d[:,:,None])**(1/2.2),0,1)
        rgba=np.concatenate([rgb,d[:,:,None]],axis=2)
        buffer=BytesIO();Image.fromarray(u8(rgba*255+.5)).save(buffer,format='PNG')
        blob=buffer.getvalue();chunks.append(blob);offsets.append(dict(length=len(blob),position=offset));offset+=len(blob)
irr={k:[0,0,0] for k in ('x','y','z','xy','yz','zx')}
irr.update({k:[.24,.27,.32] for k in ('xx','yy','zz')})
manifest=dict(version=2,width=width,imageType='image/png',irradiance=irr,specular=dict(mipmaps=offsets,lodGenerationScale=.8))
(out/'orbital-light.env').write_bytes(bytes.fromhex('86168796f6d69636')+json.dumps(manifest,separators=(',',':')).encode()+b'\0'+b''.join(chunks))
