'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const API=(window.RADAR_API_BASE||'').replace(/\/$/,'');
const color=n=>n===0?'white':n<=7?'yellow':'black';
const names={white:'BRANCO',yellow:'AMARELO',black:'PRETO'};
const dt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const parts=t=>Object.fromEntries(dt.formatToParts(new Date(t)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
const stamp=t=>{let p=parts(t);return `${p.day}/${p.month} ${p.hour}:${p.minute}:${p.second}`};
const fmt=n=>Number(n||0).toLocaleString('pt-BR');
const pct=(n,total)=>total?`${(100*n/total).toFixed(1).replace('.',',')}%`:'—';
const parse=a=>(a||[]).map(r=>({id:r.id,n:Number(r.number),ts:Date.parse(r.instant)})).filter(r=>Number.isFinite(r.ts)&&Number.isInteger(r.n)&&r.n>=0&&r.n<=14).sort((a,b)=>b.ts-a.ts);
const safe=(s)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let catalogSince=null,catalogRequest=0,catalogLoading=false;
let catalogLimit=200,catalogRows=[],analysisRows=[],previousRows=[],health=null,refreshing=false;
let recognizedPatterns=[],patternCoverage=null;
let toolMode='',selectionMode='manual',picked=new Map(),matchValue=null,chosenPattern=[],cardPattern=null;

const SNAPSHOT_KEY='radar-blitz-v304-last-good';
let lastGoodAt=0, lastHistoryWindow='';
function saveSnapshot(){try{localStorage.setItem(SNAPSHOT_KEY,JSON.stringify({at:Date.now(),catalogRows:catalogRows.slice(0,200),analysisRows,previousRows,health,window:lastHistoryWindow}))}catch(e){console.warn('Cache local indisponível',e)}}
function restoreSnapshot(){try{const s=JSON.parse(localStorage.getItem(SNAPSHOT_KEY)||'null');if(!s||!Array.isArray(s.catalogRows)||!s.catalogRows.length)return false;catalogRows=s.catalogRows.slice(0,200);alertReady=true;lastAlertId=catalogRows[0]?.id||null;analysisRows=Array.isArray(s.analysisRows)?s.analysisRows:[];previousRows=Array.isArray(s.previousRows)?s.previousRows:[];health=s.health||null;lastGoodAt=s.at||0;lastHistoryWindow=s.window||'';render();$('#synced').textContent=health?.metadata?.last_sync?stamp(Date.parse(health.metadata.last_sync)):'—';$('#coverage').textContent='Exibindo último histórico salvo neste navegador';status('DADOS SALVOS • OFFLINE');setDataAge();return true}catch(e){console.warn('Snapshot inválido',e);return false}}
function setDataAge(){const el=$('#dataAge');if(!el)return;if(!lastGoodAt){el.textContent='';return}const min=Math.max(0,Math.floor((Date.now()-lastGoodAt)/60000));el.textContent=min<1?'Dados recebidos há menos de 1 min':`Últimos dados recebidos há ${min} min`}

const whiteMark='<span class="white-emblem"><svg viewBox="0 0 36 36" aria-hidden="true"><rect x="5" y="5" width="26" height="26" rx="6" fill="#f2c62f"/><path d="M20 7 11 20h7l-3 9 12-16h-8l4-6z" fill="#111"/></svg></span>';
const stone=(r,mark='')=>`<span class="stone ${color(r.n)} ${mark?'pattern-'+mark:''}" title="${stamp(r.ts)} • ${r.n}${mark?' • padrão '+(mark==='selected'?'selecionado':mark==='hit'?'confirmado':mark==='watch'?'em observação':'sem branco nas 5 rodadas'):''}">${r.n===0?whiteMark:r.n}</span>`;
async function get(path){const r=await fetch(API+path,{cache:'no-store'});if(!r.ok)throw Error(`API ${r.status}`);return r.json()}
function status(msg,ok=false){$('#status').textContent='● '+msg;$('#status').classList.toggle('ok',ok)}
function windowDates(){let now=new Date(),h=$('#period').value;if(h==='custom'){
 const a=new Date($('#start').value),b=new Date($('#end').value);if(!Number.isFinite(+a)||!Number.isFinite(+b)||b<=a)throw Error('Selecione um período válido');if(b-a>31*86400000)throw Error('Máximo de 31 dias por consulta');return [a,b]}
 // Janela estável de 5 minutos: consultas idênticas podem aproveitar o cache compartilhado.
 const hours=Number(h),bucket=hours>=24?1800000:hours>=6?900000:300000;
 const anchor=new Date(Math.floor(now.getTime()/bucket)*bucket);return [new Date(anchor-hours*3600000),anchor]}
async function loadHistory(start,end){let all=[];for(let page=0;page<110;page++){
 const j=await get(`/api/history?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}&page=${page}`);
 all.push(...(j.data||[]));if(!j.has_more)break;if(page===109)throw Error('Período excedeu limite de paginação; reduza o intervalo');
 }return parse(all)}
function renderAutoPoint(){const el=$('#autoPoint'),p=health?.auto_point;if(!el)return;const active=p&&typeof p.minute==='string'&&/^\d{2}:\d{2}$/.test(p.minute)&&Number(p.end_at)>Date.now()&&Date.now()-Date.parse(health.latest||0)<90000&&catalogRows[0]&&Date.now()-catalogRows[0].ts<90000;el.textContent=active?p.minute:'—';$('#autoPointStatus').textContent=active?'UTILIZAR MARGEM DE 1 MINUTO':'Aguardando próximo ponto';}
function renderDailyWhites(){const el=$('#dailyWhiteCount'),note=$('#dailyWhiteStatus');if(!el||!note)return;const day=new Date(Date.now()-3*3600000).toISOString().slice(0,10),d=health?.daily_whites;const valid=d?.day===day&&Number.isSafeInteger(d.count)&&d.count>=0;el.textContent=valid?fmt(d.count):'—';note.textContent=valid?(Date.now()-Date.parse(health?.latest||0)>90000?'Última contagem registrada':'Desde 00:00'):'Aguardando contagem';}
function metric(rows){renderDailyWhites();const first=catalogRows[0];$('#lastStone').innerHTML=first?stone(first):'—';$('#lastTime').textContent=first?stamp(first.ts):'—';const w=catalogRows.findIndex(x=>x.n===0);$('#recovery').textContent=w<0?'≥ '+catalogRows.length:w;const indexes=catalogRows.map((r,i)=>r.n===0?i:-1).filter(i=>i>=0).slice(0,5);let gaps=indexes.slice(1).map((x,i)=>x-indexes[i]);$('#avgWhite').textContent=gaps.length?(gaps.reduce((a,b)=>a+b,0)/gaps.length).toFixed(1).replace('.',','):'—';}
function frequencies(rows){const n=rows.length;$('#freqN').textContent=fmt(n)+' rodadas';$('#freq').innerHTML=['black','yellow','white'].map(c=>{let k=rows.filter(r=>color(r.n)===c).length;return `<div class="freqline"><b>${names[c]}</b><div class="track"><div class="fill ${c}" style="width:${n?100*k/n:0}%"></div></div><strong>${fmt(k)} <small>${pct(k,n)}</small></strong></div>`}).join('')}
function flow(rows){const size=Number($('#flowScale').value)*60000, counts=new Map();for(const r of rows){const k=Math.floor(r.ts/size)*size;const a=counts.get(k)||{n:0,w:0};a.n++;a.w+=+(r.n===0);counts.set(k,a);}const end=rows.length?Math.floor(rows[0].ts/size)*size:Math.floor(Date.now()/size)*size;const start=end-24*size,values=Array.from({length:24},(_,i)=>{const t=start+i*size,a=counts.get(t);return {t,v:a?.w||0,valid:!!a&&a.n>=2*size/60000};}),max=Math.max(1,...values.map(a=>a.v));if($('#radarFlowMode').value==='line'){const coords=values.map((a,i)=>a.valid?`${20+i*28},${165-140*a.v/max}`:null);let paths=[],run=[];for(const c of coords){if(c)run.push(c);else if(run.length){paths.push(run);run=[];}}if(run.length)paths.push(run);$('#flow').innerHTML=`<svg viewBox="0 0 690 195" role="img" aria-label="Fluxo de brancos por janela"><path d="M20 165H670 M20 95H670 M20 25H670" stroke="var(--border)" fill="none"/>${paths.map(p=>`<polyline points="${p.join(' ')}" stroke="var(--accent)" stroke-width="3" fill="none"/>`).join('')}${coords.map((c,i)=>c?`<circle cx="${c.split(',')[0]}" cy="${c.split(',')[1]}" r="3" fill="var(--accent)"><title>${stamp(values[i].t)} • ${values[i].v} brancos</title></circle>`:'').join('')}${values.map((a,i)=>i%4===0?`<text x="${20+i*28}" y="188" fill="var(--muted)" font-size="11">${parts(a.t).hour}:${parts(a.t).minute}</text>`:'').join('')}</svg>`;return;}$('#flow').innerHTML=values.map((a,i)=>`<div class="plotitem" title="${stamp(a.t)} • ${a.valid?a.v+' brancos':'cobertura incompleta'}"><span class="bar ${a.valid?'':'unknown'}" style="height:${a.valid?Math.max(3,100*a.v/max):5}%"></span><small>${i%4===0?parts(a.t).hour+':'+parts(a.t).minute:''}</small></div>`).join('');}
function transitions(rows){const a=[...rows].reverse(),cs=['black','yellow','white'],m=Object.fromEntries(cs.map(c=>[c,Object.fromEntries(cs.map(d=>[d,0]))]));for(let i=1;i<a.length;i++)m[color(a[i-1].n)][color(a[i].n)]++;$('#transitions').innerHTML=`<table><thead><tr><th>DE ↓ / PARA →</th>${cs.map(c=>`<th>${names[c]}</th>`).join('')}</tr></thead><tbody>${cs.map(c=>{let total=Object.values(m[c]).reduce((a,b)=>a+b,0);return `<tr><th>${names[c]}</th>${cs.map(d=>`<td>${m[c][d]}<small>${pct(m[c][d],total)}</small></td>`).join('')}</tr>`}).join('')}</tbody></table>`}
function heat(rows){const cnt=Array(24).fill(0),exposure=Array(24).fill(0);for(const r of rows){let h=Number(parts(r.ts).hour);exposure[h]++;if(r.n===0)cnt[h]++}const max=Math.max(1,...cnt);$('#heat').innerHTML=cnt.map((v,i)=>`<div class="heatcell" title="${String(i).padStart(2,'0')}h • ${v} brancos / ${exposure[i]} rodadas" style="--intensity:${exposure[i]?0.13+0.87*v/max:0}"><b>${String(i).padStart(2,'0')}h</b><strong>${exposure[i]?v:'—'}</strong><small>${exposure[i]?exposure[i]+' giros':'sem dados'}</small></div>`).join('')}
function numbers(rows){let count=Array(15).fill(0);rows.forEach(r=>count[r.n]++);const max=Math.max(1,...count);$('#numbers').innerHTML=count.map((v,i)=>`<div class="barline"><span>${String(i).padStart(2,'0')}</span><div class="track"><div class="fill ${color(i)}" style="width:${100*v/max}%"></div></div><b>${v}</b></div>`).join('')}
function comparison(now,prev){const a=now.length,b=prev.length;$('#comparison').innerHTML=['white','yellow','black'].map(c=>{let x=now.filter(r=>color(r.n)===c).length,y=prev.filter(r=>color(r.n)===c).length;return `<div class="stat"><small>${names[c]}</small><strong>${pct(x,a)}</strong><span>B: ${pct(y,b)}</span></div>`}).join('')+`<div class="stat"><small>AMOSTRA</small><strong>${fmt(a)}</strong><span>B: ${fmt(b)}</span></div>`}
function blockKey(t){const p=parts(t);return `${p.year}-${p.month}-${p.day}T${p.hour}:${String(Math.floor(+p.minute/10)*10).padStart(2,'0')}`}
function strongLines(rows){
 const groups=Array.from({length:6},(_,i)=>({start:i*10,whites:0,total:0}));
 for(const r of rows){const m=Number(parts(r.ts).minute);const g=groups[Math.floor(m/10)];g.total++;if(r.n===0)g.whites++}
 const ranked=groups.sort((a,b)=>b.whites-a.whites||(b.total?b.whites/b.total:0)-(a.total?a.whites/a.total:0));
 const max=Math.max(1,...ranked.map(g=>g.whites));
 $('#strongLines').innerHTML=ranked.map((g,i)=>`<div class="barline"><span>${i+1}º ${String(g.start).padStart(2,'0')}–${String(g.start+9).padStart(2,'0')}</span><div class="track"><div class="fill yellow" style="width:${100*g.whites/max}%"></div></div><b>${g.whites} ⚪ <small>${pct(g.whites,g.total)} • ${g.total} rod.</small></b></div>`).join('');
}
function patternKey(a){return a.join('>')}
function patternMarks(rows){
 const selected=new Set(cardPattern?[cardPattern]:[]);const marks=new Map();
 const a=[...rows].reverse();
 for(let i=0;i<a.length;i++)for(const len of [2,3]){
  if(i+len>a.length)continue;const key=patternKey(a.slice(i,i+len).map(r=>r.n));if(!selected.has(key))continue;
  const next=a.slice(i+len,i+len+5);const complete=next.length===5;
  const hit=next.some(r=>r.n===0);const state=hit?'hit':complete?'miss':'watch';
  for(let j=i;j<i+len;j++){const id=String(a[j].id),prev=marks.get(id);if(!prev||({hit:3,watch:2,miss:1}[state]>{hit:3,watch:2,miss:1}[prev]))marks.set(id,state)}
 }
 return marks;
}
function showPatterns(){
 const el=$('#patternList');const summary=$('#patternSummary');if(!recognizedPatterns.length){el.innerHTML='<div class="emptymsg">Nenhum padrão com amostra suficiente identificado.</div>';return}
 const st=n=>`<span class="mini-pattern-stone ${color(n)}">${n===0?'⚡':n}</span>`;
 el.innerHTML=recognizedPatterns.slice(0,5).map(p=>`<button type="button" class="pattern-item" data-pattern="${safe(p.key)}" aria-pressed="${cardPattern===p.key}"><div class="pattern-stones">${p.numbers.map(st).join('<span class="pattern-arrow">›</span>')}</div><div class="pattern-count"><strong>${p.recentHits}/${p.recentTotal} <small>3H</small></strong><span>${pct(p.hits,p.total)} global • ${p.hits}/${p.total}</span></div></button>`).join('');
 summary.textContent=`${recognizedPatterns.length} padrões qualificados • últimas 3 horas vs. ${patternCoverage?.scanned?.toLocaleString('pt-BR')||'—'} rodadas históricas${patternCoverage?.truncated?' (histórico parcial; limite de segurança)':''}`;
}
async function loadPatterns(){try{const r=await get('/api/patterns');recognizedPatterns=(r.patterns||[]).slice(0,5);patternCoverage=r.coverage;showPatterns();catalog(catalogRows)}catch(e){if(!recognizedPatterns.length)$('#patternSummary').textContent='Padrões indisponíveis. Verifique se o Worker V3.0.7 foi publicado.'}}
// V3.1.16: presentation preferences only; round IDs and timestamps remain unchanged.
const catalogViewRead=(key,allowed,fallback)=>{try{const v=localStorage.getItem(key);return allowed.includes(v)?v:fallback}catch{return fallback}};
let catalogStyle='tip',catalogLayout=catalogViewRead('rb-catalog-layout',['fixed','flow'],'fixed');
function setupCatalogDisplay(){const a=$('#catalogStyle'),b=$('#catalogLayout');if(!a||!b)return;a.value=catalogStyle;b.value=catalogLayout;const change=()=>{catalogStyle=a.value==='radar'?'radar':'tip';catalogLayout=b.value==='flow'?'flow':'fixed';try{localStorage.setItem('rb-catalog-style',catalogStyle);localStorage.setItem('rb-catalog-layout',catalogLayout)}catch{}catalog(catalogRows)};a.addEventListener('change',change);b.addEventListener('change',change);}
// V3.1.17: private manual annotations of future slots. Never included in official rows or statistics.
const MARK_KEY='rb-catalog-manual-v1', LINE_KEY='rb-catalog-future-lines';
const MARK_CHOICES=['A','P','B','A/B','P/B'];
const minuteMs=t=>Math.floor(t/60000)*60000, blockMs=t=>Math.floor(t/600000)*600000;
const slotKey=(minute,position)=>`${minute}:${position}`;
let manualMarks={}, futureLines=0, openSlot=null;
function readFuturePreferences(){try{const data=JSON.parse(localStorage.getItem(MARK_KEY)||'{}');if(data&&typeof data==='object'&&!Array.isArray(data)){const cutoff=Date.now()-7*86400000;for(const [k,v] of Object.entries(data)){const m=Number(k.split(':')[0]);if(/^\d+:[01]$/.test(k)&&m>=cutoff&&m<Date.now()+3600000&&MARK_CHOICES.includes(v?.choice)&&Number.isFinite(v.created))manualMarks[k]={choice:v.choice,created:v.created};}}futureLines=Math.max(0,Math.min(3,Math.floor(Number(localStorage.getItem(LINE_KEY))||0)));}catch{}}
readFuturePreferences();
function saveFuturePreferences(){try{localStorage.setItem(MARK_KEY,JSON.stringify(manualMarks));localStorage.setItem(LINE_KEY,String(futureLines));}catch{}}
function formatMinute(t){const p=parts(t);return p.hour+':'+p.minute;}
function groupCatalogRows(rows){const groups=new Map();for(const r of rows){const m=minuteMs(r.ts);if(!groups.has(m))groups.set(m,[]);groups.get(m).push(r);}for(const arr of groups.values())arr.sort((a,b)=>a.ts-b.ts||String(a.id).localeCompare(String(b.id)));return groups;}
function markMatches(choice,n){const c=n===0?'B':n<=7?'A':'P';return choice.split('/').includes(c);}
function eligibleSlot(minute,position,groups,now=Date.now()){if(!Number.isFinite(minute)||![0,1].includes(position))return false;const newest=catalogRows[0];if(!newest||now-newest.ts>90000||newest.ts>now+5000)return false;if(minute<minuteMs(now)||minute>blockMs(newest.ts)+futureLines*600000+9*60000)return false;return !(groups.get(minute)||[])[position];}
function realMark(r,minute,position,groups){const key=slotKey(minute,position),m=manualMarks[key];if(!m||r.ts<m.created)return '';const arr=groups.get(minute)||[];if(arr.length!==2||arr[0].ts===arr[1].ts)return '';return markMatches(m.choice,r.n)?'manual-match':'manual-miss';}
function makeSlot(r,mark,minute,pos,groups,tile){const key=slotKey(minute,pos),m=manualMarks[key],canMark=!r&&eligibleSlot(minute,pos,groups);let body;if(r){body=catalogStone(r,mark,'');const outcome=realMark(r,minute,pos,groups);if(outcome){body=body.replace('data-round=',`data-future-slot="${key}" data-round=`).replace('class="stone ','class="stone '+outcome+' ').replace(' title="',' title="Marcação '+safe(m.choice)+' • '+(outcome==='manual-match'?'Corresponde':'Não corresponde')+' • ');}if(catalogStyle==='tip'&&r.n!==0)body=body.replace('>'+r.n+'</span>','><span class="tip-number">'+r.n+'</span></span>');}else{const visible=m&&minute>=minuteMs(Date.now());const classes=visible?'stone manual-pending manual-'+m.choice.replace('/','-'):'stone empty';const label=visible?m.choice:'·';body=canMark?`<button type="button" class="${classes} manual-slot" data-future-slot="${key}" aria-label="Marcar ${formatMinute(minute)}, posição ${pos+1}${visible?', '+safe(m.choice):''}" title="Marcar ${formatMinute(minute)} • ${pos+1}ª posição">${label}</button>`:`<span class="${classes}" title="${formatMinute(minute)} • sem resultado confirmado">${label}</span>`;}return tile?`<div class="catalog-tile">${body}<span class="tile-time">${formatMinute(minute)}</span></div>`:body;}
function shareableFutureMarks(now=Date.now()){const groups=groupCatalogRows(mergeCatalogRows(catalogRows,liveRows));return Object.entries(manualMarks).map(([key,m])=>{const [minute,position]=key.split(':').map(Number);return {minute,position,choice:m.choice};}).filter(m=>m.minute>minuteMs(now)&&MARK_CHOICES.includes(m.choice)&&eligibleSlot(m.minute,m.position,groups,now)).sort((a,b)=>a.minute-b.minute||a.position-b.position);}
function syncFutureShare(){const b=$('#futureShare');if(!b)return;const chat=window.RadarFutureChat;const allowed=!!chat?.isAdmin();b.hidden=!allowed;b.disabled=!allowed||!chat.ready()||!shareableFutureMarks().length;$('#futureShareStatus').hidden=!allowed||!$('#futureShareStatus').textContent;}
function updateFutureButtons(){syncFutureShare();const add=$('#futureAdd'),remove=$('#futureRemove'),label=$('#futureCount');if(add)add.disabled=futureLines>=3||!catalogRows.length;if(remove)remove.disabled=futureLines===0;if(label)label.textContent=`${futureLines}/3`;$('#futureClearAll').disabled=!Object.keys(manualMarks).length;}
function closeFutureMenu(){const d=$('#futureMenu');openSlot=null;if(d?.open)d.close();}
function openFutureMenu(btn){const key=btn.dataset.futureSlot,[minute,pos]=key.split(':').map(Number),groups=groupCatalogRows(mergeCatalogRows(catalogRows,liveRows));const future=eligibleSlot(minute,pos,groups);if(!future&&!manualMarks[key])return;const d=$('#futureMenu');d.querySelector('.future-choice-list').hidden=!future;openSlot=key;$('#futureMenuTitle').textContent=`${formatMinute(minute)} • ${pos+1}ª posição`;d.showModal();const r=btn.getBoundingClientRect(),dr=d.getBoundingClientRect(),w=window.innerWidth,h=window.innerHeight;d.style.left=Math.max(8,Math.min(w-dr.width-8,r.left+r.width/2-dr.width/2))+'px';const below=r.bottom+7;d.style.top=Math.max(8,Math.min(h-dr.height-8,below+dr.height<=h?below:r.top-dr.height-7))+'px';}
function setupFutureMarks(){window.addEventListener('radar-future-chat-state',syncFutureShare);$('#futureShare').onclick=()=>{const marks=shareableFutureMarks();const chat=window.RadarFutureChat;if(!chat?.isAdmin()||!chat.ready()||!marks.length)return;const preview=marks.map(m=>`${stamp(m.minute).slice(0,11)} • ${m.position+1}ª posição • ${m.choice}`).join('\n');if(confirm('Compartilhar estas marcações futuras com toda a Comunidade?\n\n'+preview)){const current=shareableFutureMarks();if(JSON.stringify(current)!==JSON.stringify(marks)){alert('As marcações disponíveis mudaram. Confira e tente novamente.');return;}chat.publish(marks);}};const d=$('#futureMenu');$('#futureAdd').onclick=()=>{futureLines=Math.min(3,futureLines+1);saveFuturePreferences();catalog(catalogRows);};$('#futureRemove').onclick=()=>{futureLines=Math.max(0,futureLines-1);saveFuturePreferences();catalog(catalogRows);};$('#catalog').addEventListener('click',e=>{const b=e.target.closest('[data-future-slot]');if(b&&(!b.hasAttribute('data-round')||!toolMode))openFutureMenu(b);});$('#catalog').addEventListener('keydown',e=>{const b=e.target.closest('[data-future-slot][data-round]');if(b&&!toolMode&&['Enter',' '].includes(e.key)){e.preventDefault();openFutureMenu(b);}});$('#futureClearAll').onclick=()=>{if(Object.keys(manualMarks).length&&confirm('Limpar todas as suas marcações, inclusive os contornos já conferidos?')){manualMarks={};saveFuturePreferences();catalog(catalogRows);}};d.addEventListener('click',e=>{const button=e.target.closest('[data-future-choice]');if(button&&openSlot){const [minute,pos]=openSlot.split(':').map(Number),groups=groupCatalogRows(mergeCatalogRows(catalogRows,liveRows));const choice=button.dataset.futureChoice;if(choice==='clear'){delete manualMarks[openSlot];saveFuturePreferences();}else if(eligibleSlot(minute,pos,groups)&&MARK_CHOICES.includes(choice)){manualMarks[openSlot]={choice,created:Date.now()};saveFuturePreferences();}closeFutureMenu();catalog(catalogRows);return;}if(e.target===d||e.target.closest('#futureMenuClose'))closeFutureMenu();});d.addEventListener('close',()=>{openSlot=null;});}
window.RadarLatestRounds=()=>mergeCatalogRows(liveRows.slice(0,20),catalogRows.slice(0,20)).slice(0,20);
function catalog(rows){window.dispatchEvent(new CustomEvent("rb-v4-rounds",{detail:mergeCatalogRows(liveRows.slice(0,20),rows.slice(0,20)).slice(0,20)}));const host=$('#catalog');host.classList.toggle('catalog-tip',catalogStyle==='tip');host.classList.toggle('catalog-flow',catalogLayout==='flow');updateTool();updateFutureButtons();const marks=toolMarks(rows),groups=groupCatalogRows(rows),allGroups=groupCatalogRows(mergeCatalogRows(rows,liveRows));const rowKeys=new Set(rows.map(r=>blockMs(r.ts)));const latest=rows[0];const anchor=latest?blockMs(latest.ts):null;let html='';const useTip=catalogStyle==='tip',fixed=catalogLayout==='fixed';
// Future rows are anchored to the latest genuine round; no synthetic round IDs are created.
if(anchor!==null){for(let i=1;i<=futureLines;i++)rowKeys.add(anchor+i*600000);}
function fixedRow(base){const cells=Array.from({length:10},(_,i)=>{const minute=base+i*60000,arr=groups.get(minute)||[],full=allGroups.get(minute)||[];const slots=[0,1].map(j=>{const r=full[j]&&arr.some(x=>x.id===full[j].id)?full[j]:undefined;return makeSlot(r,r?marks.get(String(r.id))||'':'',minute,j,allGroups,useTip);}).join('');return useTip?`<div class="tip-pair">${slots}</div>`:`<div class="minute"><span class="minute-label">${formatMinute(minute).slice(3)}</span><div class="pair">${slots}</div></div>`;}).join('');const extra=base>anchor?' future-row':'';return useTip?`<div class="tip-fixed-row${extra}">${cells}</div>`:`<div class="catalogrow${extra}"><div class="rowtime">${formatMinute(base)}</div><div class="minutes">${cells}</div></div>`;}
if(fixed){html=[...rowKeys].sort((a,b)=>b-a).map(fixedRow).join('');}else{const showFuture=anchor!==null&&futureLines>0;if(showFuture)html=[...rowKeys].filter(b=>b>=anchor).sort((a,b)=>b-a).map(fixedRow).join('');html+='<div class="catalog-flow-grid">'+rows.filter(r=>!showFuture||blockMs(r.ts)<anchor).map(r=>{const m=minuteMs(r.ts),j=(allGroups.get(m)||[]).findIndex(x=>x.id===r.id);return makeSlot(r,marks.get(String(r.id))||'',m,j,allGroups,true);}).join('')+'</div>';}
host.innerHTML=rows.length?html:'<div class="emptymsg">Ainda não existem rodadas armazenadas.</div>';$('#catalogFoot').textContent=`${rows.length} rodadas reais disponíveis • ${fixed?'Coluna fixa • pares por minuto':'Corrido • mais recente primeiro'} • até ${catalogLimit} solicitadas`;}

function stat(label,value,detail=''){return `<div class="stat"><small>${label}</small><strong>${value}</strong><span>${detail}</span></div>`}
function gapsOf(rows){const a=[...rows].reverse(),idx=a.map((r,i)=>r.n===0?i:-1).filter(i=>i>=0);return idx.slice(1).map((x,i)=>x-idx[i]-1)}
function percentile(sorted,p){if(!sorted.length)return null;return sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*p))]}
function recoveryAnalysis(rows){const gaps=gapsOf(rows).sort((a,b)=>a-b),r=catalogRows.findIndex(x=>x.n===0);const current=r<0?'≥ '+catalogRows.length:String(r);$('#recoveryAnalysis').innerHTML=stat('SEM BRANCO AGORA',current,'rodadas desde o último branco')+stat('MEDIANA',gaps.length?percentile(gaps,.5):'—',gaps.length+' intervalos completos')+stat('PERCENTIL 75',gaps.length?percentile(gaps,.75):'—','rodadas sem branco')+stat('PERCENTIL 90',gaps.length?percentile(gaps,.9):'—','rodadas sem branco')}
function minuteAnalysis(rows){const w=Array(60).fill(0),ex=Array(60).fill(0);rows.forEach(r=>{const m=+parts(r.ts).minute;ex[m]++;if(r.n===0)w[m]++});const max=Math.max(1,...w);$('#minuteAnalysis').innerHTML=w.map((n,i)=>`<div class="minute-cell" title="${String(i).padStart(2,'0')} min • ${n} brancos em ${ex[i]} rodadas" style="--heat:${ex[i]?(.1+.85*n/max):0}"><small>${String(i).padStart(2,'0')}</small><b>${ex[i]?n:'—'}</b></div>`).join('')}
function whitePatterns(rows){const a=[...rows].reverse(),runs=[];let len=0,mirror=0,tooth=0;for(let i=0;i<a.length;i++){if(a[i].n===0){len++;if(i>=2&&a[i-2].n===0&&a[i-1].n!==0)mirror++;if(i>=3&&a[i-3].n===0&&a[i-2].n!==0&&a[i-1].n!==0)tooth++}else if(len){runs.push(len);len=0}}if(len)runs.push(len);$('#whitePatterns').innerHTML=stat('BRANCO SIMPLES',runs.filter(x=>x===1).length,'sequências isoladas')+stat('DUPLOS',runs.filter(x=>x===2).length,'sequências de 2')+stat('TRIPLOS',runs.filter(x=>x===3).length,'sequências de 3')+stat('4 OU MAIS',runs.filter(x=>x>=4).length,'sequências longas')+stat('ESPELHADOS',mirror,'1 rodada entre brancos')+stat('DENTADOS',tooth,'2 rodadas entre brancos')}
function deviations(rows){const n=rows.length;$('#deviations').innerHTML=[['BRANCO',0,1/15],['AMARELO',1,7/15],['PRETO',2,7/15]].map(([name,id,p])=>{const k=rows.filter(r=>(r.n===0?0:r.n<=7?1:2)===id).length,observed=n?k/n:0,delta=n?(observed-p)*100:0;return stat(name,n?`${delta>=0?'+':''}${delta.toFixed(2).replace('.',',')} pp`:'—',n?`${pct(k,n)} observado • ${(p*100).toFixed(2).replace('.',',')}% teórico`:'Sem amostra')}).join('')}
function payingStones(rows){const a=[...rows].reverse(),counts=Array(15).fill(0),windows=Array(15).fill(0);let whites=0,complete=0;for(let i=0;i<a.length;i++){if(a[i].n!==0)continue;whites++;if(i>=5)complete++;const seen=new Set();for(let j=Math.max(0,i-5);j<i;j++){counts[a[j].n]++;seen.add(a[j].n)}seen.forEach(n=>windows[n]++)}const top=counts.map((count,n)=>({n,count,windows:windows[n]})).sort((x,y)=>y.count-x.count||x.n-y.n).slice(0,3);$('#payingStones').innerHTML=top.some(x=>x.count>0)?top.map((x,i)=>`<div class="paying-card"><span class="rank">#${i+1}</span>${stone({n:x.n,ts:Date.now()})}<strong>${x.count}×</strong><small>${x.windows} de ${whites} brancos • ${pct(x.windows,whites)}</small></div>`).join(''):'<div class="emptymsg">Aguardando brancos com rodadas anteriores no período.</div>';$('#payingFoot').textContent=`${whites} brancos no período • ${complete} com 5 rodadas anteriores no período • conta ocorrências (inclusive pedra 0), janelas sobrepostas permitidas. As primeiras janelas podem ter menos de 5 rodadas.`}
const COLLAPSE_KEY='rb301_panels_closed';let closedPanels={};try{closedPanels=JSON.parse(localStorage.getItem(COLLAPSE_KEY)||'{}')}catch{}
function setupCollapse(){document.querySelectorAll('.panels > .panel').forEach((panel,i)=>{const head=panel.querySelector('.panelhead');if(!head)return;const key='310-'+(panel.querySelector('h2')?.textContent||i);panel.classList.toggle('collapsed',!!closedPanels[key]);const b=document.createElement('button');b.type='button';b.className='collapse-toggle';b.setAttribute('aria-label','Recolher ou expandir ferramenta');b.setAttribute('aria-expanded',String(!closedPanels[key]));b.textContent=closedPanels[key]?'＋ EXPANDIR':'－ RECOLHER';b.addEventListener('click',()=>{const closed=panel.classList.toggle('collapsed');closedPanels[key]=closed;b.textContent=closed?'＋ EXPANDIR':'－ RECOLHER';b.setAttribute('aria-expanded',String(!closed));try{localStorage.setItem(COLLAPSE_KEY,JSON.stringify(closedPanels))}catch{}});head.append(b)});}
// V3.1.11: optional local notifications for actual catalogued results, never predictions.
const WHITE_SOUND_KEY='rb-white-sound',WHITE_NOTIFY_KEY='rb-white-notify',WHITE_CHOICE_KEY='rb-white-sound-choice';
function readWhiteChoice(){try{return localStorage.getItem(WHITE_CHOICE_KEY)==='cash'?'cash':'voice'}catch{return 'voice'}}
let whiteChoice=readWhiteChoice();
const whitePrefGet=k=>{try{return localStorage.getItem(k)==='1'}catch{return false}},whitePrefSet=(k,v)=>{try{localStorage.setItem(k,v?'1':'0')}catch{}};
let whiteSound=whitePrefGet(WHITE_SOUND_KEY),whiteNotify=whitePrefGet(WHITE_NOTIFY_KEY),whiteAudioEl=null,whiteAudioAttempt=0,whiteReg=null,whiteRegPromise=null,whiteEventBaseline=false;
function whitePrefMessage(t){const el=$('#whitePrefStatus');if(el)el.textContent=t;}
function whitePrefsUI(){const a=$('#whiteSoundToggle'),b=$('#whiteNotifyToggle'),test=$('#whiteSoundTest');if(!a||!b)return;const soundSupported=whiteVoiceSupported(),notifySupported='Notification' in window;a.disabled=!soundSupported;test.disabled=!soundSupported;const choice=$('#whiteSoundChoice');if(choice){choice.value=whiteChoice;choice.disabled=!soundSupported;}b.disabled=!notifySupported;a.textContent='Som: '+(whiteSound?'ligado':'desligado');a.setAttribute('aria-pressed',String(whiteSound));b.textContent='Notificações: '+(whiteNotify?'ligadas':'desligadas');b.setAttribute('aria-pressed',String(whiteNotify));}
// V3.1.14: native HTML media playback, called synchronously from the user's tap.
function whiteVoiceSupported(){return typeof Audio==='function';}
function getWhiteAudio(){if(!whiteAudioEl){const audio=new Audio();audio.preload='auto';audio.src=new URL(whiteChoice==='cash'?'dinheiro.mp3?v=31116':'branco.mp3',document.baseURI).href;audio.setAttribute('playsinline','');audio.volume=1;whiteAudioEl=audio;}return whiteAudioEl;}
function changeWhiteChoice(value){const next=value==='cash'?'cash':'voice';if(next!==whiteChoice){stopWhiteVoice();whiteAudioEl=null;whiteChoice=next;}try{localStorage.setItem(WHITE_CHOICE_KEY,whiteChoice)}catch{}whitePrefsUI();}
function stopWhiteVoice(){whiteAudioAttempt++;if(whiteAudioEl){whiteAudioEl.pause();try{whiteAudioEl.currentTime=0;}catch{}}}
function playWhiteTone(test=false){
  if(!whiteVoiceSupported())return Promise.resolve(false);
  let audio,attempt;
  try{
    audio=getWhiteAudio();
    if(!test&&!audio.paused&&!audio.ended)return Promise.resolve(true);
    attempt=++whiteAudioAttempt;
    if(test){audio.pause();try{audio.currentTime=0;}catch{}}
    else if(audio.ended){try{audio.currentTime=0;}catch{}}
    // IMPORTANT: no await, fetch, or timer before play() in a click handler.
    const playback=audio.play();
    return Promise.resolve(playback).then(()=>{
      if(attempt!==whiteAudioAttempt)return false;
      if(test)whitePrefMessage('Áudio iniciado. Se não ouviu, confira o volume de mídia e o modo silencioso.');
      return true;
    }).catch(err=>{if(attempt===whiteAudioAttempt){const name=err?.name||'Erro de áudio';whitePrefMessage('Não foi possível tocar ('+name+'). Toque em Testar som novamente.');}return false;});
  }catch(err){whitePrefMessage('Não foi possível iniciar o áudio. Confira o volume e tente novamente.');return Promise.resolve(false);}
}
function whiteNotificationRegistration(){if(!('serviceWorker' in navigator))return Promise.resolve(null);if(whiteReg?.active)return Promise.resolve(whiteReg);if(!whiteRegPromise)whiteRegPromise=navigator.serviceWorker.register('/white-notify-sw.js',{scope:'/radar-alerts/'}).then(async reg=>{whiteReg=reg;if(!reg.active){const worker=reg.installing||reg.waiting;if(worker)await new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);worker.removeEventListener('statechange',change);resolve();};const change=()=>{if(reg.active||worker.state==='activated'||worker.state==='redundant')done();};timer=setTimeout(done,4000);worker.addEventListener('statechange',change);change();});}return reg;}).catch(()=>null).finally(()=>{whiteRegPromise=null;});return whiteRegPromise;}
function setupWhitePreferences(){const a=$('#whiteSoundToggle'),b=$('#whiteNotifyToggle'),test=$('#whiteSoundTest');if(!a||!b||!test)return;if(!('Notification' in window)||Notification.permission!=='granted'){whiteNotify=false;whitePrefSet(WHITE_NOTIFY_KEY,false);}if(!whiteVoiceSupported())whiteSound=false;whitePrefsUI();const choice=$('#whiteSoundChoice');if(choice)choice.onchange=()=>{changeWhiteChoice(choice.value);if(whiteSound){whitePrefMessage('Testando áudio selecionado…');void playWhiteTone(true);}else whitePrefMessage('Som selecionado. Use Testar som para ouvir.');};if(!('Notification' in window))whitePrefMessage('Notificações do sistema indisponíveis neste navegador. O som é independente.');if(whiteNotify)void whiteNotificationRegistration();if(whiteSound)whitePrefMessage('Som ligado. Toque em Testar som para liberar o áudio nesta sessão.');a.onclick=()=>{whiteSound=!whiteSound;whitePrefSet(WHITE_SOUND_KEY,whiteSound);whitePrefsUI();if(whiteSound){whitePrefMessage('Iniciando áudio…');void playWhiteTone(true);}else{stopWhiteVoice();whitePrefMessage('Som desativado.');}};test.onclick=()=>{whitePrefMessage('Testando áudio…');void playWhiteTone(true);};b.onclick=async()=>{if(whiteNotify){whiteNotify=false;whitePrefSet(WHITE_NOTIFY_KEY,false);whitePrefsUI();if(whiteReg?.active)try{for(const n of await whiteReg.getNotifications())n.close();}catch{}whitePrefMessage('Notificações desativadas.');return;}if(!('Notification' in window))return;try{b.disabled=true;const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();if(permission!=='granted'){whitePrefMessage('Permissão não concedida. Confira as configurações do navegador.');return;}const reg=await whiteNotificationRegistration();if(!reg?.active&&('serviceWorker' in navigator)){whitePrefMessage('Não foi possível iniciar o serviço de notificações. Tente novamente.');return;}whiteNotify=true;whitePrefSet(WHITE_NOTIFY_KEY,true);whitePrefMessage('Notificações ativadas. Funcionam enquanto o Radar estiver em execução; não são push com o site fechado.');}catch{whitePrefMessage('Este navegador não conseguiu ativar as notificações.');}finally{whitePrefsUI();}};window.addEventListener('storage',e=>{if(e.key===WHITE_CHOICE_KEY){const next=readWhiteChoice();if(next!==whiteChoice){stopWhiteVoice();whiteAudioEl=null;whiteChoice=next;}whitePrefsUI();}if(e.key===WHITE_SOUND_KEY||e.key===WHITE_NOTIFY_KEY){whiteSound=whitePrefGet(WHITE_SOUND_KEY);if(!whiteSound)stopWhiteVoice();whiteNotify=whitePrefGet(WHITE_NOTIFY_KEY)&&'Notification' in window&&Notification.permission==='granted';whitePrefsUI();if(whiteNotify)void whiteNotificationRegistration();}});}
async function showWhiteSystemNotification(events){if(!whiteNotify||!('Notification' in window)||Notification.permission!=='granted')return;const target=events.at(-1),title='RADAR BLITZ • Resultado registrado',options={body:(events.length>1?events.length+' resultados brancos':'Pedra branca (0)')+' • '+stamp(target.ts),tag:'rb-white-'+String(target.id),silent:true,data:{url:'/'}};try{const reg=await whiteNotificationRegistration();if(!whiteNotify)return;if(reg?.active){await reg.showNotification(title,options);return;}new Notification(title,options);}catch{whitePrefMessage('Notificação indisponível neste navegador. Confira as permissões.');}}
function deliverWhitePreferences(events){const now=Date.now();const recent=events.filter(r=>now-r.ts>=-5000&&now-r.ts<=90000);if(!recent.length||(!whiteSound&&!whiteNotify))return;const target=recent.at(-1);try{const key='rb-white-delivered';if(localStorage.getItem(key)===String(target.id))return;localStorage.setItem(key,String(target.id));}catch{}if(whiteSound)void playWhiteTone();if(whiteNotify)void showWhiteSystemNotification(recent);}

