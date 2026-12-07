import {cloudConfig,cloudConfigured} from './cloud-config.js';
import {errorMessage} from './error-messages.js';

const sessionKey='tarusov-planner-cloud-session';
let session=readSession();

if(typeof addEventListener==='function')addEventListener('storage',event=>{
 if(event.key!==sessionKey&&event.key!==null)return;
 session=readSession();
 dispatchEvent(new CustomEvent('planner-cloud-auth',{detail:authState()}));
});

function readSession(){
 try{
  const value=JSON.parse(localStorage.getItem(sessionKey)||'null');
  return value&&typeof value.access_token==='string'&&typeof value.refresh_token==='string'?value:null;
 }catch{return null;}
}

function saveSession(value){
 session=value||null;
 if(session)localStorage.setItem(sessionKey,JSON.stringify(session));
 else localStorage.removeItem(sessionKey);
 dispatchEvent(new CustomEvent('planner-cloud-auth',{detail:authState()}));
}

function requireConfig(){
 if(!cloudConfigured())throw Error('Облачное хранилище ещё не подключено');
}

async function parse(response){
 const text=await response.text();
 let data=null;
 try{data=text?JSON.parse(text):null;}catch{data=text;}
 if(!response.ok){
  const error=Error(errorMessage({status:response.status,code:data?.code||'',message:data?.message||data?.msg||data?.error_description||data?.error||''},'Ошибка облачного сервера.'));error.status=response.status;error.code=data?.code||'';throw error;
 }
 return data;
}

async function authRequest(path,options={}){
 requireConfig();
 return parse(await fetch(cloudConfig.supabaseUrl+'/auth/v1/'+path,{
  ...options,
  headers:{apikey:cloudConfig.publishableKey,'Content-Type':'application/json',...(options.headers||{})}
 }));
}

export function authState(){
 return {configured:cloudConfigured(),signedIn:Boolean(session?.access_token),user:session?.user||null};
}

export async function signIn(email,password){
 const result=await authRequest('token?grant_type=password',{method:'POST',body:JSON.stringify({email:String(email||'').trim(),password:String(password||'')})});
 saveSession(result);return authState();
}

export async function signUp(email,password,displayName=''){
 const result=await authRequest('signup',{method:'POST',body:JSON.stringify({email:String(email||'').trim(),password:String(password||''),data:{display_name:String(displayName||'').trim()}})});
 if(result?.access_token&&result?.refresh_token)saveSession(result);
 return {state:authState(),confirmationRequired:!result?.access_token,user:result?.user||null};
}

export async function requestPasswordRecovery(email,redirectTo=location.origin+location.pathname){
 const redirect=String(redirectTo||'');
 const result=await authRequest('recover?redirect_to='+encodeURIComponent(redirect),{method:'POST',body:JSON.stringify({email:String(email||'').trim()})});
 return result;
}

