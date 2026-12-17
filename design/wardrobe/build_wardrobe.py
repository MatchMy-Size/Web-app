"""Rebuild MatchMySize's twelve garment studies using Blender in background mode.

blender -b --factory-startup --python-exit-code 1 --python build_wardrobe.py
The optional arguments after -- restrict exports to particular model keys.
Sketch coordinates are centimetres, x right, y down and z towards the viewer.
"""
from pathlib import Path
from math import sin, cos, pi, exp, atan2, asin, tau
import sys

import bpy
from mathutils import Vector as V
import numpy as np

HERE = Path(__file__).resolve().parent
DEST = HERE / 'models'
DEST.mkdir(exist_ok=True)
ONLY = set(sys.argv[sys.argv.index('--')+1:]) if '--' in sys.argv else set()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
bpy.context.preferences.filepaths.save_version = 0
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
scene.world = bpy.data.worlds.new('Warm studio')
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get('Background')
bg.inputs[0].default_value = (.83, .81, .76, 1)
bg.inputs[1].default_value = .63

def sat(x):
    return min(1., max(0., x))

def ease(a, b, x):
    t = sat((x-a)/(b-a))
    return t*t*(3-2*t)

def g(x):
    return exp(-x*x)

def mix(a,b,t):
    return a+(b-a)*t

def profile(y, knots):
    """Cubic Hermite profile, clamped at extrema to preserve unfitted hems."""
    if y <= knots[0][0]: return knots[0][1:]
    if y >= knots[-1][0]: return knots[-1][1:]
    i = next(i for i in range(len(knots)-1) if y <= knots[i+1][0])
    a,b,c,d = knots[max(0,i-1)],knots[i],knots[i+1],knots[min(i+2,len(knots)-1)]
    h = c[0]-b[0]
    t = (y-b[0])/h
    def component(k):
        m = (c[k]-a[k])*h/(c[0]-a[0]) if (c[k]-b[k])*(b[k]-a[k])>0 else 0
        n = (d[k]-b[k])*h/(d[0]-b[0]) if (d[k]-c[k])*(c[k]-b[k])>0 else 0
        return mix(b[k],c[k],t*t*(3-2*t))+t*(1-t)*((1-t)*m-t*n)
    return tuple(component(k) for k in range(1,len(b)))

def linear(hexcolor):
    vals = [int(hexcolor[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in vals)

# Tileable yarn relief. Store the texture in both the .blend and each GLB.
def weave():
    sin,cos=np.sin,np.cos
    n=128
    y,x = np.mgrid[:n,:n]*tau/n
    h = (.48*sin(16*x+1.9*cos(12*y))+.16*sin(32*x-1.3*cos(12*y))+
         .29*cos(24*y+.8*sin(16*x))+.12*sin(40*(x-y)))
    h += np.random.default_rng(21).normal(0,.085,(n,n))
    dx,dy = [(np.roll(h,1,a)-np.roll(h,-1,a))*.24 for a in (1,0)]
    normal = np.stack([dx,dy,np.ones_like(x)],axis=2)
    normal /= np.linalg.norm(normal,axis=2,keepdims=True)
    px = np.ones((n,n,4),np.float32)
    px[:,:,:3] = .5+.5*normal
    im = bpy.data.images.new('Fine jersey weave', width=n,height=n,alpha=False)
    im.colorspace_settings.name='Non-Color'
    im.pixels.foreach_set(px.ravel())
    im.update()
    im.pack()
    return im

YARN = weave()
def material(name,color,rough=.76,relief=.34,metal=0.):
    m = bpy.data.materials.new(name)
    m.use_nodes=True
    m.diffuse_color=(*linear(color),1)
    m.roughness=rough
    m.metallic=metal
    nodes=m.node_tree.nodes
    links=m.node_tree.links
    bs=nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=m.diffuse_color
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    if relief:
        yarn=nodes.new('ShaderNodeTexImage')
        yarn.location=(-660,-210)
        yarn.image=YARN
        normal=nodes.new('ShaderNodeNormalMap')
        normal.location=(-295,-175)
        normal.inputs['Strength'].default_value=relief
        links.new(yarn.outputs['Color'],normal.inputs['Color'])
        links.new(normal.outputs['Normal'],bs.inputs['Normal'])
    return m

brass=material('Brushed brass','b38949',.33,0,.76)
nickel=material('Pewter','c3c1b6',.33,0,.82)
horn=material('Horn','493931',.32,0)
indigo=material('Oiled brass seam thread','b89862',.76,0)
cream=material('Piping','e6e3d8',.68,0)

def panel(label,mat,w,h,point,uv=(8,8),reverse=False):
    """Quad patch with continuous shading, including coincident points on a closed ring."""
    rows=[]
    for j in range(h+1):
        rows.append([V(point(i/w,j/h)) for i in range(w+1)])
    points=[]; faces=[]; coords=[]
    circ = all((row[0]-row[-1]).length<.0001 for row in rows)
    width = w if circ else w+1
    for j,row in enumerate(rows):
        for p in row[:width]:
            points.append((p.x*.01,-p.z*.01,-p.y*.01))
        if j==0:continue
        for i in range(w):
            a=(j-1)*width+i
            b=(j-1)*width+(i+1)%width
            f=(a,a+width,b+width,b)
            ts=[(uv[0]*u/w,uv[1]*(1-v/h)) for u,v in [(i,j-1),(i,j),(i+1,j),(i+1,j-1)]]
            faces.append(f[::-1] if reverse else f)
            coords.extend(reversed(ts) if reverse else ts)
    me=bpy.data.meshes.new(label)
    me.from_pydata(points,[],faces)
    me.materials.append(mat)
    me.uv_layers.new(name='Yarn').data.foreach_set('uv',np.array(coords,np.float32).ravel())
    me.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=bool))
    me.update()
    ob=bpy.data.objects.new(label,me)
    collection.objects.link(ob)
    return ob

