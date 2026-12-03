import {test,expect} from '@playwright/test';

test.beforeEach(async ({page})=>{
 await page.addInitScript(()=>{
  const probe=(window as any).__peacock={time:0,hour:13,draws:[] as any[],reads:0};
  const OriginalDate=Date;
  (window as any).Date=class extends OriginalDate {
   constructor(...args:any[]){super(...(args.length?args:[2026,11,3,probe.hour]) as [number,number,number,number]);}
  };
  Object.defineProperty(performance,'now',{value:()=>probe.time,configurable:true});
  const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage,clear=proto.clearRect,read=proto.getImageData;
  proto.clearRect=function(...args){if(this.canvas.id==='farm')probe.draws=[];return clear.apply(this,args);};
  proto.drawImage=function(image:any,...args:any[]){
   if(this.canvas.id==='farm')probe.draws.push({path:image.src??'',args});
   return (draw as any).call(this,image,...args);
  };
  proto.getImageData=function(...args:any[]){probe.reads++;return (read as any).apply(this,args);};
 });
});

test('body scale, feet, night, real alpha, cached loading and pointer inspection',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 let release!:()=>void;const gate=new Promise<void>(resolve=>release=resolve);
 await page.route('**/pavao-aberto.png',async route=>{await gate;await route.continue();});
 await page.goto('http://127.0.0.1:5174/',{waitUntil:'domcontentloaded'});
 const pose=()=>page.evaluate(()=>(window as any).__peacock.draws.find((d:any)=>/pavao\/pavao(?:-aberto|-dormindo)?\.png$/.test(d.path)));
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao.png$/);
 const closed=await pose();
 await page.evaluate(()=>(window as any).__peacock.time=4000);
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao.png$/);
 release();
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao-aberto.png$/);
 const open=await pose();
 await page.screenshot({path:info.outputPath('open.png'),style:'header,footer{visibility:hidden}'});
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
 for(const time of [0,4000,8000,12000]){
  await page.evaluate(time=>(window as any).__peacock.time=time,time);
  await expect.poll(async()=> (await pose())?.path).toMatch(time%8000===0?/pavao.png$/:/pavao-aberto.png$/);
  if(time===0)await page.screenshot({path:info.outputPath('closed.png'),style:'header,footer{visibility:hidden}'});
 }
 const reads=await page.evaluate(()=>(window as any).__peacock.reads);
 await page.waitForTimeout(150);
 expect(await page.evaluate(()=>(window as any).__peacock.reads)).toBe(reads);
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
 const point=await page.locator('#farm').evaluate(canvas=>{
  const r=canvas.getBoundingClientRect(),scale=Math.min(r.width/1600,r.height/900);
  return {x:r.left+(r.width-1600*scale)/2+1020*scale,y:r.top+(r.height-900*scale)/2+240*scale};
 });
 if(info.project.use.hasTouch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
 await expect(page.locator('#modal')).toBeVisible();
 await expect(page.locator('#modal-content')).toContainText('Pavão');
 await page.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.evaluate(()=>(window as any).__peacock.hour=22);
 await expect.poll(async()=> (await pose())?.path).toMatch(/pavao-dormindo.png$/);
 const night=await pose();expect(project(night,660,1154)).toEqual({x:1020,y:280});
 await page.screenshot({path:info.outputPath('night.png'),style:'header,footer{visibility:hidden}'});
 expect(errors).toEqual([]);
});
