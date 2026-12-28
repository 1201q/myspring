let gChart=0;
const gPeriods=[10,12,10];

function readingMenu(target,label,options,index,change){
 const holder=document.createElement('label');
 holder.className='readingTitle';
 const select=document.createElement('select');
 select.setAttribute('aria-label',label);
 options.forEach(text=>select.add(new Option(text)));
 select.selectedIndex=index;
 select.onchange=()=>change(select.selectedIndex);
 holder.append(select);
 target.replaceWith(holder);
 return holder;
}

function installPeriodMenu(root,update){
 const periods=[[0,5],[0,10],[1,6],[1,12],[2,5],[2,10]];
 const names=periods.map(([k,n])=>['연간 개폐업','월별 순증감','누적 순증감'][k]+' · 최근 '+n+(k===1?'개월':'년'));
 readingMenu(root.querySelector('.fMetrics'),'차트와 기간',names,
   periods.findIndex(([k,n])=>k===gChart&&n===gPeriods[k]),j=>{
     const [k,n]=periods[j];
     gChart=k;
     gPeriods[k]=n;
     update();
     root.querySelector('select').focus({preventScroll:true});
   });
}

function bindReading(card,d,tab,i){
 const find=s=>card.querySelector(s);
 if(tab==='summary'){
   const title=readingMenu(find('.fMetrics'),'분포 지표',labels,i,j=>{
     override=j;
     render();
     $('#G .readingTitle select').focus({preventScroll:true});
   });
   const diff=+(d.values[i]-avg[i]).toFixed(1);
   title.insertAdjacentHTML('afterend',`<div class="readingValue"><strong>${fmt(d.values[i],i)}</strong><span>서울 평균 대비 <b>${sign(diff)}${['%p','년','%p','개','%p'][i]}</b></span></div>`);
   find('.fDist').after(find('.factsE'));
   bindSwarm(card,i);
 }
 if(tab==='industry'){
   const panes=[...card.querySelectorAll('.switchE [data-pane]')];
   readingMenu(find('.switchE .metrics'),'업종 비교 기준',['점포 비중','12개월 순증감','3년 생존율'],0,j=>{
     panes.forEach((pane,k)=>pane.hidden=k!==j);
   });
   panes.forEach(pane=>pane.querySelectorAll('.industry-row').forEach(row=>{
     row.addEventListener('toggle',()=>{
       if(row.open)pane.querySelectorAll('.industry-row[open]').forEach(other=>{
         if(other!==row)other.open=false;
       });
     });
   }));
 }
 if(tab==='change')bindTrend(card,d);
 if(tab==='around'){
   find('.jumps').remove();
   card.querySelectorAll('[data-stop]').forEach((block,j)=>{
     block.insertAdjacentHTML('afterbegin',`<h3 class="readingSection"><span>0${j+1}</span>${['인구와 일자리','생활 시설과 교통','부동산'][j]}</h3>`);
   });
   bindAround(card);
   bindCombinedFacilities(card);
   bindDetail(card);
 }
}