def welt(name,mat,fn,r=.1,steps=50,seg=5):
    # Transport the cross-section to avoid any twist at the shoulder.
    points=[V(fn(i/steps)) for i in range(steps+1)]
    frames=[]
    axis=None
    for j,p in enumerate(points):
        t=(points[min(j+1,steps)]-points[max(0,j-1)]).normalized()
        if axis is None: axis=t.orthogonal().normalized()
        a=(axis-axis.dot(t)*t).normalized()
        axis=a
        frames.append((a,t.cross(a)))
    def patch(u,v):
        j=round(v*steps)
        a,b=frames[j]
        return points[j]+(a*cos(tau*u)+b*sin(tau*u))*r
    panel(name,mat,seg,steps,patch,(.12,3))

def button(name,mat,p,r,depth=None):
    depth=depth or .39*r
    def shape(u,v):
        a=(v-.5)*(pi-.02)
        return V(p)+V((r*cos(a)*sin(tau*u),r*sin(a),depth*cos(a)*cos(tau*u)))
    panel(name,mat,16,8,shape,(.3,.3))

def rim(name,mat,shape,start,end,offset=.09,sections=96,rev=False):
    def patch(u,v):
        a=u*tau
        return V(shape(u,mix(start,end,v)))+V((sin(a),0,cos(a)))*(offset+.054*sin(pi*v))
    return panel(name,mat,sections,5,patch,(16,1),rev)

def front(fn,y,x,side=1):
    """Locate a point on the dressed surface by its front-view coordinates."""
    l,r=-.24999,.24999
    for _ in range(15):
        mid=(l+r)/2
        p=fn(mid if side>0 else .5-mid,y)
        if p[0]<x:l=mid
        else:r=mid
    return V(p)

def fold(a,y):
    return (.52*sin(8*a+.022*y)+.26*cos(13*a-.045*y)+.16*sin(19*a+.026*y)+
            .16*cos(4*a+.089*y)+.12*sin(23*a-.060*y))

def seam_curve(fn,mat,name,r=.075,n=62):
    welt(name,mat,fn,r,n,5)

def rod(name,mat,start,end,r):
    welt(name,mat,lambda t:V(start).lerp(V(end),t),r,2,10)

def rounded_rect(name,mat,point,x,y,w,h,r=.3):
    for sign in (-1,1):
        seam_curve(lambda t:point(x+sign*w*.5,y+(t-.5)*h),mat,name,r,12)
        seam_curve(lambda t:point(x+(t-.5)*w,y+sign*h*.5),mat,name,r,12)


