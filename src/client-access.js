// Client portal entrypoint.
import {cloudConfig} from './cloud-config.js';
import {escape as escapeHtml,pretty} from './ui.js?v=20261127-time4';
import {shell,calendar,tasks,portfolio,shootList,monthGrid} from './views.js?v=20261206-site-recovery3';
import {view as plannerWorkspaceView} from './planner-view.js?v=20261130-projectflow2';
import {dateKey} from './model.js?v=20261130-account21';
import {generalShoots} from './project-colors.js?v=20261127-brand43';
import {errorMessage} from './error-messages.js';
import {startImageOptimization} from './image-optimization.js';

const sessionKey='planner-client-access-sessions';
const fallbackSessionKey=sessionKey+'-tab';
const inviteKey='planner-client-pending-invite';
const root=document.querySelector('#client-access');
startImageOptimization();
const labels={projects:'Проекты',shoots:'Съёмки и расписание',content:'Контент-план',publications:'Публикации',comments:'Комментарии и согласование'};
let sessions=[];
let busy=false;
let rows=[];
let identityRows=[];
let activeSection='home';
let activeProject='';
let clientPlannerTab='plan';
let clientTopicId='';
let ui={section:'home',date:dateKey(),calMode:'month',calFilter:'all',orgId:'',projId:'',archive:false,query:'',taskFilter:'all',portCat:'',gearCat:'',allowedSections:[]};

async function post(path,body){
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),12000);
 let response;
 try{
  response=await fetch(cloudConfig.supabaseUrl+path,{
   method:'POST',headers:{apikey:cloudConfig.publishableKey,'Content-Type':'application/json'},
   body:JSON.stringify(body),cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal,
  });
 }catch(error){
  if(error?.name==='AbortError')throw Error('Сервер отвечает слишком долго. Проверьте интернет и повторите загрузку.');
  throw Error('Не удалось подключиться к серверу. Проверьте интернет и повторите загрузку.');
 }finally{clearTimeout(timeout)}
 const text=await response.text();
 let data=null;
 if(text){try{data=JSON.parse(text)}catch{throw Error('Сервер вернул неожиданный ответ.')}}
 if(!response.ok){const error=Error(errorMessage({status:response.status,message:data?.message||data?.msg||data?.error_description||''},'Не удалось выполнить запрос.'));error.status=response.status;throw error;}
 return data;
}