let alertReady=false,lastAlertId=null,whiteAlertTimer=null;
function notifyWhites(rows){if(!rows.length)return;const notifyAllowed=whiteEventBaseline;whiteEventBaseline=true;const newest=rows[0];if(!alertReady){lastAlertId=newest.id;alertReady=true;return}if(newest.id===lastAlertId)return;const idx=rows.findIndex(r=>r.id===lastAlertId);const fresh=(idx>0?rows.slice(0,idx):[newest]).reverse();lastAlertId=newest.id;const events=fresh.filter(r=>r.n===0);if(!events.length)return;if(notifyAllowed)deliverWhitePreferences(events);const chronological=[...rows].reverse();const target=events.at(-1),pos=chronological.findIndex(r=>r.id===target.id);if(pos<0)return;let run=1;for(let i=pos-1;i>=0&&chronological[i].n===0;i--)run++;const prev=chronological[pos-1],prev2=chronological[pos-2],prev3=chronological[pos-3];let label=run>=4?'SEQUÊNCIA DE '+run+' BRANCOS':run===3?'BRANCO TRIPLO':run===2?'BRANCO DUPLO':prev2?.n===0&&prev?.n!==0?'BRANCO ESPELHADO':prev3?.n===0&&prev?.n!==0&&prev2?.n!==0?'BRANCO DENTADO':'BRANCO!';const el=$('#whiteAlert');el.innerHTML=`<div class="alert-stone">${whiteMark}</div><div><small>RADAR BLITZ • EVENTO REAL</small><strong>${label}</strong><span>${stamp(target.ts)} • pedra 0</span></div>`;el.classList.remove('active');void el.offsetWidth;el.classList.add('active');clearTimeout(whiteAlertTimer);whiteAlertTimer=setTimeout(()=>el.classList.remove('active'),7000)}

