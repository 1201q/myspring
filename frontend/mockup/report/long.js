const longNames=['에디토리얼','데이터 리포트','질문과 답변'];
const compactNames=['압축형','초경량형','지표 일체형'];
const compactIds=['J-1','J-2','J-3'];
const mapEditions=['E','F','G','H-1','H-2','H-3','I',...compactIds];
const chapters=['한눈에 보기','상권 변화','업종 구성','상권 안정성','인구와 생활 환경','닮은 동네'];

function installVariantSwitch(card){
 const select=document.createElement('select');
 select.className='editionPicker';
 select.setAttribute('aria-label','리포트 시안');
 mapEditions.forEach((id,k)=>select.add(new Option(id+' · '+['추천','개선','읽기형',...longNames,'심층 리포트',...compactNames][k],id)));
 select.add(new Option('J-2 · 서울 → 종로구 → 가회동','levels'));
 select.value=mapVariant;
 const mobile=document.body.classList.contains('mobileSheet')||parent.matchMedia('(max-width:760px)').matches;
 if(mobile)card.querySelector('.longTools,.tabs').append(select);
 else card.querySelector('.head .icons:last-child').before(select);
 select.onchange=()=>{
   if(select.value==='levels'){
     select.value=mapVariant;
     document.dispatchEvent(new Event('open-seoul-report'));
     return;
   }
   if(card.matches('.longform'))syncLong(card.querySelector('article'));
   let index=Number(card.querySelector('article').dataset.chapter||0);
   const fromInsight=card.matches('.insight');
   const toInsight=select.value==='I'||compactIds.includes(select.value);
   if(fromInsight!==toInsight&&index>=4)index+=toInsight?1:-1;
   mapVariant=select.value;
   previousView=null;
   render();
   if(index&&$('.longform'))jumpLong($('.longform article'),index,false);
   $('.editionPicker').focus({preventScroll:true});
 };
}

