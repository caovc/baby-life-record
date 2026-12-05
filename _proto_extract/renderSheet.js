function renderSheet(){
  const st=sheet.st,k=sheet.kind,b=$('#sheet-body');if(!k)return;
  const ed=!!sheet.editId;
  if(k==='catchup'){
    $('#sheet-title').textContent='补记';
    b.innerHTML=`<div class="field-label" style="margin:0">选择类型后填写详情与发生时间，日期可选过去 14 天内的任意一天</div>
      <div class="chips">${[['feed','喂奶'],['sleep','睡眠'],['diaper','换尿布'],['food','辅食'],['diary','日记']].map(([v,t])=>`<button class="chip" data-action="open-sheet" data-kind="${v}">${t}</button>`).join('')}</div>`;
    return;
  }
  if(k==='feed'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'喂奶';
    let extra=st.mode==='亲喂'
      ?`<div><div class="field-label">侧别</div>${chipRow('side',[{v:'左侧',t:'左侧'},{v:'右侧',t:'右侧'},{v:'双侧',t:'双侧'}],st.side)}</div>
        ${stepRow('时长','minutes',st.minutes,5,5,60,'分钟')}`
      :`${stepRow('奶量','ml',st.ml,10,10,400,'ml')}${st.mode==='配方奶'?'<div class="field-label" style="margin:0">冲调比例按奶粉罐说明，水温 40–45℃</div>':''}`;
    b.innerHTML=`<div><div class="field-label">方式</div>${chipRow('mode',[{v:'亲喂',t:'亲喂'},{v:'瓶喂',t:'瓶喂（母乳/配方奶）'},{v:'配方奶',t:'配方奶'}],st.mode)}</div>${extra}${dateRow(st)}${timeRow('时间','time',st.time)}${saveBtn(ed?'保存修改':'记录喂奶')}`;
  }else if(k==='diaper'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'换尿布';
    b.innerHTML=`<div><div class="field-label">类型</div>${chipRow('kind',[{v:'尿',t:'尿'},{v:'便',t:'便'},{v:'尿+便',t:'尿+便'}],st.kind)}</div>
      ${st.kind!=='尿'?`<div><div class="field-label">性状</div>${chipRow('texture',[{v:'正常',t:'正常'},{v:'偏软',t:'偏软'},{v:'水样',t:'水样'},{v:'颗粒',t:'颗粒'}],st.texture)}</div>`:''}
      <div>${chipRow('cream',[{v:true,t:'涂了护臀霜'},{v:false,t:'未涂护臀霜'}],st.cream)}</div>
      <input class="inp" placeholder="备注（如：有一点红屁屁）" data-input="note" value="${esc(st.note||'')}">
      ${dateRow(st)}${timeRow('时间','time',st.time)}${saveBtn(ed?'保存修改':'记录换尿布')}`;
  }else if(k==='sleep'){
    if(ed){
      const r=state.records.find(x=>String(x.id)===String(sheet.editId));
      if(r&&r.action==='start'){
        $('#sheet-title').textContent='编辑 · 入睡';
        b.innerHTML=`<div><div class="field-label">场景</div>${chipRow('scene',[{v:'小睡',t:'白天小睡'},{v:'夜间',t:'夜间睡眠'}],st.scene)}</div>${dateRow(st)}${timeRow('入睡时间','time',st.time)}${saveBtn('保存修改')}`;
      }else{
        $('#sheet-title').textContent='编辑 · 醒来';
        b.innerHTML=`<div class="sleep-info">入睡时间 ${st.from}，原时长 ${durHM(minDiff(st.from,st.time))}，修改后自动重算。</div>${dateRow(st)}${timeRow('醒来时间','time',st.time)}${saveBtn('保存修改')}`;
      }
    }else if(state.sleeping){
      $('#sheet-title').textContent='记录醒来';
      b.innerHTML=`<div class="sleep-info">宝宝于 ${state.sleeping.start} 入睡（${state.sleeping.scene}），已睡 <b>${durHM(minDiff(state.sleeping.start,nowHM))}</b>。辛苦啦，抱抱。</div>${timeRow('醒来时间','time',st.time)}${saveBtn('记录醒来')}`;
    }else{
      $('#sheet-title').textContent='开始睡觉';
      b.innerHTML=`<div><div class="field-label">场景</div>${chipRow('scene',[{v:'小睡',t:'白天小睡'},{v:'夜间',t:'夜间睡眠'}],st.scene)}</div>${dateRow(st)}${timeRow('入睡时间','time',st.time)}${saveBtn('开始记录睡眠')}`;
    }
  }else if(k==='food'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'辅食';
    b.innerHTML=`<input class="inp" placeholder="今天吃了什么？如：南瓜泥" data-input="food" value="${esc(st.food||'')}">
      <div><div class="field-label">常吃</div><div class="chips">${['高铁米粉','南瓜泥','苹果泥','蛋黄'].map(x=>`<button class="chip" data-action="pick" data-key="food" data-val="${x}">${x}</button>`).join('')}</div></div>
      ${stepRow('分量','grams',st.grams,10,10,300,'g')}
      <div><div class="field-label">接受度</div>${chipRow('like',[{v:'爱吃',t:'爱吃'},{v:'一般',t:'一般'},{v:'拒绝',t:'拒绝'}],st.like)}</div>
      ${dateRow(st)}${timeRow('时间','time',st.time)}${saveBtn(ed?'保存修改':'记录辅食')}`;
  }else if(k==='diary'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'宝宝日记';
    b.innerHTML=`<textarea class="inp" placeholder="今天的心情、趣事、第一次…" data-input="text">${esc(st.text||'')}</textarea>
      <button class="chip" data-action="photo" style="align-self:flex-start">添加照片（演示占位）</button>
      ${dateRow(st)}${saveBtn(ed?'保存修改':'保存日记')}`;
  }else if(k==='growth'){
    $('#sheet-title').textContent='身高体重';
    b.innerHTML=`${stepRow('身长','h',st.h,0.5,30,130,'cm',1)}${stepRow('体重','w',st.w,0.1,2,25,'kg',1)}${stepRow('头围','hc',st.hc,0.5,25,60,'cm',1)}${dateRow(st)}${saveBtn('更新成长档案')}`;
  }else if(k==='vaccine'){
    const v=state.vaccines[st.vi];
    $('#sheet-title').textContent='接种打卡';
    b.innerHTML=`<div class="sleep-info" style="background:#EFF7F1;color:#3E6E5A"><b>${v.n}</b> · ${v.m}<br>接种后留观 30 分钟，24 小时内别洗澡。</div>
      <div class="step-row"><span class="step-label">接种日期</span><input type="date" class="inp" style="width:152px" data-input="date" min="2026-04-03" max="${todayStr}" value="${st.date}"></div>
      ${saveBtn('完成接种打卡')}`;
  }
}