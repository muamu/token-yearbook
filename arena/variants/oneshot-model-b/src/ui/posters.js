import { brandFamilies, note } from '../core/i18n.js';
import { BRAND_COLORS } from '../shared/palette.js';
import { mulberry32 } from '../shared/utils.js';

const W = 1600, H = 2200;

function rr(ctx,x,y,w,h,r,fill,stroke=null,lw=1) {
  ctx.beginPath(); ctx.roundRect(x,y,w,h,r);
  if (fill) { ctx.fillStyle=fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle=stroke; ctx.lineWidth=lw; ctx.stroke(); }
}
function text(ctx,str,x,y,size,color='#f5f2e9',weight=500,align='left') {
  ctx.fillStyle=color; ctx.font=`${weight} ${size}px Inter, -apple-system, PingFang SC, Microsoft YaHei, sans-serif`;
  ctx.textAlign=align; ctx.textBaseline='alphabetic'; ctx.fillText(str,x,y);
}
function mono(ctx,str,x,y,size,color='#ffe29a',align='left') {
  ctx.fillStyle=color; ctx.font=`500 ${size}px Menlo, Consolas, monospace`; ctx.textAlign=align; ctx.fillText(str,x,y);
}
function background(ctx, kind) {
  const g=ctx.createLinearGradient(0,0,W,H);
  if (kind==='ledger') { g.addColorStop(0,'#07101f'); g.addColorStop(.55,'#0b1730'); g.addColorStop(1,'#050912'); }
  else { g.addColorStop(0,'#040812'); g.addColorStop(.5,'#101b3b'); g.addColorStop(1,'#07101f'); }
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  const rnd=mulberry32(kind==='ledger'?41:73);
  for(let i=0;i<360;i++) {
    const x=rnd()*W,y=rnd()*H,r=rnd()*1.8+.25;
    ctx.fillStyle=`rgba(180,215,255,${rnd()*.35+.05})`; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  }
  ctx.strokeStyle='rgba(255,190,92,.22)'; ctx.lineWidth=2; ctx.strokeRect(70,70,W-140,H-140);
  ctx.strokeStyle='rgba(89,227,255,.12)'; ctx.lineWidth=1; ctx.strokeRect(88,88,W-176,H-176);
}

function header(ctx,title,subtitle,lang) {
  mono(ctx,'TOKEN YEARBOOK / 2026',120,175,30,'#59e3ff');
  text(ctx,title,120,350,150,'#ffe29a',700);
  text(ctx,subtitle,125,430,36,'#a9bad3',400);
  ctx.fillStyle='#ffbe5c'; ctx.fillRect(120,485,180,6);
  mono(ctx,lang==='zh'?'个人 AI 算力年度档案':'A PERSONAL AI COMPUTE ARCHIVE',120,555,25,'#7187a8');
}

export function drawLedger(ctx,data,billing,lang='zh',currency='CNY') {
  ctx.clearRect(0,0,W,H); background(ctx,'ledger');
  header(ctx,'Ledger',lang==='zh'?'账单：每一道轨迹都有价值':'Value in every trace',lang);
  const total=lang==='zh'?`${(data.summary.total/1e8).toFixed(1)}亿`:`${(data.summary.total/1e9).toFixed(2)}B`;
  text(ctx,lang==='zh'?'年度总 Token':'TOTAL TOKENS',120,730,34,'#8ea6c8',500);
  text(ctx,total,110,900,190,'#f5f2e9',700);
  const money=currency==='USD'?`$${Math.round(billing.apiValue.totalUsd).toLocaleString('en-US')}`:`¥${Math.round(billing.apiValue.totalCny).toLocaleString('zh-CN')}`;
  rr(ctx,110,1010,1380,220,28,'rgba(255,190,92,.08)','rgba(255,190,92,.38)',2);
  text(ctx,money,165,1165,110,'#ffbe5c',700);
  text(ctx,note(),165,1228,32,'#9db0cb',400);

  const stats=[
    [lang==='zh'?'活跃天':'ACTIVE DAYS',data.summary.active_days.toLocaleString('en-US')],
    [lang==='zh'?'调用次数':'CALLS',lang==='zh'?`${(data.summary.calls/1e4).toFixed(1)}万`:`${Math.round(data.summary.calls/1e3)}K`],
    [lang==='zh'?'会话数':'SESSIONS',data.summary.total_sessions.toLocaleString('en-US')],
    [lang==='zh'?'最长连击':'LONGEST STREAK',`${data.facts.streakDays} ${lang==='zh'?'天':'D'}`],
  ];
  stats.forEach(([label,value],i)=>{
    const x=110+(i%2)*705,y=1330+Math.floor(i/2)*205;
    rr(ctx,x,y,675,175,22,'rgba(255,255,255,.035)','rgba(130,165,215,.16)',1);
    text(ctx,label,x+35,y+58,28,'#8299ba',500);
    mono(ctx,String(value),x+35,y+135,65,'#f5f2e9');
  });

  text(ctx,lang==='zh'?'主力模型家族':'LEADING MODEL FAMILIES',120,1785,34,'#8ea6c8',500);
  const brands=brandFamilies(data.models);
  brands.forEach((b,i)=>{
    const y=1845+i*72;
    const color=b.color||BRAND_COLORS[b.name]||'#59e3ff';
    ctx.fillStyle=color; ctx.fillRect(120,y-28,12,48);
    text(ctx,b.name,155,y+10,38,'#f5f2e9',600);
    mono(ctx,`${b.pct.toFixed(2)}%`,1425,y+10,36,color,'right');
    ctx.fillStyle='rgba(255,255,255,.08)'; ctx.fillRect(155,y+30,1265,5);
    ctx.fillStyle=color; ctx.fillRect(155,y+30,1265*b.pct/40,5);
  });
  const sources=`${data.summary.source_count} ${lang==='zh'?'Agent工具':'Agent Tools'} · Mac ${data.platforms.mac.share_pct.toFixed(1)}% / Win ${data.platforms.win.share_pct.toFixed(1)}%`;
  text(ctx,sources,120,2090,28,'#9db0cb',400);
}

