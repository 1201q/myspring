// Completed calendar years and months from the Seoul playback snapshot.
const changeSpans=[10,12,10];
const net=([o,c])=>o-c;
const totals=rows=>rows.reduce(([a,b],[o,c])=>[a+o,b+c],[0,0]);
function changePlot(rows,dates,k){
 const left=Math.max(...rows.flat())>=1000?40:24;
 const n=rows.length, step=(284-left)/n, x=j=>left+(j+.5)*step;
 const cumulative=[0];
 rows.forEach(r=>cumulative.push(cumulative.at(-1)+net(r)));
 const vals=k===2?cumulative:k===1?rows.map(net):rows.flat();
 const interval=Math.max(1,Math.ceil((Math.max(0,...vals)-Math.min(0,...vals))/4));
 const hi=Math.ceil(Math.max(0,...vals)/interval)*interval;
 const lo=Math.floor(Math.min(0,...vals)/interval)*interval;
 const y=v=>146-132*(v-lo)/(hi-lo||1);
 let svg='';
 for(let v=lo;v<=hi;v+=interval){
   svg+=`<path d="M${left} ${y(v)}H284" stroke="currentColor" opacity="${v===0?.65:.18}"/><text x="${left-5}" y="${y(v)+3}" text-anchor="end">${v}</text>`;
 }
 if(k===0){
   for(const col of [0,1]){
     const color=col?'var(--close)':'var(--open)';
     svg+=`<polyline points="${rows.map((r,j)=>x(j)+','+y(r[col])).join(' ')}" fill="none" stroke="${color}" stroke-width="2.3" stroke-linejoin="round"/>`;
     svg+=rows.map((r,j)=>`<circle cx="${x(j)}" cy="${y(r[col])}" r="3" stroke="${color}" stroke-width="1.8" fill="${col?'var(--base)':color}"/>`).join('');
   }
 }else if(k===1){
   svg+=vals.map((v,j)=>`<rect x="${x(j)-step*.31}" y="${Math.min(y(v),y(0))}" width="${step*.62}" height="${Math.abs(y(v)-y(0))||1}" rx="2" fill="${v>0?'var(--open)':v<0?'var(--close)':'currentColor'}"/>`).join('');
 }else{
   const path='M'+left+' '+y(0)+rows.map((r,j)=>'H'+x(j)+'V'+y(cumulative[j+1])).join('')+'H284';
   svg+=`<path d="${path}V${y(0)}H24Z" fill="#3687ff" opacity=".19"/><path d="${path}" fill="none" stroke="#3687ff" stroke-width="2.4"/>`;
   svg+=rows.map((r,j)=>`<circle cx="${x(j)}" cy="${y(cumulative[j+1])}" r="3" fill="#3687ff"/>`).join('');
 }
 svg+=dates.map((date,j)=>`<text x="${x(j)}" y="166" text-anchor="middle">${k===1?date.split('.')[1]:n>5?date.slice(-2):date}</text>`).join('');
 const buttons=rows.map(([o,c],j)=>{
  const caption=k===1?dates[j]:dates[j]+'년';
  const text=`${caption} · 개업 ${o} · 폐업 ${c} · ${k===2?'누적 '+sign(cumulative[j+1]):'순증감 '+sign(o-c)}`;
  return `<button data-point="${text}" aria-label="${text}" aria-pressed="${j===n-1}"></button>`;
 }).join('');
 return `<div class="changePlot" style="--plot-offset:${100*left/284}%"><svg viewBox="0 0 284 174" aria-hidden="true">${svg}</svg><div>${buttons}</div></div><output></output>`;
}
function changePanel(d,k){
 const span=changeSpans[k], month=k===1;
 const rows=(month?d.months:d.annual).slice(-span);
 const dates=rows.map((_,j)=>month?(span-j===12?'2025.12':'2026.'+String(12-span+j).padStart(2,'0')):String(2026-span+j));
 const [opens,closes]=totals(rows),diff=opens-closes;
 const count=rows.filter(r=>net(r)>0).length;
 const peak=rows.map(net).indexOf(Math.min(...rows.map(net)));
 const tied=rows.filter(r=>net(r)===net(rows[peak])).length>1;
 const range=dates[0]+' – '+dates.at(-1);
 const lead=[
   [count?`${span}년 중 <mark>${count}년</mark>은 개업이 우세`:`<mark>${span}년 내내</mark> 폐업이 우세`,
   `2025년에는 <b>${rows.at(-1)[0]}곳</b>이 열고 <b>${rows.at(-1)[1]}곳</b>이 닫았습니다. 2024년에는 ${Math.abs(net(rows.at(-2)))}곳 ${net(rows.at(-2))>0?"순증":"순감"}했습니다.`],
   [`<mark>${Number(dates[peak].slice(-2))}월</mark>에 ${-net(rows[peak])}곳 순감했어요`,`${dates[peak].slice(0,4)}년 ${Number(dates[peak].slice(-2))}월에 <b>${rows[peak][0]}곳</b>이 열고 <b>${rows[peak][1]}곳</b>이 닫았습니다. ${tied?"공동 ":""}최대 순감입니다.`],
   [`${span}년간 <mark>${Math.abs(diff)}곳 ${diff>0?'순증':'순감'}</mark>했어요`,`${dates[0]}년부터 2025년까지 개업 <b>${opens}건</b>과 폐업 <b>${closes}건</b>의 차이입니다.`]
 ][k];
 const groups=month?[...Array(span/3)].map((_,j)=>[dates[j*3].slice(2)+' – '+dates[j*3+2].slice(2),totals(rows.slice(j*3,j*3+3))]):rows.map((r,j)=>[dates[j]+'년',r]);
 const max=Math.max(...groups.map(([,r])=>Math.abs(net(r))));
 const secondary=k===2?`<h4>개업과 폐업을 합쳐 ${opens+closes}건</h4><div class="changeSplit"><span style="flex:${opens}"></span><span style="flex:${closes}"></span></div><div class="row"><b>개업 ${opens}건</b><b>폐업 ${closes}건</b></div>`:
 `<h4>${month?'3개월씩 묶어 본':'해마다 달라진'} 순증감</h4>${groups.map(([label,r])=>`<div class="delta"><span>${label}</span><div><i class="${net(r)>0?'gain':'loss'}" style="width:${48*Math.abs(net(r))/(max||1)}%"></i></div><b>${sign(net(r))}</b></div>`).join('')}`;
 const options=month?[6,12]:[5,10];
 return `<div class="variant" id="${'ABC'[k]}"><h2><b>${'ABC'[k]}</b>${['연도별 흐름','월별 변화','누적 순증감'][k]}<small>${range}</small></h2><article>
 ${hero(d,0,'change','<h3>'+lead[0]+'</h3><p>'+lead[1]+'</p>')}
 <div class="paper changePaper"><section><div class="row"><h4>${['해마다 문을 열고 닫은 곳','월별 개업과 폐업의 차이','연도별 누적 순증감'][k]}</h4><div class="period">${options.map(n=>`<button data-span="${n}" data-view="${k}" aria-pressed="${n===span}">${n}${month?'개월':'년'}</button>`).join('')}</div></div>
 <div class="guide">${['<i class="open"></i> 개업　<i class="close"></i> 폐업','<i class="open"></i> 순증　<i class="close"></i> 순감','<i style="background:#3687ff"></i> 누적 개업 − 누적 폐업'][k]} · 단위 건</div>
 ${changePlot(rows,dates,k)}</section>
 <section>${secondary}</section>
 <details><summary>기간별 기록 보기</summary><table><thead><tr><th>기간</th><th>개업</th><th>폐업</th><th>순증감</th></tr></thead><tbody>${rows.map(([o,c],j)=>`<tr><td>${dates[j]}</td><td>${o}</td><td>${c}</td><td>${sign(o-c)}</td></tr>`).join('')}</tbody></table></details>
 <details><summary>ⓘ　자료 안내</summary><p>LOCALDATA 재생 기록 · 2026.12.09 기준. 한시·단기 기록을 제외하고 완료된 연도와 월만 집계해 요약 탭의 직전 12개월과 기간이 다릅니다.</p><p>순증감은 개업 건수에서 폐업 건수를 뺀 값입니다. 누적 순증감은 기간 시작 전을 0으로 두고 계산하며 영업 점포 수와 다릅니다.</p><p>경계 SGIS / vuski/admdongkor (CC BY 4.0). 지도 높이는 요약의 연간 회전율 기준입니다.</p></details></div></article></div>`;
}
function showChangePoint(b){
 const plot=b.closest('.changePlot');
 plot.querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',el===b));
 plot.nextElementSibling.textContent=b.dataset.point;
}
function renderChange(d){
 $('main').innerHTML=[0,1,2].map(k=>changePanel(d,k)).join('');
 document.querySelectorAll('.changePlot button[aria-pressed=true]').forEach(showChangePoint);
}
for(const type of ['pointerover','focusin','click'])document.addEventListener(type,e=>{
 if(e.target.matches('[data-point]'))showChangePoint(e.target);
});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-span]');
 if(!b)return;
 const k=+b.dataset.view;
 changeSpans[k]=+b.dataset.span;
 const offset=b.closest('article').scrollTop;
 b.closest('.variant').outerHTML=changePanel(regions[place],k);
 const panel=document.getElementById('ABC'[k]);
 initReport(panel.querySelector('article'),offset);
 showChangePoint(panel.querySelector('[data-point][aria-pressed=true]'));
 panel.querySelector('[data-span][aria-pressed=true]').focus({preventScroll:true});
});