function readSessions(){
 try{
  const saved=JSON.parse(localStorage.getItem(sessionKey)||'[]');
  return Array.isArray(saved)?[...new Set(saved.filter(value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)))].slice(0,50):[];
 }catch{
  try{const saved=JSON.parse(sessionStorage.getItem(fallbackSessionKey)||'[]');return Array.isArray(saved)?saved.filter(value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)).slice(0,50):[]}catch{return []}
 }
}
function saveSessions(){
 sessions=[...new Set(sessions)].slice(-50);
 try{
  if(sessions.length)localStorage.setItem(sessionKey,JSON.stringify(sessions));else localStorage.removeItem(sessionKey);
  sessionStorage.removeItem(fallbackSessionKey);
 }catch{
  if(sessions.length)sessionStorage.setItem(fallbackSessionKey,JSON.stringify(sessions));else sessionStorage.removeItem(fallbackSessionKey);
 }
}
function projectId(row){
 return row.project_id||row.data?.project?.id||row.data?.shoots?.[0]?.projId||row.data?.tasks?.[0]?.projId||row.data?.topics?.[0]?.projId||row.project||'';
}
function makeState(){
 const organizationName=rows[0]?.organization||'Организация';
 const portal=rows[0]?.portal_settings||{};
 const organizationId='client-org-'+organizationName.toLowerCase().replace(/[^a-zа-яё0-9]+/gi,'-');
 const projects=rows.map(row=>({
  ...(row.data?.project||{}),id:projectId(row),orgId:organizationId,name:row.data?.project?.name||row.project||'Проект',
  description:row.data?.project?.description||'',color:row.data?.project?.color||'#c86f4a',archived:false,
 })).filter(project=>project.id);
 if(!projects.some(project=>project.id===activeProject))activeProject=projects[0]?.id||'';
 const unique=(items,key='id')=>[...new Map(items.filter(Boolean).map(item=>[item?.[key]||JSON.stringify(item),item])).values()];
 const selectedRows=rows.filter(row=>projectId(row)===activeProject);
 const allData=rows.map(row=>row.data||{});
 const selectedData=selectedRows[0]?.data||{};
 const merge=(key)=>unique(allData.flatMap(data=>Array.isArray(data[key])?data[key]:[]));
 const topics=merge('topics'),works=merge('works');
 const project=projects.find(item=>item.id===activeProject);
 const organization={id:organizationId,name:organizationName,type:'organization',ownerName:rows[0]?.owner_name||selectedData.ownerName||'',description:'Рабочее пространство организации',portalAppearance:portal};
 const clientName=rows[0]?.client_name||identityRows.find(row=>row.project_id===project?.id)?.client_name||'';
 const ownerName=rows[0]?.owner_name||selectedData.ownerName||organization.ownerName||'Даниил';
 const profile={name:clientName||ownerName,org:organizationName,email:'',canViewControlCenter:false};
 const state={
  version:2,orgs:[organization],projects,shoots:merge('shoots'),tasks:merge('tasks'),posts:merge('posts'),
  links:merge('links'),files:merge('files'),gear:[],gearCats:[],portfolio:merge('portfolio'),portCats:[],finances:[],
  socials:merge('socials'),rubrics:merge('rubrics'),statuses:merge('statuses'),
  settings:{theme:'light',accent:portal.accent||'#c86f4a',fontSize:15,navWidth:236,navigation:['home','cal','content','tasks','portfolio','account'],hiddenNavigation:[]},
  profile,planner:{version:1,topics,works,folders:[],catalog:[]},
 };
 const permissions=[...new Set(rows.flatMap(row=>row.permissions||[]))];
 const allowed=['home','account'];
 if(permissions.includes('shoots')&&portal.sections?.calendar!==false)allowed.push('cal','tasks');
 if(permissions.some(permission=>['content','publications','comments'].includes(permission))&&portal.sections?.content!==false)allowed.push('content');
 if(permissions.includes('projects')&&state.portfolio.length&&portal.sections?.projects!==false)allowed.push('portfolio');
 ui.allowedSections=allowed;ui.orgId=organizationId;ui.projId=activeProject;
 return {state,permissions,selectedData,ownerName,clientName,organizationName};
}
function greeting(name){
 const hour=new Date().getHours();
 const phrase=hour>=5&&hour<12?'Бодрое утро':hour>=12&&hour<18?'Бодрый день':hour>=18&&hour<23?'Бодрый вечер':'Бодрой ночи';
 const first=String(name||'').trim().split(/\s+/)[0]||'Даниил';
 return phrase+', '+first+'!';
}
function projectArtwork(project,state){
 const initials=String(project.name||'').trim().split(/\s+/).slice(0,2).map(word=>word[0]||'').join('').toUpperCase()||'TP';
 const image=(state?.files||[]).find(file=>file.id===project.coverFileId&&file.storagePath);
 return '<div class="client-project-art" style="--client-project-color:'+escapeHtml(project.color||'#c86f4a')+'">'+(image?'<img data-client-media="'+escapeHtml(image.id)+'" alt="Обложка проекта '+escapeHtml(project.name)+'">':'<span>'+escapeHtml(project.icon||'◈')+'</span><strong>'+escapeHtml(initials)+'</strong>')+'<small>'+escapeHtml(project.stage||'ПРОЕКТ ОРГАНИЗАЦИИ')+'</small></div>';
}
function mediaGallery(state,projectId){
 const files=state.files.filter(file=>file.projId===projectId&&file.storagePath&&file.id!==state.projects.find(item=>item.id===projectId)?.coverFileId).slice(0,8);
 return files.length?'<section class="client-photo-gallery"><div class="card-header"><div><h2>Материалы проекта</h2><p class="small-note">Фото и изображения, доступные по приглашению.</p></div></div><div>'+files.map(file=>'<figure><img data-client-media="'+escapeHtml(file.id)+'" alt="'+escapeHtml(file.name||'Материал проекта')+'" loading="lazy"><figcaption>'+escapeHtml(file.name||'Материал проекта')+'</figcaption></figure>').join('')+'</div></section>':'';
}
function projectPage(state,selectedData){
 const project=state.projects.find(item=>item.id===activeProject),shoots=generalShoots(state).filter(item=>item.projId===activeProject),topics=state.planner.topics.filter(item=>item.projId===activeProject),works=state.planner.works.filter(item=>item.projId===activeProject);
 const cards=state.projects.map(item=>'<article class="account-project-card client-project-card '+(item.id===activeProject?'is-selected':'')+'" data-client-project-card="'+escapeHtml(item.id)+'">'+projectArtwork(item,state)+'<div><strong>'+escapeHtml(item.name)+'</strong><small>'+escapeHtml(item.description||state.orgs[0]?.name||'Проект организации')+'</small><div class="client-project-stats"><span>'+topics.filter(topic=>topic.projId===item.id).length+' тем</span><span>'+shoots.filter(shoot=>shoot.projId===item.id).length+' съёмок</span><span>'+works.filter(work=>work.projId===item.id).length+' работ</span></div></div><span class="account-project-state">'+(item.id===activeProject?'Выбран':'Открыть')+'</span></article>').join('');
 if(!project)return '<section class="account-panel"><div class="account-panel-header"><div><h2>Проекты организации</h2><p class="subtitle">Проекты, доступные по вашей ссылке.</p></div></div><div class="client-project-list">'+(cards||'<p class="client-empty">По этому приглашению пока нет доступных проектов.</p>')+'</div></section>';
 const permissions=rows.find(row=>projectId(row)===project.id)?.permissions||[];
 const shotCount=shoots.length+(permissions.includes('shoots')?state.tasks.filter(item=>item.projId===project.id).length:0);
 return '<section class="account-panel client-project-detail"><div class="account-panel-header"><div><span class="eyebrow">'+escapeHtml(state.orgs[0]?.name||'ОРГАНИЗАЦИЯ')+'</span><h2>'+escapeHtml(project.name)+'</h2><p class="subtitle">'+escapeHtml(project.description||'Рабочее пространство проекта')+'</p></div><span class="account-project-state">Доступ открыт</span></div>'+projectArtwork(project,state)+mediaGallery(state,project.id)+'<div class="client-project-detail-grid"><article><small>ЭТАП</small><strong>'+escapeHtml(project.stage||'В работе')+'</strong></article><article><small>ТЕМЫ</small><strong>'+topics.length+'</strong></article><article><small>СЪЁМКИ И ЗАДАЧИ</small><strong>'+shotCount+'</strong></article><article><small>РАБОТЫ ПРОЕКТА</small><strong>'+works.length+'</strong></article></div>'+(project.startDate||project.endDate?'<p class="client-project-dates">'+escapeHtml([project.startDate&&'Начало: '+pretty(project.startDate),project.endDate&&'Плановое завершение: '+pretty(project.endDate)].filter(Boolean).join(' · '))+'</p>':'')+'<div class="client-project-list"><h3>Проекты организации</h3>'+cards+'</div></section>';
}
function homePage(state,ownerName){
 const project=state.projects.find(item=>item.id===activeProject),shoots=generalShoots(state).filter(item=>item.projId===activeProject),today=dateKey(),upcoming=shoots.filter(item=>item.date>=today).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||''))),activeTasks=state.tasks.filter(item=>item.projId===activeProject&&!item.done),todayShoots=shoots.filter(item=>item.date===today).length;
 const card=(title,body,action='')=>'<section class="card"><div class="card-header"><h2>'+title+'</h2>'+action+'</div>'+body+'</section>';
 const stats='<div class="stats home-stats"><article class="stat"><div class="stat-top"><span>Предстоящие съёмки</span><span>◷</span></div><div class="stat-value">'+upcoming.length+'</div><div class="stat-note">В выбранном проекте</div></article><article class="stat"><div class="stat-top"><span>Задачи в работе</span><span>✓</span></div><div class="stat-value">'+activeTasks.length+'</div><div class="stat-note">Открытые задачи проекта</div></article><article class="stat"><div class="stat-top"><span>Темы контента</span><span>▤</span></div><div class="stat-value">'+state.planner.topics.filter(topic=>topic.projId===activeProject).length+'</div><div class="stat-note">Материалы проекта</div></article><article class="stat"><div class="stat-top"><span>Сегодня</span><span>⌂</span></div><div class="stat-value">'+todayShoots+'</div><div class="stat-note">Съёмок в расписании</div></article></div>';
 const portalConfig=state.orgs[0]?.portalAppearance||{},portal=portalConfig.client||portalConfig,logo=portal.showLogo!==false&&portal.logoUrl?'<img class="client-portal-logo" src="'+escapeHtml(portal.logoUrl)+'" alt="">':'';
 const hero='<section class="hero home-hero client-greeting-hero"><div class="home-hero-copy"><div class="home-welcome-copy">'+logo+'<span class="eyebrow">'+escapeHtml(portal.title||('TARUSOV PLANNER · '+(state.orgs[0]?.name||'РАБОЧЕЕ ПРОСТРАНСТВО')))+'</span><h2>'+escapeHtml(greeting(ownerName))+'</h2><p>'+escapeHtml(portal.welcome||(project?'Сейчас открыт проект «'+project.name+'». Здесь собраны согласованные материалы, расписание и задачи.':'В этом кабинете собраны доступные проекты и их материалы.'))+'</p></div></div><div class="home-summary"><div class="home-summary-item"><strong>'+state.projects.length+'</strong><span>доступных проектов</span></div><div class="home-summary-item"><strong>'+state.planner.topics.filter(topic=>topic.projId===activeProject).length+'</strong><span>тем в выбранном проекте</span></div></div></section>';
 const projectHero=project?'<section class="card client-home-project">'+projectArtwork(project,state)+'<div><span class="eyebrow">ВЫБРАННЫЙ ПРОЕКТ</span><h2>'+escapeHtml(project.name)+'</h2><p class="subtitle">'+escapeHtml(project.description||'Проект организации')+'</p><div class="client-project-stats"><span>'+state.planner.topics.filter(topic=>topic.projId===project.id).length+' тем</span><span>'+shoots.length+' съёмок</span><span>'+state.planner.works.filter(work=>work.projId===project.id).length+' работ</span></div></div></section>'+mediaGallery(state,project.id):'';
 const summary='<div class="grid-two home-grid"><div>'+card('Ближайшие съёмки',shootList(upcoming.slice(0,5),state))+(state.tasks.length?card('Задачи проекта',state.tasks.filter(item=>item.projId===activeProject).slice(0,5).map(item=>'<div class="list-row"><div class="list-main"><strong>'+escapeHtml(item.text||'Задача')+'</strong><small>'+escapeHtml([item.date&&pretty(item.date),item.done?'Выполнена':'В работе'].filter(Boolean).join(' · '))+'</small></div></div>').join('')||'<p class="client-empty">Пока задач нет.</p>'):'')+'</div><div>'+card(new Date().toLocaleDateString('ru-RU',{month:'long',year:'numeric'}),monthGrid(state,new Date(),true,null,'all'))+card('Контекст проекта','<div class="client-context-card">'+projectArtwork(project||{name:'TARUSOV Planner'},state)+'<strong>'+escapeHtml(project?.name||'Выберите проект')+'</strong><p>'+escapeHtml(project?.description||'Материалы будут показаны после выбора проекта.')+'</p></div>')+'</div></div>';
 return '<div class="client-home-page">'+hero+stats+projectHero+summary+'</div>';
}
function commentsPanel(data){
 const items=Array.isArray(data.approvals)?data.approvals:[];
 return '<section class="card client-approval-panel"><div class="card-header"><div><h2>Комментарии и согласование</h2><p class="small-note">Текущие решения по темам проекта.</p></div></div>'+(items.length?items.map(item=>'<article class="client-approval-row"><strong>'+escapeHtml(item.topic||'Материал')+'</strong><span class="badge">'+escapeHtml(item.status||'На согласовании')+'</span>'+(item.note?'<p>'+escapeHtml(item.note)+'</p>':'')+'</article>').join(''):'<p class="client-empty">Пока нет материалов, ожидающих согласования.</p>')+'</section>';
}
function clientTopicDetail(state,topic,permissions){
 if(!topic)return '';
 const paragraphs=[];
 if(topic.script?.trim())paragraphs.push('<section class="client-topic-detail-section"><h3>Сценарий</h3><div class="client-topic-script">'+escapeHtml(topic.script)+'</div></section>');
 if(permissions.includes('shoots')&&Array.isArray(topic.scenes)&&topic.scenes.length)paragraphs.push('<section class="client-topic-detail-section"><h3>Съёмка · '+topic.scenes.length+' сцен</h3><div class="client-scene-list">'+topic.scenes.map((scene,index)=>'<article><span class="client-scene-number">'+(index+1)+'</span><div><strong>'+escapeHtml(scene.title||'Кадр')+'</strong><small>'+escapeHtml([scene.date&&pretty(scene.date),scene.time,scene.status].filter(Boolean).join(' · '))+'</small>'+(scene.note?'<p>'+escapeHtml(scene.note)+'</p>':'')+'</div></article>').join('')+'</div></section>');
 if(permissions.includes('content')&&Array.isArray(topic.preparation)&&topic.preparation.length)paragraphs.push('<section class="client-topic-detail-section"><h3>Подготовка</h3><ul>'+topic.preparation.map(item=>'<li>'+escapeHtml(item.text||item.title||'Подготовка')+(item.deadline?' · до '+escapeHtml(pretty(item.deadline)):'')+'</li>').join('')+'</ul></section>');
 if(permissions.includes('publications')&&Array.isArray(topic.variants)&&topic.variants.length)paragraphs.push('<section class="client-topic-detail-section"><h3>Публикации</h3>'+topic.variants.map(item=>'<article class="client-variant-row"><strong>'+escapeHtml([item.platform,item.format].filter(Boolean).join(' · ')||'Публикация')+'</strong><small>'+escapeHtml([item.date&&pretty(item.date),item.ready].filter(Boolean).join(' · '))+'</small>'+(item.text?'<p>'+escapeHtml(item.text)+'</p>':'')+'</article>').join('')+'</section>');
 if(permissions.includes('comments')&&(topic.approval||topic.approvalNote))paragraphs.push('<section class="client-topic-detail-section"><h3>Согласование</h3><p>'+escapeHtml([topic.approval,topic.approvalNote].filter(Boolean).join(' · '))+'</p></section>');
 const linkedWorks=state.planner.works.filter(work=>(topic.workIds||[]).includes(work.id));
 if(linkedWorks.length)paragraphs.unshift('<section class="client-topic-detail-section"><h3>Работы проекта</h3><p>'+escapeHtml(linkedWorks.map(work=>work.name).join(' · '))+'</p></section>');
 return '<section class="card client-topic-detail"><div class="card-header"><div><span class="eyebrow">ТЕМА ПРОЕКТА</span><h2>'+escapeHtml(topic.title||'Без названия')+'</h2></div><button type="button" data-client-topic-close="1" aria-label="Закрыть">Закрыть</button></div>'+ (paragraphs.join('')||'<p class="client-empty">Для этой темы пока нет дополнительных материалов.</p>')+'</section>';
}
function clientPlanningMarkup(state,permissions){
 const markup=plannerWorkspaceView(state,{orgId:state.orgs[0]?.id||'',projId:activeProject,archive:false,view:clientPlannerTab,week:ui.date||dateKey()});
 const temp=document.createElement('div');temp.innerHTML=markup;
 temp.querySelectorAll('button[data-action="topic-open"]').forEach(button=>{
  button.dataset.clientTopic=button.dataset.id||'';button.removeAttribute('data-action');button.classList.add('client-topic-link');
 });
 temp.querySelectorAll('tr[data-action="topic-open"]').forEach(row=>{
  row.dataset.clientTopic=row.dataset.id||'';row.removeAttribute('data-action');
 });
 temp.querySelectorAll('.app-header').forEach(header=>header.remove());
 return '<div class="client-planner-view">'+temp.innerHTML+'</div>'+(clientTopicId?clientTopicDetail(state,state.planner.topics.find(topic=>topic.id===clientTopicId),permissions):'');
}
function readonlyShell(state,body){
 let html=shell(state,ui,body);
 html=html.replace(/(<span>Аккаунт<\/span>)/,'<span>Проекты</span>');
 html=html.replace('</nav>','</nav><div class="client-shell-exit"><small>Вы вошли по личному приглашению</small><button type="button" data-client-action="logout">Выйти из кабинета</button></div>');
 html=html.replace(/<div class="storage-info">[\s\S]*?<\/div>/,'<div class="storage-info"><span class="dot"></span>Кабинет клиента · доступ по ссылке</div>');
 return html;
}
function render(message=''){
 if(!rows.length){root.innerHTML='<main class="invite-card"><span class="eyebrow">TARUSOV PLANNER</span><h1>Кабинет клиента</h1>'+(message?'<p role="status" class="invite-message">'+escapeHtml(message)+'</p>':'')+'<p class="client-empty">'+(sessions.length?'Не удалось загрузить доступные проекты.':'Откройте личную ссылку-приглашение, чтобы войти в кабинет.')+'</p>'+(sessions.length?'<button type="button" class="primary" data-client-action="retry">Повторить загрузку</button>':'')+'</main>';return;}
 const {state,permissions,selectedData,ownerName,clientName}=makeState();
 const project=state.projects.find(item=>item.id===activeProject),data=project?(rows.find(row=>projectId(row)===project.id)?.data||{}):selectedData;
 let body='';
 if(activeSection==='home')body=homePage(state,clientName||ownerName);
 else if(activeSection==='account')body=projectPage(state,data);
 else if(activeSection==='cal')body=calendar(state,ui);
 else if(activeSection==='tasks')body=tasks(state,ui);
 else if(activeSection==='content')body=permissions.includes('content')?clientPlanningMarkup(state,permissions):'';
 else if(activeSection==='portfolio')body=portfolio(state,ui);
 if(message)body='<p role="status" class="invite-message client-notice">'+escapeHtml(message)+'</p>'+body;
 root.innerHTML=readonlyShell(state,body);
 hydrateClientMedia(state);
}
const clientMediaUrls=new Map();
async function hydrateClientMedia(state){
 for(const image of root.querySelectorAll('img[data-client-media]')){
  const file=state.files.find(item=>item.id===image.dataset.clientMedia);
  if(!file?.storagePath||image.dataset.loading)continue;
  image.dataset.loading='1';
  let loaded=false;
  for(const token of sessions){
   try{
    let url=clientMediaUrls.get(file.storagePath);
    if(!url){
     const response=await fetch(cloudConfig.supabaseUrl+'/storage/v1/object/authenticated/project-media/'+file.storagePath.split('/').map(encodeURIComponent).join('/'),{
      headers:{apikey:cloudConfig.publishableKey,Authorization:'Bearer '+cloudConfig.publishableKey,'x-client-session':token},cache:'no-store',referrerPolicy:'no-referrer'
     });
     if(!response.ok)continue;
     url=URL.createObjectURL(await response.blob());clientMediaUrls.set(file.storagePath,url);
    }
    image.src=url;image.hidden=false;loaded=true;break;
   }catch{}
  }
  if(!loaded)image.hidden=true;
 }
}
async function loadAccess(message=''){
 sessions=readSessions();
 if(sessions.length){
  const portal=await post('/rest/v1/rpc/client_portal_data',{p_sessions:sessions});
  let identity=[];
  try{identity=await post('/rest/v1/rpc/client_portal_identity',{p_sessions:sessions})}catch{}
  rows=portal||[];identityRows=identity||[];
  rows=rows.map(row=>({...row,client_name:identityRows.find(item=>item.project_id===projectId(row))?.client_name||''}));
 }else{rows=[];identityRows=[];}
 if(sessions.length&&!rows?.length){sessions=[];saveSessions();message=message||'Доступ истёк или его отозвал владелец. Попросите новую ссылку.';}
 if(rows?.length&&!rows.some(row=>projectId(row)===activeProject))activeProject=projectId(rows[0]);
 render(message);
}
async function claimInvite(code=''){
 const token=sessionStorage.getItem(inviteKey);
 if(!token){await loadAccess();return;}
 try{
  const result=await post('/rest/v1/rpc/client_claim_invitation',{p_token:token,p_code:code});
  if(!result?.session)throw Error('Не удалось открыть приглашение.');
  sessions=readSessions();sessions.push(result.session);saveSessions();sessionStorage.removeItem(inviteKey);
  activeProject='';activeSection='home';clientTopicId='';
  await loadAccess('Приглашение принято. Кабинет сохранён в этом браузере.');
 }catch(error){
  if(error.message==='INVITATION_CODE_REQUIRED'||error.message==='INVITATION_CODE_INVALID'){
   root.innerHTML='<main class="invite-card"><span class="eyebrow">TARUSOV PLANNER</span><h1>Кабинет клиента</h1><p role="status" class="invite-message">'+(error.message==='INVITATION_CODE_INVALID'?'Код не подошёл. Сверьте его с кодом, который передал владелец.':'Введите код, который владелец передал отдельно от ссылки.')+'</p><form id="invitation-code"><label>Код из приглашения<input name="code" required maxlength="30" autocomplete="one-time-code" spellcheck="false"></label><button type="submit" class="primary">Открыть доступ</button></form></main>';return;
  }
  if(error.message==='INVITATION_UNAVAILABLE')throw Error('Ссылка использована, истекла или была отозвана. Попросите владельца выдать новую.');
  throw error;
 }
}
async function initialize(){
 const url=new URL(location.href),invite=new URLSearchParams(url.hash.slice(1)).get('invite');
 if(invite&&/^[0-9a-f]{64}$/.test(invite))sessionStorage.setItem(inviteKey,invite);
 history.replaceState(null,'',url.pathname);
 await claimInvite();
}

