import {cors,json,requirePost,database,userFromBearer,secureRandomHex,hashCode,env,safeError} from '../_shared/life-telegram.ts';
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 try{
  requirePost(req);
  const user=await userFromBearer(req);
  const body=await req.json().catch(()=>({}));
  const action=String(body.action||'status');
  const filter='life_telegram_links?user_id=eq.'+encodeURIComponent(user.id);
  if(action==='status'){
    const rows=await database(filter+'&select=chat_id,timezone,morning_time,evening_time,morning_enabled,evening_enabled,task_reminders_enabled');
    const row=rows?.[0];
    return json({connected:!!row?.chat_id,timezone:row?.timezone||'Europe/Berlin',
      morningTime:row?.morning_time?.slice(0,5)||'09:00',eveningTime:row?.evening_time?.slice(0,5)||'21:00',
      morningEnabled:!!row?.morning_enabled,eveningEnabled:!!row?.evening_enabled});
  }
  if(action==='connect'){
    const code=secureRandomHex(24);
    const hash=await hashCode(code);
    const username=env('TELEGRAM_BOT_USERNAME').replace(/^@/,'');
    if(!/^[A-Za-z0-9_]{5,32}$/.test(username))throw Error('Incorrect bot username');
    await database('life_telegram_links?on_conflict=user_id',{method:'POST',
      prefer:'resolution=merge-duplicates,return=minimal',
      body:{user_id:user.id,link_code_hash:hash,link_code_expires_at:new Date(Date.now()+10*60*1000).toISOString()}});
    return json({url:'https://t.me/'+username+'?start='+code,expiresInSeconds:600});
  }
  if(action==='disconnect'){
    await database(filter,{method:'PATCH',body:{chat_id:null,link_code_hash:null,link_code_expires_at:null,
      morning_enabled:false,evening_enabled:false,task_reminders_enabled:false,updated_at:new Date().toISOString()}});
    return json({disconnected:true});
  }
  if(action==='preferences'){
    const timezone=String(body.timezone||'Europe/Berlin');
    try{new Intl.DateTimeFormat('en-US',{timeZone:timezone})}catch{throw Error('Некорректный часовой пояс')}
    const morningTime=String(body.morningTime||'09:00'),eveningTime=String(body.eveningTime||'21:00');
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(morningTime)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(eveningTime))throw Error('Некорректное время');
    const rows=await database(filter+'&select=chat_id');
    if(!rows?.[0]?.chat_id)throw Error('Сначала привяжи Telegram');
    await database(filter,{method:'PATCH',body:{
      timezone,morning_time:morningTime,evening_time:eveningTime,
      morning_enabled:!!body.morningEnabled,evening_enabled:!!body.eveningEnabled,updated_at:new Date().toISOString()
    }});
    return json({saved:true});
  }
  return json({error:'Unknown action'},400);
 }catch(e){
   const message=safeError(e);
   return json({error:message},message.includes('Authorization')||message.includes('Session')?401:400);
 }
});
