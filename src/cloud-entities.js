import {cloudEntityRequest} from './cloud-client.js?v=20261204-sync-cpu-guard1';
import {validatePlannerState} from './planner-integrity.js?v=20261203-integrity1';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const tables=['projects','project_works','topics','scenes','publication_variants','preparation_items','media_assets'];
const deleteOrder=[...tables].reverse();
const rows=(value,key)=>Array.isArray(value?.[key])?value[key]:[];
const plannerState=state=>state?.planner&&typeof state.planner==='object'?state.planner:{topics:[],works:[]};
const idOf=(value,label)=>{const id=String(value||'');if(!uuid.test(id))throw Error('Облачная синхронизация: некорректный ID '+label);return id;};
const dateOrNull=value=>value?String(value):null;

function entityRows(state,organizationId,cloudOrganizationId){
 validatePlannerState(state,{organizationId});
 const projects=rows(state,'projects').filter(item=>item.orgId===organizationId);
 const projectIds=new Set(projects.map(item=>item.id));
 const planner=plannerState(state),topics=planner.topics.filter(item=>projectIds.has(item.projId));
 const topicIds=new Set(topics.map(item=>item.id));
 const works=planner.works.filter(item=>projectIds.has(item.projId));
 const files=rows(state,'files').filter(item=>projectIds.has(item.projId));
 const projectMap=new Map(projects.map(item=>[item.id,idOf(item.id,'проекта')]));
 const topicMap=new Map(topics.map(item=>[item.id,idOf(item.id,'темы')]));
 const projectRows=projects.map(item=>({
  id:idOf(item.id,'проекта'),organization_id:cloudOrganizationId,name:item.name||'Проект',description:item.description||'',color:item.color||'#c86f4a',stage:item.stage||'',start_date:dateOrNull(item.startDate),target_end_date:dateOrNull(item.endDate),archived:Boolean(item.archived),app_data:item
 }));
 const workRows=works.map(item=>({
  id:idOf(item.id,'работы'),organization_id:cloudOrganizationId,project_id:projectMap.get(item.projId),name:item.name||'Работа',description:item.description||'',stage:item.stage||'',start_date:dateOrNull(item.startDate),deadline:dateOrNull(item.deadline),status:item.status||'',irreversible:Boolean(item.irreversible),external_id:item.externalId||'',app_data:item
 }));
 const topicRows=topics.map(item=>({
  id:idOf(item.id,'темы'),organization_id:cloudOrganizationId,project_id:projectMap.get(item.projId),title:item.title||'Тема',rubric:item.rubric||'',script:item.script||'',common_publication_date:dateOrNull(item.day),approval_status:'draft',approval_note:item.approvalNote||'',answers:item.answers&&typeof item.answers==='object'?item.answers:{},ai_brief:{},app_data:item
 }));
 const sceneRows=topics.flatMap(topic=>(topic.scenes||[]).map((item,position)=>({
  id:idOf(item.id,'сцены'),organization_id:cloudOrganizationId,topic_id:topicMap.get(topic.id),position,title:item.title||'Кадр',time_start:Number.isFinite(Number(item.timeStart))?Number(item.timeStart):null,time_end:Number.isFinite(Number(item.timeEnd))?Number(item.timeEnd):null,shot_plan:item.plan||'',action:item.shots||'',host_speech:item.audio||'',voice_over:item.voiceOver||'',b_roll:item.broll||'',overlay_text:item.overlay||'',shoot_date:dateOrNull(item.date),deadline:dateOrNull(item.deadline),status:item.status||'Запланирован',stage:item.stage||'',before_work:Boolean(item.beforeWork),before_note:item.beforeNote||'',shoot_note:item.shootNote||'',app_data:{...item,topicId:topic.id}
 })));
 const variantRows=topics.flatMap(topic=>(topic.variants||[]).map(item=>({
  id:idOf(item.id,'варианта публикации'),organization_id:cloudOrganizationId,topic_id:topicMap.get(topic.id),platform:item.platform||'',format:item.format||'',body:item.text||'',publication_date:dateOrNull(item.date),readiness:item.ready||'Черновик',published_url:item.link||'',app_data:{...item,topicId:topic.id}
 })));
 const preparationRows=topics.flatMap(topic=>(topic.preparation||[]).map((item,position)=>({
  id:idOf(item.id,'подготовки'),organization_id:cloudOrganizationId,topic_id:topicMap.get(topic.id),body:item.body||item.title||'Подготовка',deadline:dateOrNull(item.deadline),done:Boolean(item.done),position,app_data:{...item,topicId:topic.id}
 })));
 const mediaRows=files.filter(item=>item.storagePath).map(item=>({
  id:idOf(item.id,'материала'),organization_id:cloudOrganizationId,project_id:projectMap.get(item.projId),topic_id:item.topicId&&topicMap.get(item.topicId)||null,storage_path:item.storagePath,original_name:item.name||'Материал',mime_type:item.type||'application/octet-stream',size_bytes:Number(item.size||0),duration_seconds:item.duration||null,upload_status:'ready',app_data:item
 }));
 return {projects:projectRows,project_works:workRows,topics:topicRows,scenes:sceneRows,publication_variants:variantRows,preparation_items:preparationRows,media_assets:mediaRows};
}

