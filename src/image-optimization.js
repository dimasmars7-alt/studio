export async function compressedImage(file,maxDimension=1800,quality=.82){
 if(!file?.type?.startsWith('image/')||file.size<700*1024)return {data:await read(file),type:file.type,size:file.size};
 if(typeof createImageBitmap!=='function')return {data:await read(file),type:file.type,size:file.size};
 const bitmap=await createImageBitmap(file),scale=Math.min(1,maxDimension/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
 if(!blob||blob.size>=file.size)return {data:await read(file),type:file.type,size:file.size};
 return {data:await read(blob),type:'image/webp',size:blob.size};
}
function read(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(Error('Не удалось обработать изображение'));reader.readAsDataURL(blob);});}
export function startImageOptimization(root=document){
 const mark=()=>root.querySelectorAll('img:not([data-image-optimized])').forEach(image=>{image.dataset.imageOptimized='1';if(!image.classList.contains('tarusov-logo-image')&&!image.closest('.topbar'))image.loading=image.loading||'lazy';image.decoding=image.decoding||'async';});
 mark();if(typeof MutationObserver==='function'){const observer=new MutationObserver(mark);observer.observe(root.body||root,{childList:true,subtree:true});return observer;}
}
