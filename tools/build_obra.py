import sys, math, json, base64, csv, re
import numpy as np, xml.etree.ElementTree as ET, openpyxl
from matplotlib.tri import Triangulation, LinearTriInterpolator
ALN, TOP2, TOP1, PFCSV, XLS, OUT = sys.argv[1:7]
ns={'l':'http://www.landxml.org/schema/LandXML-1.2'}
r=ET.parse(ALN).getroot(); al=r.find('.//l:Alignment',ns); sta0=float(al.get('staStart'))
def pt(e,t): n,ee=map(float,e.find('l:'+t,ns).text.split()); return (ee,n)
pts=[]; s=sta0; head=None
for e in al.find('l:CoordGeom',ns):
    tg=e.tag.split('}')[1]; A=pt(e,'Start'); B=pt(e,'End'); L=float(e.get('length'))
    if tg=='Line':
        head=math.atan2(B[1]-A[1],B[0]-A[0]); n=max(1,round(L/2))
        for i in range(n): f=i/n; pts.append((A[0]+f*(B[0]-A[0]),A[1]+f*(B[1]-A[1]),s+f*L))
    elif tg=='Curve':
        C=pt(e,'Center'); R=float(e.get('radius')); sg=1 if e.get('rot')=='ccw' else -1
        a0=math.atan2(A[1]-C[1],A[0]-C[0]); n=max(2,round(L/2))
        for i in range(n):
            a=a0+sg*(i/n)*L/R; pts.append((C[0]+R*math.cos(a),C[1]+R*math.sin(a),s+i/n*L))
        head=a0+sg*L/R+sg*math.pi/2
    else:
        rs=e.get('radiusStart'); re_=e.get('radiusEnd'); k0=0 if rs=='INF' else 1/float(rs); k1=0 if re_=='INF' else 1/float(re_)
        sg=1 if e.get('rot')=='ccw' else -1; n=int(round(L/0.25)); x,y=A; h=head; ds=L/n
        for i in range(n):
            if i%8==0: pts.append((x,y,s+i*ds))
            k=k0+(k1-k0)*(i+0.5)/n; hm=h+sg*k*ds/2; x+=ds*math.cos(hm); y+=ds*math.sin(hm); h+=sg*k*ds
        head=h
    s+=L
pts.append((B[0],B[1],s)); P=np.array(pts); STA_END=s
def frame(st):
    j=min(max(np.searchsorted(P[:,2],st)-1,0),len(P)-2); a,b=P[j],P[j+1]; f=(st-a[2])/(b[2]-a[2])
    dx,dy=b[0]-a[0],b[1]-a[1]; L=math.hypot(dx,dy); return a[0]+f*dx,a[1]+f*dy,-dy/L,dx/L  # left normal
# profiles
prof=al.find('l:Profile',ns)
def pvis(pa): return [[round(float(e.text.split()[0]),3),round(float(e.text.split()[1]),3),float(e.get('length') or 0)] for e in pa]
PA={pa.get('name'):pvis(pa) for pa in prof.findall('l:ProfAlign',ns)}
def ev(v,s):
    for i in range(1,len(v)-1):
        st,z,L=v[i]
        if L and st-L/2<=s<=st+L/2:
            g1=(z-v[i-1][1])/(st-v[i-1][0]); g2=(v[i+1][1]-z)/(v[i+1][0]-st); x=s-(st-L/2); return z-g1*L/2+g1*x+(g2-g1)*x*x/(2*L)
    for i in range(len(v)-1):
        if v[i][0]<=s<=v[i+1][0]: return v[i][1]+(s-v[i][0])*(v[i+1][1]-v[i][1])/(v[i+1][0]-v[i][0])
RAS=PA['Rasante RS280 - Calzada Principal']; CI=PA['CUN IZQ']; CD=PA['CUN DER']
def tin(path,root=None):
    rr=root if root is not None else ET.parse(path).getroot(); sf=rr.find('.//l:Surface',ns)
    Pt={p.get('id'):list(map(float,p.text.split())) for p in sf.findall('.//l:Pnts/l:P',ns)}; ids=list(Pt); ix={k:j for j,k in enumerate(ids)}
    x=np.array([[Pt[k][1],Pt[k][0],Pt[k][2]] for k in ids])
    tri=Triangulation(x[:,0],x[:,1],[[ix[a] for a in f.text.split()] for f in sf.findall('.//l:Faces/l:F',ns) if f.get('i')!='1'])
    return LinearTriInterpolator(tri,x[:,2])
ITN=tin(None,r); IT2=tin(TOP2); IT1=tin(TOP1)
SPLIT=9155.0
DS=10.0; OFF=np.arange(-30,30.01,1.0)
stas=np.arange(0,math.floor(STA_END/DS)*DS+0.01,DS)
tn=[];tp=[];cun=[]
for st in stas:
    x0,y0,nx,ny=frame(st); X=x0+OFF*nx; Y=y0+OFF*ny  # +off = left
    zt=ITN(X,Y); z2=IT2(X,Y); z1=IT1(X,Y)
    ztop=z2 if st>=SPLIT else np.ma.where(np.ma.getmaskarray(z2),z1,z2)
    zr=ev(RAS,st)
    def q(z): return [(-32768 if np.ma.is_masked(v) else int(round((float(v)-zr)*100))) for v in z]
    tn.append(q(zt)); tp.append(q(ztop))
    # cunetas from TOP: min per side between 3 and 30 m
    row=[]
    for side,mask in (('I',OFF>=3),('D',OFF<=-3)):
        zz=np.ma.masked_array(np.ma.getdata(ztop),mask=np.ma.getmaskarray(ztop)|~mask)
        if zz.count()==0: row.append(None); continue
        k=int(zz.argmin()); valid=np.where(~np.ma.getmaskarray(zz))[0]
        edge = k==valid.min() or k==valid.max()
        row.append(None if edge else round(abs(float(OFF[k])),1))
    cun.append(row)
