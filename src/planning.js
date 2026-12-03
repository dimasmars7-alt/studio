import {escape as e,button as b,badge,pretty} from './ui.js?v=20261127-time4';
export function moscowDate(now=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now),value=type=>parts.find(x=>x.type===type).value;return value('year')+'-'+value('month')+'-'+value('day');}
export function addDays(key,n){const d=new Date(key+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
const statusName=(s,x)=>(s.statuses.find(v=>v.id===x.status)?.name||'').trim();
export function published(s,x){return /^(опубликован[аоы]?|published)$/i.test(statusName(s,x));}
export function readiness(s,x){
 if(published(s,x))return 'Опубликовано';
 const name=statusName(s,x);
 if(!x.text?.trim())return 'Нет сценария';
 if(/^(готов[аоы]?|готов[аоы]? к публикации|ready)$/i.test(name))return 'Готово по статусу';
 if(/^(черновик|идея|в работе|на согласовании|draft)$/i.test(name))return 'Статус: '+name;
 return name?'Проверьте статус: '+name:'Статус не указан';
}
export function weekOverview(s,u,today=moscowDate()){
 const end=addDays(today,6),scope=s.posts.filter(x=>x.projId===u.projId&&(!u.postSocial||x.social===u.postSocial));
 const planned=scope.filter(x=>x.date>=today&&x.date<=end&&!published(s,x)).sort((a,b)=>a.date.localeCompare(b.date));
 const needs=planned.filter(x=>readiness(s,x)!=='Готово по статусу');
 const overdue=scope.filter(x=>x.date&&x.date<today&&!published(s,x)).sort((a,b)=>a.date.localeCompare(b.date));
 return {today,end,planned,needs,overdue};
}
export function weekHtml(s,u){
 const w=weekOverview(s,u),full=key=>new Date(key+'T12:00:00Z').toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'long',year:'numeric'});
 const scope=e(s.projects.find(x=>x.id===u.projId)?.name||'Проект')+' · '+e(u.postSocial?(s.socials.find(x=>x.id===u.postSocial)?.name||u.postSocial.replace('platform:','')):'Все площадки');
 return '<section class="card cp-week"><div class="cp-week-heading"><h2>Ближайшие 7 дней</h2><span>'+e(full(w.today))+' — '+e(full(w.end))+'</span></div><p class="cp-week-note">'+scope+' · по Москве · без ограничения поиском и фильтром статуса</p><div class="cp-week-grid">'+[['planned','Запланировано',w.planned],['needs','Требуют внимания',w.needs],['overdue','Срок прошёл',w.overdue]].map(([key,title,rows])=>'<div class="cp-week-group"><h3>'+title+' <span class="cp-count">'+rows.length+'</span></h3>'+(rows.length?rows.map(x=>b('edit','<strong>'+e(x.title)+'</strong><span>'+pretty(x.date)+' · '+e(s.socials.find(v=>v.id===x.social)?.name||'Без площадки')+'</span><small>'+e(readiness(s,x))+'</small>','data-type="posts" data-id="'+e(x.id)+'"','cp-week-post')).join(''):'<p class="muted">Нет публикаций</p>')+'</div>').join('')+'</div><p class="cp-week-note">«Срок прошёл» — дата раньше сегодня, статус не подтверждает публикацию. Для пользовательских статусов проверьте запись; наличие текста само по себе не означает готовность.</p></section>';
}
export const templates={video:'НАЧАЛО\n[Как привлечь внимание и обозначить тему]\n\nСЦЕНЫ / КАДРЫ\n[Последовательность кадров и действий]\n\nРЕПЛИКИ\n[Что сказать в кадре или за кадром]\n\nЗАВЕРШЕНИЕ\n[Вывод и следующий шаг для зрителя]',post:'ОСНОВНАЯ МЫСЛЬ\n[Что читатель должен понять]\n\nТЕКСТ\n[Вступление и основной текст]\n\nФОТОГРАФИИ\n[Какие фотографии выбрать и в каком порядке]\n\nЗАВЕРШЕНИЕ\n[Вывод и следующий шаг для читателя]'};