function render(){metric(catalogRows);flow(analysisRows);heat(analysisRows);recoveryAnalysis(analysisRows);minuteAnalysis(analysisRows);whitePatterns(analysisRows);deviations(analysisRows);payingStones(analysisRows);strongLines(analysisRows);showPatterns();catalog(catalogRows);$('#sample').textContent=fmt(analysisRows.length)+' RODADAS ANALISADAS'}
async function refresh(full=false){
 if(refreshing)return;refreshing=true;
 try{
  if(API.includes('SEU_SUBDOMINIO'))throw Error('Configure public/config.js com a URL do Worker publicado');
  const [a,b]=windowDates();
  const wantedWindow=a.toISOString()+'|'+b.toISOString();
  // A API de rodadas é prioritária: falha do endpoint de saúde não derruba o catálogo.
  const settled=await Promise.allSettled([get('/api/health'),get('/api/rounds?limit=200')]);
  const h=settled[0].status==='fulfilled'?settled[0].value:null;
  const c=settled[1].status==='fulfilled'?settled[1].value:null;
  let received=false;
  if(h?.ok&&(!health?.latest||!h.latest||Date.parse(h.latest)>=Date.parse(health.latest))){health=h;received=true;$('#synced').textContent=h.metadata?.last_sync?stamp(Date.parse(h.metadata.last_sync)):'AINDA NÃO SINCRONIZADO';$('#coverage').textContent=h.metadata?.last_error?'ERRO NA COLETA: '+h.metadata.last_error:`${fmt(h.total)} rodadas armazenadas`}
  if(c?.data?.length){const newRows=parse(c.data);if(newRows.length&&(!liveHealthy()||!liveRows.length)&&(!catalogRows.length||newRows[0].ts>=catalogRows[0].ts)){const gap=catalogRows.length&&catalogLimit>200&&newRows.at(-1).ts>catalogRows[0].ts;catalogRows=selectCatalogRows(mergeCatalogRows(newRows,gap?[]:catalogRows));notifyWhites(newRows);received=true;if(gap&&!catalogLoading)void chooseCatalog(catalogLimit,catalogSince);}}
  // O histórico de análises pode falhar independentemente do catálogo.
  let historyError=null;
  if(full||!analysisRows.length||lastHistoryWindow!==wantedWindow){
   try{const fresh=await loadHistory(a,b);analysisRows=fresh;lastHistoryWindow=wantedWindow;received=true}
   catch(e){historyError=e;console.warn('Histórico indisponível; preservando análises anteriores',e)}
  }
  if(received){lastGoodAt=Date.now();render();saveSnapshot();setDataAge()}
  const failed=settled.some(x=>x.status==='rejected')||!h?.ok||!c?.data||!!historyError;
  if(failed){const details=[...settled.filter(x=>x.status==='rejected').map(x=>x.reason?.message||'API indisponível'),historyError?.message].filter(Boolean);status('CONEXÃO INSTÁVEL');$('#error').textContent='Exibindo os últimos dados disponíveis. Tentando reconectar automaticamente. '+details.join(' • ');$('#dataAge').textContent=lastGoodAt?'Últimos dados disponíveis • '+Math.floor((Date.now()-lastGoodAt)/60000)+' min desde a última resposta':'Sem dados salvos neste navegador'}
  else{const fresh=catalogRows[0]&&Date.now()-catalogRows[0].ts<90000&&!h.metadata?.last_error;status(fresh?(liveHealthy()?'AO VIVO':'DADOS ATUALIZADOS'):'COLETA ATRASADA',!!fresh);$('#error').textContent=''}
  if(!received&&!catalogRows.length&&!analysisRows.length)throw Error('API indisponível e nenhum histórico local salvo');
 }catch(e){status('SEM CONEXÃO');$('#error').textContent=(catalogRows.length?'Exibindo dados salvos. ':'')+e.message;setDataAge();console.error(e)}
 finally{refreshing=false}
}
$('#period').addEventListener('change',()=>refresh(true));
$('#apply').addEventListener('click',()=>refresh(true));$('#flowScale').addEventListener('change',()=>flow(analysisRows));$('#radarFlowMode').addEventListener('change',()=>flow(analysisRows));
function mergeCatalogRows(...lists){return [...new Map(lists.flat().map(r=>[String(r.id),r])).values()].sort((a,b)=>b.ts-a.ts||String(b.id).localeCompare(String(a.id))).slice(0,3000);}
function selectCatalogRows(rows){return rows.filter(r=>catalogSince===null||r.ts>=catalogSince).slice(0,catalogLimit);}
function catalogFilterStatus(message=''){const el=$('#catalogFilterStatus');if(el)el.textContent=message||(catalogSince===null?'':`Desde ${stamp(catalogSince).slice(0,11)} • máximo 3.000 rodadas`);}
async function chooseCatalog(limit,since=null){const seq=++catalogRequest;catalogLimit=limit;catalogSince=since;catalogLoading=true;$$('[data-limit]').forEach(b=>b.classList.toggle('selected',since===null&&Number(b.dataset.limit)===limit));if(since===null)$('#catalogSince').value='';catalogRows=selectCatalogRows(mergeCatalogRows(liveRows,catalogRows));metric(catalogRows);catalog(catalogRows);catalogFilterStatus('Carregando histórico…');try{if(catalogRows.length<limit&&(since===null||!catalogRows.length||catalogRows.at(-1).ts>since)){const j=await get('/api/rounds?limit='+limit);if(seq!==catalogRequest)return;const fetched=parse(j.data);if(!fetched.length&&catalogRows.length)throw Error("Histórico indisponível");const oldest=fetched.at(-1)?.ts??Infinity;catalogRows=selectCatalogRows(mergeCatalogRows(fetched,liveRows.filter(r=>r.ts>=oldest),catalogRows.filter(r=>r.ts>=oldest)));}if(seq!==catalogRequest)return;metric(catalogRows);catalog(catalogRows);catalogFilterStatus(since!==null&&(!catalogRows.length||catalogRows.at(-1).ts>since+60000)?'Histórico disponível não alcança todo o horário solicitado (limite de 3.000 ou lacuna na coleta).':since===null&&catalogRows.length<limit?`Disponíveis ${fmt(catalogRows.length)} de ${fmt(limit)} rodadas solicitadas.`:'');}catch(e){if(seq===catalogRequest)catalogFilterStatus('Não foi possível carregar todo o histórico. Tente novamente.');}finally{if(seq===catalogRequest)catalogLoading=false;}}
function brasiliaSince(value,now=Date.now()){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return null;const p=parts(now);let t=Date.parse(`${p.year}-${p.month}-${p.day}T${value}:00-03:00`);if(t>now)t-=86400000;return t;}
$$('[data-limit]').forEach(b=>b.addEventListener('click',()=>void chooseCatalog(Number(b.dataset.limit))));
$('#catalogSinceApply').onclick=()=>{const t=brasiliaSince($('#catalogSince').value);if(t===null){catalogFilterStatus('Informe um horário válido.');return;}void chooseCatalog(3000,t);};
$('#catalogSinceClear').onclick=()=>void chooseCatalog(200);
$('#csv').addEventListener('click',()=>{const text='id;data_hora_utc;numero;cor\n'+catalogRows.map(r=>`${r.id};${new Date(r.ts).toISOString()};${r.n};${names[color(r.n)]}`).join('\n');const url=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='radar-blitz-rodadas.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),500)});
function catalogStone(r,mark,g1mark){return stone(r,mark).replace('<span class="stone ',`<span data-round="${safe(r.id)}" role="button" tabindex="0" class="stone ${g1mark||''} `);}
function scanPattern(rows,pattern){const a=[...rows].sort((x,y)=>x.ts-y.ts);const marks=new Map();let found=0,complete=0,wins=0,whites=0;const positions=Array(6).fill(0);if(!pattern.length)return {marks,found,complete,wins,whites,positions};for(let i=0;i+pattern.length<=a.length;i++){if(!pattern.every((n,j)=>a[i+j].n===n))continue;found++;for(let j=0;j<pattern.length;j++)marks.set(String(a[i+j].id),'selected');const next=a.slice(i+pattern.length,i+pattern.length+6);for(const r of next)if(r.n===0&&!marks.has(String(r.id)))marks.set(String(r.id),'hit');if(next.length!==6)continue;complete++;const first=next.findIndex(r=>r.n===0);if(first>=0){wins++;positions[first]++;}whites+=next.filter(r=>r.n===0).length;}return {marks,found,complete,wins,whites,positions};}
function toolMarks(rows){if(toolMode==='card')return patternMarks(rows);if(toolMode==='detect')return chosenPattern.length===Number($('#detectSize').value)?scanPattern(rows,chosenPattern).marks:new Map();const m=new Map();for(const r of rows){if((toolMode==='sum'||toolMode==='select'&&selectionMode==='manual')&&picked.has(String(r.id))||toolMode==='select'&&matchValue!==null&&(selectionMode==='number'&&r.n===matchValue||selectionMode==='color'&&color(r.n)===matchValue))m.set(String(r.id),'selected');}return m;}
function updateTool(){const active=toolMode;$('#toolClear').classList.toggle('hidden',!active);for(const [id,mode] of [['toolSelect','select'],['toolSum','sum'],['toolDetect','detect']])$('#'+id).classList.toggle('selected',active===mode);for(const [id,mode] of [['selectOptions','select'],['sumOptions','sum'],['detectOptions','detect']])$('#'+id).classList.toggle('hidden',active!==mode);$('#toolStatus').textContent=active==='card'?'Sequência selecionada: '+cardPattern:active==='select'?'Clique nas pedras para destacar.':active==='sum'?'Clique nas pedras para somar.':active==='detect'?'Escolha os números na ordem cronológica.':'';if(active==='sum'){const nums=[...picked.values()].map(r=>r.n),sum=nums.reduce((a,b)=>a+b,0),base=$('#sumBase').value;let result='—';if(nums.length&&/^\d{2}:\d{2}$/.test(base)){const [h,m]=base.split(':').map(Number),t=h*60+m+sum;result=String(Math.floor(t%1440/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0')+(t>=1440?' (+'+Math.floor(t/1440)+'d)':'');}$('#sumResult').innerHTML=stat('SOMA',sum,nums.join(' + '))+stat('PROJEÇÃO',result,'Horário base + soma em minutos');}if(active==='detect'){const size=Number($('#detectSize').value);$('#detectSequence').textContent='Sequência: '+Array.from({length:size},(_,i)=>chosenPattern[i]??'—').join(' → ');const r=scanPattern(analysisRows.length?analysisRows:catalogRows,chosenPattern.length===size?chosenPattern:[]);$('#detectStats').innerHTML=stat('OCORRÊNCIAS',r.found,'Janelas completas: '+r.complete)+stat('COM BRANCO',r.wins,'Até 6 rodadas')+stat('SEM BRANCO',r.complete-r.wins,'Pendentes: '+(r.found-r.complete))+stat('FREQUÊNCIA',pct(r.wins,r.complete),'Brancos nas janelas: '+r.whites)+stat('PRIMEIRO BRANCO POR CASA',r.positions.join(' / '),'1ª a 6ª casa')+stat('AMOSTRA',analysisRows.length||catalogRows.length,analysisRows.length?'Período de análise':'Catalogador');}}
function activateTool(mode){toolMode=mode;picked.clear();matchValue=null;chosenPattern=[];cardPattern=null;$('#sumBase').value='';showPatterns();catalog(catalogRows);}
function setupCatalogTools(){for(const [id,mode] of [['toolSelect','select'],['toolSum','sum'],['toolDetect','detect'],['toolClear','']])$('#'+id).addEventListener('click',()=>activateTool(mode));$('#selectMode').addEventListener('change',e=>{selectionMode=e.target.value;picked.clear();matchValue=null;catalog(catalogRows)});$('#sumBase').addEventListener('input',updateTool);$('#detectSize').addEventListener('change',()=>{chosenPattern=[];catalog(catalogRows)});$('#detectPalette').innerHTML=Array.from({length:15},(_,n)=>`<button type="button" class="stone ${color(n)}" data-num="${n}">${n}</button>`).join('');function add(n){if(chosenPattern.length>=Number($('#detectSize').value))chosenPattern=[];chosenPattern.push(n);catalog(catalogRows)}$('#detectPalette').addEventListener('click',e=>{const b=e.target.closest('[data-num]');if(b)add(Number(b.dataset.num))});$('#detectUndo').addEventListener('click',()=>{chosenPattern.pop();catalog(catalogRows)});function clickStone(e){const b=e.target.closest('[data-round]');if(!b)return;const r=catalogRows.find(r=>String(r.id)===b.dataset.round);if(!r)return;if(toolMode==='detect'){add(r.n);return}if(toolMode==='sum'||toolMode==='select'&&selectionMode==='manual'){const id=String(r.id);if(picked.has(id))picked.delete(id);else{if(toolMode==='sum'&&!$('#sumBase').value){const p=parts(r.ts);$('#sumBase').value=p.hour+':'+p.minute;}picked.set(id,r)}}else if(toolMode==='select')matchValue=selectionMode==='number'?r.n:color(r.n);else return;catalog(catalogRows)}$('#catalog').addEventListener('click',clickStone);$('#catalog').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-round]')){e.preventDefault();clickStone(e)}});$('#patternList').addEventListener('click',e=>{const b=e.target.closest('[data-pattern]');if(!b)return;const key=b.dataset.pattern;activateTool('card');cardPattern=key;showPatterns();catalog(catalogRows);$('#catalogTools').scrollIntoView({behavior:'smooth',block:'start'})});}

// V3.1.0 — atualização global por WebSocket, HTTP como contingência.
let liveSocket=null,liveRows=[],liveAt=0,liveRetry=0,liveWait=1000;
function liveHealthy(){return liveSocket?.readyState===1&&Date.now()-liveAt<45000;}
function connectLive(){if(liveSocket&&liveSocket.readyState<2)return;try{const u=new URL(API+'/api/live');u.protocol=u.protocol==='https:'?'wss:':'ws:';const ws=liveSocket=new WebSocket(u);ws.onopen=()=>{liveWait=1000};ws.onmessage=e=>{try{const p=JSON.parse(e.data);if(!['rounds','delta','heartbeat'].includes(p.type))return;liveAt=Date.now();const incoming=parse(p.data);const rows=p.type==='rounds'?incoming:p.type==='delta'?[...new Map([...liveRows,...incoming].map(r=>[r.id,r])).values()].sort((a,b)=>b.ts-a.ts).slice(0,600):liveRows;if(rows.length&&(!catalogRows.length||rows[0].ts>=catalogRows[0].ts)){const gap=p.type==='rounds'&&catalogRows.length&&catalogLimit>600&&rows.at(-1).ts>catalogRows[0].ts;const changed=rows[0].id!==liveRows[0]?.id||rows.length!==liveRows.length||incoming.some(r=>!liveRows.some(x=>x.id===r.id));liveRows=rows;catalogRows=selectCatalogRows(mergeCatalogRows(rows,catalogRows));if(changed){notifyWhites(rows);catalog(catalogRows)}metric(catalogRows);if(gap&&!catalogLoading){catalogRows=selectCatalogRows(rows);void chooseCatalog(catalogLimit,catalogSince);}}if(p.health?.ok){health=p.health;$('#synced').textContent=stamp(Date.parse(health.latest));$('#coverage').textContent=fmt(health.total)+' rodadas armazenadas';metric(catalogRows)}const fresh=!!rows.length&&Date.now()-rows[0].ts<90000&&!p.error;status(fresh?'AO VIVO':'FONTE ATRASADA',fresh);$('#error').textContent=p.error?'Coleta indisponível temporariamente.':'';lastGoodAt=Date.now();setDataAge()}catch(err){console.warn('Atualização ao vivo',err)}};ws.onclose=()=>{if(liveSocket!==ws)return;clearTimeout(liveRetry);liveRetry=setTimeout(connectLive,liveWait);liveWait=Math.min(liveWait*2,30000)};ws.onerror=()=>ws.close()}catch{liveRetry=setTimeout(connectLive,30000)}}
setInterval(()=>{if(liveSocket?.readyState===1&&!liveHealthy())liveSocket.close()},45000);
// A coleta NÃO depende desta atualização do navegador: o Worker agendado a executa.
function setupSectionToggles(){for(const [buttonId,sectionId,label,key] of [["headerToggle","analysisHeader","CABEÇALHO","rb-header-hidden"],["toolsToggle","analysisTools","FERRAMENTAS","rb-tools-hidden"]]){const b=$("#"+buttonId),s=$("#"+sectionId);let hidden=false;try{hidden=localStorage.getItem(key)==="1"}catch{}const render=()=>{s.hidden=hidden;b.textContent=(hidden?"＋ EXPANDIR ":"− OCULTAR ")+label;b.setAttribute("aria-expanded",String(!hidden))};b.onclick=()=>{hidden=!hidden;try{localStorage.setItem(key,hidden?"1":"0")}catch{}render()};render()}}
setupCatalogDisplay();setupCatalogTools();setupFutureMarks();setupCollapse();setupWhitePreferences();restoreSnapshot();refresh(true);loadPatterns();setInterval(loadPatterns,300000);setInterval(()=>{if(!document.hidden&&!liveHealthy())refresh(false);},30000);setInterval(()=>{if(!document.hidden)refresh(false)},300000);connectLive();setInterval(setDataAge,60000);setInterval(renderDailyWhites,1000);

// V3.0.5 — leitura apenas de sinais oficiais gerados no Worker e persistidos no D1.
const guideSections=[
['01 • Ferramentas do catalogador','Selecione pedras, some valores a um horário editável ou analise sequências de 2 a 4 números. Use LIMPAR para voltar ao normal.'],
['03 • Frequência das cores','Mostra a proporção de branco, amarelo e preto no período escolhido. Compare com as proporções teóricas (6,67%, 46,67% e 46,67%).'],
['04 • Fluxo de brancos','Quantidade de brancos em blocos de 10, 15 ou 60 minutos; lacunas de coleta não devem ser tratadas como zero.'],
['05 • Transições entre cores','Frequência com que uma cor aparece depois de outra no histórico.'],
['06 • Brancos por hora','Contagem de brancos por hora do dia. Horas com quantidades diferentes de rodadas não são diretamente comparáveis.'],
['07 • Frequência das pedras','Quantidade de vezes que cada número de 0 a 14 apareceu.'],
['08 • Período atual × anterior','Compara a janela escolhida com outra janela de mesma duração imediatamente anterior.'],
['09 • Radar de recuperação','Compara o intervalo atual sem branco com percentis de intervalos passados; não prevê recuperação.'],
['10 • Análise por minuto','Distribui brancos pelos minutos 00–59; amostras pequenas podem criar concentrações ocasionais.'],
['11 • Padrões de brancos','Duplo/triplo: brancos consecutivos. Espelhado: uma rodada entre brancos. Dentado: duas rodadas entre brancos.'],
['12 • Identificador de padrões','Compara sequências exatas de 2 ou 3 pedras no histórico armazenado com as últimas 3 horas. Conta um acerto se aparecer branco nas cinco rodadas seguintes; exige amostra mínima. Clique na sequência para destacar. Contornos no catalogador: verde = confirmado, amarelo = em observação, cinza = sem branco nas cinco rodadas. Padrões não garantem resultados futuros.'],
['13 • Linhas fortes','Classifica as seis linhas de dez minutos por brancos no período selecionado. Mostra também brancos/rodadas para comparar exposição desigual.'],
['14 • Desvios estatísticos','pp significa pontos percentuais. Exemplo: amarelo observado 48,2% menos teórico 46,67% = +1,53 pp. Valor positivo significa que apareceu mais que o esperado; negativo, menos. Não significa que a cor esteja atrasada ou vá compensar.'],
['16 • Pedras pagantes','As três pedras (inclusive 0) mais frequentes nas cinco rodadas anteriores a cada branco. Janelas podem se sobrepor.'],
['15 • Sugestão inteligente','Sugestões experimentais calculadas no servidor com regras verificáveis, até G2 e branco nas três tentativas. Se não houver evidência suficiente, o painel pode não emitir sinal. O histórico completo é global e não pode ser editado retroativamente.'],
['02 • Catalogador','Histórico das rodadas por minuto, com até duas pedras por minuto e os resultados mais recentes primeiro.'],
['Filtros e interpretação','O período selecionado muda as estatísticas, não o histórico global dos sinais. Acertar em até G2 não equivale a lucro: apostas adicionais e cobertura têm custo. Em roleta independente, uma cor + branco em três tentativas tem probabilidade teórica de 89,84%, mesmo sem qualquer padrão.']];
guideSections.sort((a,b)=>a[0].localeCompare(b[0]));$('#guideContent').innerHTML=guideSections.map(([t,d])=>`<section><h3>${safe(t)}</h3><p>${safe(d)}</p></section>`).join('');
$$('[data-close-dialog]').forEach(b=>b.addEventListener('click',()=>$('#'+b.dataset.closeDialog).close()));
let globalSignal=null,signalPage=0,signalHasMore=false;
function displaySignal(){const el=$('#signalLive');if(!globalSignal){el.innerHTML='<div class="signal-empty">Nenhuma sugestão qualificada no momento. Aguardando avaliação do motor estatístico.</div>';return}const t=parts(Date.parse(globalSignal.target_instant));const time=`${t.hour}:${t.minute}`;const c=globalSignal.color==='black'?'⚫':'🟡';el.innerHTML=`<div class="signal-box"><div class="signal-cell"><small>HORÁRIO • BRASÍLIA</small><strong>${time}</strong></div><div class="signal-cell"><small>ENTRADA • ATÉ G2</small><strong>${c} ⚪</strong></div><div class="signal-sub">${globalSignal.status==='pending'?'Programada com antecedência':globalSignal.status==='active'?'Em avaliação': 'Última sugestão encerrada'} • fonte oficial D1</div></div>`}
async function loadSignal(){try{const r=await get('/api/signal');globalSignal=r.signal||null;displaySignal()}catch(e){if(!globalSignal)$('#signalLive').innerHTML='<div class="signal-empty">Sinal indisponível. Tentando reconectar…</div>'}}
function signalResultLabel(x){
 if(x.status!=='done')return x.status==='active'?'⏳ EM AVALIAÇÃO':'⏳ AGUARDANDO';
 const raw=String(x.outcome||'');
 if(raw==='LOSS')return '❌ LOSS';
 if(raw==='SEM DADOS')return '⚠️ SEM DADOS';
 const match=/^(SG|G1|G2)(?::(\d{1,2}))?$/.exec(raw);
 if(!match)return safe(raw||'—');
 // Resultados antigos só têm SG/G1/G2: não inventar a pedra vencedora.
 if(match[2]===undefined)return '✅ '+match[1]+' (pedra não registrada)';
 const n=Number(match[2]);
 const stone=n===0?'⚪':n<=7?'🟡':n<=14?'⚫':'❔';
 return stone+'✅ '+match[1];
}
async function loadSignalStats(){
 const el=$('#signalHistoryStats');if(!el)return;
 try{const r=await get('/api/signal-stats');const x=r.stats||{};
  const tile=(title,wins,total,losses)=>{wins=Number(wins||0);total=Number(total||0);losses=Number(losses||0);const rate=total?(100*wins/total):0;
   return `<section class="signal-stat-tile"><small>${title}</small><strong>${total?pct(wins,total):'—'}</strong><span>${fmt(wins)} WINS / ${fmt(total)} sinais</span><span>${fmt(losses)} LOSS</span><div class="signal-stat-track"><div style="width:${rate}%"></div></div></section>`;
  };
  el.innerHTML=tile('ASSERTIVIDADE HISTÓRICA',x.wins,x.total,x.losses)+tile('ASSERTIVIDADE HOJE • BRASÍLIA',x.today_wins,x.today_total,x.today_losses);
 }catch(e){el.textContent='Não foi possível carregar as taxas de assertividade.'}
}
async function loadSignalHistory(){try{const r=await get('/api/signals?page='+signalPage);signalHasMore=!!r.has_more;$('#signalPage').textContent=String(signalPage+1);$('#signalPrev').disabled=signalPage===0;$('#signalNext').disabled=!signalHasMore;$('#signalHistorySummary').textContent='Resultados oficiais armazenados no banco D1 • SG, G1, G2 e LOSS • até 20 registros por página';$('#signalHistoryRows').innerHTML=(r.data||[]).length?`<table><thead><tr><th>HORÁRIO</th><th>ENTRADA</th><th>RESULTADO</th></tr></thead><tbody>${r.data.map(x=>`<tr><td>${stamp(Date.parse(x.target_instant))}</td><td>${x.color==='black'?'⚫':'🟡'} ⚪</td><td class="signal-result">${signalResultLabel(x)}</td></tr>`).join('')}</tbody></table>`:'<div class="signal-empty">Nenhum registro neste período.</div>'}catch(e){$('#signalHistoryRows').textContent='Não foi possível consultar o histórico global.'}}
$('#signalHistoryOpen').addEventListener('click',()=>{signalPage=0;$('#signalHistoryDialog').showModal();loadSignalStats();loadSignalHistory()});
$('#signalPrev').addEventListener('click',()=>{if(signalPage>0){signalPage--;loadSignalHistory()}});
$('#signalNext').addEventListener('click',()=>{if(signalHasMore){signalPage++;loadSignalHistory()}});


// V3.0.13 — ranking temporal independente do filtro principal.
let temporalData=null;
function showTemporal(){
 const el=$('#temporalRanking'),summary=$('#temporalSummary'),tip=$('#temporalTip');
 if(!el||!temporalData)return;
 const key=$('#temporalPeriod').value,all=temporalData.periods?.[key]||[];
 const eligible=all.filter(x=>x.total>=8&&x.rate!==null);
 const ranked=eligible.slice(0,7);
 summary.textContent=`${key==='7d'?'7 dias':key==='24h'?'24 horas':key==='3h'?'3 horas':'2 horas'} • ${temporalData.sample_rounds||0} rodadas examinadas${temporalData.partial?' • histórico parcial':''} • janela +10 min (±1)`;
 el.innerHTML=ranked.length?ranked.map((x,i)=>`<div class="temporal-row"><b>${i+1}º</b><span class="temporal-stone mini-pattern-stone ${color(x.number)}">${x.number===0?'⚡':x.number}</span><div class="temporal-info"><div>${x.hits}/${x.total} ocorrências • ${pct(x.hits,x.total)} <small>(${x.exact} no minuto exato)</small></div><div class="temporal-track"><span style="width:${100*x.rate}%"></span></div></div></div>`).join(''):'<div class="signal-empty">Amostra insuficiente: nenhuma pedra teve 8 ocorrências maduras neste período.</div>';
 if(ranked.length){
  const top=ranked[0];
  tip.textContent=`DICA DO RADAR • Pedra ${top.number}: ${top.hits} acertos em ${top.total} ocorrências (${pct(top.hits,top.total)}) no período. Observe se a frequência se mantém; não é previsão.`;
 }else tip.textContent='DICA DO RADAR • Aguarde mais ocorrências antes de interpretar o ranking.';
}
async function loadTemporal(){
 try{const data=await get('/api/temporal-stones');if(data.error)throw Error(data.error);temporalData=data;showTemporal()}
 catch(e){const el=$('#temporalSummary');if(el)el.textContent='Análise temporal indisponível. Confirme a publicação do Worker V3.0.13.';console.warn(e)}
}
$('#temporalPeriod').addEventListener('change',showTemporal);
loadTemporal();setInterval(loadTemporal,1800000);

// V3.0.25 — simulador local, sem API, sem execução de apostas.
(()=>{
'use strict';
const by=id=>document.getElementById(id);
const KEY='radar-blitz-bank-demo-v324';
const MAX=100000000; // centavos fictícios de banca inicial
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
// BEGIN BANK MATH — valores inteiros em centavos. Na cor, blocos de 100 centavos
// preservam a divisão 87/13 exatamente e produzem 74 centavos líquidos por bloco.
function planFor(target,limit,mode,budget){
 const unit=mode==='white'?1:100, profit=mode==='white'?13:74;
 let spent=0;const stakes=[];
 for(let i=0;i<limit;i++){
  const amount=Math.max(1,Math.ceil((target+spent)/profit))*unit;
  if(!Number.isSafeInteger(amount)||amount>budget-spent)return null;
  stakes.push(amount);spent+=amount;
 }
 return {target,stakes,exposure:spent};
}
function bestPlan(budget,limit,mode){
 if(!Number.isSafeInteger(budget)||budget<=0||!Number.isInteger(limit)||limit<1||limit>100||!['white','color'].includes(mode))return null;
 let low=1,high=Math.min(Number.MAX_SAFE_INTEGER,mode==='white'?13*budget:Math.floor(budget/100)*74),best=null;
 while(low<=high){const mid=Math.floor((low+high)/2),p=planFor(mid,limit,mode,budget);if(p){best=p;low=mid+1}else high=mid-1;}
 return best;
}
function startDemo(initial,limit,mode){const p=bestPlan(initial,limit,mode);if(!p)return null;return {initial,balance:initial,limit,mode,cycle:1,step:0,lost:0,plan:p,history:[],done:false};}
function settleDemo(s,outcome){
 if(!s||s.done||!['loss','white','color'].includes(outcome)||(s.mode==='white'&&outcome==='color'))return null;
 const stake=s.plan.stakes[s.step];if(!Number.isSafeInteger(stake)||stake<=0||stake>s.balance)return null;
 const net=outcome==='loss'?-stake:s.mode==='white'?stake*13:outcome==='color'?stake/100*74:stake/100*82;
 const balance=s.balance+net;if(!Number.isSafeInteger(balance))return null;
 const next={...s,balance,history:[{cycle:s.cycle,step:s.step+1,outcome,stake,net,balance},...s.history].slice(0,200)};
 if(outcome==='loss'){
  next.lost+=stake;next.step++;
  if(next.step>=s.limit)next.done=true;
 }else{
  next.lastCycleProfit=net-s.lost;
  const plan=bestPlan(balance,s.limit,s.mode);
  if(plan&&balance<=MAX){next.cycle++;next.step=0;next.lost=0;next.plan=plan;}else{next.done=true;next.step=s.limit;}
 }
 return next;
}
// Projeção hipotética: resultados brancos sucessivos, sem perdas adicionais.
// Usa as mesmas regras de liquidação e de novo ciclo do simulador existente.
function dailyProjection(s,goal){
 if(!s||!Number.isSafeInteger(goal)||goal<=0||!Number.isSafeInteger(s.dayStart))return {count:null,reason:'invalid'};
 const threshold=s.dayStart+goal;
 if(s.balance>=threshold)return {count:0,reason:'reached'};
 if(s.done)return {count:null,reason:'closed'};
 let sim={...s,history:[]};
 for(let count=1;count<=10000;count++){
  sim=settleDemo({...sim,history:[]},'white');
  if(!sim)return {count:null,reason:'closed'};
  if(sim.balance>=threshold)return {count,reason:'projected'};
  if(sim.done)return {count:null,reason:'closed'};
 }
 return {count:null,reason:'limit'};
}
// END BANK MATH
let state=null;
const GOAL_KEY='radar-blitz-bank-daily-goal-v325';
let dailyGoal='';
function brazilDay(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function syncDay(){if(!state)return false;const today=brazilDay();if(state.day===today&&Number.isSafeInteger(state.dayStart)&&state.dayStart>=0)return false;state.day=today;state.dayStart=state.balance;return true;}
function renderDaily(){
 if(!state)return;
 const net=state.balance-state.dayStart, raw=Number(dailyGoal), goal=Math.round(raw*100);
 const netEl=by('bankDailyNet');netEl.textContent=money(net);netEl.className=net>=0?'bank-positive':'bank-negative';
 const countEl=by('bankDailyWhites'), note=by('bankDailyNote');
 countEl.textContent='—';
 if(!dailyGoal||!Number.isFinite(raw)||goal<=0||raw>100000000||Math.abs(raw*100-goal)>1e-5){note.textContent='Informe uma meta positiva em reais fictícios. A projeção considera apenas resultados hipotéticos.';return;}
 const result=dailyProjection(state,goal);
 if(result.count!==null)countEl.textContent=String(result.count);
 if(result.reason==='reached'){note.textContent='Meta fictícia diária atingida. Não é necessário continuar a simulação.';return;}
 const remaining=money(Math.max(0,goal-net));
 note.textContent='Faltam '+remaining+' para a meta fictícia. '+(result.reason==='projected'?'Cenário hipotético com brancos consecutivos, sem perdas adicionais; não é previsão nem garantia.':result.reason==='limit'?'Projeção excede o limite de cálculo.':'Meta não alcançável neste cenário antes do limite da simulação.');
}
function msg(t){by('bankMessage').textContent=t;}
function save(){try{if(state)localStorage.setItem(KEY,JSON.stringify(state));else localStorage.removeItem(KEY);}catch{msg('Armazenamento local indisponível; a simulação não será preservada.');}}
function restore(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&Number.isSafeInteger(s.initial)&&s.initial>0&&s.initial<=MAX&&Number.isSafeInteger(s.balance)&&s.balance>=0&&Number.isInteger(s.limit)&&s.limit>=1&&s.limit<=100&&['white','color'].includes(s.mode)&&Number.isInteger(s.step)&&s.step>=0&&s.step<=s.limit&&Number.isSafeInteger(s.lost)&&s.lost>=0&&Number.isInteger(s.cycle)&&s.cycle>=1&&typeof s.done==='boolean'&&Array.isArray(s.history)&&s.history.length<=200&&s.history.every(h=>Number.isInteger(h.cycle)&&Number.isInteger(h.step)&&['loss','white','color'].includes(h.outcome)&&Number.isSafeInteger(h.stake)&&Number.isSafeInteger(h.net)&&Number.isSafeInteger(h.balance))&&s.plan&&Number.isSafeInteger(s.plan.target)&&s.plan.target>0&&Array.isArray(s.plan.stakes)&&s.plan.stakes.length===s.limit&&s.plan.stakes.every(x=>Number.isSafeInteger(x)&&x>0)&&(s.done||s.step<s.limit&&s.plan.stakes[s.step]<=s.balance))state=s;}catch{state=null;}}
function render(){
 if(syncDay())save();
 const s=state;by('bankLive').classList.toggle('hidden',!s);for(const id of ['bankMode','bankInitial','bankLimit','bankStart'])by(id).disabled=!!s;if(!s)return;
 by('bankMode').value=s.mode;by('bankInitial').value=(s.initial/100).toFixed(2);by('bankLimit').value=s.limit;
 const stake=s.done?0:s.plan.stakes[s.step];const color=s.mode==='color';
 by('bankBalance').textContent=money(s.balance);by('bankNet').textContent=money(s.balance-s.initial);by('bankNet').className=s.balance>=s.initial?'bank-positive':'bank-negative';
 by('bankTarget').textContent=money(s.plan.target);by('bankStep').textContent=`${s.done?'—':s.step+1}/${s.limit} • C${s.cycle}`;by('bankStake').textContent=s.done?'—':money(stake);by('bankLost').textContent=money(s.lost);
 by('bankSplit').classList.toggle('hidden',!color);by('bankParts').textContent=s.done?'—':`${money(stake/100*87)} / ${money(stake/100*13)}`;
 by('bankWin').classList.toggle('hidden',color);by('bankWinColor').classList.toggle('hidden',!color);by('bankWinWhite').classList.toggle('hidden',!color);
 for(const id of ['bankWin','bankWinColor','bankWinWhite','bankLoss'])by(id).disabled=s.done;
 renderDaily();
 const labels={loss:'LOSS',white:'WIN BRANCO',color:'WIN COR'};
 by('bankHistory').innerHTML=`<p class="foot">Exposição máxima deste ciclo: ${money(s.plan.exposure)}. Alvo mínimo condicionado a um WIN; arredondamento pode aumentar o lucro em até 12 centavos no branco ou 73 centavos na cor. No modo cores, entradas simuladas em múltiplos de R$ 1,00 preservam a divisão exata. O histórico mantém os últimos 200 resultados.</p>`+(s.history.length?`<table><thead><tr><th>CICLO / ENTRADA</th><th>RESULTADO</th><th>VALOR</th><th>LÍQUIDO</th><th>SALDO</th></tr></thead><tbody>${s.history.map(h=>`<tr><td>${h.cycle} / ${h.step}</td><td class="${h.net>=0?'bank-positive':'bank-negative'}">${labels[h.outcome]}</td><td>${money(h.stake)}</td><td>${money(h.net)}</td><td>${money(h.balance)}</td></tr>`).join('')}</tbody></table>`:'<p class="foot">Nenhum resultado registrado.</p>');
}
function record(outcome){if(syncDay())save();const next=settleDemo(state,outcome);if(!next){msg('Resultado inválido ou simulação encerrada.');return;}state=next;msg(state.done?'Ciclo encerrado. Nenhuma nova entrada será calculada.':outcome==='loss'?'Perda registrada. Próxima etapa simulada recalculada.':`Ciclo encerrado com resultado líquido de ${money(state.lastCycleProfit)}. Novo ciclo fictício calculado.`);save();render();}
by('toolBank').addEventListener('click',()=>{const open=by('bankOptions').classList.toggle('hidden')===false;by('toolBank').classList.toggle('selected',open);by('toolBank').setAttribute('aria-expanded',String(open));});
by('bankStart').addEventListener('click',()=>{const initialRaw=Number(by('bankInitial').value),initial=Math.round(initialRaw*100),limit=Number(by('bankLimit').value),mode=by('bankMode').value;if(!Number.isFinite(initialRaw)||initial<=0||initial>MAX||Math.abs(initialRaw*100-initial)>1e-5||!Number.isInteger(limit)||limit<1||limit>100){msg('Informe um saldo fictício de R$ 0,01 a R$ 1.000.000,00 e de 1 a 100 entradas.');return;}const next=startDemo(initial,limit,mode);if(!next){msg('Saldo fictício insuficiente para essa quantidade de entradas com lucro-alvo positivo em centavos. Reduza o limite de entradas.');return;}state=next;msg('Simulação iniciada. O lucro-alvo depende de um WIN no ciclo.');save();render();});
for(const [id,outcome] of [['bankWin','white'],['bankWinWhite','white'],['bankWinColor','color'],['bankLoss','loss']])by(id).addEventListener('click',()=>record(outcome));
by('bankReset').addEventListener('click',()=>{if(!state||!window.confirm('Apagar esta simulação e seu histórico local?'))return;state=null;msg('Simulação resetada.');save();render();});
try{dailyGoal=localStorage.getItem(GOAL_KEY)||'';}catch{}
by('bankDailyGoal').value=dailyGoal;
by('bankDailyGoal').addEventListener('input',()=>{dailyGoal=by('bankDailyGoal').value;try{localStorage.setItem(GOAL_KEY,dailyGoal);}catch{}if(syncDay())save();renderDaily();});
restore();render();
setInterval(()=>{if(syncDay()){save();renderDaily();}},30000);
})();




let radarComparing=false;async function radarCompare(){if(radarComparing)return;radarComparing=true;const b=new Date(Math.floor(Date.now()/300000)*300000),a=new Date(+b-Number($('#radarCompareA').value)*3600000),c=new Date(+a-Number($('#radarCompareB').value)*3600000);$('#comparison').textContent='Consultando períodos…';try{const [x,y]=await Promise.all([loadHistory(a,b),loadHistory(c,a)]);comparison(x,y);}catch(e){$('#comparison').textContent='Comparação indisponível: '+e.message;}finally{radarComparing=false;}}$('#radarCompareApply').onclick=radarCompare;$('#rebornAnalytics').addEventListener('click',()=>{if(!$('#comparison').children.length)void radarCompare();});
