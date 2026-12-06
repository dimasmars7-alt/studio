import {escape as e,button as b} from './ui.js?v=20261015-v2';
import {uid} from './model.js?v=20261015-v2';
import {compressedImage} from './image-optimization.js';

const isImage=file=>/^image\//.test(file.type||'');
const preview=file=>file.data?'<img src="'+e(file.data)+'" alt="'+e(file.name)+'">':file.storagePath?'<img data-cloud-file="'+e(file.id)+'" alt="'+e(file.name)+'" hidden>':'<span>Фото</span>';
export function projectPhotoManager(s,u){
 const project=s.projects.find(x=>x.id===u.projId),files=s.files.filter(x=>x.projId===u.projId&&isImage(x));
 return '<div class="photo-manager"><section><h3>Обложка проекта</h3><p>Показывается в выборе проекта и заголовках.</p><div class="project-cover">'+(project?.coverFileId&&files.some(x=>x.id===project.coverFileId)?preview(files.find(x=>x.id===project.coverFileId)):'<span>Обложка ещё не выбрана</span>')+'</div></section><section><div class="photo-section-head"><div><h3>Галерея проекта</h3><p>'+files.length+' фото</p></div><label class="upload-button primary">Загрузить фотографии<input id="project-photo-upload" type="file" accept="image/*" multiple></label></div><div class="photo-grid">'+files.map(file=>'<article class="photo-tile">'+preview(file)+'<strong>'+e(file.name)+'</strong><div>'+b('project-cover-set',file.id===project?.coverFileId?'Обложка выбрана':'Сделать обложкой','data-id="'+e(file.id)+'"')+b('project-file-view','Открыть','data-id="'+e(file.id)+'"')+'</div></article>').join('')+(files.length?'':'<div class="photo-empty"><strong>Добавьте фотографии катера</strong><p>Они будут доступны во всех темах проекта.</p></div>')+'</div></section></div>';
}
export function topicMediaManager(s,u,topicId){
 const topic=s.planner.topics.find(x=>x.id===topicId&&x.projId===u.projId),linked=s.files.filter(x=>x.projId===u.projId&&x.topicId===topicId),projectFiles=s.files.filter(x=>x.projId===u.projId&&isImage(x)&&!x.topicId);
 const stages=['До','В процессе','После'];
 return '<div class="photo-manager topic-media-manager"><p class="media-note">Фото темы остаются в общей галерее проекта. Один файл можно использовать в нескольких публикациях.</p><div class="media-stages">'+stages.map(stage=>'<section><header><h3>'+e(stage)+'</h3><span>'+linked.filter(x=>x.stage===stage).length+' файлов</span></header><label class="topic-upload">＋ Добавить фото и видео<input class="topic-photo-upload" data-topic="'+e(topicId)+'" data-stage="'+e(stage)+'" type="file" accept="image/*,video/*" multiple></label><div class="photo-grid compact">'+linked.filter(x=>x.stage===stage).map(file=>'<article class="photo-tile">'+(isImage(file)?preview(file):'<span class="video-file">Видео</span>')+'<strong>'+e(file.name)+'</strong>'+b('project-file-view','Открыть','data-id="'+e(file.id)+'"')+'</article>').join('')+'</div></section>').join('')+'</div>'+(projectFiles.length?'<section><h3>Выбрать из галереи проекта</h3><div class="photo-grid compact">'+projectFiles.map(file=>'<article class="photo-tile">'+preview(file)+'<strong>'+e(file.name)+'</strong><div class="media-link-actions">'+stages.map(stage=>b('topic-media-link',stage,'data-id="'+e(file.id)+'" data-topic="'+e(topicId)+'" data-stage="'+e(stage)+'"')).join('')+'</div></article>').join('')+'</div></section>':'')+'</div>';
}
export async function fileRecords(files,projId,topicId='',stage=''){
 return Promise.all([...files].map(async file=>{const optimized=await compressedImage(file);return {id:uid(),projId,topicId,stage,name:file.name,type:optimized.type,size:optimized.size,data:optimized.data};}))
}
