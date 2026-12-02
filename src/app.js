Warning: truncated output (original token count: 14338)
Total output lines: 379

import {generalShoots,nextProjectColor,validColor} from './project-colors.js?v=20261012-cloud1';
import {defaults,uid,dateKey,normalize,removeEntity,diagnose,repair} from './model.js?v=20261130-settings1';
import {validDate,plannerState} from './planner-model.js?v=20261129-catalog1';
import {openStore,persist,backupState,onStoreUpdate} from './storage.js?v=20261130-orgflow1';
import {markLocalSaved} from './storage-status.js';
import {escape as e,field,timeField,openDialog,toast,safeUrl,button as b,empty} from './ui.js?v=20261127-time4';
import * as views from './views.js?v=20261201-project-layout1';
import {content,platforms,selectedPosts} from './content.js?v=20261130-orgflow1';
import {publicationForm,templates,moscowDate} from './planning.js?v=20261127-time2';
import {cloudInitialize,queueCloudSync,hydrateCloudImages,resolveCloudMediaUrl,cloudStatus} from './cloud-sync.js?v=20261130-settings1';
import {handleCloudAction} from './cloud-ui.js?v=20261130-settings1';
import {openOrganizationAccess,handleOrganizationAccessAction,isClientInvitationPreview} from './organization-access.js?v=20261202-access-directory1';
import {removeMilenaDemo} from './milena-project.js?v=20261130-projectflow2';
import {organizationDefaultsForm,projectDefaultsForm,projectDefaults,readOrganizationDefaults,readProjectDefaults} from './organization-defaults.js?v=20261201-org-defaults';
let state,busy=false;
const initialHash=location.hash.slice(1),ui={section:initialHash==='account-organizations'?'account':views.sections.some(x=>x[0]===initialHash)?initialHash:'home',accountTab:initialHash==='account-organizations'?'organizations':'overview',date:dateKey(),postDate:moscowDate(),calMode:'month',calFilter:'all',orgId:'',projId:'',postTab:'cal',archive:false,taskFilter:'all',query:'',postStatus:'',portCat:'',gearCat:'',postSocial:''};
if(ui.section==='account'&&isClientInvitationPreview())ui.accountTab='organizations';
const $=s=>document.querySelector(s);
const titles={shoots:'Съёмка',orgs:'Организация',projects:'Проект',posts:'Материал',tasks:'Задача',gear:'Снаряжение',portfolio:'Работа в портфолио',links:'Ссылка',finances:'Финансовая операция',rubrics:'Рубрика',socials:'Соцсеть',statuses:'Статус',gearCats:'Категория снаряжения',portCats:'Категория портфолио'};
function applyAppearance(){
 document.documentElement.dataset.theme=state.settings.theme;
 document.documentElement.dataset.logoSize=state.settings.logoSize||'large';
 document.documentElement.dataset.density=state.settings.density||'comfortable';
 document.documentElement.dataset.contrast=state.settings.contrast||'standard';
 const rawAccent=String(state.settings.accent||'').toLowerCase(),safeAccent=['#28745b','#7561df','#7054d8','#7055e8','#6237f4'].includes(rawAccent)?'#c86f4a':(rawAccent||'#c86f4a');
 for(const [key,value] of Object.entries({'--accent':safeAccent,'--font':state.settings.fontSize+'px','--sidebar':state.settings.navWidth+'px'}))document.documentElement.style.setProperty(key,value);
}
function render(){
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
 const renderers={home:views.home,cal:views.calendar,content,tasks:views.tasks,gear:views.gear,portfolio:views.portfolio,account:views.account,control:views.control,settings:views.settings};
 $('#app').innerHTML=views.shell(visibleState,ui,renderers[ui.section](visibleState,ui));
 hydrateCloudImages(document,state);
}
async function commit(next,message='Сохранено'){
 if(busy)throw Error('Дождитесь сохранения текущего изменения');
 busy=true;try{await backupState(state,'Перед изменением данных');await persist(next);markLocalSaved();state=next;render();queueCloudSync(state,applyCloudMetadata);if(message)toast(message)}finally{busy=false}
}
async function applyCloudMetadata(synced){if(!state)return;const next=structuredClone(state),paths=new Map(synced.files.filter(x=>x.storagePath).map(x=>[x.id,x.storagePath]));next.files.forEach(file=>{if(paths.has(file.id))file.storagePath=paths.get(file.id)});await persist(next);state=next;render()}
async function applyCloudState(next){await persist(next);state=next;if(!state.orgs.some(x=>x.id===ui.orgId)){ui.orgId=state.orgs[0]?.id||'';ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}render()}
const cloudAdapter={getState:()=>state,applyState:applyCloudState,render:()=>state&&render()};
function navigate(section){
 if(ui.allowedSections&&!ui.allowedSections.includes(section)){toast('Этот раздел не открыт владельцем организации');return}
 if(section==='content'){location.href='./planner.html';return}
 ui.section=section;ui.query='';location.hash=section;render();
}
const choices=(key)=>[['','Не выбрано'],...state[key].map(x=>[x.id,(x.emoji||'')+' '+x.name])];
function projectPicker(value=''){
 const projects=state.projects.filter(x=>!x.archived),selected=projects.find(x=>x.id===value),label=selected?.name||'Не выбран',meta=selected?(state.orgs.find(o=>o.id===selected.orgId)?.name||'Активный проект'):'Выберите проект';
 const rows=projects.length?projects.map(p=>'<button type="button" class="project-picker-option" data-action="project-option" data-id="'+e(p.id)+'" data-project-option="'+e((p.name+' '+(state.orgs.find(o=>o.id===p.orgId)?.name||'')).toLowerCase())+'"><i style="background:'+(validColor(p.color)?p.color:'#c86f4a')+'"></i><span><strong>'+e(p.name)+'</strong><small>'+e(state.orgs.find(o=>o.id===p.orgId)?.name||'Активный проект')+'</small></span>'+(p.id===value?'<b aria-label="Выбран">✓</b>':'')+'</button>').join(''):'<p class="project-picker-empty">Активных проектов пока нет.</p>';
 return '<div class="field project-picker-field"><span class="field-label">Проект</span><input type="hidden" name="projId" value="'+e(value)+'"><details class="project-picker"><summary><i style="background:'+(selected&&validColor(selected.color)?selected.color:'#c86f4a')+'"></i><span><strong>'+e(label)+'</strong><small>'+e(meta)+'</small></span></summary><div class="project-picker-menu"><input type="search" placeholder="Найти проект" aria-label="Найти проект" data-project-search>'+rows+'</div></details></div>';
}
const ORG_CITIES=['Москва','Санкт-Петербург','Новосибирск','Екатеринбург','Казань','Нижний Новгород','Челябинск','Красноярск','Самара','Уфа','Ростов-на-Дону'…10338 tokens truncated…ь записи без родительского проекта или организации и восстановить справочники? Перед восстановлением рекомендуем экспортировать данные.',()=>commit(repair(state),'Связи восстановлены'));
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
 if(target.dataset.toggleTask){const next=structuredClone(state),task=next.tasks.find(x=>x.id===target.dataset.toggleTask);if(task){task.done=target.checked;await commit(next,task.done?'Задача выполнена':'Задача возвращена в работу')}}
 if(target.id==='import-data'){
 const file=target.files[0];if(!file)return;
 if(file.size>150*1024*1024)throw Error('Копия слишком большая: максимум 150 МБ');
 const imported=normalize(JSON.parse(await file.text()));target.value="";
 confirmDialog('Импорт данных','Текущие данные будут заменены содержимым файла «'+file.name+'». Продолжить?',async()=>{await commit(imported,'Данные импортированы');ui.orgId='';ui.projId='';render()});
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
document.addEventListener('input',event=>{const input=event.target;if(!input.matches('[data-project-search]'))return;const q=input.value.trim().toLowerCase();input.closest('.project-picker-menu')?.querySelectorAll('[data-project-option]').forEach(row=>{row.hidden=Boolean(q&&!row.dataset.projectOption.includes(q));});});
let searchTimer;
document.addEventListener('input',event=>{
 if(event.target.dataset.control!=='query')return;
 const value=event.target.value,position=event.target.selectionStart;
 clearTimeout(searchTimer);searchTimer=setTimeout(()=>{ui.query=value;render();const input=$('[data-control=query]');input?.focus();input?.setSelectionRange(position,position)},180);
});
window.addEventListener('hashchange',()=>{const section=location.hash.slice(1);if(section==='content'){location.href='./planner.html';return}if(!state)return;if(section==='account-organizations'){ui.section='account';ui.accountTab='organizations';ui.query='';render();return}if(views.sections.some(x=>x[0]===section)&&ui.section!==section){ui.section=section;ui.query='';render()}});
let overviewDate=moscowDate();
function refreshOverviewDate(){const current=moscowDate();if(current!==overviewDate){overviewDate=current;if(state&&ui.section==='content')render()}}
setInterval(refreshOverviewDate,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshOverviewDate()});
async function init(){
 try{
 const result=await openStore();const cleaned=removeMilenaDemo(result.state);state=cleaned.state;if(cleaned.changed)await persist(state);
 if(state.orgs.length){ui.orgId=state.orgs[0].id;ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}
 render();if(result.migrated)toast('Данные предыдущей версии перенесены');cloudInitialize().then(()=>render()).catch(()=>render());
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>toast('Офлайн-кеш недоступен. Приложение продолжает работать онлайн.'));
 }catch(err){$('#app').innerHTML='<div class="boot"><h1>Не удалось открыть хранилище</h1><p>'+e(err.message)+'</p><p>Откройте приложение через локальный сервер в обычном окне браузера.</p><button onclick="location.reload()">Повторить</button></div>'}
}
init();
onStoreUpdate(async()=>{if(!state||busy)return;try{const latest=await openStore();state=latest.state;if(!state.orgs.some(x=>x.id===ui.orgId)){ui.orgId=state.orgs[0]?.id||'';ui.projId=state.projects.find(x=>x.orgId===ui.orgId&&!x.archived)?.id||''}render()}catch{}});
addEventListener('planner-cloud-auth',()=>state&&render());addEventListener('planner-cloud-sync',()=>state&&render());addEventListener('planner-storage-status',()=>state&&render());

document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#modal').open){$('#sidebar')?.classList.remove('open');$('[data-action=menu]')?.setAttribute('aria-expanded','false');}});

