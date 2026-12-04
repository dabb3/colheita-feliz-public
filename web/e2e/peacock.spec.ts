import {test,expect} from '@playwright/test';

test.beforeEach(async ({page})=>{
 await page.addInitScript(()=>{
  const probe=(window as any).__peacock={time:0,hour:13,draws:[] as any[],reads:{} as Record<string,number>,frames:0,shadow:[] as number[]};
  const origins=new WeakMap<HTMLCanvasElement,string>();
  const OriginalDate=Date;
  (window as any).Date=class extends OriginalDate {
   constructor(...args:any[]){super(...(args.length?args:[2026,11,3,probe.hour]) as [number,number,number,number]);}
  };
  Object.defineProperty(performance,'now',{value:()=>probe.time,configurable:true});
  const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage,clear=proto.clearRect,read=proto.getImageData;
  const ellipse=proto.ellipse;
  proto.ellipse=function(...args){if(this.canvas.id==='farm')probe.shadow=args.slice(0,4);return ellipse.apply(this,args);};
  proto.clearRect=function(...args){if(this.canvas.id==='farm'){probe.draws=[];probe.frames++;}return clear.apply(this,args);};
  proto.drawImage=function(image:any,...args:any[]){
   const origin=image.src??origins.get(image);if(origin)origins.set(this.canvas,origin);
   if(this.canvas.id==='farm')probe.draws.push({path:image.src??'',args,shadow:[...probe.shadow]});
   return (draw as any).call(this,image,...args);
  };
  proto.getImageData=function(...args:any[]){const origin=origins.get(this.canvas);if(origin)probe.reads[origin]=(probe.reads[origin]??0)+1;return (read as any).apply(this,args);};
 });
});