def trousers(kind,cloth,dark,detail,level=0):
    jeans=kind=='bottoms'
    chino=kind=='shorts'
    cover=kind=='jumpsuits'
    brief=kind=='innerwear-men'
    beach=kind=='swimwear-men'
    W,H,C,L,D,F = {
        'bottoms':(18.8,23.2,27,101,10.3,10),
        'shorts':(17.5,23.7,25,41,13.1,11),
        'jumpsuits':(17,22.2,28,99,10.8,10.7),
        'innerwear-men':(17.5,20.7,19.5,27,9.8,9.4),
        'swimwear-men':(18.6,23.4,24,39,11.8,11.1)
    }[kind]
    bw=4.7 if beach else 4.0 if not brief else 3.7
    def hip(u,y):
        a=u*tau
        s,c=sin(a),cos(a)
        v=sat(y/C)
        w=W+(H-W)*ease(.01,.77,v)
        d=F+(2.3 if not brief else 1.25)*sin(pi*v*.84)
        ripple=fold(a,y)*(.07 if brief else .27)*ease(0,9,y)
        if beach:
            ripple+=.33*sin(36*a+.2*sin(y*.4))*exp(-y*.103)
        if chino or cover:
            pleat=abs(w*s)-10-y*.12
            ripple+=(-.87*g(pleat/.93)+.37*g((pleat-1.6)/1.4))*ease(1,7,y)*ease(27,11,y)*sat(c*3)
        if jeans:
            ripple+=.21*sin(1.42*y+.54*abs(s)*w)*g((y-20)/4.5)*g((abs(s)-.52)/.27)
        if brief:ripple+=1.55*pow(max(0,c),15)*ease(3,15,y)
        fall=(.43+(1.15 if jeans else .74)*c)*c*c*ease(C,0,y)
        return V(((w+ripple)*s,level+y+fall,(d+ripple)*c))
    def waist(u,v):
        a=tau*u
        rib=(.115*cos(a*59)+.05*sin(7*pi*v)+.142) if beach else .05*sin(v*pi)
        return hip(u,bw*v)+V((sin(a),0,cos(a)))*(.18+rib)
    panel('Waistband',dark if brief else cloth,160 if beach else 100,12,waist,(23,1))
    for t in (.02,.94):
        seam_curve(lambda u:waist(u,t),detail if jeans or brief else dark,'Waist stitch',.069,128)
    rim('Inner facing',dark,waist,.01,.97,-.51 if beach else -.32,160 if beach else 100,True)
    for side in (-1,1):
        def leg(u,y):
            v=u if side>0 else 1-u
            a=(v-.25)*tau*side
            s,c=sin(a),cos(a)
            if y<C*.50:return hip(side*v*.5,y)
            k=sat((y-C)/(L-C))
            w=mix(H*.5,D,k**.75)
            if jeans:w-=.74*g((k-.59)/.25)
            if cover:w-=.32*g((k-.46)/.29)
            depth=mix(F+.21, D*(.83 if jeans or cover else .886),k)-(.58*g((k-.6)/.16) if jeans else 0)
            gap=2.1 if jeans else .94 if cover else .6 if brief else 1.5
            axis=side*(w+gap*ease(.0,.99,k)**.52)
            bend=.22*cos(9*a+.028*y)+.24*sin(5*a+.07*y)
            if jeans or cover:
                bend+=.33*sin(y*.92+3*s+side)*g((k-.51)/.105)+.235*sin(1.21*y-4*s)*g((k-.93)/.095)
                bend+=.16*sin(.93*y+5*s)*g((k-.02)/.105)
            if chino:
                bend+=.52*sin(5*a+.016*y)+.46*cos(3*a)*side
            bend*=(.3 if brief else 1)*sat(1+side*s+6*k)
            p=V((axis+s*(w+bend),level+y+(.22*sin(a*4)+.3*s*side+.18*sin(2*a))*k,
                 (depth+bend)*c))
            if y<C:p=hip(side*v*.5,y).lerp(p,ease(.50,1,y/C))
            return p
        panel('Trouser leg' if L>60 else 'Short leg',cloth,60,82 if L>60 else 48,
              lambda u,v:leg(u,L*v),(12,L/5))
        for y in (L-.19,L-(2.7 if chino else 1.38)):
            seam_curve(lambda u:leg(u,y),detail if jeans else dark,'Folded hem',.065,66)
        seam_curve(lambda t:leg(.5,bw+t*(L-bw)),dark,'Outseam',.082,80)
        if jeans:
            seam_curve(lambda t:leg(0,C+(L-C)*t),indigo,'Inseam',.06,60)
        if brief:
            seam_curve(lambda t:hip(side*(.066-.043*t**2),bw+(C-bw-2)*t)+V((0,0,.12)),detail,'Gusset stitch',.1,32)
        else:
            def pocket(t):
                return hip(side*(.078+.122*t),bw+.28+(5 if jeans else 10.5)*(sin(pi*t/2) if jeans else t))+V((side*.09,0,.09))
            seam_curve(pocket,dark,'Pocket piping',.18,32)
            if jeans:
                seam_curve(lambda t:pocket(t)+V((0,.43,.04)),detail,'Pocket topstitch',.064,32)
                for t in (.02,.97):button('Pocket rivet',brass,pocket(t)+V((0,0,.075)),.32)
                # Back pocket follows the seat around the hip.
                def patch(u,v):
                    a=.5-side*(.051+u*.112)
                    return hip(a,7.6+11.3*v+1.75*v*min(u,1-u)*2)+V((.21*side,0,-.25))
                panel('Back patch pocket',cloth,16,15,patch,(3,2.7),side<0)
                for v in (0,.12,.97):
                    seam_curve(lambda u:patch(u,v),detail,'Pocket topstitch',.077,21)
                for u in (.01,.99):
                    seam_curve(lambda v:patch(u,v),detail,'Pocket topstitch',.066,20)
        if jeans or chino or cover:
            for pos in (.057,.222,.413):
                def loop(u,v):
                    ang=side*pos+(u-.5)*.0125
                    p=hip(ang,.08+(bw+1.25)*v)
                    return p+V((sin(tau*ang),0,cos(tau*ang)))*(.38+.23*sin(v*pi))
                panel('Belt loop',cloth,4,10,loop,(.45,1.4))
                for u in (.07,.93):
                    seam_curve(lambda t:loop(u,t),detail if jeans else dark,'Bar tack',.05,10)
    if jeans or chino or cover:
        for x in (-.03,2.74):
            seam_curve(lambda t:front(hip,bw+11.7*t,x*(1-t**7))+V((0,0,.11)),detail if jeans and x>0 else dark,'Fly',.079,25)
        if not cover:
            button('Waist button',brass if jeans else horn,waist(0,.49)+V((0,0,.18)),.79)
    if beach:
        for side in (-1,1):
            z=F+1.43
            button('Drawcord eyelet',nickel,V((side*1.45,3.31,z)),.39)
            welt('Drawcord bow',detail,lambda t:(side*(.41+4.67*sin(pi*t)),3.56+1.07*sin(t*tau)+1.1*sin(t*pi),
                                               z+1.3+.87*sin(pi*t)),.215,32,8)
            welt('Drawcord',detail,lambda t:(side*(.39+1.36*sin(t*pi*.61)),3.59+t*(10.4+.58*side),
                                           z+1.55+.44*sin(pi*t)),.211,36,8)
            rod('Metal aglet',nickel,(side*1.68,13.92+.58*side,z+1.55),(side*1.62,15.19+.58*side,z+1.51),.226)
        button('Drawcord knot',detail,(0,3.54,F+3.06),.61,.53)

