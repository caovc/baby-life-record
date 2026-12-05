function barSVG(vals,labels,fmt,hi){
  const W=326,H=172,L=8,R=8,T=20,B=24,iw=W-L-R,ih=H-T-B;
  const mx=Math.max(...vals,1)*1.18, bw=Math.min(28,iw/vals.length*.5);
  let s='';
  [.25,.5,.75,1].forEach(f=>{const y=T+ih-ih*f;s+=`<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" stroke="#EDF4EF"/>`});
  vals.forEach((v,i)=>{
    const x=L+iw/vals.length*(i+.5)-bw/2,h=Math.max(ih*v/mx,2),y=T+ih-h,last=i===vals.length-1;
    s+=`<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="6" fill="${last&&!hi?'#4CAF7D':hi===i?'#4CAF7D':'#C4E0CF'}"/>`;
    s+=`<text x="${x+bw/2}" y="${H-7}" text-anchor="middle" font-size="9.5" fill="${last?'#3E9E6F':'#7D8F85'}" font-weight="${last?'600':'400'}">${labels[i]}</text>`;
    s+=`<text x="${x+bw/2}" y="${y-5}" text-anchor="middle" font-size="9" fill="${last?'#3E9E6F':'#8AA094'}">${fmt(v)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${s}</svg>`;
}