import {uid} from './model.js?v=20261015-v2';

const workNames=[
 'Демонтаж стеклопластиковой обшивки рубки','Проектирование, изготовление и монтаж новой обшивки рубки с сохранением крыши','Изготовление новых стекол рубки по образцу — 9 штук, триплекс','Монтаж новых стекол рубки','Демонтаж палубы кормового кокпита','Монтаж нового крышного люка в рубку','Частичный демонтаж фальшборта','Изготовление и монтаж нового фальшборта','Монтаж плавательной платформы с модернизацией под обводы корпуса','Монтаж привального бруса по периметру бортов и транца','Замена люка носовой каюты с подгонкой отверстия','Покраска подводной части необрастающим покрытием','Покраска бортов выше ватерлинии акриловой грунт-эмалью','Транспортировка Усть-Ижора — Порзолово с ап-слипованием','Мелкий ремонт корпуса — до 15 дефектов','Замена фанерной отбортовки под приборной панелью','Частичная замена фальшборта на крыше рубки','Проектирование, изготовление и монтаж палубы кормового кокпита','Покраска потопчин и носовой палубы полиуретановой краской','Демонтаж лееров, ремонт креплений и обратный монтаж'
];
const scene=(title,date,status='Запланирован',extra={})=>({id:uid(),title,shots:title,plan:'Общий',audio:'',stage:'До',status,filmed:status==='Снято',date,deadline:date,workIds:[],...extra});
const variant=(platform,format,date)=>({id:uid(),platform,format,text:'',date,ready:'Черновик',link:''});

export function ensureMilenaProject(input){
 const state=structuredClone(input);state.planner=state.planner||{version:2,topics:[],works:[],folders:[]};state.planner.folders=state.planner.folders||[];
 let org=state.orgs.find(x=>x.name.trim().toLowerCase()==='бодрый боцман');if(!org){org={id:uid(),name:'Бодрый Боцман'};state.orgs.push(org);}
 let project=state.projects.find(x=>x.orgId===org.id&&x.name.trim().toLowerCase()==='милена 7950');
 if(project)return {state,changed:false,orgId:org.id,projectId:project.id};
 project={id:uid(),orgId:org.id,name:'Милена 7950',description:'Тюнинг и восстановление катера. Прибыл 14 октября 2026 года.',startDate:'2026-10-14',endDate:'',archived:false,color:'#7055e8',contentPlatforms:['Telegram','VK','Instagram','YouTube'],weatherRule:'Покраска только при температуре +17…+23 °C',version:'2.0'};state.projects.push(project);
 const works=workNames.map((name,index)=>({id:uid(),projId:project.id,name,description:'',startDate:index===13?'2026-10-14':'',irreversible:[0,2,4,6,14,19].includes(index),status:index===13?'Выполнено':'Запланировано'}));state.planner.works.push(...works);
 const ids=indexes=>indexes.map(i=>works[i].id);
 const filmed=(titles)=>titles.map(title=>scene(title,'2026-10-14','Снято',{stage:title.includes('прибыт')?'До':'В процессе'}));
 const topics=[
  {title:'Прибытие и перегон',taskStatus:'Материал снят',workIds:ids([13]),scenes:filmed(['Перегон катера','Прибытие в тюнинг','Катер на территории']),variants:[variant('VK','Видео','2026-10-16'),variant('Telegram','Пост','2026-10-16'),variant('Instagram','Reels','2026-10-16')]},
  {title:'Подъём и такелажные работы',taskStatus:'Материал снят',workIds:[],scenes:filmed(['Подготовка строп','Подъём краном','Катер над площадкой','Установка на опоры','Финальный общий план']),variants:[variant('VK','Клип','2026-10-17'),variant('Telegram','Видео','2026-10-17'),variant('YouTube','Shorts','2026-10-17')]},
  {title:'Состояние катера и план работ',taskStatus:'Материал снят',workIds:works.map(x=>x.id),scenes:filmed(['Общий вид катера','Рубка и стекла','Кормовой кокпит','Фальшборт','Корпус','Палуба','Приборная панель','Комментарий мастера']),variants:[variant('YouTube','Выпуск','2026-10-18'),variant('VK','Видео','2026-10-18'),variant('Telegram','Пост','2026-10-18'),variant('Instagram','Reels','2026-10-18')]},
  {title:'Рубка: демонтаж и новая обшивка',taskStatus:'Подготовка',workIds:ids([0,1,16]),script:'Перед нами «Милена 7950». Начинаем большой этап восстановления рубки: фиксируем исходное состояние, аккуратно демонтируем старую обшивку и показываем основание.',scenes:[scene('Рубка до работ','2026-10-16','Запланирован',{beforeWork:true,beforeNote:'Снять до демонтажа',stage:'До'}),scene('Повреждения обшивки','2026-10-16','Запланирован',{beforeWork:true,beforeNote:'Снять до демонтажа',plan:'Крупный',stage:'До'}),scene('Места креплений','2026-10-16','Запланирован',{beforeWork:true,beforeNote:'Снять до демонтажа',plan:'Деталь',stage:'До'}),scene('Начало демонтажа','2026-10-16','Запланирован',{stage:'В процессе'}),scene('Первый элемент снят','2026-10-16','Запланирован',{stage:'В процессе'}),scene('Основание рубки','2026-10-16','Запланирован',{plan:'Деталь',stage:'В процессе'}),scene('Комментарий мастера','2026-10-16','Запланирован',{plan:'Средний',stage:'В процессе'})],variants:[variant('Instagram','Reels',''),variant('YouTube','Shorts',''),variant('YouTube','Выпуск','')]},
  {title:'Стекла и крышный люк',taskStatus:'Запланировано',workIds:ids([2,3,5])},{title:'Кормовой кокпит и новая палуба',taskStatus:'Запланировано',workIds:ids([4,17])},{title:'Фальшборт и леера',taskStatus:'Запланировано',workIds:ids([6,7,19])},{title:'Свимдек и привальный брус',taskStatus:'Запланировано',workIds:ids([8,9])},{title:'Ремонт корпуса, люк и приборная панель',taskStatus:'Запланировано',workIds:ids([10,14,15])},{title:'Покраска подводной части и бортов',taskStatus:'Ожидает погоды',workIds:ids([11,12])},{title:'Покраска потопчин и носовой палубы',taskStatus:'Запланировано',workIds:ids([18])},{title:'Финальный обзор результата',taskStatus:'Запланировано',workIds:[]}
 ].map((t,index)=>({id:uid(),projId:project.id,title:t.title,taskStatus:t.taskStatus,script:t.script||'',rubric:'',workIds:t.workIds,scenes:t.scenes||[],variants:t.variants||[],preparation:[],approval:'Не отправлено',answers:{},folderIds:[],order:index+1}));
 state.planner.topics.push(...topics);return {state,changed:true,orgId:org.id,projectId:project.id};
}

