export function removeMilenaDemo(input){
 const state=structuredClone(input);
 const seeded=state.projects.filter(project=>
  project.name?.trim().toLowerCase()==='милена 7950'&&
  project.description==='Тюнинг и восстановление катера. Прибыл 14 октября 2026 года.'&&
  project.version==='2.0'
 );
 if(!seeded.length)return {state,changed:false};
 const projectIds=new Set(seeded.map(project=>project.id));
 state.projects=state.projects.filter(project=>!projectIds.has(project.id));
 for(const collection of ['tasks','shoots','posts','files','finances']){
  if(Array.isArray(state[collection]))state[collection]=state[collection].filter(item=>!projectIds.has(item.projId));
 }
 state.planner=state.planner||{};
 for(const collection of ['works','topics']){
  if(Array.isArray(state.planner[collection]))state.planner[collection]=state.planner[collection].filter(item=>!projectIds.has(item.projId));
 }
 const referencedIds=new Set([
  ...state.projects.map(item=>item.orgId),
  ...(state.tasks||[]).map(item=>item.orgId),
  ...(state.shoots||[]).map(item=>item.orgId),
  ...(state.posts||[]).map(item=>item.orgId),
  ...(state.files||[]).map(item=>item.orgId),
  ...(state.finances||[]).map(item=>item.orgId),
  ...((state.planner.catalog)||[]).map(item=>item.orgId),
  ...((state.planner.folders)||[]).filter(item=>item.scope==='org').map(item=>item.ownerId)
 ]);
 state.orgs=state.orgs.filter(org=>!(org.name?.trim().toLowerCase()==='бодрый боцман'&&
  Object.keys(org).every(key=>['id','name','type'].includes(key))&&!referencedIds.has(org.id)));
 return {state,changed:true};
}
