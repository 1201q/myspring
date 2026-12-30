const $ = s => document.querySelector(s);
const {regions,avg,dist} = sample;
const labels = ['회전율','평균 업력','3년 생존율','천 명당 점포','순증률'];
const ends = [['드물게','자주'],['짧게','오래'],['낮게','높게'],['적게','많게'],['감소','증가']];
const fmt = (v,i) => v.toFixed(1)+['%','년','%','개','%'][i];
const sign = n => n>0?'+'+n:String(n);
const icon = p => '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none">'+p+'</svg>';
const sun = icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>');
const moon = icon('<path d="M21 13A9 9 0 1 1 11 3a9 9 0 0 0 10 10Z"/>');
const embeddedReport=document.body.hasAttribute('data-sample');
const requestedVariant=embeddedReport && new URLSearchParams(parent.location.search).get('variant');
let mapVariant=mapEditions.includes(requestedVariant)?requestedVariant:'H-1';
let mapTab=embeddedReport?parent.location.hash:'';
const reportHash=()=>embeddedReport?mapTab:location.hash;
let place=Number(document.body.dataset.sample||0), override=-1, years=10, light=false;
const selected = new Set();
$('#metric').innerHTML = ['자동 선택',...labels].map((t,i)=>`<option value="${i-1}">${t}</option>`).join('');
$('#metric').onchange=e=>{override=+e.target.value;render()};
$('#theme').onclick=()=>{light=!light;document.body.classList.toggle('light',light);theme()};
function theme(){
  $('#theme').innerHTML=light?moon:sun;
  $('#theme').title=light?'어두운 테마로 전환':'밝은 테마로 전환';
  $('#theme').setAttribute('aria-label',$('#theme').title);
}
theme();
function story(d,i){
  const v=d.values[i], rank=dist[i].filter(n=>n>v).length+1;
  const high=v>=avg[i], near=Math.abs(rank/dist[i].length-.5)<.15;
  const headline=[
    near?'서울과 <mark class="mid">비슷한</mark> 회전율':high?'가게가 유난히 <mark>자주 바뀌는</mark> 동네':'가게가 <mark>덜 바뀌는</mark> 동네',
    rank===1?'서울에서 가게가 <mark>가장 오래된</mark> 동네':near?'서울과 <mark class="mid">비슷한</mark> 평균 업력':high?'가게의 평균 업력이 <mark>긴 편</mark>입니다':'가게의 평균 업력이 <mark>짧은 편</mark>입니다',
    '3년 생존율이 <mark>'+(near?'중간인':high?'높은':'낮은')+'</mark> 동네',
    '주민 수에 비해 가게가 <mark>'+(high?'많은':'적은')+'</mark> 동네',
    '1년간 폐업이 개업보다 <mark>'+(d.c-d.o)+'건</mark> 많아요'
  ][i];
  const desc=[
    `가게 100곳당 1년에 <b>약 ${Math.round(v)}건</b>의 개업과 폐업이 있었습니다.`,
    `현재 영업 중인 가게의 평균 업력은 <b>${fmt(v,i)}</b>입니다.`,
    `개업 후 3년을 채운 가게의 비율은 <b>${fmt(v,i)}</b>입니다.`,
    `주민 1,000명당 영업 점포는 <b>${fmt(v,i)}</b>입니다.`,
    `영업 점포 ${d.a}곳 대비 최근 1년 순증률은 <b>${fmt(v,i)}</b>입니다.`
  ][i];
  return `<h3>${headline}</h3><p>${desc} 서울 ${dist[i].length}개 동 중 <b>${rank}위</b>입니다.</p>`;
}
const relief = $('#relief');
relief.onchange = render;

