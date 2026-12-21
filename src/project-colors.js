export const validColor=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c);
const palette=['#c86f4a','#d9b58c','#2b3035','#1b2a33','#8d6a4b','#6e8b78','#a45a3b','#b78a55','#536b73','#8b7660','#658374','#9b6250'];
export function isLegacyPurple(value){
 const color=String(value||'').replace('#','');if(!/^[0-9a-f]{6}$/i.test(color))return false;
 const channels=[0,2,4].map(i=>parseInt(color.slice(i,i+2),16)/255),max=Math.max(...channels),min=Math.min(...channels),delta=max-min;
 if(!delta)return false;
 let h=max===channels[0]?((channels[1]-channels[2])/delta)%6:max===channels[1]?(channels[2]-channels[0])/delta+2:(channels[0]-channels[1])/delta+4;
 h=(h*60+360)%360;const saturation=delta/(1-Math.abs(2*((max+min)/2)-1));
 return h>=235&&h<=325&&saturation>.18;
}
export function brandColor(value,fallback='#c86f4a'){
 const color=String(value||'').toLowerCase();
 return validColor(color)&&!isLegacyPurple(color)?color:fallback;
}
export function nextProjectColor(projects){
 const used=new Set(projects.map(p=>(p.color||'').toLowerCase()));
 for(const color of palette)if(!used.has(color))return color;
 return palette[(projects.length||0)%palette.length];
}
export function ensureProjectColors(state){
 for(const project of state.projects)if(!validColor(project.color)||isLegacyPurple(project.color))project.color=nextProjectColor(state.projects);
 return state;
}
export const projectColor=(state,id)=>brandColor(state.projects.find(project=>project.id===id)?.color,'#85889b');
export const projectName=(state,id)=>state.projects.find(project=>project.id===id)?.name||'Без проекта';
export function generalShoots(state){
 const topics=state.planner?.topics||[],linked=new Set(topics.flatMap(topic=>topic.scenes.filter(scene=>scene.date).map(scene=>scene.shootId)).filter(Boolean));
 return [...state.shoots.filter(shoot=>!linked.has(shoot.id)).map(shoot=>({...shoot,projId:shoot.projId||topics.find(topic=>topic.legacyShootId===shoot.id)?.projId||state.posts.find(post=>post.shootId===shoot.id)?.projId||''})),...topics.flatMap(topic=>topic.scenes.filter(scene=>scene.date).map(scene=>({id:scene.id,topicId:topic.id,projId:topic.projId,title:scene.title,date:scene.date,source:'planner',sceneId:scene.id,time:'',place:'',desc:scene.shots||''})))];
}