def skirt(cloth,detail,dress=False):
    level,L=(40,76) if dress else (0,77)
    def shape(u,v):
        a=u*tau
        y=v*L
        w,d=profile(y,[(0,16.4,10.8),(11,21.2,14.1),(35,26,19.8),(60,32,24),(L,38 if dress else 35.4,27)])
        phase=a+.037*sin(4*a+v*2.3)+.022*sin(7*a-v)
        if dress:
            f=(1.68*sin(16*phase)+.69*sin(25*phase+.2)+.29*sin(32*a-.18))*(.22+1.12*v**.57)
            f+=.26*sin(48*a+.43*sin(7*a))*exp(-y*.163)
        else:
            f=(2.56*sin(10*phase)+1.26*cos(6*a+1.18*v)+.8*sin(20*phase+.32))*v**1.16
        f+=.19*sin(4*a+v*3)
        hem=(.64*sin((16 if dress else 10)*phase-.22)+.52*cos(5*a+v))*v**5
        return ((w+f)*sin(a),level+y+hem,(d+f)*cos(a))
    panel('Gathered skirt' if dress else 'Bias skirt',cloth,156 if dress else 128,54,shape,(32,16))
    if not dress:
        rim('Satin waistband',detail,shape,0,.048)
        seam_curve(lambda t:shape(.5,t*.235),detail,'Concealed zip',.094,30)
    for u in (.25,.75):
        seam_curve(lambda v:shape(u,v),detail,'Side seam',.069,58)
    seam_curve(lambda t:shape(t,.997),detail,'Rolled hem',.105,176)


def tank(kind,cloth,dark,detail):
    dress=kind=='dresses'
    swim=kind=='swimwear-women'
    base=18 if swim else 16.5
    L=40 if dress else 72 if swim else 30.5
    values=[(base,20.9,11.85),(21,21.45,13.4),(28,19.3,11.9),(37,16.25,10.65),
            (40,16.44,10.83),(51,19.23,12.95),(58,21.22,13.72),(72,19,11.3)]
    if not dress and not swim:
        values=[(base,20.9,11.85),(20,21.15,13.15),(26,19.4,11.7),(30.5,18.8,11.4)]
    # Bias-cut lower edge and a shared bridge form the two swimsuit leg openings.
    def lower(a,y):
        s,c=sin(a),cos(a)
        w,d=profile(y,values)
        f=fold(a,y)*(.21 if dress else .084)
        z=(d+f)*c+max(0,c)*1.14*g((abs(s)-.418)/.332)*g((y-20)/6.3)
        p=V(((w+f)*s,y,z))
        if swim and y>44:
            alpha=4*tau/112
            t=sat((y-44)/28)
            q=sat((atan2(abs(s),abs(c))-alpha)/(pi/2-alpha))
            edge=V((21.2*s,72-14.6*sin(q*pi/2)**.89,(1 if c>0 else -1)*(12.8 if c>0 else 14.1)*sin(pi*q**.80)))
            p.x=mix(p.x,edge.x,ease(44,68,y))
            p.y=mix(44,edge.y,t)
            p.z=mix(p.z,edge.z,ease(48,72,y))
        return p
    def tube(u,v):
        return lower(tau*u,mix(base,L,v))
    panel('Bodice',cloth,112,46 if swim else 30,tube,(23,(L-base)/5))
    if swim:
        for side in (-1,1):
            alpha=4*tau/112
            welt('Leg binding',dark,lambda t:lower(side*(alpha+(pi-2*alpha)*t),72),.24,70,7)
    else:
        rim('Underband' if not dress else 'Waist binding',cloth,tube,.70 if not dress else .965,1,.14,112)
        for v in ((.71,.745,.965) if not dress else (.977,)):
            seam_curve(lambda u:tube(u,v)+V((sin(tau*u),0,cos(tau*u)))*.15,dark,'Topstitch',.07,112)
    for orient in (1,-1):
        depth=(10.5 if dress else 12.6) if orient>0 else (8.3 if dress else 14.35)
        def top(u,v):
            t=(u-.5)*2
            s=abs(t); side=1 if t>0 else -1
            x0=11.65 if not swim else 11.55
            x1=16.22 if not dress else 15.94
            if s<.5:
                a=pi*s
                x=x0*sin(a)
                y=depth*pow(max(0,cos(a)),.61)
                z=orient*(9.6 if orient>0 else 8.2)*pow(max(0,cos(a)),.39)
            elif s<=.6875:
                x=mix(x0,x1,(s-.5)/.1875);y=z=0
            else:
                j=(s-.6875)/.3125
                x=mix(x1,20.9,pow(j,1.83))
                y=base*pow(j,1.22)
                z=orient*6.17*pow(max(0,sin(pi*j)),.67)
            a=t*pi*.5 if orient>0 else pi-t*pi*.5
            end=lower(a,base)
            # On the side both edges meet at the underarm.
            start=V((side*x,y,z))
            delta=end-start
            slope=(lower(a,base+.02)-end)*((base-y)/.02)
            result=start.lerp(end,v)+(slope-delta)*(v*v*(v-1))
            result.z+=orient*3.3*v*(1-v)**2*ease(1,.68,s)
            return result
        panel('Front yoke' if orient>0 else 'Back yoke',cloth,64,19,top,(10,3.7),orient<0)
        for lo,hi in ((.25,.75),(0,.15625),(.84375,1)):
            welt('Bound edge',cloth,lambda t:top(mix(lo,hi,t),0),.255,48,7)
            seam_curve(lambda t:top(mix(lo,hi,t),.041)+V((0,0,.048*orient)),dark,'Edge stitch',.065,48)
    if dress:
        for sign in (-1,1):
            seam_curve(lambda v:tube(sign*(.073+.009*cos(v*pi)),v),dark,'Princess seam',.06,40)


