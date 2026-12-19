import {cors,json,database,sendTelegram,env,safeError} from '../_shared/life-telegram.ts';
function localClock(timezone,instant){
 const parts=new Intl.DateTimeFormat('en-GB',{
   timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',
   hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }).formatToParts(instant);
 const value=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return {date:value.year+'-'+value.month+'-'+value.day,time:value.hour+':'+value.minute};
}
function summary(payload,date,kind){
 const tasks=(Array.isArray(payload?.tasks)?payload.tasks:[])
   .filter(t=>t&&t.date===date);
 if(kind==='morning'){
   const open=tasks.filter(t=>!t.done);
   const titles=open.slice(0,5).map((t,i)=>(i+1)+'. '+String(t.title||'Задача').slice(0,100));
   return '☀️ МОЙ ШТАБ 3.0 · План на '+date+'\n'+
     (open.length?titles.join('\n'):'На сегодня нет запланированных задач.')+
     (open.length>5?'\nИ ещё '+(open.length-5)+' задач(и).':'')+
     '\n\nХорошего дня!';
 }
 const done=tasks.filter(t=>t.done).length;
 return '🌙 МОЙ ШТАБ 3.0 · Итоги '+date+'\n'+
   'Выполнено задач: '+done+' из '+tasks.length+'.\n'+
   (done===tasks.length?'План выполнен!':'Невыполненные задачи можно перенести в планере.')+
   '\n\nПриятного отдыха!';
}
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(req.headers.get('x-cron-key')!==env('LIFE_CRON_KEY'))return json({error:'Forbidden'},403);
 try{
   const now=new Date();
   const links=await database('life_telegram_links?chat_id=not.is.null&select=user_id,chat_id,timezone,morning_time,evening_time,morning_enabled,evening_enabled&limit=500');
   let queued=0,sent=0,failed=0;
   const byUser=new Map();
   for(const link of links||[]){
     byUser.set(link.user_id,link);
     let clock;
     try{clock=localClock(link.timezone,now)}catch{continue}
     const dueMorning=link.morning_enabled&&String(link.morning_time).slice(0,5)===clock.time;
     const dueEvening=link.evening_enabled&&String(link.evening_time).slice(0,5)===clock.time;
     if(!dueMorning&&!dueEvening)continue;
     const states=await database('life_states?user_id=eq.'+encodeURIComponent(link.user_id)+'&select=payload&limit=1');
     for(const kind of ['morning','evening']){
       if(kind==='morning'&&!dueMorning||kind==='evening'&&!dueEvening)continue;
       const key=kind+':'+clock.date;
       const text=summary(states?.[0]?.payload||{},clock.date,kind);
       const result=await database('life_notification_outbox?on_conflict=user_id,notification_key',{
         method:'POST',prefer:'resolution=ignore-duplicates,return=representation',
         body:{user_id:link.user_id,notification_key:key,body:text}
       });
       if(result?.length)queued++;
     }
   }
   const due=await database('life_notification_outbox?sent_at=is.null&next_attempt_at=lte.'+
     encodeURIComponent(now.toISOString())+'&attempts=lt.5&order=created_at.asc&limit=100'+
     '&select=id,user_id,body,attempts');
   for(const item of due||[]){
     const link=byUser.get(item.user_id);
     if(!link?.chat_id)continue;
     try{
       await sendTelegram(link.chat_id,item.body);
       sent++;
       await database('life_notification_outbox?id=eq.'+item.id,{method:'PATCH',
         body:{sent_at:new Date().toISOString(),attempts:item.attempts+1,failure_reason:null}});
     }catch(e){
       failed++;
       const backoffMinutes=Math.min(60,5*Math.pow(2,item.attempts));
       await database('life_notification_outbox?id=eq.'+item.id,{method:'PATCH',
         body:{attempts:item.attempts+1,next_attempt_at:new Date(Date.now()+backoffMinutes*60000).toISOString(),
           failure_reason:safeError(e).slice(0,120)}});
     }
   }
   return json({queued,sent,failed});
 }catch(e){return json({error:safeError(e).slice(0,120)},500)}
});
