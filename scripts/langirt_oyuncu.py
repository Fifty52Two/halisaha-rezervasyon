"""
Langırt masasındaki futbolcunun 3B modeli (public/langirt-oyuncu.bin) bu dosyadan üretilir.
Şekil matematiksel yüzeylerle (SDF) tanımlanır, marching cubes ile örgüye çevrilir, köşe gölgesi (AO) içine işlenir.
Yalnızca modeli değiştirmek için gerekir; siteyi çalıştırmak ya da yayınlamak için gerekmez.

  pip install numpy scikit-image fast-simplification
  python3 scripts/langirt_oyuncu.py          # public/langirt-oyuncu.bin dosyasını yeniden yazar

Birim: masa birimi. Çubuk (0,0,0)'dan geçer; x sağ, y yukarı, z yüzün baktığı yön.
"""
import json, sys
import numpy as np, fast_simplification
from skimage.measure import marching_cubes
V=lambda *a: np.array(a,dtype=np.float32)
def ell(p,c,r):
    q=(p-V(*c))/V(*r); k0=np.linalg.norm(q,axis=-1); k1=np.linalg.norm(q/V(*r),axis=-1)
    return k0*(k0-1)/np.maximum(k1,1e-6)
def cap(p,a,b,ra,rb):
    a=V(*a);b=V(*b);ba=b-a;pa=p-a
    h=np.clip((pa@ba)/(ba@ba),0,1)
    return np.linalg.norm(pa-h[...,None]*ba,axis=-1)-(ra+(rb-ra)*h)