def sleeved(kind,cloth,dark,trim):
    suit=kind=='suits-jackets'
    track=kind=='activewear'
    cover=kind=='jumpsuits'
    tee=kind=='tops'
    long=track or suit
    L=70 if tee else 67 if track else 46 if cover else 73
    width=24 if tee else 23.0 if track else 22.45
    underarm=26.2 if tee or track else 24.6
    shoulder=6 if not suit else 5.2
    deep=40 if suit else 17 if cover else 0
    neck=9.8 if tee else 8.35
    centerline=44 if suit else underarm
    shape={
        'tops':[(0,23.1,11),(26,width,12.9),(42,22.7,12.1),(67,23.7,12.5),(L,23.75,12.56)],
        'suits-jackets':[(0,22.5,11.65),(26,width,13.65),(42,19.66,11.6),(58,22.3,13.5),(L,23.7,13.1)],
        'activewear':[(0,width,11.1),(26,width,13.9),(45,23.1,13.66),(59,23.9,13.4),(62,22.48,12.75),(L,21.94,12.32)],
        'jumpsuits':[(0,22.5,11),(25,width,13),(39,19.78,11.32),(44,17.08,10.68),(46,17.3,10.8)]
    }[kind]
    def edge(k,orient):
        if k<=.3125:
            t=k/.3125
            if orient>0 and deep:
                return neck*t,deep*(1-t),11.68*ease(0,5,deep*(1-t))**.5
            angle=t*pi/2
            return neck*sin(angle),(8.9 if orient>0 else 2.1)*cos(angle),8.65*cos(angle)
        t=(k-.3125)/.6875
        return mix(neck,width,t),shoulder*(t*.73+.27*t*t),0
    def body(k,y,orient):
        # k parameterises the half-panel from the centre to the side seam.
        side=1 if k>=0 else -1
        k=abs(k)
        x0,y0,z0=edge(k,orient)
        w,d=profile(y,shape)
        a=k*pi*.5
        ca=cos(a)
        x=w*sin(a)
        x=mix(x0,x,ease(0,.97,sat((y-y0)/max(.01,centerline-y0))))
        x-=.92*g((y-16.3)/6.35)*ease(.5,1,k)
        z=d*ca
        if y<=underarm:
            # The armhole is sewn to the sleeve cap at this boundary.
            c=sat((y-shoulder)/(underarm-shoulder))
            cap=9.22*pow(max(0,sin(pi*c)),.69)
            arm_depth=cap*k**3.3
            if y0<underarm:
                blend=ease(0,1,(y-y0)/min(11,underarm-y0))**.41
                z=mix(z0,z,blend)+arm_depth*ease(.27,.48,k)
        if orient>0 and deep and k<.3125:
            z*=.99+.01*ca
        angle=a*side if orient>0 else pi-a*side
        # Vertical tension from the shoulder and short, oblique underarm folds.
        side_pull=g((x-19)/5.1)*g((y-26+.72*(19-x))/4.1)
        f=.23*fold(angle,y)*ease(4,23,y)
        f+=.53*side_pull*sin(1.18*y-.8*x+.4*side)
        if tee or track or cover:
            f+=(.69*sin(9*angle+.032*y+.8)+.28*cos(15*angle-.052*y))*ease(12,64,y)
            f-=.82*g((x-12.4-.038*y-.68*side)/1.51)*ease(8,44,y)
            f+=.41*g((x-15.1-.041*y-.77*side)/1.44)*ease(8,44,y)
            f+=.34*g((y-L+7+.25*side*x)/3.39)*sin(y*.81+side*x*.25)
        if track or cover:
            f+=.43*sin(15*angle-.27*y)*g((y-L+8)/4.5)
            if track:f*=1-.82*ease(59,63,y)
        if suit:f*=.52
        f*=ease(5,underarm,y)
        hem=ease(L-8,L,y)*(.45*sin(5*angle+.52)+.22*cos(7*angle)+.24*sin(3*angle))
        if suit and orient>0:hem-=2.28*ease(68,L,y)*g(x/2.7)
        if cover:hem*=.21
        x+=f*sin(a)
        z+=f*ca
        if k>.999999 and y>=underarm:z=0
        return V((side*x,y+hem,orient*z))
    def patch(u,v,orient=1):
        k=u*2-1
        y0=edge(abs(k),orient)[1]
        boundary=mix(centerline,underarm,ease(.02,.80,abs(k)))
        y=mix(y0,boundary,v*2) if v<.5 else mix(boundary,L,2*v-1)
        return body(k,y,orient)
    for orient in (1,-1):
        panel('Front body' if orient>0 else 'Back body',cloth,80,72,lambda u,v:patch(u,v,orient),(13,L/5),orient<0)
        for sign in (-1,1):
            if orient>0:
                welt('Shoulder join',cloth,lambda t:body(sign*(.3125+.6875*t),shoulder*(t*.73+.27*t*t),orient),.105,26)
        if not cover:
            for v in (.997,.978 if not track else .926):
                seam_curve(lambda t:patch(t,v,orient)+V((0,0,.045*orient)),dark,'Hem stitch',.068,88)
        if track:
            panel('Ribbed waist',dark,80,6,lambda u,v:patch(u,.929+.071*v,orient)+V((.13*sin((u-.5)*pi),0,.16*orient*cos((u-.5)*pi))),(14,1),orient<0)
    def at(x,y,orient=1):
        lo,hi=-1,1
        for _ in range(15):
            k=(lo+hi)*.5
            p=body(k,y,orient)
            if p.x<x:lo=k
            else:hi=k
        return p
    for side in (-1,1):
        def arm(u,v):
            a=tau*u
            f=sin(a)
            outside=cos(a)
            orient=1 if f>=0 else -1
            start=body(side,mix(shoulder,underarm,1-abs(2*u-1)),orient)
            if long:
                y=(69 if track else 68.4)-2.14*outside
                cx=(31.6 if track else 29.7)
                w=6.72 if track else 7.45
                end=V((side*(cx+w*outside),y,7.21*f))
            else:
                end=V((side*(33.28+9.36*outside),26.4-5.47*outside,9.22*f))
            p=start.lerp(end,v)
            # The slight elbow bend displaces both the seam and the folds.
            billow=sin(pi*v)
            elbow=g((v-.625)/.12) if long else 0
            extra=(1.04 if long else .64)*billow
            extra+=.69*sin(34*v-2.63*outside+.62*side)*elbow
            extra+=.28*fold(a,v*40)*billow+.24*sin(16*v+4*f)*billow*(1 if long else .47)
            if track:
                extra+=1.21*billow+1.36*g((v-.876)/.054)+.43*sin(9*a)*g((v-.82)/.087)
            if not long:extra+=.37*sin(6*a+1.3*v)*v
            p.x+=side*(extra*outside+(1.12 if long else .64)*billow)
            p.z+=extra*f+(-1.75*billow if long else .06*billow)
            p.y+=.26*billow*cos(4*a+v*4)
            return p
        # Angle zero is the outside of the arm. Positive rotation moves towards the front.
        panel('Sleeve',cloth,72,42 if long else 24,arm,(10,12 if long else 4),side>0)
        for v in (0,.994,.911 if track or not long else .964):
            seam_curve(lambda t:arm(t,v),dark if v else cloth,'Cuff stitch' if v else 'Armhole',.072 if v else .155,68)
        if track:
            def cuff(u,v):
                a=tau*u
                return arm(u,.917+.083*v)+V((side*cos(a),0,sin(a)))*.168
            panel('Elasticated cuff',dark,52,6,cuff,(10,1),side>0)
        if suit:
            for j in range(3):
                button('Cuff button',horn,arm(.933,.9+.033*j),.422,.37)
        seam_curve(lambda t:arm(.5,t),dark,'Sleeve underseam',.074,50)
        seam_curve(lambda t:body(side,mix(underarm,L,t),1),dark,'Side seam',.075,63)
    def neckedge(u):
        a=tau*u
        orient=1 if cos(a)>=0 else -1
        k=asin(sin(a))/pi*.625
        return patch(.5+.5*k,0,orient)
    if tee or track:
        def collar(u,v):
            a=tau*u
            b=neckedge(u)
            if track:
                return b.lerp(V((8.65*sin(a),-6.44+.39*cos(a),8.53*cos(a))),v)+V((sin(a),0,cos(a)))*.23*sin(pi*v)
            return b.lerp(V((8.25*sin(a),-.63+(6.97 if cos(a)>0 else 1.72)*cos(a),7.76*cos(a))),v)+V((sin(a),0,cos(a)))*(.092*sin(pi*v))
        panel('Stand collar' if track else 'Crew neck ribbing',dark if track else cloth,112,10,collar,(12,1.54 if track else .55),True)
        welt('Neck binding',cloth,lambda u:collar(u,1),.182,112,7)
        seam_curve(lambda u:collar(u,.05),dark,'Neck stitch',.098,112)
        if tee:
            seam_curve(lambda u:collar(u,.167),trim,'Neck coverstitch',.066,112)
            # A short cotton hanger loop at centre back.
            panel('Hanger loop',dark,12,4,lambda u,v:collar(.473+.054*u,.49-.34*v)+V((0,1.7*v,.47)),(1,.5),True)
    if track:
        def zipline(y,x=0):
            if y<8.9:
                return V((x,y,mix(8.53,8.65,sat((y+6.05)/14.95))+.28))
            return at(x,y)+V((0,0,.25))
        for sign in (-1,1):
            welt('Zip tape',dark,lambda t:zipline(-6.05+73.05*t,.397*sign),.314,84)
            welt('Welt pocket',dark,lambda t:at(sign*(15.76+2.41*t),53-t*14.3)+V((0,0,.13)),.395,34)
            welt('Welt facing',cloth,lambda t:at(sign*(15.34+2.41*t),53-t*14.3)+V((0,0,.23)),.265,34)
            welt('Contrast raglan piping',cream,lambda t:at(sign*(8.3+12.69*t),4.6+4.37*t+14.31*t*t)+V((0,0,.092)),.137,46,6)
        welt('Zip teeth',nickel,lambda t:zipline(-6.05+73.05*t),.174,84)
        button('Slider',nickel,zipline(-4.43)+V((0,0,.37)),.63)
        rounded_rect('Zip pull',nickel,lambda x,y:zipline(y,x)+V((0,0,.84)),0,-3,.82,2.85,.144)


    if suit or cover:
        # Folded lapels are separate panels so both sides can be edited in Blender.
        def rear(u,v):
            a=pi*(u+.5)
            return neckedge((u+.5)/2)+V((.22*sin(a)*v,-v*(2.61+1.24*abs(cos(a))),.31*v*cos(a)))
        panel('Back collar',cloth,56,7,rear,(6,1),True)
        seam_curve(lambda u:rear(u,1),dark,'Collar roll',.13,58)
        for sign in (-1,1):
            def lapel(u,v):
                if suit:
                    inside=V((sign*mix(8.82,-.29,v),v*40.6,14.52*ease(-1,12,v*40.6)**.42-1.73*ease(23,40,v*40.6)))
                    outside=V((sign*mix(13.15,.28,v),mix(14.68,40.5,v),mix(12.7,12.12,v)))
                    if v<.29:
                        outside=V((sign*mix(9.24,13.15,v/.29),mix(1.51,14.68,v/.29),mix(1.61,12.4,(v/.29)**.68)))
                    else:
                        q=(v-.29)/.71
                        outside=V((sign*mix(13.15,.28,q),mix(14.68,40.5,q),12.4+.62*sin(pi*q)))
                    return inside.lerp(outside,u)+V((0,0,.69*sin(pi*u)*sin(pi*v)))
                inside=V((sign*(8.66-7.9*v),16.75*v,13.89*ease(-1,10,v*16.75)**.45))
                outside=V((sign*mix(9,11.14,v),1+9.78*v,11.89*v**.66))
                return inside.lerp(outside,u)+V((0,0,.6*sin(pi*u)*v))
            panel('Lapel' if suit else 'Point collar',cloth,12,38,lapel,(1.8,8 if suit else 3),sign<0)
            for u in (0,1):
                welt('Lapel piping',cloth,lambda t:lapel(u,t),.135,52)
            if suit:
                # Upper collar overlaps the lapel and leaves a small notch.
                def gorge(u,v):
                    p=V((sign*mix(8.34,5.75,v),v*11.56,14.9*v**.58))
                    q=V((sign*mix(8.6,12.45,v),-2.5+12.89*v,13.14*v**.71))
                    return p.lerp(q,u)+V((0,0,.42*sin(pi*u)))
                panel('Notch collar',cloth,10,20,gorge,(2.2,2.9),sign<0)
                seam_curve(lambda t:gorge(t,1),dark,'Gorge seam',.087,36)
                seam_curve(lambda t:gorge(1,t),cloth,'Collar facing',.17,36)
                def welt_pocket(u,v):
                    return at(sign*(7.76+11.27*u),49.3+1.21*u+1.42*v)+V((0,0,.24+.135*sin(pi*v)))
                panel('Jetted pocket',cloth,20,6,welt_pocket,(2.5,.32),sign<0)
                seam_curve(lambda t:welt_pocket(t,0),dark,'Welt opening',.104,32)
                seam_curve(lambda t:at(sign*(11.43+1.3*t),25+23*t)+V((0,0,.018)),dark,'Dart',.047,32)
            else:
                def utility(u,v):
                    return at(sign*(5+12*u),18.6+10.9*v+.74*sin(pi*u)*v)+V((0,0,.34+.31*sin(pi*u)))
                panel('Patch pocket',cloth,18,14,utility,(2.7,2.4),sign<0)
                for x in (0,1):
                    seam_curve(lambda t:utility(x,t),dark,'Pocket seam',.07,18)
                seam_curve(lambda t:utility(t,1),dark,'Pocket seam',.069,18)
                def flap(u,v):
                    return utility(u,v*(.27+.076*sin(pi*u)))+V((0,0,.33))
                panel('Pocket flap',cloth,18,5,flap,(2.7,.8),sign<0)
                button('Pocket snap',brass,flap(.5,.71),.39)
        if suit:
            button('Horn fastening',horn,at(.32,42.96)+V((0,0,.49)),1.19)
            for sign in (-1,1):
                button('Thread',trim,at(.32+.26*sign,42.96)+V((0,0,.949)),.086)
            seam_curve(lambda t:at(.56,39.9+32.65*t)+V((0,0,.075)),dark,'Centre facing',.135,46)
            seam_curve(lambda t:at(0,2.2+70.6*t,-1)+V((0,0,-.08)),dark,'Back join',.085,58)
            seam_curve(lambda t:at(7.5+9.5*t,24-1.5*t)+V((0,0,.2)),cloth,'Chest welt',.41,30)
        else:
            for y in (18.2,24.2,30.2,36.2,42):
                button('Button',horn,at(0,y)+V((0,0,.32)),.56)
            seam_curve(lambda t:at(-1.27,16.82+28.1*t)+V((0,0,.108)),dark,'Button stand',.086,39)
            def belt(u,v):
                a=tau*u
                return V(((18.37+.26*v)*sin(a),43.66+4.11*v+.81*cos(a),12.52*cos(a)))
            panel('Utility belt',cloth,100,6,belt,(20,.8))
            for v in (.04,.96):
                seam_curve(lambda t:belt(t,v),dark,'Belt stitch',.08,112)
            rounded_rect('Belt buckle',brass,lambda x,y:V((x,y,13.19)),0,46.46,6.15,4.49,.36)
            rod('Belt pin',brass,(0,46.44,13.58),(3.37,46.44,13.58),.147)
            def end(u,v):
                return V((4.08+3.93*u+1.19*v,46.87+24.25*v-.51*u,13.44+.68*sin(5*v)+2.15*v))
            panel('Belt tail',cloth,5,24,end,(1,5))
            for u in (0,1):
                seam_curve(lambda t:end(u,t),dark,'Tail edge',.068,30)


