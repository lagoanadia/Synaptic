const { chromium } = require('playwright');
const OUT=__dirname,BLUE='#2383e2',RED='#e16259',INK='#2b2a27',MUTE='#74736e',NAVY='#1c2540',LINE='#ececec',GRAY='#c9c7c1';
const trunc=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
const mk=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
// ---- datos ----
const TEO=(()=>{const r=['SaaS','TCO fórmula','Volumen (Docker)','Las 4 libertades','Trampas de licencias','Copyleft y la GPL','Docker','Arquitectura de ERP','Vendor lock-in'],p=['Contenedores','Escalabilidad','Odoo','SLA','Migración'],k=['On-premise','Cloud','CI/CD','Kubernetes','Backup','Logs','Despliegue'],n=['Dolibarr','SAP','Módulos ERP','Soporte','Licencias','Mantenimiento','API REST','Cron','IaaS','PaaS','Redes','DNS','Proxy','Firewall'];
 return [{m:'k',n:'Tipos de despliegue',cur:1},...r.map(n=>({m:'r',n})),...p.map(n=>({m:'p',n})),...k.map(n=>({m:'k',n})),...n.map(n=>({m:'n',n}))];})();
const gen=(n,pct,seed)=>{const R=mk(seed),a=[];const k=Math.round(n*pct/100*1.2),r=Math.round(n*.12),p=Math.round(n*.14);for(let i=0;i<n;i++)a.push({m:i<k?'k':i<k+r?'r':i<k+r+p?'p':'n',n:`Concepto ${i+1}`});return a.sort((x,y)=>'rpkn'.indexOf(x.m)-'rpkn'.indexOf(y.m));};
const SUBJ=[
 {id:'SXE',t:'0/1 unidades',u:[['UD1',0,gen(22,0,1)],['Entregas',16,gen(18,16,2)],['Teoria',21,TEO]]},
 {id:'PSP',t:'0/2 unidades',u:[['UD1',0,gen(14,0,3)],['UD3',2,gen(20,2,4)],['Entregas',0,gen(9,0,5)]]},
 {id:'PMDM',t:'0/3 unidades',u:[['UD1',2,gen(28,2,6)],['UD2',0,gen(17,0,7)],['UD3',0,gen(24,0,8)],['Entregas',13,gen(12,13,9)]]},
 {id:'AD',t:'0/3 unidades',u:[['UD1',0,gen(16,0,10)],['UD2',0,gen(12,0,11)],['UD3',17,gen(22,17,12)],['Entregas',0,gen(8,0,13)],['General',0,gen(15,0,14)]]},
 {id:'DI',t:'0/2 unidades',u:[['UD1',1,gen(30,1,15)],['UD3',0,gen(18,0,16)],['General',0,gen(14,0,17)]]}];
const TINT={SXE:'#eef5fd',PSP:'#f1f0fc',PMDM:'#eef7f1',AD:'#fcf3ea',DI:'#fbeff2'};
// ---- primitivas ----
const pack=(n,R,sx=1)=>{const c=(R-5)/Math.sqrt(n);return Array.from({length:n},(_,i)=>[c*Math.sqrt(i+.5)*Math.cos(i*2.39996)*sx,c*Math.sqrt(i+.5)*Math.sin(i*2.39996)]);};
const chk=(x,y,r)=>`<path d="M${x-r*.32},${y+r*.02} l${r*.22},${r*.24} l${r*.42},${-r*.5}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot=(m,x,y,r,cur)=>{
 if(r<5){if(m==='k')return `<circle cx="${x}" cy="${y}" r="${r}" fill="${BLUE}"/>`;if(m==='r')return `<circle cx="${x}" cy="${y}" r="${r}" fill="${RED}"/>`;
  if(m==='p')return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${BLUE}" stroke-width="1"/><path d="M${x},${y-r} A${r},${r} 0 0 0 ${x},${y+r}Z" fill="${BLUE}"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${GRAY}" stroke-width="1"/>`;}
 if(m==='k')return (cur?`<circle cx="${x}" cy="${y}" r="${r+5}" fill="${BLUE}" fill-opacity=".14" stroke="${BLUE}" stroke-opacity=".35" stroke-width="2"/>`:'')+`<circle cx="${x}" cy="${y}" r="${r}" fill="${BLUE}" stroke="#fff" stroke-width="2"/>`+(r>=8?chk(x,y,r*1.5):'');
 if(m==='p')return `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#half)" stroke="${BLUE}" stroke-width="2"/>`;
 if(m==='r')return `<circle cx="${x}" cy="${y}" r="${r}" fill="${RED}" stroke="#fff" stroke-width="2"/>`;
 return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${GRAY}" stroke-width="1.6"/>`;};
