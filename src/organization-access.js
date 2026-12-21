import {escape as e,field,openDialog,toast,button as b,empty} from './ui.js?v=20261127-time4';
import {cloudStatus,cloudOrganizationIdFor} from './cloud-sync.js?v=20261207-empty-sync4';
import {loadOrganizationAccessDirectory,createOrganizationInvitation,createOrganizationInvitationAsAdmin,revokeOrganizationInvitation,revokeOrganizationMember,updateOrganizationMemberAccess,listClientInvitations,createClientInvitation,revokeClientInvitation,updateClientInvitation} from './cloud-client.js?v=20261203-cloudretry1';

const accessItems=[['projects','Проекты','Карточка выбранного проекта'],['shoots','Съёмки и расписание','Даты и ход съёмок проекта'],['content','Контент-план','Темы, сценарии и материалы проекта'],['publications','Публикации','Тексты и даты публикаций проекта'],['comments','Комментарии и согласование','Статус согласования и замечания по материалам']];
const defaultAccess=()=>Object.fromEntries(accessItems.map(([key])=>[key,true]));
const teamAccessPresets={smm:defaultAccess(),director:defaultAccess(),contractor:{projects:true,shoots:true,content:true,publications:false,comments:false},participant:{projects:true,shoots:false,content:false,publications:false,comments:true}};
function applyTeamAccessPreset(type){const root=document.querySelector('#modal');const preset=teamAccessPresets[type]||teamAccessPresets.participant;root?.querySelectorAll('.org-access-choice input').forEach(input=>{input.checked=preset[input.name.replace('access_','')]===true;const label=input.closest('.org-access-choice')?.querySelector('.org-access-state');if(label)label.textContent=input.checked?'Включено':'Выключено'})}
const roleLabel={owner:'Владелец',photographer:'Команда продакшена',director:'Представитель организации',observer:'Наблюдатель'};
const formatDate=value=>value?new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):'';
const formatDateTime=value=>value?new Date(value).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):'';
const durationLabel=days=>days===0?'Постоянный доступ':days===1?'1 день':days===365?'1 год':`${days} дней`;
const safeAccess=value=>Object.fromEntries(accessItems.map(([key])=>[key,value?.[key]===true]));
const accessForm=(value=defaultAccess())=>'<fieldset class="org-access-choices"><legend>Что будет доступно</legend><p>Нажмите на разделы, которые участник сможет открыть.</p>'+accessItems.map(([key,label,description])=>'<label class="org-access-choice"><input type="checkbox" name="access_'+key+'"'+(value[key]?' checked':'')+'><span class="org-access-check" aria-hidden="true">✓</span><span><strong>'+label+'</strong><small>'+description+'</small></span><span class="org-access-state">'+(value[key]?'Включено':'Выключено')+'</span></label>').join('')+'</fieldset>';
const readAccess=data=>Object.fromEntries(accessItems.map(([key])=>[key,data['access_'+key]===true||data['access_'+key]==='on']));
const accessSummary=value=>accessItems.filter(([key])=>value?.[key]===true).map(([,label])=>label);

export function isClientInvitationPreview(){
 return /^\/preview\/planner-009\/(?:index\.html)?$/.test(location.pathname)
  && new URLSearchParams(location.search).get('invitePreview')==='1';
}

const previewDirectories=new Map();
function invitationDirectory(orgId){
 if(!isClientInvitationPreview())return listClientInvitations(orgId);
 if(!previewDirectories.has(orgId)){
  previewDirectories.set(orgId,{invitations:[],projects:[
   {id:'campaign',name:'Весенняя кампания'},{id:'catalog',name:'Съёмка каталога'}
  ]});
 }
 return previewDirectories.get(orgId);
}