CATALOG = [
    ('tops','Cotton crew neck','899479','69765e','9ea78d'),
    ('bottoms','Straight-leg denim','567598','334a62','c2a271'),
    ('shorts','Pleated linen shorts','dfceb4','beab90','e6d8c1'),
    ('skirts','Bias satin skirt','795347','674337','845d4f'),
    ('dresses','Gathered sundress','c47c7a','a25d5d','d7918d'),
    ('jumpsuits','Utility jumpsuit','b59368','886845','c9ac85'),
    ('activewear','Track jacket','516581','384964','6d809e'),
    ('innerwear-women','Scoop bralette','bea797','9c8273','c9b7a8'),
    ('swimwear-women','Scoop swimsuit','264c42','16382e','346054'),
    ('suits-jackets','Tailored blazer','d0b697','aa8e72','e1cbaf'),
    ('innerwear-men','Boxer briefs','4a4950','2f3037','605e63'),
    ('swimwear-men','Drawstring trunks','2b3e60','1d2e4a','415574')
]

def build(key,name,base,shadow,highlight):
    satin = key=='skirts'
    stretch = key.startswith('swim') or key=='activewear'
    cloth=material(name,base,.38 if satin else .57 if stretch else .81,
                   .17 if satin or stretch else .51 if key=='bottoms' else .34)
    dark=material(name+' | binding',shadow,.56 if satin else .76,.22)
    trim=material(name+' | thread',highlight,.64,.12)
    if key in ('bottoms','shorts','innerwear-men','swimwear-men','jumpsuits'):
        trousers(key,cloth,dark,trim,level=44 if key=='jumpsuits' else 0)
    if key in ('tops','suits-jackets','activewear','jumpsuits'):
        sleeved(key,cloth,dark,trim)
    if key in ('dresses','skirts'):
        skirt(cloth,dark,key=='dresses')
    if key in ('dresses','swimwear-women','innerwear-women'):
        tank(key,cloth,dark,trim)

