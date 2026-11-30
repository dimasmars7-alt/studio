import {escape as e,field,openDialog,toast,button as b,empty} from './ui.js?v=20261127-time4';
import {cloudStatus,cloudOrganizationIdFor} from './cloud-sync.js?v=20261130-settings1';
import {listOrganizationMembers,listOrganizationInvitations,createOrganizationInvitation,revokeOrganizationInvitation,revokeOrganizationMember,updateOrganizationMemberAccess} from './cloud-client.js?v=20261130-access2';

const accessItems=[['projects','Проекты','Карточки проектов и этапы работ'],['shoots','Съёмки и расписание','Даты, подготовка и ход съёмок'],['content','Контент-план','Темы, сценарии и материалы'],['publications','Публикации','План публикаций и статус выхода'],['comments','Комментарии и согласование','Обсуждение материалов и решения по согласованию']];
const defaultAccess=()=>Object.fromEntries(accessItems.map(([key])=>[key,true]));
const roleLabel={owner:'Владелец',photographer:'Команда продакшена',director:'Представитель организации',observer:'Наблюдатель'};
const formatDate=value=>value?new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):'';
const safeAccess=value=>Object.fromEntries(accessItems.map(([key])=>[key,value?.[key]===true]));
const accessForm=(value=defaultAccess())=>'<fieldset class="org-access-choices"><legend>Что будет доступно</legend><p>Нажмите на разделы, которые участник сможет открыть.</p>'+accessItems.map(([key,label,description])=>'<label class="org-access-choice"><input type="checkbox" name="access_'+key+'"'+(value[key]?' checked':'')+'><span class="org-access-check" aria-hidden="true">✓</span><span><strong>'+label+'</strong><small>'+description+'</small></span><span class="org-access-state">'+(value[key]?'Включено':'Выключено')+'</span></label>').join('')+'</fieldset>';
const readAccess=data=>Object.fromEntries(accessItems.map(([key])=>[key,data['access_'+key]===true||data['access_'+key]==='on']));
const accessSummary=value=>accessItems.filter(([key])=>value?.[key]===true).map(([,label])=>label);

export async function openOrganizationAccess(localId,organizationName){
 const cloud=cloudStatus();
 if(!cloud.signedIn){
  openDialog('Доступ к организации · '+organizationName,
   '<div class="org-access-callout"><strong>Войдите как владелец</strong><p>Используйте свой email. Когда организация будет в облаке, здесь появится кнопка «Пригласить клиента». Клиент создаст свой аккаунт по личной ссылке.</p></div>'+
   b('cloud-login','Войти в свой аккаунт','','primary')+' '+b('cloud-register','Создать аккаунт владельца'),null,true);
  return;
 }
 const organizationId=cloudOrganizationIdFor(localId);
 if(!organizationId){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Сначала перенесите организацию в облако</strong><p>«'+e(organizationName)+'» пока сохранена только на этом устройстве. После переноса можно будет приглашать представителей и выбирать доступные им разделы.</p></div>'+b('cloud-transfer','Перенести данные в облако','','primary'),null,true);return;}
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
 const html='<div class="org-access-layout"><div><div class="org-access-callout"><strong>Участник видит только эту организацию</strong><p>Для каждого человека можно отдельно включить нужные разделы. Выключенные разделы не попадут в его облачный просмотр.</p></div><section class="org-access-section"><header><div><h3>Участники</h3><p>'+members.length+' '+(members.length===1?'человек':'участника')+' с доступом к организации</p></div>'+b('org-invite-new','＋ Пригласить клиента','data-org-id="'+e(organizationId)+'"','primary')+'</header>'+(memberRows||empty('Участников пока нет'))+'</section><section class="org-access-section"><header><div><h3>Приглашения</h3><p>Каждое приглашение привязано к email и действует 7 дней.</p></div></header>'+(pending||'<p class="org-access-empty">Ожидающих приглашений нет.</p>')+'</section></div><aside class="org-access-right"><h3>Доступ по разделам</h3><ul>'+accessItems.map(([,label])=>'<li>'+e(label)+'</li>').join('')+'</ul><hr><p>Представитель не увидит другие организации и Центр управления.</p><p>Изменить права и состав участников может владелец.</p></aside></div>';
 openDialog('Участники и доступ · '+organizationName,html,null,true);
}

function permissionModal(title,jobTitle,access,onSave){
 openDialog(title,field('jobTitle','Должность или роль',jobTitle||'','text',null,false)+accessForm(access),async data=>onSave(String(data.jobTitle||'').trim(),readAccess(data)));
 bindAccessToggleFeedback();
}

export async function handleOrganizationAccessAction(action,dataset={}){
 if(action==='org-invite-new'){
  document.querySelector('#modal')?.close();
  openDialog('Пригласить клиента',field('email','Email участника','','email',null,true)+field('jobTitle','Должность или роль','','text',null,false)+'<p class="small-note">Например: генеральный директор, SMM, маркетолог или сотрудник.</p>'+accessForm(),async data=>{
   const access=readAccess(data);
   if(!accessSummary(access).length)throw Error('Включите хотя бы один раздел.');
   let created;
   try{
    created=await createOrganizationInvitation(dataset.orgId,data.email,String(data.jobTitle||'').trim(),access);
   }catch(error){
    if(error.message==='INVITATION_EXISTS')throw Error('Для этого email уже есть действующее приглашение. Отзовите его в списке, если нужно создать новую ссылку.');
    if(error.message==='ALREADY_MEMBER')throw Error('У этого аккаунта уже есть доступ. Измените его в списке участников.');
    throw error;
   }
   const link=new URL('./invite.html?token='+encodeURIComponent(created.token),location.href).href;
   setTimeout(()=>openInviteCreated(created,link),0);
  });
  document.querySelector('#modal [type=submit]').textContent='Создать приглашение';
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
 const subject='Приглашение в TARUSOV Planner — '+invite.organization_name;
 const message=[
  'Здравствуйте!',
  'Приглашаю вас в личный кабинет организации «'+invite.organization_name+'» в TARUSOV Planner.',
  'Войдите или создайте аккаунт с адресом '+invite.email+'.',
  'Доступные разделы: '+accessSummary(invite.access).join(', ')+'.',
  'Открыть приглашение: '+link,
  'Ссылка действует 7 дней.',
 ].join('\r\n\r\n');
 const mailto='mailto:'+encodeURIComponent(invite.email).replace('%40','@')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message);
 openDialog('Приглашение готово',
  '<div class="org-access-callout"><strong>Получатель: '+e(invite.email)+'</strong><p>Доступ: '+e(accessSummary(invite.access).join(', '))+'. Ссылка действует 7 дней.</p></div>'+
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
