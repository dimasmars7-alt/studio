const key='tarusov-planner-error-log',limit=100;
function read(){try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?value:[]}catch{return []}}
export function recordError(error,kind='browser'){
 const message=String(error?.message||error||'Неизвестная ошибка').slice(0,500),route=typeof location==='undefined'?'':location.href.slice(0,240),entry={at:new Date().toISOString(),kind,message,route,stack:String(error?.stack||'').slice(0,1200)};
 try{localStorage.setItem(key,JSON.stringify([entry,...read()].slice(0,limit)))}catch{}
 return entry;
}
export function getErrorLog(){return read()}
export function clearErrorLog(){try{localStorage.removeItem(key)}catch{}}
export function startErrorJournal(){
 if(typeof addEventListener!=='function')return;
 addEventListener('error',event=>recordError(event.error||event.message,'browser'));
 addEventListener('unhandledrejection',event=>recordError(event.reason||'Необработанная ошибка Promise','promise'));
}
startErrorJournal();