function showDemoClient(dataset,invite,codeStep=false){
 const back=b('org-invite-client-open','К приглашениям',organizationData(dataset));
 if(invite.status==='revoked'){
  openDialog('Кабинет клиента','<p>Доступ отозван.</p>'+back,null);
  return;
 }
 if(invite.status==='accepted'){
  if(invite.access_expires_at&&Date.now()>=new Date(invite.access_expires_at).getTime()){
   openDialog('Кабинет клиента','<p>Срок доступа истёк. Создайте новую ссылку, чтобы выдать доступ ещё раз.</p>'+back,null);
   return;
  }
  openDialog('Кабинет клиента',
   '<section class="org-access-callout"><strong>'+e(invite.project)+'</strong><p>Клиентский доступ активен в этом браузере до '+e(formatDate(invite.access_expires_at))+'.</p><p>'+
   e(accessSummary(Object.fromEntries(invite.permissions.map(key=>[key,true]))).join(' · '))+
   '</p></section>'+back,null);
  return;
 }
 const needsCode=invite.with_code&&codeStep;
 openDialog(needsCode?'Код приглашения':'Вход в кабинет клиента',
  (needsCode?'<p class="small-note">Введите код, который владелец передал отдельно от ссылки.</p>'+
   field('code','Код приглашения','','text',null,true):
   '<p class="small-note">Одноразовая ссылка откроет кабинет клиента в этом браузере.</p>'),async form=>{
   if(invite.with_code&&!codeStep){setTimeout(()=>showDemoClient(dataset,invite,true),0);return;}
   if(needsCode&&String(form.code||'').replace(/[\s-]/g,'').toUpperCase()!=='A1B2C3D4E5F6'){
    throw Error('Код не подошёл. Сверьте его с кодом приглашения.');
   }
   invite.status='accepted';
   invite.claimed_at=new Date().toISOString();
   invite.access_expires_at=Number(invite.access_days??30)===0?null:new Date(Date.now()+Number(invite.access_days??30)*86400000).toISOString();
   setTimeout(()=>showDemoClient(dataset,invite),0);
  });
 document.querySelector('#modal button[type=submit]').textContent=needsCode?'Открыть доступ':'Перейти в кабинет';
}

