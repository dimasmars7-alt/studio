import {cloudConfigured} from './cloud-config.js';
import * as cloudClient from './cloud-client.js?v=20261204-sync-recovery2';
import {authState,signIn,signUp,signOut,refreshSession,listOrganizations,claimOrganization,loadSnapshot,loadAdminSnapshot,uploadMedia,createSignedMediaUrl,updateProfile,updateOrganizationPortalSettings,publishOrganizationCatalog,unpublishOrganizationCatalog,requestPasswordRecovery,consumePasswordRecovery,updatePassword,recordActivity,listActivity,listClientInvitations,loadOrganizationAccessDirectory,loadPlatformAdminDirectory,platformAdminStatus,deleteOrganizationEverywhere} from './cloud-client.js?v=20261204-sync-recovery2';
import {organizationSnapshot,mergeOrganizationSnapshot} from './cloud-state.js';
import {pushContentEntities,loadContentEntities,mergeLoadedContentEntities} from './cloud-entities.js?v=20261204-sync-recovery2';
import {normalize} from './model.js?v=20261012-cloud1';
import {getStorageStatus,markSyncing,markCloudSaved,markSyncError} from './storage-status.js';

const mapKey='tarusov-planner-cloud-organizations';
export const cloudOrganizationIdForLocal=localId=>readObject(mapKey)[localId]||localId;
export async function saveOrganizationPortalSettings(localId,settings){
 return updateOrganizationPortalSettings(cloudOrganizationIdForLocal(localId),settings);
}
const versionKey='tarusov-planner-cloud-versions';
const lastSyncKey='tarusov-planner-cloud-last-sync';
const conflictPauseKey='tarusov-planner-cloud-sync-conflict-paused';
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let runtime={phase:'idle',message:'',lastSync:(()=>{try{return localStorage.getItem(lastSyncKey)||''}catch{return ''}})(),members:[],profile:null,platformAdmin:false,platformOrganizations:[]},timer=null,pendingSync=null,syncInFlight=false,activeSync=null;
const mediaUrls=new Map();