function map(d,i,height){
  // Project the selected boundary and nearby polygons on the same north-up plane.
  const {rings,neighbors}=d.boundary;
  const xs=rings[0].map(p=>p[0]), ys=rings[0].map(p=>p[1]);
  const west=Math.min(...xs), east=Math.max(...xs);
  const south=Math.min(...ys), north=Math.max(...ys);
  const cx=(west+east)/2, cy=(south+north)/2;
  const cos=Math.cos(cy*Math.PI/180);
  const scale=Math.min(118/((east-west)*cos),92/(north-south));
  const project=([lon,lat])=>[
    +(228+(lon-cx)*cos*scale).toFixed(2),
    +(126-(lat-cy)*scale).toFixed(2)
  ];
  const path=polygon=>polygon.map(ring=>'M'+ring.map(project).join('L')+'Z').join('');
  const base=path(rings);
  const rank=dist[i].filter(x=>x<=d.values[i]).length/dist[i].length;
  const h=relief.value==='flat'?0:height??Math.round(3+14*rank);
  // Sweep the entire outline so concave edges remain solid regardless of ring winding.
  const walls=h?Array.from({length:h},(_,z)=>
    `<path transform="translate(0 -${z})" d="${base}"/>`).join(''):'';
  return `<svg aria-hidden="true" class="map" viewBox="0 0 312 224" fill-rule="evenodd">
    <g class="context">${neighbors.map(poly=>`<path d="${path(poly)}"/>`).join('')}</g>
    <g class="walls">${walls}</g>
    <path class="district" transform="translate(0 -${h})" d="${base}"/>
    ${d.boundary.inner?.length?`<path transform="translate(0 -${h})" d="${path(d.boundary.inner)}" stroke="#ffffff70" stroke-width=".55" fill="none"/>`:""}
  </svg>`;
}
function hero(d,i,id,lead,height,legend){
  return `<div class="scenery">${map(d,i,height)}</div><div class="reportTop">
    <div class="head"><span class="icons">${icon('<path d="m15 5-7 7 7 7"/>')}</span>
    <div><small>${d.gu} · 상권 리포트</small><strong>${d.name}</strong></div>
    <span class="icons">${icon('<path d="M9 7H7a5 5 0 1 0 0 10h2m6-10h2a5 5 0 1 1 0 10h-2M8 12h8"/>')}${icon('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/>')}${icon('<path d="m5 5 14 14M5 19 19 5"/>')}</span></div>
    <div class="tabs"><a href="#summary" aria-current="${!lead||id==='summary'}">요약</a><a href="#industry" aria-current="${reportHash()==='#industry'}">업종</a><a href="#change" aria-current="${reportHash()==='#change'}">변화</a><a href="#around" aria-current="${reportHash()==='#around'}">주변</a></div>
    </div><div class="hero"><div class="caption">${relief.value==="flat"?"↑ 북쪽 · 행정동 경계":"높이 = "+(legend??labels[i])}</div>
    ${lead??(id==='C'?timeStory(d):story(d,i))}</div>`;
}
function swarm(d,i,mode=-1){
  const values=dist[i], v=d.values[i], log=i===3;
  const f=x=>log?Math.log1p(x):x;
  const pos=x=>Math.round(68*(f(x)-f(values[0]))/(f(values.at(-1))-f(values[0])));
  const bins=Array(69).fill(0), points=[];
  let own;
  for(const x of values){
    const k=pos(x), pt=[6+k*4,bins[k]++];
    if(x===v&&!own)own=pt;else points.push(pt);
  }
  const height=[136,94,108][mode]??178, base=height-26;
  const gap=[28,7,10][mode]??42;
  const dy=Math.min([3.2,2.35,2.9][mode]??4,(base-gap)/Math.max(...bins)), y=n=>base-n*dy;
  const radius=mode<0?Math.min(1.48,dy*.44):Math.min(mode===1?1.03:1.45,dy*.46);
  const axis=base+5, label=height-4;
  const [x,row]=own, mean=6+4*pos(avg[i]);
  return `<svg class="swarm" viewBox="0 0 284 ${height}" role="img" aria-label="${labels[i]} 분포, ${d.name} ${fmt(v,i)}, 서울 ${fmt(avg[i],i)}">
    <g fill="currentColor" opacity=".35">${points.map(([x,n])=>`<circle cx="${x}" cy="${y(n)}" r="${radius}"/>`).join('')}</g>
    <path d="M0 ${axis}H284 M${mean} ${axis}v5 M${x} ${mode<0?21:Math.max(gap-4,y(row)-[34,16,26][mode])}V${y(row)}" stroke="currentColor" opacity=".65"/>
    <circle cx="${x}" cy="${y(row)}" r="${mode===1?4:5}" fill="#3482f4" stroke="var(--base)"/>
    ${mode<0?`<text class="value" x="${Math.min(232,Math.max(52,x))}" y="14" text-anchor="middle">${d.name} ${fmt(v,i)}</text>`:mode===0?`<text class="value" x="0" y="13">서울 ${dist[i].length}개 동 분포</text>`:""}
    <text y="${label}">${ends[i][0]}</text><text y="${label}" x="${Math.max(75,Math.min(mean,209))}" text-anchor="middle">서울 ${fmt(avg[i],i)}</text><text x="284" y="${label}" text-anchor="end">${ends[i][1]}</text></svg>`;
}
function controls(i){
 return `<div class="metrics" role="group" aria-label="대표 지표">${['회전율','업력','생존율','밀도','순증률'].map((t,k)=>`<button data-metric="${k}" aria-pressed="${k===i}">${t}</button>`).join('')}</div>`;
}
function shops(d,id){
 const max=Math.max(...d.cats.flatMap(x=>x[1]));
 const dots=n=>'<i></i>'.repeat(n);
 return `<section><h4>1년 동안 <i class="close"></i> ${d.c}곳이 닫고 <i class="open"></i> ${d.o}곳이 열었습니다</h4>
 <div class="shops ${id==='A'?'':'numbers'}" style="--step:${Math.min(8,(id==='A'?91:71)/max)}px">
 ${d.cats.map(([name,[o,c]],k)=>`<button data-cat="${id+k}" aria-expanded="${selected.has(id+k)}" aria-label="${name} 폐업 ${c}, 개업 ${o}, 순증 ${sign(o-c)}">
 <b>${name}</b><span class="left"><em>${c}</em>${dots(c)}</span><span class="right">${dots(o)}<em>${o}</em></span></button>
 <div class="detail">폐업 ${c}곳　개업 ${o}곳　순증 ${sign(o-c)}곳</div>`).join('')}</div></section>`;
}
function timeStory(d){
 const data=d.annual.slice(-years), n=data.filter(([o,c])=>o>c).length;
 const [o,c]=data.at(-1);
 const title=n===0?`${years}년 내내 <mark>폐업이 더 많았어요</mark>`:`${years}년 중 <mark>${n}년</mark>은 개업이 많았어요`;
 return `<h3>${title}</h3><p>2025년에는 <b>${o}곳</b>이 열고 <b>${c}곳</b>이 닫았습니다. 폐업보다 개업이 ${Math.abs(o-c)}건 ${o>c?'많':'적'}았습니다.</p>`;
}
function chart(d,annual){
 const data=annual?d.annual.slice(-years):d.months;
 const w=280/data.length, peak=Math.max(...data.flat()), h=annual?76:36;
 const dates=data.map((_,j)=>annual?(2026-years+j)+'년':(j?'26.'+String(j).padStart(2,'0'):'25.12'));
 const bars=data.map(([o,c],j)=>`<g transform="translate(${2+w*(j+.5)} ${h+10})">
 ${[o,c].map((n,k)=>`<rect x="${-w*.28}" y="${k?2:-2-h*n/peak}" width="${w*.56}" height="${h*n/peak}" rx="1.5" fill="var(--${k?'close':'open'})"/>`).join('')}
 <text text-anchor="middle" y="${h+18}">${annual?(years===5?dates[j].slice(0,4):dates[j].slice(2,4)):j%3===0||j===11?dates[j]:''}</text></g>`).join('');
 return `<section class="history"><div class="row"><h4>${annual?'연도별 개업과 폐업':'월별 개업과 폐업'}</h4>${annual?`<div class="period">${[5,10].map(n=>`<button data-years="${n}" aria-pressed="${years===n}">${n}년</button>`).join('')}</div>`:'<small>2025.12 – 2026.11</small>'}</div>
 <div class="bars"><svg viewBox="0 0 284 ${2*h+33}" aria-hidden="true">${bars}</svg>
 <div class="targets">${data.map(([o,c],j)=>`<button aria-label="${dates[j]} 개업 ${o} 폐업 ${c}" data-read="${dates[j]} · 개업 ${o} · 폐업 ${c} · 순증 ${sign(o-c)}"></button>`).join('')}</div></div>
 <div class="read"><i class="open"></i> 개업　<i class="close"></i> 폐업 <span>${annual?(2026-years)+' – 2025':'월별 기록'}</span></div></section>`;
}
function panel(d,i,id){
 const rows=[0,1,2,3,4].filter(k=>k!==i).slice(0,id==='A'?3:4);
 return `<article>${hero(d,i,id)}<div class="paper">
 ${id==='C'?chart(d,true)+'<section><h4>'+d.name+' · '+labels[i]+' 분포</h4>'+controls(i)+swarm(d,i)+'</section>':(id==='B'?controls(i):'')+swarm(d,i)}
 ${shops(d,id)}${id==='B'?chart(d,false):''}
 <section><h4>지금 ${d.a}곳이 영업 중입니다</h4><table><thead><tr><th></th><th>이 동</th><th>서울</th></tr></thead>
 <tbody>${rows.map(k=>`<tr><td>${labels[k]}</td><td>${fmt(d.values[k],k)}</td><td>${fmt(avg[k],k)}</td></tr>`).join('')}</tbody></table></section>
 <details><summary>ⓘ　자료 안내</summary>
 <p>2026.10.01 행정동 경계 · 통계청 SGIS / <a href="https://github.com/vuski/admdongkor">vuski/admdongkor</a> (CC BY 4.0). 서비스의 단순화 경계를 북쪽이 위로 오도록 표시했습니다.</p>
 <p>행정안전부 LOCALDATA · 2026.12.09 기준 인허가 업종입니다. 한시·단기 기록은 제외했습니다. 개폐업은 기준일 직전 12개월입니다.</p>
 <p>회전율은 개업과 폐업의 합, 순증률은 개업에서 폐업을 뺀 값을 현재 영업 점포 수로 나눈 비율입니다. 평균 업력은 영업 중인 점포 기준입니다.</p>
 <p>3년 생존율은 3년간 관찰 가능한 5개년 개업 집단 중 3년을 채운 비율입니다. 밀도는 2026년 11월 주민등록 인구 기준입니다.</p>
 <p>점 하나는 행정동 하나입니다. 서울 기준값은 동별 자료를 합쳐 계산합니다. ${i===3?'밀도는 로그 눈금입니다.':''}입체 지도 높이는 선택 지표의 상대적 위치를 표현합니다.</p>
 ${id==='A'?'':'<p>추이 그래프는 재생 기록을 2026년 10월 행정동 경계에 맞춰 집계했습니다. 완결된 달·연도만 사용해 직전 12개월 합계와 다를 수 있습니다.</p>'}
 </details></div></article>`;
}
// Keep the scroll range stable while the map fades behind the pinned controls.
function syncReportScroll(panel){
 if(panel.closest('.longform'))syncLong(panel);
 const t=Math.min(1,Math.max(0,panel.scrollTop/(panel.closest("#F")?60:72)));
 panel.style.setProperty('--collapse',t*t*(3-2*t));
 if(embeddedReport){
   const backdrop=panel.parentElement.querySelector('.scenery');
   backdrop.style.setProperty('--collapse',t*t*(3-2*t));
   backdrop.style.transform='translateY('+(-72*t)+'px)';
 }
}
document.addEventListener('scroll',e=>{
 if(e.target.matches?.('.variant article'))syncReportScroll(e.target);
},true);
function initReport(panel,offset=0){
 panel.tabIndex=0;
 panel.setAttribute('aria-label',panel.closest('.variant').querySelector('h2').textContent);
 panel.scrollTop=offset;
 syncReportScroll(panel);
}
window.addEventListener("hashchange",render);
let previousView;
function render(){
 const levels=embeddedReport?place>=3:reportHash()==='#levels';
 document.body.classList.toggle('levels',levels);
 const d=regions[place], i=override<0?[0,1,0][place]:override;
 $('#metric').value=override;
 const around=reportHash()==='#around';
 const industry=reportHash()==='#industry';
 const change=reportHash()==='#change';
 const tab=around?'around':industry?'industry':change?'change':'summary';
 const compact=embeddedReport?compactIds.includes(mapVariant):reportHash()==='#compact';
 document.body.classList.toggle('compact',compact);
 const pair=embeddedReport?mapVariant==='I':reportHash()==='#insight';
 const long=levels||compact||pair||(embeddedReport?mapVariant.startsWith('H-'):reportHash()==='#long');
 const view=place+(levels?'levels':compact?'compact':pair?'pair':long?'long':tab);
 const modeChanged=document.body.classList.contains('book')!==long;
 document.body.classList.toggle('book',long);
 document.body.classList.toggle('paired',pair);
 $('.pairLink').href=pair?'#long':'#insight';
 $('.pairLink').textContent=pair?'H 전체':'H-1 ↔ I';
 $('.edition').href=long?'#summary':'#long';
 $('.edition').textContent=long?'← A~G 탭형':'H 긴 리포트 →';
 const offsets=view===previousView?[...document.querySelectorAll('.variant article')].map(el=>el.scrollTop):[];
 previousView=view;
 $('#metric').hidden=!long&&(industry||change||around);
 $('h1 small').textContent=(around?'주변':change?'변화':industry?'업종':'요약')+' 시안 비교';
 if(long)$('h1 small').textContent='긴 리포트 비교';
 $('nav').innerHTML=(long?longNames.map((n,j)=>'H-'+(j+1)):[...'ABCDEFG']).map(id=>'<a href="#'+id+'"></a>').join('');
 $('nav').querySelectorAll('a').forEach((a,j)=>{
   if(long){
     a.textContent='H-'+(j+1)+' '+longNames[j];
     a.onclick=e=>{e.preventDefault();document.getElementById('H-'+(j+1)).scrollIntoView({inline:'center'})};
     return;
   }
   a.textContent=j===6?'G 읽기형':j===5?'F 개선':j===4?'E 추천':j===3?'D '+detailTitles[tab][0]:'ABC'[j]+' '+(around?['직주 구성','주민','시설']:change?['연도별','월별','누적']:industry?['업종 비중','순증감','생존율']:['원안','지표 탐색','시간 흐름'])[j];
   a.onclick=e=>{e.preventDefault();document.getElementById('ABCDEFG'[j]).scrollIntoView({inline:'center'})};
 });
 $('#places').innerHTML=regions.map((r,k)=>`<button data-place="${k}" aria-pressed="${place===k}">${r.name}</button>`).join('');
 const firstLoad=!document.getElementById('E');
 if(levels){
   renderLevels();
 }else if(compact){
   $('h1 small').textContent='분포도 비교';
   $('main').replaceChildren();
   const ids=embeddedReport?[mapVariant]:['I',...compactIds];
   $('nav').innerHTML=ids.map((id,j)=>'<a href="#'+id+'">'+id+' '+(['기준',...compactNames][j])+'</a>').join('');
   $('nav').querySelectorAll('a').forEach((a,j)=>a.onclick=e=>{
     e.preventDefault();
     document.getElementById(ids[j]).scrollIntoView({inline:'center',block:'nearest'});
   });
   ids.forEach(id=>renderInsight(d,i,id));
 }else if(pair){
   $('h1 small').textContent='H-1 · I 비교';
   if(!embeddedReport)renderLong(d,i,true);
   else $('main').replaceChildren();
   renderInsight(d,i);
 }else if(long)renderLong(d,i);
 else {
 let parts;
 if(around)parts=renderAround(d);
 else if(industry)parts=renderIndustry(d);
 else if(change)renderChange(d);
 else $('main').innerHTML=['A','B','C'].map((id,j)=>`<div class="variant" id="${id}"><h2><b>${id}</b>${['원안','지표 탐색','시간 흐름'][j]}<small>${['분포 중심','수치와 월별 기록','연도별 추이'][j]}</small></h2>${panel(d,i,id)}</div>`).join('');
 const detail=renderDetail(d,tab,i);
 renderCombined(d,tab,i,parts,detail);
 if(!embeddedReport||mapVariant==='F')renderExplore(d,tab,i,parts,detail);
 if(!embeddedReport||mapVariant==='G')renderExplore(d,tab,i,parts,detail,'G');
 }
 if(embeddedReport){
   const variant=levels?$('.levelCard'):$('#'+mapVariant);
   $('main').replaceChildren(variant);
   variant.querySelector('article').classList.add('dn-scroll');
   variant.querySelector('.scenery').classList.add('mapBackdrop');
   variant.prepend(variant.querySelector('.scenery'));
   if(!levels)installVariantSwitch(variant);
   const actions=['back','copy','focus','close'];
   const titles=['뒤로','링크 복사','지도에서 보기','닫기'];
   variant.querySelectorAll('.head svg').forEach((svg,j)=>{
     const b=document.createElement('button');
     b.dataset.action=actions[j];
     b.title=titles[j];
     b.setAttribute('aria-label',titles[j]);
     svg.replaceWith(b);
     b.append(svg);
   });
   variant.querySelectorAll('.tabs a').forEach(link=>link.onclick=e=>{
     e.preventDefault();
     mapTab=link.getAttribute('href');
     render();
   });
 }
 if(compact&&!embeddedReport&&!offsets.length)$("main").scrollLeft=$("main").scrollWidth;
 else if(long&&(modeChanged||!offsets.length))$("main").scrollLeft=0;
 else if(!long&&(firstLoad||modeChanged)) $("main").scrollLeft=$("main").scrollWidth;
 document.querySelectorAll('.variant article').forEach((el,j)=>initReport(el,offsets[j]));
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 const {place:p,metric:m,years:y,cat}=b.dataset;
 if(cat){selected.has(cat)?selected.delete(cat):selected.add(cat);b.setAttribute('aria-expanded',selected.has(cat));return}
 if(p!=null){place=+p;selected.clear()}
 else if(m!=null)override=+m;
 else if(y)years=+y;
 else return;
 const parent=b.closest('.variant')?.id, key=b.getAttributeNames().find(x=>x.startsWith('data-'));
 render();
 $(`${parent?'#'+parent+' ':''}[${key}="${b.getAttribute(key)}"]`)?.focus({preventScroll:true});
});
function read(e){
 const b=e.target.closest('[data-read]');
 if(!b)return;
 const legend=b.closest(".history").querySelector(".read");
 if(!legend.dataset.initial)legend.dataset.initial=legend.innerHTML;
 legend.textContent=b.dataset.read;
}
document.addEventListener("pointerout",e=>{
 const b=e.target.closest("[data-read]");
 if(!b||e.pointerType==="touch")return;
 const legend=b.closest(".history").querySelector(".read");
 if(legend.dataset.initial)legend.innerHTML=legend.dataset.initial;
});
for(const type of ['pointerover','focusin','click'])document.addEventListener(type,read);
render();






