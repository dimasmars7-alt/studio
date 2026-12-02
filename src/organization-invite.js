import {authState,signIn,signUp,signOut,acceptOrganizationInvitation,requestPasswordRecovery} from './cloud-client.js?v=20261203-password1';
import {escape as e} from './ui.js?v=20261127-time4';

const root=document.querySelector('#invite-root');
const token=new URLSearchParams(location.search).get('token')||'';
let mode='signup',busy=false;
const accessNames={projects:'Проекты',shoots:'Съёмки и расписание',content:'Контент-план',publications:'Публикации',comments:'Комментарии и согласование'};

function render(message='',kind=''){
 if(!token||!/^[a-f0-9]{64}$/i.test(token)){
  root.innerHTML='<section class="invite-card"><span class="eyebrow">TARUSOV PLANNER</span><h1>Ссылка приглашения</h1><p>Ссылка повреждена или не указана. Попросите владельца организации прислать её ещё раз.</p></section>';return;
 }
 const auth=authState();
 root.innerHTML='<section class="invite-card"><span class="eyebrow">TARUSOV PLANNER · ПРИГЛАШЕНИЕ</span><h1>Доступ к организации</h1><p>Создайте личный кабинет с email, на который вам прислали приглашение. Если у вас уже есть аккаунт, войдите.</p>'+(message?'<div class="invite-message '+e(kind)+'">'+e(message)+'</div>':'')+(auth.signedIn?'<div class="invite-account"><strong>'+e(auth.user?.email||'Аккаунт подключён')+'</strong><button class="primary" id="accept">Принять приглашение</button><button type="button" id="switch-account" class="invite-secondary">Сменить аккаунт</button></div>':'<div class="invite-switch"><button type="button" data-mode="signin" class="'+(mode==='signin'?'active':'')+'">Войти</button><button type="button" data-mode="signup" class="'+(mode==='signup'?'active':'')+'">Создать аккаунт</button></div><form id="invite-auth">'+(mode==='signup'?'<label>Имя и фамилия<input name="displayName" autocomplete="name" required minlength="2"></label>':'')+'<label>Email<input name="email" type="email" autocomplete="email" required></label><label>Пароль<input name="password" type="password" autocomplete="'+(mode==='signin'?'current-password':'new-password')+'" required minlength="8"></label>'+(mode==='signin'?'<button type="button" id="forgot-password" class="link-button">Забыли пароль?</button>':'')+'<button class="primary" type="submit">'+(mode==='signin'?'Войти и принять':'Создать аккаунт')+'</button></form>')+'<p class="invite-footnote">Доступ предоставляется к одной организации. Центр управления владельца остаётся закрытым.</p></section>';
 root.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>{mode=button.dataset.mode;render()}));
 root.querySelector('#invite-auth')?.addEventListener('submit',authenticate);
 root.querySelector('#forgot-password')?.addEventListener('click',async()=>{const email=root.querySelector('[name=email]')?.value||'';if(!email){root.querySelector('[name=email]')?.focus();render('Сначала укажите email аккаунта.','notice');return;}try{await requestPasswordRecovery(email,new URL('./index.html',location.href).href);render('Если аккаунт существует, письмо для восстановления отправлено. После смены пароля вернитесь к ссылке приглашения.','notice')}catch(error){render(error.message||'Не удалось отправить письмо.','error')}});
 root.querySelector('#accept')?.addEventListener('click',accept);
 root.querySelector('#switch-account')?.addEventListener('click',async()=>{await signOut();render('Войдите с email, на который выдали приглашение.','notice')});
}

async function authenticate(event){
 event.preventDefault();if(busy)return;busy=true;
 const data=Object.fromEntries(new FormData(event.currentTarget));
 try{
  if(mode==='signup'){
   const result=await signUp(data.email,data.password,data.displayName);
   if(result.confirmationRequired){mode='signin';render('Аккаунт создан. Подтвердите email по письму, затем откройте ссылку приглашения снова.','notice');return;}
  }else await signIn(data.email,data.password);
  await finishInvitation();
 }catch(error){render(invitationError(error),'error');}
 finally{busy=false;}
}

async function accept(){
 if(busy)return;busy=true;
 try{
  await finishInvitation();
 }catch(error){render(invitationError(error),'error');}
 finally{busy=false;}
}

function invitationError(error){
 return ({EMAIL_MISMATCH:'Войдите с email, на который выдали приглашение.',EMAIL_NOT_CONFIRMED:'Подтвердите email в письме, затем вернитесь к приглашению.',INVITATION_EXPIRED:'Срок приглашения закончился. Попросите владельца создать новое.',INVITATION_NOT_FOUND:'Приглашение недоступно. Если вы уже приняли его, откройте личный кабинет.'})[error.message]||error.message||'Не удалось принять приглашение.';
}

async function finishInvitation(){
  const result=await acceptOrganizationInvitation(token);
  const available=Object.entries(result.access||{}).filter(([,enabled])=>enabled).map(([key])=>accessNames[key]).filter(Boolean);
  root.innerHTML='<section class="invite-card invite-success"><span class="invite-check">✓</span><span class="eyebrow">ДОСТУП ПОДКЛЮЧЁН</span><h1>'+e(result.organization_name||'Организация')+'</h1><p>Ваша роль: '+e(result.job_title||'Представитель организации')+'. Вам доступны отмеченные владельцем разделы:</p><div class="invite-access-list">'+(available.map(name=>'<span>'+e(name)+'</span>').join('')||'<span>Разделы пока не открыты</span>')+'</div><p>В личном кабинете нажмите «Загрузить материалы», чтобы открыть данные организации.</p><a class="invite-link" href="./index.html#account">Перейти в личный кабинет</a></section>';
}

render();

