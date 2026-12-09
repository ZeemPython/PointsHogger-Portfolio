/* Sign in, ask to join, the one-time code, and setting up MFA (required for everyone). On the sign-in page it starts by itself;
   in the app it calls back once someone is fully signed in. */
(function(root){
'use strict';
function $(id){return document.getElementById(id);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';';});}

function api(path,body,keep){
  var o=body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:!!keep}:{};
  return fetch('/api/'+path,o).then(function(r){
    return r.json().catch(function(){return {error:'Something went wrong. Try again.'};}).then(function(j){
      /* a reused saved answer: when it was searched */
      if(r.ok){var at=+r.headers.get('X-Saved-At');if(at&&j)j.saved=at*1000;return j;}
      /* signed out while the app is open: back to the sign-in page, which says so */
      if(r.status===401&&done&&j.error==='Sign in again.'){try{sessionStorage.setItem('out',root.PointsHoggerLogin.unsaved()?2:1);}catch(x){}location.replace('/');return new Promise(function(){});}
      var e=new Error(j.error);e.status=r.status;throw e;
    });
  },function(){throw new Error('No connection. Check your internet and try again.');});
}

/* Scramble the password 600,000 times here, so the real one never leaves this device */
function scramble(name,pass){
  var t=new TextEncoder();
  return crypto.subtle.importKey('raw',t.encode(pass.normalize('NFKC')),'PBKDF2',false,['deriveBits']).then(function(k){
    return crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:t.encode('milehogger:'+name.trim().toLowerCase())},k,256);
  }).then(function(b){return Array.from(new Uint8Array(b),function(x){return x.toString(16).padStart(2,'0');}).join('');});
}

var done;
function input(id,label,attrs){return '<div class="lf"><label for="'+id+'">'+label+'</label><input class="inp" id="'+id+'" '+attrs+'></div>';}
var CODE='inputmode="numeric" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" maxlength="24" required';
function page(title,inner,button,onSubmit){
  document.body.classList.add('signed-out');document.title=title;
  $('view').innerHTML='<section class="card login"><h1>'+title+'</h1><form id="lform" class="lform">'+inner+'<p class="err" id="lerr" role="alert" hidden></p>'+(button?'<button class="btn" id="lgo" type="submit">'+button+'</button>':'')+'</form></section>';
  if(onSubmit)handle($('lform'),$('lgo'),$('lerr'),onSubmit);
  var first=$('view').querySelector('input');if(first)first.focus();
}
/* one press at a time, with the button showing it is working */
function handle(form,btn,err,fn){
  form.addEventListener('submit',function(e){
    e.preventDefault();e.stopPropagation();if(btn.disabled)return;
    var label=btn.textContent;btn.disabled=true;btn.textContent='One moment…';err.hidden=true;
    Promise.resolve().then(fn).catch(function(x){err.textContent=x.message;err.hidden=false;if(x.status===401&&x.message==='Sign in again.'){if(done)location.replace('/');else signIn();}}).then(function(){btn.disabled=false;btn.textContent=label;});
  });
}
/* the server couldn't be asked: plain words and a way to try again */
function cant(e){page('Can’t open the app','<p class="muted">'+esc(e.message)+'</p>','Try again',function(){location.reload();});}
function link(id,text,fn){var b=$(id);b.textContent=text;b.addEventListener('click',fn);}
function val(id){return $(id).value;}
function next(stage){if(stage==='full')finish();else if(stage==='code')code();else if(stage==='gate')gate();else if(stage==='enroll')setup();else signIn();}
/* the app's files are only sent to someone fully signed in, so the sign-in page reloads into the app, and the app sends anyone else back to it */
function finish(){if(!done)return location.replace('/');document.body.classList.remove('signed-out');$('view').innerHTML='';done();}
function alt(text,fn){$('lform').insertAdjacentHTML('afterend','<button class="btn plain" id="alt"></button>');link('alt',text,fn);}
function out(){api('logout',{}).then(signIn,signIn);}

