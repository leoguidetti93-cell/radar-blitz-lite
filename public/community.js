(()=>{
'use strict';
const by=id=>document.getElementById(id), panel=by('communityPanel'), root=document.documentElement;
const get=k=>{try{return localStorage.getItem(k)}catch{return null}},set=(k,v)=>{try{localStorage.setItem(k,v)}catch{}},remove=k=>{try{localStorage.removeItem(k)}catch{}};
function theme(mode){root.dataset.theme=mode;by('themeToggle').textContent=mode==='light'?'☾ Tema escuro':'☀ Tema claro';document.querySelector('meta[name="theme-color"]').content=mode==='light'?'#f1f3f6':'#090b0e';set('rb-theme',mode)}
theme(get('rb-theme')==='light'?'light':'dark');by('themeToggle').onclick=()=>theme(root.dataset.theme==='light'?'dark':'light');
const chatBase=(window.RADAR_CHAT_API||'').replace(/\/$/,'');let ws=null,retry=null,wait=1000,credentials=null,me=null,admin=false,locked=false,pin=0,messages=[],replyId=null,unread=0;
let token=get('rb-chat-token');if(!token||!/^[a-f0-9]{64}$/.test(token)){token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');set('rb-chat-token',token)}
const error=s=>by('chatError').textContent=s||'';
const state=s=>by('chatStatus').textContent=s;
const mobile=matchMedia('(max-width:850px)'), fab=by('chatFab'), grip=by('chatGrip');
let mode='minimized', compactHeight=null, drag=null;
const toggleLabel=()=>{const count=unread>99?'99+':String(unread);by('communityToggle').textContent='Comunidade'+(unread?' ('+count+')':'');by('chatUnread').textContent=count;by('chatUnread').hidden=!unread;fab.setAttribute('aria-label','Abrir comunidade'+(unread?' — '+count+' mensagens não lidas':''));};
function viewport(){const v=window.visualViewport;const h=v?.height||window.innerHeight;const bottom=Math.max(0,window.innerHeight-h-(v?.offsetTop||0));panel.style.setProperty('--chat-viewport',h+'px');panel.style.setProperty('--chat-bottom',bottom+'px');panel.classList.toggle('chat-keyboard',mobile.matches&&bottom>100);if(compactHeight!==null)panel.style.setProperty('--chat-compact-height',Math.min(compactHeight,Math.max(240,h-12))+'px');}
function setMode(next){const wasHidden=panel.hidden;mode=next;const open=mode!=='minimized';panel.hidden=!open;fab.hidden=open;panel.dataset.mode=mode;document.body.classList.toggle('community-open',open);document.body.classList.toggle('community-maximized',mode==='maximized');by('communityToggle').setAttribute('aria-expanded',String(open));by('chatMax').textContent=mode==='maximized'?'↙':'⛶';by('chatMax').setAttribute('aria-label',mode==='maximized'?'Restaurar comunidade':'Maximizar comunidade');by('chatMax').title=mode==='maximized'?'Restaurar':'Maximizar';set('rb-chat-open',open?'1':'0');if(open){unread=0;toggleLabel();if(credentials&&!ws)connect();viewport();if(wasHidden)requestAnimationFrame(scrollBottom);}else{if(panel.contains(document.activeElement))document.activeElement.blur();toggleLabel();}}
function openPanel(open){setMode(open?'compact':'minimized');}
by('communityToggle').onclick=()=>openPanel(panel.hidden);by('chatClose').onclick=()=>{setMode('minimized');fab.focus({preventScroll:true});};fab.onclick=()=>openPanel(true);by('chatMax').onclick=()=>setMode(mode==='maximized'?'compact':'maximized');
function resizeCompact(height){compactHeight=Math.max(240,Math.min(height,(window.visualViewport?.height||innerHeight)-12));panel.style.setProperty('--chat-compact-height',compactHeight+'px');}
grip.addEventListener('pointerdown',e=>{if(!mobile.matches||mode!=='compact'||e.button!==0)return;drag={y:e.clientY,height:panel.getBoundingClientRect().height,id:e.pointerId};grip.setPointerCapture(e.pointerId);e.preventDefault();});
grip.addEventListener('pointermove',e=>{if(drag&&e.pointerId===drag.id)resizeCompact(drag.height+drag.y-e.clientY);});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])grip.addEventListener(ev,()=>{drag=null;});
grip.addEventListener('keydown',e=>{if(!mobile.matches||mode!=='compact'||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();resizeCompact(panel.getBoundingClientRect().height+(e.key==='ArrowUp'?40:-40));});
window.addEventListener('resize',viewport);window.visualViewport?.addEventListener('resize',viewport);window.visualViewport?.addEventListener('scroll',viewport);mobile.addEventListener('change',()=>{compactHeight=null;panel.style.removeProperty('--chat-compact-height');viewport();});
function send(data){if(ws?.readyState!==1){error('Conexão indisponível. Aguarde a reconexão.');return false;}ws.send(JSON.stringify(data));return true;}
function scrollBottom(){const x=by('chatMessages');x.scrollTop=x.scrollHeight;}
function elt(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function cmd(label,fn){const b=elt('button','chat-action',label);b.type='button';b.onclick=fn;return b;}
function renderPin(){const el=by('chatPinned'),m=messages.find(x=>x.id===pin);el.replaceChildren();el.hidden=!m;if(!m)return;el.append(elt('strong','','📌 Comunicado fixado'),elt('p','',m.body));if(admin)el.append(cmd('Desafixar',()=>send({type:'pin',id:0})));}
function selectReply(m){replyId=m.id;const el=by('chatReply');el.hidden=false;el.replaceChildren(elt('span','','Respondendo a '+m.nick+': '+m.body.slice(0,70)),cmd('×',clearReply));by('chatText').focus();}
function clearReply(){replyId=null;by('chatReply').hidden=true;by('chatReply').replaceChildren();}
function renderMessages(forceScroll=false){
 const box=by('chatMessages'),near=box.scrollHeight-box.scrollTop-box.clientHeight<90,oldTop=box.scrollTop,openMenu=box.querySelector('.chat-message-menu[open]')?.dataset.messageId;
 box.replaceChildren();
 for(const m of messages){
  const row=elt('article','chat-message'+(m.admin?' chat-admin':''));
  const avatar=m.admin?elt('img','chat-avatar'):elt('div','chat-avatar',String(m.nick||'?')[0].toUpperCase());if(m.admin){avatar.src='/analista-blitz.webp';avatar.alt='Analista da Blitz';}
  const body=elt('div','chat-message-body'),head=elt('div','chat-message-head');head.append(elt('strong','',m.nick));if(m.admin)head.append(elt('span','admin-label','ADMIN'));head.append(elt('time','',new Date(m.at).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'})));
  const menu=elt('details','chat-message-menu');menu.dataset.messageId=String(m.id);const summary=elt('summary','','⋯');summary.setAttribute('aria-label','Opções da mensagem de '+m.nick);summary.title='Opções da mensagem';menu.append(summary);if(openMenu===String(m.id))menu.open=true;
  const actions=elt('div','chat-actions');const add=(label,fn)=>actions.append(cmd(label,()=>{menu.open=false;fn();}));
  add('Responder',()=>selectReply(m));if(admin||m.member===me)add('Excluir',()=>{if(confirm('Excluir esta mensagem?'))send({type:'delete',id:m.id})});if(admin){add('Fixar',()=>send({type:'pin',id:m.id}));if(!m.admin){add('Silenciar',()=>send({type:'mute',member:m.member}));add('Liberar fala',()=>send({type:'unmute',member:m.member}));add('Banir',()=>{if(confirm('Banir este perfil?'))send({type:'ban',member:m.member})});add('Desbanir',()=>send({type:'unban',member:m.member}));}}
  menu.append(actions);head.append(menu);body.append(head);if(m.replynick)body.append(elt('small','chat-quote','↳ '+m.replynick));body.append(elt('p','',m.body));row.append(avatar,body);box.append(row);
 }
 renderPin();if(!panel.hidden){if((near||forceScroll)&&!openMenu)scrollBottom();else box.scrollTop=oldTop;}
}
by('chatMessages').addEventListener('toggle',e=>{if(e.target.matches('.chat-message-menu')&&e.target.open)for(const m of by('chatMessages').querySelectorAll('.chat-message-menu[open]'))if(m!==e.target)m.open=false;},true);
document.addEventListener('click',e=>{if(!e.target.closest('.chat-message-menu'))for(const m of by('chatMessages').querySelectorAll('.chat-message-menu[open]'))m.open=false;});
function updateLock(){by('chatText').disabled=locked&&!admin;by('chatForm').querySelector('button').disabled=locked&&!admin;by('chatLock').hidden=!admin;by('chatLock').textContent=locked?'Liberar chat':'Bloquear chat';if(locked&&!admin)error('Somente a administração pode escrever agora.');}
function showRoom(){by('chatJoin').hidden=true;by('chatRoom').hidden=false;updateLock();}
function stop(clear=false){credentials=null;clearTimeout(retry);retry=null;if(ws){const old=ws;ws=null;old.close();}me=null;admin=false;messages=[];pin=0;locked=false;clearReply();if(clear)remove('rb-chat-nick');by('chatJoin').hidden=false;by('chatRoom').hidden=true;state('Desconectado');error('');}
function connect(){if(!credentials||ws)return;if(!chatBase){error('Configure o endereço da Comunidade.');return;}clearTimeout(retry);try{const u=new URL(chatBase+'/ws');u.protocol=u.protocol==='https:'?'wss:':'ws:';const s=ws=new WebSocket(u);state('Conectando…');s.onopen=()=>{s.send(JSON.stringify({type:'join',...credentials}));};s.onmessage=e=>{try{const p=JSON.parse(e.data);if(p.type==='welcome'){me=p.me;admin=!!p.admin;locked=!!p.locked;messages=p.messages||[];pin=p.pin||0;wait=1000;if(!admin){set('rb-chat-nick',p.nick);credentials={token,nick:p.nick}}state('Conectado');showRoom();error('');renderMessages(true);}else if(p.type==='presence'){state('● '+p.online+' online');}else if(p.type==='message'){const fresh=!messages.some(x=>x.id===p.message.id);if(fresh)messages.push(p.message);messages=messages.slice(-200);if(fresh&&panel.hidden&&p.message.member!==me){unread++;toggleLabel()}renderMessages();}else if(p.type==='trim'){messages=messages.filter(x=>!p.ids.includes(x.id));pin=p.pin||0;renderMessages();}else if(p.type==='pin'){pin=p.id;renderPin();}else if(p.type==='lock'){locked=!!p.locked;updateLock();if(!locked)error('');}else if(p.type==='error'){if(!me){const msg=p.message;stop(false);error(msg);}else error(p.message);}else if(p.type==='notice'){error(p.message)}}catch(err){console.warn('Comunidade',err)}};s.onerror=()=>s.close();s.onclose=e=>{if(ws!==s)return;ws=null;state('Desconectado');if(e.code===1008){stop(false);error('Acesso bloqueado ou limite de tentativas.');return;}if(credentials){state('Reconectando…');retry=setTimeout(connect,wait);wait=Math.min(wait*2,30000)}}}catch{state('Comunidade indisponível');retry=setTimeout(connect,30000)}}
by('chatJoinForm').onsubmit=e=>{e.preventDefault();const nick=by('chatNick').value.trim();if(nick.length<3||nick.length>24)return error('Informe um apelido de 3 a 24 caracteres.');credentials={token,nick};error('');connect()};
by('chatAdminLogin').onclick=()=>{const secret=prompt('Chave administrativa da Comunidade:');if(!secret)return;credentials={admin:secret};error('');connect()};
by('chatLeave').onclick=()=>{stop(true);unread=0;toggleLabel()};
by('chatForm').onsubmit=e=>{e.preventDefault();const input=by('chatText'),text=input.value.trim();if(!text)return;error('');if(send({type:'say',text,reply:replyId})){input.value='';clearReply()}};
by('chatEmoji').onclick=()=>{const input=by('chatText'),existing=by('chatEmojiPicker');if(existing){existing.remove();return;}const picker=elt('div','chat-controls');picker.id='chatEmojiPicker';for(const emoji of ['⚡','🙂','😂','👏','👍','❤️','🔥','👀'])picker.append(cmd(emoji,()=>{input.value=(input.value+' '+emoji).slice(0,500);picker.remove();input.focus()}));by('chatEmoji').parentElement.after(picker)};by('chatLock').onclick=()=>send({type:'lock',locked:!locked});
const stored=get('rb-chat-nick');if(stored){by('chatNick').value=stored;credentials={token,nick:stored};}
const open=get('rb-chat-open');openPanel(open===null?true:open==='1');if(credentials&&!ws)connect();
})();