def rig():
    rig_collection=bpy.data.collections.new('Studio')
    scene.collection.children.link(rig_collection)
    cam=bpy.data.cameras.new('Collection')
    scene.camera=bpy.data.objects.new('Collection',cam)
    rig_collection.objects.link(scene.camera)
    cam.type='ORTHO'
    cam.ortho_scale=5.52
    scene.camera.location=(0,-10,1.34)
    scene.camera.rotation_euler=(-scene.camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x=2304
    scene.render.resolution_y=1800
    for pos,power,size in [((-3,-4,4),500,3.2),((3.6,-2,1.7),200,3.3),((1,2,4.2),660,2.5)]:
        light=bpy.data.lights.new('Softbox','AREA')
        light.shape='DISK'
        light.energy=power
        light.size=size
        obj=bpy.data.objects.new('Softbox',light)
        rig_collection.objects.link(obj)
        obj.location=pos
        obj.rotation_euler=(-obj.location).to_track_quat('-Z','Y').to_euler()
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.overlay.show_overlays=False
            space.shading.color_type='MATERIAL'
            space.shading.show_cavity=True
            space.shading.cavity_type='BOTH'
            space.region_3d.view_distance=6
            space.region_3d.view_rotation=scene.camera.rotation_euler.to_quaternion()
            space.region_3d.view_perspective='ORTHO'

for idx,item in enumerate(CATALOG):
    key,name=item[:2]
    if ONLY and key not in ONLY:continue
    collection=bpy.data.collections.new('%02d %s'%(idx+1,name))
    scene.collection.children.link(collection)
    build(*item)
    pieces=list(collection.objects)
    bounds=np.asarray([tuple(p.co) for ob in pieces for p in ob.data.vertices])
    center=V(((bounds.max(0)+bounds.min(0))*.5).tolist())
    for ob in pieces:
        ob.location=-center
        ob.select_set(True)
    bpy.context.view_layer.objects.active=pieces[0]
    bpy.context.view_layer.update()
    result=bpy.ops.export_scene.gltf(filepath=str(DEST/(key+'.glb')),export_format='GLB',
        use_selection=True,export_animations=False,export_yup=True,export_texcoords=True,
        export_materials='EXPORT',export_normals=True,export_tangents=True,export_cameras=False,export_lights=False)
    assert result=={'FINISHED'},key
    print('EXPORTED',key,len(pieces),len(bounds),flush=True)
    for ob in pieces:
        ob.select_set(False)
        ob.location+=V(((idx%4-1.5)*1.25,0,(1-idx//4)*1.47))
bpy.context.view_layer.objects.active=None
if not ONLY:
    rig()
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'MatchMySize.blend'),compress=True)

