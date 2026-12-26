(()=>{'use strict';
const $=id=>document.getElementById(id);
const page=$('dashboardPage');
if(!page)return;
const nav=$('rebornHistory')?.closest('.reborn-nav');
const dashboard=$('v4Dashboard');
const signals=$('v4Signals');
const dialog=$('rebornCustomizeDialog');
const makeArea=(id,cls='reborn-area')=>{let el=$(id);if(!el){el=document.createElement('section');el.id=id;el.className=cls;page.append(el)}return el};
const history=makeArea('rebornHistoryArea');
const analytics=makeArea('rebornAnalyticsArea');
const central=makeArea('rebornSignalsArea');
const store=makeArea('rebornStoreArea');
// Reorganiza os elementos originais sem recriá-los: IDs, listeners e dados são preservados.
if(dashboard){
 const heading=dashboard.querySelector(':scope > .heading');
 const toggles=[...dashboard.querySelectorAll(':scope > .section-toggle-row')];
 const header=$('analysisHeader');
 const quick=dashboard.querySelector(':scope > .reborn-quick-actions');
 const catalog=dashboard.querySelector(':scope > .catalog');
 const distribution=dashboard.querySelector(':scope > .panels:not(.compact-suggestion)');
 const tools=$('analysisTools');
 if(quick)history.append(quick);
 if(catalog)history.append(catalog);
 if(heading)analytics.append(heading);
 if(toggles[0])analytics.append(toggles[0]);
 if(header)analytics.append(header);
 if(distribution)analytics.append(distribution);
 if(toggles[1])analytics.append(toggles[1]);
 if(tools)analytics.append(tools);
 // Dialogs e alertas permanecem no contêiner original para não quebrar seus fluxos.
}
if(signals){signals.hidden=false;central.append(signals);const podHead=signals.querySelector('.reborn-podium-heading'),pod=$('v4Podium');if(podHead&&pod){const podWrap=document.createElement('section');podWrap.className='reborn-weekly-podium';podWrap.setAttribute('aria-label','Pódio semanal');podWrap.append(podHead,pod);const heading=signals.querySelector(':scope > .heading');signals.insertBefore(podWrap,heading?.nextSibling||signals.firstChild);}}
// A loja deixa de ser um modal escondido e passa a ser uma área principal.
if(dialog){
 const head=dialog.querySelector('.dialog-head');
 if(head){head.querySelector('button')?.remove();store.append(head)}
 for(const id of ['rebornWalletBalance','rebornRewards']){const el=$(id);if(el)store.append(el.closest('.reborn-wallet')||el.closest('.reborn-rewards')||el)}
 const tabs=dialog.querySelector('.reborn-customize-grid');if(tabs)store.append(tabs);
 for(const id of ['rebornShop','rebornInventory','rebornCustomizeError']){const el=$(id);if(el)store.append(el)}
 const note=dialog.querySelector('.reborn-customize-note');if(note)store.append(note);
 dialog.remove();
}
const storeIntro=document.createElement('div');storeIntro.className='reborn-store-intro';storeIntro.innerHTML='<div><small>PERSONALIZE SUA IDENTIDADE</small><h2>LOJA BLITZ</h2><p>Conquiste BLITZ COINS, escolha seus itens e equipe sua identidade na comunidade.</p></div><button type="button" id="rebornEditProfile">Editar foto e nickname</button>';
store.prepend(storeIntro);
$('rebornEditProfile')?.addEventListener('click',()=>{$('chatProfile')?.click()||$('v4EditChatProfile')?.click()});
// O atalho antigo dentro do chat não é mais a porta de entrada da loja.
$('chatCustomize')?.setAttribute('hidden','');
const areas=[history,analytics,central,store];
function activate(id){const map={rebornHistory:history,rebornAnalytics:analytics,rebornSignals:central,rebornStore:store};for(const a of areas)a.hidden=a!==map[id];document.querySelectorAll('.reborn-nav-card').forEach(b=>b.classList.toggle('is-active',b.id===id));try{sessionStorage.setItem('rb-v5-area',id)}catch{}}
$('rebornHistory')?.addEventListener('click',()=>activate('rebornHistory'));
$('rebornAnalytics')?.addEventListener('click',()=>activate('rebornAnalytics'));
$('rebornSignals')?.addEventListener('click',()=>activate('rebornSignals'));
$('rebornStoreHeader')?.addEventListener('click',()=>{activate('rebornStore');void loadWallet()});
$('rebornQuickPublish')?.addEventListener('click',()=>{if(!window.RadarAccount?.get?.().profile){window.RadarAccount?.open?.();return}$('v4Publish')?.click()});
// Compatibilidade com atalhos antigos: agora apenas troca de área, sem rolagem para a página inteira.
$('v4PanelTab')?.addEventListener('click',()=>{});
let wallet=null,tab='shop',guest=true;
const catalog=[{id:'frame-neon',type:'frame',name:'Neon Blitz',price:5,style:'neon'},{id:'frame-thunder',type:'frame',name:'Thunder',price:10,style:'thunder'},{id:'frame-royal',type:'frame',name:'Royal Gold',price:15,style:'royal'},{id:'frame-legend',type:'frame',name:'Lenda',price:25,style:'legend'},{id:'pendant-star',type:'pendant',name:'Estrela',price:5,style:'⭐'},{id:'pendant-lightning',type:'pendant',name:'Raio',price:10,style:'⚡'},{id:'pendant-diamond',type:'pendant',name:'Diamante',price:15,style:'💎'},{id:'pendant-crown',type:'pendant',name:'Coroa',price:25,style:'👑'},{id:'bg-graphite',type:'chat_bg',name:'Grafite',price:5,style:'graphite'},{id:'bg-electric',type:'chat_bg',name:'Elétrico',price:10,style:'electric'},{id:'bg-aurora',type:'chat_bg',name:'Aurora',price:15,style:'aurora'},{id:'bg-obsidian',type:'chat_bg',name:'Obsidiana',price:25,style:'obsidian'}];
const money=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:1});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function loadWallet(){const err=$('rebornCustomizeError');if(err)err.textContent='';try{if(!window.RadarAccount?.get?.().profile){guest=true;wallet={balance:0,inventory:[],equipped:{},shop:catalog};$('rebornWalletBalance').textContent='Entre para ver seu saldo';$('rebornRewards').textContent='Entre na sua conta para comprar e equipar itens. Você pode conhecer toda a coleção abaixo.';renderShop();renderInventory();return}guest=false;const r=await window.RadarAccount.api('economy');wallet=r.wallet;$('rebornWalletBalance').textContent=money(wallet.balance)+' BC';$('rebornRewards').textContent=`Hoje: ${r.daily.rank?r.daily.rank+'º lugar':'—'} · ${r.daily.signals} sinal(is) | Semana: ${r.weekly.rank?r.weekly.rank+'º lugar':'—'} · ${r.weekly.signals} sinal(is)${wallet.weeklyKit?' · KIT TOP 1 ATIVO':''}`;renderShop();renderInventory()}catch(e){if(err)err.textContent=e.message}}
function itemPreview(item){const el=document.createElement('div');el.className='reborn-item-visual '+esc(item.style);if(item.type==='frame'){el.innerHTML='<span class="preview-avatar">⚡</span>'}else if(item.type==='pendant'){el.innerHTML='<span class="preview-pendant">'+esc(item.style)+'</span><span class="preview-avatar">●</span>'}else{el.innerHTML='<span class="preview-chat-line"></span><span class="preview-chat-line short"></span>'}return el}
function renderShop(){const host=$('rebornShop');if(!host||!wallet)return;host.hidden=tab!=='shop';$('rebornInventory').hidden=tab!=='inventory';if(tab!=='shop')return;host.replaceChildren();const groups=[['frame','Molduras de perfil'],['pendant','Pingentes'],['chat_bg','Fundos de chat']];for(const [type,title] of groups){const h=document.createElement('h3');h.textContent=title;host.append(h);const grid=document.createElement('div');grid.className='reborn-item-grid';for(const item of wallet.shop.filter(x=>x.type===type)){const owned=wallet.inventory.some(x=>x.item_id===item.id);const card=document.createElement('article');card.className='reborn-item-card';card.append(itemPreview(item));const name=document.createElement('b');name.textContent=item.name;const price=document.createElement('small');price.textContent=item.price+' BC';const btn=document.createElement('button');btn.type='button';btn.disabled=owned||(!guest&&wallet.balance<item.price);btn.textContent=owned?'No inventário':guest?'Entrar para comprar':wallet.balance<item.price?'Saldo insuficiente':'Comprar por '+item.price+' BC';btn.onclick=()=>guest?window.RadarAccount?.open?.():purchase(item.id,btn);card.append(name,price,btn);grid.append(card)}host.append(grid)}}
function renderInventory(){const host=$('rebornInventory');if(!host||!wallet)return;host.hidden=tab!=='inventory';if(tab!=='inventory')return;host.replaceChildren();const owned=wallet.shop.filter(x=>wallet.inventory.some(i=>i.item_id===x.id));if(!owned.length){host.textContent='Seu inventário está vazio. Conquiste BLITZ COINS e visite a loja.';return}for(const type of ['frame','pendant','chat_bg']){const title=type==='frame'?'Molduras':type==='pendant'?'Pingentes':'Fundos de chat';const h=document.createElement('h3');h.textContent=title;host.append(h);for(const item of owned.filter(x=>x.type===type)){const row=document.createElement('div');row.className='reborn-inventory-row';const label=document.createElement('span');label.textContent=item.name;const btn=document.createElement('button');btn.type='button';btn.textContent=wallet.equipped?.[type]===item.id?'Equipado':'Equipar';btn.onclick=()=>equip(type,item.id,btn);row.append(label,btn);host.append(row)}if(owned.some(x=>x.type===type)){const row=document.createElement('div');row.className='reborn-inventory-row';const label=document.createElement('span');label.textContent='Remover '+title.toLowerCase();const btn=document.createElement('button');btn.type='button';btn.textContent='Remover';btn.onclick=()=>equip(type,'',btn);row.append(label,btn);host.append(row)}}}
async function purchase(id,btn){btn.disabled=true;try{const r=await window.RadarAccount.api('purchase',{item:id});wallet=r.wallet;$('rebornWalletBalance').textContent=money(wallet.balance)+' BC';renderShop();renderInventory()}catch(e){$('rebornCustomizeError').textContent=e.message;btn.disabled=false}}
async function equip(type,id,btn){btn.disabled=true;try{const r=await window.RadarAccount.api('equip',{type,item:id});wallet=r.wallet;renderInventory()}catch(e){$('rebornCustomizeError').textContent=e.message;btn.disabled=false}}
document.querySelectorAll('[data-customize-tab]').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.customizeTab==='profile'){$('chatProfile')?.click();return}tab=b.dataset.customizeTab==='inventory'?'inventory':'shop';document.querySelectorAll('[data-customize-tab]').forEach(x=>x.classList.toggle('active',x===b));renderShop();renderInventory()}));
window.addEventListener('rb-v4-account',e=>{if(e.detail?.profile&& !store.hidden)void loadWallet()});
// Preferência individual do pop-up de branco permanece local ao navegador.
const KEY='rb-v5-white-popup';let popup=true;try{popup=localStorage.getItem(KEY)!=='0'}catch{}const btn=$('whitePopupToggle'),alert=$('whiteAlert');function paint(){if(btn){btn.textContent='Pop-up: '+(popup?'ligado':'desligado');btn.setAttribute('aria-pressed',String(popup))}if(alert)alert.hidden=!popup}paint();btn?.addEventListener('click',()=>{popup=!popup;try{localStorage.setItem(KEY,popup?'1':'0')}catch{}paint()});
let initial='rebornHistory';try{const saved=sessionStorage.getItem('rb-v5-area');if(['rebornHistory','rebornAnalytics','rebornSignals','rebornStore'].includes(saved))initial=saved}catch{}activate(initial);
})();
