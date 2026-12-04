Warning: truncated output (original token count: 16640)
Total output lines: 394

import {nextProjectColor,validColor} from './project-colors.js?v=20261012-cloud1';
import {defaults,uid,dateKey,normalize,removeEntity,diagnose,repair} from './model.js?v=20261130-settings1';
import {validDate,plannerState} from './planner-model.js?v=20261129-catalog1';
import {openStore,persist,backupState,onStoreUpdate} from './storage.js?v=20261130-orgflow1';
import {markLocalSaved} from './storage-status.js';
import {escape as e,field,timeField,openDialog,toast,safeUrl,button as b,empty} from './ui.js?v=20261127-time4';
import * as views from './views.js?v=20261204-connection-metrics1';
import {templates} from './planning.js?v=20261127-time2';
import {cloudInitialize,queueCloudSync,hydrateCloudImages,resolveCloudMediaUrl,cloudStatus,restoreCloudState} from './cloud-sync.js?v=20261204-sync-recovery2';
import {handleCloudAction,openPasswordRecoveryDialog} from './cloud-ui.js?v=20261204-connection-metrics1';
import {openOrganizationAccess,handleOrganizationAccessAction,isClientInvitationPreview} from './organization-access.js?v=20261204-sync-recovery2';
import {removeMilenaDemo} from './milena-project.js?v=20261130-projectflow2';
import {organizationDefaultsForm,projectDefaultsForm,projectDefaults,readOrganizationDefaults,readProjectDefaults} from './organization-defaults.js?v=20261201-org-defaults';
let state,busy=false;
const initialHash=location.hash.slice(1),ui={section:initialHash==='account-organizations'?'account':views.sections.some(x=>x[0]===initialHash)?initialHash:'home',accountTab:initialHash==='account-organizations'?'organizations':'overview',controlTab:'overview',date:dateKey(),calMode:'month',calFilter:'all',orgId:'',projId:'',archive:false,taskFilter:'all',query:'',portCat:'',gearCat:''};
if(ui.section==='account'&&isClientInvitationPreview())ui.accountTab='organizations';
const $=s=>document.querySelector(s);
const titles={orgs:'Организация',projects:'Проект',tasks:'Задача',gear:'Снаряжение',portfolio:'Работа в портфолио',links:'Ссылка',finances:'Финансовая операция',rubrics:'Рубрика',socials:'Соцсеть',statuses:'Статус',gearCats:'Категория снаряжения',portCats:'Категория портфолио'};
function applyAppearance(){
 document.documentElement.dataset.theme=state.settings.theme;
 document.documentElement.dataset.logoSize=state.settings.logoSize||'large';
 document.documentElement.dataset.density=state.settings.density||'comfortable';
 document.documentElement.dataset.contrast=state.settings.contrast||'standard';
 const rawAccent=String(state.settings.accent||'').toLowerCase(),safeAccent=['#28745b','#7561df','#7054d8','#7055e8','#6237f4'].includes(rawAccent)?'#c86f4a':(rawAccent||'#c86f4a');
 for(const [key,value] of Object.entries({'--accent':safeAccent,'--font':state.settings.fontSize+'px','--sidebar':state.settings.navWidth+'px'}))document.documentElement.style.setProperty(key,value);
}
function render(){
 if(ui.section==='content'){location.replace('./planner.html');return}
 applyAppearance();
 const cloud=cloudStatus(),mayViewControl=!cloud.signedIn||(cloud.members||[]).some(member=>member.role==='owner');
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
 $('#app').innerHTML=views.shell(visibleState,ui,renderers[ui.section](visibleState,ui));
 hydrateCloudImages(document,state);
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
 ui.section=section;ui.query='';location.hash=section;render();
}
const directoryTypes=['rubrics','socials','statuses','gearCats','portCats'];
const choices=(key)=>[['','Не выбрано'],...state[key].filter(x=>!x.hidden).map(x=>[x.id,(x.emoji||'')+' '+x.name])];
function directoryStyle(name){const value=String(name||'').toLowerCase();if(value.includes('instagram'))return {emoji:'📸',color:'#b15c84'};if(value.includes('youtube'))return {emoji:'▶️',color:'#d64d4d'};if(value.includes('telegram'))return {emoji:'✈️',color:'#3c9acb'};if(value.includes('вконтакте')||value==='vk')return {emoji:'💬',color:'#5878b8'};if(value.includes('новост'))return {emoji:'📰',color:'#28745b'};if(value.includes('чернов'))return {emoji:'📝',color:'#9b9b93'};if(value.includes('опублик')||value.includes('готов'))return {emoji:'✅',color:'#28745b'};if(value.includes('камер'))return {emoji:'📷',color:'#28745b'};if(value.includes('объектив'))return {emoji:'🔭',color:'#7561df'};if(value.includes('свет'))return {emoji:'💡',color:'#c58a39'};if(value.includes('свадеб'))return {emoji:'💒',color:'#b15c84'};if(value.includes('видео'))return {emoji:'🎬',color:'#7561df'};return {emoji:'🏷️',color:'#28745b'}}
function projectPicker(value=''){
 const projects=state.projects.filter(x=>!x.archived),selected=projects.find(x=>x.id===value),label=selected?.name||'Не выбран',meta=selected?(state.orgs.find(o=>o.id===selected.orgId)?.name||'Активный проект'):'Выберите проект';
 const rows=projects.length?projects.map(p=>'<button type="button" class="project-picker-option" data-action="project-option" data-id="'+e(p.id)+'" data-project-option="'+e((p.name+' '+(state.orgs.find(o=>o.id===p.orgId)?.name||'')).toLowerCase())+'"><i style="background:'+(validColor(p.color)?p.color:'#c86f4a')+'"></i><span><strong>'+e(p.name)+'</strong><small>'+e(state.orgs.find(o=>o.id===p.orgId)?.name||'Активный проект')+'</small></span>'+(p.id===value?'<b aria-label="Выбран">✓</b>':'')+'</button>').join(''):'<p class="project-picker-empty">Активных проектов пока нет.</p>';
 return '<div class="field project-picker-field"><span class="field-label">Проект</span><input type="hidden" name="projId" value="'+e(value)+'"><details class="project-picker"><summary><i style="background:'+(selected&&validColor(selected.color)?selected.color:'#c86f4a')+'"></i><span><strong>'+e(label)+'</strong><small>'+e(meta)+'</small></span></summary><div class="project-picker-menu"><input type="search" placeholder="Найти проект" aria-label="Найти проект" data-project-search>'+rows+'</div></details></div>';
}
const ORG_CITIES=['Москва','Санкт-Петербург','Новосибирск','Екатеринбург','Казань','Нижний Новгород','Челябинск','Красноярск','Самара','Уфа','Ростов-на-Дону','Краснодар','Омск','Воронеж','Пермь','Волгоград','Тюмень','Саратов','Тольятти','Ижевск','Барнаул','Ульяновск','Иркутск','Хабаровск','Ярославль','Владивосток','Махачкала','Томск','Оренбург','Кемерово','Новокузнецк','Рязань','Астрахань','Пенза','Липецк','Тула','Киров','Чебоксары','Калининград','Курск','Ставрополь','Сочи','Белгород','Сургут','Брянск','Владимир','Архангельск','Мурманск','Тверь','Иваново','Смоленск','Чита','Якутск','Набережные Челны','Магнитогорск','Кострома','Петрозаводск','Вологда','Орёл','Тамбов','Йошкар-Ола','Саранск','Грозный','Нальчик','Элиста','Кызыл','Южно-Сахалинск'];
function orgLogoField(logo=''){
 return '<div class="org-logo-field"><div class="org-logo-preview" data-org-logo-preview>'+(logo?'<img src="'+e(logo)+'" alt="Фото организации">':'<span>⌂</span>')+'</div><div class="org-logo-copy"><strong>Фото организации</strong><small>Логотип или фотография для карточки организации.</small><div class="org-logo-actions"><label class="upload-button"><span data-org-logo-pick-label>'+(logo?'Заменить фото':'Загрузить фото')+'</span><input type="file" accept="image/*" data-org-logo-upload></label>'+b('org-logo-remove','Убрать фото','data-org-logo-remove '+(logo?'':'hidden'),'subtle')+'</div></div><input type="hidden" name="logo" value="'+e(logo)+'"></div>';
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

function orgDetailsForm(x={},typeValue='organization',showType=true){
 const known=ORG_CITIES.includes(x.city),cityValue=known||!x.city?x.city:'__other__',cityOptions=[['','Выберите город'],...ORG_CITIES.map(city=>[city,city]),['__other__','Другой город…']];
 return '<div class="org-profile-form"><section class="org-profile-section"><h3><span>⌂</span> Об организации</h3>'+orgLogoField(x.logo||'')+field('name','Название организации',x.name||'','text',null,true)+(showType?field('type','Тип пространства',typeValue,'text',[['own','Моя организация'],['organization','Другая организация'],['client','Клиент']]):'')+'</section><section class="org-profile-section"><h3><span>✉</span> Контакт и сотрудничество</h3><div class="form-grid">'+field('ownerName','Контактное лицо',x.ownerName||'')+field('ownerRole','Роль / должность',x.ownerRole||'')+'</div>'+orgWorkTypeField(x.workType||'')+field('description','Краткое описание',x.description||'')+'<div class="form-grid">'+field('city','Город',cityValue,'text',cityOptions)+field('phone','Телефон',x.phone||'','tel')+'</div><div data-org-city-custom '+(cityValue==='__other__'?'':'hidden')+'>'+field('cityCustom','Укажите город',known?'':x.city||'')+'</div><div class="form-grid">'+field('email','Email',x.email||'','email')+field('website','Сайт',x.website||'','url')+'</div></section>'+organizationDefaultsForm(x)+'</div>';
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
 if(['orgs','projects'].includes(type))html=type==='orgs'?orgDetailsForm(x,id?(x.type||'organization'):(ui.newOrgType||'organization')):quickProject?'<div class="quick-project-org"><span>Организация</span><strong>'+e(projectOrg?.name||'Не выбрана')+'</strong></div>'+field('name','Название проекта','','text',null,true)+field('description','Краткое описание · необязательно','','textarea')+'<p class="small-note quick-project-note">После создания добавьте работы и составьте план съёмки.</p>':f('name','Название проекта','','text',null,true)+f('description','Краткое описание','')+f('emoji','Значок проекта',x.emoji||'📁')+f('color','Цвет проекта',nextProjectColor(state.projects),'color')+f('archived','Статус проекта',x.archived?'true':'false','text',[['false','Активный'],['true','В архиве']]);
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
 else if(type==='gear')html=f('name','Название оборудования','','text',null,true)+f('catId','Категория','','text',choices('gearCats'))+'<div class="form-grid">'+f('qty','Количество',1,'number',null,true)+f('price','Цена за единицу, ₽',0,'number',null,true)+'</div><div class="form-grid">'+f('status','Состояние',x.status||'ready','text',[['ready','Готово'],['use','Используется'],['service','На обслуживании'],['missing','Нет в наличии']])+f('projId','Проект',x.projId||ui.projId,'text',choices('projects'))+'</div>';
 else if(type==='portfolio')html=f('name','Название работы','','text',null,true)+f('catId','Категория','','text',choices('portCats'))+f('link','Ссылка на работу','','url');
 else if(type==='links')html=f('name','Название','','text',null,true)+f('url','URL','','url',null,true);
 else if(type==='finances')html=f('desc','Описание','','text',null,true)+'<div class="form-grid">'+f('type','Тип','income','text',[['income','Доход'],['expense','Расход']])+f('amount','Сумма, ₽','','number',null,true)+'</div>'+f('date','Дата',dateKey(),'date',null,true);
 else {const directoryPresets={rubrics:[['Новости','📰'],['Бэкстейдж','🎬'],['Кейсы','💼'],['Съёмки','📷'],['Полезное','💡'],['Личные','🌿'],['Портфолио','🎨'],['Анонсы','✨']],socials:[['Telegram','✈️'],['ВКонтакте','💬'],['Instagram','📸'],['YouTube','▶️'],['Rutube','🎞️'],['Дзен','📝']],statuses:[['Черновик',''],['На согласовании','👀'],['Готово','✅'],['Запланировано','📅'],['Опубликовано','🚀'],['Архив','📦']],gearCats:[['Камеры','📷'],['Объективы','🔭'],['Свет','💡'],['Звук','🎙️'],['Стабилизация','🎥'],['Аксессуары','🧰']],portCats:[['Фотосъёмка','📸'],['Видеосъёмка','🎬'],['Монтаж','✂️'],['Реклама','📣'],['Мероприятия','🎉'],['Другое','⭐']]},presets=directoryPresets[type]||[],presetTitle={rubrics:'Готовая рубрика',socials:'Готовая соцсеть',statuses:'Готовый статус',gearCats:'Готовая категория снаряжения',portCats:'Готовая категория портфолио'}[type]||'Готовый вариант';html=f('name','Название','','text',null,true)+(type!=='statuses'?f('emoji','Эмодзи','🏷️'):'')+(['rubrics','socials','statuses','gearCats','portCats'].includes(type)?f('color','Цвет',x.color||'#28745b','color'):'')+(presets.length?'<div class="rubric-preset-picker"><span class="field-label">'+presetTitle+'</span><small>Нажмите на вариант — название и подходящий эмодзи подставятся автоматически.</small><div class="rubric-preset-list">'+presets.map(([name,emoji])=>b('rubric-preset',(emoji?emoji+' ':'')+name,'data-name="'+e(name)+'" data-emoji="'+e(emoji)+'"','rubric-preset-button')).join('')+'</div></div>':'');}
 if(type==='projects'&&!quickProject)html+=projectDefaultsForm(projectOrg,x);
 openDialog(quickProject?'Новый проект':type==='orgs'&&!id?(ui.newOrgType==='client'?'Добавить: Клиент':'Добавить: Другая организация'):(id?'Изменить: ':'Добавить: ')+titles[type],html,async data=>{
 for(const key of Object.keys(data))if(typeof data[key]==='string')data[key]=data[key].trim();
 if(type==='tasks'&&data.customText)data.text=data.customText;
 if(type==='orgs'){readOrgWorkType(data);readOrganizationDefaults(data);}
 if(type==='projects'){if(quickProject)Object.assign(data,{emoji:'📁',color:nextProjectColor(state.projects),archived:'false',...projectDefaults(projectOrg)});else readProjectDefaults(data);}
 if(type==='orgs'&&data.city==='__other__'){data.city=(data.cityCustom||'').trim();delete data.cityCustom;}
 if(type==='tasks'&&data.linkRef){const [kind,relatedId]=data.linkRef.split('|');data.linkType=kind;data.linkId=relatedId;}else if(type==='tasks'){data.linkType='';data.linkId='';}
 for(const key of ['url','link'])if(data[key]&&!safeUrl(data[key]…4640 tokens truncated…(match[1]);response='Раздел открыт.'}
 }
 chat.push({user:true,text:data.command},{user:false,text:response});chat=chat.slice(-30);
 setTimeout(assistant,0);
 });
 $('#modal button[type=submit]').textContent='Отправить';
}
document.addEventListener('click',async event=>{
 const btn=event.target.closest('[data-action]');if(!btn||!state)return;
 const {action,type,id,section,date,tab,filter,year}=btn.dataset;
 try{
 if(ui.allowedSections&&['add','edit','delete','archive','toggle-archive','profile','org-profile','org-catalog-add','org-catalog-edit','account-project-create','account-work-create','account-work-edit','account-work-plan-save','appearance','reset','repair'].includes(action)){toast('Изменения в организации выполняет её владелец');return}
 if(action.startsWith('cloud-')){await handleCloudAction(action,cloudAdapter,btn.dataset);return}
 if(action==='org-access'){await openOrganizationAccess(btn.dataset.localId,btn.dataset.organizationName);return}
 if(action.startsWith('org-invite-')||action.startsWith('org-member-')){await handleOrganizationAccessAction(action,btn.dataset);return}
 if(action==='emoji'){const input=btn.closest('form')?.querySelector('[name=emoji]');if(input)input.value=btn.dataset.emoji}
 else if(action==='rubric-preset'){const form=btn.closest('form'),name=form?.querySelector('[name=name]'),emoji=form?.querySelector('[name=emoji]'),color=form?.querySelector('[name=color]'),style=directoryStyle(btn.dataset.name);if(name)name.value=btn.dataset.name||'';if(emoji)emoji.value=btn.dataset.emoji||style.emoji;if(color)color.value=style.color;form?.querySelectorAll('[data-action=rubric-preset]').forEach(item=>item.classList.toggle('is-selected',item===btn));}
 else if(action==='org-logo-remove'){const input=$('#modal [name=logo]'),preview=$('#modal [data-org-logo-preview]'),remove=$('#modal [data-org-logo-remove]'),label=$('#modal [data-org-logo-pick-label]');if(input)input.value='';if(preview)preview.innerHTML='<span>⌂</span>';if(remove)remove.hidden=true;if(label)label.textContent='Загрузить фото'}
 else if(action==='navigate')navigate(section);
 else if(action==='account-tab'){ui.accountTab=btn.dataset.tab;render();}
 else if(action==='control-tab'){ui.controlTab=btn.dataset.tab;render();}
 else if(action==='control-open-accounts'){ui.section='account';ui.accountTab='organizations';location.hash='account';render();}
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
 else if(action==='account-org-open'){ui.orgId=id;ui.projId=state.projects.find(x=>x.orgId===id&&!x.archived)?.id||'';navigate('content');}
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
 const text=['orgs','projects'].includes(type)?'Запись и все связанные проекты, посты, ссылки и файлы будут удалены. Продолжить?':'Удалить эту запись?';
 confirmDialog('Удаление',text,async()=>{await commit(removeEntity(state,type,id),'Запись удалена');if(type==='orgs'&&ui.orgId===id){ui.orgId='';ui.projId=''}if(type==='projects'&&ui.projId===id)ui.projId='';render()});
 }else if(action==='day'){ui.date=date;openDialog('События · '+date,views.dayEventList(state,date)+'<div class="calendar-day-actions"><p class="small-note">Съёмки и публикации создаются внутри темы в разделе «Контент-план».</p>'+b('add','＋ Задача','data-type="tasks" data-date="'+date+'"','primary')+'</div>',null,true)}
 else if(action==='calendar-date'){ui.date=date;ui.calMode='month';navigate('cal')}
 else if(action==='calendar-year'){ui.date=year+'-01-01';ui.calMode='year';render()}
 else if(action==='cal-prev'||action==='cal-next')shiftDate('date',action==='cal-prev'?-1:1,ui.calMode);
 else if(action==='cal-today'){ui.date=dateKey();render()}
 else if(action==='task-filter'){ui.taskFilter=filter;render()}
 else if(action==='task-calendar'){ui.date=date;ui.calMode='month';navigate('cal')}
 else if(action==='task-project'){location.href='./planner.html?project='+encodeURIComponent(id)}
 else if(action==='toggle-archive'){ui.archive=!ui.archive;ui.projId='';render()}
 else if(action==='archive'){const next=structuredClone(state);next.projects.find(x=>x.id===id).archived=!ui.archive;await commit(next,'Проект перемещён');ui.projId='';render()}
 else if(action==='appearance')appearance();
 else if(action==='profile')openDialog('Личный профиль',field('name','Имя и фамилия',state.profile.name==='Тарусов'?'Дмитрий Тарусов':state.profile.name||'Дмитрий Тарусов','text',null,true)+'<p class="small-note profile-field-note">Это имя будет отображаться в вашем аккаунте.</p>'+field('email','Email',state.profile.email,'email')+'<p class="small-note profile-field-note">Используется для входа и уведомлений. Можно добавить позже.</p>'+field('phone','Телефон · необязательно',state.profile.phone||'','tel'),async data=>{const next=structuredClone(state);next.profile={...state.profile,...data,name:data.name.trim()};await commit(next,'Личный профиль сохранён')});
 else if(action==='org-profile')organizationProfile(id);
 else if(action==='org-catalog')organizationCatalog(id||ui.orgId);
 else if(action==='org-catalog-add')organizationCatalogEdit(btn.dataset.orgId);
 else if(action==='org-catalog-edit')organizationCatalogEdit(btn.dataset.orgId,id);
 else if(action==='export')await exportBackup();
 else if(action==='diagnose'){const errors=diagnose(state),content=errors.length?'<p>Planner нашёл следующие проблемы:</p><ul class="diagnostic-list">'+errors.map(item=>'<li>'+e(item)+'</li>').join('')+'</ul>':'<div class="notice">Проблем не найдено. Структура данных в порядке.</div>';openDialog('Проверка структуры данных',content+'<p class="small-note">Всего записей: '+Object.values(state).filter(Array.isArray).reduce((sum,list)=>sum+list.length,0)+'. Данные хранятся на этом устройстве.</p>')}
 else if(action==='repair'){const errors=diagnose(state);if(!errors.length){openDialog('Проверка структуры данных','<div class="notice">Проблем не найдено. Ничего исправлять не нужно.</div>')}else{openDialog('Устранение проблем','<p>Будут обработаны только эти записи:</p><ul class="diagnostic-list">'+errors.map(item=>'<li>'+e(item)+'</li>').join('')+'</ul><p class="small-note">Перед продолжением рекомендуется скачать резервную копию.</p>',()=>commit(repair(state),'Проблемы устранены'));$('#modal button[type=submit]').textContent='Устранить проблемы'}}
 else if(action==='reset')confirmDialog('Очистка данных','Все данные новой версии на этом устройстве будут удалены. Скачайте резервную копию перед очисткой.',async()=>{await commit(defaults(),'Данные очищены');ui.orgId='';ui.projId='';render()});
 else if(action==='view-file')await viewFile(id);
 else if(action==='download-file'){const x=state.files.find(v=>v.id===id);if(x&&/^data:[^,]*;base64,/.test(x.data)){const raw=atob(x.data.split(',')[1]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));download(new Blob([bytes],{type:x.type||'application/octet-stream'}),x.name)}else if(x?.storagePath){const a=document.createElement('a');a.href=await resolveCloudMediaUrl(x);a.target='_blank';a.rel='noopener';a.download=x.name;a.click()}else throw Error('Файл недоступен')}
 else if(action==='assistant')assistant();
 }catch(err){toast(err.message)}
});
document.addEventListener('change',async event=>{
 const target=event.target;
 try{
 if(ui.allowedSections&&target.dataset.toggleTask){target.checked=!target.checked;toast('Изменения в организации выполняет её владелец');return}
 if(target.matches('[data-org-logo-upload]')){const file=target.files?.[0];if(!file)return;if(!file.type.startsWith('image/'))throw Error('Выберите файл изображения');if(file.size>15*1024*1024)throw Error('Размер изображения не должен превышать 15 МБ');const bitmap=await createImageBitmap(file),scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();let image=canvas.toDataURL('image/webp',.84);if(!image.startsWith('data:image/webp'))image=canvas.toDataURL('image/png');const hidden=$('#modal [name=logo]'),preview=$('#modal [data-org-logo-preview]'),remove=$('#modal [data-org-logo-remove]'),label=$('#modal [data-org-logo-pick-label]');if(hidden)hidden.value=image;if(preview)preview.innerHTML='<img src="'+e(image)+'" alt="Предпросмотр фото организации">';if(remove)remove.hidden=false;if(label)label.textContent='Заменить фото';target.value='';}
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
 const records=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({id:uid(),projId,name:file.name,type:file.type,size:file.size,data:reader.result});reader.onerror=()=>reject(Error('Не удалось прочитать '+file.name));reader.readAsDataURL(file)})));
 if(!state.projects.some(x=>x.id===projId))throw Error('Проект уже удалён');
 const next=structuredClone(state);next.files.push(...records);await commit(next,'Загружено файлов: '+records.length);
 }
 }catch(err){toast(err.message);render()}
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
window.addEventListener('hashchange',()=>{const section=location.hash.slice(1);if(section==='content'){location.href='./planner.html';return}if(!state)return;if(section==='account-organizations'){ui.section='account';ui.accountTab='organizations';ui.query='';render();return}if(views.sections.some(x=>x[0]===section)&&ui.section!==section){ui.section=section;ui.query='';render()}});
async function init(){
 try{
 const fromInvite=new URLSearchParams(location.search).get('fromInvite')==='1';
 const result=await openStore();const cleaned=removeMilenaDemo(result.state);state=cleaned.state;if(cleaned.changed)await persist(state);
 if(state.orgs.length){ui.orgId=state.orgs[0].id;ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}
 render();if(result.migrated)toast('Данные предыдущей версии перенесены');cloudInitialize().then(async cloud=>{if(fromInvite&&cloud.signedIn&&cloud.members?.some(member=>member.role==='director')){try{await applyCloudState(await restoreCloudState(state));ui.accountTab='organizations';}catch{}}render();if(cloud.passwordRecovery)openPasswordRecoveryDialog(render)}).catch(()=>render());
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>toast('Офлайн-кеш недоступен. Приложение продолжает работать онлайн.'));
 }catch(err){$('#app').innerHTML='<div class="boot"><h1>Не удалось открыть хранилище</h1><p>'+e(err.message)+'</p><p>Откройте приложение через локальный сервер в обычном окне браузера.</p><button onclick="location.reload()">Повторить</button></div>'}
}
init();
onStoreUpdate(async()=>{if(!state||busy)return;try{const latest=await openStore();state=latest.state;if(!state.orgs.some(x=>x.id===ui.orgId)){ui.orgId=state.orgs[0]?.id||'';ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}render()}catch{}});
addEventListener('planner-cloud-auth',()=>state&&render());addEventListener('planner-cloud-sync',()=>state&&render());addEventListener('planner-storage-status',()=>state&&render());

document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#modal').open){$('#sidebar')?.classList.remove('open');$('[data-action=menu]')?.setAttribute('aria-expanded','false');}});


