import {authState,loadPlatformAdminDirectory} from './cloud-client.js?v=20261202-access-directory1';
import {escape as escapeHtml} from './ui.js?v=20261127-time4';

const root = document.querySelector('#admin-root');
const preview = ['127.0.0.1','localhost'].includes(location.hostname) &&
 new URLSearchParams(location.search).has('demo');
const title = (preview?'<p class="eyebrow">ПРЕДПРОСМОТР · ВЫМЫШЛЕННЫЕ ДАННЫЕ</p>':'')+
 '<h1>Администрирование планера</h1>';
const pageSize = 50;
const labels = {
 organizations:'Организации',accounts:'Регистрации',members:'Участники',invitations:'Приглашения'
};
const roles = {owner:'Владелец',photographer:'Команда',director:'Представитель',observer:'Наблюдатель'};
const statuses = {
 active:'Активен',disabled:'Отключён',pending:'Ожидает принятия',
 accepted:'Принято',revoked:'Отозвано',expired:'Истекло'
};
const sections = {
 projects:'Проекты',shoots:'Съёмки',content:'Контент',publications:'Публикации',comments:'Комментарии'
};
const exampleDate = '2026-11-30T09:30:00+03:00';
const previewRows = {
 organizations:[
  {id:'studio',name:'Северная студия',active_members:2,created_at:exampleDate},
  {id:'coffee',name:'Кофейня «Маяк»',active_members:1,created_at:exampleDate}
 ],
 accounts:[
  {display_name:'Анна Соколова',email:'anna@example.com',email_confirmed:true,active_organizations:1,created_at:exampleDate},
  {display_name:'Максим Орлов',email:'maxim@example.com',email_confirmed:false,active_organizations:0,created_at:exampleDate},
  {display_name:'Ирина Белова',email:'irina@example.com',email_confirmed:true,active_organizations:2,created_at:exampleDate}
 ],
 studio:{
  members:[
   {email:'irina@example.com',role:'owner',status:'active',created_at:exampleDate},
   {email:'anna@example.com',role:'director',job_title:'Руководитель отдела маркетинга',status:'active',access:{projects:true,content:true,comments:true},created_at:exampleDate}
  ],
  invitations:[
   {email:'maxim@example.com',job_title:'SMM',status:'pending',access:{publications:true},created_at:exampleDate},
   {email:'anna@example.com',status:'accepted',access:{projects:true,content:true,comments:true},created_at:exampleDate}
  ]
 },
 coffee:{
  members:[{email:'irina@example.com',role:'owner',status:'active',created_at:exampleDate}],
  invitations:[{email:'editor@example.com',job_title:'Редактор',status:'revoked',access:{content:true},created_at:exampleDate}]
 }
};
let view = 'organizations';
let organization = null;
let offset = 0;
let request = 0;

const time = value => value ? new Date(value).toLocaleString('ru-RU') : '';
const line = (heading, detail) =>
 '<article class="org-access-member"><div class="org-access-person"><strong>'+escapeHtml(heading)+'</strong><small>'+escapeHtml(detail)+'</small></div></article>';

function showRow(row){
 if(view==='organizations'){
  return '<article class="org-access-member"><div class="org-access-person"><strong>'+escapeHtml(row.name)+'</strong>'+
   '<small>Участников с доступом: '+row.active_members+' · Создана '+escapeHtml(time(row.created_at))+'</small></div>'+
   '<button type="button" class="invite-secondary" data-org="'+escapeHtml(row.id)+'">Открыть доступы</button></article>';
 }
 if(view==='accounts'){
  return line(row.display_name||row.email||'Аккаунт',[
   row.email,time(row.created_at),row.email_confirmed?'Email подтверждён':'Ожидает подтверждения email',
   'Организаций с доступом: '+row.active_organizations
  ].filter(Boolean).join(' · '));
 }
 const enabled = Object.keys(sections).filter(key=>row.access?.[key]===true).map(key=>sections[key]);
 const access = view==='members' && row.role==='owner' ? 'Полный доступ' : enabled.join(', ');
 return line(row.email||row.display_name||'Участник',[
  row.job_title||roles[row.role],statuses[row.status]||row.status,access,time(row.created_at)
 ].filter(Boolean).join(' · '));
}

async function show(){
 const current = ++request;
 if(!preview&&!authState().signedIn){
  root.innerHTML=title+'<p>Войдите в свой облачный аккаунт владельца и откройте эту страницу снова.</p><a href="./index.html#settings">Настройки планера</a>';
  return;
 }
 root.innerHTML=title+'<p role="status">Загружаем список…</p>';
 try{
  const rows = preview
   ? (previewRows[view]||previewRows[organization?.id]?.[view]||[]).slice(offset,offset+pageSize+1)
   : await loadPlatformAdminDirectory(view,offset,organization?.id||null);
  if(current!==request)return;
  const tabs = ['organizations','accounts',...(organization?['members','invitations']:[])];
  root.innerHTML = title+
   '<nav class="invite-switch" aria-label="Администрирование">'+tabs.map(key=>'<button type="button" class="'+(key===view?'active':'')+'" data-view="'+key+'" aria-pressed="'+(key===view)+'">'+labels[key]+'</button>').join(' ')+'</nav>'+
   (organization?'<h2>'+escapeHtml(organization.name)+'</h2>':'')+
   '<div class="org-access-section">'+(rows.slice(0,pageSize).map(showRow).join('')||'<p>Пока нет записей.</p>')+'</div>'+
   (offset>0?'<button type="button" data-page="previous">Назад</button> ':'')+
   (rows.length>pageSize?'<button type="button" data-page="next">Дальше</button>':'');
  root.querySelectorAll('[data-org]').forEach(button=>button.addEventListener('click',()=>{
   organization=rows.find(row=>row.id===button.dataset.org);
   view='members';
   offset=0;
   show();
  }));
 }catch(error){
  if(current!==request)return;
  const message=error.code==='42501'?'Для этого аккаунта не выданы права администратора.':'Не удалось загрузить данные администратора.';
  root.innerHTML=title+'<p role="alert">'+message+'</p><a href="./index.html#account">В аккаунт</a>';
 }
}

root.addEventListener('click',event=>{
 const button=event.target.closest('[data-view],[data-page]');
 if(!button)return;
 if(button.dataset.view){
  view=button.dataset.view;
  if(view==='organizations'||view==='accounts')organization=null;
  offset=0;
 }else{
  offset=Math.max(0,offset+(button.dataset.page==='next'?pageSize:-pageSize));
 }
 show();
});

addEventListener('storage',event=>{
 if(!preview&&(event.key==='tarusov-planner-cloud-session'||event.key===null)){
  ++request;
  root.innerHTML=title+'<p>Аккаунт изменился. Обновите страницу.</p>';
 }
});
addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
show();