export function drawStarMap(ctx,data,lang='zh') {
  ctx.clearRect(0,0,W,H); background(ctx,'starmap');
  header(ctx,'Star Map',lang==='zh'?'星图：一年运行的引力轮廓':'The gravity of a year in motion',lang);
  const total=lang==='zh'?`${(data.summary.total/1e8).toFixed(1)}亿`:`${(data.summary.total/1e9).toFixed(2)}B`;
  mono(ctx,total,1470,735,68,'#ffbe5c','right');
  text(ctx,lang==='zh'?'年度总量':'ANNUAL TOTAL',1470,780,24,'#7e94b4',400,'right');

  const cx=800,cy=1240,R=430;
  ctx.save(); ctx.translate(cx,cy);
  for(let i=0;i<12;i++) {
    const a=-Math.PI/2+i*Math.PI/6, r=R-70+(i%3)*25;
    const x=Math.cos(a)*r,y=Math.sin(a)*r;
    const m=data.months[i], val=m.total_all||0, max=Math.max(...data.months.map(v=>v.total_all||0));
    const rad=8+Math.sqrt(val/max)*18;
    ctx.strokeStyle='rgba(89,227,255,.16)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(x,y); ctx.stroke();
    const g=ctx.createRadialGradient(x,y,0,x,y,rad*2.8); g.addColorStop(0,val?'#ffe29a':'#26344f'); g.addColorStop(.35,val?'#ffbe5c':'#111c31'); g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,rad*2.8,0,Math.PI*2); ctx.fill();
    ctx.fillStyle=val?'#ffbe5c':'#26344f'; ctx.beginPath(); ctx.arc(x,y,rad,0,Math.PI*2); ctx.fill();
    text(ctx,lang==='zh'?m.label:`${i+1}`,x,y-rad-28,28,val?'#ffe29a':'#667b9b',500,'center');
    if(val) mono(ctx,lang==='zh'?`${(val/1e8).toFixed(1)}亿`:`${(val/1e9).toFixed(2)}B`,x,y+rad+48,21,'#94a8c6','center');
  }
  ctx.strokeStyle='rgba(255,190,92,.34)'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(0,0,R+95,0,Math.PI*2); ctx.stroke();
  ctx.strokeStyle='rgba(89,227,255,.12)'; ctx.beginPath(); ctx.arc(0,0,220,0,Math.PI*2); ctx.stroke();
  const core=ctx.createRadialGradient(0,0,0,0,0,190); core.addColorStop(0,'#fff2c4'); core.addColorStop(.18,'#ffbe5c'); core.addColorStop(.55,'rgba(255,92,138,.28)'); core.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=core; ctx.beginPath(); ctx.arc(0,0,190,0,Math.PI*2); ctx.fill();
  text(ctx,lang==='zh'?'算力核心':'COMPUTE CORE',0,10,28,'#0a192f',700,'center');
  ctx.restore();

  const top=[...data.projects].sort((a,b)=>b.total-a.total).slice(0,3);
  text(ctx,lang==='zh'?'项目星团':'PROJECT CLUSTERS',120,1810,34,'#8ea6c8',500);
  const names={'nebula-studio':['星云工作台','Nebula Studio'],'quant-lab':['量化实验室','Quant Lab'],'aurora-notes':['极光笔记','Aurora Notes']};
  top.forEach((p,i)=>{
    const y=1885+i*78, name=names[p.name]?.[lang==='zh'?0:1]||p.name;
    text(ctx,name,120,y,34,'#f5f2e9',500);
    mono(ctx,lang==='zh'?`${(p.total/1e8).toFixed(2)}亿`:`${(p.total/1e9).toFixed(2)}B`,1475,y,32,'#59e3ff','right');
  });
  text(ctx,lang==='zh'?`${data.facts.streakDays} 天连击 · ${data.facts.peakDay.replaceAll('-','.')} 峰值`:`${data.facts.streakDays}-day streak · Peak ${data.facts.peakDay.replaceAll('-','.')}`,120,2090,30,'#9db0cb',400);
}

export function posterCanvas(kind,data,billing,lang='zh',currency='CNY') {
  const c=document.createElement('canvas'); c.width=W; c.height=H;
  const ctx=c.getContext('2d');
  if(kind==='starmap') drawStarMap(ctx,data,lang); else drawLedger(ctx,data,billing,lang,currency);
  return c;
}

export function exportPoster(kind,data,billing,lang='zh',currency='CNY') {
  const c=posterCanvas(kind,data,billing,lang,currency);
  return new Promise((resolve,reject)=>{
    c.toBlob(blob=>{
      if(!blob) { reject(new Error('Poster encoding failed')); return; }
      const url=URL.createObjectURL(blob), a=document.createElement('a');
      a.href=url; a.download=`token-yearbook-2026-${kind}-${lang}.png`; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000); resolve(c);
    },'image/png');
  });
}
