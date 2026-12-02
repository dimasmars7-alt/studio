import {cloudConfig} from './cloud-config.js';
import {escape as escapeHtml} from './ui.js?v=20261127-time4';

const sessionKey='planner-client-access-sessions';
const fallbackSessionKey=sessionKey+'-tab';
const inviteKey='planner-client-pending-invite';
const root=document.querySelector('#client-access');
const labels={projects:'Проект',shoots:'Съёмки и расписание',content:'Контент-план',publications:'Публикации',comments:'Комментарии и согласование'};
let sessions=[];
let busy=false;

async function post(path,body){
 const response=await fetch(cloudConfig.supabaseUrl+path,{
  method:'POST',headers:{apikey:cloudConfig.publishableKey,'Content-Type':'application/json'},
  body:JSON.stringify(body),cache:'no-store',referrerPolicy:'no-referrer',
 });
 const text=await response.text();
 let data=null;
 if(text){try{data=JSON.parse(text)}catch{throw Error('Сервер вернул неожиданный ответ.')}}
 if(!response.ok)throw Error(data?.message||data?.msg||data?.error_description||'Не удалось выполнить запрос.');
 return data;
}

function readSessions(){
 try{
  const rows=JSON.parse(localStorage.getItem(sessionKey)||'[]');
  return Array.isArray(rows)?[...new Set(rows.filter(value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)))].slice(0,50):[];
 }catch{
  try{const rows=JSON.parse(sessionStorage.getItem(fallbackSessionKey)||'[]');return Array.isArray(rows)?rows.filter(value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)).slice(0,50):[]}catch{return []}
 }
}
function saveSessions(){
 sessions=[...new Set(sessions)].slice(-50);
 try{
  if(sessions.length)localStorage.setItem(sessionKey,JSON.stringify(sessions));
  else localStorage.removeItem(sessionKey);
  sessionStorage.removeItem(fallbackSessionKey);
 }catch{
  if(sessions.length)sessionStorage.setItem(fallbackSessionKey,JSON.stringify(sessions));
  else sessionStorage.removeItem(fallbackSessionKey);
 }
}

function list(items,fields){
 if(!Array.isArray(items)||!items.length)return '<p class="client-empty">Пока нет записей.</p>';
 return '<ul class="client-data-list">'+items.map(item=>{
  const title=fields.title(item)||'Без названия';
  const meta=[fields.date(item),fields.status(item)].filter(Boolean).join(' · ');
  const note=fields.note(item);
  return '<li><strong>'+escapeHtml(title)+'</strong>'+(meta?'<small>'+escapeHtml(meta)+'</small>':'')+(note?'<p>'+escapeHtml(note)+'</p>':'')+'</li>';
 }).join('')+'</ul>';
}

function render(message='',rows=[],needsCode=false){
 const cards=rows.map(row=>{
  const permissions=(row.permissions||[]).map(key=>labels[key]).filter(Boolean).join(', ');
  const data=row.data||{},sections=[];
  if(row.permissions?.includes('projects')&&data.project){
   const project=data.project;
   sections.push('<section class="client-data-section"><h3>Проект</h3><div class="client-project-summary">'+
    (project.description?'<p>'+escapeHtml(project.description)+'</p>':'')+
    '<small>'+escapeHtml([project.stage,project.startDate&&('Начало: '+project.startDate),project.endDate&&('Плановое завершение: '+project.endDate)].filter(Boolean).join(' · ')||'Рабочее пространство проекта')+'</small></div></section>');
  }
  if(row.permissions?.includes('shoots'))sections.push('<section class="client-data-section"><h3>Съёмки и расписание</h3>'+list(data.shoots,{title:x=>x.title,date:x=>[x.date,x.time].filter(Boolean).join(' · '),status:x=>x.status,note:x=>[x.place,x.desc].filter(Boolean).join(' · ')})+list(data.tasks,{title:x=>x.text,date:x=>[x.date,x.time].filter(Boolean).join(' · '),status:x=>x.done?'Выполнена':'Задача',note:()=>''})+'</section>');
  if(row.permissions?.includes('content'))sections.push('<section class="client-data-section"><h3>Контент-план</h3>'+list(data.topics,{title:x=>x.title,date:x=>x.day,status:()=>'',note:x=>x.script})+'<h4>Работы проекта</h4>'+list(data.works,{title:x=>x.name,date:x=>x.startDate,status:x=>x.status,note:x=>x.description})+'</section>');
  if(row.permissions?.includes('publications'))sections.push('<section class="client-data-section"><h3>Публикации</h3>'+list(data.posts,{title:x=>x.title,date:x=>x.date,status:x=>x.status,note:x=>x.text||x.desc})+list((data.publicationVariants||[]).flatMap(group=>(group.variants||[]).map(item=>({...item,topic:group.topic}))),{title:x=>x.topic+' · '+(x.platform||x.format||'Публикация'),date:x=>x.date,status:x=>x.ready,note:x=>x.text})+'</section>');
  if(row.permissions?.includes('comments'))sections.push('<section class="client-data-section"><h3>Комментарии и согласование</h3>'+list(data.approvals,{title:x=>x.topic,date:()=>'',status:x=>x.status,note:x=>x.note})+'</section>');
  return '<section class="org-access-section"><h2>'+escapeHtml(row.project)+'</h2><p>'+escapeHtml(row.organization)+'</p><p>Кабинет доступен до '+escapeHtml(new Date(row.expires_at).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}))+'</p>'+ 
   (permissions?'<p>'+escapeHtml(permissions)+'</p>':'')+sections.join('')+'</section>';
 }).join('');
 root.innerHTML='<span class="eyebrow">TARUSOV PLANNER</span><h1>Кабинет клиента</h1>'+
  (message?'<p role="status" class="invite-message">'+escapeHtml(message)+'</p>':'')+cards+
  (needsCode?'<form id="invitation-code"><label>Код из приглашения<input name="code" required maxlength="30" autocomplete="one-time-code" spellcheck="false"></label><button type="submit" class="primary">Открыть доступ</button></form>':'')+
  (sessions.length?'<div class="cloud-actions"><button type="button" class="primary" data-client-action="refresh">Обновить кабинет</button> <button type="button" class="invite-secondary" data-client-action="logout">Выйти на этом устройстве</button></div>':'');
}

