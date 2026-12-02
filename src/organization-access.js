import {escape as e,field,openDialog,toast,button as b,empty} from './ui.js?v=20261127-time4';
import {cloudStatus,cloudOrganizationIdFor} from './cloud-sync.js?v=20261130-access2';
import {listOrganizationMembers,listOrganizationInvitations,createOrganizationInvitation,revokeOrganizationInvitation,revokeOrganizationMember,updateOrganizationMemberAccess} from './cloud-client.js?v=20261130-access2';

import {listGoogleInvitations,createGoogleInvitation,revokeGoogleInvitation,updateGoogleInvitation} from './cloud-client.js?v=20261201-invite-native';

const accessItems=[['projects','Проекты','Карточки проектов и этапы работ'],['shoots','Съёмки и расписание','Даты, подготовка и ход съёмок'],['content','Контент-план','Темы, сценарии и материалы'],['publications','Публикации','План публикаций и статус выхода'],['comments','Комментарии и согласование','Обсуждение материалов и решения по согласованию']];
const defaultAccess=()=>Object.fromEntries(accessItems.map(([key])=>[key,true]));
const roleLabel={owner:'Владелец',photographer:'Команда продакшена',director:'Представитель организации',observer:'Наблюдатель'};
const formatDate=value=>value?new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):'';
const safeAccess=value=>Object.fromEntries(accessItems.map(([key])=>[key,value?.[key]===true]));
const accessForm=(value=defaultAccess())=>'<fieldset class="org-access-choices"><legend>Что будет доступно</legend><p>Нажмите на разделы, которые участник сможет открыть.</p>'+accessItems.map(([key,label,description])=>'<label class="org-access-choice"><input type="checkbox" name="access_'+key+'"'+(value[key]?' checked':'')+'><span class="org-access-check" aria-hidden="true">✓</span><span><strong>'+label+'</strong><small>'+description+'</small></span><span class="org-access-state">'+(value[key]?'Включено':'Выключено')+'</span></label>').join('')+'</fieldset>';
const readAccess=data=>Object.fromEntries(accessItems.map(([key])=>[key,data['access_'+key]===true||data['access_'+key]==='on']));
const accessSummary=value=>accessItems.filter(([key])=>value?.[key]===true).map(([,label])=>label);

export function isClientInvitationPreview(){
 return /^\/preview\/planner-009\/(?:index\.html)?$/.test(location.pathname)
  && new URLSearchParams(location.search).get('invitePreview')==='1';
}

let accessDemo=false;
const isAccessDemo=()=>isClientInvitationPreview()||accessDemo;
const previewDirectories=new Map();
function invitationDirectory(orgId){
 if(!isAccessDemo())return listGoogleInvitations(orgId);
 if(!previewDirectories.has(orgId)){
  previewDirectories.set(orgId,{invitations:[],projects:[
   {id:'campaign',name:'Весенняя кампания'},{id:'catalog',name:'Съёмка каталога'}
  ]});
 }
 return previewDirectories.get(orgId);
}

function showDemoClient(dataset,invite,signedIn=false){
 const back=b('org-invite-google-open','К приглашениям',organizationData(dataset));
 if(invite.status==='revoked'){
  openDialog('Кабинет клиента','<p>Доступ отозван.</p>'+back,null);
  return;
 }
 if(invite.status==='accepted'){
  openDialog('Кабинет клиента',
   '<section class="org-access-callout"><strong>'+e(invite.project)+'</strong><p>'+
   e(accessSummary(Object.fromEntries(invite.permissions.map(key=>[key,true]))).join(' · '))+
   '</p></section>'+back,null);
  return;
 }
 const needsCode=invite.with_code&&signedIn;
 openDialog(needsCode?'Код приглашения':'Вход в кабинет клиента',
  (needsCode?'<p class="small-note">Введите код, который владелец передал отдельно от ссылки.</p>'+
   field('code','Код приглашения','','text',null,true):
   '<p class="small-note">В предпросмотре используется вымышленный аккаунт anna@example.com.</p>'),async form=>{
   if(invite.with_code&&!signedIn){setTimeout(()=>showDemoClient(dataset,invite,true),0);return;}
   if(needsCode&&String(form.code||'').replace(/[\s-]/g,'').toUpperCase()!=='A1B2C3D4E5F6'){
    throw Error('Код не подошёл. Сверьте его с кодом приглашения.');
   }
   invite.status='accepted';
   invite.google_name='Анна Соколова';
   invite.email='anna@example.com';
   setTimeout(()=>showDemoClient(dataset,invite),0);
  });
 document.querySelector('#modal button[type=submit]').textContent=needsCode?'Открыть доступ':'Войти через Google';
}