root.addEventListener('click',async event=>{
 const section=event.target.closest('[data-action="navigate"]')?.dataset.section;
 if(section&&ui.allowedSections.includes(section)){activeSection=section;ui.section=section;ui.query='';ui.projId=activeProject;render();return;}
 const action=event.target.closest('[data-client-action]')?.dataset.clientAction;
 if(action==='retry'&&!busy){busy=true;try{await loadAccess()}catch(error){render(error.message)}finally{busy=false}return;}
 if(action==='logout'&&!busy){
  busy=true;
  try{const tokens=readSessions();await Promise.all(tokens.map(token=>post('/rest/v1/rpc/client_close_session',{p_session:token}).catch(()=>{})));sessions=[];rows=[];saveSessions();for(const url of clientMediaUrls.values())URL.revokeObjectURL(url);clientMediaUrls.clear();render('Вы вышли из кабинета на этом устройстве.');}
  catch(error){render(error.message)}finally{busy=false}
  return;
 }
 const card=event.target.closest('[data-client-project-card]');
 if(card){activeProject=card.dataset.clientProjectCard;ui.projId=activeProject;activeSection='account';ui.section='account';render();return;}
 const topic=event.target.closest('[data-client-topic]');
 if(topic){clientTopicId=topic.dataset.clientTopic;render();return;}
 if(event.target.closest('[data-client-topic-close]')){clientTopicId='';render();return;}
 const plannerTab=event.target.closest('[data-action="view"]')?.dataset.view;
 if(plannerTab){clientPlannerTab=plannerTab;clientTopicId='';render();return;}
 const weekAction=event.target.closest('[data-action="week-prev"],[data-action="week-next"],[data-action="week-today"]')?.dataset.action;
 if(weekAction){const date=new Date((ui.date||dateKey())+'T12:00:00');if(weekAction==='week-today')ui.date=dateKey();else date.setDate(date.getDate()+(weekAction==='week-next'?7:-7)),ui.date=dateKey(date);render();return;}
 const topicRow=event.target.closest('tr[data-action="topic-open"]');
 if(topicRow?.dataset.id){clientTopicId=topicRow.dataset.id;render();return;}
 const period=event.target.closest('[data-action="cal-prev"],[data-action="cal-next"],[data-action="cal-today"]')?.dataset.action;
 if(period){const date=new Date(ui.date+'T12:00:00');if(period==='cal-today')ui.date=dateKey();else date.setMonth(date.getMonth()+(period==='cal-next'?1:-1)),ui.date=dateKey(date);render();return;}
 const taskFilter=event.target.closest('[data-action="task-filter"]')?.dataset.filter;
 if(taskFilter){ui.taskFilter=taskFilter;render();return;}
 const day=event.target.closest('[data-action="day"]')?.dataset.date;
 if(day){ui.date=day;ui.calMode='day';activeSection='cal';ui.section='cal';render();return;}
});
root.addEventListener('change',event=>{
 if(event.target.matches('[data-client-project]')){activeProject=event.target.value;ui.projId=activeProject;render();return;}
 if(event.target.matches('[data-select="projId"]')){activeProject=event.target.value||activeProject;ui.projId=activeProject;clientTopicId='';render();return;}
 if(event.target.matches('[data-control="calMode"]')){ui.calMode=event.target.value;render();return;}
 if(event.target.matches('[data-control="calFilter"]')){ui.calFilter=event.target.value;render();return;}
 if(event.target.matches('[data-control="orgId"]')){render();return;}
 if(event.target.matches('[data-control="projId"]')){activeProject=event.target.value||activeProject;ui.projId=activeProject;render();return;}
});
root.addEventListener('input',event=>{
 if(event.target.matches('[data-control="query"]')){ui.query=event.target.value;const cursor=event.target.selectionStart;render();const field=root.querySelector('[data-control="query"]');field?.focus();field?.setSelectionRange(cursor,cursor);}
});
root.addEventListener('submit',async event=>{
 if(event.target.id!=='invitation-code')return;
 event.preventDefault();if(busy)return;busy=true;
 try{await claimInvite(String(new FormData(event.target).get('code')||''))}catch(error){root.innerHTML='<main class="invite-card"><h1>Кабинет клиента</h1><p role="status" class="invite-message">'+escapeHtml(error.message)+'</p><form id="invitation-code"><label>Код из приглашения<input name="code" required maxlength="30" autocomplete="one-time-code"></label><button type="submit" class="primary">Открыть доступ</button></form></main>'}finally{busy=false}
});
initialize().catch(error=>render(error.message));


