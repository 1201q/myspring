const exploreLabel=['핵심 지표','업종 비교','시기별 탐색','생활 환경'];
function mapLink(text,args){
 const data=Object.entries(args).map(([k,v])=>'data-'+k+'="'+v+'"').join(' ');
 if(embeddedReport)return `<button class="goMap" data-explore ${data}>${text} ↗</button>`;
 const q=new URLSearchParams({explore:'1',dong:regions[place].boundary.code,...args});
 const path=location.protocol==='file:'?'../preview.html':'../index.html';
 return `<a class="goMap" href="${path}?${q}" target="_blank" rel="noopener">${text} ↗</a>`;
}
function exploreSummary(d,i,detail){
 const v=d.values[i],diff=v-avg[i],rank=dist[i].filter(x=>x>v).length+1;
 const unit=['%p','년','%p','개','%p'][i];
 const title=story(d,i).split('<p>')[0];
 const lead=title+`<p>서울 평균 ${fmt(avg[i],i)}보다 <b>${Math.abs(diff).toFixed(1)}${unit} ${diff>0?'높':'낮'}습니다.</b> 서울 ${dist[i].length}개 동 중 ${rank}위입니다.</p>`;
 const facts=`<div class="factsE">${[[0,'영업 점포',d.a+'곳'],[4,'1년 순증감',sign(d.o-d.c)+'곳'],[2,'3년 생존율',fmt(d.values[2],2)]].map(([,name,n])=>`<span>${name}<b>${n}</b></span>`).join('')}</div>`;
 const choices=labels.map((l,k)=>`<button data-metric="${k}" aria-pressed="${i===k}">${['회전율','업력','생존율','밀도','순증률'][k]}</button>`).join('');
 const compare=detailTable(['지표','이 동','서울'],labels.map((name,k)=>[name,fmt(d.values[k],k),fmt(avg[k],k)]));
 const similar=detailData.entries[place].similar.map(({name,v})=>{
   const code=exploreDongs.find(r=>r[1]===name)?.[0];
   return `<details class="peer"><summary>${name}<b>${fmt(v[i],i)} ﹀</b></summary>${detailTable(['지표','이 동','비교 동'],labels.map((l,k)=>[l,fmt(d.values[k],k),fmt(v[k],k)]))}${code?mapLink('지도에서 보기',{dong:code}):''}</details>`;
 }).join('');
 return {lead,body:facts+`<div class="fMetrics">${choices}</div>
 <div class="fDist">${swarm(d,i)}<div class="peek" aria-live="polite">분포점을 선택해 다른 동네와 비교하세요.</div></div>
 ${shops(d,'F')}<section><h4>닮은 동네 <small>${labels[i]} 기준값</small></h4>${similar}</section>`+
 combinedFold('서울과 전체 지표 비교',compare),note:detail.note+' 분포점 하나는 행정동 하나입니다. 밀도는 로그 눈금입니다.'};
}
function bindSwarm(card,i){
 const svg=card.querySelector('.fDist svg');
 const dots=[...svg.querySelectorAll('circle')];
 const me=dots.pop();
 const rows=exploreDongs.filter(r=>r[2][i]!=null).sort((a,b)=>a[2][i]-b[2][i]);
 const current=rows.splice(rows.findIndex(r=>r[0]===regions[place].boundary.code),1)[0];
 const points=[...dots,me].map((dot,j)=>({dot,row:rows[j]||current,x:+dot.getAttribute('cx'),y:+dot.getAttribute('cy')}));
 let active;
 const show=p=>{
   active?.dot.classList.remove('hoverDot');
   active=p;p.dot.classList.add('hoverDot');
   const [code,name,values]=p.row;
   card.querySelector('.peek').innerHTML=`<b>${name} · ${fmt(values[i],i)}</b>${mapLink('지도',{dong:code})}`;
 };
 const pick=e=>{
   const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
   const distance=p=>Math.hypot(p.x-pt.x,p.y-pt.y);
   const near=points.reduce((a,b)=>distance(a)<distance(b)?a:b);
   if(distance(near)<16)show(near);
 };
 svg.onpointermove=e=>{if(e.pointerType==='mouse'&&!svg.dataset.lock)pick(e)};
 svg.onclick=e=>{pick(e);svg.dataset.lock='yes'};
 svg.onpointerleave=()=>delete svg.dataset.lock;
 svg.setAttribute('tabindex','0');
 svg.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();
   const j=points.indexOf(active);
   show(points[Math.max(0,Math.min(points.length-1,j+(e.key==='ArrowLeft'?-1:1)))]);
 };
}
function exploreIndustry(parts,detail){
 const {a,top,changes,survivors,composition}=parts;
 const lead=`<h3><mark>${a.name}</mark> 비중이 높은 동네</h3><p>영업 점포 ${a.n}곳으로 이 동의 <b>${a.share.toFixed(1)}%</b>입니다. 서울 전체 비중은 ${a.ref.toFixed(1)}%입니다.</p>`;
 const panes=[top,changes,survivors].map((list,k)=>{
   const max=Math.max(...list.map(r=>k===0?Math.max(r.share,r.ref):k===1?Math.abs(r.net):100));
   const lines=list.map(r=>{
     const v=[r.share,r.net,r.survival][k];
     const bar=k===1?`<i class="${v>0?'plus':'minus'}" style="width:${50*Math.abs(v)/max}%"></i>`:`<i style="width:${v*100/max}%"></i>${k===0?'<u style="left:'+100*r.ref/max+'%"></u>':''}`;
     const industry=({'노래연습장':'노래연습장업','기타 음식점':'기타 일반음식점'})[r.name]||r.name;
     return `<details class="industry-row ${r===a?'key':''}"><summary><span>${r.name}</span><span class="track">${bar}</span><strong>${k===1?sign(v):v.toFixed(1)+'%'}</strong></summary><div>
     서울 비중 ${r.ref.toFixed(1)}% · 차이 ${sign(+(r.share-r.ref).toFixed(1))}%p<br>
     영업 ${r.n}곳 · 개업 ${r.o}곳 · 폐업 ${r.c}곳<br>평균 업력 ${r.years} · 3년 생존율 ${r.survival==null?'표본 부족':r.survival.toFixed(1)+'%'}
     ${mapLink('지도에서 보기',{industry})}</div></details>`;
   });
   return `<section class="industry-chart type${k}"><div class="guide">${['<i></i> 이 동　│ 서울 비중','최근 12개월 · 감소 / 증가','개업 후 3년 · 표본 10곳 이상'][k]}</div>${lines.slice(0,8).join('')}${lines.length>8?combinedFold('나머지 '+(lines.length-8)+'개 업종',lines.slice(8).join('')):''}</section>`;
 });
 return {lead,legend:a.name+' 비중',height:Math.round(4+Math.min(a.share,20)*.65),body:combinedSwitch(['점포 비중','순증감','생존율'],panes)+`<div class="combinedDetail">${detail.body}</div>`+composition,note:detail.note+' 소진공 상가DB는 독립된 자료입니다.'};
}
let fChart=0;
const fPeriods=[10,12,10];
function fTrend(d,chart=fChart,periods=fPeriods){
 const month=chart===1,n=periods[chart],rows=(month?d.months:d.annual).slice(-n);
 const dates=rows.map((_,j)=>month?(n-j===12?'2025.12':'2026.'+String(12-n+j).padStart(2,'0')):String(2026-n+j));
 return `<div class="fMetrics">${['연간','월간','누적'].map((s,j)=>`<button data-trend="${j}" aria-pressed="${chart===j}">${s}</button>`).join('')}
 <select aria-label="기간">${(month?[6,12]:[5,10]).map(v=>`<option value="${v}" ${v===n?'selected':''}>${v}${month?'개월':'년'}</option>`).join('')}</select></div>
 <div class="guide">${['<i class="open"></i> 개업　<i class="close"></i> 폐업','순증감 · 개업 − 폐업','누적 순증감'][chart]}<span>${dates[0]} – ${dates.at(-1)}</span></div>
 ${changePlot(rows,dates,chart)}<div class="goTime"></div><small>지도 목업의 점과 재생 건수는 예시입니다.</small>`;
}
function bindTrend(card,d){
 const reading=card.id==='G';
 const root=card.querySelector('.changePaper');
 function update(){
   const chart=reading?gChart:fChart;
   root.innerHTML=fTrend(d,chart,reading?gPeriods:fPeriods);
   if(reading) installPeriodMenu(root,update);
   else {
   root.querySelectorAll('[data-trend]').forEach(b=>b.onclick=()=>{fChart=+b.dataset.trend;update()});
   root.querySelector('select').onchange=e=>{fPeriods[fChart]=+e.target.value;update()};
   }
   const buttons=[...root.querySelectorAll('[data-point]')];
   buttons.forEach((b,j)=>{
     const pick=()=>{
       showChangePoint(b);
       const monthly=chart===1, m=monthly?442-(buttons.length-1-j):(2026-buttons.length+j-1990)*12+11;
       root.querySelector('.goTime').innerHTML=mapLink(b.dataset.point.split(' ·')[0]+' 지도에서 보기',{month:m,unit:monthly?1:12});
     };
     b.onclick=b.onfocus=b.onpointerenter=pick;
   });
   buttons.at(-1).click();
 }
 update();
}
function renderExplore(d,tab,i,parts,detail,id='F'){
 let view;
 if(tab==='summary')view=exploreSummary(d,i,detail);
 if(tab==='industry')view=exploreIndustry(parts,detail);
 if(tab==='change'){
   const recent=detailSum(d.annual.slice(-5).flat());
   view={lead:combinedChange(d,detail).lead,body:'<div class="changePaper"></div><div class="combinedDetail">'+detail.body+'</div>',legend:'5년 개폐업',height:4+Math.min(13,recent/40),note:detail.note+' 연도별 자료는 2025년, 월별 자료는 2026년 11월까지입니다.'};
 }
 if(tab==='around'){
   const area=aroundData.areas[place], [title,desc]=parts.leads[0], [work,ages,history,poi,rents]=parts.blocks;
   view={lead:'<h3>'+title+'</h3><p>'+desc+'</p>',legend:'주민 대비 종사자',height:4+Math.min(13,13*area.econ[1]/area.econ[2]),
   body:`<div class="fMetrics jumps">${['인구','시설','부동산'].map((t,j)=>`<button data-jump="${j}">${t}</button>`).join('')}</div>
    <div class="around" data-stop>${work}${ages}${combinedFold('인구 변화 보기',history)}</div>
    <div data-stop><div class="around">${poi}</div><div class="combinedDetail">${detail.railChart}</div></div>
    <div class="around" data-stop>${rents}</div>`,note:detail.note+' 직주 구성은 SGIS 2024, 연령은 주민등록 2026.11 기준입니다.'};
 }
 $('main').insertAdjacentHTML('beforeend',`<div id="${id}" class="variant"><h2><b>${id}</b>${id==="G"?"읽기형":"개선안"}<small>${exploreLabel[['summary','industry','change','around'].indexOf(tab)]}</small></h2><article>
 ${hero(d,tab==='summary'?i:0,tab,view.lead,view.height,view.legend)}
 <div class="paper">${view.body}${combinedFold('ⓘ　자료 안내','<p>'+view.note+'</p><p>SGIS / vuski/admdongkor · CC BY 4.0</p>')}</div></article></div>`);
 const card=$('#'+id);
 if(id==='G')return bindReading(card,d,tab,i);
 if(tab==='industry')bindChartSwitch(card);
 if(tab==='summary')bindSwarm(card,i);
 if(tab==='change')bindTrend(card,d);
 if(tab==='around'){
   bindAround(card);bindCombinedFacilities(card);bindDetail(card);
   const scroller=card.querySelector('article');
   const stops=[...card.querySelectorAll('[data-stop]')];
   const head=card.querySelector('.reportTop');
   const size=new ResizeObserver(()=>card.style.setProperty('--pinned',head.offsetHeight+'px'));
   if(!embeddedReport||mapVariant==='F')size.observe(head);
   const jumps=card.querySelectorAll('[data-jump]');
   jumps.forEach((b,k)=>b.onclick=()=>scroller.scrollTo({top:scroller.scrollTop+stops[k].getBoundingClientRect().top-scroller.getBoundingClientRect().top-card.querySelector('.reportTop').offsetHeight-54,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
   const track=()=>{
     let at=stops.findLastIndex(s=>s.getBoundingClientRect().top-scroller.getBoundingClientRect().top<card.querySelector('.reportTop').offsetHeight+64);
     if(scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2)at=2;
     jumps.forEach((b,k)=>b.setAttribute('aria-pressed',k===Math.max(0,at)));
   };
   scroller.addEventListener('scroll',track);track();
 }
}