async function loadAccess(message=''){
 sessions=readSessions();
 const rows=sessions.length?await post('/rest/v1/rpc/client_portal_data',{p_sessions:sessions}):[];
 if(sessions.length&&!rows?.length){sessions=[];saveSessions();message=message||'Доступ истёк или его отозвал владелец. Попросите новую ссылку.';}
 render(message||(!rows?.length?'Откройте личную ссылку-приглашение, чтобы войти в кабинет.':''),rows||[]);
}

async function claimInvite(code=''){
 const token=sessionStorage.getItem(inviteKey);
 if(!token){await loadAccess();return;}
 try{
  const result=await post('/rest/v1/rpc/client_claim_invitation',{p_token:token,p_code:code});
  if(!result?.session)throw Error('Не удалось открыть приглашение.');
  sessions=readSessions();sessions.push(result.session);saveSessions();
  sessionStorage.removeItem(inviteKey);
  await loadAccess('Приглашение принято. Кабинет сохранён в этом браузере.');
 }catch(error){
  if(error.message==='INVITATION_CODE_REQUIRED'||error.message==='INVITATION_CODE_INVALID'){
   render(error.message==='INVITATION_CODE_INVALID'?'Код не подошёл. Сверьте его с кодом, который передал владелец.':'Введите код, который владелец передал отдельно от ссылки.',[],true);
   return;
  }
  if(error.message==='INVITATION_UNAVAILABLE')throw Error('Ссылка использована, истекла или была отозвана. Попросите владельца выдать новую.');
  throw error;
 }
}

async function initialize(){
 const url=new URL(location.href);
 const invite=new URLSearchParams(url.hash.slice(1)).get('invite');
 if(invite&&/^[0-9a-f]{64}$/.test(invite))sessionStorage.setItem(inviteKey,invite);
 history.replaceState(null,'',url.pathname);
 await claimInvite();
}

root.addEventListener('click',async event=>{
 const action=event.target.closest('[data-client-action]')?.dataset.clientAction;
 if(!action||busy)return;
 busy=true;
 try{
  if(action==='refresh')await loadAccess();
  if(action==='logout'){
   const tokens=readSessions();
   await Promise.all(tokens.map(token=>post('/rest/v1/rpc/client_close_session',{p_session:token}).catch(()=>{})));
   sessions=[];saveSessions();await loadAccess('Вы вышли из кабинета на этом устройстве.');
  }
 }catch(error){render(error.message)}finally{busy=false}
});
root.addEventListener('submit',async event=>{
 if(event.target.id!=='invitation-code')return;
 event.preventDefault();if(busy)return;busy=true;
 try{await claimInvite(String(new FormData(event.target).get('code')||''))}
 catch(error){render(error.message,[],true)}finally{busy=false}
});
initialize().catch(error=>render(error.message));

