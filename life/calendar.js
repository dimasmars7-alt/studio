// Read-only calendar views over the shared local task model.
// Each click selects a date in the same data model; there are no duplicate event records.
const $=id=>document.getElementById(id);
const input=$('calendar-date'),board=$('calendar-board'),buttons=[...document.querySelectorAll('[data-calendar-mode]')];
let mode='week';
function parse(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return new Date();const [y,m,d]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1,d))}
function key(d){return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0')}
function shift(d,n){const x=new Date(d);x.setUTCDate(x.getUTCDate()+n);return x}
function startOfWeek(d){return shift(d,-(d.getUTCDay()+6)%7)}
function dateLabel(d){return d.toLocaleDateString('ru-RU',{timeZone:'UTC',day:'numeric',month:'short'})}
function allTasks(){return (window.lifeApp?.getState().tasks||[]).filter(t=>t?.date).slice().sort((a,b)=>(a.time||'').localeCompare(b.time||''))}
function button(label,cls){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;return b}
function render(){
 board.replaceChildren();
 const selected=input.value,focus=parse(selected),tasks=allTasks();
 $('calendar-period').textContent=focus.toLocaleDateString('ru-RU',{timeZone:'UTC',month:'long',year:'numeric'});
 buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.calendarMode===mode)));
 if(mode==='day'){
   board.className='calendar-board calendar-day';
   const dayTasks=tasks.filter(t=>t.date===selected);
   if(!dayTasks.length){const p=document.createElement('p');p.className='helper';p.textContent='На выбранную дату пока нет задач.';board.append(p);return}
   for(const t of dayTasks){const el=document.createElement('div');el.className='calendar-event';el.append(
     document.createTextNode((t.time?t.time+' · ':'')+t.title),
     document.createTextNode(t.done?' ✓':'')
   );board.append(el)}
   return;
 }
 board.className='calendar-board calendar-grid';
 const first=mode==='week'?startOfWeek(focus):startOfWeek(new Date(Date.UTC(focus.getUTCFullYear(),focus.getUTCMonth(),1)));
 const count=mode==='week'?7:42;
 for(let i=0;i<count;i++){
   const d=shift(first,i),s=key(d),events=tasks.filter(t=>t.date===s);
   const cell=document.createElement('button');cell.type='button';cell.className='calendar-cell';
   if(s===selected)cell.classList.add('calendar-selected');
   if(mode==='month'&&d.getUTCMonth()!==focus.getUTCMonth())cell.classList.add('calendar-other');
   const head=document.createElement('strong');head.textContent=(mode==='week'?['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][i]:['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][i%7])+' · '+dateLabel(d);
   cell.append(head);
   events.slice(0,3).forEach(t=>{const e=document.createElement('span');e.className='calendar-event';e.textContent=(t.time?t.time+' ':'')+t.title+(t.done?' ✓':'');cell.append(e)});
   if(events.length>3){const more=document.createElement('small');more.textContent='+'+(events.length-3)+' задач';cell.append(more)}
   cell.addEventListener('click',()=>{input.value=s;input.dispatchEvent(new Event('change'))});
   board.append(cell);
 }
}
buttons.forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.calendarMode;render()}));
$('calendar-prev').addEventListener('click',()=>{
 const d=parse(input.value);
 if(mode==='month')d.setUTCMonth(d.getUTCMonth()-1);
 else d.setUTCDate(d.getUTCDate()-(mode==='week'?7:1));
 input.value=key(d);input.dispatchEvent(new Event('change'))
});
$('calendar-next').addEventListener('click',()=>{
 const d=parse(input.value);
 if(mode==='month')d.setUTCMonth(d.getUTCMonth()+1);
 else d.setUTCDate(d.getUTCDate()+(mode==='week'?7:1));
 input.value=key(d);input.dispatchEvent(new Event('change'))
});
$('calendar-add-task').addEventListener('click',()=>{
 window.lifeApp.openPage('tasks');
 $('task-date').value=input.value;
 $('task-title').focus();
});
input.addEventListener('change',render);
document.addEventListener('life-data-change',render);
render();