export async function openOrganizationAccess(localId,organizationName){
 if(isClientInvitationPreview()){await openClientAccess({orgId:localId,localId,organizationName});return;}
 const cloud=cloudStatus();
 if(!cloud.signedIn){
  openDialog('Подключите облако · '+organizationName,
   '<div class="org-access-callout"><strong>Организация пока сохранена только на этом устройстве</strong><p>Войдите в аккаунт создателя и один раз перенесите организацию в облако. Planner автоматически закрепит её за вашим аккаунтом как за владельцем с полным доступом — приглашать себя отдельно не нужно.</p></div>'+
   b('cloud-login','Войти в облачный аккаунт','','primary')+' '+b('cloud-register','Создать аккаунт владельца'),null,true);
  return;
 }
 const organizationId=cloudOrganizationIdFor(localId);
 if(!organizationId){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Сначала перенесите организацию в облако</strong><p>«'+e(organizationName)+'» пока сохранена только на этом устройстве. После переноса можно будет приглашать представителей и выбирать доступные им разделы.</p></div>'+b('cloud-transfer','Перенести данные в облако','','primary'),null,true);return;}
 try{
  const directory=await loadOrganizationAccessDirectory(organizationId);
  const members=directory?.members||[];
  const invites=directory?.invitations||[];
   const audit=directory?.audit||[];
  const self=members.find(member=>member.user_id===cloud.user?.id);
  if(self?.role!=='owner'&&directory?.platform_admin!==true){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Настраивает владелец организации</strong><p>Ваш доступ определён владельцем организации.</p></div>',null,true);return;}
   showAccessDialog(localId,organizationName,organizationId,members,invites,audit,directory?.platform_admin===true);
 }catch(error){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Не удалось загрузить участников</strong><p>'+e(error.message)+'</p><p>Проверьте, применена ли миграция управления доступом к облачной базе.</p></div>',null,true);}
}

function memberAccessMarkup(member,organizationId,localId,organizationName){
 const access=safeAccess(member.access),active=accessSummary(access),isOwner=member.role==='owner';
 const title=member.job_title||roleLabel[member.role]||member.role;
 const kind=isOwner?'Создатель и владелец':title.startsWith('Сотрудник · SMM')?'SMM-команда':title.startsWith('Генеральный директор')?'Генеральный директор':title.startsWith('Исполнитель ·')?'Исполнитель':title.startsWith('Участник проекта ·')?'Участник проекта':title.startsWith('Сотрудник ·')?'SMM-команда':'Команда';
 return '<article class="org-access-member"><span class="org-access-avatar">'+e((member.email||'У').slice(0,1).toUpperCase())+'</span><div class="org-access-person"><strong>'+e(member.email||'Участник')+'</strong><small>'+e(title)+'</small><div class="org-access-tags"><span class="org-access-tag">'+e(kind)+'</span>'+(isOwner?'<span class="org-access-tag">Полный доступ</span>':active.map(label=>'<span class="org-access-tag">'+e(label)+'</span>').join('')||'<span class="org-access-tag muted">Нет доступных разделов</span>')+'</div></div>'+(member.role==='director'?'<div class="org-access-member-actions">'+b('org-member-edit','Настроить доступ','data-user-id="'+e(member.user_id)+'" data-job-title="'+e(member.job_title||'')+'" data-access="'+e(JSON.stringify(access))+'" data-org-id="'+e(organizationId)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle')+b('org-member-remove','Убрать доступ','data-user-id="'+e(member.user_id)+'" data-org-id="'+e(organizationId)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle')+'</div>':'')+'</article>';
}

function auditLabel(entry){
 const labels={member_added:'Участник добавлен',member_updated:'Доступ изменён',member_disabled:'Доступ отключён',member_restored:'Доступ восстановлен',invitation_created:'Приглашение создано',invitation_updated:'Приглашение обновлено'};
 const after=entry.after_data||{};
 if(entry.action==='invitation_updated'&&after.status==='revoked')return 'Приглашение отозвано';
 if(entry.action==='invitation_updated'&&after.status==='accepted')return 'Приглашение принято';
 return labels[entry.action]||'Изменение доступа';
}

function auditTarget(entry){
 return entry.target_email||entry.after_data?.email||entry.before_data?.email||'Приглашение';
}

function auditMarkup(entry){
 const actor=entry.actor_name||entry.actor_email||'Системное действие';
 const acting=entry.after_data?.acting_as_name;
 return '<article class="org-access-audit-row"><span class="org-access-audit-icon" aria-hidden="true">↗</span><div><strong>'+e(auditLabel(entry))+'</strong><small>'+e(auditTarget(entry))+' · '+e(actor)+(acting?' · от имени '+acting:'')+'</small></div><time datetime="'+e(entry.created_at||'')+'">'+e(formatDateTime(entry.created_at))+'</time></article>';
}

function showAccessDialog(localId,organizationName,organizationId,members,invites,audit=[],isPlatformAdmin=false){
 const owner=members.find(member=>member.role==='owner');
 const ownerSection='<section class="org-access-section org-access-owner-section"><header><div><h3>Создатель и владелец</h3><p>Владелец получает полный доступ автоматически. Приглашать его отдельно не нужно.</p></div></header>'+(owner?memberAccessMarkup(owner,organizationId,localId,organizationName):'<p class="org-access-empty">Владелец появится здесь после входа и синхронизации организации.</p>')+'</section>';
 const teamMembers=members.filter(member=>member.role!=='owner');
 const memberRows=teamMembers.map(member=>memberAccessMarkup(member,organizationId,localId,organizationName)).join('');
 const pending=invites.filter(invite=>invite.status==='pending').map(invite=>'<article class="org-access-invite"><div><strong>'+e(invite.recipient_name||invite.email)+'</strong><small>'+e(invite.email)+' · '+e(invite.job_title||'Команда организации')+' · доступных разделов: '+accessSummary(invite.access).length+' · действует до '+e(formatDate(invite.expires_at))+'</small></div><span class="org-access-pending">Ожидает принятия</span>'+b('org-invite-revoke','Отозвать','data-invite-id="'+e(invite.id)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle')+'</article>').join('');
  const auditRows=audit.map(auditMarkup).join('');
  const auditSection='<section class="org-access-section org-access-audit"><header><div><h3>Журнал изменений</h3><p>Последние действия с участниками и приглашениями</p></div></header>'+(auditRows||'<p class="org-access-empty">Изменений пока нет.</p>')+'</section>';
  const html='<div class="org-access-layout"><div><div class="org-access-callout"><strong>Центральное управление доступом</strong><p>'+(isPlatformAdmin?'Вы вошли как главный администратор. Можно назначать доступы по всем организациям и создавать приглашения от имени директора.':'Клиенты и команда получают доступ разными способами. Права меняет владелец организации.')+'</p></div><section class="org-access-section org-access-client-panel"><header><div><h3>Клиенты и гости</h3><p>Гостю выдаётся персональная ссылка и код. Выберите проект или всю организацию, срок и доступные разделы.</p></div>'+b('org-invite-client-open','＋ Пригласить клиента или гостя',organizationData({orgId:organizationId,localId,organizationName}),'primary')+'</header></section>'+ownerSection+'<section class="org-access-section"><header><div><h3>Команда и участники</h3><p>'+teamMembers.length+' '+(teamMembers.length===1?'участник':'участников')+' · SMM, генеральный директор, исполнители и люди, причастные к проекту</p></div>'+b('org-invite-new','＋ Добавить участника',organizationData({orgId:organizationId,localId,organizationName})+' data-platform-admin="'+(isPlatformAdmin?'1':'0')+'','primary')+'</header>'+(memberRows||empty('Команда пока не добавлена','Добавьте SMM, генерального директора, исполнителя или участника проекта.'))+(pending?'<div class="org-access-pending-list"><h4>Ожидают принятия</h4>'+pending+'</div>':'')+'</section>'+auditSection+'</div><aside class="org-access-right"><h3>Права команды</h3><ul>'+accessItems.map(([,label])=>'<li>'+e(label)+'</li>').join('')+'</ul><hr><p>Участник видит только эту организацию и отмеченные разделы.</p><p>Доступ можно изменить или отозвать в любой момент.</p></aside></div>';
 const data=organizationData({orgId:organizationId,localId,organizationName});
 openDialog('Участники и доступ · '+organizationName,
  html,null,true);
}

function organizationData({orgId,localId,organizationName}){
 return 'data-org-id="'+e(orgId)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"';
}

async function openClientAccess(dataset){
 let directory;
 try{directory=await invitationDirectory(dataset.orgId)}
 catch(error){
  if(error.code==='PGRST202'){
   openDialog('Доступ по одноразовой ссылке','<p>Сначала подключите облачную базу приглашений.</p>',null);
   return;
  }
  throw error;
 }
 const data=organizationData(dataset);
 const labels={open:'Ожидает входа',accepted:'Принято',revoked:'Отозвано',expired:'Срок истёк'};
 const isActive=invite=>['open','accepted'].includes(invite.status);
 const renderInvitation=invite=>{
  const permissions=accessSummary(Object.fromEntries(invite.permissions.map(key=>[key,true]))).join(', ');
  const actions=data+' data-invite-id="'+e(invite.id)+'" data-permissions="'+e(JSON.stringify(invite.permissions))+'"';
  const active=isActive(invite);
 const details=[invite.scope==='organization'?'Вся организация':invite.project||'Проект недоступен',labels[invite.status],invite.with_code?'С кодом':'',invite.status==='accepted'&&invite.access_expires_at?'Доступ до '+formatDate(invite.access_expires_at):invite.status==='accepted'&&!invite.access_expires_at?'Постоянный доступ':invite.status==='open'?'Доступ '+durationLabel(invite.access_days??30):'',active?permissions:''];
  return '<article class="org-access-invite"><div><strong>'+e(invite.label||'Представитель')+'</strong>'+
   '<small>'+e(details.filter(Boolean).join(' · '))+'</small></div>'+
   (active?b('org-invite-client-update','Изменить права',actions)+b('org-invite-client-revoke','Отозвать',actions):'')+
   (active&&isClientInvitationPreview()?b('org-invite-client-demo-client','Кабинет клиента',actions):'')+
   '</article>';
 };
 const rows=directory.invitations.filter(isActive).map(renderInvitation).join('');
 const history=directory.invitations.filter(invite=>!isActive(invite));
 openDialog('Клиентский доступ · '+dataset.organizationName,
  (isClientInvitationPreview()?'<p class="small-note">Предпросмотр · ссылки и данные демонстрационные</p>':'')+
  '<div class="org-access-callout"><p>Постоянная ссылка предназначена для входа в личный кабинет клиента: после перехода клиент увидит только разрешённый проект или организацию и выбранные разделы. При каждом новом входе клиент вводит персональный код. Доступ можно отозвать в любой момент.</p></div>'+
  '<section class="org-access-section"><header><h3>Активный доступ и приглашения</h3>'+
  (directory.projects.length?b('org-invite-client-new','＋ Создать ссылку',data,'primary'):'')+'</header>'+
  (directory.projects.length?'':'<p class="org-access-empty">Создайте активный проект и синхронизируйте организацию с облаком.</p>')+
  (rows||'<p class="org-access-empty">Нет активного доступа и приглашений.</p>')+'</section>'+
  (history.length?'<details class="org-access-section"><summary>История приглашений ('+history.length+')</summary>'+
   history.map(renderInvitation).join('')+'</details>':'')+
  (isClientInvitationPreview()?'':b('org-access','К участникам',data)),null,true);
}

function permissionModal(title,jobTitle,access,onSave){
 openDialog(title,field('jobTitle','Должность или роль',jobTitle||'','text',null,false)+accessForm(access),async data=>onSave(String(data.jobTitle||'').trim(),readAccess(data)));
 bindAccessToggleFeedback();
}

export async function handleOrganizationAccessAction(action,dataset={}){
 if(action==='org-invite-client-open'){await openClientAccess(dataset);return true;}
 if(action==='org-invite-client-demo-client'&&isClientInvitationPreview()){
  const directory=invitationDirectory(dataset.orgId);
  const invite=directory.invitations.find(item=>item.id===dataset.inviteId);
  if(invite)showDemoClient(dataset,invite);
  return true;
 }
 if(action==='org-invite-client-new'){
  const {projects}=await invitationDirectory(dataset.orgId);
  if(!projects.length){await openClientAccess(dataset);return true;}
  const projectOptions=[['','Выберите проект'],...projects.map(project=>[project.id,project.name])];
  openDialog('Персональное приглашение клиента',
   field('label','Имя клиента или название компании','','text',null,true)+
   field('scope','Куда дать доступ','project','text',[['project','Один проект'],['organization','Вся организация']],true)+
   '<p class="small-note" data-client-scope-note>Клиент увидит выбранный проект.</p><div data-client-project-field>'+field('project','Проект','','text',projectOptions,true)+'</div>'+accessForm(safeAccess({}))+
   field('accessDays','Срок доступа','0','text',[['0','Постоянный доступ']],true)+
   '<div class="org-access-callout"><strong>Персональный код обязателен</strong><p>Ссылка будет работать постоянно, но при каждом новом входе клиент введёт код, который вы передадите отдельно.</p></div>',async form=>{
    const permissions=Object.entries(readAccess(form)).filter(([,enabled])=>enabled).map(([key])=>key);
    const clientName=String(form.label||'').trim();
    if(!clientName)throw Error('Укажите имя клиента или название компании.');
    if(!permissions.length)throw Error('Включите хотя бы один раздел.');
    const accessDays=Number(form.accessDays??0);
    if(![0,1,7,30,90,365].includes(accessDays))throw Error('Выберите срок доступа.');
    const withCode=true,scope=form.scope==='organization'?'organization':'project';
    const demoMode=isClientInvitationPreview();
    let demoEntry;
    let created;
    if(demoMode){
     const project=projects.find(item=>item.id===form.project);
     if(scope==='project'&&!project)throw Error('Выберите проект.');
     created={token:crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-',''),code:withCode?'A1B2C3D4E5F6A7B8':null};
     demoEntry={id:created.token,label:clientName,project:scope==='organization'?'Вся организация':project.name,scope,permissions,with_code:withCode,access_days:accessDays,status:'open'};
     invitationDirectory(dataset.orgId).invitations.unshift(demoEntry);
    }else{
     created=await createClientInvitation(dataset.orgId,scope==='project'?form.project:null,clientName,permissions,withCode,accessDays,scope);
    }
    const url=new URL('./client-access.html',location.href);
    url.hash='invite='+encodeURIComponent(created.token);
    const code=created.code?.match(/.{1,4}/g).join('-');
    const selectedProject=projects.find(item=>item.id===form.project);
    const destination=scope==='organization'?'рабочее пространство организации «'+dataset.organizationName+'»':'проект «'+(selectedProject?.name||'выбранный проект')+'»';
    const inviteMessage=['Здравствуйте, '+clientName+'!','',
      'Для вас открыт персональный доступ в TARUSOV Planner.',
      'Вы сможете открыть '+destination+' и доступные материалы проекта.', '',
      'Ссылка для входа:',url.href,'',
      'Персональный код: '+(code||'будет передан отдельно'),'','',
      'Как войти:',
      '1. Откройте ссылку.',
      '2. Введите персональный код.',
      '3. Откройте личный кабинет TARUSOV Planner.', '',
      'Ссылка постоянная. Доступ можно закрыть по запросу.', '',
      'С уважением, TARUSOV Planner'].join('\n');
    setTimeout(()=>{
     openDialog('Личная ссылка готова',
        (demoMode?'<p class="small-note">Это демонстрация. В опубликованной версии ссылка открывает клиентский кабинет.</p><p>Доступ: '+durationLabel(accessDays)+'. Для входа нужен персональный код.</p>'+
       b('org-invite-client-demo-client','Посмотреть как клиент',organizationData(dataset)+' data-invite-id="'+e(demoEntry.id)+'"','primary'):
       field('inviteLink','Постоянная ссылка для клиента',url.href)+
        '<p class="small-note">Ссылка не сгорает. При каждом новом входе клиент вводит персональный код. Доступ можно отозвать в любой момент.</p>'+
       '<button type="button" class="primary" id="copy-client-invite">Копировать ссылку</button>')+
      (code?field('inviteCode','Код приглашения',code)+'<p class="small-note">Скопируйте код сейчас и передайте его отдельно от ссылки. Позже код нельзя будет посмотреть.</p>'+
      '<button type="button" id="copy-client-code">Копировать код</button>':'')+
      field('inviteMessage','Готовое персональное приглашение',inviteMessage,'textarea')+
       '<button type="button" class="primary" id="copy-client-message">Скопировать приглашение</button>'+
      b('org-invite-client-open','К приглашениям',organizationData(dataset)),null);
     const linkInput=document.querySelector('#modal [name=inviteLink]');
     if(linkInput)linkInput.readOnly=true;
     const messageInput=document.querySelector('#modal [name=inviteMessage]');
     if(messageInput)messageInput.readOnly=true;
     document.querySelector('#copy-client-invite')?.addEventListener('click',()=>copyText(url.href));
     document.querySelector('#copy-client-message')?.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(inviteMessage);toast('Сообщение скопировано')}
      catch{messageInput?.focus();messageInput?.select();toast('Текст выделен — скопируйте его')}
     });
     if(code){
      const input=document.querySelector('#modal [name=inviteCode]');
      input.readOnly=true;
      document.querySelector('#copy-client-code').addEventListener('click',async()=>{
       try{await navigator.clipboard.writeText(code);toast('Код скопирован')}
       catch{input.focus();input.select()}
      });
     }
    },0);
   });
  document.querySelector('#modal [type=submit]').textContent='Сформировать приглашение';
  const scopeSelect=document.querySelector('#modal [name=scope]'),projectField=document.querySelector('#modal [data-client-project-field]'),scopeNote=document.querySelector('#modal [data-client-scope-note]');
  const updateScope=()=>{const organization=scopeSelect?.value==='organization';if(projectField){projectField.hidden=organization;const projectSelect=projectField.querySelector('select');if(projectSelect){projectSelect.required=!organization;if(organization)projectSelect.value='';}}if(scopeNote)scopeNote.textContent=organization?'Клиент увидит все текущие активные проекты организации и проекты, добавленные позже.':'Клиент увидит только выбранный проект.';};
  scopeSelect?.addEventListener('change',updateScope);updateScope();
  bindAccessToggleFeedback();
  return true;
 }
 if(action==='org-invite-client-update'){
  const access=Object.fromEntries(JSON.parse(dataset.permissions).map(key=>[key,true]));
  openDialog('Изменить права клиента',accessForm(safeAccess(access)),async form=>{
   const permissions=Object.entries(readAccess(form)).filter(([,enabled])=>enabled).map(([key])=>key);
    const recipientName=String(form.recipientName||'').trim();
    if(!recipientName)throw Error('Укажите имя получателя.');
   if(!permissions.length)throw Error('Выберите раздел или отзовите доступ.');
   if(isClientInvitationPreview()){
    const invite=invitationDirectory(dataset.orgId).invitations.find(item=>item.id===dataset.inviteId);
    if(invite)invite.permissions=permissions;
   }else await updateClientInvitation(dataset.orgId,dataset.inviteId,permissions);
   toast('Права сохранены');
   setTimeout(()=>openClientAccess(dataset).catch(error=>toast(error.message)),0);
  });
  bindAccessToggleFeedback();
  return true;
 }
 if(action==='org-invite-client-revoke'){
  openDialog('Отозвать доступ','<p>Ссылка и выданный по ней доступ перестанут действовать.</p>',
   async()=>{
    if(isClientInvitationPreview()){
     const invite=invitationDirectory(dataset.orgId).invitations.find(item=>item.id===dataset.inviteId);
     if(invite)invite.status='revoked';
    }else await revokeClientInvitation(dataset.orgId,dataset.inviteId);
    toast('Доступ отозван');
    setTimeout(()=>openClientAccess(dataset).catch(error=>toast(error.message)),0);
   });
  document.querySelector('#modal [type=submit]').textContent='Отозвать';
  return true;
 }
 if(action==='org-invite-new'){
  document.querySelector('#modal')?.close();
  const directory=dataset.platformAdmin==='1'?await loadOrganizationAccessDirectory(dataset.orgId):null;
  const directors=(directory?.members||[]).filter(member=>member.role==='director');
  const actingField=dataset.platformAdmin==='1'?field('actingAs','Пригласить от имени директора','', 'select',[['','Без указания директора'],...directors.map(member=>[member.user_id,member.display_name||member.email||'Директор'])],false):'';
  openDialog('Пригласить участника организации',field('recipientName','Имя получателя','','text',null,true)+field('email','Email для приглашения','','email',null,true)+field('memberType','Категория','smm','select',[['smm','SMM-команда'],['director','Генеральный директор'],['contractor','Исполнитель'],['participant','Участник проекта']],true)+field('jobTitle','Должность или специализация','','text',null,false)+actingField+'<p class="small-note">Права подставляются по категории, но их можно изменить перед отправкой.</p>'+accessForm(teamAccessPresets.smm),async data=>{
   const access=readAccess(data);
   const recipientName=String(data.recipientName||'').trim();
   if(!recipientName)throw Error('Укажите имя получателя.');
   if(!accessSummary(access).length)throw Error('Включите хотя бы один раздел.');
   const categoryTitles={smm:'Сотрудник · SMM',director:'Генеральный директор',contractor:'Исполнитель',participant:'Участник проекта'};
   const jobTitle=[categoryTitles[data.memberType]||categoryTitles.participant,String(data.jobTitle||'').trim()].filter(Boolean).join(' · ');
   let created;
   try{
    created=dataset.platformAdmin==='1'?await createOrganizationInvitationAsAdmin(dataset.orgId,data.email,jobTitle,access,recipientName,data.actingAs||null):await createOrganizationInvitation(dataset.orgId,data.email,jobTitle,access,recipientName);
   }catch(error){
    if(error.originalMessage==='INVITATION_EXISTS'||error.message==='INVITATION_EXISTS')throw Error('Для этого email уже есть действующее приглашение. Отзовите его в списке, если нужно создать новую ссылку.');
    if(error.originalMessage==='ALREADY_MEMBER'||error.message==='ALREADY_MEMBER')throw Error('У этого аккаунта уже есть доступ. Измените его в списке участников.');
    throw error;
   }
   const link=new URL('./invite.html?token='+encodeURIComponent(created.token),location.href).href;
   setTimeout(()=>openInviteCreated(created,link,recipientName),0);
  });
  document.querySelector('#modal [type=submit]').textContent='Сформировать приглашение';
  const categorySelect=document.querySelector('#modal [name=memberType]');
  categorySelect?.addEventListener('change',()=>applyTeamAccessPreset(categorySelect.value));
  applyTeamAccessPreset(categorySelect?.value||'smm');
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
   openDialog('Отозвать приглашение','<p>Ссылка перестанет действовать, и получатель не сможет принять приглашение. Продолжить?</p>',async()=>{await revokeOrganizationInvitation(dataset.inviteId);toast('Приглашение отозвано');await openOrganizationAccess(dataset.localId,dataset.organizationName)});
   document.querySelector('#modal button[type=submit]').textContent='Отозвать приглашение';return true;
 }
 if(action==='org-member-remove'){
  openDialog('Убрать доступ к организации','<p>Участник больше не сможет открыть отмеченные разделы организации «'+e(dataset.organizationName)+'». Его личный аккаунт сохранится.</p>',async()=>{await revokeOrganizationMember(dataset.orgId,dataset.userId);toast('Доступ отключён');setTimeout(()=>openOrganizationAccess(dataset.localId,dataset.organizationName),0)});
  document.querySelector('#modal button[type=submit]').textContent='Убрать доступ';return true;
 }
 return false;
}

function openInviteCreated(invite,link,recipientName=''){
 const subject='Приглашение в TARUSOV Planner — '+invite.organization_name;
 const message=[
  'Здравствуйте, '+(recipientName||'коллега')+'!',
  'Приглашаю вас в личный кабинет организации «'+invite.organization_name+'» в TARUSOV Planner.',
  'Войдите или создайте аккаунт с адресом '+invite.email+'.',
  'Доступные разделы: '+accessSummary(invite.access).join(', ')+'.',
  'Открыть приглашение: '+link,
  'Ссылка действует 7 дней.',
 ].join('\r\n\r\n');
 const mailto='mailto:'+encodeURIComponent(invite.email).replace('%40','@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message);
 openDialog('Приглашение готово',
  '<div class="org-access-callout"><strong>Получатель: '+e(recipientName||invite.email)+'</strong><p>'+e(invite.email)+' · доступ: '+e(accessSummary(invite.access).join(', '))+'. Ссылка действует 7 дней.</p></div>'+
  field('inviteLink','Личная ссылка',link)+
  '<p class="small-note">Откройте готовое письмо в своей почте и отправьте его. Для мессенджера можно скопировать текст приглашения или только ссылку.</p>'+
  '<div class="cloud-actions">'+
  '<a class="file-label" href="'+e(mailto)+'">Открыть готовое письмо</a>'+
  '<button type="button" id="copy-org-message">Копировать текст</button>'+
  '<button type="button" id="copy-org-invite">Копировать ссылку</button></div>'+
  '<label class="field" id="org-message-fallback" hidden><span>Текст приглашения</span><textarea readonly>'+e(message)+'</textarea></label>',null,true);
 const input=document.querySelector('#modal [name=inviteLink]');if(input)input.readOnly=true;
 document.querySelector('#copy-org-invite')?.addEventListener('click',()=>copyText(link));
 document.querySelector('#copy-org-message')?.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(message);toast('Текст приглашения скопирован')}
  catch{const fallback=document.querySelector('#org-message-fallback');fallback.hidden=false;const textarea=fallback.querySelector('textarea');textarea.focus();textarea.select()}
 });
}

function bindAccessToggleFeedback(){
 const root=document.querySelector('#modal');
 root?.querySelectorAll('.org-access-choice input').forEach(input=>input.addEventListener('change',()=>{const state=input.closest('.org-access-choice')?.querySelector('.org-access-state');if(state)state.textContent=input.checked?'Включено':'Выключено'}));
}

function copyText(value){if(navigator.clipboard?.writeText){navigator.clipboard.writeText(value).then(()=>toast('Ссылка скопирована')).catch(()=>fallbackCopy(value));return;}fallbackCopy(value)}
function fallbackCopy(value){const input=document.querySelector('#modal [name=inviteLink]');if(input){input.value=value;input.select();toast('Выделите ссылку и скопируйте её');return;}toast('Не удалось скопировать ссылку')}


