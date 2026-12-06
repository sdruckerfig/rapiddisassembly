"""Build the original fleet as portable, self-contained glTF binary meshes."""
from pathlib import Path
from collections import defaultdict
from math import sin, cos, pi, sqrt
import json, struct, random
from class_hulls import build_class

profiles = {}
OUT=Path(__file__).resolve().parents[1]/'public/hulls'
OUT.mkdir(exist_ok=True)
materials=[
 ('Ceramic',[.90,.92,.91],.82,.94),('Seams',[.065,.079,.083],.65,.34),
 ('Service stripe',[.74,.211,.054],.42,.38),('Titanium',[.52,.55,.58],.92,.78),
 ('Machinery',[.27,.29,.31],.87,.84),('Navigation',[.35,.83,1],.08,.16),
 ('Optical gold',[.67,.45,.16],.65,.25),('Bridge glass',[.045,.19,.24],.56,.19),
 ('Plating',[.53,.56,.54],.5,.45),('Reactor core',[.37,.82,1],0,.12),
 ('Armor',[.38,.41,.45],.88,.87),('Fleet registration',[1,1,1],.12,.68)]
def generate(side,size,station=False,lod=0):
    geo=defaultdict(lambda:[[],[]])
    rng=random.Random(2400+size+side*139)
    def face(group,mat,points):
        p,n=geo[group,mat]
        for i in range(1,len(points)-1):
            a,b,c=points[0],points[i],points[i+1]
            u=[b[k]-a[k] for k in range(3)];v=[c[k]-a[k] for k in range(3)]
            norm=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
            length=sqrt(sum(q*q for q in norm)) or 1
            for vertex in [a,b,c]:p.extend(vertex);n.extend(q/length for q in norm)
    def beam(group,mat,rings):
        # Longitudinal, beveled octagonal cross sections. Ring order faces outward.
        sections=[]
        for x,y,z,w,h in rings:
            sections.append([(x,y+dy*h,z+dz*w) for dy,dz in [(.65,1),(1,.65),(1,-.65),(.65,-1),(-.65,-1),(-1,-.65),(-1,.65),(-.65,1)]])
        for a,b in zip(sections,sections[1:]):
            for i in range(8):face(group,mat,[a[i],b[i],b[(i+1)%8],a[(i+1)%8]])
        face(group,mat,sections[0]);face(group,mat,sections[-1][::-1])
    def panel(g,m,x,y,z,l,h,w):
        beam(g,m,[(x-l/2,y,z,w/2,h/2),(x+l/2,y,z,w/2,h/2)])
    def tube(g,m,x1,x2,y,z,r1,r2,n=32,caps=True):
        # Smooth turned metal around the circumference, hard edges at the end rings.
        rings=[[(x,y+sin(i*2*pi/n)*r,z+cos(i*2*pi/n)*r) for i in range(n)] for x,r in [(x1,r1),(x2,r2)]]
        a,b=rings
        slope=(r1-r2)/(x2-x1);length=sqrt(1+slope*slope)
        for i in range(n):
            j=(i+1)%n
            face(g,m,[a[i],b[i],b[j],a[j]])
            geo[g,m][1][-18:]=[component for k in (i,i,j,i,j,j) for component in
                                (slope/length,sin(k*2*pi/n)/length,cos(k*2*pi/n)/length)]
        if caps:face(g,m,a);face(g,m,b[::-1])
    skin=0 if side==0 else 10
    wide=.8+size*.11
    if station:
        for i in range(16):
            angle=i*2*pi/16
            x,z=2.1*cos(angle),2.1*sin(angle)
            panel('ring',8,x,0,z,1.05,.45,1.0)
            panel('habitat',0,x,.32,z,.65,.21,.57)
            panel('beacon',5,x,.45,z,.14,.07,.15)
        for x,z in [(0,0),(-1,0),(1,0),(0,1),(0,-1)]:panel('hub',3,x,.1,z,1.3,.49,1.3)
        for j in range(6):panel('tower',j%2*3,0,.3+j*.22,0,1.4-j*.17,.24,1.4-j*.17)
    elif size != 3:
        profile = build_class(size, side==1, beam, panel, tube, face)
        if lod == 0:
            profiles[f'{side}-{size}'] = profile
    else:
        beam('spine',1,[(-2.9,0,0,.57,.30),(-1.5,.04,0,.76,.48),(1.05,0,0,.38,.26),(2.5,0,0,.10,.11)])
        # Continuous structural deck joins both drive booms and carries every turret socket.
        beam('deck web',3,[(-2.55,-.04,0,wide,.18),(-1.75,-.02,0,wide*1.07,.24),
                           (.55,.01,0,wide*.90,.19),(1.80,.02,0,wide*.79,.15),(2.42,.02,0,wide*.49,.09)])
        for zsign in [-1,1]:
            z=zsign*wide
            if side==0:
                beam('boom',3,[(-2.65,0,z,.51,.35),(-1.9,.04,z,.58,.44),(.8,0,z*.87,.42,.32),(3.25,0,z*.60,.055,.075)])
                for j in range(9):
                    t=j/9;x=-2.37+j*.60;zz=z*(1-.34*max(0,t-.18));w=(.55*(1-.75*t))
                    if j==3:continue  # Dedicated access housing occupies this segment.
                    beam('armor-panel',skin,
                         [(x,.12,zz,w,.28*(1-.63*t)),(x+.47,.14,zz-z*.025,w*.95,.31*(1-.68*t)),(x+.56,.12,zz-z*.031,w*.88,.25*(1-.69*t))])
            else:
                beam('fan',skin,[(-2.65,0,z*1.65,.23,.15),(-2.13,0,z*1.35,1.01,.27),(-.65,.03,z*.83,.78,.44),(1.9,.01,z*.24,.28,.24),(3.1,.02,z*.11,.05,.06)])
                for j in range(8):
                    x=-2.22+j*.59;zz=z*(1.43-j*.16)
                    beam('fan-rib',8 if j==5 else 4,[(x,.21,zz,.15,.07),(x+.49,.25,zz*.90,.10,.09)])

            # Fit the side casings to the actual tapered outer skin on each faction.
            profile=([(-2.65,wide+.51,.35),(-1.9,wide+.58,.44),(.8,wide*.87+.42,.32),(3.25,wide*.60+.055,.075)]
                     if side==0 else [(-2.65,wide*1.65+.23,.15),(-2.13,wide*1.35+1.01,.27),
                                      (-.65,wide*.83+.78,.44),(1.9,wide*.24+.28,.24),(3.1,wide*.11+.05,.06)])
            def outer(x):
                for a,b in zip(profile,profile[1:]):
                    if x<=b[0]:
                        t=(x-a[0])/(b[0]-a[0])
                        return zsign*(a[1]+t*(b[1]-a[1])),a[2]+t*(b[2]-a[2])
                return zsign*profile[-1][1],profile[-1][2]
            for j in range(16):
                x=-2.58+j*.337;end=x+.325
                za,ha=outer(x);zb,hb=outer(end)
                mat=8 if j%4==0 else skin
                beam('cheek panels',mat,[(x,-.05,za,.028,ha*.47),(end,-.036,zb,.025,hb*.44)])
                beam('belt stripe',2 if j in (2,3,4,10,11) else 3,
                     [(x,.10*ha,za+zsign*.031,.012,.021),(end,.10*hb,zb+zsign*.03,.012,.021)])
                if j in (1,2,3,7,8,9):
                    for fin in range(4):
                        at=x+.03+fin*.077;edge,height=outer(at)
                        panel('cooling louvers',4,at,-height*.28,edge+zsign*.032,.038,height*.24,.035)
            # Conform the enamel marking to the plane of the outboard casing.
            x0,x1=-1.79,-1.12
            za,_=outer(x0);zb,_=outer(x1)
            za+=zsign*.032;zb+=zsign*.032
            face('hull registry',11,[(x0,-.155,za),(x1,-.155,zb),(x1,-.025,zb),(x0,-.025,za)])
            for j in range(9):
                x=-2.65+j*.48
                panel('fine-seams',1,x,.18,z*.74,.027,.09,.23)
                if j%2==0:panel('position lights',5,x,.25,z*.76,.11,.045,.035)
            for j in range(7):panel('radiators',4,-1.63+j*.17,.12,z*.40,.075,.52,.51)
            for j in range(3):
                x=-2+j*1.28;panel('crossbrace',3,x,-.11,z*.44,.21,.16,abs(z)*.91)
            # Recessed inspection bay. Covers can be sectioned away in the yard.
            bay_x=-.29;bay_z=z*.95
            panel('engineering-bed',4,bay_x,.36,bay_z,.63,.16,.53)
            for edge in [-1,1]:
                panel('engineering-sill',3,bay_x,.447,bay_z+edge*.244,.62,.10,.055)
            for j in range(5):
                x=bay_x-.22+j*.11
                panel('engineering-coil',6,x,.448,bay_z,.066,.062,.40)
            panel('service-hatch',2,bay_x,.502,bay_z,.65,.07,.55)
            for row in range(6):
                x=1.46-row*.61
                pad_z=zsign*(.57+size*.06)
                panel('hardpoint-plinth',4,x,.238,pad_z,.46,.33,.37)
                panel('hardpoint-flange',3,x,.402,pad_z,.43,.055,.36)
            # Outboard refit pod and visible machinery underneath the service hatch.
            tube('rack',4,-.6,.55,.34,z*.97,.12,.12)
            tube('rack',6,.54,.58,.34,z*.97,.10,.1)

        for z in [-wide,0,wide]:
            tube('engine',4,-2.98,-2.08,0,z,.39,.33)
            for j in range(5):tube('engine',3,-2.85+j*.14,-2.80+j*.14,0,z,.38,.38)
            tube('nozzle',3,-3.17,-2.87,0,z,.42,.34,caps=False)
            tube('nozzle',4,-3.17,-2.91,0,z,.39,.21,caps=False)
            for k in range(24):
                angle=k*2*pi/24
                ring=lambda x,r,da:(x,sin(angle+da)*r,z+cos(angle+da)*r)
                face('nozzle',3,[ring(-3.17,.42,0),ring(-3.17,.39,0),ring(-3.17,.39,2*pi/24),ring(-3.17,.42,2*pi/24)])
                tube('coolant manifold',3,-2.78,-2.36,sin(angle)*.355,z+cos(angle)*.355,.023,.023,8)
            tube('chamber',4,-2.93,-2.9,0,z,.22,.22)
            for r in (.09,.16,.215):
                tube('chamber',6,-2.95,-2.93,0,z,r,r,caps=False)
            tube('exhaust',9,-3.185,-3.17,0,z,.265,.265)
            tube('exhaust',5,-3.19,-3.18,0,z,.16,.16)
        beam('bridge',skin,[(-1.68,.40,0,.44,.16),(-1.14,.58,0,.4,.22),(-.12,.46,0,.27,.13),(.28,.34,0,.12,.055)])
        panel('bridge',7,-.26,.56,0,.4,.09,.5)
        panel('stripe',2,-1.28,.80,0,.18,.03,.49)
        for j in range(5):panel('windows',5,-1.43+j*.19,.66,-.34,.06,.022,.035)
        for n in range(2+size):
            z=(-1 if n%2 else 1)*(.32+(n%3)*.09)
            x=-1.7+n*.52;panel('turrets',4,x,.39,z,.36,.18,.3)
            tube('turrets',3,x+.10,x+.52,.44,z,.046,.038,8)
        for n in range(size+1):
            panel('bay',8,-1.4+n*.42,-.33,0,.37,.24,.59)
        for i in range(38+size*13):
            x=rng.uniform(-2.32,.65);z=rng.uniform(-.31,.31)
            panel('fine-detail',rng.choice([1,3,4,6]),x,.32+rng.uniform(0,.06),z,rng.uniform(.04,.21),rng.uniform(.035,.1),rng.uniform(.03,.11))
    buf=bytearray();views=[];access=[];meshes=[];nodes=[]
    def stream(data,kind):
        off=len(buf);buf.extend(struct.pack('<%df'%len(data),*data))
        views.append({'buffer':0,'byteOffset':off,'byteLength':len(data)*4,'target':34962})
        dims=2 if kind=='uv' else 3
        a={'bufferView':len(views)-1,'componentType':5126,'count':len(data)//dims,'type':'VEC'+str(dims)}
        if kind=='pos':a.update(min=[min(data[i::3]) for i in range(3)],max=[max(data[i::3]) for i in range(3)])
        access.append(a);return len(access)-1
    for group in dict.fromkeys(k[0] for k in geo):
        if lod>=1 and group in ('fine-detail','fine-seams','radiators','engineering','windows','coolant manifold','cooling louvers'):continue
        if lod>=2 and group in ('rack','bay','turrets','fan-rib'):continue
        prims=[]
        for (g,m),(positions,normals) in geo.items():
            if g!=group: continue
            attrs={'POSITION':stream(positions,'pos'),'NORMAL':stream(normals,'norm')}
            if m in (0,1,2,3,4,8,10):
                uv=[]
                for j in range(0,len(positions),3):
                    x,y,z=positions[j:j+3];nx,ny,nz=normals[j:j+3]
                    uv.extend((x*.51,z*.51) if abs(ny)>=max(abs(nx),abs(nz)) else ((x*.51,y*.51) if abs(nz)>abs(nx) else (z*.51,y*.51)))
                attrs['TEXCOORD_0']=stream(uv,'uv')
            if m==11:
                uv=[]
                for j in range(0,len(positions),3):
                    x,y,z=positions[j:j+3];u=(x+1.79)/.67
                    uv.extend((u if z>0 else 1-u,(100*(size+5*side)+(.0-.025-y)/.13*99+.5)/1024))
                if size!=3 and not station:
                    # Each printed casing is a quad triangulated by face().
                    row=(size+5*side)*100
                    uv=[v for j in range(len(positions)//3) for v in
                        ((0,1,1,0,1,0)[j%6],(row+(.5 if j%6 in (2,4,5) else 99.5))/1024)]
                attrs['TEXCOORD_0']=stream(uv,'uv')
            prims.append({'attributes':attrs,'material':m})
        meshes.append({'name':group,'primitives':prims});nodes.append({'name':group,'mesh':len(meshes)-1})
    mats=[{'name':name,'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':rgb+[1],'roughnessFactor':rough,'metallicFactor':metal},'emissiveFactor':([v*.95 for v in rgb] if i in [5,9] else [v*.026 for v in rgb])} for i,(name,rgb,metal,rough) in enumerate(materials)]
    gltf={'asset':{'version':'2.0','generator':'Gravitaph Fleet Works'},'scene':0,'scenes':[{'nodes':list(range(len(nodes)))}],'nodes':nodes,'meshes':meshes,'materials':mats,'buffers':[{'byteLength':len(buf)}],'bufferViews':views,'accessors':access}
    gltf['images']=[{'uri':name} for name in ('flight-plating.jpg','flight-normal.png','flight-orm.jpg','alloy-color.jpg','alloy-normal.jpg','alloy-orm.jpg','registries.png')]
    gltf['textures']=[{'source':i} for i in range(7)]
    mats[11].update(alphaMode="MASK",alphaCutoff=.35)
    mats[11]["pbrMetallicRoughness"]["baseColorTexture"]={"index":6}
    for i in (0,1,2,3,4,8,10):
        base=3 if i in (1,3,4) else 0
        mats[i]['pbrMetallicRoughness'].update(baseColorTexture={'index':base},metallicRoughnessTexture={'index':base+2})
        mats[i]['normalTexture']={'index':base+1,'scale':.68}
        mats[i]['occlusionTexture']={'index':base+2,'strength':.65}
    js=json.dumps(gltf,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
    name='station' if station else f'{"sable" if side else "kestrel"}-{size}'
    (OUT/(name+('' if lod==0 else '-lod'+str(lod))+'.glb')).write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(buf))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
for side in range(2):
    for size in range(6):
        for lod in range(3):generate(side,size,lod=lod)
for lod in range(3):generate(0,4,True,lod)

(OUT.parents[1]/'ui'/'hull-profiles.json').write_text(json.dumps(profiles,indent=2)+'\n')
