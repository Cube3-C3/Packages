import {createScene,seek} from './model.mjs';
import {drawScene} from './renderer.mjs';

export function previewScene(config){
 return createScene(config.sceneId,{phenomenon:config.phenomenon,shape:config.shape,time:1.55});
}
export function animate(canvas,config){
 const scene=previewScene(config);
 let last=0,raf;
 function frame(now){
  if(last)seek(scene,(scene.simTime+Math.min(now-last,100)/1000)%scene.duration);
  last=now;
  drawScene(canvas,scene);
  raf=requestAnimationFrame(frame);
 }
 frame(performance.now());
 return ()=>cancelAnimationFrame(raf);
}

// Render a matching still only on demand; no additional live canvas or clock.
export function poster(config){
 const canvas=document.createElement('canvas');
 drawScene(canvas,previewScene(config),{width:180,height:320,dpr:1});
 return canvas.toDataURL('image/webp',.8);
}
