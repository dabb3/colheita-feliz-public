import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
import * as presentation from '../src/presentation.ts';
import * as decorations from '../src/decoration-catalog.ts';

function fixture(viewportWidth=400) {
 const drawn=[],shadows=[],pending=[],events=new Map(),selected=[],tiles=[];
 let now=0,night=false;
 const context={clearRect(){},fillRect(){},save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fill(){},fillText(){},
  drawImage(image,...args){drawn.push({path:image.src,args});},ellipse(...args){shadows.push(args);},createRadialGradient(){return{addColorStop(){}};},
  getImageData(){throw new Error('No pixel reads while drawing or picking a cached peacock');}};
 const canvas={width:1600,height:900,getContext:()=>context,getBoundingClientRect:()=>({left:0,top:0,width:viewportWidth,height:viewportWidth*900/1600}),addEventListener(name,handler){events.set(name,handler);}};
 const environment={...presentation,...decorations,periodAt:()=>night?'night':'day',performance:{now:()=>now},AbortController,
  window:{requestAnimationFrame:()=>1,cancelAnimationFrame(){},matchMedia:()=>({matches:false})},document:{createElement:()=>({getContext:()=>context})},
  Image:class{width=100;height=200;src;constructor(){pending.push(this);}}};
 const source=readFileSync(new URL('../src/scene.ts',import.meta.url),'utf8').replace(/^import\b[\s\S]*?;\s*/gm,'').replace('export class Scene','class Scene');
 runInNewContext(stripTypeScriptTypes(source)+'\nglobalThis.Scene=Scene;',environment);
 const scene=new environment.Scene(canvas,{crops:[],animals:[]},tile=>tiles.push(tile),(...args)=>selected.push(args),()=>{});
 const animal={id:'pavao',stage:'ADULT',status:'PRODUCING'};
 scene.farm={owner:'test',own:true,tiles:[{column:0,row:0}],animals:[animal,{id:'avestruz'}]};
 const path=pose=>'classic/animals/pavao/pavao'+(pose==='closed'?'':pose==='open'?'-aberto':'-dormindo')+'.png';
 const seed=pose=>{
  const [x,y,w,h]=pose==='closed'?[3,5,240,922]:pose==='open'?[2,3,980,938]:[260,35,980,1120];
  scene.sprites.set(path(pose)+':true:',{image:{src:path(pose)},x,y,w,h,footCenterX:.5,footBottom:0,footWidth:.2});
 };
 const draw=(seconds,sleep=false)=>{now=seconds*1000;night=sleep;drawn.length=0;shadows.length=0;scene.drawAnimal(animal,seconds,sleep);return drawn.at(-1);};
 return {scene,seed,draw,path,pending,shadows,events,selected,tiles};
}

test('peacock picking follows the rendered crop, asymmetric night anchor and touch minimum',()=>{
 const f=fixture();for(const pose of ['closed','open','night'])f.seed(pose);
 for(const [seconds,sleep,points] of [
  [0,false,[[1020,240],[1040,240]]],
  [4,false,[[1020,240],[969,245],[1071,245]]],
  [4,true,[[1020,260],[1055,272],[996,270]]],
 ]){
  f.draw(seconds,sleep);
  for(const [x,y] of points)assert.equal(f.scene.animalAt({x,y}),'pavao',`${seconds}/${sleep}: ${x},${y}`);
 }
 f.draw(0);
 assert.equal(f.scene.animalAt({x:1080,y:240},'touch'),'pavao','44 CSS pixels remain usable at quarter scale');
 assert.equal(f.scene.animalAt({x:1080,y:240} ),undefined,'mouse padding does not grow to the mobile touch target');
 assert.equal(f.scene.animalAt({x:1220,y:240},'touch'),'avestruz','neighbor keeps its existing target');
 f.events.get('click')({clientX:585/4,clientY:400/4});
 assert.equal(f.tiles.length,1,'plot routing retains priority');assert.equal(f.selected.length,0);
 f.scene.close();
 const narrow=fixture(96);narrow.seed('closed');narrow.draw(0);
 assert.equal(narrow.scene.animalAt({x:1220,y:240},'touch'),'avestruz','neighbor wins even inside enlarged peacock touch padding');
 narrow.scene.farm.tiles=[{column:1,row:0}];
 assert.equal(narrow.scene.animalAt({x:670,y:436},'touch'),'pavao','stress viewport makes touch padding overlap a plot');
 narrow.events.get('click')({clientX:670*.06,clientY:436*.06,pointerType:'touch'});
 assert.equal(narrow.tiles.length,1,'plot wins over enlarged touch padding');assert.equal(narrow.selected.length,0);
 narrow.scene.close();
});

test('night shadow covers the lying body while approved day shadow and sprite scale stay unchanged',()=>{
 const f=fixture();for(const pose of ['closed','open','night'])f.seed(pose);
 for(const seconds of [0,4]){
  const draw=f.draw(seconds);
  assert.ok(Math.abs(f.shadows.at(-1)[2]*2-15.6)<1e-9);
  const scale=seconds?80/702:80/708;
  assert.equal(draw.args[6],(seconds?980:240)*scale);
 }
 const night=f.draw(4,true),shadow=f.shadows.at(-1);
 assert.ok(shadow[2]*2>39&&shadow[2]*2<43,'night shadow keeps roughly the previous 49/80 body proportion');
 assert.equal(shadow[0],1020);assert.equal(shadow[1],280);
 assert.ok(Math.abs(night.args[6]-980*52/765)<1e-9,'approved night anatomy is unchanged');
 f.scene.close();
});

test('peacock keeps the last drawn pose through delayed and failed loads in every transition',()=>{
 for(const [from,to,seconds,sleep] of [
  ['closed','open',4,false],['open','closed',8,false],['closed','night',0,true],['open','night',4,true],['night','closed',0,false],['night','open',4,false],
 ])for(const fail of [false,true]){
  const f=fixture();f.seed(from);
  f.draw(from==='open'?4:0,from==='night');
  if(from==='open'&&to==='night')f.seed('closed');
  const before=f.draw(from==='open'?4:0,from==='night');
  const shadowBefore=[...f.shadows.at(-1)];
  if(fail)f.pending.find(image=>image.src.endsWith(f.path(to))).onerror();
  for(let i=0;i<3;i++){
   const waiting=f.draw(seconds,sleep);
   assert.equal(waiting.path,f.path(from),`${from} -> ${to}, failed=${fail}`);
   assert.deepEqual(waiting.args,before.args);assert.deepEqual(f.shadows.at(-1),shadowBefore);
   if(from==='open')assert.equal(f.scene.animalAt({x:969,y:245}),'pavao','delayed pose keeps the open tail target');
   if(from==='night')assert.equal(f.scene.animalAt({x:1055,y:272}),'pavao','daytime request keeps the displayed asymmetric night target');
  }
  assert.equal(f.pending.filter(image=>image.src.endsWith(f.path(to))).length,1,'preload/cache makes one request, even after failure');
  if(!fail){f.seed(to);assert.equal(f.draw(seconds,sleep).path,f.path(to));}
  f.scene.close();
 }
});

test('peacock uses another loaded pose only until its first requested pose is available',()=>{
 const f=fixture();assert.equal(f.draw(0),undefined);assert.equal(f.scene.animalAt({x:1020,y:240}),undefined);
 f.seed('night');assert.equal(f.draw(0).path,f.path('night'));
 f.seed('open');assert.equal(f.draw(0).path,f.path('night'),'an unrelated completion cannot replace the displayed fallback');
 f.seed('closed');assert.equal(f.draw(0).path,f.path('closed'));
 f.scene.close();
});
