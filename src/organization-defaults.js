import {escape as e,field,safeUrl} from './ui.js?v=20261127-time4';
import {platforms} from './planner-model.js?v=20261129-catalog1';

const platformNames=Object.keys(platforms);
const contactChannels=['Telegram','WhatsApp','VK','Email','Телефон','Другое'];

export function projectDefaults(org={},project={}){
 return {
  approvalDays:project.approvalDays??org.approvalDays??'',
  contentPlatforms:Array.isArray(project.contentPlatforms)?project.contentPlatforms:
   Array.isArray(org.defaultContentPlatforms)?org.defaultContentPlatforms:[],
 };
}

export function approvalDaysField(value){
 return '<label class="field"><span>Срок согласования, рабочих дней</span>'+
  '<input name="approvalDays" type="number" min="1" max="90" step="1" value="'+e(value)+'"></label>';
}

function platformFields(selected,label){
 const options=Array.isArray(selected)?selected:[];
 return '<fieldset class="project-platforms"><legend>'+e(label)+'</legend><div class="project-platform-chips">'+
  platformNames.map(name=>'<label class="checkbox-line"><input type="checkbox" name="platform-'+e(name)+'" '+
   (options.includes(name)?'checked':'')+'><span>'+e(name)+'</span></label>').join('')+'</div></fieldset>';
}

export function organizationDefaultsForm(org){
 const channels=[['','Выберите канал'],...contactChannels.map(name=>[name,name])];
 const chat=safeUrl(org.contactLink||'');
 return '<details class="org-profile-section org-profile-accordion"><summary><span>✉</span> Связь и согласование</summary>'+
  '<div class="form-grid">'+field('contactChannel','Предпочтительный канал связи',org.contactChannel||'','text',channels)+
  field('contactLink','Ссылка на рабочий чат',org.contactLink||'','url')+'</div>'+
  (chat?'<p class="small-note"><a href="'+e(chat)+'" target="_blank" rel="noopener noreferrer">Открыть рабочий чат ↗</a></p>':'')+
  '<div class="form-grid">'+field('approvalContact','Кто согласовывает материалы',org.approvalContact||'')+
  approvalDaysField(org.approvalDays??'')+'</div>'+
  platformFields(org.defaultContentPlatforms,'Площадки по умолчанию')+
  '<p class="small-note">Срок и площадки подставляются в новые проекты. Их можно изменить в настройках проекта.</p></section>';
}

export function projectDefaultsForm(org,project){
 const defaults=projectDefaults(org,project);
 return '<section class="org-profile-section"><h3>Согласование и публикация</h3>'+
  approvalDaysField(defaults.approvalDays)+platformFields(defaults.contentPlatforms,'Площадки проекта')+'</section>';
}

export function readApprovalDays(data){
 if(!Object.hasOwn(data,'approvalDays'))return;
 if(data.approvalDays==='')return;
 const days=Number(data.approvalDays);
 if(!Number.isInteger(days)||days<1||days>90)throw Error('Укажите срок согласования от 1 до 90 рабочих дней.');
 data.approvalDays=days;
}

export function readProjectDefaults(data){
 readApprovalDays(data);
 data.contentPlatforms=readPlatforms(data);
}

function readPlatforms(data){
 const selected=platformNames.filter(name=>data['platform-'+name]==='on');
 for(const name of platformNames)delete data['platform-'+name];
 return selected;
}

export function readOrganizationDefaults(data){
 if(!Object.hasOwn(data,'contactChannel'))return;
 data.approvalContact=String(data.approvalContact||'').trim();
 const link=String(data.contactLink||'').trim();
 if(link&&!safeUrl(link))throw Error('Укажите ссылку на чат, начинающуюся с http:// или https://.');
 data.contactLink=link?safeUrl(link):'';
 readApprovalDays(data);
 data.defaultContentPlatforms=readPlatforms(data);
}
