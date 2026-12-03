const rows=(state,key)=>Array.isArray(state?.[key])?state[key]:[];
const planner=state=>state?.planner&&typeof state.planner==='object'?state.planner:{};

const fail=message=>{throw Error(message)};

export function projectForTopic(state,topic){
 const project=rows(state,'projects').find(item=>item.id===topic?.projId);
 if(!project)fail('Проект темы не найден');
 const organization=rows(state,'orgs').find(item=>item.id===project.orgId);
 if(!organization)fail('Организация проекта не найдена');
 return {project,organization};
}

function fileBelongsToTopic(state,fileId,topic,field){
 if(!fileId)return;
 const file=rows(state,'files').find(item=>item.id===fileId);
 if(!file)fail('Файл из поля «'+field+'» не найден');
 if(file.projId!==topic.projId)fail('Файл из поля «'+field+'» относится к другому проекту');
 if(file.topicId&&file.topicId!==topic.id)fail('Файл из поля «'+field+'» относится к другой теме');
}

export function validateTopicGraph(state,topic,context={}){
 if(!topic||typeof topic!=='object')fail('Тема имеет некорректный формат');
 const {project,organization}=projectForTopic(state,topic);
 if(context.orgId&&organization.id!==context.orgId)fail('Тема относится к другой организации');
 if(context.projId&&project.id!==context.projId)fail('Тема относится к другому проекту');

 const works=new Set(rows(planner(state),'works').filter(item=>item.projId===project.id).map(item=>item.id));
 const checkWorks=(ids,label)=>{for(const id of ids||[])if(!works.has(id))fail(label+' содержит работу из другого проекта');};
 checkWorks(topic.workIds,'Тема');

 const topicFiles=rows(state,'files').filter(file=>file.topicId===topic.id);
 for(const file of topicFiles)if(file.projId!==project.id)fail('Материал темы относится к другому проекту');
 const fileIds=new Set(rows(state,'files').filter(file=>file.projId===project.id).map(file=>file.id));
 const checkMedia=(ids,label)=>{for(const id of ids||[]){if(!fileIds.has(id))fail(label+' содержит материал из другого проекта или неизвестный файл');fileBelongsToTopic(state,id,topic,label);}};

 for(const scene of topic.scenes||[]){
  checkWorks(scene.workIds,'Кадр');
  fileBelongsToTopic(state,scene.storyboardFileId,topic,'Референс кадра');
 }
 for(const variant of topic.variants||[]){
  checkMedia(variant.mediaIds,'Публикация');
  fileBelongsToTopic(state,variant.coverFileId,topic,'Обложка публикации');
 }
 return {project,organization};
}

export function validatePlannerState(state,context={}){
 const orgIds=new Set(rows(state,'orgs').map(item=>item.id));
 const projectIds=new Set();
 for(const project of rows(state,'projects')){
  if(!project.orgId||!orgIds.has(project.orgId))fail('Проект «'+(project.name||project.id)+'» не связан с организацией');
  if(context.organizationId&&project.orgId!==context.organizationId)continue;
  projectIds.add(project.id);
 }
 const p=planner(state);
 for(const work of rows(p,'works'))if(projectIds.has(work.projId)&&!rows(state,'projects').some(project=>project.id===work.projId))fail('Работа не связана с проектом');
 for(const topic of rows(p,'topics'))if(projectIds.has(topic.projId))validateTopicGraph(state,topic,{orgId:context.organizationId});
 for(const file of rows(state,'files')){
  if(!file.projId||!projectIds.has(file.projId))continue;
  const project=rows(state,'projects').find(item=>item.id===file.projId);
  if(file.topicId){
   const topic=rows(p,'topics').find(item=>item.id===file.topicId);
   if(!topic||topic.projId!==project.id)fail('Материал не связан с темой этого проекта');
  }
 }
 return true;
}
