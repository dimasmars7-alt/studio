import {questionView} from './qa-scenario.js?v=20261203-editor-entry1';
import {topicEditorV2} from './topic-editor-v2.js?v=20261203-editor-entry2';

// Единственная точка входа для редактора темы в рабочем контент-плане.
// Опросник остаётся отдельным режимом подготовки, но после него используется
// тот же редактор темы: Основное → Сценарий → Кадры → Публикации.
export function topicEditor(s,u){
 return u.wizard?questionView(s,u):topicEditorV2(s,u);
}
