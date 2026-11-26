const menu=document.querySelector('.menu'),nav=document.querySelector('#navigation');
menu?.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open)});
nav?.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false')}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(nav?.classList.contains('open')){nav.classList.remove('open');menu.setAttribute('aria-expanded','false');menu.focus()}document.querySelectorAll('.language-menu[open]').forEach(x=>x.removeAttribute('open'))}});
const config=JSON.parse(document.getElementById('site-config')?.textContent||'{}'),labels=config.labels||{};
const form=document.querySelector('#contact-form');
if(form){
 const message=form.elements.message,counter=document.getElementById('words'),wordBox=document.getElementById('word-count'),status=document.getElementById('form-status'),submit=form.querySelector('button[type="submit"]');let enabled=false,busy=false;
 const count=()=>{const n=message.value.trim()?message.value.trim().split(/\s+/u).length:0;counter.textContent=String(n);wordBox.classList.toggle('over',n>250);message.setCustomValidity(n>250?labels.tooLong:'');return n};
 message.addEventListener('input',count);count();
 fetch('/api/contact-config/',{cache:'no-store'}).then(r=>r.ok?r.json():{enabled:false}).then(v=>{enabled=v.enabled===true;if(!enabled)status.textContent=labels.pending}).catch(()=>{status.textContent=labels.pending});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;count();if(!form.reportValidity())return;
  status.classList.remove('error');
  if(!enabled){status.textContent=labels.pending;return}
  const data=Object.fromEntries(new FormData(form));data.lang=config.lang;
  busy=true;submit.disabled=true;status.textContent=labels.sending;
  try{const r=await fetch('/api/contact/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await r.json();if(!r.ok||result.ok!==true){status.classList.add('error');status.textContent=result.error==='word_limit'?labels.tooLong:labels.error;return}status.textContent=labels.success;form.reset();count()}
  catch{status.classList.add('error');status.textContent=labels.error}
  finally{busy=false;submit.disabled=false}
 });
}
