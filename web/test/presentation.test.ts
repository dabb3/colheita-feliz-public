import test from 'node:test';
import assert from 'node:assert/strict';
import {animalLayout, animalRenderWidth, peacockGeometry} from '../src/presentation.ts';

test('peacock uses anatomical height and foot anchors, never tail width',()=>{
 const closed=peacockGeometry(false,false),open=peacockGeometry(true,false);
 assert.equal(closed.scale*708,80);
 assert.equal(open.scale*702,80);
 assert.ok(984*open.scale>3*248*closed.scale);
 assert.equal(closed.footX,125);assert.equal(open.footX,490);
 assert.equal(closed.footY,927);assert.equal(open.footY,941);
 for(const seconds of [0,4,8,12]) {
  const motion=animalMotion('pavao',seconds);
  assert.equal(motion.open,seconds%8===4);
  assert.equal(motion.dx,0);assert.equal(motion.dy,0);assert.equal(motion.walking,false);
 }
 assert.equal(animalMotion('pavao',4,true).open,false);
 assert.equal(peacockGeometry(true,true).scale,peacockGeometry(false,true).scale);
});
import {formatNumber} from '../src/ui-presentation.ts';
import {ownedSeeds,seedSelection,pestSpriteMotion,hungerGlow,periodAt,tileCenter,pickTile,animalPath,animalWalkingFrame,animalSoundPath,tileArtRect,animalShadowRect,spriteDrawRect,measureSpriteFootprint,widthForMatchingHeight,animalMotion,beeOffset,animalFlip,animalStatusText,animalActionLabel,animalLayer,animalInsidePen,animationFrame,cropHeight,toolShortcutOrder,gameShortcut,shortcutPanelState,tileEffect,toolbarTrayToggle,tileCommand,visitCleanAvailable,cropTooltipModel,untilUtcMidnight,cropGroups,soundForAction,animalProductPath,showAnimalProduct,actionRewardModel,animalClickCommand,friendFeedOptions,feedPurchaseCommand} from '../src/presentation.ts';

test('the updated idle dog matches the walking sprite height after alpha trim',()=>{
 // Trimmed boxes (>12 alpha) of cachorro.png and cachorro-andando.png at 1536×1024.
 const idle={width:941,height:922},walking={width:1082,height:875};
 const idleWidth=widthForMatchingHeight(110,idle.width,idle.height,walking.width,walking.height);
 assert.ok(Math.abs(idleWidth*idle.height/idle.width-110*walking.height/walking.width)<1e-9);
 assert.ok(Math.abs(idleWidth-90.79)<0.01);
});

