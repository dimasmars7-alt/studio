import {escape as e,field,openDialog,toast,button as b,empty} from './ui.js?v=20261127-time4';
import {cloudStatus,cloudOrganizationIdFor} from './cloud-sync.js?v=20261130-members1';
import {listOrganizationMembers,listOrganizationInvitations,createOrganizationInvitation,revokeOrganizationInvitation,revokeOrganizationMember} from './cloud-client.js?v=20261130-members1';

const roleLabel={owner:'Владелец',photographer:'Фотограф',director:'Руководитель',observer:'Наблюдатель'};
const formatDate=value=>value?new Date(value).toLocaleDateString('ru-RU',{day:'numeric',month:'long'}):'';

export async function openOrganizationAccess(localId,organizationName){
 const cloud=cloudStatus();
 if(!cloud.signedIn){
  openDialog('Участники и доступ','<div class="org-access-callout"><strong>Подключите облачный кабинет</strong><p>Приглашение создаётся для облачной организации. После входа руководитель сможет принять его в личном кабинете.</p></div>'+b('cloud-login','Войти в аккаунт','','primary')+' '+b('cloud-register','Создать аккаунт'),null,true);return;
 }
 const organizationId=cloudOrganizationIdFor(localId);
 if(!organizationId){
  openDialog('Участники и доступ','<div class="org-access-callout"><strong>Сначала перенесите организацию в облако</strong><p>Сейчас «'+e(organizationName)+'» хранится только на этом устройстве. После переноса можно будет создать личное приглашение и ограничить доступ одной организацией.</p></div>'+b('cloud-transfer','Перенести данные в облако','','primary'),null,true);return;
 }
 try{
  const [members,invites]=await Promise.all([listOrganizationMembers(organizationId),listOrganizationInvitations(organizationId)]);
  const self=members.find(member=>member.user_id===cloud.user?.id);
  if(self?.role!=='owner'){
   openDialog('Участники и доступ','<div class="org-access-callout"><strong>Управляет владелец организации</strong><p>Просматривать данные организации можно согласно своей роли. Приглашать участников и менять их права может только владелец.</p></div>',null,true);return;
  }
  showAccessDialog(localId,organizationName,organizationId,members,invites);
 }catch(error){openDialog('Участники и доступ','<div class="org-access-callout"><strong>Не удалось загрузить участников</strong><p>'+e(error.message)+'</p><p>Проверьте, применена ли миграция управления приглашениями к облачной базе.</p></div>',null,true);}
}

function showAccessDialog(localId,organizationName,organizationId,members,invites){
 const memberRows=members.map(member=>'<article class="org-access-member"><span class="org-access-avatar">'+e((member.email||'У').slice(0,1).toUpperCase())+'</span><div class="org-access-person"><strong>'+e(member.email||'Участник')+'</strong><small>'+e(roleLabel[member.role]||member.role)+'</small></div><span class="org-access-pill">'+(member.role==='owner'?'Полный доступ':member.role==='director'?'Просмотр и согласование':'Участник')+'</span>'+(member.role==='director'?b('org-member-remove','Убрать доступ','data-user-id="'+e(member.user_id)+'" data-org-id="'+e(organizationId)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle'):'')+'</article>').join('');
 const pending=invites.filter(invite=>invite.status==='pending').map(invite=>'<article class="org-access-invite"><div><strong>'+e(invite.email)+'</strong><small>Руководитель · действует до '+e(formatDate(invite.expires_at))+'</small></div><span class="org-access-pending">Ожидает принятия</span>'+b('org-invite-revoke','Отозвать','data-invite-id="'+e(invite.id)+'" data-local-id="'+e(localId)+'" data-organization-name="'+e(organizationName)+'"','subtle')+'</article>').join('');
 const html='<div class="org-access-layout"><div><div class="org-access-callout"><strong>Доступ только к этой организации</strong><p>По приглашению доступна только эта организация. Центр управления владельца закрыт.</p></div><section class="org-access-section"><header><div><h3>Участники</h3><p>'+members.length+' '+(members.length===1?'человек':'участника')+' с доступом к организации</p></div>'+b('org-invite-new','＋ Пригласить','data-org-id="'+e(organizationId)+'"','primary')+'</header>'+(memberRows||empty('Участников пока нет'))+'</section><section class="org-access-section"><header><div><h3>Приглашения</h3><p>Ссылка действует 7 дней и подходит только для указанного email.</p></div></header>'+(pending||'<p class="org-access-empty">Ожидающих приглашений нет.</p>')+'</section></div><aside class="org-access-right"><h3>Права руководителя</h3><ul><li>Просмотр проектов и контент-плана</li><li>Комментарии и согласование публикаций</li></ul><hr><p>Без доступа к другим организациям работодателя и Центру управления.</p><p>Нельзя менять участников и настройки организации.</p></aside></div>';
 openDialog('Участники и доступ · '+organizationName,html,null,true);
}

export async function handleOrganizationAccessAction(action,dataset={}){
 if(action==='org-invite-new'){
  const dialog=document.querySelector('#modal');if(dialog?.open)dialog.close();
  const orgId=dataset.orgId;
  openDialog('Пригласить руководителя',field('email','Email руководителя','','email',null,true)+'<p class="small-note">Он войдёт или создаст личный аккаунт на этот email. Приглашение действует 7 дней.</p>',async data=>{
   const created=await createOrganizationInvitation(orgId,data.email);
   const link=new URL('./invite.html?token='+encodeURIComponent(created.token),location.href).href;
   setTimeout(()=>openInviteCreated(created,link),0);
  });
  return true;
 }
 if(action==='org-invite-revoke'){
  await revokeOrganizationInvitation(dataset.inviteId);toast('Приглашение отозвано');await openOrganizationAccess(dataset.localId,dataset.organizationName);return true;
 }
 if(action==='org-member-remove'){
  openDialog('Убрать доступ к организации','<p>Руководитель больше не сможет открыть проекты и материалы «'+e(dataset.organizationName)+'». Его аккаунт при этом не удалится.</p>',async()=>{await revokeOrganizationMember(dataset.orgId,dataset.userId);toast('Доступ отключён');setTimeout(()=>openOrganizationAccess(dataset.localId,dataset.organizationName),0)});
  document.querySelector('#modal button[type=submit]').textContent='Убрать доступ';return true;
 }
 return false;
}

function openInviteCreated(invite,link){
 openDialog('Приглашение готово','<div class="org-access-callout"><strong>Ссылка создана для '+e(invite.email)+'</strong><p>Отправьте её руководителю. Он должен войти или зарегистрироваться именно с этим email.</p></div>'+field('inviteLink','Личная ссылка',link)+'<p class="small-note">Ссылка даёт доступ только к этой организации и перестанет работать через 7 дней.</p><button type="button" id="copy-org-invite" class="primary">Копировать ссылку</button>',null,true);
 const input=document.querySelector('#modal [name=inviteLink]');if(input)input.readOnly=true;
 document.querySelector('#copy-org-invite')?.addEventListener('click',()=>copyText(link));
}

function copyText(value){if(navigator.clipboard?.writeText){navigator.clipboard.writeText(value).then(()=>toast('Ссылка скопирована')).catch(()=>fallbackCopy(value));return;}fallbackCopy(value)}
function fallbackCopy(value){const input=document.querySelector('#modal [name=inviteLink]');if(input){input.value=value;input.select();toast('Выделите ссылку и скопируйте её');return;}toast('Не удалось скопировать ссылку')}