def b64(a): return base64.b64encode(np.array(a,dtype='<i2').tobytes()).decode()
# PF
pfs=[]
def stoff(E,N):
    d=np.hypot(P[:,0]-E,P[:,1]-N); j=int(d.argmin()); best=None
    for k in (j-1,j):
        if k<0 or k>=len(P)-1: continue
        a,b=P[k],P[k+1]; dx,dy=b[0]-a[0],b[1]-a[1]; L2=dx*dx+dy*dy; t=max(0,min(1,((E-a[0])*dx+(N-a[1])*dy)/L2))
        px,py=a[0]+t*dx,a[1]+t*dy; dd=math.hypot(E-px,N-py); side=1 if dx*(N-a[1])-dy*(E-a[0])>0 else -1
        if best is None or dd<best[0]: best=(dd,a[2]+t*(b[2]-a[2]),side)
    return best
for p,n,e,z,d in csv.reader(open(PFCSV)):
    dd,st,sd=stoff(float(e),float(n)); pfs.append(dict(id=d,E=float(e),N=float(n),Z=float(z),prog=round(st,1),off=round(dd*sd,1)))
# Elements
wb=openpyxl.load_workbook(XLS,data_only=True); els=[]
def prog(v):
    if isinstance(v,str):
        m=re.match(r'(\d+)\+(\d+(?:\.\d+)?)',v.strip()); return int(m.group(1))*1000+float(m.group(2)) if m else None
    return float(v) if isinstance(v,(int,float)) else None
def num(v): return v if isinstance(v,(int,float)) else None
for row in wb['Planilla Alcantarillas'].iter_rows(min_row=3,values_only=True):
    if not isinstance(row[0],(int,float)): continue
    n,tipo,est,et,pg,_,lado,sec,nn,L,H,ji,jd,lon,alfa,ci,ce,des,pc,pp=row
    els.append(dict(k='alc',n=int(n),tipo=tipo,estado=est,etapa=et,prog=prog(pg),lado={'Izq':'I','Der':'D'}.get(lado),sec=sec,cant=nn,L=num(L),H=num(H),ji=num(ji),jd=num(jd),lon=num(lon),ci=num(ci),ce=num(ce),pend=num(pp)))
prot={}
for sh,key in (('Gaviones','gav'),('Colchonetas','col')):
    sec=None
    for row in wb[sh].iter_rows(values_only=True):
        b,c=row[1],row[2]
        if b in ('Protecciones Alcantarillas','Estructuras de Salto'): sec=b; continue
        pg=prog(b)
        if sec and pg is not None and c:
            k=(sec,pg); d=prot.setdefault(k,dict(k='sal' if 'Salto' in sec else 'pro',prog=pg,obra=c))
            if key=='gav': d['gav']=dict(L=num(row[4]),A=num(row[5]),H=num(row[6]),vol=num(row[7]))
            else: d['col']=dict(L=num(row[4]),A=num(row[5]),e=num(row[6]),sup=num(row[7]))
for d in prot.values():
    if d['k']=='sal': d['lado']='D'; m=re.search(r'H=([\d,]+)',d['obra']); d['H']=float(m.group(1).replace(',','.')) if m else None
    els.append(d)
els.sort(key=lambda d:d['prog'])
out=dict(v=1,nombre='RP S-280 · RN8 - La Gilda - San Ambrosio',eje='RS280 - Calzada Principal',
  crs='+proj=tmerc +lat_0=-90 +lon_0=-63 +k=1 +x_0=4500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  E0=4375000,N0=6320000,staIni=round(sta0,3),staFin=round(STA_END,3),
  axis=[[round(a-4375000,2),round(b-6320000,2),round(c,2)] for a,b,c in pts],
  ras=RAS,cunI=CI,cunD=CD,
  grid=dict(ds=DS,s0=0,off0=-30,doff=1,noff=len(OFF),n=len(stas),tn=b64(tn),top=b64(tp),cun=cun,ref='cm sobre rasante en eje; off + = izquierda; -32768 sin dato'),
  pf=pfs,el=els)
json.dump(out,open(OUT,'w'),separators=(',',':'),ensure_ascii=False)
print('ok',len(pts),len(stas),len(pfs),len(els),'sta',sta0,STA_END)
# validation
for st in (5000,15000):
    i=int(st/DS); t=np.frombuffer(base64.b64decode(out['grid']['top']),dtype='<i2').reshape(-1,len(OFF))
    print(st,'top eje-ras cm',t[i][30],'cun offs',cun[i])
