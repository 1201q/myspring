from pathlib import Path
import json,sys
sys.path.insert(0,'../../data/sgis-python-dependencies')
import shapely as sh
root=Path('../public/data')
def read(path):return json.loads((root/path).read_text(encoding='utf8'))
def shapes(path):return {f['id']:f for f in read(path+'-20261001.geojson')['features']}
regions=shapes('regions')
gu=shapes('sigungu/seoul')
dong=shapes('dongs/seoul')
targets=['seoul','11110','1111060000']
pop=read('population/seoul-summary.json')['rows']
econ=read('sgis-census/dong-economy-2024.json')['dongs']
def aggregate(rows):
 return [sum(col) for col in zip(*rows)]
def summarize(name,code,rows):
 a,o,c,_,_,n,s,_,_,months,count,_=aggregate(rows)
 return dict(name=name,code=code,a=a,o=o,c=c,values=[100*(o+c)/max(a,1),months/max(count,1)/12,100*s/max(n,1),0,100*(o-c)/max(a,1)])
def flatten(d):return [row for v in d.values() for row in v.values()]
allrows=[]
national=[]
nationAges=[]
nationalIndustry={}
def demographics(summary):
 assert summary['months'][-1]=='2026-11'
 return [t['cur'] for t in summary['rows'].values() if t.get('cur')]
def attach(t,people,eco):
 t['values'][3]=1000*t['a']/people if people else None
 t['ratio']=100*eco[1]/eco[2] if eco and eco[2] else None
 return t
def groupedEcon(keys):
 return aggregate(econ[k] for k in keys if k in econ)

for code,f in regions.items():
 m=read('permit-metrics/'+code+'.json')
 assert m['sourceAsOf']=='2026-12-09'
 rows=flatten(m['dongs'])
 national.append(summarize(f['properties']['name'],code,rows))
 allrows.extend(rows)
 residents=demographics(read('population/'+code+'-summary.json'))
 nationAges.append(aggregate(t['ages'] for t in residents))
 attach(national[-1],sum(t['population'] for t in residents),groupedEcon(m['dongs']))
 for v in m['dongs'].values():
  for k,row in v.items():
   name=m['leaves'][int(k)]['name']
   nationalIndustry[name]=nationalIndustry.get(name,0)+row[0]
m=read('permit-metrics/seoul.json')
def subset(key):return {k:v for k,v in m['dongs'].items() if k.startswith(key)}
def series(shapes):return [summarize(f['properties']['name'],k,flatten(subset(k))) for k,f in shapes.items() if subset(k)]
districts=series(gu)
towns=series(dong)
for t in districts+towns:
 keys=subset(t['code'])
 attach(t,sum(pop[k]['cur']['population'] for k in keys if k in pop),groupedEcon(keys))
rail=read('subway/seoul-ridership.json')
months=[m for m in rail['months'] if '2025-11'<=m<='2026-10']
assert len(months)==12
files=[('schools','students','학생'),('culture-facilities','visitors','연간 이용'),('traditional-markets','stores','점포'),('hospitals','beds','병상')]
sites=[read(f+'.geojson')['features'] for f,_,_ in files]
def transport(g):
 stations=[s for s in rail['stations'] if s.get('coordinates') and g.contains(sh.Point(s['coordinates'])) and all(s['months'].get(m) and s['months'][m][2] for m in months)]
 stations.sort(key=lambda s:-sum(s['months'][months[-1]][:2]))
 series=[[m,round(sum(sum(s['months'][m][:2])/s['months'][m][2] for s in stations))] for m in months]
 points=[[s['label'].split(' · ')[0],s['label'].split(' · ')[-1],s['coordinates']] for s in stations]
 groups=[points]
 for (_,key,title),features in zip(files,sites):
  items=[]
  for f in features:
   if not f['geometry'] or not g.contains(sh.geometry.shape(f['geometry'])):continue
   prop=f['properties']
   n=prop.get(key)
   items.append((n or 0,[prop['name'],title+' '+format(int(n),',')+('곳' if key=='stores' else '개' if key=='beds' else '명') if n else prop.get('grade','시설'),f['geometry']['coordinates']]))
  groups.append([item for _,item in sorted(items,reverse=True)])
 counts=list(map(len,groups))
 return dict(counts=counts,series=series if stations else [],poi=[a[:3] if j<2 else a for a in groups])
def poly(f):
 g=sh.geometry.shape(f['geometry'])
 if g.geom_type=='MultiPolygon':g=max(g.geoms,key=lambda p:p.area)
 return g.simplify(.00006)
def ring(g):return [[round(x,6),round(y,6)] for x,y in g.exterior.coords]
out=[]
for j,(key,features,peers) in enumerate(zip(targets,[regions,gu,dong],[national,districts,towns])):
 group=subset('' if not j else key)
 data=next(x.copy() for x in peers if x['code']==key)
 if j==0:data['name']='서울특별시'
 children=[districts,[t for t in towns if t['code'].startswith('11110')],[]][j]
 inner=gu if j==0 else dong
 g=poly(features[key])
 lines=[ring(poly(inner[t['code']])) for t in children]
 adjacent=[k for k,v in features.items() if k!=key and sh.geometry.shape(v['geometry']).boundary.intersection(sh.geometry.shape(features[key]['geometry']).boundary).length>.0001]
 if j:
  neighbors=[[ring(poly(features[k]))] for k in adjacent]
 else:
  # Show nearby municipal boundaries at the same scale as the Seoul districts.
  west,south,east,north=g.bounds
  frame=sh.box(west-1.25,south-.5,east+.5,north+.5)
  neighbors=[]
  for region in adjacent:
   for feature in shapes('sigungu/'+region).values():
    clipped=sh.geometry.shape(feature['geometry']).intersection(frame).simplify(.0006)
    for part in sh.get_parts(clipped):
     if part.geom_type=='Polygon' and part.area>.00001:
      neighbors.append([ring(part)]+[[[round(x,6),round(y,6)] for x,y in hole.coords] for hole in part.interiors])

 industries={}
 for v in group.values():
  for k,row in v.items():
   name=m['leaves'][int(k)]['name']
   industries[name]=aggregate([industries.get(name,[0]*12),row])
 p=[pop[k]['cur'] for k in group if k in pop]
 data.update(peers=peers,ref=summarize('전국','kr',allrows) if not j else national[0],children=children,
   boundary=dict(rings=[ring(g)],neighbors=neighbors,inner=lines),adjacent=adjacent,
   industries=industries,pop=sum(t['population'] for t in p),homes=sum(t['households'] for t in p),single=sum(t['householdSizes'][0] for t in p),ages=aggregate(t['ages'] for t in p),economy=aggregate(econ[k] for k in group if k in econ))
 data.update(transport(g))
 data['refAges']=aggregate(nationAges) if not j else out[j-1]['ages']
 data['refIndustry']=nationalIndustry if not j else {n:row[0] for n,row in out[0]['industries'].items()}
 print(data['counts'],sum(data['refAges']),len([t for t in peers if t['ratio']]),sum(data['refIndustry'].values()),data['ref']['a'])
 print(key,len(peers),len(children),data['values'],data['a'],data['pop'],data['economy'],len(adjacent))
 out.append(data)
Path('report/levels-data.js').write_text('const levelData='+json.dumps(out,separators=(',',':'),ensure_ascii=False)+';\n',encoding='utf8')
