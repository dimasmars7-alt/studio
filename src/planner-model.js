import {validateTiming} from './scene-timing.js?v=20261012-cloud1';
import {uid} from './model.js?v=20261012-cloud1';
import {moscowDate,addDays,published} from './planning.js?v=20261012-cloud1';
import {validateTopicGraph} from './planner-integrity.js?v=20261203-integrity1';
export {moscowDate,addDays};
export const platforms={Telegram:['Пост','Фото','Видео'],VK:['Пост','Клип','Видео','Альбом'],Instagram:['Публикация','Сторис','Reels'],YouTube:['Shorts','Выпуск']};
export const approval=['Не отправлено','На согласовании','Согласовано','Нужны правки'];
export const readiness=['Черновик','Готово','Опубликовано'];
const legacyFormat=(platform,post)=>post.format==='video'?(platform==='Instagram'?'Reels':platform==='YouTube'?'Выпуск':'Видео'):post.format==='stories'?'Сторис':platform==='Instagram'?'Публикация':'Пост';
export function validDate(value){if(!value)return true;try{return /^\d{4}-\d{2}-\d{2}$/.test(value)&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value}catch{return false}}
export function plannerState(s){const p=s.planner||{version:1,topics:[],works:[],folders:[],catalog:[]};p.topics=p.topics||[];p.works=p.works||[];p.folders=p.folders||[];p.catalog=p.catalog||[];return p;}
export function importLegacy(s){
 const next=structuredClone(s);next.planner=plannerState(next);if(next.planner.legacyImported)return {state:next,changed:false};let changed=!s.planner;
 const known=new Map(next.planner.topics.flatMap(t=>t.variants.filter(v=>v.legacyPostId).map(v=>[v.legacyPostId,{t,v}])));
 for(const post of next.posts){
 if(!next.projects.some(project=>project.id===post.projId))continue;
 const found=known.get(post.id),social=next.socials.find(x=>x.id===post.social),platform=social?.name||'Не выбрано';
 // Legacy records are imported only once. Once a topic variant exists, the
 // legacy post must never overwrite the canonical topic data again.
 if(found)continue;
 const format=legacyFormat(platform,post);
 const legacyShoot=post.shootId?next.shoots.find(x=>x.id===post.shootId&&(!x.projId||x.projId===post.projId)):null;
 const scene=legacyShoot?{id:uid(),title:legacyShoot.title||'Съёмка',shots:legacyShoot.desc||'',date:legacyShoot.date||'',time:legacyShoot.time||'',status:'Запланирован',legacyShootId:legacyShoot.id,workIds:[]} : null;
 next.planner.topics.push({id:uid(),projId:post.projId,title:post.title,script:post.text||'',rubric:post.rubric||'',workIds:[],scenes:scene?[scene]:[],preparation:[],approval:'Не отправлено',answers:{},legacyShootId:post.shootId||'',legacyPortfolioId:post.portfolioId||'',variants:[{id:uid(),legacyPostId:post.id,legacyStatus:post.status||'',legacySocial:post.social||'',platform,format,text:post.text||'',date:post.date||'',ready:published(next,post)?'Опубликовано':'Черновик',link:post.link||''}]});changed=true;
  }
 next.planner.legacyImported=true;changed=true;
 return {state:next,changed};
}
export function newTopic(projId){return {id:uid(),projId,title:'',script:'',rubric:'',workIds:[],scenes:[],variants:[],preparation:[],approval:'Не отправлено',answers:{}};}
export function saveTopic(s,topic,context={}){
 validateTopic(s,topic);validateTopicGraph(s,topic,context);const next=structuredClone(s);next.planner=plannerState(next);const record=structuredClone(topic),old=next.planner.topics.some(x=>x.id===record.id);
 if(old)next.planner.topics=next.planner.topics.map(x=>x.id===record.id?record:x);else next.planner.topics.push(record);return next;
}
export function validateTopic(s,t){
 if(!t.title.trim())throw Error('Введите тему');if(!s.projects.some(x=>x.id===t.projId))throw Error('Проект не найден');
 if(!validDate(t.day))throw Error('Проверьте общий день публикации');
 for(const group of ['variants','scenes','preparation']){const ids=t[group].map(x=>x.id);if(new Set(ids).size!==ids.length)throw Error('Повторяющиеся ID');}
 for(const v of t.variants){if(!v.platform||v.platform==='Не выбрано')throw Error('Выберите площадку публикации');if(platforms[v.platform]&&!platforms[v.platform].includes(v.format))throw Error('Выберите формат площадки '+v.platform);if(!validDate(v.date))throw Error('Проверьте дату публикации');if(v.link&&!/^https?:\/\//i.test(v.link))throw Error('Ссылка должна начинаться с https:// или http://');}
 validateTiming(t.scenes);
 for(const x of t.scenes){if(x.status!==undefined&&!['Запланирован','Снято','Переснять'].includes(x.status))throw Error('Проверьте статус кадра');if(x.plan&&!['Общий','Средний','Крупный','Деталь'].includes(x.plan))throw Error('Проверьте план кадра');if(x.stage&&!['До','В процессе','После'].includes(x.stage))throw Error('Проверьте этап кадра');if(!x.title.trim())throw Error('Укажите, что снять в каждой сцене');if(!validDate(x.date)||!validDate(x.deadline))throw Error('Проверьте даты сцен');if(x.date&&x.deadline&&x.date>x.deadline)throw Error('Дата съёмки сцены позже крайнего срока');}
 if(!approval.includes(t.approval))throw Error('Проверьте согласование');
 if(t.preparation.some(x=>!validDate(x.deadline)))throw Error('Проверьте дедлайн подготовки');
 if(t.preparation.some(x=>!x.text?.trim()))throw Error('Введите действие подготовки или удалите пустую строку');
}
export function weekEvents(s,projId,from){const to=addDays(from,6),p=plannerState(s),topics=p.topics.filter(x=>x.projId===projId),events=[];for(const t of topics){for(const x of t.scenes){if(x.date>=from&&x.date<=to)events.push({kind:'shoot',date:x.date,title:x.title,topic:t.id,note:x.filmed?'Снято':'Снять',deadline:x.deadline,before:x.beforeWork});if(x.deadline>=from&&x.deadline<=to&&!x.filmed)events.push({kind:'deadline',date:x.deadline,title:x.title,topic:t.id,note:'Крайний срок съёмки',before:x.beforeWork});}for(const v of t.variants)if(v.date>=from&&v.date<=to)events.push({kind:'post',date:v.date,title:t.title,topic:t.id,note:v.platform+' · '+v.format+' · '+v.ready});}return events;}
export function draftFromAnswers(a){
 const sections=[['ТЕМА И ЗАДАЧА',[a.problem,a.work]],['ДЛЯ КОГО И ЗАЧЕМ',[a.audience,a.goal]],['ПЛОЩАДКА И ФОРМАТ',[a.platform,a.format]],['НАЧАЛО',[a.problem]],['СЪЁМКА И КАДРЫ',[a.available,a.mustCapture]],['ПОДТВЕРЖДЁННЫЕ ФАКТЫ / РЕЗУЛЬТАТ',[a.facts]],['В КАДРЕ И РЕПЛИКИ',[a.speaker]],['ДЛИНА И ТОН',[a.length,a.tone]],['ДАТЫ',[a.shootDate?'Съёмка: '+a.shootDate:'',a.deadline?'Крайний срок: '+a.deadline:'']],['ЗАВЕРШЕНИЕ',[a.goal]]];return 'СТРУКТУРИРОВАННЫЙ ЧЕРНОВИК ПО ВАШИМ ОТВЕТАМ\n\n'+sections.map(([title,values])=>title+'\n'+(values.filter(Boolean).join('\n')||'[Дополнить вручную]')).join('\n\n');
}
