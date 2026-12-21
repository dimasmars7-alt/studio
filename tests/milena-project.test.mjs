import assert from 'node:assert/strict';
import {removeMilenaDemo} from '../src/milena-project.js';

const seed={id:'seed',orgId:'bb',name:'Милена 7950',description:'Тюнинг и восстановление катера. Прибыл 14 октября 2026 года.',version:'2.0'};
const real={id:'real',orgId:'bb',name:'Милена 7950',description:'Пользовательские заметки',version:'2.0'};
const input={orgs:[{id:'bb',name:'Бодрый Боцман'}],projects:[seed,real],tasks:[{id:'seed-task',projId:'seed'},{id:'real-task',projId:'real'}],shoots:[],posts:[],files:[],finances:[],planner:{works:[{id:'seed-work',projId:'seed'}],topics:[{id:'seed-topic',projId:'seed'}],catalog:[],folders:[]}};
const result=removeMilenaDemo(input);
assert.equal(result.changed,true);
assert.deepEqual(result.state.projects,[real]);
assert.deepEqual(result.state.tasks,[{id:'real-task',projId:'real'}]);
assert.deepEqual(result.state.planner.works,[]);
assert.deepEqual(result.state.planner.topics,[]);
assert.equal(input.projects.length,2);
assert.equal(removeMilenaDemo(result.state).changed,false);
console.log('legacy demo cleanup passed');
