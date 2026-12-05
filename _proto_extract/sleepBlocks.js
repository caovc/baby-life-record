function sleepBlocks(){
  const rs=recsOf(todayStr).filter(r=>r.type==='sleep').sort((a,b)=>a.time.localeCompare(b.time));
  const blocks=[];let open=null;
  rs.forEach(r=>{if(r.action==='start')open=r.time;else if(open){blocks.push([open,r.time]);open=null}});
  if(open)blocks.push([open,nowHM]);
  return blocks;
}