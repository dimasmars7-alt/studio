import {nextProjectColor,validColor,brandColor} from './project-colors.js?v=20261012-cloud1';
import {defaults,uid,dateKey,normalize,removeEntity,diagnose,repair} from './model.js?v=20261130-settings1';
import {validDate,plannerState} from './planner-model.js?v=20261129-catalog1';
import {openStore,persist,backupState,onStoreUpdate} from './storage.js?v=20261130-orgflow1';
import {markLocalSaved} from './storage-status.js';
import {escape as e,field,timeField,openDialog,toast,safeUrl,button as b,empty} from './ui.js?v=20261127-time4';
import * as views from './views.js?v=20261222-projects-refresh1';
import {icon} from './icons.js?v=20261012-cloud1';
import {templates} from './planning.js?v=20261127-time2';
import {cloudInitialize,queueCloudSync,hydrateCloudImages,resolveCloudMediaUrl,cloudStatus,restoreCloudState,hydrateCloudFirst,saveOrganizationPortalSettings,loadControlOverviewData,loadOrganizationActivity,cloudOrganizationIdFor} from './cloud-sync.js?v=20261207-empty-sync4';
import {handleCloudAction,openPasswordRecoveryDialog} from './cloud-ui.js?v=20261222-sync-status1';
import {openOrganizationAccess,handleOrganizationAccessAction,isClientInvitationPreview} from './organization-access.js?v=20261204-sync-recovery2';
import {removeMilenaDemo} from './milena-project.js?v=20261130-projectflow2';
import {organizationDefaultsForm,projectDefaultsForm,projectDefaults,readOrganizationDefaults,readProjectDefaults} from './organization-defaults.js?v=20261206-org-accordion2';
import {errorMessage} from './error-messages.js';
import {startImageOptimization,compressedImage} from './image-optimization.js';
import {getErrorLog,clearErrorLog} from './error-log.js';
const RELEASE_NOTICE_VERSION='2.0.22';
const RELEASE_NOTICE_KEY='tarusov-planner-seen-release';
const RELEASE_NOTICE_ITEMS=['В настройках проекта уменьшены кнопки и списки. Выбор значка собран в один список.'];
function seenReleaseVersion(){try{return localStorage.getItem(RELEASE_NOTICE_KEY)||''}catch{return ''}}
function releaseNotesMarkup(){return '<p class="small-note">Версия '+e(RELEASE_NOTICE_VERSION)+'</p><ul class="release-note-list">'+RELEASE_NOTICE_ITEMS.map(item=>'<li>'+e(item)+'</li>').join('')+'</ul>'}
function openReleaseNotes(){
 const dialog=$('#modal');if(dialog?.open)return;
 openDialog('Что нового', releaseNotesMarkup()+'<p class="small-note">Это список изменений только версии '+e(RELEASE_NOTICE_VERSION)+'. Посмотреть его снова можно в «Настройки» → «Общие».</p><div class="dialog-actions">'+b('release-accept','Хорошо','','primary')+'</div>');
 dialog.addEventListener('close',()=>{try{localStorage.setItem(RELEASE_NOTICE_KEY,RELEASE_NOTICE_VERSION)}catch{}},{once:true});
}
function openUpdateReady(){
 const dialog=$('#modal');if(dialog?.open)return;
 openDialog('Обновление Planner готово', releaseNotesMarkup()+'<p class="small-note">Обновление загружено. Перезапустите Planner, чтобы открыть новую версию.</p><div class="dialog-actions">'+b('release-reload','Принять обновление и перезапустить','','primary')+'</div>');
}
let state,busy=false;
startImageOptimization();
if(typeof addEventListener==='function'){
 addEventListener('offline',()=>toast('Нет интернета. Данные сохраняются на устройстве и синхронизируются после восстановления связи.'));
 addEventListener('online',()=>toast('Соединение восстановлено. Проверяю синхронизацию…'));
}
let shellKey='';
const initialHash=location.hash.slice(1),ui={section:initialHash==='account-organizations'?'account':initialHash==='control'?'control':views.sections.some(x=>x[0]===initialHash)?initialHash:'home',accountTab:initialHash==='account-organizations'?'organizations':'overview',controlTab:'overview',controlAccountsView:'organizations',controlOverviewData:null,date:dateKey(),calMode:'month',calFilter:'all',orgId:'',projId:'',archive:false,taskFilter:'all',query:'',portCat:'',gearCat:'',gearStatus:'',gearProject:'',gearView:'cards'};
if(ui.section==='account'&&isClientInvitationPreview())ui.accountTab='organizations';
const $=s=>document.querySelector(s);
const sectionStyles={account:['./src/account-overview.css?v=20261206-security2','./src/organization-access.css?v=20261206-project-actions1'],settings:['./src/settings-recovery.css?v=20261206-settings-recovery1','./src/settings-polish.css?v=20261206-settings-polish1']};
const loadedSectionStyles=new Set();
function ensureSectionStyles(section){(sectionStyles[section]||[]).forEach(href=>{if(loadedSectionStyles.has(href)||document.querySelector('link[href="'+href+'"]'))return;const link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link);loadedSectionStyles.add(href);});}
const titles={orgs:'Организация',projects:'Проект',tasks:'Задача',gear:'Снаряжение',portfolio:'Работа в портфолио',links:'Ссылка',finances:'Финансовая операция',rubrics:'Рубрика',socials:'Соцсеть',statuses:'Статус',gearCats:'Категория снаряжения',portCats:'Категория портфолио'};
function applyAppearance(){
 document.documentElement.dataset.theme=state.settings.theme;
 document.documentElement.dataset.logoSize=state.settings.logoSize||'large';
 document.documentElement.dataset.density=state.settings.density||'comfortable';
 document.documentElement.dataset.contrast=state.settings.contrast||'standard';
 const rawAccent=String(state.settings.accent||'').toLowerCase(),safeAccent=rawAccent==='#28745b'?'#c86f4a':brandColor(rawAccent,'#c86f4a');
 for(const [key,value] of Object.entries({'--accent':safeAccent,'--font':state.settings.fontSize+'px','--sidebar':state.settings.navWidth+'px'}))document.documentElement.style.setProperty(key,value);
}
function render(){
 if(ui.section==='content'){location.replace('./planner.html');return}
 ensureSectionStyles(ui.section);
 applyAppearance();
 const cloud=cloudStatus(),mayViewControl=!cloud.signedIn||cloud.platformAdmin===true||state.profile.canViewControlCenter===true||(cloud.members||[]).some(member=>member.role==='owner');
 const directorMemberships=(cloud.members||[]).filter(member=>member.role==='director');
 ui.participantMemberships=directorMemberships.map(member=>({...member,organizationName:member.organizations?.name||'Организация'}));
 ui.allowedSections=directorMemberships.length&&!((cloud.members||[]).some(member=>['owner','photographer'].includes(member.role)))?[
  'home','account',
  ...((directorMemberships.some(member=>member.access?.shoots===true||member.access?.publications===true))?['cal']:[]),
  ...(directorMemberships.some(member=>member.access?.content===true)?['content']:[]),
  ...(directorMemberships.some(member=>member.access?.shoots===true)?['tasks']:[]),
  ...(directorMemberships.some(member=>member.access?.content===true)?['portfolio']:[])
 ]:null;
 if(ui.allowedSections&&!ui.allowedSections.includes(ui.section)){ui.section='account';location.hash='account';}
 const visibleState=cloud.signedIn&&!mayViewControl?{...state,profile:{...state.profile,canViewControlCenter:false}}:state;
 if(ui.section==='control'&&(!mayViewControl||state.profile.canViewControlCenter===false)){ui.section='account';location.hash='account';}
 const renderers={home:views.home,cal:views.calendar,tasks:views.tasks,gear:views.gear,portfolio:views.portfolio,account:views.account,control:views.control,settings:views.settings};
 const body=renderers[ui.section](visibleState,ui);
 const nextShellKey=JSON.stringify({allowed:ui.allowedSections||null,hidden:visibleState.settings.hiddenNavigation||[],navigation:visibleState.settings.navigation||[],control:visibleState.profile.canViewControlCenter!==false,participant:Boolean(ui.allowedSections)});
 if(!$('#app .shell')||shellKey!==nextShellKey){
  $('#app').innerHTML=views.shellFrame(visibleState,ui);
  shellKey=nextShellKey;
 }
 $('.main').innerHTML=views.page(visibleState,ui,body);
 document.querySelectorAll('[data-action="navigate"]').forEach(item=>{const active=item.dataset.section===ui.section;item.classList.toggle('active',active);if(active)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');});
 const crumb=$('.crumb b');if(crumb)crumb.textContent=views.sections.find(x=>x[0]===ui.section)?.[2]||'Обзор';
 hydrateCloudImages(document,state);
}
function openControlActiveAccounts(){
 const overview=ui.controlOverviewData||{},members=(overview.members||[]).filter(member=>member.status==='active'),roleLabels={owner:'Владелец аккаунта',photographer:'Команда продакшена',director:'Представитель организации',observer:'Наблюдатель'},accessLabels={projects:'Проекты',shoots:'Съёмки и расписание',content:'Контент-план',publications:'Публикации',comments:'Комментарии и согласование'};
 if(!overview.available){openDialog('Активные аккаунты','<p class="small-note">Подключите облачный аккаунт, чтобы открыть список активных пользователей.</p>',null,true);return;}
 const rows=members.map(member=>{const access=Object.entries(member.access||{}).filter(([,enabled])=>enabled).map(([key])=>accessLabels[key]||key).join(' · ')||'Разделы не назначены',name=member.display_name||member.email||'Пользователь',editable=member.role!=='owner',attrs='data-user-id="'+e(member.user_id||'')+'" data-job-title="'+e(member.job_title||'')+'" data-access="'+e(JSON.stringify(member.access||{}))+'" data-org-id="'+e(member.organization_cloud_id||'')+'" data-local-id="'+e(member.organization_local_id||'')+'" data-organization-name="'+e(member.organization_name||'Организация')+'"';return (editable?'<button type="button" class="control-account-dialog-row control-account-dialog-row-button" data-action="control-active-account-edit" '+attrs+'>':'<article class="control-account-dialog-row">')+'<span class="control-account-dialog-avatar">'+e(name.slice(0,1).toUpperCase())+'</span><div><strong>'+e(name)+'</strong><small>'+e([member.email&&member.display_name?member.email:'',member.organization_name||member.organizations?.name||'Организация',roleLabels[member.role]||member.role||'Участник'].filter(Boolean).join(' · '))+'</small><p>'+e(access)+'</p></div><span class="control-account-dialog-status">'+(editable?'Нажмите для редактирования':'Владелец')+'</span>'+(editable?'</button>':'</article>');}).join('');
 openDialog('Активные аккаунты · '+members.length,(rows||'<p class="control-overview-empty">Активных аккаунтов пока нет.</p>')+'<p class="small-note">Изменение прав выполняется во вкладке «Приглашения и доступы».</p>',null,true);
}
function openControlOrganizations(){
 const orgs=state.orgs||[],rows=orgs.map(org=>{const projects=state.projects.filter(item=>item.orgId===org.id&&!item.archived).length,works=(plannerState(state).catalog||[]).filter(item=>item.orgId===org.id).length;return '<article class="control-dialog-list-row"><div><strong>'+e(org.name)+'</strong><small>'+e(org.ownerName||(org.type==='own'?'Дмитрий Тарусов':'Владелец не указан'))+' · '+projects+' проектов · '+works+' работ</small></div><div class="control-dialog-actions">'+b('org-profile','Редактировать','data-id="'+e(org.id)+'"','subtle')+b('delete','Удалить','data-type="orgs" data-id="'+e(org.id)+'"','danger')+'</div></article>'}).join('');
 openDialog('Организации · '+orgs.length,(rows||'<p class="control-overview-empty">Организаций пока нет.</p>')+'<p class="small-note">Здесь можно сразу открыть настройки или удалить рабочее пространство.</p>',null,true);
}
function openControlClients(){
 const overview=ui.controlOverviewData||{},clients=(overview.clientInvitations||[]).filter(item=>['open','accepted'].includes(item.status)),rows=clients.map(invite=>{const name=invite.label||invite.recipient_name||invite.email||'Клиент',org=state.orgs.find(item=>item.id===invite.organization_local_id),permissions=invite.permissions||[],attrs='data-org-id="'+e(invite.organization_cloud_id||'')+'" data-local-id="'+e(invite.organization_local_id||'')+'" data-organization-name="'+e(invite.organization_name||org?.name||'Организация')+'" data-invite-id="'+e(invite.id||'')+'" data-permissions="'+e(JSON.stringify(permissions))+'"';return '<article class="control-dialog-list-row"><div><strong>'+e(name)+'</strong><small>'+e([invite.email,invite.organization_name||org?.name||'Организация',invite.status==='open'?'Ожидает входа':'Активен'].filter(Boolean).join(' · '))+'</small></div><div class="control-dialog-actions">'+b('org-invite-client-update','Редактировать',attrs,'subtle')+b('org-invite-client-revoke','Отозвать',attrs,'danger')+'</div></article>'}).join('');
 openDialog('Клиенты · '+clients.length,(rows||'<p class="control-overview-empty">Клиентов пока нет.</p>')+'<p class="small-note">Редактирование меняет права клиента, а отзыв закрывает ссылку и доступ.</p>',null,true);
}
async function commit(next,message='Сохранено'){
 if(busy)throw Error('Дождитесь сохранения текущего изменения');
 busy=true;try{const previous=structuredClone(state);await backupState(state,'Перед изменением данных');await persist(next);markLocalSaved();state=next;render();queueCloudSync(state,applyCloudMetadata,{previous});if(message)toast(message)}finally{busy=false}
}
async function applyCloudMetadata(synced){if(!state)return;const next=structuredClone(state),paths=new Map(synced.files.filter(x=>x.storagePath).map(x=>[x.id,x.storagePath]));next.files.forEach(file=>{if(paths.has(file.id))file.storagePath=paths.get(file.id)});await persist(next);state=next;render()}
async function applyCloudState(next){await persist(next);state=next;if(!state.orgs.some(x=>x.id===ui.orgId)){ui.orgId=state.orgs[0]?.id||'';ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}render()}
const cloudAdapter={getState:()=>state,applyState:applyCloudState,render:()=>state&&render()};
function navigate(section){
 if(ui.allowedSections&&!ui.allowedSections.includes(section)){toast('Этот раздел не открыт владельцем организации');return}
 if(section==='content'){location.href='./planner.html';return}
 $('#sidebar')?.classList.remove('open');
 $('[data-action=menu]')?.setAttribute('aria-expanded','false');
 ui.section=section;ui.query='';location.hash=section;render();
}
const directoryTypes=['rubrics','socials','statuses','gearCats','portCats'];
const choices=(key)=>[['','Не выбрано'],...state[key].filter(x=>!x.hidden).map(x=>[x.id,(x.emoji||'')+' '+x.name])];
function directoryStyle(name){const value=String(name||'').toLowerCase();if(value.includes('instagram'))return {emoji:'📸',color:'#b15c84'};if(value.includes('youtube'))return {emoji:'▶️',color:'#d64d4d'};if(value.includes('telegram'))return {emoji:'✈️',color:'#3c9acb'};if(value.includes('вконтакте')||value==='vk')return {emoji:'💬',color:'#5878b8'};if(value.includes('новост'))return {emoji:'📰',color:'#28745b'};if(value.includes('чернов'))return {emoji:'📝',color:'#9b9b93'};if(value.includes('опублик')||value.includes('готов'))return {emoji:'✅',color:'#28745b'};if(value.includes('камер'))return {emoji:'📷',color:'#28745b'};if(value.includes('объектив'))return {emoji:'🔭',color:'#c86f4a'};if(value.includes('свет'))return {emoji:'💡',color:'#c58a39'};if(value.includes('свадеб'))return {emoji:'💒',color:'#b15c84'};if(value.includes('видео'))return {emoji:'🎬',color:'#c86f4a'};return {emoji:'🏷️',color:'#28745b'}}
function projectPicker(value=''){
 const projects=state.projects.filter(x=>!x.archived),selected=projects.find(x=>x.id===value),label=selected?.name||'Не выбран',meta=selected?(state.orgs.find(o=>o.id===selected.orgId)?.name||'Активный проект'):'Выберите проект';
 const rows=projects.length?projects.map(p=>'<button type="button" class="project-picker-option" data-action="project-option" data-id="'+e(p.id)+'" data-project-option="'+e((p.name+' '+(state.orgs.find(o=>o.id===p.orgId)?.name||'')).toLowerCase())+'"><i style="background:'+(validColor(p.color)?p.color:'#c86f4a')+'"></i><span><strong>'+e(p.name)+'</strong><small>'+e(state.orgs.find(o=>o.id===p.orgId)?.name||'Активный проект')+'</small></span>'+(p.id===value?'<b aria-label="Выбран">✓</b>':'')+'</button>').join(''):'<p class="project-picker-empty">Активных проектов пока нет.</p>';
 return '<div class="field project-picker-field"><span class="field-label">Проект</span><input type="hidden" name="projId" value="'+e(value)+'"><details class="project-picker"><summary><i style="background:'+(selected&&validColor(selected.color)?selected.color:'#c86f4a')+'"></i><span><strong>'+e(label)+'</strong><small>'+e(meta)+'</small></span></summary><div class="project-picker-menu"><input type="search" placeholder="Найти проект" aria-label="Найти проект" data-project-search>'+rows+'</div></details></div>';
}
const ORG_CITIES=['Москва','Санкт-Петербург','Новосибирск','Екатеринбург','Казань','Нижний Новгород','Челябинск','Красноярск','Самара','Уфа','Ростов-на-Дону','Краснодар','Омск','Воронеж','Пермь','Волгоград','Тюмень','Саратов','Тольятти','Ижевск','Барнаул','Ульяновск','Иркутск','Хабаровск','Ярославль','Владивосток','Махачкала','Томск','Оренбург','Кемерово','Новокузнецк','Рязань','Астрахань','Пенза','Липецк','Тула','Киров','Чебоксары','Калининград','Курск','Ставрополь','Сочи','Белгород','Сургут','Брянск','Владимир','Архангельск','Мурманск','Тверь','Иваново','Смоленск','Чита','Якутск','Набережные Челны','Магнитогорск','Кострома','Петрозаводск','Вологда','Орёл','Тамбов','Йошкар-Ола','Саранск','Грозный','Нальчик','Элиста','Кызыл','Южно-Сахалинск'];
function orgLogoField(logo=''){
 return '<div class="org-logo-field"><div class="org-logo-preview" data-org-logo-preview>'+(logo?'<img src="'+e(logo)+'" alt="Фото организации">':'<span>'+icon('building')+'</span>')+'</div><div class="org-logo-copy"><strong>Фото организации</strong><small>Логотип или фотография для карточки организации.</small><div class="org-logo-actions"><label class="upload-button"><span data-org-logo-pick-label>'+(logo?'Заменить фото':'Загрузить фото')+'</span><input type="file" accept="image/*" data-org-logo-upload></label>'+b('org-logo-remove','Убрать фото','data-org-logo-remove '+(logo?'':'hidden'),'subtle')+'</div></div><input type="hidden" name="logo" value="'+e(logo)+'"></div>';
}
const ORG_WORK_TYPES=[
 'Съёмка и монтаж под ключ','Фотосъёмка','Видеосъёмка','Монтаж и постобработка',
 'Контент для соцсетей','Ведение соцсетей','Съёмка мероприятий','Аэросъёмка'
];
function orgWorkTypeField(workType=''){
 const custom=Boolean(workType)&&!ORG_WORK_TYPES.includes(workType);
 const options=[['','Выберите вид работ'],...ORG_WORK_TYPES.map(type=>[type,type]),['__other__','Другое…']];
 return field('workType','Вид работ',custom?'__other__':workType,'text',options)+
  '<div data-org-work-type-custom '+(custom?'':'hidden')+'>'+
  field('workTypeCustom','Укажите вид работ',custom?workType:'','text',null,custom)+'</div>';
}
function readOrgWorkType(data){
 if(data.workType==='__other__'){
  const custom=String(data.workTypeCustom||'').trim();
  if(!custom||custom==='__other__')throw Error('Укажите вид работ.');
  data.workType=custom;
 }
 delete data.workTypeCustom;
}
function toggleOrgWorkType(event){
 if(!event.target.matches('#modal select[name="workType"]'))return;
 const custom=event.target.closest('form').querySelector('[data-org-work-type-custom]');
 const enabled=event.target.value==='__other__';
 custom.hidden=!enabled;
 const input=custom.querySelector('input');
 input.required=enabled;
 if(enabled)input.focus();
}
document.addEventListener('change',toggleOrgWorkType);
function gearPhotoField(photo=''){
 return '<div class="gear-photo-field"><div class="gear-photo-preview" data-gear-photo-preview>'+(photo?'<img src="'+e(photo)+'" alt="Фото оборудования">':'<span>◈</span>')+'</div><div class="gear-photo-copy"><strong>Фото оборудования</strong><small>Добавьте изображение, чтобы быстрее находить позицию в каталоге.</small><label class="upload-button"><span data-gear-photo-label>'+(photo?'Заменить фото':'Добавить фото')+'</span><input type="file" accept="image/*" data-gear-photo-upload></label></div><input type="hidden" name="photo" value="'+e(photo)+'"></div>';
}
function projectCoverField(project={}){
 const cover=project.coverFileId?state.files.find(file=>file.id===project.coverFileId):null;
 const image=cover?.data?'<img src="'+e(cover.data)+'" alt="Фото проекта">':cover?'<img data-cloud-file="'+e(cover.id)+'" alt="Фото проекта" hidden>':'';
 const fallback=image?'':'<span class="project-cover-fallback">Фото проекта появится здесь</span>';
 return '<div class="project-cover-field"><label>Фото проекта</label><div class="project-cover-preview" data-project-cover-preview>'+image+fallback+'</div><div class="project-cover-actions"><label class="upload-button project-cover-upload"><span data-project-cover-pick-label>'+(cover?'Заменить фото':'Добавить фото')+'</span><input type="file" accept="image/*" data-project-cover-upload></label>'+b('project-cover-remove','Убрать фото','data-project-cover-remove '+(cover?'':'hidden'),'subtle')+'</div><small class="small-note">Фото будет отображаться на карточке проекта вместо значка. Если фото нет — используется выбранный значок.</small></div><input type="hidden" name="coverPhoto" value=""><input type="hidden" name="coverPhotoType" value=""><input type="hidden" name="coverPhotoName" value=""><input type="hidden" name="coverPhotoRemove" value="false">';
}

function orgDetailsForm(x={},typeValue='organization',showType=true){
 const known=ORG_CITIES.includes(x.city),cityValue=known||!x.city?x.city:'__other__',cityOptions=[['','Выберите город'],...ORG_CITIES.map(city=>[city,city]),['__other__','Другой город…']];
 return '<div class="org-profile-form"><p class="org-form-hint">Укажите название и тип. Контакты, логотип и правила согласования можно заполнить позже.</p><details class="org-profile-section org-profile-accordion" open><summary><span>'+icon('building')+'</span> Основное</summary>'+field('name','Название организации',x.name||'','text',null,true)+(showType?field('type','Тип пространства',typeValue,'text',[['own','Моя организация'],['organization','Другая организация'],['client','Клиент']]):'')+'</details><details class="org-profile-section org-profile-accordion"><summary><span>🎨</span> Логотип</summary>'+orgLogoField(x.logo||'')+'</details><details class="org-profile-section org-profile-accordion"><summary><span>'+icon('account')+'</span> Контакты и информация</summary><div class="form-grid">'+field('ownerName','Контактное лицо',x.ownerName||'')+field('ownerRole','Роль / должность',x.ownerRole||'')+'</div>'+orgWorkTypeField(x.workType||'')+field('description','Краткое описание',x.description||'')+'<div class="form-grid">'+field('city','Город',cityValue,'text',cityOptions)+field('phone','Телефон',x.phone||'','tel')+'</div><div data-org-city-custom '+(cityValue==='__other__'?'':'hidden')+'>'+field('cityCustom','Укажите город',known?'':x.city||'')+'</div><div class="form-grid">'+field('email','Email',x.email||'','email')+field('website','Сайт',x.website||'','url')+'</div></details>'+organizationDefaultsForm(x)+'</div>';
}
function entityForm(type,id=null,date=null){
 if(type==='posts'){const topic=plannerState(state).topics.find(t=>t.projId===ui.projId&&(!id||t.variants.some(v=>v.legacyPostId===id)));location.href='./planner.html?project='+encodeURIComponent(ui.projId)+(topic?'&topic='+encodeURIComponent(topic.id):'');return;}
 if(type==='shoots'){location.href='./planner.html?project='+encodeURIComponent(ui.projId||'');return;}
 const existing=id?state[type].find(x=>x.id===id):null;
 if(id&&!existing)throw Error('Запись не найдена');
 if(type==='projects'&&!ui.orgId)throw Error('Сначала выберите организацию');
 if(['posts','links'].includes(type)&&!state.projects.some(x=>x.id===ui.projId))throw Error('Сначала выберите проект');
 const quickProject=type==='projects'&&!id&&ui.section==='account'&&ui.accountTab==='projects';
 const projectOrg=type==='projects'?state.orgs.find(org=>org.id===(existing?.orgId||ui.orgId)):null;
 const x=existing||{},f=(name,label,value='',kind='text',options=null,required=false)=>field(name,label,x[name]??value,kind,options,required);
 let html='';
 if(['orgs','projects'].includes(type)){
  if(type==='orgs')html=orgDetailsForm(x,id?(x.type||'organization'):(ui.newOrgType||'organization'));
  else{
   const clientOptions=[['','Без клиента'],...state.orgs.filter(org=>org.type==='client').map(org=>[org.id,org.name])],clientValue=x.clientOrgId||'',projectEmojiOptions=[...(x.emoji&&!['📁','📷','🎬','📰','🏷️','💒','✨','🎒','🎨','💼','🌿','⭐'].includes(x.emoji)?[[x.emoji,x.emoji+' Текущий']]:[]),['📁','📁 Папка'],['📷','📷 Фото'],['🎬','🎬 Видео'],['📰','📰 Контент'],['🏷️','🏷️ Заказ'],['✨','✨ Идея'],['🎒','🎒 Снаряжение'],['🎨','🎨 Дизайн'],['💼','💼 Работа'],['🌿','🌿 Другое'],['⭐','⭐ Важное']],stageOptions=[...new Set([x.stage||'В работе','Планируется','В работе','Ожидает клиента','На паузе','Завершён'])].map(value=>[value,value]),context='<div class="project-context-card"><span>Организация</span><strong>'+e(projectOrg?.name||'Не выбрана')+'</strong></div>';
   html='<div class="project-create-form">'+
    '<section class="project-create-section project-create-basic"><h3><span>▤</span> Основная информация</h3>'+context+
    f('name','Название проекта',x.name||'','text',null,true)+
    f('description','Краткое описание',x.description||'','textarea')+
    field('clientOrgId','Клиент / заказчик',clientValue,'text',clientOptions)+
    field('stage','Этап проекта',x.stage||'В работе','text',stageOptions)+
    '</section>'+
    '<details class="project-create-section project-create-appearance"><summary><span>🎨</span><strong>Оформление проекта</strong><small>'+(x.coverFileId?'Фото добавлено':'Фото, значок и цвет')+'</small></summary><div class="project-appearance-fields">'+projectCoverField(x)+field('projectIcon','Значок',x.emoji||'📁','text',projectEmojiOptions)+f('color','Цвет проекта',x.color||nextProjectColor(state.projects),'color')+'</div></details>'+
    '<details class="project-create-advanced"><summary><span>⚙</span> Дополнительные настройки</summary><div>'+f('archived','Хранение проекта',x.archived?'true':'false','text',[['false','Активный'],['true','В архиве']])+projectDefaultsForm(projectOrg,x)+(id?'<div class="project-danger-zone"><div><strong>Опасная зона</strong><small>Удаление проекта и связанных данных необратимо.</small></div>'+b('delete','Удалить проект','data-type="projects" data-id="'+e(id)+'" aria-label="Удалить проект"','danger')+'</div>':'')+'</div></details>'+
    '<p class="project-create-note">'+(id?'Работы и план съёмки доступны во вкладке «Проекты».':'После создания можно добавить работы и пригласить клиента.')+'</p></div>';
  }
 }
 else if(type==='tasks'){
  const projectId=x.projId||ui.projId,
   projectTopics=plannerState(state).topics.filter(t=>t.projId===projectId),
   projectWorks=plannerState(state).works.filter(w=>w.projId===projectId),
   projectShoots=state.shoots.filter(z=>z.projId===projectId),
   suggestions=[['Съёмка','Снять общий план катера'],['Съёмка','Снять кадры до начала работ'],['Съёмка','Снять процесс работы'],['Контент','Проверить сценарий'],['Контент','Добавить материалы'],['Контент','Подготовить публикацию'],['Контент','Согласовать материал'],...state.shoots.filter(z=>!projectId||z.projId===projectId).map(z=>['Съёмка · '+z.title,z.title]),...projectWorks.map(w=>['Работа · '+w.name,w.name]),...projectTopics.map(t=>['Тема · '+t.title,t.title])],
   current=x.text||'', known=suggestions.some(([,value])=>value===current),
   options='<option value="">Выберите готовое действие…</option>'+suggestions.map(([group,value])=>'<option value="'+e(value)+'" '+(value===current?'selected':'')+'>'+e(group+' — '+value)+'</option>').join('')+(known||!current?'':'<option value="'+e(current)+'" selected>'+e(current)+'</option>');
  const linkType=x.linkType||'',linkOptions=[['','Без привязки'],['topic','Тема'],['shoot','Съёмка'],['work','Работа']].map(([v,label])=>'<option value="'+v+'" '+(v===linkType?'selected':'')+'>'+label+'</option>').join(''),linkItems=[['topic',projectTopics.map(t=>[t.id,'Тема · '+t.title])],['shoot',projectShoots.map(z=>[z.id,'Съёмка · '+z.title])],['work',projectWorks.map(w=>[w.id,'Работа · '+w.name])]].flatMap(([kind,items])=>items.map(([id,label])=>[kind,id,label])),linkIdOptions='<option value="">Выберите объект</option>'+linkItems.map(([kind,id,label])=>'<option value="'+e(kind+'|'+id)+'" '+(kind===linkType&&id===x.linkId?'selected':'')+'>'+e(label)+'</option>').join('');
  html='<label class="field task-action-field"><span>Что нужно сделать?</span><select name="text" class="task-action-select">'+options+'</select><small>Выберите действие для съёмки или контента. Если варианта нет — напишите свою задачу ниже.</small><input name="customText" type="text" value="" placeholder="Своя задача, например: согласовать дату съёмки"></label>'+projectPicker(projectId)+'<div class="form-grid"><label class="field"><span>Связать с</span><select name="linkType">'+linkOptions+'</select></label><label class="field"><span>Объект связи</span><select name="linkRef">'+linkIdOptions+'</select></label></div><div class="form-grid">'+f('date','Дата задачи',date||'','date',null,true)+timeField('time','Время',x.time||'')+'</div>'+'<label class="field priority-field"><span>Приоритет</span><select name="priority" class="priority-select priority-'+e(x.priority||'medium')+'"><option value="low" '+(x.priority==='low'?'selected':'')+'>Низкий</option><option value="medium" '+((x.priority||'medium')==='medium'?'selected':'')+'>Средний</option><option value="high" '+(x.priority==='high'?'selected':'')+'>Высокий</option></select></label>';}
 else if(type==='gear')html='<div class="gear-form-layout">'+gearPhotoField(x.photo||'')+'<div class="gear-form-main">'+f('name','Название оборудования','','text',null,true)+'<div class="form-grid gear-form-row">'+f('type','Тип',x.type||'item','text',[['item','Позиция'],['kit','Комплект']])+ '<div class="gear-category-cell">'+field('catId','Категория',x.catId||'','text',choices('gearCats'))+'<button type="button" class="gear-new-category" data-action="gear-new-category" data-id="'+e(id||'')+'">＋ Новая категория</button></div></div></div></div><div class="form-grid gear-form-row">'+f('qty','Количество',1,'number',null,true)+f('price','Цена за единицу, ₽',0,'number',null,true)+'</div><div class="form-grid gear-form-row">'+f('status','Состояние',x.status||'ready','text',[['ready','Доступно'],['reserved','Забронировано'],['use','Используется'],['service','На обслуживании'],['missing','Нет в наличии'],['retired','Списано']])+f('projId', 'Проект',x.projId||ui.projId,'text',[['','Без проекта'],...state.projects.filter(p=>!p.archived).map(p=>[p.id,p.name])])+'</div><details class="gear-form-advanced"><summary><strong>Учёт и дополнительные данные</strong><small>Серийный номер, место хранения, примечание</small></summary><div class="form-grid gear-form-row">'+f('serial','Серийный номер',x.serial||'')+f('location','Место хранения',x.location||'')+'</div>'+f('note','Примечание',x.note||'')+'</details>';
 else if(type==='portfolio')html=f('name','Название работы','','text',null,true)+f('catId','Категория','','text',choices('portCats'))+f('link','Ссылка на работу','','url');
 else if(type==='links')html=f('name','Название','','text',null,true)+f('url','URL','','url',null,true);
 else if(type==='finances')html=f('desc','Описание','','text',null,true)+'<div class="form-grid">'+f('type','Тип','income','text',[['income','Доход'],['expense','Расход']])+f('amount','Сумма, ₽','','number',null,true)+'</div>'+f('date','Дата',dateKey(),'date',null,true);
 else {const directoryPresets={rubrics:[['Новости','📰'],['Бэкстейдж','🎬'],['Кейсы','💼'],['Съёмки','📷'],['Полезное','💡'],['Личные','🌿'],['Портфолио','🎨'],['Анонсы','✨']],socials:[['Telegram','✈️'],['ВКонтакте','💬'],['Instagram','📸'],['YouTube','▶️'],['Rutube','🎞️'],['Дзен','📝']],statuses:[['Черновик',''],['На согласовании','👀'],['Готово','✅'],['Запланировано','📅'],['Опубликовано','🚀'],['Архив','📦']],gearCats:[['Камеры','📷'],['Объективы','🔭'],['Свет','💡'],['Звук','🎙️'],['Стабилизация','🎥'],['Аксессуары','🧰']],portCats:[['Фотосъёмка','📸'],['Видеосъёмка','🎬'],['Монтаж','✂️'],['Реклама','📣'],['Мероприятия','🎉'],['Другое','⭐']]},presets=directoryPresets[type]||[],presetTitle={rubrics:'Готовая рубрика',socials:'Готовая соцсеть',statuses:'Готовый статус',gearCats:'Готовая категория снаряжения',portCats:'Готовая категория портфолио'}[type]||'Готовый вариант';html=f('name','Название','','text',null,true)+(type!=='statuses'?f('emoji','Эмодзи','🏷️'):'')+(['rubrics','socials','statuses','gearCats','portCats'].includes(type)?f('color','Цвет',x.color||'#28745b','color'):'')+(presets.length?'<div class="rubric-preset-picker"><span class="field-label">'+presetTitle+'</span><small>Нажмите на вариант — название и подходящий эмодзи подставятся автоматически.</small><div class="rubric-preset-list">'+presets.map(([name,emoji])=>b('rubric-preset',(emoji?emoji+' ':'')+name,'data-name="'+e(name)+'" data-emoji="'+e(emoji)+'"','rubric-preset-button')).join('')+'</div></div>':'');}
 openDialog(type==='projects'?(id?'Изменить проект':'Создать проект'):type==='orgs'&&!id?'Новая организация':type==='gear'?(id?'Редактировать оборудование':'Добавить оборудование'):(id?'Изменить: ':'Добавить: ')+titles[type],html,async data=>{
 for(const key of Object.keys(data))if(typeof data[key]==='string')data[key]=data[key].trim();
 if(type==='tasks'&&data.customText)data.text=data.customText;
 if(type==='orgs'){readOrgWorkType(data);readOrganizationDefaults(data);}
 if(type==='projects'){data.emoji=data.projectIcon||existing?.emoji||'📁';delete data.projectIcon;readProjectDefaults(data);if(!['Планируется','В работе','Ожидает клиента','На паузе','Завершён'].includes(data.stage)&&data.stage!==existing?.stage)throw Error('Выберите корректный этап проекта');data.stage=data.stage||existing?.stage||'В работе';if(!data.emoji)data.emoji='📁';if(!data.color)data.color=nextProjectColor(state.projects);if(!('archived' in data))data.archived='false';}
 const coverPhoto=type==='projects'?String(data.coverPhoto||''):'';
 const coverPhotoType=type==='projects'?String(data.coverPhotoType||'image/webp'):'';
 const coverPhotoName=type==='projects'?String(data.coverPhotoName||'Фото проекта'):'';
 const coverPhotoRemove=type==='projects'&&data.coverPhotoRemove==='true';
 if(type==='projects'){delete data.coverPhoto;delete data.coverPhotoType;delete data.coverPhotoName;delete data.coverPhotoRemove;}
 if(type==='orgs'&&data.city==='__other__'){data.city=(data.cityCustom||'').trim();delete data.cityCustom;}
 if(type==='tasks'&&data.linkRef){const [kind,relatedId]=data.linkRef.split('|');data.linkType=kind;data.linkId=relatedId;}else if(type==='tasks'){data.linkType='';data.linkId='';}
 for(const key of ['url','link'])if(data[key]&&!safeUrl(data[key]))throw Error('Используйте ссылку с http:// или https://');
 if(type==='tasks'&&(!data.date||!validDate(data.date)))throw Error('Выберите корректную дату');
 for(const key of ['title','name','text','desc'])if(key in data&&!data[key]&&['title','name'].includes(key))throw Error('Заполните название');
 if(directoryTypes.includes(type)){const normalized=String(data.name||'').trim().toLocaleLowerCase();if(state[type].some(item=>item.id!==id&&String(item.name||'').trim().toLocaleLowerCase()===normalized))throw Error('Такое название уже есть в этом справочнике');}
 if(type==='tasks'&&!data.text)throw Error('Введите текст задачи');
 if(type==='orgs'&&data.type==='own'&&state.orgs.some(o=>o.id!==id&&o.type==='own'))throw Error('Основная организация уже выбрана. Сначала измените её тип в настройках.');
 if(type==='gear'){data.qty=Number(data.qty);data.price=Number(data.price);if(!Number.isInteger(data.qty)||data.qty<1||!Number.isFinite(data.price)||data.price<0)throw Error('Количество должно быть целым и положительным; цена — неотрицательной')}
 if(type==='finances'){data.amount=Number(data.amount);if(!Number.isFinite(data.amount)||data.amount<=0)throw Error('Введите сумму больше нуля')}
 const record={...existing,...data,id:id||uid()};
 if(type==='gear'){record.qty=Number(record.qty);record.price=Number(record.price);record.type=record.type||'item';record.status=record.status||'ready';record.projId=record.projId||'';record.photo=record.photo||'';record.serial=record.serial||'';record.location=record.location||'';record.note=record.note||'';if(!Number.isInteger(record.qty)||record.qty<1||!Number.isFinite(record.price)||record.price<0)throw Error('Количество должно быть целым и положительным; цена — неотрицательной')}
 if(type==='projects'){if(!validColor(record.color))throw Error('Выберите цвет проекта');record.orgId=existing?.orgId||ui.orgId;if(!record.orgId||!state.orgs.some(o=>o.id===record.orgId))throw Error('Выберите организацию для проекта');record.archived=data.archived==='true'||data.archived===true||(!('archived' in data)&&Boolean(existing?.archived));}
 if(type==='links')record.projId=existing?.projId||ui.projId;
 if(type==='tasks'){record.done=Boolean(existing?.done);record.projId=existing?.projId||ui.projId}
 const next=structuredClone(state);
 if(id)next[type]=next[type].map(v=>v.id===id?record:v);else next[type].push(record);
 if(type==='projects'){
  if(coverPhoto){const coverRecord={id:uid(),projId:record.id,name:coverPhotoName||'Фото проекта',type:coverPhotoType||'image/webp',size:coverPhoto.length,data:coverPhoto};next.files.push(coverRecord);record.coverFileId=coverRecord.id;next.projects=next.projects.map(project=>project.id===record.id?record:project);}
  else if(coverPhotoRemove){record.coverFileId='';next.projects=next.projects.map(project=>project.id===record.id?record:project);}
 }
 const names={tasks:'Задача'};
 const messages=names[type]?(names[type]+' '+(id?'обновлена':'добавлена')):'Сохранено';
 await commit(next,messages[type]||'Сохранено');
 if(type==='orgs'&&!id){ui.accountTab='organizations';ui.section='account';location.hash='account';render()}
 if(type==='projects'&&!id){ui.projId=record.id;ui.accountProjectOrgId=record.orgId;ui.accountSelectedProjectId=record.id;ui.accountSelectedWorkId='';ui.archive=false;render();if(quickProject)setTimeout(()=>$('.account-project-workspace')?.scrollIntoView({behavior:'smooth',block:'start'}),0)}
 },type==='gear');
 if(type==='gear'){$('#modal')?.classList.add('gear-dialog');const submit=$('#modal button[type=submit]');if(submit)submit.textContent=id?'Сохранить изменения':'Добавить оборудование';}
 if(quickProject){$('#modal').classList.add('project-quick-create');$('#modal button[type=submit]').textContent='Создать проект и добавить работы';}
 if(type==='projects'){$('#modal').classList.add('project-create-dialog');$('#modal button[type=submit]').textContent=quickProject?'Создать проект и добавить работы':id?'Сохранить изменения':'Создать проект';}
 if(type==='orgs'){const city=$('#modal [name=city]'),custom=$('#modal [data-org-city-custom]');city?.addEventListener('change',()=>{if(custom)custom.hidden=city.value!=='__other__';if(city.value==='__other__')$('#modal [name=cityCustom]')?.focus()})}
 if(type==='tasks'){const priority=$('#modal [name=priority]');if(priority)priority.addEventListener('change',()=>{priority.className='priority-select priority-'+priority.value})}
}
function organizationProfile(id){
 const x=state.orgs.find(o=>o.id===id);if(!x)return;
 const catalog=(plannerState(state).catalog||[]).filter(w=>w.orgId===id),owner=x.ownerName||(String(x.name||'').trim().toLowerCase()==='тарусов продакшн'?'Дмитрий Тарусов':''),isOwn=x.type==='own',cityKnown=ORG_CITIES.includes(x.city),cityValue=cityKnown||!x.city?x.city:'__other__',cityOptions=[['','Выберите город'],...ORG_CITIES.map(city=>[city,city]),['__other__','Другой город…']];
 const ownForm='<p class="org-profile-hint">Основные данные вашей компании и рабочей среды.</p><details class="org-profile-section org-profile-accordion" open><summary><span>'+icon('building')+'</span> Данные организации</summary>'+orgLogoField(x.logo||'')+field('name','Название',x.name||'','text',null,true)+field('ownerName','Владелец',owner||'')+'<div class="form-grid">'+field('city','Город',cityValue,'text',cityOptions)+field('phone','Телефон',x.phone||'','tel')+'</div><div data-city-custom '+(cityValue==='__other__'?'':'hidden')+'>'+field('cityCustom','Укажите город',cityKnown?'':x.city||'')+'</div></details><details class="org-profile-section org-profile-accordion"><summary><span>'+icon('account')+'</span> Описание и контакты</summary>'+field('description','Описание',x.description||'')+'<div class="form-grid">'+field('email','Email',x.email||'','email')+field('website','Сайт',x.website||'','url')+'</div></details>';
 const otherForm=orgDetailsForm(x,x.type||'organization',true)+'<details class="org-profile-section org-profile-accordion"><summary>Каталог работ</summary><p>'+catalog.length+' работ по катерам и яхтам</p>'+b('org-catalog','Открыть каталог')+'</details>';
 const html=isOwn?'<div class="org-profile-form">'+ownForm+organizationDefaultsForm(x)+'</div>':otherForm;
 openDialog(isOwn?'Моя организация':'Настройки организации',html,async data=>{if(!data.name.trim())throw Error('Введите название организации');readOrgWorkType(data);readOrganizationDefaults(data);if(data.city==='__other__')data.city=(data.cityCustom||'').trim();delete data.cityCustom;if(data.type==='own'&&state.orgs.some(o=>o.id!==id&&o.type==='own'))throw Error('Основная организация уже выбрана. Сначала измените её тип в настройках.');const next=structuredClone(state);next.orgs=next.orgs.map(o=>o.id===id?{...o,...data,name:data.name.trim(),ownerRole:o.ownerRole||'Владелец организации'}:o);await commit(next,'Настройки организации сохранены');});
 const city=$('#modal [name=city]'),custom=$('#modal [data-city-custom], #modal [data-org-city-custom]');city?.addEventListener('change',()=>{if(custom)custom.hidden=city.value!=='__other__';if(city.value==='__other__')$('#modal [name=cityCustom]')?.focus()});
}
function clientPortalDefaults(org){
 const legacy=org?.portalAppearance||{},clientSource=legacy.client||legacy,staffSource=legacy.staff||{};
 const make=(source,defaults)=>({...defaults,...source,sections:{...defaults.sections,...(source.sections||{})}});
 return {
  client:make(clientSource,{title:'Личный кабинет клиента',welcome:'Здесь собраны доступные проекты, материалы и согласования.',accent:'#c86f4a',logoUrl:'',showLogo:true,sections:{projects:true,calendar:true,content:true,publications:true,comments:true}}),
  staff:make(staffSource,{title:'Рабочий кабинет сотрудника',welcome:'Здесь собраны рабочие проекты, расписание и задачи команды.',accent:'#c86f4a',logoUrl:'',showLogo:true,sections:{projects:true,calendar:true,content:true,publications:true,comments:true}})
 };
}
function clientPortalSettings(id){
 const org=state.orgs.find(item=>item.id===id);if(!org)return;
 const defaults=clientPortalDefaults(org),modes={client:{label:'Клиент',note:'Внешний кабинет заказчика',avatar:icon('account'),sections:[['projects','Проекты','portfolio'],['calendar','Расписание','cal'],['comments','Согласования','check'],['content','Материалы','content'],['publications','Публикации','megaphone']]},staff:{label:'Сотрудник',note:'Рабочий кабинет команды',avatar:icon('account'),sections:[['projects','Проекты','portfolio'],['calendar','Съёмки и расписание','cal'],['comments','Комментарии и согласование','check'],['content','Контент-план','content'],['publications','Публикации','megaphone']]}},fieldFor=(mode,key,label,type='text',required=false)=>field(mode+'_'+key,label,defaults[mode][key]||'',type,null,required),panel=(mode)=>{
  const p=defaults[mode],config=modes[mode],checks=config.sections.map(([key,label,iconName])=>'<label class="portal-setting-check portal-section-row"><input type="checkbox" name="'+mode+'_section_'+key+'" '+(p.sections[key]?'checked':'')+'><span class="portal-checkmark">'+icon('check')+'</span><span class="portal-section-icon">'+icon(iconName)+'</span><span>'+label+'</span></label>').join('');
  return '<section class="portal-mode-panel" data-portal-panel="'+mode+'"><div class="portal-settings-card"><h3>Настройки кабинета</h3>'+fieldFor(mode,'title','Название кабинета','text',true)+fieldFor(mode,'welcome','Приветственное сообщение','textarea')+'<div class="portal-brand-row"><div>'+fieldFor(mode,'accent','Акцентный цвет','color')+'</div><div class="portal-avatar-field"><span>Логотип / аватар</span><div class="portal-avatar-actions"><span class="portal-avatar" data-portal-avatar="'+mode+'">'+config.avatar+'</span><button type="button" class="portal-upload-button" data-portal-upload="'+mode+'" aria-label="Загрузить логотип">'+icon('up')+'</button><input type="file" accept="image/*" data-portal-file="'+mode+'" hidden></div></div></div><input type="hidden" name="'+mode+'_logoUrl" value="'+e(p.logoUrl||'')+'"><label class="portal-setting-toggle portal-logo-toggle"><input type="checkbox" name="'+mode+'_showLogo" '+(p.showLogo?'checked':'')+'><span>Показывать логотип организации</span></label></div><fieldset class="portal-setting-sections portal-settings-card"><legend>Видимые разделы</legend>'+checks+'</fieldset></section>';
 };
 const html='<div class="portal-settings-intro"><div class="portal-mode-tabs portal-reference-tabs" role="tablist"><button type="button" class="portal-mode-button active" data-portal-mode="client" role="tab" aria-selected="true"><span>'+icon('account')+'</span> Клиент</button><button type="button" class="portal-mode-button" data-portal-mode="staff" role="tab" aria-selected="false"><span>'+icon('tasks')+'</span> Сотрудник</button></div></div><input type="hidden" name="portalMode" value="client"><div class="portal-settings-layout portal-reference-layout"><div class="portal-settings-form" id="portal-settings-editor">'+panel('client')+panel('staff')+'</div><div class="portal-reference-right"><div class="portal-preview" id="portal-settings-preview"><span class="eyebrow">ПРЕДПРОСМОТР</span><div class="portal-preview-window"></div></div><div class="portal-preview-summary portal-settings-card"></div></div></div>';
 openDialog('Личный кабинет клиентов и сотрудников',html,async data=>{
  const mode=data.portalMode==='staff'?'staff':'client',old=clientPortalDefaults(org),labels=modes[mode].sections,read=(key,fallback)=>String(data[mode+'_'+key]??'').trim()||fallback,settings={...old[mode],title:read('title',old[mode].title),welcome:read('welcome',old[mode].welcome),accent:/^#[0-9a-f]{6}$/i.test(data[mode+'_accent']||'')?data[mode+'_accent']:old[mode].accent,logoUrl:read('logoUrl',''),showLogo:data[mode+'_showLogo']==='on',sections:Object.fromEntries(labels.map(([key])=>[key,data[mode+'_section_'+key]==='on']))};
  const appearance={...old,[mode]:settings,title:settings.title,welcome:settings.welcome,accent:settings.accent,logoUrl:settings.logoUrl,showLogo:settings.showLogo,sections:settings.sections};
  const next=structuredClone(state);next.orgs=next.orgs.map(item=>item.id===id?{...item,portalAppearance:appearance}:item);await commit(next,'Настройки кабинета сохранены');
  if(cloudStatus().signedIn){try{await saveOrganizationPortalSettings(id,appearance);toast('Настройки кабинета сохранены в облаке')}catch{toast('Сохранено на устройстве. Облачный раздел ещё не обновлён')}}
 });
 const modal=$('#modal'),preview=modal?.querySelector('#portal-settings-preview'),form=modal?.querySelector('form');
 if(!modal||!preview||!form)return;
 modal.classList.add('portal-wide');
 modal.style.width='min(1120px, calc(100vw - 32px))';
 modal.style.maxHeight='94vh';
 const portalBody=modal.querySelector('.dialog-body');
 if(portalBody){portalBody.style.maxHeight='calc(94vh - 150px)';portalBody.style.overflow='auto'}
 const renderPreview=()=>{const mode=form.elements.portalMode.value==='staff'?'staff':'client',p=defaults[mode],title=form.elements[mode+'_title']?.value||p.title,welcome=form.elements[mode+'_welcome']?.value||p.welcome,accent=form.elements[mode+'_accent']?.value||p.accent,showLogo=form.elements[mode+'_showLogo']?.checked!==false,items=modes[mode].sections.filter(([key])=>form.elements[mode+'_section_'+key]?.checked),labels=items.map(([key,label,iconName],index)=>'<span class="portal-preview-nav-item '+(index===0?'active':'')+'"><i>'+icon(iconName)+'</i>'+e(label)+'</span>').join('');preview.style.setProperty('--portal-preview-accent',accent);preview.querySelector('.portal-preview-window').innerHTML='<div class="portal-preview-head">'+(showLogo?'<div class="portal-preview-logo">'+(form.elements[mode+'_logoUrl']?.value?'<img src="'+e(form.elements[mode+'_logoUrl'].value)+'" alt="">':modes[mode].avatar)+'</div>':'')+'<div><strong>'+e(title)+'</strong><p>'+e(welcome)+'</p></div></div><div class="portal-preview-body"><div class="portal-preview-nav">'+labels+'</div><div class="portal-preview-placeholder"><div></div><span></span><span></span><span></span></div></div>';preview.parentElement.querySelector('.portal-preview-summary').innerHTML='<h3><span>'+icon('chart')+'</span> Сводка доступа</h3><div class="portal-summary-row"><span>Тип кабинета</span><b>'+e(modes[mode].label)+'</b></div><div class="portal-summary-row"><span>Видимые разделы</span><b>'+items.map(([,label])=>e(label)).join(', ')+'</b></div>';};
 const setMode=mode=>{form.elements.portalMode.value=mode;modal.querySelectorAll('[data-portal-mode]').forEach(button=>{const active=button.dataset.portalMode===mode;button.classList.toggle('active',active);button.setAttribute('aria-selected',active?'true':'false')});modal.querySelectorAll('[data-portal-panel]').forEach(panelElement=>{const active=panelElement.dataset.portalPanel===mode;panelElement.hidden=!active;panelElement.querySelectorAll('input,textarea').forEach(input=>input.disabled=!active)});renderPreview()};
 modal.querySelectorAll('[data-portal-mode]').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.portalMode)));
 modal.querySelectorAll('[data-portal-upload]').forEach(button=>button.addEventListener('click',()=>modal.querySelector('[data-portal-file="'+button.dataset.portalUpload+'"]')?.click()));
 modal.querySelectorAll('[data-portal-file]').forEach(input=>input.addEventListener('change',()=>{const file=input.files?.[0],mode=input.dataset.portalFile;if(!file)return;const reader=new FileReader();reader.onload=()=>{form.elements[mode+'_logoUrl'].value=String(reader.result||'');modal.querySelector('[data-portal-avatar="'+mode+'"]').innerHTML='<img src="'+e(String(reader.result||''))+'" alt="">';renderPreview()};reader.readAsDataURL(file)}));
 form.addEventListener('input',renderPreview);form.addEventListener('change',renderPreview);setMode('client');
}
function organizationCatalog(id){const items=(plannerState(state).catalog||[]).filter(w=>w.orgId===id);openDialog('Каталог работ организации','<p class="small-note">Добавляйте типовые работы по катерам и яхтам. Затем их можно выбрать в проектах и темах.</p>'+(items.length?items.map(w=>'<div class="list-row"><div class="list-main"><strong>'+e(w.name)+'</strong><small>'+e(w.category||'Без категории')+' · '+e(w.description||'Описание не добавлено')+'</small></div>'+b('org-catalog-edit','Изменить','data-id="'+e(w.id)+'" data-org-id="'+e(id)+'"')+'</div>').join(''):'<div class="notice">Каталог пока пуст. Добавьте первую работу организации.</div>')+b('org-catalog-add','＋ Добавить работу','data-org-id="'+e(id)+'"','primary'),null,true);}
function organizationCatalogEdit(orgId,id=''){const items=(plannerState(state).catalog||[]),x=items.find(w=>w.id===id)||{},categories=['Корпус и палуба','Двигатель и механика','Электрика и навигация','Салон и мебель','Покраска и внешний вид','Оснащение','Другое'];const html=field('name','Название работы',x.name||'','text',null,true)+field('description','Что входит в работу',x.description||'','textarea')+field('category','Категория',x.category||categories[0],'text',categories.map(v=>[v,v]));openDialog(id?'Изменить работу':'Добавить работу',html,async data=>{if(!data.name.trim())throw Error('Введите название работы');const next=structuredClone(state);next.planner=plannerState(next);const record={...x,...data,id:id||uid(),orgId};next.planner.catalog=id?next.planner.catalog.map(w=>w.id===id?record:w):[...next.planner.catalog,record];await commit(next,'Каталог работ обновлён');organizationCatalog(orgId);});}
function accountProjectWorkForm(projectId,id=''){
 const project=state.projects.find(p=>p.id===projectId&&!p.archived&&state.orgs.some(org=>org.id===p.orgId)&&(!ui.accountProjectOrgId||p.orgId===ui.accountProjectOrgId));
 if(!project)throw Error('Сначала выберите проект организации');
 const work=id?plannerState(state).works.find(w=>w.id===id&&w.projId===projectId):null;
 if(id&&!work)throw Error('Работа не найдена в этом проекте');
 const statuses=['Запланировано','В работе','Выполнено','Отложено'];
 openDialog(work?'Изменить работу':'Добавить работу в проект',field('name','Название работы',work?.name||'','text',null,true)+field('description','Что делает организация',work?.description||'','textarea')+field('status','Статус работы',work?.status||statuses[0],'text',statuses.map(value=>[value,value]))+field('startDate','Плановая дата',work?.startDate||'','date'),async data=>{
  data.name=data.name.trim();data.description=data.description.trim();
  if(!data.name)throw Error('Введите название работы');
  if(!statuses.includes(data.status)||!validDate(data.startDate))throw Error('Проверьте статус и дату работы');
  if(!state.projects.some(p=>p.id===projectId&&!p.archived&&p.orgId===project.orgId))throw Error('Проект недоступен');
  const next=structuredClone(state);next.planner=plannerState(next);
  const record={...work,...data,id:work?.id||uid(),projId:projectId};
  if(work)next.planner.works=next.planner.works.map(item=>item.id===work.id?record:item);
  else next.planner.works.push(record);
  ui.accountSelectedProjectId=projectId;ui.accountSelectedWorkId=record.id;
  await commit(next,work?'Работа обновлена':'Работа добавлена в проект');
 });
}
async function saveAccountWorkPlan(id){
 const work=plannerState(state).works.find(w=>w.id===id&&w.projId===ui.accountSelectedProjectId);
 if(!work||!state.projects.some(p=>p.id===work.projId&&(!ui.accountProjectOrgId||p.orgId===ui.accountProjectOrgId)&&!p.archived))throw Error('Работа недоступна');
 const panel=$('.account-work-plan-panel'),date=panel?.querySelector('[data-work-plan-date]')?.value||'',operator=panel?.querySelector('[data-work-plan-operator]')?.value.trim()||'';
 if(!validDate(date))throw Error('Проверьте дату съёмки');
 const phases=Object.fromEntries(['before','process','result'].map(key=>[key,Boolean(panel?.querySelector('[data-work-phase="'+key+'"]')?.checked)]));
 const next=structuredClone(state);next.planner=plannerState(next);
 next.planner.works.find(item=>item.id===id).shootPlan={...phases,date,operator};
 await commit(next,'План съёмки сохранён');
}
function confirmDialog(title,text,callback){
 openDialog(title,'<p>'+e(text)+'</p>',callback);
 $('#modal button[type=submit]').textContent='Подтвердить';
}
function shiftDate(key,direction,mode){
 const d=new Date(ui[key]+'T12:00:00');
 if(mode==='day')d.setDate(d.getDate()+direction);
 else if(mode==='week')d.setDate(d.getDate()+7*direction);
 else if(mode==='month'){d.setDate(1);d.setMonth(d.getMonth()+direction)}
 else d.setFullYear(d.getFullYear()+direction*(mode==='decade'?10:1));
 ui[key]=dateKey(d);render();
}
function appearance(){
 const s=state.settings;
 const accents=[[s.accent,'Текущий цвет'],['#c86f4a','TARUSOV · Терракотовый'],['#d9b58c','TARUSOV · Тёплый песок'],['#2b3035','TARUSOV · Графит'],['#1b2a33','TARUSOV · Сине-графитовый']].filter((x,i,a)=>a.findIndex(v=>v[0]===x[0])===i);
 openDialog('Внешний вид', '<p class="appearance-dialog-intro">Эти параметры применяются ко всему рабочему пространству на этом устройстве.</p>'+field('theme','Тема',s.theme,'text',[['light','Светлая'],['dark','Тёмная']])+field('accent','Фирменный акцент',s.accent,'text',accents)+field('logoSize','Размер логотипа',s.logoSize||'large','text',[['compact','Компактный'],['standard','Стандартный'],['large','Большой']])+field('fontSize','Размер текста',s.fontSize,'text',[[13,'Компактный'],[15,'Обычный'],[17,'Крупный'],[19,'Очень крупный']])+field('navWidth','Ширина бокового меню',s.navWidth,'text',[[200,'Узкое'],[236,'Обычное'],[280,'Широкое']])+field('density','Плотность интерфейса',s.density||'comfortable','text',[['compact','Компактная'],['comfortable','Комфортная'],['spacious','Просторная']])+field('contrast','Контрастность',s.contrast||'standard','text',[['standard','Стандартная'],['high','Высокая']]),async data=>{const next=structuredClone(state);next.settings={...data,fontSize:Number(data.fontSize),navWidth:Number(data.navWidth)};await commit(next)});
}
async function exportBackup(){
 const json=JSON.stringify({version:2,exportedAt:new Date().toISOString(),data:state},null,2);
 download(new Blob([json],{type:'application/json'}),'tarusov-planner-backup-'+dateKey()+'.json');toast('Резервная копия скачана');
}
function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function normalizeDirectoriesImport(raw){const source=raw?.directories||raw;if(!source||typeof source!=='object')throw Error('Файл справочников повреждён');const result={};for(const kind of directoryTypes){if(!Array.isArray(source[kind]))throw Error('В файле нет справочника: '+kind);const names=new Set();result[kind]=source[kind].map(item=>{const name=String(item?.name||'').trim();if(!name)throw Error('У одного из значений нет названия');const key=name.toLocaleLowerCase();if(names.has(key))throw Error('В файле есть одинаковые названия');names.add(key);const style=directoryStyle(name);return {id:typeof item.id==='string'&&item.id?item.id:uid(),name,emoji:kind==='statuses'?'':String(item.emoji||style.emoji),color:validColor(item.color)?item.color:style.color,hidden:Boolean(item.hidden)}})}return result}
async function viewFile(id){
 const x=state.files.find(v=>v.id===id);if(!x)return;
 const source=x.data||await resolveCloudMediaUrl(x);
 let content;
 if(/^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(x.type))content='<img class="preview" src="'+e(source)+'" alt="'+e(x.name)+'">';
 else if(x.type?.startsWith('video/'))content='<video class="preview" src="'+e(source)+'" controls></video>';
 else if(x.type?.startsWith('audio/'))content='<audio class="preview" src="'+e(source)+'" controls></audio>';
 else if(x.type==='application/pdf')content='<iframe class="file-preview" sandbox src="'+e(source)+'" title="Просмотр PDF"></iframe>';
 else content='<p>Для этого формата доступно скачивание.</p>';
 openDialog(x.name,content+'<div class="toolbar" style="margin-top:20px">'+b('download-file','↓ Скачать файл','data-id="'+e(id)+'"')+'</div>',null,true);
}
let chat=[];
function assistant(){
 openDialog('Помощник планера','<div class="notice">Локальный помощник по командам. Например: «раздел календарь», «тёмная тема», «цвет #28745b», «проверить», «экспорт».</div><div class="assistant-log" id="assistant-log">'+chat.map(m=>'<div class="message '+(m.user?'user-message':'')+'">'+e(m.text)+'</div>').join('')+'</div>'+field('command','Ваша команда','','text',null,true),async data=>{
 const q=data.command.trim().toLowerCase();let response='Не понял команду. Попробуйте: раздел задачи, светлая тема, тёмная тема, цвет #28745b, проверить, восстановить, экспорт.';
 if(q.includes('темная')||q.includes('тёмная')||q.includes('светлая')){
 const next=structuredClone(state);next.settings.theme=q.includes('светлая')?'light':'dark';await commit(next);response='Тема изменена.';
 }else if(q.includes('цвет')){
 const color=q.match(/#[0-9a-f]{6}\b/i)?.[0];if(color){const next=structuredClone(state);next.settings.accent=color;await commit(next);response='Цвет обновлён.'}else response='Укажите цвет в формате #28745b.';
 }else if(q.includes('экспорт')){await exportBackup();response='Копия данных скачана.'}
 else if(q.includes('восстанов')){await commit(repair(state));response='Связи восстановлены.'}
 else if(q.includes('провер')||q.includes('диагност')){const errors=diagnose(state);response=errors.length?errors.join('\n'):'Проверка завершена: связи данных в порядке.'}
 else if(q.includes('раздел')){
 const match=[['глав','home'],['обзор','home'],['календар','cal'],['контент','content'],['задач','tasks'],['снаряж','gear'],['портфол','portfolio'],['аккаун','account'],['профил','account'],['финанс','account'],['настрой','settings']].find(([word])=>q.includes(word));
 if(match){navigate(match[1]);response='Раздел открыт.'}
 }
 chat.push({user:true,text:data.command},{user:false,text:response});chat=chat.slice(-30);
 setTimeout(assistant,0);
 });
 $('#modal button[type=submit]').textContent='Отправить';
}
async function accountHistory(){
 const organizations=state.orgs||[],names=new Map(organizations.map(org=>[cloudOrganizationIdFor(org.id),org.name])),rows=(await Promise.all(organizations.map(org=>loadOrganizationActivity(org.id,200).catch(()=>[])))).flat().sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
 const actionRows=rows.map(item=>{const details=item.details&&typeof item.details==='object'?item.details:{},title=details.title||details.name||details.project||'',description=[item.action,title].filter(Boolean).join(' · '),when=item.created_at?new Date(item.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Дата не указана',organization=names.get(item.organization_id)||'Организация';return '<article class="account-history-row"><span class="account-history-icon">✓</span><div><strong>'+e(description||'Изменение данных')+'</strong><small>'+e(organization)+' · '+e(when)+'</small></div></article>'}).join('');
 openDialog('Вся история изменений','<p class="small-note">Все доступные изменения, сохранённые в облачном журнале организаций.</p><div class="account-history-list">'+(actionRows||'<div class="account-history-empty"><strong>История пока пуста</strong><small>Изменения появятся здесь после синхронизации, создания проектов и действий с доступами.</small></div>')+'</div>',null,true);
}
document.addEventListener('click',async event=>{
 const btn=event.target.closest('[data-action]');if(!btn)return;
 if(btn.dataset.action==='password-toggle'){const input=btn.closest('.password-field-wrap')?.querySelector('input');if(input){const visible=input.type==='password';input.type=visible?'text':'password';btn.textContent=visible?'Скрыть':'Показать';btn.setAttribute('aria-label',visible?'Скрыть пароль':'Показать пароль');btn.setAttribute('aria-pressed',String(visible));}return;}
 if(!state)return;
 const {action,type,id,section,date,tab,filter,year}=btn.dataset;
 try{
 if(action==='release-notes'){openReleaseNotes();return}
 if(action==='owner-profile'){ui.section='account';ui.accountTab='profile';ui.query='';location.hash='account';render();return}
 if(action==='release-accept'){$('#modal').close();return}
 if(action==='release-reload'){location.reload();return}
 if(ui.allowedSections&&['add','edit','delete','archive','toggle-archive','profile','org-profile','org-catalog-add','org-catalog-edit','account-project-create','account-work-create','account-work-edit','account-work-plan-save','appearance','reset','repair'].includes(action)){toast('Изменения в организации выполняет её владелец');return}
 if(action.startsWith('cloud-')){await handleCloudAction(action,cloudAdapter,btn.dataset);return}
 if(action==='org-access'){await openOrganizationAccess(btn.dataset.localId,btn.dataset.organizationName);return}
 if(action.startsWith('org-invite-')||action.startsWith('org-member-')){await handleOrganizationAccessAction(action,btn.dataset);return}
 if(action==='emoji'){const input=btn.closest('form')?.querySelector('[name=emoji]');if(input)input.value=btn.dataset.emoji}
 else if(action==='rubric-preset'){const form=btn.closest('form'),name=form?.querySelector('[name=name]'),emoji=form?.querySelector('[name=emoji]'),color=form?.querySelector('[name=color]'),style=directoryStyle(btn.dataset.name);if(name)name.value=btn.dataset.name||'';if(emoji)emoji.value=btn.dataset.emoji||style.emoji;if(color)color.value=style.color;form?.querySelectorAll('[data-action=rubric-preset]').forEach(item=>item.classList.toggle('is-selected',item===btn));}
 else if(action==='org-logo-remove'){const input=$('#modal [name=logo]'),preview=$('#modal [data-org-logo-preview]'),remove=$('#modal [data-org-logo-remove]'),label=$('#modal [data-org-logo-pick-label]');if(input)input.value='';if(preview)preview.innerHTML='<span>'+icon('building')+'</span>';if(remove)remove.hidden=true;if(label)label.textContent='Загрузить фото'}
 else if(action==='project-cover-remove'){const input=$('#modal [name=coverPhoto]'),typeInput=$('#modal [name=coverPhotoType]'),nameInput=$('#modal [name=coverPhotoName]'),removeInput=$('#modal [name=coverPhotoRemove]'),preview=$('#modal [data-project-cover-preview]'),remove=$('#modal [data-project-cover-remove]'),label=$('#modal [data-project-cover-pick-label]');if(input)input.value='';if(typeInput)typeInput.value='';if(nameInput)nameInput.value='';if(removeInput)removeInput.value='true';if(preview)preview.innerHTML='<span class="project-cover-fallback">Фото проекта появится здесь</span>';if(remove)remove.hidden=true;if(label)label.textContent='Добавить фото'}
 else if(action==='navigate'){document.querySelector('#modal')?.close();navigate(section);}
 else if(action==='account-tab'){ui.accountTab=btn.dataset.tab;render();}
 else if(action==='account-project-select'){ui.accountSelectedProjectId=id;ui.accountProjectOrgId=state.projects.find(p=>p.id===id)?.orgId||ui.accountProjectOrgId;ui.accountSelectedWorkId='';render();}
 else if(action==='account-history'){await accountHistory();}
 else if(action==='security-password'){openPasswordRecoveryDialog(render);}
 else if(action==='control-tab'){ui.controlTab=btn.dataset.tab;render();}
 else if(action==='control-accounts-view'){ui.controlAccountsView=btn.dataset.view||'organizations';render();}
 else if(action==='control-stats-view'){ui.controlStatsView=btn.dataset.view||'access';render();}
 else if(action==='control-stats-refresh'){ui.controlOverviewData=null;render();cloudInitialize().then(()=>loadControlOverviewData(state.orgs)).then(data=>{ui.controlOverviewData=data;render()}).catch(()=>toast('Не удалось обновить статистику'));}
 else if(action==='control-journal-reset'){ui.journalOrgId='';ui.journalActor='';ui.journalAction='';ui.journalPeriod='all';render();}
 else if(action==='control-active-accounts'){openControlActiveAccounts();}
 else if(action==='control-organizations'){openControlOrganizations();}
 else if(action==='control-clients'){openControlClients();}
 else if(action==='control-active-account-edit'){await handleOrganizationAccessAction('org-member-edit',btn.dataset);}
 else if(action==='control-open-accounts'){ui.section='account';ui.accountTab='organizations';location.hash='account';render();}
 else if(action==='client-portal-settings')clientPortalSettings(btn.dataset.id);
 else if(action==='settings-tab'){ui.settingsTab=btn.dataset.tab;render();}
 else if(action==='settings-account'){ui.accountTab=btn.dataset.tab||'overview';navigate('account');}
 else if(action==='settings-nav-show-all'){const next=structuredClone(state);next.settings.hiddenNavigation=[];await commit(next,'Все разделы показаны');}
 else if(action==='settings-nav-secondary'){const next=structuredClone(state),secondary=new Set(['gear','portfolio','control']);next.settings.hiddenNavigation=views.sections.map(row=>row[0]).filter(key=>secondary.has(key));if(secondary.has(ui.section)){ui.section='home';location.hash='home'}await commit(next,'Дополнительные разделы скрыты');}
 else if(action==='settings-nav-default'){const next=structuredClone(state);next.settings.navigation=views.sections.map(row=>row[0]);await commit(next,'Порядок меню сброшен');}
 else if(action==='settings-nav-toggle'){
  const next=structuredClone(state),hidden=new Set(next.settings.hiddenNavigation||[]);if(id==='settings')return;if(hidden.has(id))hidden.delete(id);else hidden.add(id);next.settings.hiddenNavigation=[...hidden];
  if(hidden.has(ui.section)){const target=views.sections.map(x=>x[0]).find(key=>!hidden.has(key)&&key!=='control')||'settings';ui.section=target;location.hash=target;}
  await commit(next,hidden.has(id)?'Раздел скрыт в меню':'Раздел добавлен в меню');
 }
 else if(action==='settings-nav-move'){
  const next=structuredClone(state),order=[...(next.settings.navigation||views.sections.map(x=>x[0]))],from=order.indexOf(id),to=from+(btn.dataset.direction==='up'?-1:1);if(from<0||to<0||to>=order.length)return;[order[from],order[to]]=[order[to],order[from]];next.settings.navigation=order;await commit(next,'Порядок меню сохранён');
 }
 else if(action==='directory-select-all'){const card=btn.closest('[data-directory-card]');card?.querySelectorAll('[data-directory-select]').forEach(input=>{input.checked=true});}
 else if(action==='directory-bulk-hide'||action==='directory-bulk-delete'){const kind=btn.dataset.type,card=btn.closest('[data-directory-card]'),ids=[...card.querySelectorAll('[data-directory-select]:checked')].map(input=>input.dataset.id);if(!ids.length){toast('Выберите значения');return}if(action==='directory-bulk-delete'){confirmDialog('Удалить выбранные значения','Удалить выбранные значения из этого справочника?',async()=>{const next=structuredClone(state);next[kind]=next[kind].filter(item=>!ids.includes(item.id));await commit(next,'Выбранные значения удалены')})}else{const next=structuredClone(state);next[kind]=next[kind].map(item=>ids.includes(item.id)?{...item,hidden:true}:item);await commit(next,'Выбранные значения скрыты')}}
 else if(action==='directory-reset'){confirmDialog('Восстановить стандартные значения','Текущие справочники будут заменены стандартными значениями. Продолжить?',async()=>{const next=structuredClone(state),base=defaults();for(const kind of directoryTypes)next[kind]=structuredClone(base[kind]);await commit(next,'Стандартные значения восстановлены')})}
 else if(action==='directory-export'){const payload={version:1,exportedAt:new Date().toISOString(),directories:Object.fromEntries(directoryTypes.map(kind=>[kind,state[kind]]))};download(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),'tarusov-directories-'+dateKey()+'.json');toast('Справочники экспортированы')}
 else if(action==='account-org-open'){ui.orgId=id;ui.projId=state.projects.find(x=>x.orgId===id&&!x.archived)?.id||'';ui.accountProjectOrgId=id;ui.accountSelectedProjectId='';ui.accountTab='projects';ui.section='account';ui.query='';location.hash='account';render();}
 else if(action==='account-project-create'){ui.orgId=btn.dataset.orgId||'';ui.accountProjectOrgId=ui.orgId;entityForm('projects',null);}
 else if(action==='account-project-open'){const project=state.projects.find(x=>x.id===id&&!x.archived);if(project){ui.orgId=project.orgId;ui.projId=project.id;location.href='./planner.html?project='+encodeURIComponent(project.id);}}
 else if(action==='account-work-create')accountProjectWorkForm(btn.dataset.projectId);
 else if(action==='account-work-edit')accountProjectWorkForm(ui.accountSelectedProjectId,id);
 else if(action==='account-work-select'){ui.accountSelectedWorkId=id;render()}
 else if(action==='account-work-plan-save')await saveAccountWorkPlan(id);
 else if(action==='menu'){$('#sidebar').classList.toggle('open');btn.setAttribute('aria-expanded',String($('#sidebar').classList.contains('open')));}
 else if(action==='menu-close'){$('#sidebar').classList.remove('open');$('[data-action=menu]')?.setAttribute('aria-expanded','false');}
 else if(action==='planner-shoot')location.href='./planner.html?topic='+encodeURIComponent(id)+'&tab=scenes';
 else if(action==='planner-topic-open')location.href='./planner.html?topic='+encodeURIComponent(id);
 else if(action==='add'){ui.newOrgType=btn.dataset.initialType||'organization';entityForm(type,null,date);}
 else if(action==='edit')entityForm(type,id);
 else if(action==='project-option'){const picker=btn.closest('.project-picker');const project=state.projects.find(x=>x.id===id&&!x.archived);if(project&&picker){picker.closest('.project-picker-field').querySelector('[name=projId]').value=project.id;const org=state.orgs.find(x=>x.id===project.orgId);picker.querySelector('summary').innerHTML='<i style="background:'+(validColor(project.color)?project.color:'#c86f4a')+'"></i><span><strong>'+e(project.name)+'</strong><small>'+e(org?.name||'Активный проект')+'</small></span>';picker.removeAttribute('open');picker.querySelectorAll('.project-picker-option').forEach(x=>x.querySelector('b')?.remove());btn.insertAdjacentHTML('beforeend','<b aria-label="Выбран">✓</b>');}}
 else if(action==='script-template'){const text=templates[btn.dataset.template],input=btn.closest('form')?.querySelector('[name=text]');if(input&&text){input.value+=(input.value?'\n\n':'')+text;input.focus();toast('Шаблон добавлен в карточку. Нажмите «Сохранить», чтобы сохранить.')}}
 else if(action==='delete'){
 const text=type==='orgs'?'Организация, все её проекты, контент, приглашения, участники и облачные файлы будут удалены без возможности восстановления. Продолжить?':type==='projects'?'Запись и все связанные проекты, посты, ссылки и файлы будут удалены. Продолжить?':'Удалить эту запись?';
 confirmDialog('Удаление',text,async()=>{await commit(removeEntity(state,type,id),'Запись удалена');if(type==='orgs'&&ui.orgId===id){ui.orgId='';ui.projId=''}if(type==='projects'&&ui.projId===id)ui.projId='';if(type==='projects'&&ui.accountSelectedProjectId===id){ui.accountSelectedProjectId='';ui.accountSelectedWorkId=''}render()});
 }else if(action==='day'){ui.date=date;openDialog('События · '+date,views.dayEventList(state,date)+'<div class="calendar-day-actions"><p class="small-note">Съёмки и публикации создаются внутри темы в разделе «Контент-план».</p>'+b('add','＋ Задача','data-type="tasks" data-date="'+date+'"','primary')+'</div>',null,true)}
 else if(action==='calendar-date'){ui.date=date;ui.calMode='month';navigate('cal')}
 else if(action==='calendar-year'){ui.date=year+'-01-01';ui.calMode='year';render()}
 else if(action==='cal-prev'||action==='cal-next')shiftDate('date',action==='cal-prev'?-1:1,ui.calMode);
 else if(action==='cal-today'){ui.date=dateKey();render()}
 else if(action==='task-filter'){ui.taskFilter=filter;render()}
  else if(action==='gear-view'){ui.gearView=btn.dataset.view||'cards';render()}
  else if(action==='gear-new-category'){
   const gearId=btn.dataset.id||'';
   openDialog('Новая категория',field('name','Название категории','','text',null,true)+field('emoji','Эмодзи','🏷️'),async data=>{
    const name=String(data.name||'').trim();if(!name)throw Error('Введите название категории');if(state.gearCats.some(item=>String(item.name||'').trim().toLowerCase()===name.toLowerCase()))throw Error('Такая категория уже есть');const next=structuredClone(state);next.gearCats.push({id:uid(),name,emoji:String(data.emoji||'🏷️').trim()||'🏷️'});await commit(next,'Категория добавлена');entityForm('gear',gearId||null);
   });
  }
 else if(action==='task-calendar'){ui.date=date;ui.calMode='month';navigate('cal')}
 else if(action==='task-project'){location.href='./planner.html?project='+encodeURIComponent(id)}
 else if(action==='toggle-archive'){ui.archive=!ui.archive;ui.projId='';render()}
 else if(action==='archive'){const next=structuredClone(state);next.projects.find(x=>x.id===id).archived=!ui.archive;await commit(next,'Проект перемещён');ui.projId='';render()}
 else if(action==='appearance')appearance();
 else if(action==='profile')openDialog('Личный профиль',field('name','Имя и фамилия',state.profile.name==='Тарусов'?'Дмитрий Тарусов':state.profile.name||'Дмитрий Тарусов','text',null,true)+'<p class="small-note profile-field-note">Это имя будет отображаться в вашем аккаунте.</p>'+field('email','Контактный email',state.profile.email,'email')+'<p class="small-note profile-field-note">Адрес для связи в профиле. Email для входа в облако указан во вкладке «Безопасность и вход».</p>'+field('phone','Телефон · необязательно',state.profile.phone||'','tel'),async data=>{const next=structuredClone(state);next.profile={...state.profile,...data,name:data.name.trim()};await commit(next,'Личный профиль сохранён')});
 else if(action==='org-profile')organizationProfile(id);
 else if(action==='org-catalog')organizationCatalog(id||ui.orgId);
 else if(action==='org-catalog-add')organizationCatalogEdit(btn.dataset.orgId);
 else if(action==='org-catalog-edit')organizationCatalogEdit(btn.dataset.orgId,id);
 else if(action==='export')await exportBackup();
 else if(action==='error-log-export')download(new Blob([JSON.stringify(getErrorLog(),null,2)],{type:'application/json'}),'tarusov-error-log-'+dateKey()+'.json');
 else if(action==='error-log-clear')confirmDialog('Очистить журнал ошибок','История ошибок на этом устройстве будет удалена.',async()=>{clearErrorLog();render();toast('Журнал ошибок очищен')},'Очистить');
 else if(action==='diagnose'){const errors=diagnose(state),content=errors.length?'<p>Planner нашёл следующие проблемы:</p><ul class="diagnostic-list">'+errors.map(item=>'<li>'+e(item)+'</li>').join('')+'</ul>':'<div class="notice">Проблем не найдено. Структура данных в порядке.</div>';openDialog('Проверка структуры данных',content+'<p class="small-note">Всего записей: '+Object.values(state).filter(Array.isArray).reduce((sum,list)=>sum+list.length,0)+'. Данные хранятся на этом устройстве.</p>')}
 else if(action==='repair'){const errors=diagnose(state);if(!errors.length){openDialog('Проверка структуры данных','<div class="notice">Проблем не найдено. Ничего исправлять не нужно.</div>')}else{openDialog('Устранение проблем','<p>Будут обработаны только эти записи:</p><ul class="diagnostic-list">'+errors.map(item=>'<li>'+e(item)+'</li>').join('')+'</ul><p class="small-note">Перед продолжением рекомендуется скачать резервную копию.</p>',()=>commit(repair(state),'Проблемы устранены'));$('#modal button[type=submit]').textContent='Устранить проблемы'}}
 else if(action==='reset')confirmDialog('Очистка данных','Все данные новой версии на этом устройстве будут удалены. Скачайте резервную копию перед очисткой.',async()=>{await commit(defaults(),'Данные очищены');ui.orgId='';ui.projId='';render()});
 else if(action==='view-file')await viewFile(id);
 else if(action==='download-file'){const x=state.files.find(v=>v.id===id);if(x&&/^data:[^,]*;base64,/.test(x.data)){const raw=atob(x.data.split(',')[1]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));download(new Blob([bytes],{type:x.type||'application/octet-stream'}),x.name)}else if(x?.storagePath){const a=document.createElement('a');a.href=await resolveCloudMediaUrl(x);a.target='_blank';a.rel='noopener';a.download=x.name;a.click()}else throw Error('Файл недоступен')}
 else if(action==='assistant')assistant();
 }catch(err){toast(errorMessage(err))}
});
document.addEventListener('change',async event=>{
 const target=event.target;
 try{
 if(ui.allowedSections&&target.dataset.toggleTask){target.checked=!target.checked;toast('Изменения в организации выполняет её владелец');return}
  if(target.matches('[data-org-logo-upload]')){const file=target.files?.[0];if(!file)return;if(!file.type.startsWith('image/'))throw Error('Выберите файл изображения');if(file.size>15*1024*1024)throw Error('Размер изображения не должен превышать 15 МБ');const bitmap=await createImageBitmap(file),scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();let image=canvas.toDataURL('image/webp',.84);if(!image.startsWith('data:image/webp'))image=canvas.toDataURL('image/png');const hidden=$('#modal [name=logo]'),preview=$('#modal [data-org-logo-preview]'),remove=$('#modal [data-org-logo-remove]'),label=$('#modal [data-org-logo-pick-label]');if(hidden)hidden.value=image;if(preview)preview.innerHTML='<img src="'+e(image)+'" alt="Предпросмотр фото организации">';if(remove)remove.hidden=false;if(label)label.textContent='Заменить фото';target.value='';}
  if(target.matches('[data-gear-photo-upload]')){const file=target.files?.[0];if(!file)return;if(!file.type.startsWith('image/'))throw Error('Выберите файл изображения');if(file.size>15*1024*1024)throw Error('Размер изображения не должен превышать 15 МБ');const bitmap=await createImageBitmap(file),scale=Math.min(1,800/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();let image=canvas.toDataURL('image/webp',.84);if(!image.startsWith('data:image/webp'))image=canvas.toDataURL('image/png');const hidden=$('#modal [name=photo]'),preview=$('#modal [data-gear-photo-preview]'),label=$('#modal [data-gear-photo-label]');if(hidden)hidden.value=image;if(preview)preview.innerHTML='<img src="'+e(image)+'" alt="Предпросмотр фото оборудования">';if(label)label.textContent='Заменить фото';target.value='';}
  if(target.matches('[data-project-cover-upload]')){const file=target.files?.[0];if(!file)return;if(!file.type.startsWith('image/'))throw Error('Выберите файл изображения');if(file.size>15*1024*1024)throw Error('Размер изображения не должен превышать 15 МБ');const optimized=await compressedImage(file,1600,.84),hidden=$('#modal [name=coverPhoto]'),typeInput=$('#modal [name=coverPhotoType]'),nameInput=$('#modal [name=coverPhotoName]'),removeInput=$('#modal [name=coverPhotoRemove]'),preview=$('#modal [data-project-cover-preview]'),remove=$('#modal [data-project-cover-remove]'),label=$('#modal [data-project-cover-pick-label]');if(hidden)hidden.value=optimized.data;if(typeInput)typeInput.value=optimized.type;if(nameInput)nameInput.value=file.name;if(removeInput)removeInput.value='false';if(preview)preview.innerHTML='<img src="'+e(optimized.data)+'" alt="Предпросмотр фото проекта">';if(remove)remove.hidden=false;if(label)label.textContent='Заменить фото';target.value='';}
 if(target.dataset.control){const key=target.dataset.control;ui[key]=target.value;if(key==='orgId'){ui.projId='';ui.archive=false}if(key==='accountProjectOrgId'){ui.accountSelectedProjectId='';ui.accountSelectedWorkId=''}if(key==='accountSelectedProjectId'){ui.accountSelectedWorkId='';ui.accountProjectOrgId=state.projects.find(p=>p.id===target.value)?.orgId||ui.accountProjectOrgId}render()}
 if(target.dataset.directoryColor){const type=target.dataset.type,id=target.dataset.id;if(!validColor(target.value))throw Error('Выберите корректный цвет');const next=structuredClone(state),record=next[type]?.find(item=>item.id===id);if(record){record.color=target.value;await commit(next,'Цвет сохранён')}}
 if(target.dataset.appearanceSetting){const key=target.dataset.appearanceSetting,next=structuredClone(state);next.settings={...next.settings,[key]:['fontSize','navWidth'].includes(key)?Number(target.value):target.value};await commit(next,'Оформление сохранено')}
 if(target.dataset.toggleTask){const next=structuredClone(state),task=next.tasks.find(x=>x.id===target.dataset.toggleTask);if(task){task.done=target.checked;await commit(next,task.done?'Задача выполнена':'Задача возвращена в работу')}}
 if(target.id==='import-data'){
 const file=target.files[0];if(!file)return;
 if(file.size>150*1024*1024)throw Error('Копия слишком большая: максимум 150 МБ');
 const imported=normalize(JSON.parse(await file.text()));target.value="";
 confirmDialog('Импорт данных','Текущие данные будут заменены содержимым файла «'+file.name+'». Продолжить?',async()=>{await commit(imported,'Данные импортированы');ui.orgId='';ui.projId='';render()});
 }
 if(target.id==='directory-import'){
  const file=target.files[0];if(!file)return;const imported=normalizeDirectoriesImport(JSON.parse(await file.text()));target.value='';confirmDialog('Импорт справочников','Текущие справочники будут заменены содержимым файла «'+file.name+'». Продолжить?',async()=>{const next=structuredClone(state);for(const kind of directoryTypes)next[kind]=imported[kind];await commit(next,'Справочники импортированы')});
 }
 if(target.id==='upload-files'){
 const projId=ui.projId;if(!state.projects.some(x=>x.id===projId))throw Error('Выберите проект');
 const files=Array.from(target.files);if(files.some(x=>x.size>20*1024*1024))throw Error('Один из файлов превышает 20 МБ');
 const records=await Promise.all(files.map(async file=>{const optimized=await compressedImage(file);return {id:uid(),projId,name:file.name,type:optimized.type,size:optimized.size,data:optimized.data};}));
 if(!state.projects.some(x=>x.id===projId))throw Error('Проект уже удалён');
 const next=structuredClone(state);next.files.push(...records);await commit(next,'Загружено файлов: '+records.length);
 }
 }catch(err){toast(errorMessage(err));render()}
});
let directoryDrag=null;
function filterDirectories(){const root=document.querySelector('.settings-directories-layout');if(!root)return;const q=root.querySelector('[data-directory-search]')?.value.trim().toLowerCase()||'',mode=root.querySelector('[data-directory-filter]')?.value||'all';root.querySelectorAll('[data-directory-item]').forEach(row=>{const matchesName=!q||row.dataset.directoryName.includes(q),isHidden=row.classList.contains('is-hidden'),matchesMode=mode==='all'||(mode==='hidden'&&isHidden)||(mode==='visible'&&!isHidden);row.hidden=!(matchesName&&matchesMode)})}
document.addEventListener('input',event=>{if(event.target.matches('[data-directory-search]'))filterDirectories();});
document.addEventListener('change',event=>{if(event.target.matches('[data-directory-filter]'))filterDirectories();});
document.addEventListener('dragstart',event=>{const row=event.target.closest('[data-directory-item]');if(!row)return;directoryDrag={type:row.dataset.type,id:row.dataset.id};row.classList.add('is-dragging');event.dataTransfer.effectAllowed='move';});
document.addEventListener('dragend',event=>{event.target.closest('[data-directory-item]')?.classList.remove('is-dragging');directoryDrag=null;});
document.addEventListener('dragover',event=>{if(event.target.closest('[data-directory-item]'))event.preventDefault();});
document.addEventListener('drop',async event=>{const target=event.target.closest('[data-directory-item]');if(!target||!directoryDrag||target.dataset.type!==directoryDrag.type||target.dataset.id===directoryDrag.id)return;event.preventDefault();const next=structuredClone(state),list=next[directoryDrag.type],from=list.findIndex(item=>item.id===directoryDrag.id),to=list.findIndex(item=>item.id===target.dataset.id);if(from<0||to<0)return;const [moved]=list.splice(from,1);list.splice(to,0,moved);await commit(next,'Порядок сохранён');directoryDrag=null;});
 document.addEventListener('input',event=>{const input=event.target;if(!input.matches('[data-project-search]'))return;const q=input.value.trim().toLowerCase();input.closest('.project-picker-menu')?.querySelectorAll('[data-project-option]').forEach(row=>{row.hidden=Boolean(q&&!row.dataset.projectOption.includes(q));});});
let searchTimer;
document.addEventListener('input',event=>{
 if(event.target.dataset.control!=='query')return;
 const value=event.target.value,position=event.target.selectionStart;
 clearTimeout(searchTimer);searchTimer=setTimeout(()=>{ui.query=value;render();const input=$('[data-control=query]');input?.focus();input?.setSelectionRange(position,position)},180);
});
window.addEventListener('hashchange',()=>{const section=location.hash.slice(1);if(section==='content'){location.href='./planner.html';return}if(!state)return;if(section==='account-organizations'){ui.section='account';ui.accountTab='organizations';ui.query='';render();return}if(section==='control'||views.sections.some(x=>x[0]===section)){if(ui.section!==section){ui.section=section;ui.query='';render()}}});
async function init(){
 try{
 const fromInvite=new URLSearchParams(location.search).get('fromInvite')==='1',showReleaseAtStartup=seenReleaseVersion()!==RELEASE_NOTICE_VERSION;
 const result=await openStore();const cleaned=removeMilenaDemo(result.state);state=cleaned.state;if(cleaned.changed)await persist(state);
 if(state.orgs.length){ui.orgId=state.orgs[0].id;ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}
 render();if(showReleaseAtStartup&&!fromInvite)openReleaseNotes();if(result.migrated)toast('Данные предыдущей версии перенесены');cloudInitialize().then(async cloud=>{if(cloud.signedIn&&!fromInvite){try{const hydrated=await hydrateCloudFirst(state);if(hydrated.source==='cloud')await applyCloudState(hydrated.state);else if(hydrated.source==='uploaded'){await applyCloudState(hydrated.state);toast('Рабочее пространство сохранено в облако')}}catch(error){toast(error.message||'Не удалось загрузить данные из облака')}}if(fromInvite&&cloud.signedIn&&cloud.members?.some(member=>member.role==='director')){try{await applyCloudState(await restoreCloudState(state));ui.accountTab='organizations';}catch{}}render();if(cloud.passwordRecovery)openPasswordRecoveryDialog(render);if(cloud.signedIn){loadControlOverviewData(state.orgs).then(data=>{ui.controlOverviewData=data;render()}).catch(()=>{ui.controlOverviewData={available:false,members:[],invitations:[],clientInvitations:[],audit:[]};render()})}}).catch(()=>render());
 if('serviceWorker' in navigator){
  const hadController=Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadController&&!showReleaseAtStartup)openUpdateReady()});
  navigator.serviceWorker.register('./sw.js?v=20261222-project-controls1',{updateViaCache:'none'}).then(registration=>registration.update().catch(()=>{})).catch(()=>toast('Офлайн-кеш недоступен. Приложение продолжает работать онлайн.'));
 }
 }catch(err){$('#app').innerHTML='<div class="boot"><h1>Не удалось открыть хранилище</h1><p>'+e(err.message)+'</p><p>Откройте приложение через локальный сервер в обычном окне браузера.</p><button onclick="location.reload()">Повторить</button></div>'}
}
init();
onStoreUpdate(async()=>{if(!state||busy)return;try{const latest=await openStore();state=latest.state;if(!state.orgs.some(x=>x.id===ui.orgId)){ui.orgId=state.orgs[0]?.id||'';ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}render()}catch{}});
addEventListener('planner-cloud-auth',()=>state&&render());addEventListener('planner-cloud-sync',()=>state&&render());addEventListener('planner-storage-status',()=>state&&render());

document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#modal').open){$('#sidebar')?.classList.remove('open');$('[data-action=menu]')?.setAttribute('aria-expanded','false');}});