test('existing robot identifier presents only the normal dog in every pose and faces its travel',()=>{
 assert.equal(animalPath('cachorro-robo','ADULT',false,false,false),'classic/animals/cachorro/cachorro.png');
 assert.equal(animalPath('cachorro-robo','ADULT',false,true,false),'classic/animals/cachorro/cachorro-andando.png');
 assert.equal(animalPath('cachorro-robo','ADULT',true,false,false),'classic/animals/cachorro/cachorro-dormindo.png');
 assert.equal(animalFlip('cachorro-robo',false),false);
 assert.equal(animalFlip('cachorro-robo',true),true);
 assert.equal(animalSoundPath('cachorro-robo'),'/assets/sounds/animals/cachorro-mastiff.wav');
 assert.equal(animalSoundPath('cachorro-mastiff'),'/assets/sounds/animals/cachorro-mastiff.wav');
});
test('day periods use local minute boundaries',()=>{
 for(const [h,m,expected] of [[5,59,'night'],[6,0,'day'],[16,59,'day'],[17,0,'sunset'],[18,30,'sunset'],[18,31,'night']]) assert.equal(periodAt(new Date(2026,9,29,h,m)),expected);
});
test('all 30 tile centers roundtrip and clear the bottom toolbar',()=>{
 for(let r=0;r<5;r++) for(let c=0;c<6;c++) {
  const p=tileCenter(c,r); assert.deepEqual(pickTile(p.x,p.y),{column:c,row:r}); assert.ok(p.y+36<790);
 }
 assert.equal(pickTile(0,0),null);
});
test('terrain variants normalize their opaque body to the same clickable diamond',()=>{
 const bounds={'grama-default':[71,86,1394,841],'terra-arada':[53,124,1430,791],'terra-molhada':[28,86,1480,852],'terra-seca':[44,93,1451,838],'terra-destaque':[61,83,1425,838]};
 for(const [terrain,[x,y,w,h]]of Object.entries(bounds))for(const [column,row]of [[0,0],[5,4]]){
  const art=tileArtRect(column,row,terrain),center=tileCenter(column,row);
  const actual=[art.x+x/1536*art.width,art.y+y/1024*art.height,w/1536*art.width,h/1024*art.height];
  const expected=[center.x-85,center.y-36,170,72];
  actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<1e-8,`${terrain}: ${actual} != ${expected}`));
 }
});
test('animal shadow is centered on its ground anchor and scales with the animal',()=>{
 assert.deepEqual(animalShadowRect(100,500,100,.5),{x:83.75,y:500,rx:16.25,ry:2.6});
});
test('trimmed sprites fill the desktop width and use the ground support anchor',()=>{
 assert.deepEqual(spriteDrawRect(100,300,200,20,10,80,70,.1,.4),{x:20,y:142.5,width:200,height:175});
});
test('sprite footprint matches visible bounds and the bottom support band',()=>{
 const alpha=[[0,0,0,0,0],[0,1,1,1,0],[0,1,1,0,0],[0,1,1,0,0],[0,0,1,1,0],[0,0,0,0,0],[0,0,0,0,0]];
 assert.deepEqual(measureSpriteFootprint(5,7,(x,y)=>alpha[y][x]*255),{left:1,top:1,width:3,height:4,footBottom:0,footCenterX:2/3,footWidth:2/3});
});
test('pigeon stays static and peacock alternates only feather pose',()=>{
 assert.match(animalPath('pombo','ADULT',false,false,false),/pomba-adulta.png$/);
 assert.match(animalPath('pavao','ADULT',false,false,true),/pavao-aberto.png$/);
 assert.match(animalPath('pavao','ADULT',true,false,true),/pavao-dormindo.png$/);
});
test('bee flight positions match desktop phase and ellipse',()=>{
 assert.deepEqual(beeOffset(0,0),{x:0,y:12});
 assert.deepEqual(beeOffset(1,0),{x:Math.sin(1.7)*28,y:Math.cos(1.7*1.3)*12});
});
test('walking and sleeping animal poses use desktop asset names',()=>{
 assert.match(animalPath('galinha','ADULT',false,true,false),/galinha-andando.png$/);
 assert.match(animalPath('coelho','ADULT',true,false,false),/coelho-adulto-dormindo.png$/);
 assert.deepEqual(animalMotion('pombo',10),{dx:0,dy:0,walking:false,facingRight:false,open:false});
 assert.ok(Math.abs(animalMotion('cavalo',2).dx)<=27);
 assert.equal(animalFlip('cavalo',true),false);
 assert.equal(animalFlip('galinha',true),true);
});
test('dog alternates walking images only while moving',()=>{
 const frame=(walking,seconds)=>animalPath('cachorro-robo','ADULT',false,animalWalkingFrame('cachorro-robo',walking,seconds),false);
 assert.equal(frame(false,.4),'classic/animals/cachorro/cachorro.png');
 assert.equal(frame(true,0),'classic/animals/cachorro/cachorro.png');
 assert.equal(frame(true,.4),'classic/animals/cachorro/cachorro-andando.png');
 assert.equal(frame(true,.8),'classic/animals/cachorro/cachorro.png');
 assert.equal(animalWalkingFrame('galinha',true,.4),true);
});
test('animal walks pause and choose varied destinations within the desktop home radius',()=>{
 assert.deepEqual(animalMotion('galinha',0),{dx:0,dy:0,walking:false,facingRight:false,open:false});
 const samples=Array.from({length:161},(_,i)=>animalMotion('galinha',i/2));
 assert.ok(samples.some(motion=>motion.walking));
 assert.ok(samples.some(motion=>!motion.walking));
 assert.ok(samples.every(motion=>Math.hypot(motion.dx,motion.dy)<=20));
 assert.notDeepEqual(animalMotion('galinha',10),animalMotion('galinha',20));
 assert.deepEqual(animalMotion('galinha',4,true),{...animalMotion('galinha',4),dx:0,dy:0,walking:false,open:false});
 assert.deepEqual(animalMotion('galinha',40,true),animalMotion('galinha',400,true));
});
test('animal detail status distinguishes hunger, protection, production and ready items',()=>{
 assert.equal(animalStatusText('HUNGRY','PRODUCER',5400),'Com fome');
 assert.equal(animalStatusText('PRODUCING','PROTECTOR',5400),'Protegendo');
 assert.equal(animalStatusText('PRODUCING','PRODUCER',5400),'Produzindo · 1 h 30 min');
 assert.equal(animalStatusText('PRODUCING','GROWING',5400),'Crescendo · 1 h 30 min');
 assert.equal(animalStatusText('READY','PRODUCER',0),'Pronto para recolher');
 assert.equal(animalStatusText('READY','GROWING',0),'Adulto pronto para venda');
});
test('animal actions only appear when server state allows feeding, collecting or selling',()=>{
 assert.equal(animalActionLabel('HUNGRY','PRODUCER','ADULT'),'Alimentar');
 assert.equal(animalActionLabel('READY','PRODUCER','ADULT'),'Recolher produto');
 assert.equal(animalActionLabel('READY','GROWING','ADULT'),'Vender adulto');
 assert.equal(animalActionLabel('PRODUCING','PRODUCER','ADULT'),null);
 assert.equal(animalActionLabel('READY','GROWING','YOUNG'),null);
});
test('clicking own animals runs the desktop contextual action; visits stay read-only',()=>{
 assert.deepEqual(animalClickCommand('galinha',false),{action:'TEND_ANIMAL',itemId:'galinha'});
 assert.equal(animalClickCommand('galinha',true),null);
});
test('animal layers follow the desktop fence and terrain draw order',()=>{
 assert.equal(animalLayer('vaca'),'back');
 assert.equal(animalLayer('pavao'),'back');
 assert.equal(animalLayer('cavalo'),'front');
 assert.equal(animalLayer('pombo'),'front');
 assert.equal(animalInsidePen('galinha'),true);
 assert.equal(animalInsidePen('pavao'),false);
});
test('plant effect frames and crop height match desktop timing and scale',()=>{
 assert.equal(animationFrame(.159,4,.16),0);
 assert.equal(animationFrame(.16,4,.16),1);
 assert.equal(animationFrame(.64,4,.16),0);
 assert.equal(cropHeight(1),48);
 assert.equal(cropHeight(5),112);
});
test('number shortcuts match desktop toolbar order',()=>{
 assert.deepEqual(toolShortcutOrder,['CURSOR','PLOW','PLANT','WATER','WEED','PESTICIDE','HARVEST','FERTILIZE']);
});
test('keyboard shortcuts cover desktop panels and settings',()=>{
 assert.deepEqual(gameShortcut('1'),{action:'tool',tool:'CURSOR'});
 assert.deepEqual(gameShortcut('8'),{action:'tool',tool:'FERTILIZE'});
 assert.deepEqual(gameShortcut('q'),{action:'missions'});
 assert.deepEqual(gameShortcut('T'),{action:'plots'});
 assert.deepEqual(gameShortcut('M'),{action:'music'});
 assert.deepEqual(gameShortcut('n'),{action:'effects'});
 assert.deepEqual(gameShortcut('b'),{action:'shop'});
 assert.deepEqual(gameShortcut('v'),{action:'deposit'});
 assert.equal(gameShortcut('1',true),undefined);
 for(const key of ['b','v','q','t'])assert.equal(gameShortcut(key,true),undefined,'own-farm panels stay closed during a visit');
 assert.deepEqual(gameShortcut('m',true),{action:'music'});assert.deepEqual(gameShortcut('n',true),{action:'effects'});
});
test('panel shortcuts open another panel and close the same panel on repeat',()=>{
 assert.equal(shortcutPanelState(false,'','Loja'),'open');
 assert.equal(shortcutPanelState(true,'Depósito','Loja'),'open');
 assert.equal(shortcutPanelState(true,'Loja','Loja'),'close');
});
test('tile transitions identify successful actions for short visual effects',()=>{
 const tile={state:'PLOWED',dry:false,cropId:'nabo',weeds:false,insects:0,fertilized:false};
 assert.equal(tileEffect({...tile,state:'GRASS'},tile),'plow');
 assert.equal(tileEffect({...tile,cropId:undefined},tile),'plant');
 assert.equal(tileEffect({...tile,dry:true},tile),'water');
 assert.equal(tileEffect({...tile,state:'READY'}, {...tile,cropId:undefined}),'harvest');
 assert.equal(tileEffect({...tile,weeds:true},tile),'weed');
 assert.equal(tileEffect({...tile,insects:2},tile),'pest');
 assert.equal(tileEffect({...tile,fertilized:false},{...tile,fertilized:true}),'fertilize');
 assert.equal(tileEffect(tile,tile),null);
});
test('seed and fertilizer tools toggle their desktop-style trays',()=>{
 assert.equal(toolbarTrayToggle('CURSOR','PLANT',false),true);
 assert.equal(toolbarTrayToggle('PLANT','PLANT',true),false);
 assert.equal(toolbarTrayToggle('PLANT','PLANT',false),true);
 assert.equal(toolbarTrayToggle('PLANT','WATER',true),false);
 assert.equal(toolbarTrayToggle('CURSOR','LOVE',false),true);
});
test('each toolbar tool sends the selected seed, fertilizer, and visit revision',()=>{
 const tile={column:2,row:1,harvestRevision:'17'} as import('../src/types.ts').Tile;
 assert.deepEqual(tileCommand('PLANT',tile,'nabo','super'),{action:'PLANT',column:2,row:1,itemId:'nabo'});
 assert.deepEqual(tileCommand('FERTILIZE',tile,'nabo','super'),{action:'FERTILIZE',column:2,row:1,itemId:'super'});
 assert.deepEqual(tileCommand('WATER',tile,'nabo','super'),{action:'WATER',column:2,row:1});
 assert.deepEqual(tileCommand('STEAL',tile,'nabo','amor',true),{action:'STEAL',column:2,row:1,harvestRevision:'17'});
 assert.deepEqual(tileCommand('LOVE',tile,'nabo','amor',true),{action:'LOVE',column:2,row:1,harvestRevision:'17',itemId:'amor'});
 for(const action of ['SPREAD_INSECTS','SPREAD_WEEDS'])
  assert.deepEqual(tileCommand(action,tile,'nabo','amor',true),{action,column:2,row:1,harvestRevision:'17'});
});
test('visit cleaning tools only target plants showing the matching pest, protected or not',()=>{
 const tile=(weeds:boolean,insects:number,isProtected=false)=>({column:0,row:0,harvestRevision:'3',weeds,insects,protected:isProtected}) as import('../src/types.ts').Tile;
 assert.equal(visitCleanAvailable('CLEAN_WEEDS',tile(true,0,true)),true);
 assert.equal(visitCleanAvailable('CLEAN_WEEDS',tile(false,2)),false);
 assert.equal(visitCleanAvailable('CLEAN_INSECTS',tile(false,1,true)),true);
 assert.equal(visitCleanAvailable('CLEAN_INSECTS',tile(true,0)),false);
 assert.equal(visitCleanAvailable('SPREAD_WEEDS',tile(true,1)),false);
 assert.deepEqual(tileCommand('CLEAN_INSECTS',tile(false,1),'nabo','amor',true),{action:'CLEAN_INSECTS',column:0,row:0,harvestRevision:'3'});
});
test('visitors feed only hungry friend animals with compatible feed they own',()=>{
 const stock={growth:1,producer:2};
 assert.deepEqual(friendFeedOptions('PRODUCER','HUNGRY',stock),['producer']);
 assert.deepEqual(friendFeedOptions('GROWING','HUNGRY',stock),['growth']);
 assert.deepEqual(friendFeedOptions('PROTECTOR','HUNGRY',stock),['growth','producer']);
 assert.deepEqual(friendFeedOptions('PROTECTOR','HUNGRY',{producer:1}),['producer']);
 assert.deepEqual(friendFeedOptions('GROWING','HUNGRY',{producer:3}),[]);
 assert.deepEqual(friendFeedOptions('PRODUCER','HUNGRY',undefined),[]);
 for(const status of ['PRODUCING','READY'])assert.deepEqual(friendFeedOptions('PRODUCER',status,stock),[]);
});
test('crop tooltip uses total nominal duration for growth and rounds remaining time down to elapsed hours',()=>{
 const tile={state:'GROWING',season:2,seasons:4,nominalRemainingSeconds:3600,remainingSeconds:900,dry:true,paused:true,weeds:true,insects:2,protected:true} as import('../src/types.ts').Tile;
 assert.deepEqual(cropTooltipModel(tile,'Nabo',false,false,14400),{
  title:'Nabo',seasonText:'2 / 4 · 1 unidade',seasonProgress:.5,
  growthText:'Pausado por erva e insetos',growthProgress:.75,chips:['PRAGA','2 VERMES','SECA','PROTEGIDA']
 });
 const timed={...tile,dry:false,weeds:false,insects:0,remainingSeconds:5400,nominalRemainingSeconds:3600};
 assert.equal(cropTooltipModel(timed,'Nabo',false,false,14400).growthText,'1h30 restantes');
});
test('daily mission reset countdown follows UTC midnight',()=>{
 assert.equal(untilUtcMidnight('2026-10-30T23:30:00Z'),'30 min');
 assert.equal(untilUtcMidnight('2026-10-30T12:00:00Z'),'12 h');
});
test('seed catalog separates common and VIP crops in desktop order',()=>{
 const groups=cropGroups([{id:'a',vipOnly:true},{id:'b',vipOnly:false},{id:'c',vipOnly:true}] as import('../src/types.ts').Crop[]);
 assert.deepEqual(groups,{common:[{id:'b',vipOnly:false}],vip:[{id:'a',vipOnly:true},{id:'c',vipOnly:true}]});
});
test('web action sounds map to desktop cues',()=>{
 assert.equal(soundForAction('PLOW'),'pa-cavando-terra');
 assert.equal(soundForAction('WATER'),'regador');
 assert.equal(soundForAction('FERTILIZE'),'adubo-caindo');
 assert.equal(soundForAction('LOVE'),'adubo-amor');
 assert.equal(soundForAction('WEED'),'borrifada');
 assert.equal(soundForAction('PESTICIDE'),'borrifada');
 assert.equal(soundForAction('CLAIM_DAILY_ALLOWANCE'),'resgatar-recompensa');
 assert.equal(soundForAction('TEND_ANIMAL',true),'harvest');
 assert.equal(soundForAction('TEND_ANIMAL',false),'plant');
 assert.equal(soundForAction('STEAL'),'furto');
 assert.equal(soundForAction('BUY_PLOT'),'buy');
 assert.equal(soundForAction('SELL_ITEM'),'sell');
 assert.equal(soundForAction('UNKNOWN'),undefined);
});
test('ready producer animals show the desktop product asset',()=>{
 assert.equal(showAnimalProduct('READY','PRODUCER','galinha'),true);
 assert.equal(showAnimalProduct('PRODUCING','PRODUCER','galinha'),false);
 assert.equal(showAnimalProduct('READY','GROWING','coelho'),false);
 assert.equal(showAnimalProduct('READY','PRODUCER','abelha'),false);
 assert.equal(animalProductPath('galinha'),'classic/animals/ninho-geral/ninho-com-ovos.png');
 assert.equal(animalProductPath('ovelha'),'classic/animals/ovelha/la-ovelha.png');
 assert.equal(animalProductPath('vaca'),'classic/animals/vaca/balde-vaca.png');
});
test('action reward toast reports wallet, XP, and level changes',()=>{
 const before={coins:'100',greenCoins:'4',currentXp:'10',level:1};
 assert.deepEqual(actionRewardModel(before,{coins:'120',greenCoins:'6',currentXp:'15',level:1}),{coins:20,greens:2,xp:5,level:1,leveledUp:false});
 assert.deepEqual(actionRewardModel(before,{coins:'100',greenCoins:'4',currentXp:'0',level:2}),{coins:0,greens:0,xp:0,level:2,leveledUp:true});
});