export async function openOrganizationAccess(localId,organizationName){
 if(isAccessDemo()){await openGoogleAccess({orgId:localId,localId,organizationName});return;}
 const cloud=cloudStatus();
 if(!cloud.signedIn){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Подключите облачный кабинет</strong><p>Личные приглашения и выбор прав доступны после переноса организации в облако.</p></div>'+b('cloud-login','Войти в аккаунт','','primary')+' '+b('cloud-register','Создать аккаунт')+' '+b('org-invite-demo-open','Посмотреть процесс приглашения',organizationData({orgId:localId,localId,organizationName})),null,true);return;}
 const organizationId=cloudOrganizationIdFor(localId);
 if(!organizationId){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Сначала перенесите организацию в облако</strong><p>«'+e(organizationName)+'» пока сохранена только на этом устройстве. После переноса можно будет приглашать представителей и выбирать доступные им разделы.</p></div>'+b('cloud-transfer','Перенести данные в облако','','primary')+' '+b('org-invite-demo-open','Посмотреть процесс приглашения',organizationData({orgId:localId,localId,organizationName})),null,true);return;}
 try{
  const [members,invites]=await Promise.all([listOrganizationMembers(organizationId),listOrganizationInvitations(organizationId)]);
  const self=members.find(member=>member.user_id===cloud.user?.id);
  if(self?.role!=='owner'){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Настраивает владелец организации</strong><p>Ваш доступ определён владельцем организации.</p></div>',null,true);return;}
  showAccessDialog(localId,organizationName,organizationId,members,invites);
 }catch(error){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Не удалось загрузить участников</strong><p>'+e(error.message)+'</p><p>Проверьте, применена ли миграция управления доступом к облачной базе.</p></div>',null,true);}
}

function memberAccessMarkup(member,organizationId,localId,organizationName){
 const access=safeAccess(member.access),active=accessSummary(access),isOwner=member.role==='owner';
 return '<article class="org-access-member"><span class="org-access-avatar">'+e((member.email||'У').slice(0,1).toUpperCase())+'</span><div class="org-access-person"><strong>'+e(member.email||'Участник')+'</strong><small>'+e(member.job_title||roleLabel[member.role]||member.role)+'</small><div class="org-access-tags">'+(isOwner?'<span class="org-access-tag">Полный доступ</span>':active.map(label=>'<span class="org-access-tag">'+e(label)+'</span>').join('')||'<span class="org-access-tag muted">Нет доступных разделов</span>')+'</div></div>'+(member.role==='director'?'<div class="org-access-member-actions">'+b('org-member-edit','Настроить доступ','data-user-id="'+e(member.user_id)+'" data-job-title="'+e(member.job_title||'')+'" data-access="'+e(JSON.stringify(access))+'" data-org-id="'+e(organizationId)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle')+b('org-member-remove','Убрать доступ','data-user-id="'+e(member.user_id)+'" data-org-id="'+e(organizationId)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle')+'</div>':'')+'</article>';
}

function showAccessDialog(localId,organizationName,organizationId,members,invites){
 const memberRows=members.map(member=>memberAccessMarkup(member,organizationId,localId,organizationName)).join('');
 const pending=invites.filter(invite=>invite.status==='pending').map(invite=>'<article class="org-access-invite"><div><strong>'+e(invite.email)+'</strong><small>'+e(invite.job_title||'Представитель организации')+' · доступных разделов: '+accessSummary(invite.access).length+' · действует до '+e(formatDate(invite.expires_at))+'</small></div><span class="org-access-pending">Ожидает принятия</span>'+b('org-invite-revoke','Отозвать','data-invite-id="'+e(invite.id)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle')+'</article>').join('');
 const html='<div class="org-access-layout"><div><div class="org-access-callout"><strong>Участник видит только эту организацию</strong><p>Для каждого человека можно отдельно включить нужные разделы. Выключенные разделы не попадут в его облачный просмотр.</p></div><section class="org-access-section"><header><div><h3>Участники</h3><p>'+members.length+' '+(members.length===1?'человек':'участника')+' с доступом к организации</p></div>'+b('org-invite-new','＋ Пригласить','data-org-id="'+e(organizationId)+'"','primary')+'</header>'+(memberRows||empty('Участников пока нет'))+'</section><section class="org-access-section"><header><div><h3>Приглашения</h3><p>Каждое приглашение привязано к email и действует 7 дней.</p></div></header>'+(pending||'<p class="org-access-empty">Ожидающих приглашений нет.</p>')+'</section></div><aside class="org-access-right"><h3>Доступ по разделам</h3><ul>'+accessItems.map(([,label])=>'<li>'+e(label)+'</li>').join('')+'</ul><hr><p>Представитель не увидит другие организации и Центр управления.</p><p>Изменить права и состав участников может владелец.</p></aside></div>';
 openDialog('Участники и доступ · '+organizationName,html,null,true);
}

function organizationData({orgId,localId,organizationName}){
 return 'data-org-id="'+e(orgId)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"';
}

async function openGoogleAccess(dataset){
 let directory;
 try{directory=await invitationDirectory(dataset.orgId)}
 catch(error){
  if(error.code==='PGRST202'){
   openDialog('Доступ через Google','<p>Сначала подключите вход через Google и обновите облачную базу планера.</p>',null);
   return;
  }
  throw error;
 }
 const data=organizationData(dataset);
 const labels={open:'Ожидает входа',accepted:'Принято',revoked:'Отозвано',expired:'Срок истёк'};
 const isActive=invite=>['open','accepted'].includes(invite.status);
 const renderInvitation=invite=>{
  const identity=[invite.google_name,invite.email].filter(Boolean).join(' · ');
  const permissions=accessSummary(Object.fromEntries(invite.permissions.map(key=>[key,true]))).join(', ');
  const actions=data+' data-invite-id="'+e(invite.id)+'" data-permissions="'+e(JSON.stringify(invite.permissions))+'"';
  const active=isActive(invite);
  const details=[invite.project||'Проект недоступен',labels[invite.status],invite.with_code?'С кодом':'',active?permissions:''];
  return '<article class="org-access-invite"><div><strong>'+e(invite.label||'Представитель')+'</strong>'+
   (identity?'<small>'+e(identity)+'</small>':'')+'<small>'+e(details.filter(Boolean).join(' · '))+'</small></div>'+
   (active?b('org-invite-google-update','Изменить права',actions)+b('org-invite-google-revoke','Отозвать',actions):'')+
   (active&&isAccessDemo()?b('org-invite-google-demo-client','Кабинет клиента',actions):'')+
   '</article>';
 };
 const rows=directory.invitations.filter(isActive).map(renderInvitation).join('');
 const history=directory.invitations.filter(invite=>!isActive(invite));
 openDialog('Доступ через Google · '+dataset.organizationName,
  (isAccessDemo()?'<p class="small-note">Демонстрация · вымышленные проекты и аккаунты. Ссылку клиенту отправить нельзя.</p>':'')+
  '<div class="org-access-callout"><p>Ссылка действует 24 часа. Доступ закрепится за первым аккаунтом Google, который примет приглашение. Для чувствительного проекта можно включить код и передать его отдельно.</p></div>'+
  '<section class="org-access-section"><header><h3>Активный доступ и приглашения</h3>'+
  (directory.projects.length?b('org-invite-google-new','＋ Создать ссылку',data,'primary'):'')+'</header>'+
  (directory.projects.length?'':'<p class="org-access-empty">Создайте активный проект и синхронизируйте организацию с облаком.</p>')+
  (rows||'<p class="org-access-empty">Нет активного доступа и приглашений.</p>')+'</section>'+
  (history.length?'<details class="org-access-section"><summary>История приглашений ('+history.length+')</summary>'+
   history.map(renderInvitation).join('')+'</details>':'')+
  (accessDemo?b('org-invite-demo-close','Выйти из демонстрации',data):b('org-access','К участникам',data)),null,true);
}

function permissionModal(title,jobTitle,access,onSave){
 openDialog(title,field('jobTitle','Должность или роль',jobTitle||'','text',null,false)+accessForm(access),async data=>onSave(String(data.jobTitle||'').trim(),readAccess(data)));
 bindAccessToggleFeedback();
}

export async function handleOrganizationAccessAction(action,dataset={}){
 if(action==='org-invite-demo-open'){accessDemo=true;await openGoogleAccess(dataset);return true;}
 if(action==='org-invite-demo-close'){accessDemo=false;await openOrganizationAccess(dataset.localId,dataset.organizationName);return true;}
 if(action==='org-invite-google-open'){await openGoogleAccess(dataset);return true;}
 if(action==='org-invite-google-demo-client'&&isAccessDemo()){
  const directory=invitationDirectory(dataset.orgId);
  const invite=directory.invitations.find(item=>item.id===dataset.inviteId);
  if(invite)showDemoClient(dataset,invite);
  return true;
 }
 if(action==='org-invite-google-new'){
  const {projects}=await invitationDirectory(dataset.orgId);
  if(!projects.length){await openGoogleAccess(dataset);return true;}
  const projectOptions=[['','Выберите проект'],...projects.map(project=>[project.id,project.name])];
  openDialog('Пригласить через Google',
   field('label','Кого вы приглашаете','','text',null,true)+
   field('project','Проект','','text',projectOptions,true)+accessForm(safeAccess({}))+
   '<label class="org-access-choice"><input type="checkbox" name="withCode"><span class="org-access-check" aria-hidden="true">✓</span><span><strong>Требовать код приглашения</strong><small>Передайте код отдельно от ссылки.</small></span><span class="org-access-state">Выключено</span></label>',async form=>{
    const permissions=Object.entries(readAccess(form)).filter(([,enabled])=>enabled).map(([key])=>key);
    if(!permissions.length)throw Error('Включите хотя бы один раздел.');
    const withCode=form.withCode==='on';
    const demoMode=isAccessDemo();
    let demoEntry;
    let created;
    if(demoMode){
     const project=projects.find(item=>item.id===form.project);
     if(!project)throw Error('Выберите проект.');
     created={token:crypto.randomUUID().replaceAll('-',''),code:withCode?'A1B2C3D4E5F6':null};
     demoEntry={id:created.token,label:form.label,project:project.name,permissions,with_code:withCode,status:'open'};
     invitationDirectory(dataset.orgId).invitations.unshift(demoEntry);
    }else{
     created=await createGoogleInvitation(dataset.orgId,form.project,form.label,permissions,withCode);
    }
    const url=new URL('./client-access.html',location.href);
    url.hash='invite='+encodeURIComponent(created.token);
    const code=created.code?.match(/.{1,4}/g).join('-');
    setTimeout(()=>{
     openDialog('Личная ссылка готова',
      (demoMode?'<p class="small-note">В рабочей версии здесь появится одноразовая ссылка на 24 часа.</p>'+
       b('org-invite-google-demo-client','Посмотреть как клиент',organizationData(dataset)+' data-invite-id="'+e(demoEntry.id)+'"','primary'):
       field('inviteLink','Ссылка для представителя',url.href)+
       '<p class="small-note">Отправьте ссылку лично. Она действует 24 часа.</p>'+
       '<button type="button" class="primary" id="copy-google-invite">Копировать ссылку</button>')+
      (code?field('inviteCode','Код приглашения',code)+'<p class="small-note">Скопируйте код сейчас и передайте его отдельно от ссылки. Позже код нельзя будет посмотреть.</p>'+
      '<button type="button" id="copy-google-code">Копировать код</button>':'')+
      b('org-invite-google-open','К приглашениям',organizationData(dataset)),null);
     const linkInput=document.querySelector('#modal [name=inviteLink]');
     if(linkInput)linkInput.readOnly=true;
     document.querySelector('#copy-google-invite')?.addEventListener('click',()=>copyText(url.href));
     if(code){
      const input=document.querySelector('#modal [name=inviteCode]');
      input.readOnly=true;
      document.querySelector('#copy-google-code').addEventListener('click',async()=>{
       try{await navigator.clipboard.writeText(code);toast('Код скопирован')}
       catch{input.focus();input.select()}
      });
     }
    },0);
   });
  document.querySelector('#modal [type=submit]').textContent='Создать ссылку';
  bindAccessToggleFeedback();
  return true;
 }
 if(action==='org-invite-google-update'){
  const access=Object.fromEntries(JSON.parse(dataset.permissions).map(key=>[key,true]));
  openDialog('Изменить права клиента',accessForm(safeAccess(access)),async form=>{
   const permissions=Object.entries(readAccess(form)).filter(([,enabled])=>enabled).map(([key])=>key);
   if(!permissions.length)throw Error('Выберите раздел или отзовите доступ.');
   if(isAccessDemo()){
    const invite=invitationDirectory(dataset.orgId).invitations.find(item=>item.id===dataset.inviteId);
    if(invite)invite.permissions=permissions;
   }else await updateGoogleInvitation(dataset.orgId,dataset.inviteId,permissions);
   toast('Права сохранены');
   setTimeout(()=>openGoogleAccess(dataset).catch(error=>toast(error.message)),0);
  });
  bindAccessToggleFeedback();
  return true;
 }
 if(action==='org-invite-google-revoke'){
  openDialog('Отозвать доступ','<p>Ссылка и выданный по ней доступ перестанут действовать.</p>',
   async()=>{
    if(isAccessDemo()){
     const invite=invitationDirectory(dataset.orgId).invitations.find(item=>item.id===dataset.inviteId);
     if(invite)invite.status='revoked';
    }else await revokeGoogleInvitation(dataset.orgId,dataset.inviteId);
    toast('Доступ отозван');
    setTimeout(()=>openGoogleAccess(dataset).catch(error=>toast(error.message)),0);
   });
  document.querySelector('#modal [type=submit]').textContent='Отозвать';
  return true;
 }
 if(action==='org-invite-new'){
  document.querySelector('#modal')?.close();
  openDialog('Пригласить представителя',field('email','Email участника','','email',null,true)+field('jobTitle','Должность или роль','','text',null,false)+'<p class="small-note">Например: генеральный директор, SMM, маркетолог или сотрудник.</p>'+accessForm(),async data=>{
   const created=await createOrganizationInvitation(dataset.orgId,data.email,String(data.jobTitle||'').trim(),readAccess(data));
   const link=new URL('./invite.html?token='+encodeURIComponent(created.token),location.href).href;
   setTimeout(()=>openInviteCreated(created,link),0);
  });
  bindAccessToggleFeedback();
  return true;
 }
 if(action==='org-member-edit'){
  const access=(()=>{try{return safeAccess(JSON.parse(dataset.access||'{}'))}catch{return defaultAccess()}})();
  permissionModal('Доступ участника',dataset.jobTitle||'',access,async(jobTitle,nextAccess)=>{
   await updateOrganizationMemberAccess(dataset.orgId,dataset.userId,jobTitle,nextAccess);toast('Доступ обновлён');setTimeout(()=>openOrganizationAccess(dataset.localId,dataset.organizationName),0);
  });return true;
 }
 if(action==='org-invite-revoke'){
  await revokeOrganizationInvitation(dataset.inviteId);toast('Приглашение отозвано');await openOrganizationAccess(dataset.localId,dataset.organizationName);return true;
 }
 if(action==='org-member-remove'){
  openDialog('Убрать доступ к организации','<p>Участник больше не сможет открыть отмеченные разделы организации «'+e(dataset.organizationName)+'». Его личный аккаунт сохранится.</p>',async()=>{await revokeOrganizationMember(dataset.orgId,dataset.userId);toast('Доступ отключён');setTimeout(()=>openOrganizationAccess(dataset.localId,dataset.organizationName),0)});
  document.querySelector('#modal button[type=submit]').textContent='Убрать доступ';return true;
 }
 return false;
}

function openInviteCreated(invite,link){
 openDialog('Приглашение готово','<div class="org-access-callout"><strong>Ссылка создана для '+e(invite.email)+'</strong><p>Роль: '+e(invite.job_title||'Представитель организации')+' · включено разделов: '+accessSummary(invite.access).length+'. Приглашённый должен войти или зарегистрироваться с этим email.</p></div>'+field('inviteLink','Личная ссылка',link)+'<p class="small-note">Ссылка даёт доступ только к выбранным разделам этой организации и перестанет работать через 7 дней.</p><button type="button" id="copy-org-invite" class="primary">Копировать ссылку</button>',null,true);
 const input=document.querySelector('#modal [name=inviteLink]');if(input)input.readOnly=true;
 document.querySelector('#copy-org-invite')?.addEventListener('click',()=>copyText(link));
}

function bindAccessToggleFeedback(){
 const root=document.querySelector('#modal');
 root?.querySelectorAll('.org-access-choice input').forEach(input=>input.addEventListener('change',()=>{const state=input.closest('.org-access-choice')?.querySelector('.org-access-state');if(state)state.textContent=input.checked?'Включено':'Выключено'}));
}

function copyText(value){if(navigator.clipboard?.writeText){navigator.clipboard.writeText(value).then(()=>toast('Ссылка скопирована')).catch(()=>fallbackCopy(value));return;}fallbackCopy(value)}
function fallbackCopy(value){const input=document.querySelector('#modal [name=inviteLink]');if(input){input.value=value;input.select();toast('Выделите ссылку и скопируйте её');return;}toast('Не удалось скопировать ссылку')}
