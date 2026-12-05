function recTitle(r){
  switch(r.type){
    case 'feed':return r.mode==='亲喂'?`亲喂 · ${r.side} ${r.minutes}分钟`:`${r.mode} ${r.ml}ml`;
    case 'diaper':return `换尿布 · ${r.kind}${r.texture?'（'+r.texture+'）':''}`;
    case 'food':return `辅食 · ${r.food} ${r.grams}g · ${r.like}`;
    case 'sleep':return r.action==='start'?`入睡 · ${r.scene}`:`醒来 · 睡了 ${durHM(minDiff(r.from,r.time))}`;
    case 'diary':return `日记 · ${esc(r.text).slice(0,14)}${esc(r.text).length>14?'…':''}`;
    case 'growth':return `身高体重 · ${r.h}cm / ${r.w}kg${r.hc?' / 头围'+r.hc+'cm':''}`;
    case 'vaccine':return `疫苗接种 · ${r.name}`;
  }
}