test('reward gains drop binary float noise from decimal balances',()=>{
 const before={coins:'1234.7',greenCoins:'7.3',currentXp:'7.3',level:1};
 assert.deepEqual(actionRewardModel(before,{coins:'1334.7',greenCoins:'8.3',currentXp:'12.3',level:1}),{coins:100,greens:1,xp:5,level:1,leveledUp:false});
 assert.equal(actionRewardModel(before,{...before,currentXp:'10.3'}).xp,3);
 assert.equal(actionRewardModel({...before,coins:'0.1'},{...before,coins:'0.3'}).coins,0.2);
});

test('displayed numbers use pt-BR grouping and keep API decimals exact',()=>{
 assert.equal(formatNumber('400.3'),'400,3');
 assert.equal(formatNumber('1234567.50'),'1.234.567,5');
 assert.equal(formatNumber('9007199254740993.1'),'9.007.199.254.740.993,1');
 assert.equal(formatNumber('-0.10'),'-0,1');
 assert.equal(formatNumber(5.000000000000001),'5');
 assert.equal(formatNumber(1500),'1.500');
 assert.equal(formatNumber(undefined),'0');
 assert.equal(formatNumber('—'),'—');
});

test('single feed purchases omit quantity for APIs deployed before feed batches',()=>{
 assert.deepEqual(feedPurchaseCommand('growth',1),{action:'BUY_FEED',itemId:'growth'});
 assert.deepEqual(feedPurchaseCommand('producer',99),{action:'BUY_FEED',itemId:'producer',quantity:99});
});

