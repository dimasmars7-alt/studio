import * as cloud from './cloud.js';
const $=id=>document.getElementById(id);
const status=$('telegram-status'),controls=$('telegram-controls'),link=$('telegram-start-link');
let linked=false,busy=false;
function say(t){status.textContent=t}
function show(){controls.hidden=!cloud.ready()||!cloud.signedIn();if(!cloud.ready())say('Нужен отдельный Supabase-проект и развернутые Edge Functions.');else if(!cloud.signedIn())say('Сначала войди в аккаунт в блоке «Облачная синхронизация».')}
async function action(fn){if(busy)return;busy=true;for(const b of controls.querySelectorAll('button'))b.disabled=true;try{await fn()}catch(e){say('Ошибка Telegram: '+String(e.message||e))}finally{busy=false;for(const b of controls.querySelectorAll('button'))b.disabled=false;show()}}
async function refresh(){
 if(!cloud.ready()||!cloud.signedIn()){linked=false;show();return}
 const x=await cloud.invokeFunction('life-telegram-connect',{action:'status'});
 linked=!!x.connected;
 $('telegram-connected').textContent=linked?'✅ Telegram привязан':'Telegram ещё не привязан';
 $('telegram-preferences').hidden=!linked;
 $('telegram-start-link').hidden=true;
 $('telegram-timezone').value=x.timezone||'Europe/Berlin';
 $('telegram-morning-time').value=x.morningTime||'09:00';
 $('telegram-evening-time').value=x.eveningTime||'21:00';
 $('telegram-morning').checked=!!x.morningEnabled;
 $('telegram-evening').checked=!!x.eveningEnabled;
 say(linked?'Соединение подтверждено. Можно настроить уведомления.':'Нажми «Привязать Telegram», затем нажми Start в боте.');
 show();
}
$('telegram-connect').addEventListener('click',()=>action(async()=>{
 const x=await cloud.invokeFunction('life-telegram-connect',{action:'connect'});
 link.href=x.url;link.hidden=false;say('Ссылка действует 10 минут. Открой её и нажми Start, затем проверь подключение.');
}));
$('telegram-refresh').addEventListener('click',()=>action(refresh));
$('telegram-disconnect').addEventListener('click',()=>action(async()=>{
 if(!confirm('Отключить Telegram-уведомления для этого аккаунта?'))return;
 await cloud.invokeFunction('life-telegram-connect',{action:'disconnect'});
 await refresh();
}));
$('telegram-preference-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
 if(!linked)throw Error('Сначала подключи Telegram');
 const body={action:'preferences',timezone:$('telegram-timezone').value,
  morningTime:$('telegram-morning-time').value,eveningTime:$('telegram-evening-time').value,
  morningEnabled:$('telegram-morning').checked,eveningEnabled:$('telegram-evening').checked};
 await cloud.invokeFunction('life-telegram-connect',body);
 say('Настройки сохранены. Доставка начнёт работать после включения серверного расписания.');
})});
document.addEventListener('life-cloud-auth',()=>{action(refresh)});
show();
if(cloud.signedIn())action(refresh);
