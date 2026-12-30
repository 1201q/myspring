from pathlib import Path
import sys,json,subprocess,csv,re,collections,statistics
sys.path.insert(0,'../../data/sgis-python-dependencies')
import numpy as np, shapely as sh
def load(p):return json.loads(Path(p).read_text(encoding='utf-8-sig'))
codes=['seoul','11110','1111060000']
geo={v['id']:sh.geometry.shape(v['geometry']) for v in load('../public/data/dongs/seoul-20261001.geojson')['features']}
for filename in ['regions','sigungu/seoul']:
 for f in load('../public/data/'+filename+'-20261001.geojson')['features']:
  if f['id'] in ['seoul','11110']:geo[f['id']]=sh.geometry.shape(f['geometry'])
events=np.fromfile('../../data/playback/national/seoul/events-2223dd542a6ff820.bin',dtype='f4,f4,i2,u1,u1,u4')
events=events[events['f3']<2]
rows={}
for f in Path('../../data/snapshots/2026-12-09').glob('*.csv'):
 with f.open(encoding='cp949',errors='replace',newline='') as stream:
  reader=csv.reader(stream)
  keys=next(reader)
  cols=[keys.index(k) for k in ['도로명주소','관리번호','인허가일자','폐업일자','좌표정보(X)','좌표정보(Y)']]
  for row in reader:
   if len(row)<=max(cols) or not re.match('서울(특별시)? ',row[cols[0]]):continue
   addr,id,start,end,x,y=[row[i].strip() for i in cols]
   if not id or not x or not y or not start or (end and end<=start):continue
   rows[id]=(x,y,re.sub(r'\s','',addr),start,end,f.stem)
data=list(rows.values())
jar=next((Path.home()/'.gradle/caches/modules-2/files-2.1/org.locationtech.proj4j/proj4j').rglob('proj4j-1.4.3.jar'))
xy=subprocess.check_output(['java','-cp',str(jar),'Coordinates.java'],input=''.join(x+' '+y+'\n' for x,y,*_ in data),text=True)
x,y=np.fromstring(xy,sep=' ').reshape(-1,2).T
out=[]
for code in codes:
 g=geo[code]
 sh.prepare(g)
 adj=[k for k,v in geo.items() if k!=code and g.boundary.intersection(v.boundary).length>.0001]
 e=events[sh.contains_xy(g,events['f0'],events['f1'])]
 shops={int(id):[int(m),999] for _,_,m,k,_,id in e if k==0}
 for _,_,m,k,_,id in e:
  if k==1 and id in shops: shops[id][1]=int(m)
 stock=[sum(a<=m<b for a,b in shops.values()) for m in range(322,443,12)]
 cohort=[b-a for a,b in shops.values() if 324<=a<=382]
 survival=[sum(v>=n*12 for v in cohort) for n in range(6)]
 groups=collections.defaultdict(list)
 for idx in np.where(sh.contains_xy(g,x,y))[0]:
  _,_,addr,a,b,t=data[idx]
  if re.search('[0-9](층|호)',addr.split('(')[0]):groups[addr].append((a,b,t))
 counts=[0,0,0];days=[]
 from datetime import date
 for group in groups.values():
  for a,b,t in group:
   if not '2021-12-01'<=b<'2025-12-01':continue
   later=sorted((date.fromisoformat(c)-date.fromisoformat(b),u) for c,_,u in group if c>b)
   if later and later[0][0].days<=365:
    days.append(later[0][0].days)
    counts[int(later[0][1]!=t)]+=1
   else:counts[2]+=1
 annual=[[int(((e['f2']//12==year)&(e['f3']==kind)).sum()) for kind in (0,1)] for year in range(26,36)]
 def hist(values):return np.histogram(values,[0,12,36,60,120,240,1000])[0].tolist()
 closed=[b-a for a,b in shops.values() if 383<=b<=442]
 life=dict(active=hist([442-a for a,b in shops.values() if a<=442<b]),closed=hist(closed),median=int(statistics.median(closed)))
 out.append(dict(annual=annual,life=life,adj=[k for k in adj if len(k)==len(code)],months=[[int(((e['f2']==m)&(e['f3']==kind)).sum()) for kind in (0,1)] for m in range(431,443)],stock=stock,survival=survival,reopen=counts,median=round(statistics.median(days)) if days else None))
print(out)
Path('report/levels-history.js').write_text('const levelHistory='+json.dumps(out)+';\n',encoding='utf8')
