import {escape as e,button as b,empty} from './ui.js';

const phases=[['before','До работ'],['process','Процесс'],['result','Результат']];

export function projectWorkArea(project,works,selectedId=''){
 if(!project)return '';
 const selected=works.find(work=>work.id===selectedId)||works[0];
 const cards=works.map(work=>{
  const plan=work.shootPlan||{},active=selected?.id===work.id;
  return '<article class="account-work-card'+(active?' is-selected':'')+'"><div class="account-work-card-copy"><strong>'+e(work.name)+'</strong><span>'+e(work.status||'Запланировано')+(work.startDate?' · '+e(work.startDate):' · Дата не назначена')+'</span><small>'+e(work.description||'Описание работы ещё не добавлено')+'</small>'+(plan.date?'<small>Съёмка: '+e(plan.date)+(plan.operator?' · '+e(plan.operator):'')+'</small>':'')+'</div><div class="account-work-actions">'+b('account-work-select',plan.date?'План съёмки':'Запланировать съёмку','data-id="'+e(work.id)+'"')+b('account-work-edit','Изменить','data-id="'+e(work.id)+'"')+'</div></article>';
 }).join('');
 const plan=selected?.shootPlan||{};
 const form=selected?'<div class="account-work-plan"><div class="account-work-plan-heading"><h3>План съёмки</h3><span>'+e(selected.name)+'</span></div><p class="small-note">Выберите, какие этапы работы важно снять. Дату и оператора можно назначить позже.</p><div class="account-work-phases">'+phases.map(([key,label])=>'<label><input type="checkbox" data-work-phase="'+key+'" '+(plan[key]?'checked':'')+'><span>'+label+'</span></label>').join('')+'</div><label class="field">Дата съёмки<input type="date" data-work-plan-date value="'+e(plan.date||'')+'"></label><label class="field">Оператор<input type="text" data-work-plan-operator value="'+e(plan.operator||'')+'" placeholder="Пока не назначен"></label>'+b('account-work-plan-save','Сохранить план','data-id="'+e(selected.id)+'"','primary')+'</div>':'<div class="account-work-plan-empty">Выберите работу, чтобы составить план её съёмки.</div>';
 return '<section class="account-project-workspace"><div class="account-project-workspace-head"><div><span class="eyebrow">ПРОЕКТ ОРГАНИЗАЦИИ</span><h2>'+e(project.name)+'</h2><p>Работы по проекту и съёмка каждого этапа.</p></div><div class="account-project-workspace-actions">'+b('account-project-open','Перейти в контент-план','data-id="'+e(project.id)+'"')+b('edit','Настроить проект','data-type="projects" data-id="'+e(project.id)+'"')+'</div></div><div class="account-work-layout"><div class="account-work-list"><div class="account-work-list-head"><h3>Работы организации <span>'+works.length+'</span></h3>'+b('account-work-create','＋ Добавить работу','data-project-id="'+e(project.id)+'"','primary')+'</div>'+(cards||empty('Работ пока нет','Добавьте работы по этому проекту, чтобы затем спланировать съёмку.'))+'</div><aside class="account-work-plan-panel">'+form+'</aside></div><div class="account-work-flow"><span>Работа организации</span><span>→</span><span>План съёмки</span><span>→</span><span>Материалы в контент-плане</span></div></section>';
}

