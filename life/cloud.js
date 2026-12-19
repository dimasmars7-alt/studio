import {lifeCloudConfig,lifeCloudConfigured} from './cloud-config.js';
const AUTH_KEY='moy-shtab-3-cloud-auth';
let auth=read();
function read(){try{const x=JSON.parse(sessionStorage.getItem(AUTH_KEY)||'null');return x&&x.access_token&&x.refresh_token?x:null}catch{return null}}
function saveSession(value){auth=value||null;if(auth)sessionStorage.setItem(AUTH_KEY,JSON.stringify(auth));else sessionStorage.removeItem(AUTH_KEY)}
function config(){if(!lifeCloudConfigured())throw Error('Облако не настроено. Нужен отдельный проект Supabase и миграция life_states.')}
async function result(response){
  const body=await response.text();
  let payload;try{payload=body?JSON.parse(body):null}catch{payload=body}
  if(!response.ok){const error=Error(payload?.msg||payload?.message||payload?.error_description||payload?.error||('HTTP '+response.status));error.status=response.status;throw error}
  return payload
}
async function authCall(path,payload){
  config();
  return result(await fetch(lifeCloudConfig.url+'/auth/v1/'+path,{method:'POST',
    headers:{apikey:lifeCloudConfig.publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify(payload)}))
}
export function ready(){return lifeCloudConfigured()}
export function signedIn(){return !!auth?.access_token}
export function email(){return auth?.user?.email||''}
export async function login(mail,password){
  const x=await authCall('token?grant_type=password',{email:mail,password});
  if(!x.access_token||!x.refresh_token)throw Error('Сессия не получена');
  x.expires_at=Math.floor(Date.now()/1000)+(Number(x.expires_in)||3600);saveSession(x);return x
}
export async function signup(mail,password){
  const x=await authCall('signup',{email:mail,password});
  if(x.access_token){x.expires_at=Math.floor(Date.now()/1000)+(Number(x.expires_in)||3600);saveSession(x)}
  return {confirmationRequired:!x.access_token}
}
export function logout(){saveSession(null)}
async function token(){
  if(!signedIn())throw Error('Войди в личный аккаунт');
  if(Date.now()/1000 < Number(auth.expires_at||0)-45)return auth.access_token;
  const x=await authCall('token?grant_type=refresh_token',{refresh_token:auth.refresh_token});
  if(!x.access_token||!x.refresh_token){logout();throw Error('Сессия истекла, войди снова')}
  x.expires_at=Math.floor(Date.now()/1000)+(Number(x.expires_in)||3600);
  saveSession(x);return x.access_token
}
async function api(path,method='GET',body){
  config();
  const accessToken=await token();
  return result(await fetch(lifeCloudConfig.url+path,{
    method,
    headers:{
      apikey:lifeCloudConfig.publishableKey,
      Authorization:'Bearer '+accessToken,
      Accept:'application/json',
      ...(body===undefined?{}:{'Content-Type':'application/json'}),
    },
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  }))
}
export async function readState(){
  const rows=await api('/rest/v1/life_states?select=payload,revision,updated_at&limit=1');
  return rows?.[0]||null
}
export async function writeState(payload,expectedRevision){
  const rows=await api('/rest/v1/rpc/life_save_state','POST',{
    expected_revision:expectedRevision,
    state_payload:payload
  });
  if(!rows?.length)throw Error('Сервер не подтвердил сохранение');
  return rows[0]
}

export async function invokeFunction(name,body){
  if(!['life-telegram-connect'].includes(name))throw Error('Неизвестная функция');
  const accessToken=await token();
  return result(await fetch(lifeCloudConfig.url+'/functions/v1/'+name,{
    method:'POST',
    headers:{
      apikey:lifeCloudConfig.publishableKey,
      Authorization:'Bearer '+accessToken,
      'Content-Type':'application/json'
    },
    body:JSON.stringify(body)
  }))
}
