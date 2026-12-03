import {defaults,normalize} from './model.js?v=20261130-settings1';
const updates=typeof BroadcastChannel==='function'?new BroadcastChannel('studio-workspace-updates'):null;
let db;
export async function openStore(){
 db=await new Promise((resolve,reject)=>{
 const request=indexedDB.open('studio-workspace',2);
 request.onupgradeneeded=()=>{const database=request.result;if(!database.objectStoreNames.contains('state'))database.createObjectStore('state');if(!database.objectStoreNames.contains('backups'))database.createObjectStore('backups');};
 request.onsuccess=()=>resolve(request.result);
 request.onerror=()=>reject(request.error);
 request.onblocked=()=>reject(Error('Закройте другие вкладки студии и повторите загрузку'));
 });
 db.onversionchange=()=>db.close();
 const saved=await new Promise((resolve,reject)=>{const r=db.transaction('state').objectStore('state').get('current');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 if(saved){const state=normalize(saved);if(JSON.stringify(state.projects)!==JSON.stringify(saved.projects)||JSON.stringify(state.orgs)!==JSON.stringify(saved.orgs)||JSON.stringify(state.profile)!==JSON.stringify(saved.profile))await persist(state);return {state,migrated:false};}
 const legacy=localStorage.getItem('studio');
 if(legacy){const state=normalize(JSON.parse(legacy));await persist(state);return {state,migrated:true}}
 const state=defaults();await persist(state);return {state,migrated:false};
}
export function persist(state){
 return new Promise((resolve,reject)=>{
 const tx=db.transaction('state','readwrite');tx.objectStore('state').put(state,'current');
 tx.oncomplete=()=>{updates?.postMessage({type:'state-updated'});resolve()};tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Не удалось сохранить данные'));
 });
}
export function onStoreUpdate(callback){if(!updates)return()=>{};const listener=event=>{if(event.data?.type==='state-updated')callback()};updates.addEventListener('message',listener);return()=>updates.removeEventListener('message',listener)}

export function backupState(state,reason='Перед изменением'){
 return new Promise((resolve,reject)=>{
  if(!db||!db.objectStoreNames.contains('backups'))return resolve();
  const tx=db.transaction('backups','readwrite');
  const backupKey=Date.now();
  tx.objectStore('backups').put({state:structuredClone(state),reason,createdAt:new Date(backupKey).toISOString()},backupKey);
  tx.oncomplete=()=>resolve(backupKey);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Не удалось создать резервную копию'));
 });
}

export function listBackups(limit=40){
 return new Promise((resolve,reject)=>{
  if(!db||!db.objectStoreNames.contains('backups'))return resolve([]);
  const request=db.transaction('backups').objectStore('backups').getAll();
  request.onsuccess=()=>resolve((request.result||[]).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,Math.max(1,limit)));
  request.onerror=()=>reject(request.error);
 });
}

export function restoreBackup(key){
 return new Promise((resolve,reject)=>{
  if(!db||!db.objectStoreNames.contains('backups'))return reject(Error('Резервные копии недоступны'));
  const request=db.transaction('backups').objectStore('backups').get(key);
  request.onsuccess=()=>request.result?.state?resolve(normalize(request.result.state)):reject(Error('Копия не найдена'));
  request.onerror=()=>reject(request.error);
 });
}