test('body scale, feet, night, real alpha, cached loading and pointer inspection',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
 let releaseCow!:()=>void;const cowGate=new Promise<void>(resolve=>releaseCow=resolve);
 await page.route('**/pavao-aberto.png',async route=>{await gate;await route.continue();});
 await page.route('**/vaca-dormindo.png',async route=>{await cowGate;await route.continue();});
 const closedResponse=page.waitForResponse('**/pavao.png');
 await page.goto('http://127.0.0.1:5174/',{waitUntil:'domcontentloaded'});
 const pose=()=>page.evaluate(()=>(window as any).__peacock.draws.find((d:any)=>/pavao\/pavao(?:-aberto|-dormindo)?\.png$/.test(d.path)));
 const capture=async(name:string)=>{
  const style='header,footer{visibility:hidden}';
  await page.screenshot({path:info.outputPath(name+'.png'),style});
  await page.evaluate(touch=>{
   const draw=(window as any).__peacock.draws.find((d:any)=>/pavao\/pavao(?:-aberto|-dormindo)?\.png$/.test(d.path));
   const [, , , ,x,y,width,height]=draw.args;
   const canvas=document.querySelector('#farm')!,r=canvas.getBoundingClientRect(),scale=Math.min(r.width/1600,r.height/900);
   const minimum=touch?Math.max(48,44/scale):48,w=Math.max(width,minimum),h=Math.max(height,minimum);
   for(const [label,color,left,top,bw,bh] of [['Sprite','#ff243e',x,y,width,height],['Interação','#0868ff',x-(w-width)/2,y-(h-height)/2,w,h]] as const){
    const area=document.createElement('div');area.dataset.peacockArea=label;area.textContent=label;
    area.style.cssText=`position:fixed;pointer-events:none;z-index:1000;box-sizing:border-box;border:1px solid ${color};color:${color};font:10px sans-serif;left:${r.left+(r.width-1600*scale)/2+left*scale}px;top:${r.top+(r.height-900*scale)/2+top*scale}px;width:${bw*scale}px;height:${bh*scale}px`;
    document.body.append(area);
   }
  },!!info.project.use.hasTouch);
  await page.screenshot({path:info.outputPath(name+'-hitarea.png'),style});
  await page.locator('[data-peacock-area]').evaluateAll(nodes=>nodes.forEach(node=>node.remove()));
 };
 await (await closedResponse).finished();
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao.png$/);
 const closed=await pose();
 await page.evaluate(()=>(window as any).__peacock.time=4000);
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao.png$/);
 release();
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao-aberto.png$/);
 const open=await pose();
 const peacockReads=()=>page.evaluate(()=>Object.fromEntries(Object.entries((window as any).__peacock.reads).filter(([path])=>path.includes('/animals/pavao/'))));
 await expect.poll(async()=>Object.keys(await peacockReads()).length).toBe(3);
 const reads=await peacockReads();expect(Object.values(reads)).toEqual([1,1,1]);
 await capture('open');
 // Project measured source landmarks through the actual Canvas draw rectangle.
 const project=(draw:any,x:number,y:number)=>({
  x:draw.args[4]+(x-draw.args[0])*draw.args[6]/draw.args[2],
  y:draw.args[5]+(y-draw.args[1])*draw.args[7]/draw.args[3],
 });
 expect(project(closed,125,927)).toEqual({x:1020,y:280});
 expect(project(open,490,941)).toEqual({x:1020,y:280});
 expect(project(closed,125,219).y).toBeCloseTo(200,8);
 expect(project(open,490,239).y).toBeCloseTo(200,8);
 expect(open.args[6]).toBeGreaterThan(closed.args[6]*3);
 expect(closed.shadow[2]*2).toBeCloseTo(15.6,8);expect(open.shadow[2]*2).toBeCloseTo(15.6,8);
 for(const time of [0,4000,8000,12000]){
  await page.evaluate(time=>(window as any).__peacock.time=time,time);
  await expect.poll(async()=> (await pose())?.path).toMatch(time%8000===0?/pavao.png$/:/pavao-aberto.png$/);
  if(time===0)await capture('closed');
 }
 const inspect=async(x:number,y:number)=>{
 const point=await page.locator('#farm').evaluate((canvas,{x,y})=>{
  const r=canvas.getBoundingClientRect(),scale=Math.min(r.width/1600,r.height/900);
  return {x:r.left+(r.width-1600*scale)/2+x*scale,y:r.top+(r.height-900*scale)/2+y*scale};
 },{x,y});
 if(info.project.use.hasTouch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
 await expect(page.locator('#modal')).toBeVisible();
 await expect(page.locator('#modal-content')).toContainText('Pavão');
 await page.getByRole('button',{name:'Fechar',exact:true}).click();
 };
 for(const [x,y] of [[1020,240],[969,245],[1071,245]])await inspect(x,y);
 await page.evaluate(()=>(window as any).__peacock.time=0);
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao.png$/);
 await inspect(1020,240);
 if(info.project.use.hasTouch)await inspect(1080,240);
 await page.evaluate(()=>(window as any).__peacock.hour=22);
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao-dormindo.png$/);
 const night=await pose();expect(project(night,660,1154)).toEqual({x:1020,y:280});
 const frame=await page.evaluate(()=>(window as any).__peacock.frames);
 releaseCow();
 await expect.poll(()=>page.evaluate(()=>Object.entries((window as any).__peacock.reads).filter(([path])=>path.endsWith('/vaca-dormindo.png')).reduce((sum,[,reads])=>sum+Number(reads),0))).toBe(1);
 await expect.poll(()=>page.evaluate(()=>(window as any).__peacock.frames)).toBeGreaterThanOrEqual(frame+8);
 expect(await peacockReads()).toEqual(reads,'late cow trimming does not count as a peacock pixel read');
 expect(night.shadow.slice(0,2)).toEqual([1020,280]);
 expect(night.shadow[2]*2/night.args[6]).toBeCloseTo(.95*.65,8);
 for(const [x,y] of [[1020,260],[1055,272],[996,270]])await inspect(x,y);
 await capture('night');
 for(const name of ['pavao.png','pavao-aberto.png']){
  const alpha=await page.evaluate(async name=>{
   const image=new Image();image.src='/assets/classic/animals/pavao/'+name;await image.decode();
   const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
   const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);
   const pixels=ctx.getImageData(0,0,image.width,image.height).data;
   let transparent=0,opaque=0;for(let i=3;i<pixels.length;i+=4){if(pixels[i]===0)transparent++;if(pixels[i]>=250)opaque++;}
   return {transparent,opaque};
  },name);
  expect(alpha.transparent).toBeGreaterThan(1000);expect(alpha.opaque).toBeGreaterThan(1000);
 }
 expect(errors).toEqual([]);
});