test('animal glow marks hunger red and readiness green, pulses gently and respects reduced motion',()=>{
 for(const status of ['PRODUCING','GROWING','SLEEPING'])assert.equal(hungerGlow(status,1,false),undefined);
 const blurs=[0,0.4,0.8,1.2].map(seconds=>hungerGlow('HUNGRY',seconds,false).blur);
 assert.ok(blurs.every(blur=>blur>=14&&blur<=22));assert.ok(new Set(blurs).size>1,'the halo pulses');
 assert.deepEqual([0,0.4,0.8].map(seconds=>hungerGlow('HUNGRY',seconds,true)),Array(3).fill({color:'rgba(255, 32, 32, 0.95)',blur:22}));
 assert.deepEqual([0,0.4,0.8].map(seconds=>hungerGlow('READY',seconds,true)),Array(3).fill({color:'rgba(32, 255, 64, 0.95)',blur:22}));
 for(const seconds of [0,0.4,0.8,1.2])assert.equal(hungerGlow('READY',seconds,false).blur,hungerGlow('HUNGRY',seconds,false).blur);
});

test('seed bag lists only whole positive stock and keeps a held selection',()=>{
 const crops=[{id:'nabo'},{id:'milho'},{id:'mini-bis'},{id:'cenoura'}];
 const counts={nabo:3,milho:0,'mini-bis':1,cenoura:-2};
 assert.deepEqual(ownedSeeds(crops,counts).map(crop=>crop.id),['nabo','mini-bis']);
 assert.deepEqual(ownedSeeds(crops,{nabo:1.5}),[]);assert.deepEqual(ownedSeeds(crops,undefined),[]);
 assert.equal(seedSelection(crops,counts,'mini-bis'),'mini-bis');
 assert.equal(seedSelection(crops,counts,'milho'),'nabo','selected seed ran out');
 assert.equal(seedSelection(crops,{},'milho'),'milho','nothing held keeps the old id');
});