function readObject(key){try{const value=JSON.parse(localStorage.getItem(key)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{}}catch{return {}}}
function writeObject(key,value){localStorage.setItem(key,JSON.stringify(value))}
function update(patch){runtime={...runtime,...patch};dispatchEvent(new CustomEvent('planner-cloud-sync',{detail:cloudStatus()}));}
function savedRow(value){return Array.isArray(value)?value[0]:value}
function cloudOrganizationId(localId){const map=readObject(mapKey);if(map[localId])return map[localId];map[localId]=uuidPattern.test(localId)?localId:crypto.randomUUID();writeObject(mapKey,map);return map[localId]}
function rememberOrganization(localId,cloudId){const map=readObject(mapKey);map[localId]=cloudId;writeObject(mapKey,map)}
export function cloudOrganizationIdFor(localId){return readObject(mapKey)[localId]||(uuidPattern.test(String(localId||''))?localId:'')}
function accountMemberships(){const userId=authState().user?.id;return userId?runtime.members.filter(member=>member.user_id===userId):[]}
export function cloudAccessForLocalOrganization(localId){const id=cloudOrganizationIdFor(localId);return accountMemberships().find(member=>member.organization_id===id)?.access||null}
function filePath(cloudId,file){const clean=String(file.name||'file').replace(/[\\/\u0000-\u001f]/g,'_').slice(-160);return [cloudId,file.projId,file.id,clean].join('/')}
function dataBlob(value,type){const match=String(value||'').match(/^data:([^;,]+)(?:;[^;,]+)*;base64,(.*)$/s);if(!match)throw Error('Файл не удалось подготовить для облака');const raw=atob(match[2]),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return new Blob([bytes],{type:type||match[1]||'application/octet-stream'})}

function auditRows(before,after,localOrganizationId,cloudOrganizationId,reason='Изменение контент-плана'){
 const oldTopics=(before?.planner?.topics||[]).filter(item=>before.projects?.some(project=>project.id===item.projId&&project.orgId===localOrganizationId));
 const newTopics=(after?.planner?.topics||[]).filter(item=>after.projects?.some(project=>project.id===item.projId&&project.orgId===localOrganizationId));
 const oldBy=new Map(oldTopics.map(item=>[item.id,item])),newBy=new Map(newTopics.map(item=>[item.id,item])),result=[];
 const add=(entityType,entityId,action,details={})=>result.push({organization_id:cloudOrganizationId,entity_type:entityType,entity_id:entityId||null,action,details});
 for(const topic of newTopics){
  const previous=oldBy.get(topic.id);
  if(!previous){add('topic',topic.id,'Создал тему',{title:topic.title||''});continue;}
  if(previous.script!==topic.script)add('topic',topic.id,'Изменил сценарий',{title:topic.title||''});
  if(previous.approval!==topic.approval||previous.approvalNote!==topic.approvalNote)add('topic',topic.id,'Изменил согласование',{title:topic.title||'',status:topic.approval||''});
  const oldScenes=new Map((previous.scenes||[]).map(item=>[item.id,item]));
  for(const scene of topic.scenes||[]){const old=oldScenes.get(scene.id);if(!old)continue;if(old.date!==scene.date)add('scene',scene.id,'Перенёс дату кадра',{title:scene.title||'',from:old.date||'',to:scene.date||''});if(old.status!==scene.status){const action=scene.status==='Снято'?'Отметил кадр снятым':scene.status==='Переснять'?'Назначил пересъём':'Изменил статус кадра';add('scene',scene.id,action,{title:scene.title||'',from:old.status||'',to:scene.status||''});}}
  const oldVariants=new Map((previous.variants||[]).map(item=>[item.id,item]));
  for(const variant of topic.variants||[]){const old=oldVariants.get(variant.id);if(!old)continue;if(old.date!==variant.date||old.time!==variant.time)add('publication_variant',variant.id,'Перенёс публикацию',{title:topic.title||'',from:old.date||'',to:variant.date||'',time:variant.time||''});if(old.ready!==variant.ready||old.approval!==variant.approval){const action=variant.ready==='Опубликовано'?'Опубликовал вариант':'Изменил статус публикации';add('publication_variant',variant.id,action,{platform:variant.platform||'',status:variant.ready||'',approval:variant.approval||''});}if(old.text!==variant.text)add('publication_variant',variant.id,'Изменил текст публикации',{platform:variant.platform||''});}
 }
 for(const topic of oldTopics)if(!newBy.has(topic.id))add('topic',topic.id,'Удалил тему',{title:topic.title||''});
 if(!result.length&&reason)add('workspace',null,reason,{});
 return result;
}

export function cloudStatus(){const auth=authState();return {...auth,...runtime,members:accountMemberships(),storage:getStorageStatus(),configured:cloudConfigured(),mappedCount:Object.keys(readObject(mapKey)).length}}
async function loadAccount(){runtime.members=await listOrganizations();try{runtime.platformAdmin=Boolean(await platformAdminStatus());runtime.platformOrganizations=runtime.platformAdmin?((await loadPlatformAdminDirectory('organizations',0,null))||[]):[]}catch{runtime.platformAdmin=false;runtime.platformOrganizations=[]}try{runtime.profile=typeof cloudClient.getProfile==='function'?await cloudClient.getProfile():null}catch{runtime.profile=null}}
export async function cloudInitialize(){if(!cloudConfigured())return {...cloudStatus(),passwordRecovery:false};const passwordRecovery=consumePasswordRecovery();if(authState().signedIn){try{if(!passwordRecovery)await refreshSession();await loadAccount()}catch(error){update({phase:'error',message:error.message})}}return {...cloudStatus(),passwordRecovery}}
export async function cloudRequestPasswordRecovery(email,redirectTo){return requestPasswordRecovery(email,redirectTo)}
export async function cloudUpdatePassword(password){const result=await updatePassword(password);update({phase:'ready',message:'Пароль обновлён'});return result}
export async function cloudSignIn(email,password){update({phase:'working',message:'Входим…'});try{const result=await signIn(email,password);await loadAccount();update({phase:'ready',message:'Вход выполнен'});return result}catch(error){update({phase:'error',message:error.message});throw error}}
export async function cloudSignUp(email,password,displayName=''){update({phase:'working',message:'Создаём аккаунт…'});try{const result=await signUp(email,password,displayName);if(result.state.signedIn)await loadAccount();update({phase:result.confirmationRequired?'notice':'ready',message:result.confirmationRequired?'Подтвердите адрес по письму Supabase':'Аккаунт создан'});return result}catch(error){update({phase:'error',message:error.message});throw error}}
export async function cloudSaveProfile(displayName){const profile=await updateProfile(displayName);update({profile,message:'Имя сохранено'});return profile}
export async function cloudSignOut(){await signOut();runtime={phase:'idle',message:'Вы вышли из облака',lastSync:'',members:[],profile:null,platformAdmin:false,platformOrganizations:[]};dispatchEvent(new CustomEvent('planner-cloud-sync',{detail:cloudStatus()}));}

export async function cloudPublishCatalog(organizationId){
 if(!authState().signedIn)throw Error('Сначала войдите в облако');
 const row=accountMemberships().find(item=>item.organization_id===organizationId&&item.role==='owner');
 if(!row)throw Error('Публичную ссылку может включить только владелец организации');
 const token=await publishOrganizationCatalog(organizationId);
 update({message:'Публичная ссылка включена'});
 return new URL('./public.html?catalog='+encodeURIComponent(token),location.href).href;
}

export async function cloudUnpublishCatalog(organizationId){
 if(!authState().signedIn)throw Error('Сначала войдите в облако');
 const row=accountMemberships().find(item=>item.organization_id===organizationId&&item.role==='owner');
 if(!row)throw Error('Публичную ссылку может отключить только владелец организации');
 await unpublishOrganizationCatalog(organizationId);
 update({message:'Публичная ссылка отключена'});
}

async function uploadSnapshotFiles(next,envelope,cloudId){
 for(const copy of envelope.state.files||[]){
  const local=next.files.find(file=>file.id===copy.id);
  if(!local)continue;
  if(!local.storagePath&&/^data:[^,]+;base64,/i.test(local.data||'')){
   const path=filePath(cloudId,local);
   try{await uploadMedia(path,dataBlob(local.data,local.type))}catch(error){if(![400,409].includes(error.status))throw error}
   local.storagePath=path;copy.storagePath=path;
  }
  if(local.storagePath)copy.storagePath=local.storagePath;
  copy.data='';
 }
}

async function pushCloudStateUnlocked(input){
 if(!authState().signedIn)throw Error('Сначала войдите в облако');
 update({phase:'working',message:'Сохраняем данные в облако…'});
 markSyncing();
 const next=structuredClone(input.state||input),before=input.state?input.previous:null,auditReason=input.state?input.reason:'Синхронизировал данные',versions=readObject(versionKey);let membershipChanged=false;
 try{
  const previousOrganizations=new Map((before?.orgs||[]).map(org=>[org.id,cloudOrganizationIdFor(org.id)]));
  const currentIds=new Set((next.orgs||[]).map(org=>org.id));
  for(const [localId,cloudId] of previousOrganizations){
   if(!currentIds.has(localId)&&cloudId){
    update({phase:'working',message:'Удаляем организацию и её облачные данные…'});
    await deleteOrganizationEverywhere(cloudId);
    const map=readObject(mapKey);delete map[localId];writeObject(mapKey,map);
    const versionMap=readObject(versionKey);delete versionMap[cloudId];writeObject(versionKey,versionMap);
   }
  }
  for(const org of next.orgs){
   const knownMap=readObject(mapKey),cloudId=cloudOrganizationId(org.id),envelope=organizationSnapshot(next,org.id),knownVersion=Number(versions[cloudId]||0);
   if(before&&knownMap[org.id]&&knownVersion&&JSON.stringify(envelope.state)===JSON.stringify(organizationSnapshot(before,org.id).state))continue;
   if(!knownMap[org.id]||!knownVersion){await claimOrganization(cloudId,org.name);membershipChanged=true;}
   await uploadSnapshotFiles(next,envelope,cloudId);
   await pushContentEntities(next,org.id,cloudId,before);
   versions[cloudId]=Number(versions[cloudId]||1);writeObject(versionKey,versions);
   rememberOrganization(org.id,cloudId);
   const entries=auditRows(before,next,org.id,cloudId,auditReason);if(entries.length)try{await recordActivity(entries)}catch(error){if(![401,403].includes(error.status))throw error;}
  }
  writeObject(versionKey,versions);if(membershipChanged)try{runtime.members=await listOrganizations()}catch{}const lastSync=new Date().toISOString();try{localStorage.setItem(lastSyncKey,lastSync)}catch{}update({phase:'ready',message:'Данные синхронизированы',lastSync});markCloudSaved();return normalize(next);
 }catch(error){const conflict=error.code==='40001';if(conflict){try{localStorage.setItem(conflictPauseKey,'1')}catch{}clearTimeout(timer);pendingSync=null}update({phase:'error',message:conflict?'Конфликт версий: автосинхронизация приостановлена. Восстановите свежие данные из облака':error.message});markSyncError(error,conflict);throw error}
}

export async function pushCloudState(input){
 if(navigator.locks?.request)return navigator.locks.request('tarusov-planner-cloud-sync',{mode:'exclusive'},()=>pushCloudStateUnlocked(input));
 const now=Date.now(),current=readObject('tarusov-planner-cloud-sync-lock');
 if(Number(current.until||0)>now)throw Error('Синхронизация уже выполняется в другой вкладке.');
 const token=crypto.randomUUID();writeObject('tarusov-planner-cloud-sync-lock',{token,until:now+120_000});
 try{return await pushCloudStateUnlocked(input)}finally{const latest=readObject('tarusov-planner-cloud-sync-lock');if(latest.token===token)localStorage.removeItem('tarusov-planner-cloud-sync-lock')}
}

export async function restoreCloudState(input){
 if(!authState().signedIn)throw Error('Сначала войдите в облако');
 update({phase:'working',message:'Восстанавливаем данные…'});
 try{
  const rows=runtime.platformAdmin&&runtime.platformOrganizations.length?runtime.platformOrganizations.map(org=>({organization_id:org.id,organizations:{id:org.id,name:org.name}})):await listOrganizations(),versions=readObject(versionKey),map=readObject(mapKey);let next=structuredClone(input),restored=0;
  for(const row of rows||[]){
   const cloudId=row.organization_id;
   // New relational tables may be unavailable for an older workspace or while
   // PostgREST is refreshing its schema cache. In that case the legacy snapshot
   // is still a valid restore source and must not be hidden by the failed probe.
   let entities=null;
   try{entities=await loadContentEntities(cloudId)}catch{entities=null}
   const hasEntities=entities&&Object.values(entities).some(items=>Array.isArray(items)&&items.length);
   if(hasEntities){
    let localOrg=next.orgs.find(item=>map[item.id]===cloudId)||next.orgs.find(item=>item.name===row.organizations?.name);
    if(!localOrg){localOrg={id:crypto.randomUUID(),name:row.organizations?.name||'Организация',type:'organization'};next.orgs.push(localOrg);}
    next=mergeLoadedContentEntities(next,localOrg.id,entities);map[localOrg.id]=cloudId;restored++;continue;
   }
   const remote=runtime.platformAdmin?await loadAdminSnapshot(cloudId):await loadSnapshot(cloudId);if(!remote?.payload)continue;
   next=mergeOrganizationSnapshot(next,remote.payload);const localId=remote.payload.organizationId||remote.payload.state?.orgs?.[0]?.id;if(localId)map[localId]=cloudId;
   versions[cloudId]=Number(remote.version||1);restored++;
  }
  if(!restored&&rows.length){
   for(const row of rows||[]){
    const cloudId=row.organization_id;
    if(!cloudId||next.orgs.some(item=>map[item.id]===cloudId))continue;
    const localOrg={id:crypto.randomUUID(),name:row.organizations?.name||'Организация',type:'organization'};
    next.orgs.push(localOrg);map[localOrg.id]=cloudId;
   }
  }
  if(!restored&&!rows.length)throw Error('В облаке пока нет сохранённых данных');
  writeObject(mapKey,map);writeObject(versionKey,versions);try{localStorage.removeItem(conflictPauseKey)}catch{}runtime.members=rows;const lastSync=new Date().toISOString();try{localStorage.setItem(lastSyncKey,lastSync)}catch{}update({phase:'ready',message:'Данные восстановлены из облака',lastSync});markCloudSaved();return normalize(next);
 }catch(error){update({phase:'error',message:error.message});markSyncError(error,error.code==='40001');throw error}
}

function cloudFirstBase(input){
 const next=structuredClone(input);
 next.orgs=[];next.projects=[];next.posts=[];next.shoots=[];next.tasks=[];next.gear=[];next.portfolio=[];next.links=[];next.files=[];next.finances=[];
 next.planner={...(next.planner||{}),topics:[],works:[],folders:[]};
 return next;
}

export async function hydrateCloudFirst(input){
 if(!authState().signedIn)return {state:normalize(input),source:'local'};
 const rows=runtime.platformAdmin&&runtime.platformOrganizations.length?runtime.platformOrganizations.map(org=>({organization_id:org.id,organizations:{id:org.id,name:org.name}})):await listOrganizations();
 if(!rows.length){
  update({phase:'working',message:'Первый запуск: синхронизируем аккаунт…'});
  const uploaded=await pushCloudState(input);
  return {state:normalize(uploaded),source:'uploaded'};
 }
 try{return {state:await restoreCloudState(cloudFirstBase(input)),source:'cloud'};}
 catch(error){
  if([401,403].includes(error.status)){
   update({phase:'ready',message:'Аккаунт синхронизирован'});
   return {state:normalize(input),source:'local'};
  }
  throw error;
 }
}

function dispatchPendingCloudSync(onUpdated,delay){
 clearTimeout(timer);timer=setTimeout(async()=>{
  timer=null;
  if(syncInFlight){dispatchPendingCloudSync(onUpdated,1500);return}
  const snapshot=pendingSync;pendingSync=null;
  try{if(localStorage.getItem(conflictPauseKey)==='1'){pendingSync=null;return}}catch{}
  if(!snapshot)return;
  syncInFlight=true;activeSync=snapshot;
  let retryAt=0;
  try{const result=await pushCloudState(snapshot);await onUpdated(result)}catch(error){
   if(error.retryAt){
    retryAt=error.retryAt;
    if(!pendingSync)pendingSync=snapshot;
    else pendingSync={...pendingSync,previous:snapshot.previous||null};
   }
  }finally{
   syncInFlight=false;activeSync=null;
   if(pendingSync)dispatchPendingCloudSync(onUpdated,Math.max(1500,retryAt?retryAt-Date.now()+1000:0));
  }
 },delay);
}

export function queueCloudSync(state,onUpdated,metadata={}){
 if(!authState().signedIn)return;
 clearTimeout(timer);
 try{if(localStorage.getItem(conflictPauseKey)==='1'){pendingSync=null;return}}catch{}
 const previous=pendingSync?.previous||activeSync?.state||metadata.previous||null;
 pendingSync={state:structuredClone(state),previous:previous?structuredClone(previous):null,reason:metadata.reason||'Изменил контент-план'};
 dispatchPendingCloudSync(onUpdated,1500);
}

export async function loadOrganizationActivity(organizationId,limit=60){
 if(!authState().signedIn||!organizationId)return [];
 const cloudId=cloudOrganizationIdFor(organizationId);if(!cloudId)return [];
 try{return await listActivity(cloudId,limit)}catch(error){if([401,403,404].includes(error.status))return [];throw error;}
}

export async function loadControlOverviewData(localOrganizations=[]){
 if(!authState().signedIn)return {available:false,members:[],invitations:[],clientInvitations:[],audit:[]};
 const cloudOrganizations=runtime.platformAdmin&&runtime.platformOrganizations?.length?runtime.platformOrganizations.map(org=>({id:org.id,name:org.name,type:'organization',cloudOnly:true,active_members:org.active_members})):[];
 const source=[...(localOrganizations||[])];
 for(const org of cloudOrganizations)if(!source.some(item=>cloudOrganizationIdFor(item.id)===org.id))source.push(org);
 const rows=await Promise.all(source.map(async org=>{
  const cloudId=cloudOrganizationIdFor(org.id)||org.id;
  if(!cloudId)return {members:[],invitations:[],clientInvitations:[],audit:[]};
  const [access,clients]=await Promise.all([
   loadOrganizationAccessDirectory(cloudId).catch(()=>({members:[],invitations:[],audit:[]})),
   listClientInvitations(cloudId).catch(()=>({invitations:[]}))
  ]);
  return {
   members:(access?.members||[]).map(item=>({...item,organization_name:org.name,organization_local_id:org.id,organization_cloud_id:cloudId})),
   invitations:(access?.invitations||[]).map(item=>({...item,organization_name:org.name})),
   clientInvitations:(clients?.invitations||clients||[]).map(item=>({...item,organization_name:org.name})),
   audit:(access?.audit||[]).map(item=>({...item,organization_name:org.name}))
  };
 }));
 return {available:true,organizations:source,members:rows.flatMap(row=>row.members),invitations:rows.flatMap(row=>row.invitations),clientInvitations:rows.flatMap(row=>row.clientInvitations),audit:rows.flatMap(row=>row.audit)};
}

export async function resolveCloudMediaUrl(file){
 if(file?.data)return file.data;if(!file?.storagePath)throw Error('Файл недоступен');
 const cached=mediaUrls.get(file.storagePath);if(cached?.expires>Date.now())return cached.url;
 const result=await createSignedMediaUrl(file.storagePath,900),url=result?.signedURL||result?.signedUrl;if(!url)throw Error('Не удалось открыть облачный файл');
 const absolute=/^https?:/i.test(url)?url:new URL(url,cloudStatus().configured?'https://kdxxetrfxpwgzatostfa.supabase.co':'').href;mediaUrls.set(file.storagePath,{url:absolute,expires:Date.now()+12*60*1000});return absolute;
}

export function hydrateCloudImages(root,state){
 root.querySelectorAll('[data-cloud-file]').forEach(node=>{const file=state.files.find(item=>item.id===node.dataset.cloudFile);if(!file||node.dataset.cloudLoading)return;node.dataset.cloudLoading='1';resolveCloudMediaUrl(file).then(url=>{node.src=url;node.hidden=false;const fallback=node.parentElement?.querySelector('.project-cover-fallback');if(fallback)fallback.hidden=true}).catch(()=>{node.hidden=true})});
}



