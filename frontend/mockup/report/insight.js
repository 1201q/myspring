const insightNames=['한눈에 보기','상권 변화','업종 구성','상권 안정성','같은 주소의 변화','인구와 생활 환경','동네 비교'];

function insightLine(series,cohort=false,full=false){
 const values=cohort?series.map(n=>100*n/series[0]):series;
 const min=cohort?0:Math.min(...values),max=Math.max(...values);
 const inset=full?0:23;
 const anchor=j=>full&&j===0?"start":full&&j===values.length-1?"end":"middle";
 const x=j=>inset+(280-2*inset)*j/(values.length-1),y=n=>34+82*(max-n)/(max-min||1);
 const text=n=>cohort?n.toFixed(1)+'%':n+'곳';
 const peak=values.indexOf(max);
 const points=values.map((n,j)=>x(j)+','+y(n)).join(' ');
 const ticks=cohort?[0,1,3,5]:[0,2,4,6,8,10];
 return '<svg class="iLine" style="overflow:'+(full?'visible':'hidden')+'" viewBox="0 0 280 154" role="img" aria-label="'+values.map((v,j)=>(cohort?j+'년':2016+j+'년')+' '+text(v)).join(', ')+'">'+
 [34,75,116].map(h=>'<path d="M'+(full?0:8)+' '+h+'H'+(full?280:272)+'" stroke="var(--line)"/>').join('')+
 '<polygon points="'+inset+',127 '+points+' '+(280-inset)+',127" fill="var(--blue)" opacity=".1"/><polyline points="'+points+'" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linejoin="round"/>'+
 values.map((n,j)=>{
 const label=cohort?ticks.includes(j):j===peak||j===10||j===0;
 const below=!cohort&&j!==peak&&Math.abs(j-peak)===1&&Math.abs(y(n)-34)<22;
 return '<circle cx="'+x(j)+'" cy="'+y(n)+'" r="'+(label?4:2)+'" fill="var(--focus)"/>'+
 (label?'<text text-anchor="'+anchor(j)+'" x="'+(x(j)+(full&&cohort&&j===1?12:0))+'" y="'+(y(n)+(below?20:-12))+'">'+text(n)+'</text>':'');
 }).join('')+ticks.map(j=>'<text class="axis" text-anchor="'+anchor(j)+'" x="'+x(j)+'" y="148">'+(cohort?(j?j+'년':'개업'):2016+j)+'</text>').join('')+'</svg>';
}
function insightRows(rows){
 return rows.map(([label,value,ratio])=>'<div class="iRow"><span>'+label+'</span><div><i style="width:'+100*ratio+'%"></i></div><b>'+value+'</b></div>').join('');
}
function renderInsight(d,i,id='I'){
 const mode=compactIds.indexOf(id);
 const {stock,survival,reopen,median,adj}=insightData[place];
 const {top,charts}=renderIndustry(d,true);
 const {blocks,leads}=renderAround(d,true);
 const r=detailData.entries[place],life=lifeDetail(d,r),rail=scaleDetail(d,r);
 const unit=['%p','년','%p','개','%p'][i];
 const diff=(a,b)=>{
   const n=Math.round(a*10)-Math.round(b*10);
   return (n>0?'+':'')+(n/10).toFixed(1)+unit;
 };
 const rank=dist[i].filter(v=>v>d.values[i]).length+1;
 const [opened,closed]=totals(d.months),delta=opened-closed;
 const change=delta===0?'개업과 폐업이 같았습니다':Math.abs(delta)+'곳 '+(delta>0?'늘었습니다':'줄었습니다');
 const heading=i===0?(d.values[0]>avg[0]+2?'개업과 폐업이 <mark>활발한 동네</mark>':'개업과 폐업 빈도가 <mark>서울 평균에 가까운 동네</mark>'):story(d,i).match(/<h3>(.*?)<\/h3>/)[1];
 const lead='<h3>'+heading+'</h3><p>'+[ '영업 점포 100곳당 1년에 개업과 폐업을 합쳐 약 '+Math.round(d.values[0])+'건입니다.','현재 영업 중인 점포의 평균 영업 기간입니다.','새로 문을 연 뒤 3년을 채운 점포의 비율입니다.','주민등록 인구 1,000명당 영업 점포 수입니다.','최근 1년간 개업과 폐업의 차이를 영업 점포 수로 나눴습니다.'][i]+'</p>';
 const density=mode>=0?swarm(d,i,mode):swarm(d,i).replace(/<text class="value".*?<\/text>/,'<text class="value" x="142" y="14" text-anchor="middle">서울 '+dist[i].length+'개 동 분포</text>');
 const intro=`<div class="iStat"><div>${labels[i]}<strong>${fmt(d.values[i],i)}</strong></div><div>${rank<=dist[i].length/2?'서울 상위 '+(100*rank/dist[i].length).toFixed(1)+'%':'서울 '+rank+'위'}<b>평균 대비 ${diff(d.values[i],avg[i])}</b></div></div>
 <div class="fDist">${density}<div class="peek" aria-live="polite">${mode<0?"서울 "+rank+"위 · 점을 선택해 비교":""}</div></div>
 <div class="longFacts"><span>영업 점포<b>${d.a}곳</b></span><span>12개월 개업<b style="color:var(--open)">${d.o}곳</b></span><span>12개월 폐업<b style="color:var(--close)">${d.c}곳</b></span></div>
 <small>인허가 · 2026.12.09 기준 · 순증감 ${sign(d.o-d.c)}곳</small>`;
 const chapter=(j,title,desc,body)=>`<div class="chapter"><div class="kicker"><b>0${j}</b>${insightNames[j]}</div><h3>${title}</h3><p>${desc}</p>${body}</div>`;
 const peak=Math.max(...stock);
 const trend=chapter(1,'1년 동안 <mark>'+change+'</mark>',
 '2025.12 – 2026.11에 '+opened+'곳이 열고 '+closed+'곳이 닫았습니다. 월말 기준이라 상단 집계와 기간이 다릅니다.',
 `<h4>10년간 영업 점포 추이</h4><small>매년 11월 말 · 1990년 이후 개업 기록 기준</small>${insightLine(stock,false,id==='J-2')}
 <p class="iCaption">${2016+stock.indexOf(peak)}년 최고 ${peak}곳 · 2026년 11월 ${stock[10]}곳</p>
 <div class="iYears">${[1,3,5].map(n=>'<span>'+n+'년 전 대비<b>'+sign(stock[10]-stock[10-n])+'곳</b></span>').join('')}</div>${chart(d,false)}
 ${combinedFold('연도별 개폐업 보기','<div class="changePaper"><small>2016 – 2025 · 개업 / 폐업</small>'+changePlot(d.annual.slice(-10),Array.from({length:10},(_,j)=>String(2016+j)),0)+'</div>')}`);
 const special=top.filter(t=>t.n>=10&&t.ref>0&&!t.name.startsWith('기타')).map(t=>({...t,lq:t.share/t.ref})).sort((a,b)=>b.lq-a.lq);
 const best=special[0];
 const industry=chapter(2,best.name+' 비중은<br>서울의 <mark>'+best.lq.toFixed(1)+'배</mark>',
 '이 동 '+best.share.toFixed(1)+'% · 서울 '+best.ref.toFixed(1)+'%. 현재 '+best.n+'곳이 영업 중입니다.',
 '<h4>서울 대비 업종 비중</h4><small>영업 10곳 이상 · 기타 제외 · 세로선은 서울 1배</small><div class="iSpecial" style="--ref:'+100/Math.max(1,best.lq)+'%">'+insightRows(special.slice(0,5).map(t=>[t.name,t.lq.toFixed(1)+'배',t.lq/Math.max(1,best.lq)]))+'</div>'+charts[1]+combinedFold('전체 업종 비중 비교',charts[0]));
 const stability=chapter(3,'5년을 채운 가게는 <mark>'+(100*survival[5]/survival[0]).toFixed(1)+'%</mark>',
 '2017.01 – 2021.11에 개업한 '+survival[0]+'곳 중 '+survival[5]+'곳이 5년 이상 영업했습니다.',
 '<h4>같은 개업 집단의 생존율</h4><small>개업 후 경과 연수 · 월 단위 관찰</small>'+insightLine(survival,true,id==='J-2')+
 '<p class="iCaption">아래 업종 비교는 3년 관찰 가능한 최근 5개년 개업 집단으로 대상이 다릅니다.</p>'+charts[2]+combinedFold('영업 중인 가게와 폐업한 가게의 업력','<div class="combinedDetail">'+life.body+'</div>'));
 const matched=reopen[0]+reopen[1],count=detailSum(reopen);
 const turnover=chapter(4,'같은 주소에서 <mark>'+matched+'건</mark>의<br>후속 개업을 찾았습니다',
 '2021.12 – 2025.11 폐업 '+count+'건 중 365일 안에 같은 도로명주소로 다시 인허가된 기록입니다.',
 '<h4>폐업 후 첫 개업 기록</h4>'+insightRows(reopen.map((n,j)=>[['동일 업종군','다른 업종군','후속 미확인'][j],n+'건',n/count]))+
 '<p class="iCaption">후속 기록까지 중앙값 '+median+'일 · 확인된 '+matched+'건 기준</p><p>층 또는 호수가 적힌 주소의 전체 문자열을 공백 없이 비교했습니다. 같은 점포인지 확정할 수 없으며 미확인이 공실을 뜻하지 않습니다.</p>');
 const area=chapter(5,leads[0][0],leads[0][1],'<div class="around">'+blocks[0]+blocks[1]+'</div><div class="combinedDetail">'+rail.railChart+'</div>'+combinedFold('주요 시설과 위치 보기','<div class="around">'+blocks[3]+'</div>'));
 const list=entries=>entries.map(([code,name,v])=>'<div class="iPeer">'+mapLink(name,{dong:code})+'<b>'+fmt(v[i],i)+'</b><span>'+diff(v[i],d.values[i])+'</span></div>').join('');
 const adjacent=exploreDongs.filter(([code,,v])=>adj.includes(code)&&v[i]!=null).sort((a,b)=>b[2][i]-a[2][i]);
 const similar=r.similar.map(row=>exploreDongs.find(t=>t[1]===row.name)).filter(Boolean);
 const comparison=chapter(6,'이웃한 동네와<br><mark>닮은 동네</mark>를 비교해요',d.name+' · '+labels[i]+' '+fmt(d.values[i],i)+' 대비 차이입니다.',
 '<h4>경계를 맞댄 동네</h4><small>서울 행정동 기준 · 강 건너 지역 포함</small>'+list(adjacent)+'<h4>상권 지표가 닮은 동네</h4><small>회전율·업력·생존율·밀도·순증률 순위 기준</small>'+list(similar)+combinedFold('닮은 동네와 지표별 비교',similar.map(([,name,v])=>'<h4>'+name+'</h4>'+detailTable(['지표','이 동','비교 동'],labels.map((l,k)=>[l,fmt(d.values[k],k),fmt(v[k],k)]))).join('')));
 const tools='<div class="longTools"><span class="currentChapter"></span><details class="iMenu"><summary>목차 ☰</summary><div>'+insightNames.map((n,j)=>'<button data-section="'+j+'">0'+j+'　'+n+'</button>').join('')+'</div></details></div><div class="progress"></div>';
 const notes=combinedFold('자료와 산정 기준','<p>행정안전부 LOCALDATA · 2026.12.09. 상단과 업종은 한시·단기 제외. 분포점은 행정동 한 곳이며 밀도는 로그 눈금입니다. 비교 차이는 표시값 기준입니다.</p><p>'+life.note+'</p><p>같은 주소는 별도 원본 15개 인허가 업종군 기준입니다. 좌표와 주소가 있는 기록 중 당일 취소를 제외하고 단기 영업은 포함했습니다. 폐업 건별로 다음 날부터 첫 개업을 찾아 동일 기록이 중복 연결될 수 있습니다.</p><p>'+rail.note+'</p><p>'+similarDetail(d,r,i).note+'</p><p>행정동 경계 SGIS / vuski/admdongkor · CC BY 4.0</p>');
 $('main').insertAdjacentHTML('beforeend','<div class="variant longform insight '+(mode>=0?'mini':'')+'" id="'+id+'"><h2><b>'+id+'</b>'+(compactNames[mode]||'심층 리포트')+'<small>'+(['높이 축소','작은 점','수치와 분포 통합'][mode]||'변화와 비교')+'</small></h2><article>'+hero(d,i,'I',lead).replace(/<div class="tabs">.*?<\/div>/,tools)+'<div class="paper">'+intro+trend+industry+stability+turnover+area+comparison+notes+'<button class="toTop">↑　맨 위로</button></div></article></div>');
 const card=document.getElementById(id);
 bindLong(card,i);
 if(mode===2){
   const stat=card.querySelector('.iStat');
   const group=document.createElement('div');
   group.className='integrated';
   stat.before(group);
   group.append(stat,card.querySelector('.fDist'));
   stat.firstElementChild.insertAdjacentHTML('afterbegin','<small>서울 '+dist[i].length+'개 동 분포</small>');
 }
 if(mode>=0)bindCompact(card);
}
function monthlyInsight(d){return chart(d,false)}

function bindCompact(card){
 const plot=card.querySelector('.fDist');
 const svg=plot.querySelector('svg');
 const peek=plot.querySelector('.peek');
 const clear=()=>{
   peek.replaceChildren();
   plot.querySelector('.hoverDot')?.classList.remove('hoverDot');
   delete svg.dataset.lock;
 };
 svg.setAttribute('aria-description','점을 선택하거나 방향키로 이동해 비교하세요. Esc로 닫습니다.');
 plot.addEventListener('keydown',e=>{if(e.key==='Escape')clear()});
 plot.addEventListener('pointerleave',e=>{
   if(e.pointerType==='mouse'&&!plot.contains(document.activeElement))clear();
 });
 plot.addEventListener('focusout',e=>{if(!plot.contains(e.relatedTarget))clear()});
 card.addEventListener('pointerdown',e=>{if(!plot.contains(e.target))clear()});
}