function signIn(){
  page('Sign in',input('u','Username','autocomplete="username" autocapitalize="none" spellcheck="false" required')+input('p','Password','type="password" autocomplete="current-password" required'),'Sign in',function(){
    return scramble(val('u'),val('p')).then(function(k){return api('login',{name:val('u'),key:k});}).then(function(r){next(r.stage);});
  });
  alt('Ask to join',ask);
  var o;try{o=sessionStorage.getItem('out');sessionStorage.removeItem('out');}catch(x){}
  if(o){$('lerr').textContent='You were signed out. Sign in again.'+(o==='2'?' Your last change wasn’t saved.':'');$('lerr').hidden=false;}
}
/* anyone may ask; the owner decides. An invite code from the owner skips the wait */
function ask(){
  page('Ask to join','<p class="muted">The app’s admin looks at every request. If yours is approved, you’ll get a one-time code from them.</p>'+input('u','Username','autocomplete="username" autocapitalize="none" spellcheck="false" required')+
    input('e','Email address','type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" required')+
    input('p','Password, 12 characters or more','type="password" autocomplete="new-password" minlength="12" required')+input('p2','Password again','type="password" autocomplete="new-password" required')+
    input('i','Invite code, if you have one','autocomplete="off" autocapitalize="none" spellcheck="false"')+
    '<div class="sr" aria-hidden="true"><label for="w">Leave this empty</label><input id="w" tabindex="-1" autocomplete="off"></div>','Send',function(){
    if(val('p')!==val('p2'))throw new Error('The two passwords don’t match.');
    return scramble(val('u'),val('p')).then(function(k){return api('signup',{invite:val('i'),name:val('u'),email:val('e'),key:k,website:val('w')});}).then(function(r){if(r.stage)next(r.stage);else sent();});
  });
  alt('I have an account',signIn);
}
/* the same words whatever happened, so nobody learns which names or emails exist */
function sent(){
  page('Request sent','<p class="muted">If it can be approved, the app’s admin will send you a one-time code. Then sign in with your username and password, and type it.</p>','');
  alt('Back to sign in',signIn);
}
function gate(){
  page('Type your one-time code','<p class="muted">The code the app’s admin gave you. It works once.</p>'+input('c','One-time code','autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="40" required'),'Continue',function(){
    return api('activate',{code:val('c')}).then(function(r){next(r.stage);});
  });
  alt('Back',out);
}
function code(){
  page('Enter your code','<p class="muted">Open your authenticator app and type the 6 digits for PointsHogger. Lost your phone? Type a recovery code.</p>'+input('c','Code',CODE),'Continue',function(){
    return api('code',{code:val('c')}).then(function(r){next(r.stage);});
  });
  alt('Back',out);
}
/* required before anything else works, for every account */
function setup(){
  return api('mfa',{}).then(function(m){
    page('Set up an authenticator app','<p class="muted">Step 2 of 2.</p>'+
      '<ol class="steps"><li>Get an authenticator app, such as Google Authenticator or Microsoft Authenticator.</li><li>Scan this with it.<div class="qr">'+root.qrSvg(m.uri)+'</div>'+
      '<span class="small muted">Can’t scan? Type this key:</span><code class="key32">'+esc(m.secret.match(/.{4}/g).join(' '))+'</code></li><li>Type the 6 digits it shows.</li></ol>'+input('c','Code',CODE),'Turn it on',function(){
      return api('mfa/confirm',{code:val('c')}).then(function(r){codes(r.codes,finish);});
    });
    alt('Sign out',out);
    scrollTo(0,0);
  },function(e){page('Can’t set up the authenticator app','<p class="muted">'+esc(e.message)+'</p>','');alt('Back to sign in',out);});
}
function codes(list,back){
  page('Save your recovery codes','<p class="muted">If you lose your phone, one of these gets you in. Each works once, and you won’t see them again. Keep them in a password manager or on paper.</p><ul class="codes">'+list.map(function(c){return '<li><code>'+esc(c)+'</code></li>';}).join('')+'</ul><button class="btn soft" type="button" id="copy">Copy codes</button>','I saved them',back);
  $('copy').addEventListener('click',function(){navigator.clipboard.writeText(list.join('\n')).then(function(){$('copy').textContent='Copied';},function(){$('copy').textContent='Couldn’t copy. Write them down.';});});
  scrollTo(0,0);
}

root.PointsHoggerLogin={
  api:api,scramble:scramble,unsaved:function(){return false;},handle:handle,input:input,CODE:CODE,
  /* in the app: anyone not fully signed in goes back to the sign-in page */
  start:function(fn){return api('me').then(function(m){if(m.stage!=='full')return location.replace('/');done=fn;finish();},cant);}
};
if(document.body.classList.contains('door'))api('me').then(function(m){next(m.stage);},cant);
})(window);