async function upsert(table,items){
 if(!items.length)return [];
 return cloudEntityRequest('/rest/v1/'+table,{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(items)});
}

export async function pushContentEntities(state,organizationId,cloudOrganizationId,previousState=null){
 const grouped=entityRows(state,organizationId,cloudOrganizationId);
 if(previousState){
  const previous=entityRows(previousState,organizationId,cloudOrganizationId);
  for(const table of tables){
   const before=new Map(previous[table].map(item=>[item.id,JSON.stringify(item)]));
   await upsert(table,grouped[table].filter(item=>before.get(item.id)!==JSON.stringify(item)));
  }
  for(const table of deleteOrder){
   const keep=new Set(grouped[table].map(item=>item.id)),removed=previous[table].filter(item=>!keep.has(item.id)).map(item=>item.id);
   if(removed.length)await cloudEntityRequest('/rest/v1/'+table+'?id=in.('+removed.map(encodeURIComponent).join(',')+')&organization_id=eq.'+encodeURIComponent(cloudOrganizationId),{method:'DELETE',headers:{Prefer:'return=minimal'}});
  }
 }else{
  for(const table of tables)await upsert(table,grouped[table]);
  for(const table of deleteOrder){
   const existing=await loadTable(table,cloudOrganizationId),keep=new Set(grouped[table].map(item=>item.id));
   const removed=(existing||[]).filter(item=>!keep.has(item.id)).map(item=>item.id);
   if(removed.length)await cloudEntityRequest('/rest/v1/'+table+'?id=in.('+removed.map(encodeURIComponent).join(',')+')&organization_id=eq.'+encodeURIComponent(cloudOrganizationId),{method:'DELETE',headers:{Prefer:'return=minimal'}});
  }
 }
 return grouped;
}

async function loadTable(table,cloudOrganizationId){
 return cloudEntityRequest('/rest/v1/'+table+'?select=*&organization_id=eq.'+encodeURIComponent(cloudOrganizationId)+'&deleted_at=is.null&order=updated_at.asc');
}

export async function loadContentEntities(cloudOrganizationId){
 const result={};
 for(const table of tables)result[table]=await loadTable(table,cloudOrganizationId);
 return result;
}

function mergeCanonical(local,organizationId,remote){
 const remoteProjects=remote.projects.map(row=>({...structuredClone(row.app_data||{}),id:row.id,orgId:organizationId,name:row.app_data?.name||row.name||'Проект',description:row.app_data?.description||row.description||'',color:row.app_data?.color||row.color||'#c86f4a',stage:row.app_data?.stage||row.stage||'',startDate:row.app_data?.startDate||row.start_date||'',endDate:row.app_data?.endDate||row.target_end_date||'',archived:Boolean(row.app_data?.archived??row.archived)}));
 const projectIds=new Set(remoteProjects.map(item=>item.id));
 const remoteTopics=remote.topics.map(row=>({...structuredClone(row.app_data||{}),id:row.id,projId:remoteProjects.find(project=>project.id===row.project_id)?.id||String(row.project_id)}));
 const topicById=new Map(remoteTopics.map(item=>[item.id,item]));
 for(const topic of remoteTopics){topic.scenes=[];topic.variants=[];topic.preparation=[];}
 for(const row of remote.scenes){const topic=topicById.get(row.topic_id);if(topic)topic.scenes.push(structuredClone(row.app_data||{id:row.id,title:row.title}));}
 for(const row of remote.publication_variants){const topic=topicById.get(row.topic_id);if(topic)topic.variants.push(structuredClone(row.app_data||{id:row.id,text:row.body,date:row.publication_date,ready:row.readiness,link:row.published_url}));}
 for(const row of remote.preparation_items){const topic=topicById.get(row.topic_id);if(topic)topic.preparation.push(structuredClone(row.app_data||{id:row.id,body:row.body,deadline:row.deadline,done:row.done}));}
 const remoteWorks=remote.project_works.map(row=>({...structuredClone(row.app_data||{}),id:row.id,projId:remoteProjects.find(project=>project.id===row.project_id)?.id||String(row.project_id)}));
 const remoteFiles=remote.media_assets.map(row=>({...structuredClone(row.app_data||{}),id:row.id,projId:remoteProjects.find(project=>project.id===row.project_id)?.id||String(row.project_id),storagePath:row.storage_path}));
 const next=structuredClone(local),currentProjectIds=new Set(next.projects.filter(item=>item.orgId===organizationId).map(item=>item.id));
 next.projects=[...next.projects.filter(item=>!currentProjectIds.has(item.id)),...remoteProjects];
 next.files=[...next.files.filter(item=>!currentProjectIds.has(item.projId)),...remoteFiles];
 next.planner=plannerState(next);
 next.planner.topics=[...next.planner.topics.filter(item=>!currentProjectIds.has(item.projId)),...remoteTopics];
 next.planner.works=[...next.planner.works.filter(item=>!currentProjectIds.has(item.projId)),...remoteWorks];
 return next;
}

export function mergeLoadedContentEntities(local,organizationId,remote){return mergeCanonical(local,organizationId,remote);}
