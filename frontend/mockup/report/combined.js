const combinedLabels={
 summary:'특징과 비교',industry:'업종 구성과 변화',change:'추세와 업력',around:'주민과 시설'
};

function combinedFold(label,body){
 return `<details class="foldE"><summary>${label}</summary>${body}</details>`;
}
function combinedSwitch(names,panels){
 return `<div class="switchE"><div class="metrics">${names.map((name,k)=>
   `<button aria-pressed="${!k}" data-switch="${k}">${name}</button>`).join('')}</div>
   ${panels.map((panel,k)=>`<div data-pane="${k}" ${k?'hidden':''}>${panel}</div>`).join('')}</div>`;
}
function combinedSummary(d,i,detail){
 const change=d.o-d.c;
 return {
  lead:story(d,i),
  body:controls(i)+swarm(d,i)+
   `<div class="factsE"><span>영업 점포<b>${d.a}곳</b></span><span>12개월 순증감<b>${sign(change)}곳</b></span><span>3년 생존율<b>${fmt(d.values[2],2)}</b></span></div>`+
   shops(d,'E')+
   `<section><h4>서울과 비교하면</h4>${detailTable(['지표','이 동','서울'],labels.map((name,k)=>[name,fmt(d.values[k],k),fmt(avg[k],k)]))}</section>`+
   `<div class="combinedDetail">${detail.body}</div>`,
  note:'회전율은 최근 12개월 개업과 폐업을 더해 영업 점포 수로 나눈 비율입니다. 밀도는 주민 천 명당 점포 수이며 분포는 로그 눈금입니다. '+detail.note
 };
}
function combinedIndustry(parts,detail){
 const {leads,charts,composition}=parts;
 return {
  lead:`<h3>${leads[0][0]}</h3><p>${leads[0][1]}</p>`,
  body:charts[0]+
   '<section>'+combinedSwitch(['최근 순증감','3년 생존율'],[1,2].map(k=>
     '<h4>'+leads[k][0].replace(/<\/?mark>/g,'')+'</h4><p>'+leads[k][1]+'</p>'+charts[k]))+'</section>'+
   combinedFold('5년 전과 업종별 점포 수 비교',`<div class="combinedDetail"><p>2021.11 → 2026.11 · 1990년 이후 개업 기록 기준</p>${detail.body}</div>`)+composition,
  note:'LOCALDATA 2026.12.09 기준입니다. 서울 비중은 행정동에 배정된 점포 기준입니다. 3년 생존율은 관찰 대상 10곳 이상입니다. 소진공 상가DB는 별도로 집계했습니다. '+detail.note
 };
}
function combinedChange(d,detail){
 const annual=net(d.annual.at(-1)), cumulative=net(totals(d.annual));
 const panels=[0,1,2].map(k=>{
   const rows=k===1?d.months:d.annual;
   const dates=rows.map((_,j)=>k===1?(j?'2026.'+String(j).padStart(2,'0'):'2025.12'):String(2016+j));
   const legend=['<i class="open"></i> 개업　<i class="close"></i> 폐업','<i class="open"></i> 순증　<i class="close"></i> 순감','누적 개업 − 누적 폐업'][k];
   return `<div class="guide">${legend}<span>${dates[0]} – ${dates.at(-1)}</span></div>${changePlot(rows,dates,k)}`;
 });
 return {
  lead:`<h3>2025년엔 <mark>${Math.abs(annual)}곳 ${annual>0?'순증':'순감'}</mark>했어요</h3><p>2025년 개업은 <b>${d.annual.at(-1)[0]}건</b>, 폐업은 <b>${d.annual.at(-1)[1]}건</b>입니다. 10년 누적 순증감은 ${sign(cumulative)}곳입니다.</p>`,
  body:`<div class="changePaper">${combinedSwitch(['연간 개폐업','월별 순증감','누적 순증감'],panels)}</div>
   <div class="combinedDetail">${detail.body}</div>`,
  note:'연도별 집계는 2016~2025년, 월별 집계는 2025.12~2026.11 기준입니다. 누적값은 2016년 직전부터의 순증감입니다. '+detail.note
 };
}
function combinedAround(parts,detail){
 const {blocks,leads}=parts;
 return {
  lead:`<h3>${leads[0][0]}</h3><p>${leads[0][1]}</p>`,
  body:`<div class="around">${blocks[0]}${blocks[3]}</div>
    <div class="combinedDetail">${detail.railChart}</div>
    <div class="around">${blocks[1]}${combinedFold('10년간 주민등록 인구 변화',blocks[2])}${blocks[4]}</div>`,
  note:'직주 구성은 2024년 SGIS 센서스, 주민 연령은 2026년 11월 주민등록 기준입니다. 점 하나는 동 하나이며 로그 눈금입니다. '+detail.note
 };
}
function bindCombinedFacilities(card){
 const data=detailData.entries[place];
 const area=aroundData.areas[place];
 const list=area.poi.flatMap((items,k)=>items.map(([name])=>{
   if(k===0){
     const [,on,off,days]=data.rail.series.at(-1);
     return '일평균 '+localNum(Math.round((on+off)/days))+'명';
   }
   const record=data.facilities[k-1].find(([label])=>label===name);
   return record?['','학생 ','연간 ','','병상 '][k]+localNum(record[1])+['','명','명','곳','개'][k]:'';
 }));
 card.querySelectorAll('.poiRow').forEach((row,j)=>{
   const info=row.querySelector('small');
   info.textContent=list[j]||info.textContent;
 });
}
function renderCombined(d,tab,i,parts,detail){
 let view;
 if(tab==='summary')view=combinedSummary(d,i,detail);
 if(tab==='industry')view=combinedIndustry(parts,detail);
 if(tab==='change')view=combinedChange(d,detail);
 if(tab==='around')view=combinedAround(parts,detail);
 $('main').insertAdjacentHTML('beforeend',`<div class="variant" id="E">
   <h2><b>E</b>추천안<small>${combinedLabels[tab]}</small></h2>
   <article>${hero(d,tab==='summary'?i:0,tab,view.lead)}<div class="paper">${view.body}
   ${combinedFold('ⓘ　자료 안내','<p>'+view.note+'</p><p>경계 · SGIS / vuski/admdongkor (CC BY 4.0)</p>')}</div></article></div>`);
 const card=$('#E');
 bindDetail(card);
 if(tab==='around'){
   bindAround(card);
   bindCombinedFacilities(card);
 }
 card.querySelectorAll('.changePlot button[aria-pressed=true]').forEach(showChangePoint);
 bindChartSwitch(card);
}
function bindChartSwitch(card){
 card.querySelectorAll('.switchE').forEach(group=>{
   group.querySelectorAll('[data-switch]').forEach(button=>button.onclick=()=>{
     group.querySelectorAll('[data-switch]').forEach(b=>b.setAttribute('aria-pressed',b===button));
     group.querySelectorAll('[data-pane]').forEach(p=>p.hidden=p.dataset.pane!==button.dataset.switch);
   });
 });
}
