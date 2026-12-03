import assert from 'node:assert/strict';
import {projectOverview} from '../src/project-overview.js';

const state={
 orgs:[{id:'org-1',name:'Бодрый Боцман'}],projects:[{id:'project-1',orgId:'org-1',name:'Катер Север'}],
 shoots:[],rubrics:[],files:[],posts:[],socials:[],statuses:[],
 planner:{version:1,works:[],folders:[],topics:[{id:'topic-1',projId:'project-1',title:'Повреждения корпуса',script:'Текст',rubric:'',workIds:[],preparation:[],approval:'Не отправлено',answers:{},scenes:[{id:'scene-1',title:'Крупный план сколов',shots:'Снять повреждения',plan:'Крупный',status:'Запланирован',date:'2099-10-14',deadline:'2099-10-14',workIds:[]}],variants:[{id:'variant-1',platform:'VK',format:'Видео',text:'',date:'2099-10-16',ready:'Черновик'}]}]}
};
const ui={projId:'project-1',channel:'',expandedTopics:[],activity:[{entity_type:'scene',entity_id:'scene-1',action:'Отметил кадр снятым',details:{title:'Крупный план сколов'},created_at:'2099-10-10T10:00:00Z'}]};
const html=projectOverview(state,ui,state.planner.topics);
assert.match(html,/Ближайшие 7 дней/);
assert.match(html,/Состояние проекта/);
assert.match(html,/Отметил кадр снятым/);
assert.match(html,/Восстановить копию/);
assert.match(html,/data-action="topic-open"/);
console.log('project overview tests passed');
