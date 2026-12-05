function renderGrowth(){
  $('#g-age').textContent='小满 · '+ageText();
  const g=state.growth;
  $('#g-metrics').innerHTML=`
    <div class="mgc"><div class="mgv">${g.h}<small> cm</small></div><div class="mgl">身长（躺测）</div><div class="mgp">约 P58</div></div>
    <div class="mgc"><div class="mgv">${g.w}<small> kg</small></div><div class="mgl">体重</div><div class="mgp">约 P${pctOf(g.w)}</div></div>
    <div class="mgc"><div class="mgv">${g.hc}<small> cm</small></div><div class="mgl">头围</div><div class="mgp">约 P56</div></div>`;
  $('#g-curve').innerHTML=curveSVG();
  const MC={done:'#4CAF7D',doing:'#6B8FC2',todo:'#B8C6BD'};
  const ST={done:['已完成','#E7F4EC','#3E9E6F'],doing:['进行中','#EAF1F8','#4A6C99'],todo:['未开始','#F0F4F1','#8AA094']};
  $('#g-ms').innerHTML=MILESTONES.map(x=>`
    <div class="ms-item">
      <span class="ms-rail"><span class="ms-dot ${x.s==='done'?'full':''}" style="--c:${MC[x.s]}"></span><span class="ms-line"></span></span>
      <div class="ms-body"><div class="ms-title">${x.t}<span class="ms-tag" style="background:${ST[x.s][1]};color:${ST[x.s][2]}">${ST[x.s][0]}</span></div><div class="ms-meta">${x.m} · ${x.d}</div></div>
    </div>`).join('');
  const done=state.vaccines.filter(v=>v.s==='done').length;
  const due=state.vaccines.filter(v=>v.s==='due');
  const future=state.vaccines.filter(v=>v.s==='future').slice(0,3);
  const recentDone=state.vaccines.filter(v=>v.s==='done').slice(-2).reverse();
  $('#v-done').textContent=`已完成 ${done} 剂`;
  let h='';
  if(due.length)h+=`<div class="v-next"><span style="color:#D89A2B">${ic('shield',20)}</span><span style="min-width:0"><div class="v-name">${due[0].n}</div><div class="v-meta">${due[0].m} · 已到接种月龄，7 天内预约${due.length>1?'（还有 '+due[1].n+'）':''}</div></span><button class="v-btn" data-action="open-vaccine" data-vi="${state.vaccines.indexOf(due[0])}">打卡接种</button></div>`;
  h+=`<div class="v-sect">接下来</div>`+future.map(v=>`<div class="v-row"><span class="v-dot" style="background:#C7D9CC"></span>${v.n}<span class="when">${v.m}</span></div>`).join('');
  h+=`<div class="v-sect">最近完成</div>`+recentDone.map(v=>`<div class="v-row"><span class="v-dot" style="background:#4CAF7D"></span>${v.n}<span class="when">${v.d.slice(5).replace('-','/')}</span></div>`).join('');
  $('#v-body').innerHTML=h;
}