const detailTitles={
 summary:['닮은 동네','서울 안에서 비교'],industry:['업종 변화','2021.11 – 2026.11'],
 change:['영업 기간','2026.11 기준'],around:['시설 규모','승하차와 생활시설']
};
const detailSum=a=>a.reduce((x,y)=>x+y,0);
const detailNum=v=>v.toLocaleString('ko-KR');
const detailTable=(heads,rows)=>`<table><thead><tr>${heads.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')}</tbody></table>`;

function similarDetail(d,r,i){
 const rows=r.similar;
 const compare=j=>detailTable(['지표','이 동',rows[j].name.split(' ').at(-1)],
 labels.map((label,k)=>[label,fmt(d.values[k],k),fmt(rows[j].v[k],k)]));
 return {
 title:`<mark>${rows[0].name}</mark>과 닮았어요`,
 intro:'서울에서 회전율과 업력 등 <b>다섯 지표</b>의 상대적 위치가 가장 비슷한 동입니다.',
 body:`<section><h4>비슷한 동네 세 곳</h4><small>동네를 선택해 같은 지표를 비교하세요.</small>
 <div class="matches">${rows.map((row,j)=>`<button data-match="${j}" aria-pressed="${j===0}"><span>0${j+1}</span>${row.name}<b>›</b></button>`).join('')}</div></section>
 ${rows.map((row,j)=>`<section data-comparison="${j}" ${j?'hidden':''}><h4>${labels[i]} 비교</h4>
 ${[d.values[i],row.v[i]].map((v,k)=>`<div class="pair"><span>${k?row.name.split(' ').at(-1):d.name}</span><b>${fmt(v,i)}</b></div><div class="meter"><i style="width:${100*Math.abs(v)/Math.max(Math.abs(d.values[i]),Math.abs(row.v[i]),.1)}%;background:${k?'var(--soft)':'#3887ff'}"></i></div>`).join('')}
 ${compare(j)}</section>`).join('')}`,
 note:`서울 ${detailData.size}개 동에서 회전율·평균 업력·3년 생존율·천 명당 점포·순증률의 순위 차이를 같은 가중치로 합산했습니다. 본인 제외, 3년 관찰 대상 10곳 이상 기준입니다. 인허가 2026.12.09, 주민등록 2026.11 기준입니다. 막대는 절댓값입니다.`
 };
}
const playbackNote='서울 LOCALDATA 재생 자료 중 1990년 1월 이후 개업 기록이 있고 한시·단기 표시가 없는 점포 기준입니다. 월말까지 폐업 기록이 없는 점포를 집계해 요약의 영업 점포 수와 다릅니다.';
function mixDetail(d,r){
 const list=Object.entries(r.mix).map(([name,[past,now]])=>({name,past,now,diff:now-past})).sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff));
 const first=list[0], peak=Math.max(...list.flatMap(x=>[x.past,x.now]));
 const line=x=>`<div class="shift"><span>${x.name}</span><div><u style="left:${100*Math.min(x.past,x.now)/peak}%;width:${100*Math.abs(x.diff)/peak}%"></u><i style="left:${100*x.past/peak}%"></i><i style="left:${100*x.now/peak}%"></i></div><b>${sign(x.diff)}</b></div>`;
 const totals=['past','now'].map(k=>detailSum(list.map(x=>x[k])));
 return {
 title:`<mark>${first.name}</mark> ${Math.abs(first.diff)}곳 ${first.diff>0?'증가':'감소'}`,
 intro:`5년 사이 <b>${first.past}곳</b>에서 <b>${first.now}곳</b>으로 바뀌었습니다. 점포 수 변화가 가장 큰 업종입니다.`,
 body:`<section><h4>5년 전과 지금</h4><small>○ 2021년 11월　<span class="sky">● 2026년 11월</span>　· 단위 곳</small>
 ${list.slice(0,8).map(line).join('')}</section>
 <section><h4>업종별 구성비 변화</h4><small>비교 대상 ${totals[0]}곳 → ${totals[1]}곳</small>
 ${detailTable(['업종','2021','2026'],list.slice(0,6).map(x=>[x.name,(100*x.past/totals[0]).toFixed(1)+'%',(100*x.now/totals[1]).toFixed(1)+'%']))}</section>
 <details><summary>전체 업종별 점포 수</summary>${detailTable(['업종','2021','2026','차이'],list.map(x=>[x.name,x.past,x.now,sign(x.diff)]))}</details>`,
 note:playbackNote
 };
}
function lifeDetail(d,r){
 const bins=['1년 미만','1~3년','3~5년','5~10년','10~20년','20년 이상'];
 const hist=(arr,color)=>arr.map((n,i)=>`<div class="life"><span>${bins[i]}</span><div class="meter"><i style="width:${100*n/detailSum(arr)}%;background:${color}"></i></div><b>${n}곳</b></div>`).join('');
 const young=Math.round(100*(r.active[0]+r.active[1])/detailSum(r.active));
 return {
 title:`개업 3년 미만이 <mark>${young}%</mark>예요`,
 intro:`폐업 기록이 없는 ${detailSum(r.active)}곳 중 <b>${r.active[0]+r.active[1]}곳</b>이 최근 3년 사이 문을 열었습니다.`,
 body:`<section><h4>지금까지 얼마나 영업했을까?</h4><small>폐업 기록 없음 · ${detailSum(r.active)}곳 · 2026.11</small>${hist(r.active,'#3987fa')}</section>
 <section><h4>폐업 전 영업 기간은?</h4><small>2021.12 – 2026.11 폐업 · ${detailSum(r.closed)}곳</small>
 <div class="duration">중앙값 <strong>${Math.floor(r.median/12)}년 ${r.median%12}개월</strong></div>
 ${hist(r.closed,'var(--close)')}<p>폐업한 점포 중 <b>${(100*r.closed[0]/detailSum(r.closed)).toFixed(1)}%</b>가 1년을 채우지 못했습니다.</p></section>`,
 note:playbackNote+' 영업 기간은 월 단위 차이이며 각 구간의 상한을 제외합니다. 막대는 각 집단 내 비중입니다. 폐업 집단의 분포는 신규 점포의 폐업 확률과 다릅니다.'
 };
}
function scaleDetail(d,r){
 const rail=r.rail, students=detailSum(r.facilities[0].map(x=>x[1]));
 const avg=([,a,b,n])=>n==null?a:Math.round((a+b)/n);
 const latest=rail?.series.at(-1);
 const chart=rail?rail.series.map((row,j)=>`<button aria-pressed="${j===rail.series.length-1}" data-station="${row[0].replace('-','.')} · 하루 평균 ${detailNum(avg(row))}명" aria-label="${row[0]} ${avg(row)}명"><i style="height:${100*avg(row)/Math.max(...rail.series.map(avg))}%"></i></button>`).join(''):'';
 const railChart=(rail?`<section><h4>${rail.name}</h4><small>월별 일평균 승하차 · 2025.11 – 2026.10</small><div class="railBars">${chart}</div><div class="row"><small>11월</small><small>2월</small><small>6월</small><small>10월</small></div><output>${latest[0].replace('-','.')} · 하루 평균 ${detailNum(avg(latest))}명</output></section>`:'');
 return {
 title:rail?`하루 승하차 <mark>${detailNum(avg(latest))}명</mark>`:`학교에 다니는 학생 <mark>${detailNum(students)}명</mark>`,
 intro:rail?`${rail.name.split(' ·')[0]}역의 2026년 10월 일평균입니다. 승차와 하차를 합산한 수치입니다.`:'동 안에 초등학교와 전통시장이 있습니다. 경계 안에 지하철역은 없습니다.',
 railChart,body:railChart+
 r.facilities.map((group,k)=>group.length?`<section><h4>${['학교 · 학생 수','문화시설 · 연간 이용객','전통시장 · 점포 수','종합병원 · 병상 수'][k]}</h4>
 ${group.map(([name,n])=>`<div class="pair"><span>${name}</span><b>${detailNum(n)}${['명','명','곳','개'][k]}</b></div><div class="meter"><i style="width:${n*100/Math.max(...group.map(x=>x[1]))}%"></i></div>`).join('')}</section>`:'').join(''),
 note:'동 경계 안의 시설 좌표와 프로젝트 시설별 공개 자료를 이용했습니다. 시설마다 기준 시점이 다릅니다. 역 승하차는 수도권 교통카드 자료의 월 합계를 집계 일수로 나눴으며 동 방문자 수와 다릅니다.'
 };
}
function renderDetail(d,tab,i){
 const r=detailData.entries[place], view={summary:similarDetail,industry:mixDetail,change:lifeDetail,around:scaleDetail}[tab](d,r,i);
 const [title,sub]=detailTitles[tab];
 $('main').insertAdjacentHTML('beforeend',`<div class="variant" id="D"><h2><b>D</b>${title}<small>${sub}</small></h2><article>
 ${hero(d,tab==='summary'?i:0,tab,'<h3>'+view.title+'</h3><p>'+view.intro+'</p>')}
 <div class="paper">${view.body}<details><summary>ⓘ　자료 안내</summary><p>${view.note}</p><p>행정동 경계 · SGIS / vuski/admdongkor (CC BY 4.0)</p></details></div></article></div>`);
 bindDetail($('#D'));
 return view;
}
function bindDetail(card){
 card.querySelectorAll('[data-match]').forEach(b=>b.onclick=()=>{
   card.querySelectorAll('[data-match]').forEach(el=>el.setAttribute('aria-pressed',el===b));
   card.querySelectorAll('[data-comparison]').forEach(el=>el.hidden=el.dataset.comparison!==b.dataset.match);
 });
 card.querySelectorAll('[data-station]').forEach(b=>{
   b.onclick=b.onfocus=b.onpointerenter=()=>{
     card.querySelectorAll('[data-station]').forEach(el=>el.setAttribute('aria-pressed',el===b));
     b.closest('section').querySelector('output').textContent=b.dataset.station;
   };
 });
}
