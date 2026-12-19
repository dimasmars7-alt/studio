import {cors,json,database,hashCode,sendTelegram,env,safeError} from '../_shared/life-telegram.ts';
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(req.headers.get('x-telegram-bot-api-secret-token')!==env('TELEGRAM_WEBHOOK_SECRET'))
   return json({error:'Forbidden'},403);
 try{
   const update=await req.json();
   const message=update?.message;
   if(!message||message.chat?.type!=='private'||message.from?.is_bot)return json({ok:true});
   const chatId=String(message.chat.id);
   const text=String(message.text||'').trim();
   if(/^\/stop(?:@\w+)?$/i.test(text)){
     await database('life_telegram_links?chat_id=eq.'+encodeURIComponent(chatId),{
       method:'PATCH',body:{chat_id:null,morning_enabled:false,evening_enabled:false,task_reminders_enabled:false,
         updated_at:new Date().toISOString()}
     });
     await sendTelegram(chatId,'Уведомления МОЙ ШТАБ 3.0 отключены. Для повторного подключения открой настройки приложения.');
     return json({ok:true});
   }
   const match=text.match(/^\/start(?:@\w+)?\s+([0-9a-f]{48})$/i);
   if(!match){
     await sendTelegram(chatId,'Привет! Открой «МОЙ ШТАБ 3.0» → Настройки → Telegram и нажми «Привязать Telegram».');
     return json({ok:true});
   }
   const digest=await hashCode(match[1]);
   const rows=await database('life_telegram_links?link_code_hash=eq.'+digest+
     '&link_code_expires_at=gt.'+encodeURIComponent(new Date().toISOString())+
     '&select=user_id');
   if(!rows?.length){
     await sendTelegram(chatId,'Код подключения истёк или уже использован. Создай новый код в настройках планера.');
     return json({ok:true});
   }
   const userId=rows[0].user_id;
   const updated=await database('life_telegram_links?user_id=eq.'+encodeURIComponent(userId)+
     '&link_code_hash=eq.'+digest,{method:'PATCH',prefer:'return=representation',body:{
       chat_id:chatId,link_code_hash:null,link_code_expires_at:null,updated_at:new Date().toISOString()
     }});
   if(!updated?.length){
     await sendTelegram(chatId,'Не удалось завершить привязку. Попробуй создать новый код.');
     return json({ok:true});
   }
   await sendTelegram(chatId,'✅ Telegram подключён к МОЙ ШТАБ 3.0! Теперь открой настройки планера и включи утренний план или вечерние итоги.');
   return json({ok:true});
 }catch(e){
   // Do not leak private data, chat IDs, or secrets in webhook responses.
   return json({ok:false,error:safeError(e).slice(0,120)},500);
 }
});
