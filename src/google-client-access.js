import {cloudConfig} from './cloud-config.js';
import {escape as escapeHtml} from './ui.js?v=20261127-time4';

const provider = 'google';
const sessionKey = 'planner-google-client-session';
const verifierKey = 'planner-google-pkce';
const inviteKey = 'planner-google-invite';
const root = document.querySelector('#client-access');
const labels = {
 projects:'Проекты',shoots:'Съёмки и расписание',content:'Контент-план',
 publications:'Публикации',comments:'Комментарии и согласование',
};
let busy = false;
let session;

const base64url = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer)))
 .replaceAll('+','-').replaceAll('/','_').replaceAll('=','');

async function post(path,body,accessToken){
 const headers = {apikey:cloudConfig.publishableKey,'Content-Type':'application/json'};
 if(accessToken)headers.Authorization='Bearer '+accessToken;
 const response = await fetch(cloudConfig.supabaseUrl+path,{
  method:'POST',headers,body:JSON.stringify(body),cache:'no-store',referrerPolicy:'no-referrer',
 });
 const text=await response.text();
 let data=null;
 if(text){
  try{data=JSON.parse(text)}
  catch{throw Error('Сервер вернул неожиданный ответ.')}
 }
 if(!response.ok){
  const error = Error(data?.message||data?.msg||data?.error_description||'Не удалось выполнить запрос.');
  error.status=response.status;
  throw error;
 }
 return data;
}

async function startGoogleLogin(){
 const verifier=base64url(crypto.getRandomValues(new Uint8Array(32)));
 const challenge=base64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 sessionStorage.setItem(verifierKey,verifier);
 const authorize=new URL('/auth/v1/authorize',cloudConfig.supabaseUrl);
 authorize.search=new URLSearchParams({
  provider,redirect_to:new URL('./client-access.html',location.href).href,
  code_challenge:challenge,code_challenge_method:'s256',prompt:'select_account',
 });
 location.assign(authorize);
}

async function returnFromGoogle(code){
 const verifier=sessionStorage.getItem(verifierKey);
 sessionStorage.removeItem(verifierKey);
 if(!verifier)throw Error('Начните вход через Google в этой вкладке.');
 const result=await post('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:verifier});
 if(!result?.access_token||!result.user?.identities?.some(identity=>identity.provider===provider)){
  throw Error('Для этого кабинета нужен вход через Google.');
 }
 session=result.access_token;
 sessionStorage.setItem(sessionKey,session);
}

function render(message='',rows=[],needsCode=false){
 const cards=rows.map(row=>{
  const permissions=(row.permissions||[]).map(key=>labels[key]).filter(Boolean).join(', ');
  return '<section class="org-access-section"><h2>'+escapeHtml(row.project)+'</h2>'+
   '<p>'+escapeHtml(row.organization)+'</p>'+(permissions?'<p>'+escapeHtml(permissions)+'</p>':'')+'</section>';
 }).join('');
 root.innerHTML='<span class="eyebrow">TARUSOV PLANNER</span><h1>Личный кабинет</h1>'+
  (message?'<p role="status">'+escapeHtml(message)+'</p>':'')+cards+
  (needsCode?'<form id="invitation-code"><label>Код приглашения<input name="code" required maxlength="30" autocomplete="off" spellcheck="false"></label>'+
   '<button type="submit" class="primary">Открыть доступ</button></form>':'')+
  (session?'<div class="cloud-actions">'+(needsCode?'':'<button type="button" class="primary" data-client-action="refresh">Обновить доступ</button> ')+
   (sessionStorage.getItem(inviteKey)?'<button type="button" class="invite-secondary" data-client-action="switch">Выбрать другой аккаунт</button> ':'')+
   '<button type="button" class="invite-secondary" data-client-action="logout">Выйти</button></div>':
   '<button type="button" class="primary" data-client-action="login">Войти через Google</button>');
}

async function loadAccess(code=null){
 if(!session){
  render(sessionStorage.getItem(inviteKey)?'Выберите аккаунт Google, к которому привяжется доступ к проекту.':'Войдите через Google, чтобы открыть доступные проекты.');
  return;
 }
 let message='';
 const token=sessionStorage.getItem(inviteKey);
 try{
  if(token){
   try{await post('/rest/v1/rpc/google_request_access',{p_token:token,p_code:code},session)}
   catch(error){
    if(['INVITATION_CODE_REQUIRED','INVITATION_CODE_INVALID'].includes(error.message)){
     render(error.message==='INVITATION_CODE_INVALID'?'Код не подошёл. Сверьте его с кодом от владельца.':'Введите код, который владелец передал отдельно от ссылки.',[],true);
     return;
    }
    if(error.message==='EXISTING_GOOGLE_ACCESS')message='У этого аккаунта уже есть доступ к проекту.';
    else if(error.message==='INVITATION_UNAVAILABLE')message='Ссылка больше не действует. Попросите владельца прислать новую.';
    else throw error;
   }
   sessionStorage.removeItem(inviteKey);
  }
  const rows=await post('/rest/v1/rpc/google_client_access',{},session);
  render(message||(!rows.length?'Доступных проектов пока нет.':''),rows);
 }catch(error){
  if(error.status===401){
   sessionStorage.removeItem(sessionKey);
   session=null;
   render('Сессия истекла. Войдите через Google ещё раз.');
   return;
  }
  throw error;
 }
}

async function initialize(){
 const url=new URL(location.href);
 const invite=new URLSearchParams(url.hash.slice(1)).get('invite');
 if(invite&&/^[0-9a-f]{64}$/.test(invite)){
  sessionStorage.setItem(inviteKey,invite);
  sessionStorage.removeItem(sessionKey);
 }
 history.replaceState(null,'',url.pathname);
 session=sessionStorage.getItem(sessionKey);
 if(url.searchParams.has('error'))throw Error('Вход через Google не завершён. Попробуйте ещё раз.');
 const code=url.searchParams.get('code');
 if(code)await returnFromGoogle(code);
 await loadAccess();
}

root.addEventListener('click',async event=>{
 const action=event.target.closest('[data-client-action]')?.dataset.clientAction;
 if(!action||busy)return;
 busy=true;
 try{
  if(action==='login')await startGoogleLogin();
  if(action==='switch'){
   sessionStorage.removeItem(sessionKey);
   session=null;
   await startGoogleLogin();
  }
  if(action==='refresh')await loadAccess();
  if(action==='logout'){
   const token=session;
   sessionStorage.removeItem(sessionKey);
   sessionStorage.removeItem(inviteKey);
   session=null;
   render('Вы вышли из клиентского кабинета.');
   await post('/auth/v1/logout?scope=local',{},token).catch(()=>{});
  }
 }catch(error){render(error.message)}
 finally{busy=false}
});
root.addEventListener('submit',async event=>{
 if(event.target.id!=='invitation-code')return;
 event.preventDefault();
 if(busy)return;
 busy=true;
 try{await loadAccess(String(new FormData(event.target).get('code')||''))}
 catch(error){render(error.message,[],true)}
 finally{busy=false}
});
initialize().catch(error=>render(error.message));
