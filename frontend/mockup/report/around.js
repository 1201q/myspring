const localNum=n=>n.toLocaleString('ko-KR');
const aroundSum=a=>a.reduce((x,y)=>x+y,0);
function workforce(area,comparison=null){
 const [shops,jobs,pop]=area.econ,ratio=jobs*100/pop;
 const values=comparison?.ratios??aroundData.ratios;
 const mid=(values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
 const center=Math.max(72,Math.min(212,6+4*Math.round(68*Math.log1p(mid)/Math.log1p(values.at(-1)))));
 const scale=v=>Math.round(68*Math.log1p(v)/Math.log1p(values.at(-1)));
 const bins=Array(69).fill(0);
 const dots=values.map(v=>[6+4*scale(v),bins[scale(v)]++,v]);
 const step=Math.min(4,94/Math.max(...bins));
 const [x,n]=dots.find(p=>p[2]===ratio);
 return `<section><h4>주민 100명당 종사자</h4><small>${comparison?.scope??'서울'} ${values.length}개 ${comparison?.unit??'행정동'} · SGIS 2024</small>
 <svg class="swarm" viewBox="0 0 284 154" aria-label="주민 100명당 종사자 ${Math.round(ratio)}명">
 ${dots.map(([a,b])=>`<circle cx="${a}" cy="${130-step*b}" r="${Math.min(1.5,step*.42)}" fill="currentColor" opacity=".48"/>`).join('')}
 <path d="M0 135H284M${x} 24V${130-step*n}M${6+4*scale(mid)} 135v5" stroke="currentColor"/>
 <circle cx="${x}" cy="${130-step*n}" r="5" fill="#3787ff"/>
 <text class="value" x="${Math.max(52,Math.min(232,x))}" y="17" text-anchor="middle">${comparison?.name??"이 동"} ${Math.round(ratio)}명</text>
 <text y="152">적음</text><text y="152" x="${center}" text-anchor="middle">${comparison?.scope??"서울"} 중앙값 ${Math.round(mid)}명</text><text y="152" x="284" text-anchor="end">많음</text></svg>
 <div class="duo">${[pop,jobs].map((v,j)=>`<div>${j?'종사자':'거주인구'}<b>${localNum(v)}명</b><span style="width:${v*100/Math.max(pop,jobs)}%"></span></div>`).join('')}</div>
 <p>사업체 ${localNum(shops)}곳 · 유동인구와는 다릅니다.</p></section>`;
}
function agesChart(area,reference=aroundData.ages,refName='서울',mineName='이 동',extra=null){
 const group=a=>[...a.slice(0,8),aroundSum(a.slice(8))].map(n=>100*n/aroundSum(a));
 const mine=group(area.cur.ages),ref=group(reference),other=extra&&group(extra);
 const top=mine.indexOf(Math.max(...mine));
 const max=Math.max(...mine,...ref);
 return `<section><h4>주민의 연령 분포</h4><small>주민등록 2026.11 · 가로 눈금은 ${refName} 비중</small>
 <div class="ageBars">${mine.map((v,i)=>`<button class="${i===top?'major':''}" data-age="${i===8?'80세 이상':i===0?'0~9세':i*10+'대'} · ${mineName} ${v.toFixed(1)}% · ${refName} ${ref[i].toFixed(1)}%${other?' · 서울 '+other[i].toFixed(1)+'%':''}" aria-pressed="${i===top}"><span style="height:${110*v/max}px"></span><i style="bottom:${22+110*ref[i]/max}px"></i><b>${i===8?'80+':10*i}</b></button>`).join('')}</div>
 <output></output><table><tbody><tr><td>주민등록 인구</td><td>${localNum(area.cur.population)}명</td></tr><tr><td>전체 세대</td><td>${localNum(area.cur.households)}세대</td></tr><tr><td>1인 세대 비중</td><td>${(100*area.cur.householdSizes[0]/area.cur.households).toFixed(1)}%</td></tr></tbody></table></section>`;
}
function populationHistory({pops}){
 const min=Math.min(...pops),max=Math.max(...pops);
 const pts=pops.map((v,j)=>[8+26.8*j,84-66*(v-min)/(max-min)]);
 return `<section><h4>10년 사이 주민 ${localNum(Math.abs(pops.at(-1)-pops[0]))}명 ${pops.at(-1)>pops[0]?'증가':'감소'}</h4><small>2015 – 2025 · 매년 12월 주민등록 기준</small>
 <svg class="swarm" viewBox="0 0 284 115"><polyline points="${pts.join(' ')}" stroke="#3787ff" stroke-width="2" fill="none"/>${pts.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="3" fill="#3787ff"><title>${2015+i}년 ${localNum(pops[i])}명</title></circle>`).join('')}<text y="108">2015 · ${localNum(pops[0])}명</text><text x="284" y="108" text-anchor="end">2025 · ${localNum(pops.at(-1))}명</text></svg></section>`;
}
function facilities(d,area,title='행정동 안의 주요 시설'){
 const ring=d.boundary.rings[0],xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
 const cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
 const cos=Math.cos(cy*Math.PI/180);
 const scale=Math.min(246/(Math.max(...xs)-Math.min(...xs))/cos,154/(Math.max(...ys)-Math.min(...ys)));
 const point=([x,y])=>[142+(x-cx)*scale*cos,92+(cy-y)*scale];
 const names=['지하철역','학교','문화시설','전통시장','종합병원'];
 const list=area.poi.flatMap((group,i)=>group.map(([name,type,p])=>[name+(i===0?'역':''),type,point(p),i]));
 return `<section><h4>${title}</h4><small>목록에서 시설을 선택해 위치를 확인하세요.</small>
 <svg class="poiMap" viewBox="0 0 284 184" aria-label="${d.name} 시설 위치도">
 ${d.boundary.neighbors.map(poly=>`<path d="M${poly[0].map(point).join('L')}Z"/>`).join('')}
 <path class="home" d="M${ring.map(point).join('L')}Z"/><text x="257" y="20">↑ N</text>
 ${list.map(([, ,p,i],j)=>`<circle data-pin="${j}" class="poi${i}" cx="${p[0]}" cy="${p[1]}" r="5"/>`).join('')}</svg>
 <div class="poiKeys">${area.poi.map((g,i)=>g.length?`<span><i class="poi${i}"></i>${names[i]} ${g.length}</span>`:'').join('')}</div>
 ${list.map(([name,type,,i],j)=>`<button class="poiRow" data-item="${j}"><i class="poi${i}"></i><span>${name}</span><small>${type}</small></button>`).join('')}</section>`;
}
function rents(area){
 return `<section><h4>동 경계와 겹치는 조사 상권</h4>${area.rents.length?area.rents.map(([name,...types])=>`<p><b>${name}</b> · 2026년 2분기</p><table><thead><tr><th>상가 유형</th><th>월 임대료/㎡</th><th>공실률</th></tr></thead><tbody>${types.map(([price,v],i)=>price==null&&v==null?'':`<tr><td>${['소규모','중대형','집합'][i]}</td><td>${price==null?'—':localNum(price)+'원'}</td><td>${v==null?'—':v/10+'%'}</td></tr>`).join('')}</tbody></table><small>조사 상권 기준으로 동 전체 평균과 다릅니다.</small>`).join(''):'<p>경계가 겹치는 임대료 조사 상권이 없습니다.</p>'}</section>`;
}
function renderAround(d,partsOnly=false){
 const a=aroundData.areas[place], [shops,jobs,pop]=a.econ;
 const ratio=Math.round(jobs*100/pop), age=a.cur.ages.indexOf(Math.max(...a.cur.ages));
 const leads=[
 [`주민 100명당 <mark>종사자 ${ratio}명</mark>`,`서울 행정동 중앙값은 <b>${Math.round(aroundData.ratios[Math.floor(aroundData.ratios.length/2)])}명</b>입니다. 이 동에는 사업체가 <b>${localNum(shops)}곳</b> 있습니다.`],
 [`주민 중 <mark>${10*age}대</mark>가 가장 많아요`,`주민 ${localNum(a.cur.population)}명 중 <b>${localNum(a.cur.ages[age])}명</b>이 ${age*10}대입니다. 전체의 <b>${(a.cur.ages[age]*100/a.cur.population).toFixed(1)}%</b>입니다.`],
 [`<mark>${a.poi[0].length?a.poi[0][0][0]+'역':a.poi[3][0][0]}</mark>이 있는 동네`,`동 안에 학교가 <b>${a.poi[1].length}곳</b> 있습니다. ${a.poi[2].length?'문화시설은 <b>'+a.poi[2].length+'곳</b>입니다.':'등록된 지하철역은 없습니다.'}`]
 ];
 const blocks=[workforce(a),agesChart(a),populationHistory(a),facilities(d,a),rents(a)];
 if(partsOnly)return {blocks,leads};
 $('main').innerHTML=leads.map(([title,description],j)=>`<div class="variant" id="${'ABC'[j]}"><h2><b>${'ABC'[j]}</b>${['직주 구성','주민 구성','주변 시설'][j]}<small>${['거주인구와 종사자','연령과 인구 변화','교통과 임대 환경'][j]}</small></h2>
 <article>${hero(d,0,'around','<h3>'+title+'</h3><p>'+description+'</p>')}
 <div class="paper around">${[[0,1,2,3,4],[1,2,0,3,4],[3,4,0,1,2]][j].map(k=>blocks[k]).join('')}
 <details><summary>ⓘ　자료 안내</summary><p>직주 구성은 2024년 SGIS 센서스 기준입니다. 점 하나는 동 하나이며 로그 눈금으로 표시합니다. 주민 구성은 주민등록 자료여서 기준 시점과 대상이 다릅니다.</p><p>시설은 프로젝트의 지하철역·학교·문화시설·전통시장·종합병원 좌표 중 동 경계 안에 있는 지점만 표시합니다. 임대료는 한국부동산원 조사 상권 기준입니다.</p><p>SGIS / vuski/admdongkor 경계 (CC BY 4.0) · 입체 높이는 동 전체 회전율 기준입니다.</p></details></div></article></div>`).join('');
 bindAround(document);
 return {blocks,leads};
}
function bindAround(root){
 root.querySelectorAll('.around section').forEach(section=>{
   const buttons=section.querySelectorAll('[data-age],[data-item]');
   const pick=b=>{
     buttons.forEach(btn=>btn.setAttribute('aria-pressed',btn===b));
     if(b.dataset.age)section.querySelector('output').textContent=b.dataset.age;
     else section.querySelectorAll('[data-pin]').forEach(pin=>pin.classList.toggle('chosen',pin.dataset.pin===b.dataset.item));
   };
   buttons.forEach(b=>{b.onclick=()=>pick(b);b.onfocus=()=>pick(b)});
   section.querySelectorAll('[data-pin]').forEach(pin=>pin.onclick=()=>pick(buttons[pin.dataset.pin]));
   if(buttons.length)pick(section.querySelector('.major')||buttons[0]);
 });
}

