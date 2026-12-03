import assert from 'node:assert/strict';
import {validatePlannerState,validateTopicGraph} from '../src/planner-integrity.js';

const state={
 orgs:[{id:'org-1',name:'Организация 1'},{id:'org-2',name:'Организация 2'}],
 projects:[{id:'project-1',orgId:'org-1',name:'Проект 1'},{id:'project-2',orgId:'org-2',name:'Проект 2'}],
 files:[{id:'file-1',projId:'project-1',topicId:'topic-1',name:'Кадр.jpg',type:'image/jpeg'}],
 planner:{works:[{id:'work-1',projId:'project-1',name:'Работа'}],topics:[{
  id:'topic-1',projId:'project-1',title:'Тема',workIds:['work-1'],preparation:[],
  scenes:[{id:'scene-1',title:'Кадр',workIds:['work-1'],storyboardFileId:'file-1'}],
  variants:[{id:'variant-1',platform:'VK',format:'Видео',mediaIds:['file-1']}]
 }]}
};

assert.equal(validatePlannerState(state,{organizationId:'org-1'}),true);
assert.throws(()=>validateTopicGraph(state,{...state.planner.topics[0],projId:'project-2'},{orgId:'org-1',projId:'project-2'}),/другой организации/);
assert.throws(()=>validateTopicGraph(state,{...state.planner.topics[0],workIds:['work-2']},{orgId:'org-1',projId:'project-1'}),/другого проекта/);
assert.throws(()=>validateTopicGraph(state,{...state.planner.topics[0],variants:[{id:'variant-2',platform:'VK',format:'Видео',mediaIds:['missing-file']}]},{orgId:'org-1',projId:'project-1'}),/другого проекта|неизвестный файл/);
console.log('planner integrity tests passed');
