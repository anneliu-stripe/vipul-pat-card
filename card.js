(()=>{'use strict';
const $=id=>document.getElementById(id),MAX=3*1024*1024,allowed=['image/png','image/jpeg','image/gif','image/webp','image/avif'];let data=JSON.parse($('card-data').textContent),index=0,turning=false,sound=false,audio=null,pendingImage=null,loadingImage=false,imageJob=0;const key='little-wishes:'+data.cardId;let storageOK=false;const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function validImage(s){return typeof s==='string'&&(!s||/^data:image\/(png|jpeg|gif|webp|avif);base64,[a-zA-Z0-9+/=\r\n]+$/.test(s))}
function validState(d){return d&&Array.isArray(d.pages)&&d.pages.length>0&&d.pages.length<=30&&d.pages.every(p=>p&&typeof p.title==='string'&&typeof p.text==='string'&&typeof p.sender==='string'&&validImage(p.image))}
let revision=0,collaborative=false,saving=false,pendingRemote=null,editing=false;
function uid(){try{if(crypto.randomUUID)return crypto.randomUUID()}catch(e){}return 'p-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function ensureIds(pages){return pages.map(p=>Object.assign({},p,{id:typeof p.id==='string'&&p.id?p.id:uid()}))}
function cacheLocal(){try{localStorage.setItem(key,JSON.stringify(data))}catch(e){}}
function updateSave(){
  const note=$('save-note'),foot=$('editor-footer-note');
  if(note){
    if(collaborative)note.textContent=storageOK?'Shared book · edits from any browser are saved here':'The shared book could not be saved · try again';
    else note.textContent=storageOK?'Saved on this device · Download to share':'Not saved on this device · Download to keep changes';
  }
  if(foot)foot.textContent=collaborative?'Saved to the shared book.':'Local edits, little delights.';
}
function applyBook(body,focusId,announce){
  if(!body||!validState(body)||typeof body.revision!=='number')return;
  if(collaborative&&body.revision<=revision)return;
  const currentId=data.pages[index]&&data.pages[index].id;
  const same=JSON.stringify(data.pages)===JSON.stringify(body.pages);
  revision=body.revision;
  data={cardId:body.cardId||data.cardId,pages:ensureIds(body.pages)};
  const focus=focusId||currentId;
  const at=data.pages.findIndex(p=>p.id===focus);
  index=at>=0?at:Math.min(index,Math.max(0,data.pages.length-1));
  storageOK=true;
  pendingRemote=null;
  cacheLocal();
  updateSave();
  if(!same){
    render();
    if(announce)notify('The book was updated from another browser.');
  }
}
async function commit(op,focusId){
  if(!collaborative){
    try{localStorage.setItem(key,JSON.stringify(data));storageOK=true}catch(e){storageOK=false;notify('Device storage is unavailable or full. Download to keep your changes.')}
    updateSave();
    return storageOK;
  }
  saving=true;
  try{
    const response=await fetch('/api/book',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cardId:data.cardId,op})});
    const body=await response.json().catch(()=>null);
    if(!response.ok||!body||!validState(body)){
      storageOK=false;
      updateSave();
      if(body&&validState(body))pendingRemote=body;
      notify(body&&typeof body.error==='string'?body.error:'The book could not be saved. Your words are still in this editor.');
      return false;
    }
    applyBook(body,focusId,false);
    storageOK=true;
    updateSave();
    return true;
  }catch(e){
    storageOK=false;
    updateSave();
    notify('The shared book is unreachable. Check that this card is open from the shared link.');
    return false;
  }finally{saving=false}
}
async function pull(){
  if(!collaborative||saving||turning)return;
  try{
    const response=await fetch('/api/book',{cache:'no-store'});
    if(!response.ok)return;
    const body=await response.json();
    if(!validState(body)||body.revision===revision)return;
    if($('editor').open){pendingRemote=body;return}
    applyBook(body,null,true);
  }catch(e){}
}
async function boot(){
  data.pages=ensureIds(data.pages);
  try{
    const response=await fetch('/api/book',{headers:{accept:'application/json'},cache:'no-store'});
    if(response.ok){
      const body=await response.json();
      if(body&&body.mode==='shared'&&validState(body)){
        collaborative=true;
        revision=0;
        applyBook(body,null,false);
        storageOK=true;
        updateSave();
        render();
        setInterval(pull,2000);
        $('edit-mode').disabled=false;
        return;
      }
    }
  }catch(e){}
  try{const cached=JSON.parse(localStorage.getItem(key));if(validState(cached))data=cached;data.pages=ensureIds(data.pages);localStorage.setItem(key,JSON.stringify(data));storageOK=true}catch(err){}
  updateSave();
  render();
  $('edit-mode').disabled=false;
}
function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function artwork(cls,symbol){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class',cls);svg.setAttribute('viewBox',symbol==='sprig'?'0 0 70 35':'0 0 250 200');svg.setAttribute('aria-hidden','true');const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#'+symbol);svg.append(use);return svg}
const sampleArt=['story-moon','story-garden','story-blanket','story-art'];
const wishFonts=['serif','roundhand','marker','palatino','typewriter'];
function pageFont(p){return wishFonts.includes(p&&p.title)?p.title:'serif'}
function chosenFont(){const picked=document.querySelector('input[name="wish-font"]:checked');return picked?picked.value:'serif'}
function previewFont(){const face='font-'+chosenFont();['edit-text','edit-sender'].forEach(id=>{const el=$(id);el.classList.remove(...wishFonts.map(font=>'font-'+font));el.classList.add(face)})}
function viewEnd(){const last=data.pages.length-1;if(editing||last<=0)return last;return String(data.pages[last].text||'').trim()?last:last-1}
function fitMessage(el){if(!el)return;el.classList.remove('is-short','is-long','is-super');if(el.scrollHeight<=el.clientHeight+2){el.classList.add('is-short');return}el.classList.add('is-long');if(el.scrollHeight>el.clientHeight+2)el.classList.add('is-super')}
function render(){if(index>viewEnd())index=viewEnd();const p=data.pages[index],left=node('section','page left'),right=node('section','page right'),sign=p.sender&&p.sender!=='Your name here'?p.sender:'',unsigned=index>0&&!String(p.text||'').trim(),face='font-'+pageFont(p);if(index===0){left.append(node('h1','',p.title));left.append(node('p','title-sub','On this new chapter'), artwork('sprig','sprig'))}else if(editing&&unsigned){const signHere=node('button','sign-here','Sign here');signHere.type='button';signHere.setAttribute('aria-label','Sign here to add your message');signHere.onclick=openEditor;left.append(signHere)}else if(!unsigned){if(p.text){left.classList.add('message-page');left.append(node('p','body-copy '+face,p.text))}if(sign)left.append(node('p','sender '+face,sign));if(editing){const actions=node('div','message-actions'),edit=node('button','message-action','Edit'),del=node('button','message-action delete','Delete');edit.type=del.type='button';edit.setAttribute('aria-label','Edit this message');del.setAttribute('aria-label','Delete this message');edit.onclick=openEditor;del.onclick=deleteMessage;actions.append(edit,del);left.append(actions)}}if(p.image){const img=node('img','uploaded');img.alt='Image included with this wish';img.src=p.image;img.addEventListener('error',()=>{img.replaceWith(node('p','art-caption','This picture could not be displayed. Try uploading it again.'))});right.append(img);if(index===0&&p.text)right.append(node('p','art-caption',p.text))}else{right.append(artwork('book-art',index===0?'story-art':sampleArt[(index-1)%sampleArt.length]));if(index===0&&p.text)right.append(node('p','dedication',p.text))}if(index===0&&sign)right.append(node('p','sender',sign));$('spread').replaceChildren(left,right);fitMessage(left.querySelector('.body-copy'));$('previous').disabled=index===0||turning;$('next').disabled=index>=viewEnd()||turning;const label=$('page-label');const labelText=index===0?'intro':(sign||'Name');label.textContent=labelText;label.classList.toggle('is-placeholder',index!==0&&!sign);label.classList.remove(...wishFonts.map(font=>'font-'+font));if(index!==0&&sign)label.classList.add(face);const shown=viewEnd()+1;$('page-announcement').textContent=index===0?'Spread 1 of '+shown+': '+p.title:'Spread '+(index+1)+' of '+shown+(sign?': '+sign:'');const nextPageBtn=$('next-page');if(nextPageBtn){let lastBlank=-1;for(let i=1;i<data.pages.length;i++)if(!String(data.pages[i].text||'').trim())lastBlank=i;nextPageBtn.hidden=!editing;nextPageBtn.disabled=data.pages.length>=30&&(lastBlank<0||lastBlank===index)}}
function flip(dir){if(turning||index+dir<0||index+dir>viewEnd())return;if(reduced.matches){index+=dir;render();return}turning=true;$('previous').disabled=$('next').disabled=true;const old=$('spread').children[dir>0?1:0].cloneNode(true);const leaf=node('div','turn-leaf'+(dir<0?' reverse':'')),front=node('div','leaf-front'),back=node('div','leaf-back');front.append(old);leaf.append(front,back);leaf.setAttribute('aria-hidden','true');$('book').append(leaf);setTimeout(()=>{index+=dir;render()},360);setTimeout(()=>{leaf.remove();turning=false;render()},840)}
$('previous').onclick=()=>flip(-1);$('next').onclick=()=>flip(1);document.addEventListener('keydown',e=>{if($('editor').open||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='ArrowRight'){e.preventDefault();flip(1)}if(e.key==='ArrowLeft'){e.preventDefault();flip(-1)}});
let drag=null;
function canTurn(dir){return !turning&&!$('editor').open&&index+dir>=0&&index+dir<=viewEnd()}
function leafAngle(dir,progress){const curl=dir*Math.sin(progress*Math.PI)*2.2;return 'rotateY('+(dir>0?-180*progress:180*progress)+'deg) rotateZ('+curl+'deg)'}
function makeLeaf(dir){const old=$('spread').children[dir>0?1:0].cloneNode(true);const leaf=node('div','turn-leaf dragging'+(dir<0?' reverse':'')),front=node('div','leaf-front'),back=node('div','leaf-back');front.append(old);leaf.append(front,back);leaf.setAttribute('aria-hidden','true');leaf.style.animation='none';leaf.style.transform='rotateY(0deg)';$('book').append(leaf);return leaf}
function syncReveal(state,progress){if(!state.revealed&&progress>.55){index+=state.dir;state.revealed=true;render()}else if(state.revealed&&progress<.45){index-=state.dir;state.revealed=false;render()}}
$('book').addEventListener('pointerdown',e=>{if(turning||drag||e.button>0||$('editor').open)return;if(e.target.closest('button,a,input,textarea,label'))return;const rect=$('book').getBoundingClientRect();const dir=e.clientX<rect.left+rect.width/2?-1:1;if(!canTurn(dir))return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,dir,leaf:null,active:false,progress:0,revealed:false,prevX:e.clientX,prevT:performance.now(),vx:0}});
$('book').addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y,now=performance.now();drag.vx=(e.clientX-drag.prevX)/Math.max(1,now-drag.prevT);drag.prevX=e.clientX;drag.prevT=now;if(!drag.active){if(Math.hypot(dx,dy)<10)return;if(Math.abs(dy)>Math.abs(dx)){drag=null;return}if(!(drag.dir>0?dx<0:dx>0)){drag=null;return}if(reduced.matches)return;drag.active=true;turning=true;drag.leaf=makeLeaf(drag.dir);$('book').classList.add('dragging');try{$('book').setPointerCapture(e.pointerId)}catch(err){}render();}if(!drag||!drag.active)return;e.preventDefault();const rect=$('book').getBoundingClientRect();const travel=drag.dir>0?drag.x-e.clientX:e.clientX-drag.x;drag.progress=Math.max(0,Math.min(1,travel/(rect.width/2||1)));drag.leaf.style.transform=leafAngle(drag.dir,drag.progress);syncReveal(drag,drag.progress)},{passive:false});
function endDrag(e){if(!drag||e.pointerId!==drag.id)return;const state=drag;drag=null;if(reduced.matches){const dx=e.clientX-state.x;if(state.dir>0?dx<-48:dx>48)flip(state.dir);return}if(!state.active||!state.leaf)return;const leaf=state.leaf,flick=state.dir>0?state.vx<-.55:state.vx>.55,commit=state.progress>.34||(flick&&state.progress>.12),duration=420;$('book').classList.remove('dragging');leaf.classList.remove('dragging');leaf.classList.add('settle');requestAnimationFrame(()=>{leaf.style.transform=commit?leafAngle(state.dir,1):'rotateY(0deg) rotateZ(0deg)';if(commit&&!state.revealed)setTimeout(()=>{if(leaf.isConnected){index+=state.dir;render()}},duration*Math.max(0,(.55-state.progress)/Math.max(.01,1-state.progress)));if(!commit&&state.revealed)setTimeout(()=>{if(leaf.isConnected){index-=state.dir;render()}},duration*Math.max(0,(state.progress-.45)/Math.max(.01,state.progress)));setTimeout(()=>{leaf.remove();turning=false;render()},duration+40)})}
$('book').addEventListener('pointerup',endDrag);
$('book').addEventListener('pointercancel',e=>{if(!drag||e.pointerId!==drag.id)return;drag.progress=0;drag.vx=0;endDrag(e)});
let toastTimer;function notify(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4200)}
let bubbleTimer;function speak(el,text){const r=el.getBoundingClientRect(),s=document.querySelector('.scene').getBoundingClientRect();$('bubble').textContent=text;const w=Math.max(80,Math.min(s.width-80,r.left-s.left+r.width/2));$('bubble').style.left=w+'px';$('bubble').style.top=Math.max(0,r.top-s.top-34)+'px';$('bubble').classList.add('show');clearTimeout(bubbleTimer);bubbleTimer=setTimeout(()=>$('bubble').classList.remove('show'),2300);$('page-announcement').textContent=text}
function animate(el){el.classList.remove('play');void el.offsetWidth;el.classList.add('play');setTimeout(()=>el.classList.remove('play'),1900)}
function notes(freqs,duration=.18){if(!sound)return;try{if(!audio)audio=new(window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{});freqs.forEach((f,i)=>{const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*duration;o.type='sine';o.frequency.setValueAtTime(f,t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.065,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+duration*1.8);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+duration*2)})}catch(e){sound=false;$('sound').setAttribute('aria-pressed','false');$('sound-label').textContent='Sound off';notify('Audio is not available in this browser. The toys still play silently.')}}
function armSound(){sound=true;$('sound').setAttribute('aria-pressed','true');$('sound-label').textContent='Sound on';try{localStorage.setItem('little-wishes:sound','1')}catch(e){}if(!audio)audio=new(window.AudioContext||window.webkitAudioContext)();const ready=audio.resume();if(ready&&ready.catch)ready.catch(()=>{})}
function tone(type,freq,endFreq,t,dur,peak){const osc=audio.createOscillator(),gain=audio.createGain();osc.type=type;osc.frequency.setValueAtTime(freq,t);if(endFreq)osc.frequency.exponentialRampToValueAtTime(endFreq,t+dur);gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(peak,t+Math.min(.02,dur*.25));gain.gain.exponentialRampToValueAtTime(.001,t+dur);osc.connect(gain);gain.connect(audio.destination);osc.start(t);osc.stop(t+dur+.02)}
function quack(){try{armSound();const now=audio.currentTime;[0,.26].forEach(delay=>{tone('square',480,160,now+delay,.18,.2);tone('triangle',240,80,now+delay,.18,.12)})}catch(e){sound=false;$('sound').setAttribute('aria-pressed','false');$('sound-label').textContent='Sound off';notify('Audio is not available in this browser. The toys still play silently.')}}
function rattleNoise(){try{armSound();const now=audio.currentTime;let cursor=0;for(let shake=0;shake<3;shake++){for(let i=0;i<8;i++){tone('square',280+Math.random()*1100,0,now+cursor,.035,.18);cursor+=.03+Math.random()*.02}cursor+=.08}}catch(e){sound=false;$('sound').setAttribute('aria-pressed','false');$('sound-label').textContent='Sound off';notify('Audio is not available in this browser. The toys still play silently.')}}
$('sound').onclick=()=>{sound=!sound;$('sound').setAttribute('aria-pressed',String(sound));$('sound-label').textContent=sound?'Sound on':'Sound off';try{localStorage.setItem('little-wishes:sound',sound?'1':'0')}catch(e){}if(sound)notes([523.25,659.25],.15);else if(audio)audio.suspend().catch(()=>{})};
try{if(localStorage.getItem('little-wishes:sound')==='1'){sound=true;$('sound').setAttribute('aria-pressed','true');$('sound-label').textContent='Sound on'}}catch(e){}
function signedName(){const p=data.pages[index];const name=p&&p.sender&&p.sender!=='Your name here'?p.sender:'Name';return "'"+name.replace(/\\/g,'\\\\').replace(/'/g,"\\'")+"'"}
function defineObject(text){const note=$('notepad-text');if(!note)return;note.textContent=text;$('page-announcement').textContent=text}
$('duck').onclick=()=>{animate($('duck'));speak($('duck'),'You’re going to be just ducky.');quack();defineObject('export interface Duck {\n/** @displayName Sound */\nsound: \'quack\' | \'silent\';\n/** @displayName Color */\ncolor: Ref<Color>;\n}')};
$('rattle').onclick=()=>{animate($('rattle'));speak($('rattle'),'Shake, rattle & congratulations!');rattleNoise();defineObject('export interface Rattle {\n/** @displayName Shake @minimum 1 @maximum 5 */\nshake: Integer;\n/** @displayName Sound */\nsound: \'bright\' | \'soft\';\n}')};
$('mobile').onclick=()=>{animate($('mobile'));const night=document.documentElement.classList.contains('night');applyNight(!night);notes([523.25,659.25,783.99],.16);defineObject('export interface Mobile {\n/** @displayName Mode */\nmode: \''+(night?'day':'night')+'\';\n/** @displayName Glow @minimum 1 @maximum 5 */\nglow: Integer;\n}')};
$('teddy').onclick=()=>{animate($('teddy'));speak($('teddy'),'Sending a bear-sized hug.');defineObject('export interface Teddy {\n/** @displayName Name */\nname: '+signedName()+';\n/** @displayName Hug */\nhug: \'soft\' | \'bear-sized\';\n}');const s=document.querySelector('.scene'),r=$('teddy').getBoundingClientRect(),b=s.getBoundingClientRect();for(let i=0;i<5;i++){const h=node('span','confetti','♡');h.setAttribute('aria-hidden','true');h.style.left=(r.left-b.left+r.width/2+(i-2)*12)+'px';h.style.top=(r.top-b.top+40)+'px';h.style.setProperty('--dx',(i-2)*22+'px');h.style.animationDelay=i*.08+'s';s.append(h);setTimeout(()=>h.remove(),2300)}};
['congrats','vipul'].forEach(id=>{$(id).replaceChildren();id.toUpperCase().split('').forEach((letter,i)=>{const b=node('button','block',letter);b.style.setProperty('--tilt',[-4,3,-2,4,-3,1,3,-2][i]+'deg');b.setAttribute('aria-label','Bounce letter '+letter);b.onclick=()=>{animate(b);notes([523.25+i*60],.12);if(id==='vipul')speak(b,'Hooray for you, Vipul!');defineObject('export interface BlockFields {\n/** @displayName Letter */\nletter: \''+letter+'\';\n/** @displayName Bounce @minimum 1 @maximum 5 */\nbounce: Integer;\n}')};$(id).append(b)})});
(function(){const box=document.querySelector('.blocks');if(!box)return;let bodies=null,raf=0,playing=false,settling=false,stamp=0,nudgedAt=0;function place(b){if(Math.abs(b.dx)<.05&&Math.abs(b.dy)<.05&&Math.abs(b.rot-b.tilt)<.05){b.el.style.transform='';return}b.el.style.transform='translate('+b.dx.toFixed(2)+'px,'+b.dy.toFixed(2)+'px) rotate('+b.rot+'deg)'}function measure(){bodies=[...box.querySelectorAll('.block')].map((el,i)=>{const tilt=parseFloat(getComputedStyle(el).getPropertyValue('--tilt'))||0;return {el,i,x:el.offsetLeft,y:el.offsetTop,w:el.offsetWidth,h:el.offsetHeight,dx:0,dy:0,vx:0,vy:0,rot:tilt,vr:0,tilt}})}function nudge(clientX,clientY){if(!bodies)return;const now=performance.now();if(now-nudgedAt<90)return;nudgedAt=now;const ang=3*Math.PI/180,co=Math.cos(ang),si=Math.sin(ang);const ranked=bodies.map(b=>{const r=b.el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;return {b,cx,cy,d:Math.hypot(cx-clientX,cy-clientY)}}).sort((a,c)=>a.d-c.d).slice(0,3);ranked.forEach(({b,cx,cy})=>{let nx=cx-clientX,ny=cy-clientY;const len=Math.hypot(nx,ny)||1;nx/=len;ny/=len;b.vx+=(nx*co-ny*si)*2.4;b.vy+=(nx*si+ny*co)*1.8;b.vr+=(Math.random()-.5)*2.2})}function step(t){const dt=Math.min(2,(stamp?t-stamp:16)/16);stamp=t;const fw=box.clientWidth,fh=box.clientHeight,margin=16;if(playing){bodies.forEach(b=>{b.vx*=Math.pow(.94,dt);b.vy*=Math.pow(.94,dt);b.vr*=Math.pow(.9,dt);const sp=Math.hypot(b.vx,b.vy);if(sp>3.2){b.vx*=3.2/sp;b.vy*=3.2/sp}if(sp<.04){b.vx=0;b.vy=0}b.dx+=b.vx*dt;b.dy+=b.vy*dt;b.rot+=b.vr*dt});for(let n=0;n<3;n++){for(let i=0;i<bodies.length;i++){for(let j=i+1;j<bodies.length;j++){const a=bodies[i],c=bodies[j],dx=c.x+c.dx+c.w/2-(a.x+a.dx+a.w/2),dy=c.y+c.dy+c.h/2-(a.y+a.dy+a.h/2);let dist=Math.hypot(dx,dy)||.01;const min=(a.w+c.w)*.48;if(dist<min){const nx=dx/dist,ny=dy/dist,overlap=min-dist;a.dx-=nx*overlap/2;a.dy-=ny*overlap/2;c.dx+=nx*overlap/2;c.dy+=ny*overlap/2;const rel=(c.vx-a.vx)*nx+(c.vy-a.vy)*ny;if(rel<0){const impulse=-1.05*rel/2;a.vx-=impulse*nx;a.vy-=impulse*ny;c.vx+=impulse*nx;c.vy+=impulse*ny;a.vr-=ny*.4;c.vr+=ny*.4}}}}}bodies.forEach(b=>{const left=b.x+b.dx,top=b.y+b.dy;if(left<-margin){b.dx=-margin-b.x;b.vx=Math.abs(b.vx)*.7}if(top<-margin){b.dy=-margin-b.y;b.vy=Math.abs(b.vy)*.7}if(left+b.w>fw+margin){b.dx=fw+margin-b.w-b.x;b.vx=-Math.abs(b.vx)*.7}if(top+b.h>fh+margin){b.dy=fh+margin-b.h-b.y;b.vy=-Math.abs(b.vy)*.7}place(b)});raf=requestAnimationFrame(step)}else if(settling){let done=true;bodies.forEach(b=>{b.dx*=.78;b.dy*=.78;b.vx=0;b.vy=0;b.vr=0;b.rot+=(b.tilt-b.rot)*.22;if(Math.hypot(b.dx,b.dy)>.3||Math.abs(b.rot-b.tilt)>.3)done=false;place(b)});if(done)restore();else raf=requestAnimationFrame(step)}}function restore(){settling=false;playing=false;cancelAnimationFrame(raf);if(bodies)bodies.forEach(b=>{b.el.style.transform=''});bodies=null}function wake(e){if(reduced.matches)return;if(!bodies){measure();stamp=0;raf=requestAnimationFrame(step)}settling=false;playing=true;if(e)nudge(e.clientX,e.clientY)}box.addEventListener('pointerenter',wake);box.addEventListener('pointermove',e=>{if(playing)nudge(e.clientX,e.clientY)});box.addEventListener('pointerleave',()=>{if(!bodies)return;playing=false;settling=true})})();
function openEditor(){if(turning){notify('Just a moment — this page is still turning.');return}const p=data.pages[index];pendingImage=p.image;loadingImage=false;++imageJob;$('edit-text').value=p.text;$('edit-sender').value=p.sender;document.querySelectorAll('input[name="wish-font"]').forEach(input=>{input.checked=input.value===pageFont(p)});previewFont();$('edit-file').value='';$('edit-url').value='';$('remove-image').checked=false;$('edit-error').textContent='';$('image-status').textContent=p.image?'An image is included. Upload a new one to replace it.':'PNG, JPG, GIF, WebP or AVIF · up to 3 MB. GIFs stay animated.';$('delete-page').disabled=index===0;$('add-page').disabled=data.pages.length>=30;$('save-changes').disabled=false;$('import-url').disabled=false;if(!$('editor').open)$('editor').showModal();$('edit-text').focus()}
function setEditing(on){editing=on;const btn=$('edit-mode');btn.setAttribute('aria-pressed',String(on));btn.classList.toggle('primary',on);btn.textContent=on?'Done':'Edit';render()}
async function nextPage(){if(!editing||turning||saving)return;let blank=-1;for(let i=1;i<data.pages.length;i++)if(!String(data.pages[i].text||'').trim())blank=i;if(blank>=0&&blank!==index){index=blank;render();return}if(data.pages.length>=30){notify('The book is full.');return}const previous=data.pages.map(p=>({...p})),previousIndex=index,page={id:uid(),title:'',text:'',sender:'',image:'',sample:false},afterId=data.pages[data.pages.length-1].id;data.pages.push(page);const ok=await commit({type:'insert',afterId,page},page.id);if(!ok){data.pages=previous;index=previousIndex;render();return}index=data.pages.length-1;render()}
$('edit-mode').onclick=()=>setEditing(!editing);$('next-page').onclick=nextPage;$('edit-close').onclick=()=>$('editor').close();$('editor').addEventListener('close',()=>{++imageJob;loadingImage=false;$('edit-mode').focus();if(pendingRemote)applyBook(pendingRemote,null,true)});
async function embed(blob){if(!allowed.includes(blob.type))throw Error('Please choose a PNG, JPG, GIF, WebP or AVIF image.');if(blob.size>MAX)throw Error('That image is larger than 3 MB. Please choose a smaller file.');if(!blob.size)throw Error('That file is empty. Please choose an image.');const uri=await new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=()=>rej(Error('The file could not be read. Please try again.'));f.readAsDataURL(blob)});await new Promise((res,rej)=>{const img=new Image();img.onload=res;img.onerror=()=>rej(Error('This image could not be opened. Please try another file.'));img.src=uri});return uri}
async function importImage(getBlob){const job=++imageJob;loadingImage=true;$('save-changes').disabled=true;$('import-url').disabled=true;$('edit-error').textContent='';$('image-status').textContent='Reading image…';try{const uri=await embed(await getBlob());if(job!==imageJob)return;pendingImage=uri;$('remove-image').checked=false;$('image-status').textContent='Image ready — it will be embedded when you save.'}catch(e){if(job!==imageJob)return;$('edit-error').textContent=e.message;$('image-status').textContent='Your previous image has not changed.'}finally{if(job===imageJob){loadingImage=false;$('save-changes').disabled=false;$('import-url').disabled=false}}}
$('edit-file').onchange=()=>{const f=$('edit-file').files[0];if(f)importImage(async()=>f)};
$('import-url').onclick=()=>{let url;try{url=new URL($('edit-url').value);if(url.protocol!=='https:')throw Error()}catch(e){$('edit-error').textContent='Enter a complete HTTPS image URL.';return}importImage(async()=>{const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);try{const response=await fetch(url.href,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error();const size=Number(response.headers.get('content-length'));if(size>MAX)throw Error('That image is larger than 3 MB.');if(response.body){const reader=response.body.getReader(),chunks=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX){reader.cancel();throw Error('That image is larger than 3 MB.')}chunks.push(value)}return new Blob(chunks,{type:(response.headers.get('content-type')||'').split(';')[0]})}return await response.blob()}catch(e){throw Error(e.message.includes('3 MB')?e.message:'Could not import this URL. The host may block downloads. Save the image to your device and upload it instead.')}finally{clearTimeout(timeout)}})};
document.querySelectorAll('input[name="wish-font"]').forEach(input=>input.addEventListener('change',previewFont));
$('edit-form').onsubmit=async e=>{e.preventDefault();if(loadingImage||saving)return;const previous=data.pages.map(p=>({...p})),previousIndex=index;const font=index>0?chosenFont():'serif';const page={...data.pages[index],title:index>0?(font==='serif'?'':font):data.pages[index].title,text:$('edit-text').value,sender:$('edit-sender').value,image:$('remove-image').checked?'':pendingImage||'',sample:false};if(!page.id)page.id=uid();data.pages[index]=page;render();const ok=await commit({type:'upsert',page},page.id);if(!ok){data.pages=previous;index=previousIndex;render();return}$('editor').close();notify(collaborative?'Saved to the book.':'Your wish is saved on this device.')};
$('add-page').onclick=async()=>{if(data.pages.length>=30||saving)return;if(!confirm('Add a new spread? Unsaved changes in this editor will be discarded.'))return;const previous=data.pages.map(p=>({...p})),previousIndex=index;const page={id:uid(),title:'',text:'',sender:'',image:'',sample:false};const afterId=data.pages[index].id;data.pages.splice(index+1,0,page);index++;const ok=await commit({type:'insert',afterId,page},page.id);if(!ok){data.pages=previous;index=previousIndex;render();return}render();openEditor();notify('New spread added. Write a wish to make it yours.')};
async function deleteMessage(){if(index===0||saving||turning)return;if(!confirm('Delete this message? This cannot be undone.'))return;const previous=data.pages.map(p=>({...p})),previousIndex=index,id=data.pages[index].id;data.pages.splice(index,1);index=Math.min(index,data.pages.length-1);const ok=await commit({type:'delete',id},data.pages[index]&&data.pages[index].id);if(!ok){data.pages=previous;index=previousIndex;render();return}if($('editor').open)$('editor').close();render();notify('Message deleted.')}
$('delete-page').onclick=deleteMessage;
function safeJSON(value){return JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')}
$('download').onclick=()=>{try{const clone=document.documentElement.cloneNode(true),copy={...data,cardId:'vipul-copy-'+Date.now()+'-'+Math.random().toString(36).slice(2)};clone.querySelector('#card-data').textContent=safeJSON(copy);clone.querySelector('#editor').removeAttribute('open');clone.querySelectorAll('.turn-leaf,.confetti').forEach(el=>el.remove());clone.querySelectorAll('.play,.show,.dragging').forEach(el=>el.classList.remove('play','show','dragging'));clone.querySelector('#sound').setAttribute('aria-pressed','false');clone.querySelector('#sound-label').textContent='Sound off';const saveNote=clone.querySelector('#save-note');if(saveNote)saveNote.textContent='Local-only card · Download to share';const foot=clone.querySelector('#editor-footer-note');if(foot)foot.textContent='Local edits, little delights.';const mode=clone.querySelector('#edit-mode');if(mode){mode.setAttribute('aria-pressed','false');mode.classList.remove('primary');mode.textContent='Edit';mode.removeAttribute('disabled')}const nextPageClone=clone.querySelector('#next-page');if(nextPageClone)nextPageClone.hidden=true;clone.querySelector('#edit-form').reset();const blob=new Blob(['<!doctype html>\n'+clone.outerHTML],{type:'text/html;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='a-little-book-for-vipul.html';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);notify('Download started — your book and images are included.')}catch(e){notify('The download could not be created. Please try again in a full browser.')}};
function applyNight(on){document.documentElement.classList.toggle('night',on);const btn=$('mobile');if(btn){btn.setAttribute('aria-pressed',String(on));btn.setAttribute('aria-label',on?'Turn off night mode':'Turn on night mode')}const meta=document.querySelector('meta[name=theme-color]');if(meta)meta.setAttribute('content',on?'#161d2b':'#eeece2');try{localStorage.setItem('little-wishes:night',on?'1':'0')}catch(e){}}
let nightOn=false;try{nightOn=localStorage.getItem('little-wishes:night')==='1'}catch(e){}
applyNight(nightOn);
render();
boot();
})();
