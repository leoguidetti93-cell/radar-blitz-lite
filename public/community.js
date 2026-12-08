(()=>{
'use strict';
const by=id=>document.getElementById(id), panel=by('communityPanel'), root=document.documentElement;
const get=k=>{try{return localStorage.getItem(k)}catch{return null}},set=(k,v)=>{try{localStorage.setItem(k,v)}catch{}},remove=k=>{try{localStorage.removeItem(k)}catch{}};
function theme(mode){root.dataset.theme=mode;by('themeToggle').textContent=mode==='light'?'☾ Tema escuro':'☀ Tema claro';document.querySelector('meta[name="theme-color"]').content=mode==='light'?'#f1f3f6':'#090b0e';set('rb-theme',mode)}
theme(get('rb-theme')==='light'?'light':'dark');by('themeToggle').onclick=()=>theme(root.dataset.theme==='light'?'dark':'light');
const chatBase=(window.RADAR_CHAT_API||'').replace(/\/$/,'');let ws=null,retry=null,wait=1000,credentials=null,me=null,admin=false,locked=false,pin=0,messages=[],replyId=null,unread=0,myNick="",myAvatar=null;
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
const validMedia=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
const mediaUrl=id=>validMedia(id)?chatBase+'/media/'+id:'';
function makeAvatar(nick,id,isAdmin){const url=isAdmin?'/analista-blitz.webp':mediaUrl(id),fallback=()=>elt('div','chat-avatar',String(nick||'?')[0].toUpperCase());if(!url)return fallback();const img=elt('img','chat-avatar');img.alt='Foto de '+nick;img.loading='lazy';img.src=url;img.onerror=()=>img.replaceWith(fallback());return img;}
function imageContent(m){if(m.kind==='emoji-sticker')return elt('div','chat-big-sticker',m.body);if(!validMedia(m.media))return null;const img=elt('img','chat-upload'+(m.kind==='sticker'?' chat-upload-sticker':''));img.src=mediaUrl(m.media);img.loading='lazy';img.alt=m.kind==='sticker'?'Figurinha':'Foto compartilhada';const b=cmd('',()=>{by('chatImageLarge').src=img.src;by('chatImageDialog').showModal()});b.className='chat-image-button';b.setAttribute('aria-label','Ampliar imagem');b.append(img);img.onerror=()=>{b.replaceWith(elt('small','','Imagem indisponível'))};return b;}
function renderPin(){const el=by('chatPinned'),m=messages.find(x=>x.id===pin);el.replaceChildren();el.hidden=!m;if(!m)return;el.append(elt('strong','','📌 Comunicado fixado'),elt('p','',m.body));if(m.media){const img=imageContent(m);if(img)el.append(img);}if(admin)el.append(cmd('Desafixar',()=>send({type:'pin',id:0})));}
function selectReply(m){replyId=m.id;const el=by('chatReply');el.hidden=false;el.replaceChildren(elt('span','','Respondendo a '+m.nick+': '+m.body.slice(0,70)),cmd('×',clearReply));by('chatText').focus();}
function clearReply(){replyId=null;by('chatReply').hidden=true;by('chatReply').replaceChildren();}
function renderMessages(forceScroll=false){
 const box=by('chatMessages'),near=box.scrollHeight-box.scrollTop-box.clientHeight<90,oldTop=box.scrollTop,openMenu=box.querySelector('.chat-message-menu[open]')?.dataset.messageId;
 box.replaceChildren();
 for(const m of messages){
  const row=elt('article','chat-message'+(m.admin?' chat-admin':''));
  const avatar=cmd('',()=>openProfile(m));avatar.className='chat-avatar-button';avatar.setAttribute('aria-label','Perfil de '+m.nick);avatar.append(makeAvatar(m.nick,m.avatar,m.admin));
  const body=elt('div','chat-message-body'),head=elt('div','chat-message-head');const nickButton=cmd(m.nick,()=>openProfile(m));nickButton.className='chat-nick-button';head.append(nickButton);if(m.admin)head.append(elt('span','admin-label','ADMIN'));head.append(elt('time','',new Date(m.at).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'})));
  const menu=elt('details','chat-message-menu');menu.dataset.messageId=String(m.id);const summary=elt('summary','','⋯');summary.setAttribute('aria-label','Opções da mensagem de '+m.nick);summary.title='Opções da mensagem';menu.append(summary);if(openMenu===String(m.id))menu.open=true;
  const actions=elt('div','chat-actions');const add=(label,fn)=>actions.append(cmd(label,()=>{menu.open=false;fn();}));
  add('Responder',()=>selectReply(m));if(admin||m.member===me)add('Excluir',()=>{if(confirm('Excluir esta mensagem?'))send({type:'delete',id:m.id})});if(admin){add('Fixar',()=>send({type:'pin',id:m.id}));if(!m.admin){if(m.avatar)add('Remover foto de perfil',()=>{if(confirm('Remover foto deste membro?'))send({type:'remove-avatar',member:m.member})});add('Silenciar',()=>send({type:'mute',member:m.member}));add('Liberar fala',()=>send({type:'unmute',member:m.member}));add('Banir',()=>{if(confirm('Banir este perfil?'))send({type:'ban',member:m.member})});add('Desbanir',()=>send({type:'unban',member:m.member}));}}
  menu.append(actions);head.append(menu);body.append(head);if(m.replynick)body.append(elt('small','chat-quote','↳ '+m.replynick));const visual=imageContent(m);if(visual)body.append(visual);if(m.kind!=='emoji-sticker'&&(!m.media||!['📷 Foto','Figurinha'].includes(m.body)))body.append(elt('p','',m.body));row.append(avatar,body);box.append(row);
 }
 renderPin();if(!panel.hidden){if((near||forceScroll)&&!openMenu)scrollBottom();else box.scrollTop=oldTop;}
}
by('chatMessages').addEventListener('toggle',e=>{if(e.target.matches('.chat-message-menu')&&e.target.open)for(const m of by('chatMessages').querySelectorAll('.chat-message-menu[open]'))if(m!==e.target)m.open=false;},true);
document.addEventListener('click',e=>{if(!e.target.closest('.chat-message-menu'))for(const m of by('chatMessages').querySelectorAll('.chat-message-menu[open]'))m.open=false;});
function updateLock(){by('chatText').disabled=locked&&!admin;by('chatForm').querySelector('button').disabled=locked&&!admin;by('chatPhoto').disabled=locked&&!admin;by('chatSticker').disabled=locked&&!admin;by('chatLock').hidden=!admin;by('chatLock').textContent=locked?'Liberar chat':'Bloquear chat';if(locked&&!admin)error('Somente a administração pode escrever agora.');}
function showRoom(){by('chatJoin').hidden=true;by('chatRoom').hidden=false;updateLock();}
function stop(clear=false){credentials=null;clearTimeout(retry);retry=null;if(ws){const old=ws;ws=null;old.close();}me=null;admin=false;myNick='';myAvatar=null;messages=[];pin=0;locked=false;clearReply();if(clear)remove('rb-chat-nick');by('chatJoin').hidden=false;by('chatRoom').hidden=true;state('Desconectado');error('');}
function connect(){if(!credentials||ws)return;if(!chatBase){error('Configure o endereço da Comunidade.');return;}clearTimeout(retry);try{const u=new URL(chatBase+'/ws');u.protocol=u.protocol==='https:'?'wss:':'ws:';const s=ws=new WebSocket(u);state('Conectando…');s.onopen=()=>{s.send(JSON.stringify({type:'join',...credentials}));};s.onmessage=e=>{try{const p=JSON.parse(e.data);if(p.type==='welcome'){me=p.me;admin=!!p.admin;myNick=p.nick;myAvatar=p.avatar||null;locked=!!p.locked;messages=p.messages||[];pin=p.pin||0;wait=1000;if(!admin){set('rb-chat-nick',p.nick);credentials={token,nick:p.nick}}state('Conectado');showRoom();error('');renderMessages(true);}else if(p.type==='presence'){state('● '+p.online+' online');}else if(p.type==='message'){const fresh=!messages.some(x=>x.id===p.message.id);if(fresh)messages.push(p.message);if(p.message.member===me&&p.message.kind&&p.message.kind!=='text'&&by('chatMediaDialog').open){by('chatMediaDialog').close();clearReply();}messages=messages.slice(-200);if(fresh&&panel.hidden&&p.message.member!==me){unread++;toggleLabel()}renderMessages();}else if(p.type==='profile'){for(const m of messages)if(m.member===p.member){m.nick=p.nick;m.avatar=p.avatar;}if(p.member===me){myNick=p.nick;myAvatar=p.avatar;set('rb-chat-nick',p.nick);credentials={token,nick:p.nick};if(by('chatProfileDialog').open)by('chatProfileDialog').close();}renderMessages();}else if(p.type==='trim'){messages=messages.filter(x=>!p.ids.includes(x.id));pin=p.pin||0;renderMessages();}else if(p.type==='pin'){pin=p.id;renderPin();}else if(p.type==='lock'){locked=!!p.locked;updateLock();if(!locked)error('');}else if(p.type==='error'){if(!me){const msg=p.message;stop(false);error(msg);}else {error(p.message);if(by('chatMediaDialog').open)by('chatMediaError').textContent=p.message;if(by('chatProfileDialog').open)by('chatProfileError').textContent=p.message;by('chatMediaSend').disabled=!mediaData;by('chatProfileSave').disabled=false;}}else if(p.type==='notice'){error(p.message)}}catch(err){console.warn('Comunidade',err)}};s.onerror=()=>s.close();s.onclose=e=>{if(ws!==s)return;ws=null;state('Desconectado');if(e.code===1008){stop(false);error('Acesso bloqueado ou limite de tentativas.');return;}if(credentials){state('Reconectando…');retry=setTimeout(connect,wait);wait=Math.min(wait*2,30000)}}}catch{state('Comunidade indisponível');retry=setTimeout(connect,30000)}}
by('chatJoinForm').onsubmit=e=>{e.preventDefault();const nick=by('chatNick').value.trim();if(nick.length<3||nick.length>24)return error('Informe um apelido de 3 a 24 caracteres.');credentials={token,nick};error('');connect()};
by('chatAdminLogin').onclick=()=>{const secret=prompt('Chave administrativa da Comunidade:');if(!secret)return;credentials={admin:secret};error('');connect()};
by('chatLeave').onclick=()=>{stop(true);unread=0;toggleLabel()};
by('chatForm').onsubmit=e=>{e.preventDefault();const input=by('chatText'),text=input.value.trim();if(!text)return;error('');if(send({type:'say',text,reply:replyId})){input.value='';clearReply()}};
by('chatEmoji').onclick=()=>{const input=by('chatText'),existing=by('chatEmojiPicker');if(existing){existing.remove();return;}const picker=elt('div','chat-controls');picker.id='chatEmojiPicker';for(const emoji of ['⚪','⚫','🟡','⚡','🙂','😂','👏','👍','❤️','🔥','👀'])picker.append(cmd(emoji,()=>{input.value=(input.value+' '+emoji).slice(0,500);picker.remove();input.focus()}));by('chatEmoji').parentElement.after(picker)};by('chatLock').onclick=()=>send({type:'lock',locked:!locked});

const quickStickers=['⚪','⚫','🟡','⚡','😂','🔥','👏','❤️','👍','🎯'];
let mediaMode='photo',mediaData=null,avatarDraft=undefined,mediaGeneration=0,avatarGeneration=0;
// Normalize canvas WebP before upload: remove optional metadata, retain alpha.
function normalizeWebP(b64){
 const b=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),v=new DataView(b.buffer),tag=i=>String.fromCharCode(...b.subarray(i,i+4));
 if(b.length<20||tag(0)!=='RIFF'||tag(8)!=='WEBP'||v.getUint32(4,true)+8!==b.length)throw Error('Imagem WebP inválida.');
 const chunks=[];let ext=null,alpha=false,images=0;
 for(let i=12;i<b.length;){if(i+8>b.length)throw Error('Imagem incompleta.');const t=tag(i),n=v.getUint32(i+4,true),end=i+8+n+(n%2);if(end>b.length)throw Error('Imagem incompleta.');
  if(t==='VP8X'){if(n!==10||ext||i!==12||(b[i+8]&~0x3c))throw Error('Imagem animada ou inválida.');ext=b.slice(i,end);}
  else if(t==='ALPH'){if(alpha)throw Error('Imagem inválida.');alpha=true;chunks.push(b.slice(i,end));}
  else if(t==='VP8 '||t==='VP8L'){images++;chunks.push(b.slice(i,end));}
  else if(!['ICCP','EXIF','XMP '].includes(t))throw Error('Imagem animada ou inválida.');i=end;
 }
 if(images!==1||(alpha&&!ext))throw Error('Imagem inválida.');
 // An opaque single-frame image needs no extended header; VP8L includes its own alpha.
 if(alpha){ext[8]=0x10;ext[9]=ext[10]=ext[11]=0;chunks.unshift(ext);}
 const out=new Uint8Array(12+chunks.reduce((n,c)=>n+c.length,0));out.set(b.subarray(0,12));let pos=12;for(const c of chunks){out.set(c,pos);pos+=c.length;}new DataView(out.buffer).setUint32(4,out.length-8,true);
 let bin='';for(let i=0;i<out.length;i+=8192)bin+=String.fromCharCode(...out.subarray(i,i+8192));return btoa(bin);
}
async function compress(file,kind){
 if(!file||file.size>12*1024*1024||!/^image\//.test(file.type)||file.type==='image/svg+xml')throw Error('Escolha uma imagem de até 12 MB (não SVG).');
 const url=URL.createObjectURL(file),img=new Image();try{img.src=url;await img.decode();const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h||w*h>50000000)throw Error('Imagem muito grande.');const side=kind==='avatar'?128:kind==='sticker'?384:960,max=kind==='avatar'?30720:kind==='sticker'?61440:122880,c=document.createElement('canvas'),x=c.getContext('2d');if(!x)throw Error('Seu navegador não permite editar imagens.');
 const dims=(size)=>{const ratio=Math.min(1,size/Math.max(w,h));c.width=kind==='avatar'?128:Math.max(1,Math.round(w*ratio));c.height=kind==='avatar'?128:Math.max(1,Math.round(h*ratio));if(kind==='avatar'){const crop=Math.min(w,h);x.drawImage(img,(w-crop)/2,(h-crop)/2,crop,crop,0,0,128,128);}else{x.drawImage(img,0,0,c.width,c.height);}};
 for(const size of [side,Math.round(side*.75),Math.round(side*.5)]){dims(size);for(const q of [.82,.65,.48,.32]){const data=c.toDataURL('image/webp',q);if(!data.startsWith('data:image/webp;base64,'))throw Error('Navegador sem suporte a WebP.');const b64=normalizeWebP(data.split(',')[1]);if(atob(b64).length<=max)return b64;}}
 throw Error('Não foi possível comprimir a imagem. Escolha outra.');}finally{URL.revokeObjectURL(url);}
}
function openMedia(kind){mediaMode=kind;mediaData=null;mediaGeneration++;by('chatMediaTitle').textContent=kind==='photo'?'Enviar foto':'Enviar figurinha';by('chatMediaHint').textContent=kind==='photo'?'Escolha uma imagem ou cole um print (Ctrl+V). A foto será visível para toda a comunidade. Não envie dados pessoais.':'Escolha uma figurinha rápida ou uma imagem da galeria (estática).';by('chatMediaFile').value='';by('chatMediaCaption').value='';by('chatMediaPreview').hidden=true;by('chatMediaPreview').removeAttribute('src');by('chatMediaError').textContent='';by('chatMediaSend').disabled=true;const list=by('chatStickerList');list.hidden=kind!=='sticker';list.replaceChildren();if(kind==='sticker')for(const e of quickStickers){const b=cmd(e,()=>{if(send({type:'say',kind:'emoji-sticker',text:e,reply:replyId})){by('chatMediaError').textContent='Enviando…';}});b.className='chat-sticker-option';list.append(b);}by('chatMediaDialog').showModal();}
by('chatPhoto').onclick=()=>openMedia('photo');by('chatSticker').onclick=()=>openMedia('sticker');by('chatMediaClose').onclick=()=>by('chatMediaDialog').close();by('chatMediaDialog').addEventListener('close',()=>{mediaGeneration++;mediaData=null;by('chatMediaPreview').removeAttribute('src');});
async function prepareMedia(file){const gen=++mediaGeneration,kind=mediaMode;mediaData=null;by('chatMediaSend').disabled=true;by('chatMediaPreview').hidden=true;by('chatMediaError').textContent='Preparando imagem…';try{const data=await compress(file,kind);if(gen!==mediaGeneration)return;mediaData=data;by('chatMediaPreview').src='data:image/webp;base64,'+data;by('chatMediaPreview').hidden=false;by('chatMediaSend').disabled=false;by('chatMediaError').textContent='';}catch(e){if(gen===mediaGeneration)by('chatMediaError').textContent=e.message;}}
by('chatMediaFile').onchange=()=>prepareMedia(by('chatMediaFile').files[0]);
function pasteImage(e){
 if(!me||panel.hidden||(locked&&!admin)||by('chatProfileDialog').open||by('chatImageDialog').open)return;
 const dialog=by('chatMediaDialog');if(dialog.open&&by('chatMediaError').textContent==='Enviando…')return;
 const clipboard=e.clipboardData;if(!clipboard)return;
 const file=Array.from(clipboard.items||[]).filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).find(Boolean)||Array.from(clipboard.files||[]).find(f=>f.type.startsWith('image/'));
 if(!file)return; // Let ordinary text paste work normally.
 e.preventDefault();
 if(!dialog.open)openMedia('photo');
 by('chatMediaFile').value='';prepareMedia(file);
}
panel.addEventListener('paste',pasteImage);by('chatMediaDialog').addEventListener('paste',pasteImage);

by('chatMediaForm').onsubmit=e=>{e.preventDefault();if(!mediaData||by('chatMediaSend').disabled)return;if(send({type:'say',kind:mediaMode,image:mediaData,text:by('chatMediaCaption').value.trim(),reply:replyId})){by('chatMediaSend').disabled=true;by('chatMediaError').textContent='Enviando…';}};
function profilePreview(nick,url){const el=by('chatProfileAvatar');el.replaceChildren();if(url){const img=elt('img');img.alt='Foto do perfil';img.src=url;el.append(img);}else el.append(elt('span','',String(nick||'?')[0].toUpperCase()));}
function openProfile(m){const own=m.member===me&&!admin;avatarGeneration++;avatarDraft=undefined;by('chatProfileTitle').textContent=own?'Meu perfil':m.nick+(m.admin?' · ADMIN':'');by('chatProfileEdit').hidden=!own;by('chatProfileNick').disabled=!own;by('chatProfileNick').value=m.nick||'';by('chatAvatarFile').value='';by('chatProfileSave').disabled=false;by('chatProfileError').textContent='';profilePreview(m.nick,m.admin?'/analista-blitz.webp':mediaUrl(m.avatar));by('chatProfileDialog').showModal();}
by('chatProfile').onclick=()=>openProfile({member:me,nick:myNick,avatar:myAvatar,admin});by('chatProfileClose').onclick=()=>by('chatProfileDialog').close();by('chatProfileDialog').addEventListener('close',()=>{avatarGeneration++;avatarDraft=undefined;by('chatProfileAvatar').replaceChildren();});
by('chatAvatarFile').onchange=async()=>{const gen=++avatarGeneration;avatarDraft=undefined;by('chatProfileSave').disabled=true;by('chatProfileError').textContent='Preparando foto…';try{const d=await compress(by('chatAvatarFile').files[0],'avatar');if(gen!==avatarGeneration)return;avatarDraft=d;profilePreview(by('chatProfileNick').value,'data:image/webp;base64,'+d);by('chatProfileError').textContent='';}catch(e){if(gen===avatarGeneration)by('chatProfileError').textContent=e.message;}finally{if(gen===avatarGeneration)by('chatProfileSave').disabled=false;}};
by('chatAvatarRemove').onclick=()=>{avatarGeneration++;avatarDraft=null;by('chatAvatarFile').value='';profilePreview(by('chatProfileNick').value,'');by('chatProfileSave').disabled=false;by('chatProfileError').textContent='';};
by('chatProfileForm').onsubmit=e=>{e.preventDefault();if(admin||!me)return;const p={type:'profile',nick:by('chatProfileNick').value.trim()};if(avatarDraft!==undefined)p.avatar=avatarDraft;if(send(p)){by('chatProfileSave').disabled=true;by('chatProfileError').textContent='Salvando…';}};
by('chatImageClose').onclick=()=>by('chatImageDialog').close();by('chatImageDialog').addEventListener('close',()=>by('chatImageLarge').removeAttribute('src'));

const stored=get('rb-chat-nick');if(stored){by('chatNick').value=stored;credentials={token,nick:stored};}
const open=get('rb-chat-open');openPanel(open===null?true:open==='1');if(credentials&&!ws)connect();
})();
