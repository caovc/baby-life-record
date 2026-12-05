function todayStats(){
  const rs=recsOf(todayStr);
  const feeds=rs.filter(r=>r.type==='feed');
  const ml=feeds.filter(r=>r.ml).reduce((s,r)=>s+r.ml,0);
  const qin=feeds.filter(r=>r.mode==='亲喂').reduce((s,r)=>s+r.minutes,0);
  const sleepMin=rs.filter(r=>r.type==='sleep'&&r.action==='end').reduce((s,r)=>s+minDiff(r.from,r.time),0);
  const diapers=rs.filter(r=>r.type==='diaper');
  const bians=diapers.filter(r=>r.kind!=='尿').length;
  const foods=rs.filter(r=>r.type==='food').length;
  const diary=rs.filter(r=>r.type==='diary').length;
  return {feeds,ml,qin,sleepMin,diapers,bians,foods,diary};
}