export function consumePasswordRecovery(){
 const hash=new URLSearchParams(location.hash.slice(1));
 if(hash.get('type')!=='recovery'||!hash.get('access_token')||!hash.get('refresh_token'))return false;
 saveSession({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token'),token_type:hash.get('token_type')||'bearer',expires_in:Number(hash.get('expires_in'))||3600});
 history.replaceState(null,'',location.pathname+location.search+'#account');
 return true;
}

export async function updatePassword(password){
 if(!session?.access_token)throw Error('Сначала откройте ссылку из письма восстановления');
 if(String(password||'').length<8)throw Error('Пароль должен содержать не менее 8 символов');
 return parse(await fetch(cloudConfig.supabaseUrl+'/auth/v1/user',{method:'PUT',headers:{apikey:cloudConfig.publishableKey,'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({password:String(password)})}));
}

export async function getProfile(){
 if(!session?.user?.id)throw Error('Сначала войдите в аккаунт');
 const rows=await api('/rest/v1/profiles?select=id,display_name,avatar_path&id=eq.'+encodeURIComponent(session.user.id));
 return rows?.[0]||null;
}

export async function updateProfile(displayName){
 if(!session?.user?.id)throw Error('Сначала войдите в аккаунт');
 const name=String(displayName||'').trim();
 if(name.length<2||name.length>120)throw Error('Укажите имя длиной от 2 до 120 символов');
 const rows=await api('/rest/v1/profiles?id=eq.'+encodeURIComponent(session.user.id),{
  method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({display_name:name})
 });
 if(!rows?.[0])throw Error('Не удалось сохранить профиль');
 return rows[0];
}

export async function refreshSession(){
 if(!session?.refresh_token)return null;
 try{
  const result=await authRequest('token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});
  saveSession(result);return result;
 }catch(error){if([400,401].includes(error.status))saveSession(null);throw error;}
}

export async function signOut(){
 if(session?.access_token){
  try{await authRequest('logout',{method:'POST',headers:{Authorization:'Bearer '+session.access_token}});}catch{}
 }
 saveSession(null);
}

const apiBreakerKey='tarusov-planner-cloud-api-breaker';
const schemaCacheError=/schema cache|could not query the database/i;
function breakerState(){try{return JSON.parse(localStorage.getItem(apiBreakerKey)||'{}')}catch{return {}}}
function breakerError(until){const error=Error('Облачная база временно перегружена. Planner сохранит изменения локально и попробует облако позже.');error.status=503;error.code='CLOUD_CIRCUIT_OPEN';error.retryAt=until;return error}
function noteApiFailure(error){
 const status=Number(error?.status),serverFailure=status>=500||status===429||status===408||schemaCacheError.test(String(error?.message||''))||!error?.status;
 if(!serverFailure)return;
 const now=Date.now(),state=breakerState(),failures=Math.min(8,Number(state.failures||0)+1),delay=Math.min(5*60_000,30_000*2**(failures-1));
 const retryAt=now+delay;try{localStorage.setItem(apiBreakerKey,JSON.stringify({failures,until:retryAt,probeUntil:0}))}catch{}try{error.retryAt=retryAt}catch{}
}
function clearApiBreaker(){try{localStorage.removeItem(apiBreakerKey)}catch{}}
async function api(path,options={}){
 requireConfig();
 if(!session?.access_token)throw Error('Войдите в облачное хранилище');
 const now=Date.now(),breaker=breakerState(),until=Number(breaker.until||0);
 if(until>now){
  if(Number(breaker.probeUntil||0)>now)throw breakerError(until);
  try{localStorage.setItem(apiBreakerKey,JSON.stringify({...breaker,probeUntil:now+10_000}))}catch{}
 }
 const binary=options.body instanceof Blob;
 let response;
 try{response=await fetch(cloudConfig.supabaseUrl+path,{
  ...options,
  headers:{apikey:cloudConfig.publishableKey,Authorization:'Bearer '+session.access_token,...(binary?{}:{'Content-Type':'application/json'}),...(options.headers||{})}
 });}catch(error){noteApiFailure(error);error.message=errorMessage(error);throw error}
 if(response.status===401&&session?.refresh_token){await refreshSession();return api(path,options);}
 try{const data=await parse(response);if(until>now)clearApiBreaker();return data}catch(error){noteApiFailure(error);error.message=errorMessage(error);throw error}
}

// Used by the content-plan entity synchronizer. Keeping this wrapper here
// reuses the same auth refresh and error handling as the rest of the cloud API.
export async function cloudEntityRequest(path,options={}){
 return api(path,{cache:'no-store',...options});
}

export async function recordActivity(rows){
 const items=Array.isArray(rows)?rows.filter(Boolean):[];
 if(!items.length)return [];
 return api('/rest/v1/activity_log',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(items)});
}

export async function listActivity(organizationId,limit=60){
 return api('/rest/v1/activity_log?select=id,organization_id,actor_id,entity_type,entity_id,action,details,created_at&organization_id=eq.'+encodeURIComponent(organizationId)+'&order=created_at.desc&limit='+Math.max(1,Math.min(200,Number(limit)||60)));
}

export async function listOrganizations(){
 return api('/rest/v1/organization_members?select=organization_id,user_id,role,status,job_title,access,organizations(id,name)&status=eq.active&order=created_at.asc');
}

export async function loadPlatformAdminDirectory(view, offset, organizationId){
 return api('/rest/v1/rpc/platform_admin_directory',{
  method:'POST',
  cache:'no-store',
  body:JSON.stringify({p_view:view,p_offset:offset,p_organization_id:organizationId})
 });
}

export async function platformAdminStatus(){
 return api('/rest/v1/rpc/platform_admin_status',{method:'POST',cache:'no-store',body:'{}'});
}

export async function loadAdminSnapshot(organizationId){
 return api('/rest/v1/rpc/load_workspace_snapshot_as_admin',{method:'POST',cache:'no-store',body:JSON.stringify({p_organization_id:organizationId})});
}

export async function listClientInvitations(organizationId){
 return api('/rest/v1/rpc/client_list_invitations',{
  method:'POST',cache:'no-store',body:JSON.stringify({p_org:organizationId})
 });
}

export async function createClientInvitation(organizationId,projectId,label,permissions,withCode=true,accessDays=0,scope='project'){
 return api('/rest/v1/rpc/client_create_invitation',{
  method:'POST',cache:'no-store',body:JSON.stringify({
   p_org:organizationId,p_project:projectId,p_label:label,p_permissions:permissions,p_with_code:withCode,p_access_days:accessDays,p_scope:scope
  })
 });
}

export async function revokeClientInvitation(organizationId,id){
 return api('/rest/v1/rpc/client_revoke_invitation',{
  method:'POST',cache:'no-store',body:JSON.stringify({p_org:organizationId,p_id:id})
 });
}

export async function updateClientInvitation(organizationId,id,permissions){
 return api('/rest/v1/rpc/client_update_invitation',{
  method:'POST',cache:'no-store',body:JSON.stringify({p_org:organizationId,p_id:id,p_permissions:permissions})
 });
}

export async function loadOrganizationAccessDirectory(organizationId){
 return api('/rest/v1/rpc/organization_access_directory',{
  method:'POST',cache:'no-store',body:JSON.stringify({p_organization_id:organizationId})
 });
}

export async function createOrganizationInvitation(organizationId,email,jobTitle,access,recipientName=''){
 return api('/rest/v1/rpc/create_organization_invitation',{method:'POST',body:JSON.stringify({p_organization_id:organizationId,p_email:email,p_job_title:jobTitle,p_access:access,p_recipient_name:recipientName})});
}

export async function createOrganizationInvitationAsAdmin(organizationId,email,jobTitle,access,recipientName='',actingAsUserId=null){
 return api('/rest/v1/rpc/create_organization_invitation_as_admin',{method:'POST',body:JSON.stringify({p_organization_id:organizationId,p_email:email,p_job_title:jobTitle,p_access:access,p_recipient_name:recipientName,p_acting_as_user_id:actingAsUserId})});
}

export async function revokeOrganizationInvitation(invitationId){
 return api('/rest/v1/rpc/revoke_organization_invitation',{method:'POST',body:JSON.stringify({p_invitation_id:invitationId})});
}

export async function revokeOrganizationMember(organizationId,userId){
 return api('/rest/v1/rpc/revoke_organization_member',{method:'POST',body:JSON.stringify({p_organization_id:organizationId,p_user_id:userId})});
}

export async function deleteOrganizationEverywhere(organizationId){
 return api('/rest/v1/rpc/delete_organization_everywhere',{method:'POST',body:JSON.stringify({p_organization_id:organizationId})});
}

export async function updateOrganizationMemberAccess(organizationId,userId,jobTitle,access){
 return api('/rest/v1/rpc/update_organization_member_access',{method:'POST',body:JSON.stringify({p_organization_id:organizationId,p_user_id:userId,p_job_title:jobTitle,p_access:access})});
}

export async function acceptOrganizationInvitation(token){
 return api('/rest/v1/rpc/accept_organization_invitation',{method:'POST',body:JSON.stringify({p_token:token})});
}

export async function claimOrganization(id,name){
 return api('/rest/v1/rpc/claim_organization',{method:'POST',body:JSON.stringify({p_organization_id:id,p_name:name})});
}

export async function updateOrganizationPortalSettings(organizationId,settings){
 return api('/rest/v1/rpc/update_organization_portal_settings',{method:'POST',body:JSON.stringify({p_organization_id:organizationId,p_settings:settings})});
}

export async function loadSnapshot(organizationId){
 return api('/rest/v1/rpc/load_workspace_snapshot',{method:'POST',body:JSON.stringify({p_organization_id:organizationId})});
}

export async function saveSnapshot(organizationId,payload,expectedVersion=0){
 return api('/rest/v1/rpc/save_workspace_snapshot',{method:'POST',body:JSON.stringify({p_organization_id:organizationId,p_payload:payload,p_expected_version:expectedVersion})});
}

export async function uploadMedia(path,file){
 if(!(file instanceof Blob))throw Error('Файл не выбран');
 return api('/storage/v1/object/project-media/'+path.split('/').map(encodeURIComponent).join('/'),{
  method:'POST',body:file,headers:{'Content-Type':file.type||'application/octet-stream','x-upsert':'false'}
 });
}

export async function createSignedMediaUrl(path,expiresIn=900){
 return api('/storage/v1/object/sign/project-media/'+path.split('/').map(encodeURIComponent).join('/'),{
  method:'POST',body:JSON.stringify({expiresIn:Math.max(60,Math.min(3600,Number(expiresIn)||900))})
 });
}

export async function publishOrganizationCatalog(organizationId){
 return api('/rest/v1/rpc/publish_organization_catalog',{
  method:'POST',body:JSON.stringify({p_organization_id:organizationId})
 });
}

export async function unpublishOrganizationCatalog(organizationId){
 return api('/rest/v1/rpc/unpublish_organization_catalog',{
  method:'POST',body:JSON.stringify({p_organization_id:organizationId})
 });
}

export async function getPublicCatalog(shareToken){
 requireConfig();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(shareToken))
  throw Error('Некорректная публичная ссылка');
 const response=await fetch(cloudConfig.supabaseUrl+'/rest/v1/rpc/get_public_catalog',{
  method:'POST',headers:{apikey:cloudConfig.publishableKey,'Content-Type':'application/json'},
  body:JSON.stringify({p_share_token:shareToken})
 });
 const catalog=await parse(response);
 if(!catalog||!Array.isArray(catalog.projects))throw Error('Публичная ссылка не найдена или отключена');
 return catalog;
}
