function renderIndustry(d,partsOnly=false,comparison=null){
 const {city,total,majors,districts}=comparison??industryData;
 const {rows,mix}=comparison??districts[place];
 const refName=comparison?.refName??'서울';
 const all=Object.entries(rows).map(([name,[n,o,c,count,s,m,t]])=>({
   name,n,o,c,count,s,net:o-c,share:100*n/d.a,ref:100*city[name]/total,
   survival:count>=10?100*s/count:null,years:t?(m/t/12).toFixed(1)+'년':'—'
 }));
 const gap=r=>r.share-r.ref;
 const a=all.filter(r=>r.n>=10&&!r.name.startsWith('기타')).sort((x,y)=>gap(y)-gap(x))[0];
 const changes=all.filter(r=>r.net).sort((x,y)=>Math.abs(y.net)-Math.abs(x.net)||y.o+y.c-x.o-x.c);
 const b=changes[0];
 const survivors=all.filter(r=>r.survival!==null).sort((x,y)=>y.survival-x.survival);
 const c=survivors[0];
 const leads=[
  [`<mark>${a.name}</mark> 비중이 높아요`,`영업 중인 ${d.a}곳 중 <b>${a.n}곳</b>입니다. 서울 전체보다 비중이 <b>${gap(a).toFixed(1)}%p</b> 높습니다.`],
  [`<mark>${b.name}</mark> ${Math.abs(b.net)}곳 ${b.net>0?'증가':'감소'}`,`최근 1년간 <b>${b.o}곳</b>이 열고 <b>${b.c}곳</b>이 닫았습니다. 순증감 폭이 가장 큰 업종입니다.`],
  [`<mark>${c.name}</mark> 3년 생존율 ${c.survival.toFixed(1)}%`,`관찰 대상 <b>${c.count}곳</b> 중 <b>${c.s}곳</b>이 3년을 채웠습니다. 표본 10곳 이상 업종을 비교했습니다.`]
 ];
 const top=all.filter(r=>r.n).sort((x,y)=>y.n-x.n);
 const max=Math.max(...top.flatMap(r=>[r.share,r.ref]));
 const pct=x=>x.toFixed(1)+'%';
 function line(r,k){
   const bar=k===0?`<i style="width:${100*r.share/max}%"></i><u style="left:${100*r.ref/max}%"></u>`:
    k===1?`<i class="${r.net>0?'plus':'minus'}" style="width:${50*Math.abs(r.net/b.net)}%"></i>`:
    `<i style="width:${r.survival}%"></i>`;
   return `<details class="industry-row ${r===[a,b,c][k]?'key':''}"><summary><span>${r.name}</span><span class="track">${bar}</span><strong>${[pct(r.share),sign(r.net),r.survival===null?'':pct(r.survival)][k]}</strong></summary>
   <div>영업 ${r.n}곳 · 개업 ${r.o}곳 · 폐업 ${r.c}곳<br>${refName} 비중 ${pct(r.ref)} · 평균 업력 ${r.years}${r.survival===null?'':'<br>3년 생존 '+r.s+'곳 / '+r.count+'곳'}</div></details>`;
 }
 const charts=[top,changes,survivors].map((list,k)=>`<section class="industry-chart type${k}">
   <h4>${['영업 점포 비중','최근 12개월 순증감','개업 후 3년 생존율'][k]}</h4>
   <div class="guide">${['<i></i> '+(comparison?.name??'이 동')+'　│ '+refName+' 비중','<i class="down"></i> 감소　<i class="up"></i> 증가','<i></i> 생존율　·　표본 10곳 이상'][k]}</div>
   ${list.slice(0,8).map(r=>line(r,k)).join('')}
   ${list.length>8?`<details><summary>나머지 ${list.length-8}개 업종 보기</summary>${list.slice(8).map(r=>line(r,k)).join('')}</details>`:''}</section>`);
 if(comparison)return {charts,top};
 const sum=mix.reduce((n,v)=>n+v,0);
 const sorted=mix.map((n,i)=>[majors[i],n]).sort((x,y)=>y[1]-x[1]);
 const parts=[...sorted.slice(0,5),['그 밖',sorted.slice(5).reduce((n,r)=>n+r[1],0)]];
 const composition=`<section class="composition"><h4>전체 상가 ${sum.toLocaleString('ko-KR')}곳의 구성</h4><small>소진공 상가DB · 2026.09 · 인허가 외 업종 포함</small>
 <div class="ribbon">${parts.map(([,n])=>`<span style="flex:${n}"></span>`).join('')}</div>
 <div class="mix">${parts.map(([name,n])=>`<span><i></i>${name} <b>${pct(n*100/sum)}</b></span>`).join('')}</div></section>`;
 if(partsOnly)return {leads,charts,composition,top,changes,survivors,a};
 $('main').innerHTML=leads.map(([title,desc],j)=>`<div class="variant" id="${'ABC'[j]}">
 <h2><b>${'ABC'[j]}</b>${['업종 비중','순증감','생존율'][j]}<small>${['서울과 비교','늘고 줄어든 업종','3년을 채운 가게'][j]}</small></h2>
 <article>${hero(d,0,'industry','<h3>'+title+'</h3><p>'+desc+'</p>')}
 <div class="paper">${[j,...[0,1,2].filter(k=>k!==j)].map(k=>charts[k]).join('')}${composition}
 <details><summary>ⓘ　자료 안내</summary><p>행정안전부 LOCALDATA 2026.12.09 기준입니다. 한시·단기 기록을 제외했습니다. 서울 비중은 행정동에 배정된 점포 기준이며 대표 업종은 영업 10곳 이상에서 기타를 제외하고 비중 차이로 선정했습니다.</p>
 <p>3년 생존율은 3년 관찰이 가능한 5개년 개업 집단 기준입니다. 전체 상가 구성은 별도 소진공 자료로 인허가 수치와 합산하지 않습니다.</p>
 <p>행정동 경계 · SGIS / vuski/admdongkor (CC BY 4.0). 입체 높이는 동 전체 회전율 기준입니다.</p></details></div></article></div>`).join('');
 return {leads,charts,composition,top,changes,survivors,a};
}
