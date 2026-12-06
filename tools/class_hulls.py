"""Class-specific frames, fittings and orthographic outlines for the flight instruments."""
from math import cos, sin, pi


def build_class(size, sable, beam, panel, tube, face):
    skin = 10 if sable else 0
    frames = []
    paths = {view: {part: [] for part in ('hull', 'drive', 'reactor', 'warp')}
             for view in ('overhead', 'side')}
    anchors = {}

    def trace(part, rings):
        for view in paths:
            if view == 'side':
                upper = [(x*32, -(y+h)*28) for x,y,z,w,h in rings]
                lower = [(x*32, -(y-h)*28) for x,y,z,w,h in rings]
            else:
                upper = [(x*32, (z+w)*25) for x,y,z,w,h in rings]
                lower = [(x*32, (z-w)*25) for x,y,z,w,h in rings]
            polygon = upper + lower[::-1]
            path = 'M' + ' '.join(f'{x:.1f},{y:.1f}' for x,y in polygon) + 'Z'
            if path not in paths[view][part]:
                paths[view][part].append(path)
        x,y,_,_,_ = rings[len(rings)//2]
        anchors.setdefault(part, [round(x*32,1), round(-y*28,1)])

    def body(name, rings, material=None):
        beam(name, skin if material is None else material, rings)
        frames.append(rings)
        trace('hull', rings)

    def paired(name, rings, material=None):
        for sign in (-1,1):
            body(name, [(x,y,z*sign,w,h) for x,y,z,w,h in rings], material)

    # Rings describe x, deck height, lateral offset, half-beam and half-depth.
    # Corvette: a short pressure hull with backswept, wing-mounted engines.
    if size == 0:
        body('spine', [(-1.40,0,0,.42,.23),(-.83,0,0,.80,.32),(.54,0,0,.57,.27),(1.62,.02,0,.29,.15),(2.14,.03,0,.07,.08)])
        wingtip = 1.55 if sable else 1.29
        paired('swept shoulders', [(-1.64,0,wingtip,.33,.17),(-1.18,0,wingtip-.12,.45,.24),(-.18,0,.68,.53,.22),(.64,0,.28,.24,.13)])
        bridge = (.35,.0,.63)
        engines = [(-1.52,0,z,.27) for z in (-wingtip,wingtip)]
        rows = [(1.12,.24),(.68,.34),(.24,.43),(-.20,.50),(-.64,.53),(-1.08,.43)]
        reactor = (-.67,0)
    # Frigate: a transverse sensor head, slender neck and an aft drive block.
    elif size == 1:
        body('spine', [(-2.46,0,0,.65,.38),(-1.87,.03,0,.92,.46),(-1.10,0,0,.65,.34),(.60,0,0,.52,.21),(1.92,0,0,.49,.25)])
        paired('sensor hammerhead', [(1.17,0,.46,.29,.18),(1.38,0,.87,.77,.23),(1.75,.03,1.01,.84,.29),(2.26,.02,1.06 if sable else .84,.59,.21),(2.52,.03,.71,.25,.12)])
        body('aft deckhouse', [(-2.13,.24,0,.54,.27),(-1.75,.39,0,.63,.28),(-1.28,.38,0,.48,.21),(-.93,.19,0,.31,.12)],3)
        bridge = (-1.55,0,.65)
        engines = [(-2.34,0,z,.33) for z in (-.39,.39)]
        rows = [(1.80,.94),(1.29,.56),(.76,.28),(.23,.28),(-.32,.28),(-.88,.44)]
        reactor = (-.45,0)
    # Destroyer: a transverse stern yoke carrying two long, independent prows.
    elif size == 2:
        body('spine', [(-2.73,0,0,.84,.40),(-2.32,0,0,1.47,.47),(-1.37,.01,0,1.31,.41),(-.71,0,0,.88,.27),(-.41,0,0,.45,.15)])
        outward = .35 if sable else 0
        paired('outrigger prow', [(-2.43,0,.98,.47,.32),(-1.54,.05,1.04,.49,.36),(-.42,.03,1.05,.43,.31),(1.72,.0,1.00+outward,.34,.24),(2.82,.03,.93+outward,.21,.17),(3.38,.04,.91+outward,.075,.09)])
        bridge = (-1.69,0,.83)
        engines = [(-2.54,0,z,.38) for z in (-1.01,1.01)]
        rows = [(1.83,1.0+outward),(1.19,1.0+outward*.76),(.55,1.03+outward*.45),(-.09,1.05),(-.73,1.05),(-1.37,1.05)]
        reactor = (-1.08,0)
    # Dreadnought: a deep armored citadel, tiered command island and broadside galleries.
    elif size == 4:
        body('spine', [(-3.18,-.04,0,1.05,.52),(-2.72,-.04,0,1.38,.65),(-1.71,-.01,0,1.54,.69),(1.33,0,0,1.35,.61),(2.60,0,0,.95,.51),(3.46,.01,0,.53,.34),(3.66,.01,0,.43,.25)])
        outer = 1.70 if sable else 1.54
        paired('armored broadside', [(-2.88,-.02,1.13,.33,.36),(-2.46,.01,outer,.48,.46),(-1.65,.04,outer,.51,.50),(.99,.01,outer,.43,.42),(2.15,-.03,1.15,.39,.30)])
        body('citadel', [(-2.42,.48,0,.72,.27),(-1.93,.73,0,.75,.36),(-.84,.74,0,.66,.31),(-.43,.58,0,.40,.14)],3)
        body('flag deck', [(-1.93,1.0,0,.47,.19),(-1.57,1.08,0,.54,.20),(-.93,1.05,0,.41,.16)])
        bridge = (-1.44,0,.69)
        engines = [(-3.08,0,z,.36 if abs(z)<.8 else .26) for z in (-1.17,-.43,.43,1.17)]
        rows = [(2.17,.58),(1.50,.72),(.82,.81),(.14,.91),(-.55,1.06),(-1.24,1.15)]
        reactor = (-.17,0)
    # Carrier: four enclosed drone magazines on transverse frames around a raised keel.
    elif size == 5:
        body('spine', [(-3.12,-.10,0,.80,.38),(-2.64,-.03,0,.90,.59),(-1.91,.03,0,.52,.48),
                       (-.54,.12,0,.41,.54),(.32,.22,0,.63,.64),(1.94,.20,0,.50,.48),(3.35,.06,0,.14,.17)])
        pod_centers = (-1.56, .97)
        pod_z = 1.32 if sable else 1.17
        for x in pod_centers:
            body('magazine crossbeam', [(x-.33,-.13,0,pod_z,.18),(x+.28,-.10,0,pod_z,.22)],3)
            paired('drone magazine', [(x-1.05,-.04,pod_z-.15,.26,.28),(x-.67,0,pod_z,.49,.55),
                                       (x+.61,0,pod_z,.49,.55),(x+1.04,.04,pod_z-.14,.25,.28)])
        bridge = (.78,0,.67)
        engines = [(-3.03,-.08,z,.31) for z in (-.54,0,.54)]
        rows = [(2.43,.21),(1.39,pod_z),(.60,pod_z),(-.28,.24),(-1.19,pod_z),(-1.98,pod_z)]
        reactor = (-2.45,0)
    else:
        raise ValueError(f'Unknown hull class {size}')

    def deck(x,z):
        highest = None
        for rings in frames:
            for a,b in zip(rings,rings[1:]):
                if not a[0] <= x <= b[0]:
                    continue
                f = (x-a[0])/(b[0]-a[0])
                y,center,w,h = [a[k]+f*(b[k]-a[k]) for k in range(1,5)]
                offset = abs(z-center)/w
                if offset <= 1:
                    height = y+h*(1-max(0,offset-.65))
                    highest = height if highest is None else max(highest,height)
        if highest is None:
            raise ValueError(f'Unsupported fitting on class {size} at {(x,z)}')
        return highest

    # Segmented armor follows each hull surface. Narrow stripes sit on the
    # vertical flank and recessed vents sit just above the upper bevel.
    for rings in frames:
        for a,b in zip(rings,rings[1:]):
            count=max(1,round((b[0]-a[0])/.39))
            for j in range(count):
                ends=[]
                for f in ((j+.04)/count,(j+.96)/count):
                    ends.append([a[k]+(b[k]-a[k])*f for k in range(5)])
                for sign in (-1,1):
                    plates=[(x,y,z+sign*w,.026,h*.47) for x,y,z,w,h in ends]
                    beam('armor-panel',8 if j%4==2 else skin,plates)
                    if j%3==0:
                        beam('belt stripe',2,[(x,y+h*.17,z+sign*.025,.012,.021) for x,y,z,w,h in plates])
                    for x,y,z,w,h in ends[:1]:
                        if w>.38:
                            panel('cooling louvers',4,x+.025,y+h+.009,z+sign*w*.45,.055,.022,w*.23)

    # Mark a clear outer casing on each class. Place the registry directly on
    # its bevel so the lettering follows the panel when the profile tapers.
    casing=frames[2]  # Starboard member of the first mirrored pair.
    a,b=max(zip(casing,casing[1:]),key=lambda pair:pair[1][0]-pair[0][0])
    span=min(.68,(b[0]-a[0])*.82)
    ends=[]
    for x in ((a[0]+b[0]-span)/2,(a[0]+b[0]+span)/2):
        t=(x-a[0])/(b[0]-a[0])
        _,y,z,w,h=[a[k]+(b[k]-a[k])*t for k in range(5)]
        ends.append((x,y-.10*h,z+w+.041))
    for sign in (-1,1):
        left,right=ends if sign==1 else ends[::-1]
        def corner(end,dy):
            x,y,z=end
            return (x,y+dy,z*sign)
        if size != 5:
            face('hull registry',11,[corner(left,-.058),corner(right,-.058),corner(right,.058),corner(left,.058)])

    if size==1:
        # Faceted phased-array apertures on the hammerhead.
        for sign in (-1,1):
            for i in range(6):
                x=1.58+i*.072
                z=sign*(1.08+i*.038)
                y=deck(x,z)
                panel('sensor aperture',7,x,y+.012,z,.059,.028,.49)
    elif size==2:
        for sign in (-1,1):
            for i in range(8):
                x=2.08+i*.12
                z=sign*(.99+outward)
                panel('prow inlays',3 if i<6 else 2,x,deck(x,z)+.012,z,.099,.026,.15)
    elif size==4:
        for sign in (-1,1):
            for i in range(6):
                x=-1.90+i*.41
                z=sign*(outer+.16)
                panel('gallery well',4,x,deck(x,z)+.016,z,.32,.038,.34)
                for j in range(3):
                    panel('gallery shutters',3,x-.102+j*.10,deck(x,z)+.048,z,.054,.041,.31)

    elif size==5:
        # Chamfered launch collars stand proud of the casing. Each one surrounds
        # a recessed shutter, visible from either flank and at oblique angles.
        for x in pod_centers:
            for sign in (-1,1):
                for dx in (-.40,0,.40):
                    def rim(radius, depth):
                        return [(x+dx+radius*cos(i*pi/4), radius*sin(i*pi/4),
                                 sign*(pod_z+.49+depth)) for i in range(8)]
                    rings = [rim(.20,.028),rim(.19,.19),rim(.145,.19),rim(.13,.035)]
                    for a,b,material in zip(rings,rings[1:],(3,2,4)):
                        for i in range(8):
                            j=(i+1)%8
                            face('bay launch collar',material,[a[i],a[j],b[j],b[i]])
                    face('bay shutter',1,rings[-1])
                    panel('bay status light',5,x+dx,.235,sign*(pod_z+.52),.12,.035,.04)

    bx,bz,bw=bridge
    by=deck(bx,bz)
    body('bridge',[(bx-.49,by-.03,bz,bw*.42,.10),(bx-.24,by+.10,bz,bw*.54,.20),(bx+.21,by+.14,bz,bw*.52,.17),(bx+.46,by+.05,bz,bw*.27,.10)])
    for sign in (-1,1):
        for i in range(6):
            panel('bridge glass',7,bx-.23+i*.078,by+.19,bz+sign*bw*.51,.062,.082,.035)
        panel('position lights',5,bx+.12,by+.215,bz+sign*bw*.53,.08,.022,.015)

    rx,rz=reactor
    ry=deck(rx,rz)+.045
    panel('engineering-bed',4,rx,ry,rz,.58,.13,.44)
    for i in range(5):
        panel('engineering-coil',6,rx-.22+i*.11,ry+.083,rz,.05,.055,.35)
    panel('service-hatch',2,rx,ry+.14,rz,.61,.056,.46)
    trace('reactor',[(rx-.28,ry,rz,.22,.10),(rx+.28,ry,rz,.22,.10)])
    for ex,ey,ez,r in engines:
        # Drive sleeves, turbine throat, cooling rings and an open bell lip.
        for suffix,m,x1,x2,r1,r2 in [
            ('engine',4,-.30,.30,.99,.80),('nozzle',3,-.63,-.28,1.06,.87),
            ('nozzle',4,-.63,-.31,.95,.52),('chamber',6,-.43,-.415,.57,.57),
            ('exhaust',9,-.52,-.50,.46,.44)]:
            tube(suffix,m,ex+x1,ex+x2,ey,ez,r1*r,r2*r,caps=suffix!='nozzle')
        for j in range(5):
            tube('engine collars',3,ex-.28+j*.095,ex-.24+j*.095,ey,ez,r,r)
        for j in range(12):
            angle=j*2*pi/12
            tube('coolant manifold',3,ex-.27,ex+.17,ey+sin(angle)*r,ez+cos(angle)*r,.018,.018,8)
        trace('drive',[(ex-.63,ey,ez,r*1.06,r*1.06),(ex-.29,ey,ez,r*.86,r*.86),(ex+.22,ey,ez,r*.80,r*.80)])
    wx,wz=rows[-1]
    for sign in (-1,1):
        y=deck(wx,sign*wz)-.13
        tube('warp casing',3,wx-.20,wx+.24,y,sign*wz,.14,.12)
        trace('warp',[(wx-.20,y,sign*wz,.14,.14),(wx+.24,y,sign*wz,.12,.12)])

    slots=[]
    for x,z in rows:
        for sign in (1,-1):
            y=deck(x,z*sign)
            panel('hardpoint-flange',3,x,y+.024,z*sign,.42,.066,.34)
            slots.append(dict(x=x,y=round(y+.061,4),z=z*sign))
    for sign in (-1,1):
        x,z=rows[-1]
        height=deck(x,z*sign)
        tube('rack',4,x-.23,x+.23,height-.13,sign*(z+.11),.16,.16)
        panel('bay',8,x,-.31,sign*z,.68,.19,.47)
    return {**{view:{key:' '.join(polys) for key,polys in parts.items()} for view,parts in paths.items()},
            'anchors':anchors, 'mounts':slots}