export function removeMilenaDemo(input){
 // Never delete user data during application startup. Cleanup of old demo data
 // must be an explicit, reversible action rather than an implicit migration.
 return {state:structuredClone(input),changed:false};
 /*
 const state=structuredClone(input),demo=state.projects.filter(p=>p.name?.trim().toLowerCase()==='милена 7950'&&p.description==='Тюнинг и восстановление катера. Прибыл 14 октября 2026 года.'&&p.version==='2.0');
 let changed=false;
 const ids=new Set(demo.map(p=>p.id));
 if(ids.size){
  state.projects=state.projects.filter(p=>!ids.has(p.id));
  state.tasks=(state.tasks||[]).filter(x=>!ids.has(x.projId));
  state.shoots=(state.shoots||[]).filter(x=>!ids.has(x.projId));
  state.posts=(state.posts||[]).filter(x=>!ids.has(x.projId));
  state.planner=state.planner||{};
  state.planner.works=(state.planner.works||[]).filter(x=>!ids.has(x.projId));
  state.planner.topics=(state.planner.topics||[]).filter(x=>!ids.has(x.projId));
  changed=true;
 }
 // An earlier planner startup seeded this demo organization on every load.
 // Remove only the untouched seed record, never an organization with user data.
 const referencedIds=new Set([
  ...state.projects.map(x=>x.orgId),...(state.tasks||[]).map(x=>x.orgId),...(state.shoots||[]).map(x=>x.orgId),
  ...(state.posts||[]).map(x=>x.orgId),...(state.files||[]).map(x=>x.orgId),...(state.finances||[]).map(x=>x.orgId),
  ...((state.planner?.catalog)||[]).map(x=>x.orgId),...((state.planner?.folders)||[]).filter(x=>x.scope==='org').map(x=>x.ownerId)
 ]);
 const orphanIds=new Set(state.orgs.filter(o=>o.name?.trim().toLowerCase()==='бодрый боцман'&&Object.keys(o).every(k=>['id','name','type'].includes(k))&&!referencedIds.has(o.id)).map(o=>o.id));
 if(orphanIds.size){state.orgs=state.orgs.filter(o=>!orphanIds.has(o.id));changed=true;}
 return {state,changed}; */
}