def box(p,c,b,r):
    q=np.abs(p-V(*c))-V(*b)+r
    return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def su(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def ss(a,b,k): return -su(-a,b,k)     # a - b
def si(a,b,k): return -su(-a,-b,k)
def mir(p):
    q=p.copy(); q[...,0]=np.abs(q[...,0]); return q
S=np.sin

def torso_core(p):
    m=mir(p)
    d=ell(p,(0,4.2,-.2),(10.6,10.2,6.7))
    d=su(d,ell(p,(0,-8,0),(8.9,11,6.1)),5)
    d=su(d,cap(m,(0,10.8,-.3),(9.6,8.9,-.3),4.0,3.9),3.5)
    d=su(d,ell(m,(4.4,6.2,4.1),(4.4,3.6,2.4)),2.5)          # göğüs
    d=su(d,cap(p,(0,11,-.6),(0,14,-.4),4.6,3.6),2.2)
    return d
SH=(10.9,8.7,-.2); EL=(14.0,-2.6,-.6); WR=(14.3,-12.6,2.6)
def sleeve(p):
    m=mir(p)
    d=cap(m,SH,(13.5,-1.4,-.5),4.1,3.75)
    ax=V(*EL)-V(*SH); ax/=np.linalg.norm(ax)
    return np.maximum(d,(m-V(13.2,-.8,-.4))@ax)
def shirt(p):
    d=su(torso_core(p),sleeve(p),2.2)
    hem=ell(p,(0,-16,0),(11.0,9.5,7.7))
    d=su(d,hem,3)
    # kumaş kıvrımları
    x,y,z=p[...,0],p[...,1],p[...,2]
    w=np.clip((6-y)/14,0,1)
    d=d+.26*w*S(.75*y+.45*np.abs(x)+.9*S(.33*x+.5*z))+.16*w*S(1.35*y-.7*np.abs(x)+z*.4)
    d=np.maximum(d,-(y+18.2+.35*S(.6*x)))
    neck=ell(p,(0,16.4,1.2),(4.3,4.2,4.4))
    d=ss(d,neck,.5)
    return d
def collar(p):
    q=p-V(0,13.35,.55)
    r=np.sqrt((q[...,0]/1.0)**2+(q[...,2]/1.02)**2)-4.25
    return np.sqrt(r*r+(q[...,1]+.18*q[...,2])**2)-.72
def cuff(p):
    m=mir(p); ax=V(*EL)-V(*SH); ax/=np.linalg.norm(ax); c=V(13.13,-.55,-.42)
    q=m-c; h=q@ax; r=np.linalg.norm(q-h[...,None]*ax,axis=-1)
    return np.maximum(np.abs(r-3.72)-.42,np.abs(h)-.75)-.12
def arms(p):
    m=mir(p)
    d=cap(m,(12.6,2,-.4),EL,3.0,2.45)
    d=su(d,cap(m,EL,WR,2.55,1.65),1.2)
    d=su(d,ell(m,(14.3,-6.4,.5),(2.6,4.2,2.55)),1.2)
    h=box(m,(14.1,-15.3,3.4),(1.15,2.5,1.9),1.0)
    h=su(h,cap(m,(13.9,-17,3.9),(13.1,-18.7,4.0),1.35,1.0),1.1)
    h=su(h,cap(m,(13.4,-14.1,4.7),(12.6,-16.6,5.6),.85,.65),.6)
    return su(d,h,1.0)
def head(p):
    m=mir(p); x,y,z=m[...,0],m[...,1],m[...,2]
    d=ell(p,(0,24.4,-.5),(6.0,6.9,7.0))
    d=su(d,ell(p,(0,19.6,1.4),(4.5,4.9,4.9)),2.4)            # çene
    d=su(d,ell(p,(0,16.35,4.4),(2.0,1.5,1.7)),1.2)
    d=su(d,ell(m,(3.5,21.2,3.8),(1.9,1.5,1.7)),1.2)          # elmacık
    d=ss(d,ell(m,(2.45,23.5,7.0),(1.55,1.0,1.5)),.7)         # göz çukuru
    d=su(d,cap(m,(1.0,25.05,6.0),(3.9,24.8,4.75),.5,.42),.7) # kaş kemiği
    d=su(d,cap(p,(0,24,6.1),(0,21.6,7.45),.62,.92),.6)       # burun
    d=su(d,ell(m,(.85,21.35,6.75),(.62,.55,.7)),.4)
    d=su(d,cap(m,(0,19.35,6.0),(1.35,19.3,5.55),.5,.35),.35)
    d=su(d,cap(m,(0,18.45,5.9),(1.2,18.55,5.5),.55,.35),.35)
    d=ss(d,cap(m,(0,18.75,6.75),(2.0,19.3,5.85),.2,.12),.2)  # ağız
    ear=ell(m,(6.05,22.6,-.6),(.95,2.05,1.35)); ear=ss(ear,ell(m,(6.95,22.8,-.2),(.6,1.2,.7)),.3)
    d=su(d,ear,.5)
    d=su(d,cap(p,(0,19,-1),(0,11.5,-.7),3.75,4.1),1.6)
    return d
def eyes(p): m=mir(p); return ell(m,(2.42,23.35,5.05),(1.22,.95,.98))
def pupils(p): m=mir(p); return ell(m,(2.4,23.35,5.72),(.62,.68,.42))
def brows(p): m=mir(p); return cap(m,(1.4,25.2,6.3),(3.9,25.4,5.0),.38,.24)
def skull(p,o):
    d=ell(p,(0,24.4,-.5),(6.0+o,6.9+o,7.0+o)); return su(d,ell(p,(0,20.6,-2.6),(5.0+o,4.4+o,4.3+o)),2)
def hairBase(p,o,line,low):
    d=skull(p,o); m=mir(p)
    front=np.minimum(p[...,2]-1.1,(line-.035*p[...,0]**2)-p[...,1])
    d=np.maximum(d,front)
    d=np.maximum(d,low+.25*np.maximum(p[...,2]+3,0)-p[...,1])
    d=np.maximum(d,-(ell(m,(6.2,22.3,-.4),(1.4,2.5,1.8))))
    return d
def hairA(p):   # yana taranmış, üstü dolgun
    x,y,z=p[...,0],p[...,1],p[...,2]
    d=hairBase(p,.55,27.6,18.6)
    top=ell(p,(.5,28.3,.4),(5.7,4.2,6.9)); top=np.maximum(top,26.3-y)
    d=su(d,top,1.4)
    return d+.26*S(1.9*x+.9*z+.8*S(.5*z))*np.clip((y-23)/4,0,1)+.09*S(4.1*x-1.3*z)
def hairB(p):   # kısa kesim
    return hairBase(p,.32,27.9,19.3)+.05*S(3.1*p[...,0])*S(3.3*p[...,1])*S(2.9*p[...,2])
def hairC(p):   # kıvırcık
    x,y,z=p[...,0],p[...,1],p[...,2]
    d=su(hairBase(p,1.0,27.4,19.4),np.maximum(ell(p,(0,27.4,-.5),(6.9,5.5,7.5)),25.6-y),1.2)
    return d+.42*S(1.75*x+.6)*S(1.8*y)*S(1.7*z+.4)+.2*S(3.1*x)*S(2.9*y+1)*S(3.0*z)
def shorts(p):
    m=mir(p); x,y,z=m[...,0],m[...,1],m[...,2]
    d=cap(m,(3.6,-17,0),(5.0,-29.5,.4),4.6,6.0)
    d=su(d,ell(p,(0,-18,0),(8.4,6,5.9)),3)
    d=d+.22*S(.9*y+.7*x+.8*S(.6*z))*np.clip((-17-y)/6,0,1)
    d=np.maximum(d,-(y+28.6)); d=np.maximum(d,y+14)
    gap=cap(p,(0,-25.4,-12),(0,-25.4,12),.25,.25); d=ss(d,np.maximum(np.abs(p[...,0])-.35,y+22.5),.8)
    return d
def legs(p):
    m=mir(p)
    d=cap(m,(4.7,-24,.2),(4.5,-34.2,.6),4.4,3.15)
    d=su(d,ell(m,(4.5,-34.6,1.7),(2.6,2.7,2.5)),1)
    return su(d,cap(m,(4.5,-34,.6),(4.4,-38,.2),3.1,3.0),1)
def socks(p):
    m=mir(p); y=m[...,1]
    d=cap(m,(4.45,-37,.3),(4.3,-46,.0),3.35,2.35)
    d=su(d,ell(m,(4.5,-39.6,-1.1),(3.2,4.4,3.0)),1.4)
    d=np.maximum(d,y+36.3)
    ring=np.sqrt((np.linalg.norm((m-V(4.45,-36.9,.3))[...,[0,2]],axis=-1)-3.2)**2+(y+36.9)**2)-.62
    return su(d,ring,.4)
def boots(p):
    m=mir(p); y=m[...,1]
    d=ell(m,(4.35,-47.6,3.4),(2.95,2.7,5.6))
    d=su(d,ell(m,(4.3,-46.8,-.9),(2.85,3.2,3.1)),1.6)
    d=np.maximum(d,-(y+49.6))
    sole=box(m,(4.35,-49.6,2.3),(2.75,.75,6.2),.7)
    sole=np.maximum(sole,ell(m,(4.35,-49.6,2.4),(3.3,6,7.0)))
    d=su(d,sole,.35)
    d=ss(d,cap(m,(4.35,-44.8,2.6),(4.35,-46.2,6.2),.35,.3),.4)
    return d
def band(p):
    q=p*V(-1,1,1); ax=V(*EL)-V(*SH); ax/=np.linalg.norm(ax); c=V(11.95,4.4,-.3)
    q=q-c; h=q@ax; r=np.linalg.norm(q-h[...,None]*ax,axis=-1)
    return np.maximum(np.abs(r-4.15)-.42,np.abs(h)-2.0)-.1
PARTS=dict(shirt=(shirt,.36,3400),trim=(lambda p:np.minimum(collar(p),cuff(p)),.28,1100),
 skin=(lambda p:np.minimum(np.minimum(head(p),arms(p)),legs(p)),.27,5200),
 hairA=(hairA,.26,1700),hairB=(hairB,.28,1000),hairC=(hairC,.26,2000),
 shorts=(shorts,.36,1500),socks=(socks,.3,1100),boots=(boots,.26,1300),
 eyes=(eyes,.14,160),pupils=(pupils,.1,100),brows=(brows,.14,160),band=(band,.24,420))
OCC=lambda p: np.minimum.reduce([shirt(p),head(p),arms(p),shorts(p),legs(p),socks(p),boots(p),hairB(p)])
def grad(fn,p,e=.08):
    g=np.stack([fn(p+V(*(e if i==j else 0 for j in range(3))))-fn(p-V(*(e if i==j else 0 for j in range(3)))) for i in range(3)],-1)
    return g/np.maximum(np.linalg.norm(g,axis=-1,keepdims=True),1e-9)
def ao(p,n):
    o=0;w=0
    for d,k in ((.6,1),(1.4,.8),(2.8,.6),(5,.4)):
        o+=k*np.clip(1-np.maximum(OCC(p+n*d),0)/d,0,1); w+=k
    a=1-.78*o/w
    return np.clip(a,.2,1)
def mesh(fn,h,n):
    lo=V(-19,-52,-10);hi=V(19,36,11)
    # kaba tarama ile kutu
    c=np.stack(np.meshgrid(*[np.arange(l,u,1.0,dtype=np.float32) for l,u in zip(lo,hi)],indexing='ij'),-1)
    b=np.argwhere(fn(c)<1.2); a0=lo+b.min(0)-1.5; a1=lo+b.max(0)+1.5
    ax=[np.arange(a0[i],a1[i]+h,h,dtype=np.float32) for i in range(3)]
    vol=np.stack([fn(np.stack(np.meshgrid(np.array([x],np.float32),ax[1],ax[2],indexing='ij'),-1))[0] for x in ax[0]])
    v,f,_,_=marching_cubes(vol,0,spacing=(h,h,h)); v=v+np.array([a[0] for a in ax])
    v=v.astype(np.float32)
    if len(f)>n: v,f=fast_simplification.simplify(v,f.astype(np.int32),target_count=n)
    v=np.asarray(v,np.float32); f=np.asarray(f)
    nn=grad(fn,v)
    fn_=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    if (fn_*nn[f[:,0]]).sum()<0: f=f[:,::-1]
    return v,f,nn
def decal(z0,flip):
    nx,ny=9,11; xs=np.linspace(-6.3,6.3,nx); ys=np.linspace(-11.5,5.5,ny); s=1 if z0>0 else -1
    P=np.array([[x,y,z0] for y in ys for x in xs],np.float32)
    for _ in range(60): P[:,2]-=s*np.maximum(shirt(P)-.02,0)*.6
    n=grad(shirt,P,.4); P=P+n*.22
    uv=np.array([[(i/(nx-1)) if s>0 else 1-i/(nx-1), j/(ny-1)] for j in range(ny) for i in range(nx)],np.float32)
    f=[]
    for j in range(ny-1):
        for i in range(nx-1):
            a=j*nx+i; q=[(a,a+1,a+nx+1),(a,a+nx+1,a+nx)]
            f+= q if s>0 else [t[::-1] for t in q]
    return P.astype(np.float32),np.array(f),n.astype(np.float32),uv
def pack(path):
    """Biçim: uint32 başlık boyu + JSON başlık + (konum int16x3 /512, normal int8x3, gölge uint8, [uv uint16x2], dizin uint16)."""
    head=[]; blob=b''
    def put(a):
        nonlocal blob
        blob+=b'\0'*(-len(blob)%4); o=len(blob); blob+=a.tobytes(); return o
    def add(name,v,f,n,a,uv=None):
        h=dict(name=name,verts=len(v),indices=len(f)*3)
        h['pos']=put(np.round(v*512).astype('<i2'))
        h['nor']=put(np.round(np.clip(n,-1,1)*127).astype('i1'))
        h['ao']=put(np.round(a*255).astype('u1'))
        if uv is not None: h['uv']=put(np.round(uv*65535).astype('<u2'))
        h['idx']=put(f.astype('<u2')); head.append(h)
    for name,(fn,h,n) in PARTS.items():
        v,f,nn=mesh(fn,h,n); a=ao(v,nn)
        if name in ('eyes','pupils','brows','band','trim'): a=np.clip(a*1.35,.45,1)
        add(name,v,f,nn,a)
    for name,z in (('front',18),('back',-18)):
        v,f,nn,uv=decal(z,0); add(name,v,f,nn,ao(v,nn),uv)
    j=json.dumps(head,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
    open(path,'wb').write(len(j).to_bytes(4,'little')+j+blob)
    print(path,4+len(j)+len(blob),'bayt')

if __name__=='__main__':
    pack(sys.argv[1] if len(sys.argv)>1 else 'public/langirt-oyuncu.bin')