test('new praga sprites sway or crawl smoothly and stop moving with reduced motion',()=>{
 const weed0=pestSpriteMotion('weed',0,3),weed1=pestSpriteMotion('weed',2,3);
 const worm0=pestSpriteMotion('worm',0,3),worm1=pestSpriteMotion('worm',2,3);
 assert.notEqual(weed0.angle,weed1.angle,'weed sways over time');
 assert.equal(weed0.dx,0);assert.equal(weed0.dy,0);
 assert.ok(Math.abs(weed1.angle)<=Math.PI/60);
 assert.notEqual(worm0.dx,worm1.dx,'worm crawls over time');
 assert.ok(Math.abs(worm1.dx)<=3&&Math.abs(worm1.dy)<=1);
 assert.deepEqual(pestSpriteMotion('weed',10,3,0,true),{dx:0,dy:0,angle:0});
 assert.deepEqual(pestSpriteMotion('worm',10,3,0,true),{dx:0,dy:0,angle:0});
});

test('pragas entering and leaving a plot trigger distinct arrival and cleaning effects',()=>{
 const plain={cropId:'nabo',state:'GROWING',weeds:false,insects:0};
 assert.equal(tileEffect(plain,{...plain,weeds:true}),'spread-weed');
 assert.equal(tileEffect(plain,{...plain,insects:2}),'spread-pest');
 assert.equal(tileEffect({...plain,weeds:true},plain),'weed');
 assert.equal(tileEffect({...plain,insects:2},plain),'pest');
 assert.equal(tileEffect(plain,plain),null);
});

