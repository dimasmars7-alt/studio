// Server-only helpers for the isolated personal Supabase project.
export const cors={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-cron-key, x-telegram-bot-api-secret-token',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Content-Type':'application/json; charset=utf-8'
};
export const env=(name)=>{const value=Deno.env.get(name);if(!value)throw Error('Missing environment configuration: '+name);return value};
export const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
export function safeError(e){return String(e?.message||e).replace(/(bot\d+:[A-Za-z0-9_-]+)/g,'[redacted]')}
export function requirePost(req){if(req.method!=='POST')throw Error('Method not allowed')}
export async function database(path,{method='GET',body,prefer}={}){
  const res=await fetch(env('SUPABASE_URL')+'/rest/v1/'+path,{
    method,
    headers:{
      apikey:env('SUPABASE_SERVICE_ROLE_KEY'),
      Authorization:'Bearer '+env('SUPABASE_SERVICE_ROLE_KEY'),
      ...(body===undefined?{}:{'Content-Type':'application/json'}),
      ...(prefer?{Prefer:prefer}:{})
    },
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  const str=await res.text();
  let payload;try{payload=str?JSON.parse(str):null}catch{payload=str}
  if(!res.ok)throw Error('Database error '+res.status);
  return payload;
}
export async function userFromBearer(req){
  const authorization=req.headers.get('authorization')||'';
  if(!/^Bearer [A-Za-z0-9_.-]+$/i.test(authorization))throw Error('Authorization required');
  const r=await fetch(env('SUPABASE_URL')+'/auth/v1/user',{
    headers:{apikey:env('SUPABASE_SERVICE_ROLE_KEY'),Authorization:authorization}
  });
  if(!r.ok)throw Error('Session expired or invalid');
  const user=await r.json();if(!user?.id)throw Error('User not found');
  return user;
}
export function secureRandomHex(bytes=24){const raw=new Uint8Array(bytes);crypto.getRandomValues(raw);return Array.from(raw,b=>b.toString(16).padStart(2,'0')).join('')}
export async function hashCode(code){
  const input=new TextEncoder().encode(code+env('LIFE_LINK_PEPPER'));
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',input));
  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function sendTelegram(chatId,text){
  const r=await fetch('https://api.telegram.org/bot'+env('TELEGRAM_BOT_TOKEN')+'/sendMessage',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({chat_id:chatId,text,disable_web_page_preview:true})
  });
  const x=await r.json().catch(()=>({ok:false}));
  if(!r.ok||!x.ok)throw Error('Telegram delivery error '+r.status);
  return x;
}
