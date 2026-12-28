const levelNum=n=>n.toLocaleString('ko-KR');
const levelSigned=n=>(n>0?'+':'')+levelNum(n);
const levelUrl=code=>(location.protocol==='file:'?'../preview.html':'../index.html')+'?level='+code;
function levelLink(code,label){
 return embeddedReport?'<button class="levelLinkBtn" data-explore data-level="'+code+'">'+label+'</button>':
 '<a class="levelLinkBtn" target="_blank" rel="noopener" href="'+levelUrl(code)+'">'+label+'</a>';
}
function levelDistribution(d,i,k){
 const rows=d.peers.slice().sort((a,b)=>a.values[i]-b.values[i]);
 const min=rows[0].values[i],max=rows.at(-1).values[i];
 const bins=Array(k===2?69:30).fill(0);
 const bin=v=>Math.round((v-min)/(max-min)*(bins.length-1));
 const x=v=>6+272*bin(v)/(bins.length-1);
 const points=rows.map(r=>({r,n:bins[bin(r.values[i])]++}));
 const dy=Math.min(k===2?2.35:10,55/Math.max(...bins));
 const ref=d.ref.values[i],own=points.find(p=>p.r.code===d.code);
 const dot=({r,n})=>`<circle cx="${x(r.values[i])}" cy="${68-n*dy}" r="${r===own.r?4.5:k===2?Math.min(1.05,dy*.45):3.6}" fill="${r===own.r?'#3588ff':'currentColor'}" opacity="${r===own.r?1:.6}"/>`;
 return `<div class="levelPlot"><svg class="swarm" viewBox="0 0 284 95" tabindex="0" role="img" aria-label="${labels[i]} 분포 · 방향키로 지역 비교">
 <path d="M0 74H284 M${x(ref)} 74v5 M${x(d.values[i])} 8V${68-own.n*dy}" stroke="currentColor" opacity=".55"/>
 ${points.filter(p=>p!==own).map(dot).join('')+dot(own)}
 <text y="92">${ends[i][0]}</text><text x="${Math.min(215,Math.max(68,x(ref)))}" y="92" text-anchor="middle">${k?'서울':'전국'} ${fmt(ref,i)}</text><text x="284" text-anchor="end" y="92">${ends[i][1]}</text></svg>
 <output></output></div>`;
}
function bindLevelPlot(card,d,i){
 const svg=card.querySelector('.levelPlot svg'),out=svg.nextElementSibling;
 const rows=d.peers.filter(r=>r.code!==d.code).sort((a,b)=>a.values[i]-b.values[i]);
 rows.push(d);
 const dots=[...svg.querySelectorAll('circle')];
 let active=-1;
 function show(j){
   dots[active]?.classList.remove('picked');
   active=j;
   out.textContent=j<0?'':rows[j].name+' · '+fmt(rows[j].values[i],i);
   dots[j]?.classList.add('picked');
 }
 svg.onpointermove=svg.onclick=e=>{
   const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
   let best=15,index=-1;
   dots.forEach((dot,j)=>{
     const distance=Math.hypot(p.x-dot.cx.baseVal.value,p.y-dot.cy.baseVal.value);
     if(distance<best){best=distance;index=j}
   });
   show(index);
 };
 svg.onpointerleave=e=>{if(e.pointerType==='mouse')show(-1)};
 svg.onblur=()=>show(-1);
 svg.onkeydown=e=>{
   if(e.key==='Escape')show(-1);
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();
   const order=rows.map((_,j)=>j).sort((a,b)=>rows[a].values[i]-rows[b].values[i]);
   show(order[Math.max(0,Math.min(order.length-1,order.indexOf(active)+(e.key==='ArrowLeft'?-1:1)))]);
 };
}
function levelBody(d,k){
 const {stock,survival,reopen,median,months,annual,life}=levelHistory[k];
 const i=[0,1,0][k], v=d.values[i], ref=d.ref.values[i];
 const rank=d.peers.filter(r=>r.values[i]>v).length+1;
 const scope=['전국 권역','서울 자치구','서울 행정동'][k];
 const gap=(Math.round(v*10)-Math.round(ref*10))/10;
 const num=levelNum;
 const headers=['개업과 폐업이 <mark>전국 평균보다 활발합니다</mark>','서울 평균보다 <mark>'+gap.toFixed(1)+'년</mark> 더 오래 영업합니다','가게 다섯 곳 중 한 곳은 <mark>커피·카페</mark>입니다'];
 const desc=['영업 점포 100곳당 연간 개폐업은 약 '+Math.round(v)+'건입니다.','영업 중인 점포의 평균 업력입니다. 종로구의 3년 생존율은 '+fmt(d.values[2],2)+'입니다.','영업 중인 '+d.a+'곳 중 커피·카페는 '+d.industries['커피·카페'][0]+'곳입니다. 개폐업 빈도도 서울 평균보다 높습니다.'];
 const names=['한눈에 보기'];
 const section=(name,title,desc,body)=>{
   const j=names.push(name)-1;
   return `<div class="chapter"><div class="kicker"><b>0${j}</b>${name}</div><h3>${title}</h3><p>${desc}</p>${body}</div>`;
 };
 const intro=`<div class="iStat"><div>${labels[i]}<strong>${fmt(v,i)}</strong></div><div>${scope} ${d.peers.length}곳 중 ${rank}위<b>평균 대비 ${sign(gap)}${i?'년':'%p'}</b></div></div>
 ${levelDistribution(d,i,k)}<div class="longFacts">${[['영업 점포',d.a],['12개월 개업',d.o],['12개월 폐업',d.c]].map(([n,val])=>'<span>'+n+'<b>'+num(val)+'</b></span>').join('')}</div>
 <small>인허가 · 2026.12.09 기준 · 순증감 ${levelSigned(d.o-d.c)}곳</small>`;
 let body='';
 if(d.children.length){
   const sorted=d.children.slice().sort((a,b)=>b.a-a.a);
   const total=sorted.slice(0,3).reduce((n,t)=>n+t.a,0);
   const inc=sorted.filter(t=>t.o>t.c).length,dec=sorted.filter(t=>t.o<t.c).length;
   const type=k?'행정동':'자치구';
   const row=t=>`<div class="childRow"><span>${t.name}</span><b>${num(t.a)}</b><span>${(100*t.a/d.a).toFixed(1)}%</span><b class="${t.o>=t.c?'gainText':'lossText'}">${levelSigned(t.o-t.c)}</b></div>`;
   const next=levelData[k+1];
   body+=section(type+'별 특징','상위 3개 '+type+'에<br>점포의 <mark>'+(100*total/d.a).toFixed(1)+'%</mark>가 모여 있습니다',
   sorted.slice(0,3).map(t=>t.name).join(' · ')+'의 영업 점포를 합하면 '+num(total)+'곳입니다.',
   `<div class="levelBand">${sorted.slice(0,3).map(t=>'<i style="width:'+100*t.a/d.a+'%"></i>').join('')}</div>
   <div class="childRow"><span>${type}</span><span>영업</span><span>비중</span><span>순증감</span></div>
   ${sorted.slice(0,5).map(row).join('')}${combinedFold('나머지 '+(sorted.length-5)+'곳 보기',sorted.slice(5).map(row).join(''))}
   <h4>최근 12개월 · ${sorted.length}개 ${type}</h4>
   <div class="levelBand flow"><i style="width:${100*inc/sorted.length}%"></i><i style="width:${100*dec/sorted.length}%"></i></div>
   <div class="row"><span class="gainText">증가 ${inc}</span><span class="lossText">감소 ${dec}</span><span>변동 없음 ${sorted.length-inc-dec}</span></div>
   ${levelLink(next.code,next.name+' 리포트 보기　→')}`);
 }
 const [o,c]=totals(months),change=stock.at(-1)-stock.at(-2);
 body+=section('상권 변화','1년 전보다 <mark>'+num(Math.abs(change))+'곳</mark> '+(change>0?'늘었습니다':'줄었습니다'),
 '2025.12 – 2026.11 개업 '+num(o)+'곳 · 폐업 '+num(c)+'곳. 완결된 달을 사용해 상단과 기준일이 다릅니다.',
 '<h4>영업 점포 추이</h4><small>매년 11월 말 · 1990년 이후 개업 기록</small>' +levelTrend(stock)+
 `<p class="iCaption">${2016+stock.indexOf(Math.max(...stock))}년 최고 ${num(Math.max(...stock))}곳 · 2026년 11월 ${num(stock[10])}곳</p>
 <div class="iYears">${[1,3,5].map(n=>'<span>'+n+'년 전 대비<b>'+levelSigned(stock[10]-stock[10-n])+'곳</b></span>').join('')}</div>`+
 chart({months},false)+combinedFold('연도별 개폐업 보기','<div class="changePaper"><small>2016 – 2025 · 개업 / 폐업</small>'+changePlot(annual,annual.map((_,j)=>String(2016+j)),0)+'</div>'));
 const industry=levelIndustry(d,k);
 body+=section('업종 구성','가장 많은 업종은 <mark>'+industry.top.name+'</mark>',num(industry.top.n)+'곳이 영업 중입니다. 전체 점포의 '+industry.top.share.toFixed(1)+'%입니다.',industry.body);
 body+=section('상권 안정성','5년을 채운 가게는 <mark>'+(100*survival[5]/survival[0]).toFixed(1)+'%</mark>',
 '2017.01 – 2021.11에 개업한 '+num(survival[0])+'곳 중 '+num(survival[5])+'곳이 5년 이상 영업했습니다.',
 '<h4>같은 개업 집단의 생존율</h4>'+insightLine(survival,true,true)+'<p class="iCaption">아래 3년 생존율은 관찰 가능한 최근 5개년 개업 집단 기준입니다. '+d.name+' '+fmt(d.values[2],2)+' · '+(k?'서울':'전국')+' '+fmt(d.ref.values[2],2)+'</p>'+industry.survival+
 combinedFold('영업 중인 가게와 폐업한 가게의 업력','<div class="combinedDetail">'+lifeDetail(d,life).body+'</div>'));
 body+=section('같은 주소의 변화','후속 개업까지 중앙값 <mark>'+median+'일</mark>',
 '2021.12 – 2025.11 폐업 '+num(detailSum(reopen))+'건 중 '+num(reopen[0]+reopen[1])+'건은 같은 주소에서 365일 안에 새 개업 기록이 확인됐습니다.',
 insightRows(reopen.map((n,j)=>[['같은 업종군','다른 업종군','후속 미확인'][j],num(n)+'건',n/detailSum(reopen)]))+'<small>층 또는 호수가 적힌 주소 기준입니다. 후속 미확인이 공실을 뜻하지 않습니다.</small>');
 const [firms,workers,pop]=d.economy;
 body+=section('인구와 생활 환경','주민 100명당<br><mark>종사자 '+Math.round(100*workers/pop)+'명</mark>',
 'SGIS 2024년 기준 거주 인구 '+num(pop)+'명, 종사자 '+num(workers)+'명입니다. 유동인구와는 다릅니다.',
 levelCommunity(d,k));
 body+=levelComparison(d,k,i,section);
 const tools='<div class="longTools"><span class="currentChapter"></span><details class="iMenu"><summary>목차 ☰</summary><div>'+names.map((n,j)=>'<button data-section="'+j+'">0'+j+'　'+n+'</button>').join('')+'</div></details></div><div class="progress"></div>';
 const path=levelData.map((t,j)=>j===k?'<strong>'+t.name+'</strong>':levelLink(t.code,t.name)).join('<span>›</span>');
 const lead='<h3>'+headers[k]+'</h3><p>'+desc[k]+'</p>';
 const h=3+Math.round(14*(d.peers.length-rank+1)/d.peers.length);
 const head=hero({...d,gu:['대한민국','서울특별시','종로구'][k]},i,'J-2',lead,h).replace(/<div class="tabs">.*?<\/div>/,tools);
 const notes=combinedFold('자료와 산정 기준','<p>LOCALDATA 2026.12.09 · 행정동 배정 자료만 합산하고 한시·단기 기록은 제외했습니다. 전국은 전남광주 통합 기준 16개 권역입니다. 회전율은 개폐업 합계, 순증률은 개폐업 차이를 영업 점포 수로 나눈 값입니다. 순위는 높은 값부터 계산합니다.</p><p>추이와 생존 곡선은 1990년 이후 개업한 서울 재생 자료를 월 단위로 집계했습니다. 같은 주소는 원본 15개 업종군에서 공백을 제외한 도로명주소 일치 기준입니다. 단기 포함, 당일 취소 제외로 동일 점포를 보장하지 않습니다.</p><p>닮은 지역은 회전율·평균 업력·3년 생존율·주민 천 명당 점포·순증률의 순위 차이를 합산했습니다. 종사자 분포는 SGIS 자료가 있는 지역만 비교합니다. 시설마다 기준일이 다릅니다. 교통카드 승하차는 역·노선별 일평균 합계입니다. 지하철 위치 © OpenStreetMap 기여자 (ODbL). 지도 목업의 개별 점과 재생 수치는 예시입니다. 폐업 집단의 업력 분포는 신규 점포의 폐업 확률이 아닙니다. 주민등록 2026.11 · SGIS 2024 · 행정 경계 SGIS / vuski/admdongkor CC BY 4.0</p>');
 return {names,i,html:`<div class="variant longform insight levelCard" id="L${k}"><h2><b>0${k+1}</b>${d.name}<small>${['시도','시군구','행정동'][k]}</small></h2><article>${head}<div class="paper">${intro}<div class="levelPath">${path}</div>${body}${notes}<button class="toTop">↑　맨 위로</button></div></article></div>`};
}
function levelTrend(stock){
 const min=Math.min(...stock),max=Math.max(...stock);
 const points=stock.map((n,j)=>[28*j,32+80*(max-n)/(max-min||1)]);
 return `<svg class="iLine" viewBox="0 0 280 150" style="overflow:visible" role="img" aria-label="${stock.join(', ')}">
 ${[32,72,112].map(y=>'<path d="M0 '+y+'H280" stroke="var(--line)"/>').join('')}
 <polygon points="0,123 ${points.join(' ')} 280,123" fill="var(--blue)" opacity=".1"/>
 <polyline points="${points.join(' ')}" stroke="var(--blue)" stroke-width="2.5" fill="none"/>
 ${points.map(([x,y],j)=>`<g text-anchor="${j===0?'start':j===10?'end':'middle'}"><circle cx="${x}" cy="${y}" r="${j%5?2:4}" fill="var(--focus)"/>${j%5?'':'<text x="'+x+'" y="'+(y-12)+'">'+levelNum(stock[j])+'</text>'}${j%2?'':'<text class="axis" x="'+x+'" y="145">'+(2016+j)+'</text>'}</g>`).join('')}</svg>`;
}
function renderLevels(){
 $('h1 small').textContent='J-2 · 지역 단계 비교';
 $('#metric').hidden=true;
 $('nav').innerHTML=levelData.map((d,k)=>'<a href="#L'+k+'">'+d.name+'</a>').join('');
 $('nav').querySelectorAll('a').forEach((a,j)=>a.onclick=e=>{e.preventDefault();$('#L'+j).scrollIntoView({inline:'center',block:'nearest'})});
 $('main').replaceChildren();
 levelData.forEach((d,k)=>{
   if(embeddedReport&&k!==place-3)return;
   const {html,names,i}=levelBody(d,k);
   $('main').insertAdjacentHTML('beforeend',html);
   const card=$('#L'+k);
   card.querySelector('article').levelNames=names;
   bindLong(card,i);
   bindLevelPlot(card,d,i);
   bindAround(card);
   bindDetail(card);
 });
}
function levelIndustry(d,k){
 const refName=k?'서울':'전국';
 const rows=Object.fromEntries(Object.entries(d.industries).map(([name,a])=>[name,[a[0],a[1],a[2],a[5],a[6],a[9],a[10]]]));
 const {charts,top}=renderIndustry(d,true,{rows,city:d.refIndustry,total:d.ref.a,refName,name:d.name});
 const special=top.filter(t=>t.n>=10&&t.ref>0&&!t.name.startsWith('기타')).map(t=>({...t,lq:t.share/t.ref})).sort((a,b)=>b.lq-a.lq);
 const max=Math.max(1,special[0].lq);
 const body=`<h4>${refName} 대비 업종 비중</h4>
 <small>영업 10곳 이상 · 기타 제외 · 세로선은 ${refName} 1배</small>
 <div class="iSpecial" style="--ref:${100/max}%">${insightRows(special.slice(0,5).map(t=>[t.name,t.lq.toFixed(1)+'배',t.lq/max]))}</div>
 ${charts[1]}${combinedFold('전체 업종 비중과 개폐업',charts[0]+detailTable(['업종','개업','폐업','순증감'],Object.entries(d.industries).map(([name,[,o,c]])=>[name,levelNum(o),levelNum(c),levelSigned(o-c)])))}`;
 return {body,survival:charts[2],top:top[0]};
}
function levelCommunity(d,k){
 const scope=k?'서울':'전국';
 const ratios=d.peers.map(t=>t.ratio).filter(n=>n!=null).sort((a,b)=>a-b);
 const work=workforce({econ:d.economy},{ratios,scope,unit:['권역','자치구','행정동'][k],name:d.name});
 const cur={ages:d.ages,population:d.pop,households:d.homes,householdSizes:[d.single]};
 const age=agesChart({cur},d.refAges,['전국','서울','종로구'][k],d.name,k===2?levelData[0].ages:null);
 const top=d.ages.slice(0,8).concat(detailSum(d.ages.slice(8)));
 const j=top.indexOf(Math.max(...top));
 const other=j===8?detailSum(d.refAges.slice(8)):d.refAges[j];
 const gap=+(100*(top[j]/d.pop-other/detailSum(d.refAges))).toFixed(1);
 const caption=`<p class="iCaption">${j===8?'80세 이상':j===0?'0~9세':10*j+'대'} 비중이 가장 높습니다. ${['전국','서울','종로구'][k]} 대비 ${sign(gap)}%p</p>`;
 const railName=k===2?d.poi[0][0].slice(0,2).join(" · "):d.name+' · 역·노선 '+d.counts[0]+'개 합산';
 const rail=scaleDetail(d,{facilities:[[],[],[],[]],rail:{series:d.series,name:railName}}).railChart;
 const counts=['역·노선','학교','문화시설','전통시장','종합병원'].map((t,j)=>t+' '+levelNum(d.counts[j])).join(' · ');
 const poi=facilities(d,{poi:d.poi},k===2?'행정동 안의 주요 시설':'유형별 대표 시설 위치');
 return `<div class="around">${work}${age}${caption}</div>
 <div class="combinedDetail">${rail}<small>12개월 자료가 있는 역·노선 기준 · 방문자 수와 다릅니다.</small></div>
 ${combinedFold('주요 시설과 위치 보기','<p>'+counts+'</p>'+(k<2?'<small>지도에는 유형별 최대 3곳을 표시합니다.</small>':'')+'<div class="around">'+poi+'</div>')}`;
}
function levelComparison(d,k,i,section){
 const rows=d.peers.filter(t=>t.values.every(Number.isFinite));
 const ranks=labels.map((_,j)=>rows.map(t=>t.values[j]).sort((a,b)=>b-a));
 const rank=(t,j)=>ranks[j].indexOf(t.values[j]);
 const distance=t=>labels.reduce((sum,_,j)=>sum+Math.abs(rank(t,j)-rank(d,j)),0);
 const similar=rows.filter(t=>t.code!==d.code).sort((a,b)=>distance(a)-distance(b)).slice(0,3);
 const adjacent=rows.filter(t=>d.adjacent.includes(t.code));
 const list=items=>items.map(t=>{
   const diff=(Math.round(t.values[i]*10)-Math.round(d.values[i]*10))/10;
   return `<div class="iPeer">${k?levelLink(t.code,t.name+' ↗'):'<span>'+t.name+'</span>'}<b>${fmt(t.values[i],i)}</b><span>${sign(diff)}${i?'년':'%p'}</span></div>`;
 }).join('');
 const table=items=>items.map(t=>'<h4>'+t.name+'</h4>'+detailTable(['지표',d.name,t.name],labels.map((l,j)=>[l,fmt(d.values[j],j),fmt(t.values[j],j)]))).join('');
 return section('지역 비교','상권 지표가 닮은 곳은<br><mark>'+similar[0].name+'</mark>',
  '같은 단계에서 다섯 지표의 순위를 비교했습니다. 아래 차이는 '+d.name+'의 '+labels[i]+' '+fmt(d.values[i],i)+' 기준입니다.',
  list(similar)+combinedFold('닮은 지역과 다섯 지표 비교',table(similar))+'<h4>경계를 맞댄 지역</h4>'+list(adjacent)+combinedFold('인접 지역과 다섯 지표 비교',table(adjacent)));
}