test('pest motion stays deterministic and within soil bounds across complete cycles',()=>{
 for(let seed=0;seed<30;seed++) for(let time=0;time<12;time+=.125) for(let index=0;index<3;index++) {
  const weed=pestSpriteMotion('weed',time,seed,index),worm=pestSpriteMotion('worm',time,seed,index);
  assert.equal(weed.dx,0);assert.equal(weed.dy,0);
  assert.ok(Math.abs(weed.angle)<=3*Math.PI/180);
  assert.ok(Math.abs(worm.dx)<=3&&Math.abs(worm.dy)<=1&&Math.abs(worm.angle)<=4*Math.PI/180);
  assert.deepEqual(pestSpriteMotion('worm',time,seed,index),worm);
 }
});

test('only pigs and donkeys have stage-specific display widths', () => {
  const stages = ['BABY', 'YOUNG', 'ADULT'];
  for (const [id, widths] of Object.entries({porco: [65, 82, 105], burro: [70, 90, 115]}))
    assert.deepEqual(stages.map(stage => animalRenderWidth(id, stage)), widths);
  for (const [id, [, , width]] of Object.entries(animalLayout))
    if (id !== 'porco' && id !== 'burro')
      for (const stage of stages) assert.equal(animalRenderWidth(id, stage), width);
});