const arc=(cx,cy,r,p,sw=2.6,col=NAVY)=>{const C=2*Math.PI*r;return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e8e8e6" stroke-width="${sw}"/>`+(p>0?`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${Math.max(C*p,2.5)} ${C}" transform="rotate(-90 ${cx} ${cy})"/>`:'');};
const T=(x,y,t,o={})=>`<text x="${x}" y="${y}" text-anchor="${o.a||'middle'}" font-size="${o.s||9}" font-weight="${o.w||600}" fill="${o.c||MUTE}" ${o.h?`style="paint-order:stroke;stroke:#fff;stroke-width:3.5px;stroke-linejoin:round"`:''}>${t}</text>`;
const uR=n=>4.2*Math.sqrt(n)+7;
const cluster=(items,cx,cy,R,dr,o={})=>{let s='';const p=pack(items.length,R,o.sx||1);items.forEach((it,i)=>{s+=dot(it.m,cx+p[i][0],cy+p[i][1],dr,it.cur&&o.cur);if(o.lab&&(it.m==='r'||it.cur||o.all))s+=T(cx+p[i][0],cy+p[i][1]+dr+11,trunc(it.n,o.max||14),{s:o.fs||9.5,w:700,c:it.m==='n'?MUTE:INK,h:1});});return s;};
const DEFS=`<defs><linearGradient id="half" x1="0" x2="1"><stop offset=".5" stop-color="${BLUE}"/><stop offset=".5" stop-color="#fff"/></linearGradient></defs>`;
const pane=(w,h,inner,cap)=>`<div class="cap">${cap}</div><div class="pane"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${DEFS}${inner}</svg></div>`;
const PW=670,PH=688;
// leyenda mini
const legend=(y)=>[['k','Lo sabes'],['p','A medias'],['r','Repasar'],['n','Nuevo']].map(([m,t],i)=>dot(m,22+i*84,y,4)+T(32+i*84,y+3.5,t,{a:'start',s:9.5})).join('');

const AMBER='#f5b82e',DARK='#18181b';
const page5=(title,sub,svg,cols)=>`<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}body{width:1400px;height:800px;background:#fff;font-family:Inter,Helvetica,Arial,sans-serif;color:${INK};padding:20px 30px}h1{font-size:18px;font-weight:800;letter-spacing:-.3px}p.sub{font-size:12.5px;color:${MUTE};margin:4px 0 6px;max-width:1100px;line-height:1.45}svg{display:block}.cols{display:flex;gap:30px;margin-top:6px}.cols div{flex:1;font-size:11.5px;line-height:1.5;color:#4b4a45}.cols b{display:block;font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:#9a9892;margin-bottom:3px}</style></head><body><h1>${title}</h1><p class="sub">${sub}</p>${svg}<div class="cols">${cols.map(c=>`<div><b>${c[0]}</b>${c[1]}</div>`).join('')}</div></body></html>`;
const SW=400,SH=430,GAP=70;
const GDEFS=`<defs><linearGradient id="half" x1="0" x2="1"><stop offset=".5" stop-color="${BLUE}"/><stop offset=".5" stop-color="#fff"/></linearGradient><linearGradient id="av" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f08a4b"/><stop offset="1" stop-color="#dd5b2a"/></linearGradient><pattern id="dg" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#2c2c31"/></pattern><marker id="ar" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M1,1 L8,4.5 L1,8" fill="none" stroke="${INK}" stroke-width="1.4"/></marker></defs>`;
const frame=(i,x,label,inner,dark)=>`<g transform="translate(${x},34)"><text x="0" y="-12" font-size="11.5" font-weight="800" fill="${INK}">${label}</text><clipPath id="cp${i}"><rect width="${SW}" height="${SH}" rx="14"/></clipPath><rect width="${SW}" height="${SH}" rx="14" fill="${dark?DARK:'#fdfdfc'}" stroke="${dark?'#2c2c31':'#e4e3df'}"/><g clip-path="url(#cp${i})">${inner}</g></g>`;
const link=(i,t)=>{const x=(i+1)*SW+i*GAP+8;return `<line x1="${x}" y1="250" x2="${x+GAP-16}" y2="250" stroke="${INK}" stroke-width="1.6" marker-end="url(#ar)"/>`+t.split('|').map((l,k)=>`<text x="${x+(GAP-16)/2}" y="${232-k*0+ -k*0+k*11-(t.split('|').length-1)*11}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${INK}">${l}</text>`).join('');};
const avatar=(cx,cy,r)=>`<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#av)"/><circle cx="${cx}" cy="${cy+r*.12}" r="${r*.52}" fill="#f6d3b3"/><path d="M${cx-r*.55},${cy-r*.02} a${r*.55},${r*.55} 0 0 1 ${r*1.1},0 z" fill="#3a2418"/><circle cx="${cx-r*.2}" cy="${cy+r*.1}" r="${r*.07}" fill="#3a2418"/><circle cx="${cx+r*.2}" cy="${cy+r*.1}" r="${r*.07}" fill="#3a2418"/>`;
const xp=(x,y,v,dark)=>`<rect x="${x}" y="${y}" width="62" height="26" rx="13" fill="${dark?'#2a2a2e':'#fff'}" ${dark?'':`stroke="${LINE}"`}/>`+avatar(x+14,y+13,10)+`<text x="${x+30}" y="${y+17.5}" font-size="12" fill="${AMBER}">✦</text><text x="${x+43}" y="${y+17.5}" font-size="11" font-weight="800" fill="${dark?'#fff':INK}">${v}</text>`;
const rchip=(x,y,l,sub,p,dark)=>{const C=2*Math.PI*9;return `<rect x="${x}" y="${y}" width="104" height="26" rx="13" fill="${dark?'#2a2a2e':'#fff'}" ${dark?'':`stroke="${LINE}"`}/><circle cx="${x+15}" cy="${y+13}" r="9" fill="none" stroke="${dark?'#45454d':'#e8e8e6'}" stroke-width="3"/><circle cx="${x+15}" cy="${y+13}" r="9" fill="none" stroke="${BLUE}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${C*p} ${C}" transform="rotate(-90 ${x+15} ${y+13})"/><text x="${x+31}" y="${y+12}" font-size="8.5" font-weight="800" fill="${dark?'#fff':INK}">${l}</text><text x="${x+31}" y="${y+21}" font-size="7.5" fill="${dark?'#9a9aa3':MUTE}">${sub}</text>`;};
const btn=(x,y,w,t,o={})=>`<rect x="${x}" y="${y}" width="${w}" height="${o.h||26}" rx="${(o.h||26)/2}" fill="${o.f||'#fff'}" stroke="${o.s||'#dcdad4'}"/><text x="${x+w/2}" y="${y+(o.h||26)/2+3.5}" text-anchor="middle" font-size="${o.fs||9.5}" font-weight="700" fill="${o.c||INK}">${t}</text>`;
const card=(x,y,w,h,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#fff" stroke="${LINE}" ${extra}/>`;
// tarjeta mapa pequeña
const mcard=(s,x,y,w,h,hl)=>{const rs=s.u.map(u=>Math.min(17,uR(u[2].length)*.56));const tw=rs.reduce((a,r)=>a+2*r,0),sp=(w-34-tw)/(s.u.length-1||1);let c=card(x,y,w,h,hl?`style="filter:drop-shadow(0 0 0 ${BLUE})" stroke="${BLUE}" stroke-width="1.6"`:'')+T(x+12,y+19,s.id,{a:'start',s:11,w:800,c:INK})+T(x+w-12,y+19,s.t,{a:'end',s:8});
 let px=x+17;const cy=y+h*.58;const pts=s.u.map((u,j)=>{const p=[px+rs[j],cy,rs[j],u];px+=2*rs[j]+sp;return p;});
 pts.slice(1).forEach((p,i)=>c+=`<line x1="${pts[i][0]+pts[i][2]+2}" y1="${cy}" x2="${p[0]-p[2]-2}" y2="${cy}" stroke="#e6e6e3" stroke-width="1.5"/>`);
 pts.forEach(p=>c+=arc(p[0],cy,p[2]+2,p[3][1]/100,2)+cluster(p[3][2],p[0],cy,p[2],1.4)+T(p[0],cy+p[2]+11,p[3][0],{s:7,c:INK}));return c;};
// juego oscuro
const game=(chipL,chipS,chipP,xpv,topBar)=>{let g=`<rect width="${SW}" height="${SH}" fill="${DARK}"/><rect width="${SW}" height="${SH}" fill="url(#dg)"/>`+rchip(14,12,chipL,chipS,chipP,1)+xp(SW-76,12,xpv,1);
 g+=topBar;
 g+=`<rect x="30" y="118" width="340" height="92" rx="12" fill="#fff"/><text x="200" y="140" text-anchor="middle" font-size="8" fill="#9a9892">PSP</text><text x="200" y="166" text-anchor="middle" font-size="13" font-weight="800" fill="#111">¿Qué diferencia principal hay</text><text x="200" y="184" text-anchor="middle" font-size="13" font-weight="800" fill="#111">entre proceso y hilo?</text><rect x="30" y="204" width="270" height="6" fill="#f97a4d"/><rect x="30" y="204" width="270" height="6" fill="url(#tm)"/>`;
 const A=[['#ff6b5a','1',['Los hilos son procesos ligeros','con memoria independiente']],['#8b5cf6','2',['Los procesos comparten memoria;','los hilos tienen su propia']],['#14b8a6','3',['Procesos tienen memoria propia;','hilos comparten la del proceso.']],['#f5b82e','4',['Ambos usan el mismo espacio','de memoria siempre']]];
 A.forEach((a,i)=>{const x=30+(i%2)*174,y=226+Math.floor(i/2)*62;g+=`<rect x="${x}" y="${y+3}" width="166" height="54" rx="9" fill="#000" opacity=".25"/><rect x="${x}" y="${y}" width="166" height="54" rx="9" fill="${a[0]}"/><rect x="${x+9}" y="${y+16}" width="20" height="20" rx="5" fill="#fff"/><text x="${x+19}" y="${y+30}" text-anchor="middle" font-size="10" font-weight="800" fill="${a[0]}">${a[1]}</text>`+a[2].map((l,k)=>`<text x="${x+37}" y="${y+24+k*11}" font-size="7.6" font-weight="800" fill="#fff">${l}</text>`).join('');});
 return g;};
const seg=(n,lit)=>Array.from({length:n},(_,i)=>`<rect x="${(SW-n*26)/2+i*26}" y="62" width="21" height="4" rx="2" fill="${i<lit?'#fff':'#3a3a40'}"/>`).join('');
const TM=`<linearGradient id="tm" x1="0" x2="1"><stop offset="0" stop-color="#ff6b5a"/><stop offset="1" stop-color="#f5b82e"/></linearGradient>`;
const SVGW=1340,SVGH=500;
const wrap=s=>`<svg width="${SVGW}" height="${SVGH}" viewBox="0 0 ${SVGW} ${SVGH}">${GDEFS.replace('</defs>',TM+'</defs>')}${s}</svg>`;
const X=i=>i*(SW+GAP);
const sub=(m)=>SUBJ.find(s=>s.id===m);

// ===================== GEN6: pantallas completas =====================
const W6=1366,H6=700,fs=require('fs');
const DEF6=GDEFS.replace('</defs>',TM+`<filter id="gl6" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="6"/></filter><filter id="sh6" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="-8" dy="0" stdDeviation="14" flood-color="#000" flood-opacity=".14"/></filter><filter id="sh7" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000" flood-opacity=".12"/></filter></defs>`);
const doc6=(inner,dark)=>`<!doctype html><html><body style="margin:0;background:${dark?DARK:'#fff'}"><svg width="${W6}" height="${H6}" viewBox="0 0 ${W6} ${H6}" style="display:block;font-family:Inter,Helvetica,Arial,sans-serif">${DEF6}<rect width="${W6}" height="${H6}" fill="${dark?DARK:'#fff'}"/>${dark?`<rect width="${W6}" height="${H6}" fill="url(#dg)"/>`:''}${inner}</svg></body></html>`;
// ---------- datos de la unidad ----------
const BASE=TEO.map(o=>['Backup','Logs','Despliegue'].includes(o.n)?{...o,m:'n'}:o);
const OKR=['SaaS','TCO fórmula','Volumen (Docker)','Las 4 libertades','Trampas de licencias','Copyleft y la GPL'],OKP=['Contenedores','Escalabilidad','Odoo'];
const AFTER=BASE.map(o=>OKR.includes(o.n)?{...o,m:'p'}:OKP.includes(o.n)?{...o,m:'k'}:o);
const QUIZ=['Docker','TCO fórmula','Las 4 libertades','SaaS','Volumen (Docker)','Copyleft y la GPL','Trampas de licencias','Arquitectura de ERP','Vendor lock-in','Contenedores','Escalabilidad','Odoo'];
const stOf=(list,n)=>list.find(o=>o.n===n).m;
const SELIDX=BASE.map((o,i)=>QUIZ.includes(o.n)?i:-1).filter(i=>i>=0);
// ---------- piezas ----------
const rail=()=>`<rect width="56" height="${H6}" fill="#f7f7f5"/><line x1="56" x2="56" y1="0" y2="${H6}" stroke="${LINE}"/><rect x="19" y="26" width="18" height="16" rx="4" fill="none" stroke="#8a8984" stroke-width="1.6"/><line x1="26" x2="26" y1="26" y2="42" stroke="#8a8984" stroke-width="1.6"/><rect x="10" y="74" width="36" height="36" rx="9" fill="#ebebea"/><path d="M20 95 l8 -8 l8 8 v8 h-5 v-5 h-6 v5 h-5z" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><rect x="19" y="132" width="18" height="16" rx="3" fill="none" stroke="#8a8984" stroke-width="1.6"/><line x1="19" x2="37" y1="138" y2="138" stroke="#8a8984" stroke-width="1.6"/><rect x="21" y="180" width="14" height="18" rx="3" fill="none" stroke="#8a8984" stroke-width="1.6"/>`;
const xpB=(val,dark,glow)=>`<g transform="translate(${W6-40-77},22) scale(1.25)">${glow?`<rect x="-4" y="-4" width="70" height="34" rx="17" fill="${AMBER}" opacity=".55" filter="url(#gl6)"/>`:''}${xp(0,0,val,dark)}</g>`;
const crumb=parts=>`<text x="84" y="46" font-size="13" fill="${MUTE}">${parts.map((p,i)=>i===parts.length-1?`<tspan fill="${INK}" font-weight="800">${p}</tspan>`:`${p} <tspan fill="#c9c7c1">/</tspan> `).join('')}</text>`;
const rc2=(l,sub,p0,p1,dark)=>{const C=2*Math.PI*9;return `<rect width="104" height="26" rx="13" fill="${dark?'#2a2a2e':'#fff'}" ${dark?'':`stroke="${LINE}"`}/><circle cx="15" cy="13" r="9" fill="none" stroke="${dark?'#45454d':'#e8e8e6'}" stroke-width="3"/><circle cx="15" cy="13" r="9" fill="none" stroke="${BLUE}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${C*p0} ${C}" transform="rotate(-90 15 13)"/>${p1>p0?`<circle cx="15" cy="13" r="9" fill="none" stroke="#8fd0ff" stroke-width="3" stroke-linecap="round" stroke-dasharray="${C*(p1-p0)} ${C}" transform="rotate(${-90+p0*360} 15 13)"/>`:''}<text x="31" y="12" font-size="8.5" font-weight="800" fill="${dark?'#fff':INK}">${l}</text><text x="31" y="21" font-size="7.5" fill="${dark?'#9a9aa3':MUTE}">${sub}</text>`;};
const chipAt=(x,y,s,l,sub,p0,p1,dark,glow)=>`<g transform="translate(${x},${y}) scale(${s})">${glow?`<rect x="-6" y="-6" width="116" height="38" rx="19" fill="${BLUE}" opacity=".5" filter="url(#gl6)"/>`:''}${rc2(l,sub,p0,p1,dark)}</g>`;
const callout=(n,x,y,t,w)=>`<g><circle cx="${x}" cy="${y}" r="11" fill="${BLUE}"/><text x="${x}" y="${y+4}" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">${n}</text><rect x="${x+16}" y="${y-13}" width="${w}" height="26" rx="13" fill="#fff" style="filter:drop-shadow(0 3px 8px rgba(0,0,0,.25))"/><text x="${x+16+w/2}" y="${y+4}" text-anchor="middle" font-size="11" font-weight="700" fill="${INK}">${t}</text></g>`;
const SW6=(m)=>({k:'Lo sabes',p:'A medias',r:'Repasar',n:'Nuevo'}[m]);
const legend6=(x,y,dark)=>['k','p','r','n'].map((m,i)=>dot(m,x+i*92,y,5)+T(x+11+i*92,y+4,SW6(m),{a:'start',s:11,c:dark?'#9a9aa3':MUTE})).join('');
// ===================== GEN7: portátil 1366x700, ≤3 acciones por vista =====================
const CX=W6/2;
const BAR_Q=['r','p','p','r','r','r','r','r','r','p','p','p'];
const ANS=[['#ff6b5a','1',['Controlas toda la infraestructura','y los datos']],['#8b5cf6','2',['No hay que instalar ni mantener','servidores propios']],['#14b8a6','3',['Pagas una única vez,','sin cuotas']],['#f5b82e','4',['Solo funciona sin','conexión a Internet']]];
const hull=pts=>{const P=[...pts].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const lo=[],up=[];P.forEach(p=>{while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);});[...P].reverse().forEach(p=>{while(up.length>1&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p);});return lo.slice(0,-1).concat(up.slice(0,-1));};
// etiquetas sin solapes: prueba abajo, arriba, derecha, izquierda; si no cabe, no se pinta
function labelsNoOverlap(items,P,dr,fs=10.5,circ){
 const inside=b=>!circ||[[b[0],b[1]],[b[2],b[1]],[b[0],b[3]],[b[2],b[3]]].every(c=>Math.hypot(c[0]-circ[0],c[1]-circ[1])<circ[2]);
 const hit=(a,b)=>!(a[2]+3<b[0]||b[2]+3<a[0]||a[3]+3<b[1]||b[3]+3<a[1]);
 const boxes=P.map(p=>[p[0]-dr,p[1]-dr,p[0]+dr,p[1]+dr]);const placed=[];let out='';
 const pri=o=>o.cur?0:({r:1,p:2,k:3,n:4})[o.m];
 items.map((o,i)=>i).sort((a,b)=>pri(items[a])-pri(items[b])).forEach(i=>{const o=items[i],t=trunc(o.n,18),w=t.length*fs*0.6+4,x=P[i][0],y=P[i][1];
  const cands=[[x-w/2,y+dr+3,x+w/2,y+dr+3+fs+3,'m',x,y+dr+3+fs],[x-w/2,y-dr-3-fs-3,x+w/2,y-dr-3,'m',x,y-dr-6],[x+dr+4,y-fs/2-2,x+dr+4+w,y+fs/2+2,'s',x+dr+4,y+4],[x-dr-4-w,y-fs/2-2,x-dr-4,y+fs/2+2,'e',x-dr-4,y+4]];
  for(const c of cands){const b=[c[0],c[1],c[2],c[3]];if(!inside(b)||boxes.some((q,j)=>j!==i&&hit(b,q))||placed.some(q=>hit(b,q)))continue;placed.push(b);out+=`<text x="${c[5]}" y="${c[6]}" text-anchor="${c[4]==='m'?'middle':c[4]==='s'?'start':'end'}" font-size="${fs}" font-weight="${o.m==='n'?600:700}" fill="${o.m==='n'?MUTE:INK}" style="paint-order:stroke;stroke:#fcfcfb;stroke-width:3.5px;stroke-linejoin:round">${t}</text>`;break;}});
 return out;}
// ===================== GEN8: menú clic derecho + «Creating exams» =====================
const MBG='#232328',MBD='#33333a',MUT='#9a9aa3',CHP='#2c2c33',GREEN='#22c55e';
const tx=(x,y,s,o={})=>`<text x="${x}" y="${y}" text-anchor="${o.a||'start'}" font-size="${o.s||13}" font-weight="${o.w||500}" fill="${o.c||'#fff'}">${s}</text>`;
const spin=(cx,cy,r,col=BLUE,sw=3)=>{const C=2*Math.PI*r;return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-opacity=".25" stroke-width="${sw}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${C*.28} ${C}" transform="rotate(-70 ${cx} ${cy})"/>`;};
const okc=(cx,cy,r,col=GREEN)=>`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>${chk(cx,cy,r*1.5)}`;

// ---------- pantalla de repaso (oscura) ----------
function bub(x,y,label,fill,ring){return `${ring?`<circle cx="${x}" cy="${y}" r="23" fill="none" stroke="#fff" stroke-width="2.4"/>`:''}<ellipse cx="${x}" cy="${y+18}" rx="17" ry="4" fill="#000" opacity=".3"/><circle cx="${x}" cy="${y}" r="18" fill="${fill}"/><text x="${x}" y="${y+4}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">${label}</text>`;}
function reviewBase(){const RX=W6-58;let s=`<text x="40" y="50" text-anchor="middle" font-size="22" fill="#9a9aa3">✕</text>`+tx(96,48,'My tests',{s:13,w:700,c:'#9a9aa3'})+`<rect x="${CX-260}" y="45" width="520" height="6" rx="3" fill="#25252a"/>`+xpB(9,true);
 s+=`<circle cx="${RX}" cy="82" r="18" fill="#2a2a2e"/><circle cx="${RX}" cy="82" r="6" fill="#d7d7de"/><rect x="${RX-20}" y="116" width="40" height="22" rx="11" fill="#8fa8d0"/><text x="${RX}" y="131" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">‹</text>`+bub(RX,166,'•','#8fa8d0')+bub(RX,212,'UD1',BLUE)+bub(RX,258,'UD2',BLUE)+bub(RX,304,'UD3',BLUE,true)+bub(RX,350,'E',BLUE);
 s+=`<circle cx="${CX}" cy="318" r="48" fill="${GREEN}" opacity=".35" filter="url(#gl6)"/><circle cx="${CX}" cy="318" r="32" fill="${GREEN}"/>${chk(CX,318,52)}`+tx(CX,392,'Nothing to review today',{a:'middle',s:22,w:800})+tx(CX,438,'Write your notes in a subject and we\'ll turn them',{a:'middle',s:15,c:'#8f8f98'})+tx(CX,461,'into a quiz.',{a:'middle',s:15,c:'#8f8f98'});
 s+=`<rect x="${CX-196}" y="494" width="188" height="40" rx="12" fill="#2a2a2e"/>`+tx(CX-102,519,'My tests and final test',{a:'middle',s:13.5,w:700})+`<rect x="${CX}" y="494" width="176" height="40" rx="12" fill="#303034"/>`+tx(CX+88,519,'Go to my notebooks',{a:'middle',s:13.5,w:700});
 return s;}
const dimmed=()=>reviewBase()+`<rect width="${W6}" height="${H6}" fill="#000" opacity=".62"/>`;

// ---------- 1. menú de clic derecho ----------
function menuScreen(state){const RX=W6-58,by=304;let s=reviewBase();
 if(state==='menu'){const x=RX-30-268,y=by-44,w=268,h=178;
  s+=`<path d="M${x+w},${by-9} L${x+w+9},${by} L${x+w},${by+9} Z" fill="${MBG}" stroke="${MBD}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${MBG}" stroke="${MBD}" style="filter:drop-shadow(0 12px 28px rgba(0,0,0,.55))"/><rect x="${x+w-2}" y="${by-8}" width="4" height="16" fill="${MBG}"/>`;
  s+=`<circle cx="${x+24}" cy="${y+24}" r="9" fill="${BLUE}"/>`+tx(x+42,y+29,'UD3',{s:13.5,w:800})+tx(x+w-16,y+29,'13% learned',{a:'end',s:11.5,c:MUT});
  s+=`<line x1="${x+14}" x2="${x+w-14}" y1="${y+42}" y2="${y+42}" stroke="${MBD}"/>`;
  s+=`<rect x="${x+6}" y="${y+48}" width="${w-12}" height="58" rx="9" fill="#2d2d34"/><path d="M${x+26},${y+66} a8,8 0 1 1 -2,9 M${x+22},${y+60} v8 h8" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`+tx(x+46,y+70,'Reset exams',{s:14,w:800})+tx(x+46,y+87,'Reads your notes again and',{s:11.5,c:MUT})+tx(x+46,y+100,'makes new exams',{s:11.5,c:MUT});
  s+=`<g><path d="M${x+22},${y+130} h16 M${x+28},${y+127} h4 M${x+24},${y+130} l1,13 h10 l1,-13" fill="none" stroke="#ff7b72" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></g>`+tx(x+46,y+138,'Delete bubble',{s:14,w:800,c:'#ff7b72'})+tx(x+46,y+155,'Removes UD3 and its exams',{s:11.5,c:MUT});
 } else {const x=RX-30-300,y=by-62,w=300,h=150;
  s+=`<path d="M${x+w},${by-9} L${x+w+9},${by} L${x+w},${by+9} Z" fill="${MBG}" stroke="${MBD}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${MBG}" stroke="${MBD}" style="filter:drop-shadow(0 12px 28px rgba(0,0,0,.55))"/><rect x="${x+w-2}" y="${by-8}" width="4" height="16" fill="${MBG}"/>`;
  s+=tx(x+20,y+32,'Reset UD3 exams?',{s:15,w:800})+tx(x+20,y+56,'We\'ll go through your notes again and',{s:12.5,c:MUT})+tx(x+20,y+73,'make new exams. The current ones are',{s:12.5,c:MUT})+tx(x+20,y+90,'replaced.',{s:12.5,c:MUT});
  s+=`<rect x="${x+20}" y="${y+104}" width="104" height="34" rx="10" fill="${CHP}"/>`+tx(x+72,y+126,'Cancel',{a:'middle',s:13,w:700})+`<rect x="${x+134}" y="${y+104}" width="146" height="34" rx="10" fill="${BLUE}"/>`+tx(x+207,y+126,'Reset exams',{a:'middle',s:13,w:800});}
 return s;}

// ---------- datos de temas ----------
const T1=[['Spring Boot basics',3,4,1],['Bean container',3,4,1],['Dependency injection',4,5,1],['Auto-configuration',3,3,1],['application.yml',2,3,0]];
const T2=[['@RestController',3,4,1],['ResponseEntity',3,3,1],['Status codes',4,5,1],['Constructor injection',3,4,1],['Profiles (jpa · jdbc)',2,3,0]];
const ALLT=[['T1 Springboot',T1],['T2 Api Rest',T2]];
const sumOn=(k)=>ALLT.flatMap(g=>g[1]).filter(t=>t[3]).reduce((a,t)=>a+t[k],0), onN=ALLT.flatMap(g=>g[1]).filter(t=>t[3]).length;
let HEAD_LIGHT=false;
const head=(w,title,sub)=>`<circle cx="36" cy="40" r="15" fill="${BLUE}" opacity=".2"/><text x="36" y="46" text-anchor="middle" font-size="16" fill="${HEAD_LIGHT?BLUE:'#6db3ff'}">✦</text>`+tx(64,39,title,{s:21,w:800,c:HEAD_LIGHT?INK:'#fff'})+tx(64,61,sub,{s:13,c:HEAD_LIGHT?'#7a7873':MUT})+tx(w-30,44,'✕',{a:'end',s:16,c:HEAD_LIGHT?'#9a9892':MUT});
const foot=(w,y,left,sub,btn)=>`<line x1="0" x2="${w}" y1="${y}" y2="${y}" stroke="${MBD}"/>`+tx(32,y+34,left,{s:15,w:800})+tx(32,y+54,sub,{s:12,c:MUT})+`<rect x="${w-348}" y="${y+18}" width="110" height="46" rx="12" fill="${CHP}"/>`+tx(w-293,y+47,'Cancel',{a:'middle',s:14,w:700})+`<rect x="${w-226}" y="${y+18}" width="196" height="46" rx="12" fill="${BLUE}"/>`+tx(w-128,y+47,btn,{a:'middle',s:14.5,w:800});
const cbx=(x,y,on)=>on?`<rect x="${x}" y="${y}" width="20" height="20" rx="6" fill="${BLUE}"/>${chk(x+10,y+10,20)}`:`<rect x="${x+.75}" y="${y+.75}" width="18.5" height="18.5" rx="5.5" fill="none" stroke="#5a5a64" stroke-width="1.5"/>`;
const sw=(x,y,on)=>`<rect x="${x}" y="${y}" width="38" height="22" rx="11" fill="${on?BLUE:'#3a3a42'}"/><circle cx="${on?x+27:x+11}" cy="${y+11}" r="8.5" fill="#fff"/>`;

// ---------- A · lista ----------
const A={
 sel:(noun)=>{const w=720,h=664,k=noun==='cards'?2:1;let s=head(w,noun==='cards'?'Choose what to make cards on':'Choose what to practise',`We found 10 topics in UD3. Untick the ones you don't want ${noun} on.`);
  s+=tx(32,118,'Select all',{s:13,w:700,c:'#6db3ff'})+tx(104,118,'·',{c:MUT})+tx(120,118,'None',{s:13,w:700,c:'#6db3ff'})+tx(w-32,118,'2 pages',{a:'end',s:12.5,c:MUT});
  let y=136;ALLT.forEach(([g,list])=>{s+=tx(32,y+18,`${g.toUpperCase()}  ·  ${list.length} topics`,{s:11,w:800,c:'#7c7c86'});y+=28;list.forEach(t=>{const on=t[3];s+=`<rect x="20" y="${y}" width="${w-40}" height="32" rx="8" fill="${on?'#27272d':'transparent'}"/>`+cbx(32,y+6,on)+tx(66,y+21,t[0],{s:14.5,w:on?700:500,c:on?'#fff':'#6b6b75'})+tx(w-34,y+21,`~${t[k]} ${noun}`,{a:'end',s:12.5,w:600,c:on?'#c9c9d0':'#55555d'});y+=34;});y+=4;});
  s+=foot(w,h-90,`${onN} of 10 topics · ~${sumOn(k)} ${noun}`,noun==='cards'?'Added to your review cards':'Takes about a minute',`Create ${sumOn(k)} ${noun}`);return {w,h,svg:s};},
 reading:()=>{const w=620,h=470;let s=head(w,'Creating exams','Going through your notes in UD3…');
  s+=`<rect x="32" y="92" width="${w-64}" height="8" rx="4" fill="#33333a"/><rect x="32" y="92" width="${(w-64)*.62}" height="8" rx="4" fill="${BLUE}"/>`;
  [['T1 Springboot','5 topics found',1],['T2 Api Rest','reading…',0]].forEach(([n,d,done],i)=>{const y=122+i*50;s+=(done?okc(48,y+20,11):spin(48,y+20,10))+tx(72,y+25,n,{s:14.5,w:700})+tx(w-32,y+25,d,{a:'end',s:12.5,c:done?'#8fd4a8':MUT});});
  s+=tx(32,262,'TOPICS SO FAR',{s:11,w:800,c:'#7c7c86'});let cx=32,cy=276;['Spring Boot basics','Bean container','Dependency injection','Auto-configuration','application.yml','@RestController'].forEach((t,i)=>{const cw=t.length*7.4+24;if(cx+cw>w-32){cx=32;cy+=40;}s+=`<g opacity="${i>4?.45:1}"><rect x="${cx}" y="${cy}" width="${cw}" height="30" rx="15" fill="${CHP}"/>`+tx(cx+cw/2,cy+20,t,{a:'middle',s:12.5,w:600,c:'#e4e4ea'})+`</g>`;cx+=cw+8;});
  s+=`<rect x="${w-132}" y="${h-62}" width="100" height="40" rx="11" fill="${CHP}"/>`+tx(w-82,h-36,'Cancel',{a:'middle',s:13.5,w:700});return {w,h,svg:s};},
 creating:()=>{const w=620,h=540;let s=head(w,'Making your exams','8 topics · 26 exams');
  s+=`<rect x="32" y="92" width="${w-64}" height="8" rx="4" fill="#33333a"/><rect x="32" y="92" width="${(w-64)*.5}" height="8" rx="4" fill="${BLUE}"/>`+tx(w-32,124,'4 of 8',{a:'end',s:12.5,c:MUT});
  const rows=[['Spring Boot basics',2],['Bean container',2],['Dependency injection',2],['Auto-configuration',2],['@RestController',1],['ResponseEntity',0],['Status codes',0],['Constructor injection',0]];
  rows.forEach(([n,st],i)=>{const y=140+i*36;s+=(st===2?okc(48,y+14,10):st===1?spin(48,y+14,9):`<circle cx="48" cy="${y+14}" r="9" fill="none" stroke="#4a4a52" stroke-width="2"/>`)+tx(72,y+19,n,{s:14,w:st?700:500,c:st?'#fff':'#7c7c86'})+tx(w-32,y+19,st===2?'ready':st===1?'writing…':'waiting',{a:'end',s:12,c:st===2?'#8fd4a8':MUT});});
  s+=tx(32,h-42,'You can close this — we\'ll keep going and tell you when it\'s ready.',{s:12.5,c:MUT})+`<rect x="${w-132}" y="${h-62}" width="100" height="40" rx="11" fill="${CHP}"/>`+tx(w-82,h-36,'Hide',{a:'middle',s:13.5,w:700});return {w,h,svg:s};}
};

// ---------- B · burbujas ----------
const BPOS=[[75,80],[195,66],[315,90],[135,195],[258,200]];
const split2=(t)=>{if(!t.includes(' ')){const cut=t.length>10?(t.includes('-')?t.indexOf('-')+1:t.includes('.')?t.indexOf('.'):(t.search(/(?<=[a-z])(?=[A-Z])/)>0?t.search(/(?<=[a-z])(?=[A-Z])/):Math.ceil(t.length/2))):0;return cut?[t.slice(0,cut),t.slice(cut)]:[t,''];}const w=t.split(' ');if(w.length<2)return [t,''];let best=1,bd=1e9;for(let i=1;i<w.length;i++){const d=Math.abs(w.slice(0,i).join(' ').length-w.slice(i).join(' ').length);if(d<bd){bd=d;best=i;}}return [w.slice(0,best).join(' '),w.slice(best).join(' ')];};
const bubbles=(o)=>{HEAD_LIGHT=!!o.light;try{return bubblesInner(o);}finally{HEAD_LIGHT=false;}};
function bubblesInner(opts){const {noun,light,mode,k}=opts;const w=900,h=mode==='creating'?560:600;const dk=!light;
 const ink=dk?'#fff':INK,mut=dk?MUT:'#7a7873',off=dk?'#6f6f79':'#a29f98',offLine=dk?'#5a5a64':'#cfcdc6';
 let s='';
 s+=head(w,noun==='cards'?(mode==='creating'?'Making your cards':'Choose what to make cards on'):(mode==='creating'?'Making your exams':'Choose what to practise'),mode==='creating'?`${onN} topics · ~${sumOn(k)} ${noun}`:`We found 10 topics. Tap a bubble to leave it out or bring it back.`);
 let done=0;
 ALLT.forEach(([g,list],gi)=>{const x0=40+gi*430,y0=170;
  s+=tx(x0,128,g,{s:15,w:800,c:ink})+tx(x0,148,`${list.length} topics`,{s:12,c:mut});
  if(mode==='sel')s+=tx(x0+380,128,'All  ·  None',{a:'end',s:12.5,w:700,c:'#6db3ff'});
  list.forEach((t,i)=>{const [bx,by]=BPOS[i],x=x0+bx,y=y0+by,r=42+t[1]*3,on=t[3];const [a,b]=split2(t[0]);const fz=Math.max(9.5,Math.min(11.5,(2*r-18)/(Math.max(a.length,b.length)*0.62)));
   let fill=on?BLUE:'none',lines=on?'#fff':off;
   if(mode==='reading'){return;}
   if(mode==='creating'){const idx=gi*5+i;const st=!on?-1:idx<4?2:idx===4?1:0;
    if(st===-1)s+=`<g opacity=".35"><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${offLine}" stroke-width="2" stroke-dasharray="5 5"/>`+tx(x,y-(b?2:-4),a,{a:'middle',s:fz,w:700,c:off})+(b?tx(x,y+12,b,{a:'middle',s:fz,w:700,c:off}):'')+`</g>`;
    else{const C=2*Math.PI*(r+7);s+=(st===2?`<circle cx="${x}" cy="${y}" r="${r}" fill="${BLUE}"/>`:`<circle cx="${x}" cy="${y}" r="${r}" fill="${BLUE}" fill-opacity="${st===1?.35:.12}" stroke="${BLUE}" stroke-width="2" ${st===0?'stroke-dasharray="4 4"':''}/>`)
     +(st===1?`<circle cx="${x}" cy="${y}" r="${r+7}" fill="none" stroke="#8fd0ff" stroke-width="4" stroke-linecap="round" stroke-dasharray="${C*.55} ${C}" transform="rotate(-90 ${x} ${y})"/>`:'')
     +tx(x,y-(b?2:-4),a,{a:'middle',s:fz,w:700,c:'#fff'})+(b?tx(x,y+12,b,{a:'middle',s:fz,w:700,c:'#fff'}):'')
     +(st===2?`<circle cx="${x+r*.72}" cy="${y-r*.72}" r="11" fill="${GREEN}" stroke="${dk?MBG:'#fff'}" stroke-width="3"/>${chk(x+r*.72,y-r*.72,16)}`:'');}
    return;}
   s+=on?`<circle cx="${x}" cy="${y}" r="${r}" fill="${BLUE}"/>`:`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${offLine}" stroke-width="2" stroke-dasharray="5 5"/>`;
   s+=tx(x,y-(b?2:-4),a,{a:'middle',s:fz,w:700,c:on?'#fff':off})+(b?tx(x,y+12,b,{a:'middle',s:fz,w:700,c:on?'#fff':off}):'');
   if(on)s+=`<circle cx="${x+r*.72}" cy="${y-r*.72}" r="11" fill="#fff" stroke="${dk?MBG:'#fff'}" stroke-width="2"/>${chk(x+r*.72,y-r*.72,16).replace('stroke="#fff"',`stroke="${BLUE}"`)}`;
  });});
 if(mode==='reading'){ const h=520; // burbujas fantasma apareciendo
  const ghosts=[[170,250,44,1],[290,300,36,.8],[420,240,50,1],[540,310,38,.6],[660,255,42,.45],[760,320,32,.3]];
  ghosts.forEach(([x,y,r,o],i)=>{s+=`<circle cx="${x}" cy="${y}" r="${r}" fill="${i<3?BLUE:'none'}" fill-opacity="${i<3?.85*o:0}" stroke="${BLUE}" stroke-opacity="${o}" stroke-width="2" ${i<3?'':'stroke-dasharray="5 5"'}/>`;});
  s=s.replace(/<text[^>]*>(?:Choose|We found)[^<]*<\/text>/,'');
  s=head(w,noun==='cards'?'Making your cards':'Creating exams','Going through your notes…')+tx(40,130,'T1 Springboot  ✓',{s:14,w:700})+tx(40,152,'5 topics found',{s:12,c:'#8fd4a8'})+tx(470,130,'T2 Api Rest',{s:14,w:700})+tx(470,152,'reading…',{s:12,c:mut})+s.slice(s.indexOf('<circle cx="170"'));
  s+=tx(w/2,h-80,'Topics appear here as we find them',{a:'middle',s:13,c:mut});
  s+=`<rect x="40" y="${h-52}" width="${w-80}" height="7" rx="3.5" fill="${dk?'#33333a':'#e8e6e0'}"/><rect x="40" y="${h-52}" width="${(w-80)*.62}" height="7" rx="3.5" fill="${BLUE}"/>`;
  return {w,h:520,svg:s};}
 if(mode==='creating'){s+=tx(40,h-30,'You can close this — we\'ll keep going and tell you when it\'s ready.',{s:12.5,c:mut})+`<rect x="${w-132}" y="${h-62}" width="100" height="40" rx="11" fill="${dk?CHP:'#efeeea'}"/>`+tx(w-82,h-36,'Hide',{a:'middle',s:13.5,w:700,c:ink});return {w,h,svg:s};}
 // pie: resumen
 const ly=h-90;
 s+=`<line x1="0" x2="${w}" y1="${ly}" y2="${ly}" stroke="${dk?MBD:'#e8e6e0'}"/>`+tx(32,ly+36,`${onN} of 10 topics · ~${sumOn(k)} ${noun}`,{s:15,w:800,c:ink})+tx(32,ly+56,noun==='cards'?'Added to your review cards':'Takes about a minute',{s:12,c:mut});
 s+=`<rect x="${w-348}" y="${ly+18}" width="110" height="46" rx="12" fill="${dk?CHP:'#efeeea'}"/>`+tx(w-293,ly+47,'Cancel',{a:'middle',s:14,w:700,c:ink})+`<rect x="${w-226}" y="${ly+18}" width="196" height="46" rx="12" fill="${BLUE}"/>`+tx(w-128,ly+47,`Create ${sumOn(k)} ${noun}`,{a:'middle',s:14.5,w:800});
 return {w,h,svg:s};}

// ---------- C · apuntes + temas ----------
const LINES=[[['A ',null],['@RestController',0],[' class exposes the endpoints.',null]],[['Each method returns a ',null],['ResponseEntity',1],[' with its status:',null]],[['200, 201, 204, 404',2],[' — the code tells the client what happened.',null]],[['The class doesn\'t build its service: ',null],['constructor injection',3],['.',null]],[['The class says what it needs and Spring passes it.',null]],[['Profile (jpa · jdbc)',4],[': which pieces exist in this startup.',null]]];
const C={
 pane:(mode)=>{const w=1000,h=620;let s=head(w,mode==='creating'?'Making your exams':mode==='reading'?'Creating exams':'Choose what to practise',mode==='creating'?'8 topics · 26 exams':mode==='reading'?'Going through your notes in UD3…':'Topics we found in your notes. Switch off the ones you don\'t want.');
  // izquierda: apuntes
  s+=`<rect x="24" y="92" width="472" height="402" rx="14" fill="#1b1b1f" stroke="${MBD}"/>`;
  s+=`<rect x="40" y="106" width="104" height="26" rx="13" fill="#2c2c33"/>`+tx(92,124,'T1 Springboot',{a:'middle',s:11.5,w:600,c:MUT})+`<rect x="152" y="106" width="108" height="26" rx="13" fill="${BLUE}"/>`+tx(206,124,'T2 Api Rest',{a:'middle',s:11.5,w:800});
  s+=tx(44,170,'T2 Api Rest',{s:19,w:800});
  LINES.forEach((ln,li)=>{const y=206+li*34;s+=`<text x="44" y="${y}" font-size="13.5" fill="#d3d3da">`+ln.map(([t,ti])=>{if(ti===null)return `<tspan>${t.replace(/&/g,'&amp;')}</tspan>`;const on=!!T2[ti][3];const hov=ti===1&&mode==='sel';return `<tspan font-weight="700" fill="${hov?'#6db3ff':on||mode!=='sel'?'#fff':'#8a8a93'}" style="text-decoration:underline dotted ${on||mode!=='sel'?'#6db3ff':'#6a6a74'};text-decoration-thickness:${hov?3:2}px;text-underline-offset:5px">${t}</tspan>`;}).join('')+`</text>`;});
  if(mode==='reading')s+=`<rect x="25" y="${206+34*2-20}" width="470" height="34" fill="${BLUE}" opacity=".16"/><rect x="25" y="${206+34*2-20}" width="470" height="2" fill="#6db3ff"/>`;
  s+=tx(44,470,mode==='reading'?'Reading…':'Dotted underline = where each topic appears in your notes',{s:12,c:MUT});
  // derecha: temas
  s+=tx(528,112,'TOPICS · '+(mode==='reading'?'4 so far':'10'),{s:11,w:800,c:'#7c7c86'});
  let y=124;ALLT.forEach(([g,list],gi)=>{s+=tx(528,y+16,g,{s:12,w:800,c:MUT});y+=24;list.forEach((t,i)=>{const on=t[3];const hov=gi===1&&i===1&&mode==='sel';
   if(mode==='reading'){const found=gi*5+i<4;s+=found?`<rect x="520" y="${y}" width="456" height="30" rx="8" fill="#27272d"/>`+tx(536,y+20,t[0],{s:13.5,w:700})+`<rect x="${976-60}" y="${y+10}" width="44" height="10" rx="5" fill="#3a3a42"/>`:`<rect x="536" y="${y+10}" width="${120+((i*37)%90)}" height="10" rx="5" fill="#2c2c33"/>`;}
   else if(mode==='creating'){const idx=gi*5+i;const st=!on?-1:idx<4?2:idx===4?1:0;s+=`<rect x="520" y="${y}" width="456" height="30" rx="8" fill="${st===-1?'transparent':'#27272d'}"/>`+(st===2?okc(540,y+15,9):st===1?spin(540,y+15,8):st===-1?`<circle cx="540" cy="${y+15}" r="8" fill="none" stroke="#3f3f47" stroke-width="2" stroke-dasharray="3 3"/>`:`<circle cx="540" cy="${y+15}" r="8" fill="none" stroke="#4a4a52" stroke-width="2"/>`)+tx(560,y+20,t[0],{s:13.5,w:st>0?700:500,c:st===-1?'#55555d':st?'#fff':'#8a8a93'})+tx(960,y+20,st===2?'ready':st===1?'writing…':st===-1?'left out':'waiting',{a:'end',s:11.5,c:st===2?'#8fd4a8':MUT});}
   else s+=`<rect x="520" y="${y}" width="456" height="30" rx="8" fill="${hov?'#30303a':on?'#27272d':'transparent'}" ${hov?`stroke="#6db3ff"`:''}/>`+tx(536,y+20,t[0],{s:13.5,w:on?700:500,c:on?'#fff':'#6b6b75'})+tx(920-66,y+20,`~${t[1]}`,{a:'end',s:12,c:on?'#c9c9d0':'#55555d'})+sw(930,y+4,on);
   y+=33;});y+=4;});
  if(mode==='sel')s+=foot(w,h-86,`${onN} of 10 topics · ~${sumOn(1)} exams`,'Takes about a minute',`Create ${sumOn(1)} exams`);
  else s+=tx(32,h-40,mode==='reading'?'':'You can close this — we\'ll keep going and tell you when it\'s ready.',{s:12.5,c:MUT})+`<rect x="${w-132}" y="${h-62}" width="100" height="40" rx="11" fill="${CHP}"/>`+tx(w-82,h-36,mode==='creating'?'Hide':'Cancel',{a:'middle',s:13.5,w:700});
  return {w,h,svg:s};}
};

// ---------- composición ----------
const modal=(m,x,y,sc=1,light=false)=>`<g transform="translate(${x},${y}) scale(${sc})"><rect width="${m.w}" height="${m.h}" rx="20" fill="${light?'#fff':MBG}" stroke="${light?'#e4e2dc':MBD}" style="filter:drop-shadow(0 24px 60px rgba(0,0,0,${light?.18:.6}))"/>${m.svg}</g>`;
const full=(m,light)=>{const sc=Math.min(1,(H6-24)/m.h);return (light?lightPage():dimmed())+modal(m,CX-m.w*sc/2,(H6-m.h*sc)/2,sc,light);};
function lightPage(){let s=rail()+T(84,86,'T2 Api Rest',{a:'start',s:30,w:800,c:INK})+xpB(9,false);[['A @RestController class exposes the endpoints.'],['Each method returns a ResponseEntity with its status:'],['200, 201, 204, 404 — the code tells the client what happened.'],['The class doesn\'t build its service: constructor injection.']].forEach((l,i)=>s+=T(84,140+i*32,l[0],{a:'start',s:16,c:'#8a8880'}));return s+`<rect width="${W6}" height="${H6}" fill="#fff" opacity=".5"/><rect width="${W6}" height="${H6}" fill="#000" opacity=".28"/>`;}
const board=(title,sub,ms,bg='#18181b')=>`<!doctype html><html><body style="margin:0;background:#fff;font-family:Inter,Helvetica,Arial,sans-serif"><svg width="1400" height="${ms.h+120}" viewBox="0 0 1400 ${ms.h+120}" style="display:block">${DEF6}<rect width="1400" height="${ms.h+120}" fill="#f4f4f1"/><text x="30" y="40" font-size="20" font-weight="800" fill="${INK}">${title}</text><text x="30" y="64" font-size="13" fill="${MUTE}">${sub}</text>${ms.svg}</svg></body></html>`;
const story=(title,sub,items)=>{const fw=670;let x=30;let H=0;let svg='';items.forEach(([label,m])=>{const sc=Math.min(fw/m.w,1);svg+=`<text x="${x}" y="100" font-size="12" font-weight="800" fill="${INK}" letter-spacing=".5">${label}</text><rect x="${x}" y="112" width="${fw}" height="${Math.max(...items.map(i=>i[1].h*Math.min(fw/i[1].w,1)))+40}" rx="16" fill="#18181b"/>`+modal(m,x+(fw-m.w*sc)/2,132,sc);H=Math.max(H,m.h*sc);x+=fw+20;});return {svg,h:H+90};};
// ===================== GEN9: lista de A + apuntes de C =====================
function hybrid({mode,noun='exams',light=false}){
 const k=noun==='cards'?2:1,dk=!light,w=1000,h=664;
 const ink=dk?'#fff':INK,mut=dk?MUT:'#7a7873',rowOn=dk?'#27272d':'#f4f3ef',paneBg=dk?'#1b1b1f':'#faf9f6',line=dk?MBD:'#e6e4de',chipBg=dk?'#2c2c33':'#efeeea',off=dk?'#6b6b75':'#aaa7a0',txt=dk?'#d3d3da':'#4b4a45',hi=dk?'#6db3ff':BLUE;
 HEAD_LIGHT=light;
 const title=mode==='creating'?(noun==='cards'?'Making your cards':'Making your exams'):mode==='reading'?(noun==='cards'?'Making your cards':'Creating exams'):(noun==='cards'?'Choose what to make cards on':'Choose what to practise');
 const sub=mode==='creating'?`${onN} topics · ~${sumOn(k)} ${noun}`:mode==='reading'?'Going through your notes in UD3…':`Topics we found in your notes. Untick the ones you don't want ${noun} on.`;
 let s=head(w,title,sub);HEAD_LIGHT=false;
 // ---- izquierda: apuntes ----
 const L={x:24,y:96,w:464,h:462};
 s+=`<rect x="${L.x}" y="${L.y}" width="${L.w}" height="${L.h}" rx="14" fill="${paneBg}" stroke="${line}"/>`;
 [['T1 Springboot','4/5'],['T2 Api Rest','4/5']].forEach(([n,c],i)=>{const x=40+i*176,act=i===1;s+=`<rect x="${x}" y="110" width="168" height="28" rx="14" fill="${act?BLUE:chipBg}"/>`+tx(x+84,129,`${n}  ·  ${c}`,{a:'middle',s:11.5,w:act?800:600,c:act?'#fff':mut});});
 s+=tx(44,176,'T2 Api Rest',{s:19,w:800,c:ink});
 LINES.forEach((ln,li)=>{const y=212+li*34;s+=`<text x="44" y="${y}" font-size="13.5" fill="${txt}">`+ln.map(([t,ti])=>{if(ti===null)return `<tspan>${t}</tspan>`;const on=!!T2[ti][3];const hov=ti===1&&mode==='sel';const found=mode==='reading'?(li<3):true;if(!found)return `<tspan>${t}</tspan>`;
   const col=hov?hi:on||mode!=='sel'?ink:off;const ul=on||mode!=='sel'?hi:(dk?'#6a6a74':'#bdbab3');
   return `<tspan font-weight="700" fill="${col}" style="text-decoration:underline dotted ${ul};text-decoration-thickness:${hov?3:2}px;text-underline-offset:5px">${t}</tspan>`;}).join('')+`</text>`;});
 if(mode==='sel')s+=`<rect x="${L.x+1}" y="${212+34-21}" width="${L.w-2}" height="30" fill="${BLUE}" opacity=".08"/>`;
 if(mode==='reading')s+=`<rect x="${L.x+1}" y="${212+34*3-22}" width="${L.w-2}" height="32" fill="${BLUE}" opacity=".14"/><rect x="${L.x+1}" y="${212+34*3-22}" width="${L.w-2}" height="2" fill="${hi}"/>`;
 s+=tx(44,L.y+L.h-18,mode==='reading'?'Reading…':'Dotted underline = where the topic appears in your notes',{s:12,c:mut});
 // ---- derecha: lista ----
 const X=512,RW=464;
 if(mode==='sel')s+=tx(X+8,114,'Select all',{s:13,w:700,c:hi})+tx(X+78,114,'·',{c:mut})+tx(X+92,114,'None',{s:13,w:700,c:hi})+tx(X+RW,114,'10 topics',{a:'end',s:12.5,c:mut});
 else s+=tx(X+8,114,mode==='reading'?'TOPICS · 4 so far':'TOPICS',{s:11,w:800,c:'#7c7c86'});
 let y=128;
 ALLT.forEach(([g,list],gi)=>{s+=tx(X+8,y+16,`${g.toUpperCase()}  ·  ${list.length} topics`,{s:11,w:800,c:'#7c7c86'});y+=26;list.forEach((t,i)=>{const on=!!t[3],hov=gi===1&&i===1&&mode==='sel',idx=gi*5+i;
  if(mode==='sel'){s+=`<rect x="${X}" y="${y}" width="${RW}" height="32" rx="8" fill="${hov?(dk?'#30303a':'#e9f2fc'):on?rowOn:'transparent'}" ${hov?`stroke="${hi}" stroke-width="1.5"`:''}/>`+cbx(X+12,y+6,on)+tx(X+46,y+21,t[0],{s:14.5,w:on?700:500,c:on?ink:off})+tx(X+RW-14,y+21,`~${t[k]} ${noun}`,{a:'end',s:12.5,w:600,c:on?(dk?'#c9c9d0':'#6b6a64'):(dk?'#55555d':'#bdbab3')});}
  else if(mode==='reading'){const found=idx<4;s+=found?`<rect x="${X}" y="${y}" width="${RW}" height="32" rx="8" fill="${rowOn}"/>`+okc(X+22,y+16,8,BLUE)+tx(X+46,y+21,t[0],{s:14.5,w:700,c:ink})+`<rect x="${X+RW-60}" y="${y+11}" width="46" height="10" rx="5" fill="${dk?'#3a3a42':'#e4e2dc'}"/>`:`<rect x="${X+46}" y="${y+11}" width="${110+((i*41)%90)}" height="10" rx="5" fill="${dk?'#2c2c33':'#eceae4'}"/>`;}
  else{const st=!on?-1:idx<4?2:idx===4?1:0;s+=`<rect x="${X}" y="${y}" width="${RW}" height="32" rx="8" fill="${st===-1?'transparent':rowOn}"/>`+(st===2?okc(X+22,y+16,9):st===1?spin(X+22,y+16,8):st===-1?`<circle cx="${X+22}" cy="${y+16}" r="8" fill="none" stroke="${dk?'#3f3f47':'#d6d3cc'}" stroke-width="2" stroke-dasharray="3 3"/>`:`<circle cx="${X+22}" cy="${y+16}" r="8" fill="none" stroke="${dk?'#4a4a52':'#c9c6bf'}" stroke-width="2"/>`)+tx(X+46,y+21,t[0],{s:14.5,w:st>0?700:500,c:st===-1?(dk?'#55555d':'#bdbab3'):st?ink:mut})+tx(X+RW-14,y+21,st===2?'ready':st===1?'writing…':st===-1?'left out':'waiting',{a:'end',s:12,c:st===2?'#38a169':mut});}
  y+=34;});y+=4;});
 // ---- pie ----
 const fy=h-90;
 s+=`<line x1="0" x2="${w}" y1="${fy}" y2="${fy}" stroke="${line}"/>`;
 if(mode==='sel')s+=tx(32,fy+36,`${onN} of 10 topics · ~${sumOn(k)} ${noun}`,{s:15,w:800,c:ink})+tx(32,fy+56,'Click a topic in your notes or in the list to turn it on or off',{s:12,c:mut})+`<rect x="${w-348}" y="${fy+18}" width="110" height="46" rx="12" fill="${chipBg}"/>`+tx(w-293,fy+47,'Cancel',{a:'middle',s:14,w:700,c:ink})+`<rect x="${w-226}" y="${fy+18}" width="196" height="46" rx="12" fill="${BLUE}"/>`+tx(w-128,fy+47,`Create ${sumOn(k)} ${noun}`,{a:'middle',s:14.5,w:800,c:'#fff'});
 else{s+=`<rect x="32" y="${fy+24}" width="${w-64-132}" height="8" rx="4" fill="${dk?'#33333a':'#e8e6e0'}"/><rect x="32" y="${fy+24}" width="${(w-64-132)*(mode==='reading'?.4:.5)}" height="8" rx="4" fill="${BLUE}"/>`+tx(32,fy+58,mode==='reading'?'Topics get underlined in your notes as we find them':'You can close this — we\'ll keep going and tell you when it\'s ready.',{s:12.5,c:mut})+`<rect x="${w-132}" y="${fy+18}" width="100" height="40" rx="11" fill="${chipBg}"/>`+tx(w-82,fy+43,mode==='creating'?'Hide':'Cancel',{a:'middle',s:13.5,w:700,c:ink});}
 return {w,h,svg:s};}
const screenHtml=(inner,dark=true)=>doc6(inner,dark);
const OUT9=[];
const rec=(n,html,w=W6,h=H6)=>OUT9.push([n,html,w,h]);
rec('H1-lista-con-apuntes-elegir',screenHtml(full(hybrid({mode:'sel'}))));
rec('H3-tarjetas-desde-una-pagina-claro',screenHtml(full(hybrid({mode:'sel',noun:'cards',light:true}),true),false));
const st=story('',' ',[['1 · READING YOUR NOTES',hybrid({mode:'reading'})],['3 · MAKING THE EXAMS',hybrid({mode:'creating'})]]);
(async()=>{const b=await chromium.launch();
 for(const [n,html,w,h] of OUT9){const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:1.5});await p.setContent(html);await p.screenshot({path:`${OUT}/H-${n}.png`});await p.close();}
 const html=board('List + notes: reading → making the exams','Step 2 (choose topics) is the full-size file H1.',st);const p=await b.newPage({viewport:{width:1400,height:Math.round(st.h+240)},deviceScaleFactor:1.3});await p.setContent(html);await p.screenshot({path:`${OUT}/H-H2-leyendo-y-creando.png`,fullPage:true});await p.close();
 await b.close();})();