function syncLong(panel){
 const range=panel.scrollHeight-panel.clientHeight;
 panel.style.setProperty('--read',Math.min(1,panel.scrollTop/Math.max(range,1)));
 const edge=panel.getBoundingClientRect().top+panel.querySelector('.reportTop').offsetHeight+32;
 const names=panel.levelNames??(panel.closest('.insight')?insightNames:chapters);
 const index=panel.scrollTop>=range-1?names.length-1:[...panel.querySelectorAll('.chapter')].filter(el=>el.getBoundingClientRect().top<=edge).length;
 if(panel.dataset.chapter!==String(index)){
   panel.dataset.chapter=index;
   panel.querySelector('.currentChapter').textContent=(panel.closest('.insight')&&index?'0'+index+'　':'')+names[index];
   panel.querySelectorAll('[data-section]').forEach(b=>b.setAttribute('aria-current',Number(b.dataset.section)===index));
 }
}
function jumpLong(panel,index,smooth=true){
 const block=panel.querySelectorAll('.chapter')[index-1];
 const top=block?panel.scrollTop+block.getBoundingClientRect().top-panel.getBoundingClientRect().top-panel.querySelector('.reportTop').offsetHeight-10:0;
 panel.scrollTo({top,behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
 if(!smooth)syncLong(panel);
}
function bindLong(card,i){
 const panel=card.querySelector('article');
 const menu=card.querySelector('.contents');
 if(!menu){
   const toc=card.querySelector('.iMenu');
   toc.querySelectorAll('button').forEach(b=>b.onclick=()=>{
     toc.open=false;
     toc.querySelector('summary').focus({preventScroll:true});
     jumpLong(panel,+b.dataset.section);
   });
   toc.onkeydown=e=>{if(e.key==='Escape'){toc.open=false;toc.querySelector('summary').focus()}};
   panel.addEventListener('pointerdown',e=>{if(!toc.contains(e.target))toc.open=false});
 }else menu.onchange=()=>{jumpLong(panel,menu.selectedIndex-1);menu.selectedIndex=0};
 const name=card.querySelector('.head strong');
 name.innerHTML='<button title="맨 위로">'+name.textContent+'</button>';
 name.firstChild.onclick=card.querySelector('.toTop').onclick=()=>jumpLong(panel,0);
 card.querySelectorAll('[data-point][aria-pressed=true]').forEach(showChangePoint);
 card.addEventListener('toggle',()=>syncLong(panel),true);
 if(panel.levelNames)return;
 bindSwarm(card,i);
 bindAround(card);
 bindCombinedFacilities(card);
 bindDetail(card);
}
function renderLong(d,i,pair=false){
 const {charts,leads}=renderIndustry(d,true);
 const {blocks,leads:local}=renderAround(d,true);
 const r=detailData.entries[place],life=lifeDetail(d,r),rail=scaleDetail(d,r);
 const peers=similarDetail(d,r,i);
 const delta=d.o-d.c;
 const monthly=chart(d,false);
 const annual='<section class="changePaper"><h4>10년간 개업과 폐업</h4><div class="guide"><i class="open"></i> 개업　<i class="close"></i> 폐업<span>2016 – 2025</span></div>'+
 changePlot(d.annual.slice(-10),Array.from({length:10},(_,j)=>String(2016+j)),0)+'</section>';
 const insights=[
 [delta?'한 해 동안 <mark>'+Math.abs(delta)+'곳</mark> '+(delta>0?'늘었습니다':'줄었습니다'):'개업과 폐업이 같았습니다',
 '기준일 직전 12개월 동안 '+d.o+'곳이 문을 열고 '+d.c+'곳이 닫았습니다.'],
 leads[0],
 ['3년 뒤에도 남은 가게는 <mark>'+fmt(d.values[2],2)+'</mark>',
 '서울 전체 생존율은 '+fmt(avg[2],2)+'입니다. 지금 영업 중인 가게의 평균 업력은 '+fmt(d.values[1],1)+'입니다.'],
 local[0],
 ['가장 닮은 곳은 '+r.similar[0].name,peers.intro]
 ];
 const questions=['가게가 늘고 있나요?','어떤 업종이 눈에 띄나요?','가게는 얼마나 오래갈까요?','사는 사람과 일하는 사람, 누가 더 많을까요?','어디와 비교해 볼까요?'];
 const nearby=r.similar.map(({name,v})=>'<tr><th>'+name+'</th><td>'+fmt(v[i],i)+'</td><td>'+sign(+(v[i]-d.values[i]).toFixed(1))+'</td></tr>').join('');
 const compare='<table><thead><tr><th>비교 지역</th><th>'+labels[i]+'</th><th>차이</th></tr></thead><tbody>'+nearby+'</tbody></table>';
 const sections=[
 monthly+'<small>완결된 달만 집계해 위 12개월과 기간이 다릅니다.</small>'+annual,
 charts[0]+charts[1],
 charts[2]+'<div class="combinedDetail">'+life.body+'</div>',
 '<div class="around">'+blocks[0]+blocks[1]+blocks[3]+'</div><div class="combinedDetail">'+rail.railChart+'</div>',
 compare+combinedFold('다섯 지표 나란히 보기',detailTable(['지표',d.name,...r.similar.map(row=>row.name.split(' ').at(-1))],labels.map((l,k)=>[l,fmt(d.values[k],k),...r.similar.map(row=>fmt(row.v[k],k))])))
 ];
 const facts=[['영업 점포',d.a+'곳'],['1년 순증감',sign(delta)+'곳'],['3년 생존율',fmt(d.values[2],2)]];
 const numbers='<div class="longFacts">'+facts.map(([label,value])=>'<span>'+label+'<b>'+value+'</b></span>').join('')+'</div>';
 const plot='<div class="fDist">'+swarm(d,i)+'<div class="peek">점을 선택해 다른 동과 비교하세요.</div></div>';
 const rank=dist[i].filter(x=>x>d.values[i]).length+1;
 const leadsH=[story(d,i),
 '<h3>'+labels[i]+' <mark>'+fmt(d.values[i],i)+'</mark></h3><p>서울 평균 '+fmt(avg[i],i)+'　·　'+dist[i].length+'개 동 중 '+rank+'위</p>',
 '<h3>'+['가게가 자주 바뀌나요?','오래된 가게가 많나요?','새 가게는 얼마나 살아남나요?','주민에 비해 가게가 많나요?','가게 수는 어떻게 변했나요?'][i]+'</h3><p>'+d.name+'의 '+labels[i]+(i===3?'는 ':'은 ')+fmt(d.values[i],i)+'입니다. 서울 평균은 '+fmt(avg[i],i)+'입니다.</p>'];
 const intro=[plot+numbers,numbers+plot,plot+numbers];
 const tools='<div class="longTools"><span class="currentChapter">한눈에 보기</span><select class="contents" aria-label="목차로 이동"><option disabled selected>목차</option>'+chapters.map((n,j)=>'<option>0'+j+'　'+n+'</option>').join('')+'</select></div><div class="progress"></div>';
 const notes=combinedFold('자료와 산정 기준',[ '행정안전부 LOCALDATA · 2026.12.09 기준. 한시·단기 제외. 회전율은 개폐업 합계, 순증률은 개업과 폐업의 차이를 영업 점포 수로 나눈 값입니다. 3년 생존율은 3년 관찰이 가능한 5개년 개업 집단 기준입니다.',
 '분포점 하나는 행정동 하나입니다. 밀도는 로그 눈금입니다. 비교표 차이는 이 동 대비 값으로 비율은 %p, 업력은 년, 점포는 개 단위입니다.',life.note,rail.note,peers.note,'직주 구성 SGIS 2024 · 연령 주민등록 2026.11 · 행정동 경계 SGIS / vuski/admdongkor (CC BY 4.0)'].map(t=>'<p>'+t+'</p>').join(''));
 $('main').innerHTML=longNames.map((name,k)=>{
   const id='H-'+(k+1);
   if((pair&&k)||(embeddedReport&&id!==mapVariant))return '';
   const contents=sections.map((body,j)=>{
     const [title,desc]=insights[j];
     const heading=k===2?'<h3>'+questions[j]+'</h3><p><b>'+title+'.</b> '+desc+'</p>':'<h3>'+title+'</h3><p>'+desc+'</p>';
     return '<div class="chapter"><div class="kicker"><b>0'+(j+1)+'</b>'+chapters[j+1]+'</div>'+heading+body+'</div>';
   }).join('');
   return '<div class="variant longform" id="'+id+'"><h2><b>'+id+'</b>'+name+'<small>'+['여백과 문장','지표와 비교','동네 이야기'][k]+'</small></h2><article>'+
    hero(d,i,id,leadsH[k]).replace(/<div class="tabs">.*?<\/div>/,tools)+
    '<div class="paper">'+intro[k]+contents+notes+'<button class="toTop">↑　맨 위로</button></div></article></div>';
 }).join('');
 document.querySelectorAll('.longform').forEach(card=>bindLong(card,i));
}
