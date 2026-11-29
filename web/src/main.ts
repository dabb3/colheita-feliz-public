import {renderEvents,eventBoosted,eventStatus,eventCountdown} from './events.ts';
import {isSocialAction,socialCooldown,mergeSocialCooldowns} from './social-cooldowns.ts';
import {connectPush,suspendPush,reconcilePush,renderPushSettings} from './push.ts';
import {createClient} from '@supabase/supabase-js';
import type {Farm,Catalog,Tile,Animal,AnimalType,Reply,CommandFields,Friend,Gifts,AwayReport,SundayHarvestEvent} from './types.ts';
import {ApiClient,ApiError,acceptFarm} from './api.ts';
import {Scene} from './scene.ts';
import {syncMobileCamera,setMoreMenuVisiting} from './mobile.ts';
import {takeInvite} from './invite-url.ts';
import {renderWallet,control,text,image,renderDailyAllowance,friendAvatar,vipBadge} from './ui.ts';
import {renderGiftComposer,renderLoginRewards,giftLimit,type GiftComposerState} from './ui-panels.ts';
import {BACKGROUND_PACKS,backgroundPath,DEFAULT_BACKGROUND,type Period} from './background-catalog.ts';
import {buildingDecorationItems,decorationTabLabel,decorationTabShortLabel,type DecorationTab} from './decoration-menu.ts';
import {DecorationImageCache,LatestDecorationPreview} from './decoration-images.ts';
import {fertilizerDuration,seedGrowthLabel,CROP_TIME_NOTICE,cropTimingText,purchaseQuantity} from './ui-presentation.ts';
import {PROTECTED_ICON,notificationCount,renderNotifications} from './notifications.ts';
import {renderAwayReport,startAwayLeaves} from './away-report.ts';
import {GAME_AVATARS,googleAvatar,avatarSource,avatarImport,type AvatarChoice} from './avatar.ts';
import {musicArtPath,seedArtPath,ownedSeeds,seedSelection,periodAt,sceneTransform,worldToScreen,tileCenter,animalPath,animalSoundPath,animalStatusText,animalActionLabel,animalClickCommand,friendFeedOptions,animalSaleOffer,animalOwnedSale,gameShortcut,shortcutPanelState,toolbarTrayToggle,tileCommand,visitCleanAvailable,cropGroups,soundForAction,actionRewardModel,cropRemainingAfter,cropNominalRemainingAfter} from './presentation.ts';

let eventsTimer:number|undefined,eventsBoundary='',eventsRoot:HTMLElement|undefined;
let socialTimer:number|undefined,socialSyncedOwner='',socialInFlightAction:Parameters<typeof socialCooldown>[0]|undefined;
const socialButtons=new Map<string,{button:HTMLButtonElement;badge:HTMLElement;label:string}>();
const config=window.COLHEITA_CONFIG;
const element=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const modal=element<HTMLDialogElement>('modal'),content=element('modal-content'),modalFooter=element('modal-footer');
let api:ApiClient|undefined,catalog:Catalog,own:Farm|undefined,visited:Farm|undefined,scene:Scene|undefined;
let sceneResize:ResizeObserver|undefined;
let avatarUser='',googlePhoto:string|undefined,avatarChoice:AvatarChoice='classic',avatarStore:Storage|undefined;
try{avatarStore=window.localStorage;}catch{/* Playing remains available when browser preferences are blocked. */}
let musicTrack='';
let tool='CURSOR',selectedSeed='nabo',selectedFertilizer='comum',selectedLoveFertilizer='amor',trayOpen=false,effectsEnabled=false,musicEnabled=false,effectsVolume=.65,musicVolume=.25,music:HTMLAudioElement|undefined,busy=false,seedMarketGroup:'common'|'vip'='common',refreshDialog:(()=>void)|undefined;
let toastTimer:number,loginTransitionTimer:number,sessionGeneration=0,navigationGeneration=0,dialogGeneration=0,healthTile:Tile|null=null,healthPoint:{x:number;y:number}|null=null,animalTooltipId='',animalTooltipPoint:{x:number;y:number}|null=null;
let goldAnimationFrame=0;
let giftContext:{client:ApiClient;session:number;dialog:number;recipientId:string;friend:Friend;state:GiftComposerState;reload?:()=>void;paint?:()=>void}|undefined;
let giftReturn:{friendId:string;scroll:number}|undefined;
let calendarContext:{root:HTMLElement;client:ApiClient;session:number;dialog:number;phase:'ready'|'sending'|'unknown'|'error';message?:string;anchorServer:number;anchorClient:number;resetAt:string;checkedResetAt?:string;refreshing?:boolean}|undefined,calendarTimer:number|undefined,ownServerClock:{owner:string;server:number;client:number}|undefined;
const depositNumber=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
// Carousel position and preview period survive the panel refresh that follows each server reply.
let decorationTab:DecorationTab='background',decorationIndex=0,decorationPeriod:Period='day',decorationConfirm='';
const decorationImages=new DecorationImageCache<HTMLImageElement>(()=>new Image(),8);
const decorationPreviewRequest=new LatestDecorationPreview(decorationImages);
let decorationVisibleImage:HTMLImageElement|undefined,decorationVisiblePath='',decorationVisibleOwner='';
let decorationFencePreview:HTMLElement|undefined;
const depositPriceNumber=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const login=element('login');
const {invite:inviteFromUrl,cleaned:cleanedUrl}=takeInvite(location.href);
if(inviteFromUrl&&cleanedUrl){sessionStorage.setItem('colheita:invitation',inviteFromUrl);history.replaceState(history.state,'',cleanedUrl);}
const supabase=config.development?undefined:createClient(config.supabaseUrl,config.supabaseKey,{auth:{flowType:'pkce',detectSessionInUrl:true}});
const toolDefinitions=[['CURSOR','Selecionar','cursor-ui'],['PLOW','Arar / limpar','pa-ui'],['PLANT','Plantar','saco-ui'],['WATER','Regar','regador-ui'],['WEED','Remover ervas','herbicida-ui'],['PESTICIDE','Remover insetos','pesticida-ui'],['HARVEST','Colher','mao-restaurada'],['FERTILIZE','Adubar','adubo-comum']];
function button(label:string,action:()=>void|Promise<void>,parent:HTMLElement=content,focusKey?:string){const b=control(label,()=>void action());if(focusKey)b.setAttribute('data-focus-key',focusKey);parent.append(b);return b;}
function enableTabNavigation(list:HTMLElement){list.addEventListener('keydown',event=>{if(!(event instanceof KeyboardEvent))return;const tabs=[...list.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')],current=tabs.indexOf(document.activeElement as HTMLButtonElement);if(current<0)return;let next=current;if(event.key==='ArrowRight')next=(current+1)%tabs.length;else if(event.key==='ArrowLeft')next=(current+tabs.length-1)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;event.preventDefault();tabs[next].focus();tabs[next].click();});}
function paragraph(text:string,parent:HTMLElement=content){const p=document.createElement('p');p.textContent=text;parent.append(p);return p;}
function githubIcon(){const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 16 16');icon.setAttribute('aria-hidden','true');const mark=document.createElementNS('http://www.w3.org/2000/svg','path');mark.setAttribute('fill','currentColor');mark.setAttribute('d','M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-1.08-2.7-1.08-.36-.92-.89-1.16-.89-1.16-.73-.5.06-.49.06-.49.81.06 1.23.83 1.23.83.71 1.22 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.83-2.15-.08-.2-.36-1.02.08-2.12 0 0 .68-.22 2.2.82a7.65 7.65 0 0 1 4 0c1.5-1.04 2.19-.82 2.19-.82.44 1.1.16 1.92.08 2.12.52.56.83 1.28.83 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.19c0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z');icon.append(mark);return icon;}
function audioIcon(muted:boolean){const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');const speaker=document.createElementNS('http://www.w3.org/2000/svg','path');speaker.setAttribute('fill','currentColor');speaker.setAttribute('d','M3 9v6h4l5 4V5L7 9H3z');icon.append(speaker);const sound=document.createElementNS('http://www.w3.org/2000/svg','path');sound.setAttribute('fill','none');sound.setAttribute('stroke','currentColor');sound.setAttribute('stroke-width','2');sound.setAttribute('stroke-linecap','round');sound.setAttribute('d',muted?'M4 4l16 16':'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13');icon.append(sound);return icon;}
function formatToolDuration(seconds:number){return fertilizerDuration(seconds);}
function layoutHud(){
 const root=element('app'),game=element('game'),bar=element('tools-bar').getBoundingClientRect(),notice=element('notice');
 if(notice.textContent?.trim()&&!notice.querySelector('.notice-close')){const close=button('×',()=>{clearTimeout(toastTimer);notice.replaceChildren();notice.classList.remove('level-notice','reward-notice');layoutHud();},notice);close.className='notice-close';close.setAttribute('aria-label','Fechar aviso');close.title='Fechar aviso';}
 const toolsTop=own&&!game.hidden?Math.max(0,(window.innerHeight||game.getBoundingClientRect().height)-bar.top):0;
 root.style.setProperty('--tools-top',`${toolsTop}px`);root.style.setProperty('--notice-bottom',`${toolsTop+12}px`);
 root.style.setProperty('--notice-height',`${notice.textContent||notice.children.length?notice.getBoundingClientRect().height:0}px`);
 const header=element('farm-header').getBoundingClientRect();root.style.setProperty('--hud-bottom',`${header.top+header.height}px`);root.style.setProperty('--notice-top','12px');root.style.setProperty('--notice-left','50%');
}
function notify(message:string){const notice=element('notice');notice.classList.remove('level-notice','reward-notice');notice.replaceChildren(document.createTextNode(message));layoutHud();clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>{notice.replaceChildren();layoutHud();},7000);}
function saveAudioSettings(){try{avatarStore?.setItem(`colheita:audio:${avatarUser}`,JSON.stringify({effects:effectsEnabled,music:musicEnabled,effectsVolume,musicVolume}));}catch{/* Audio preferences are optional when browser storage is blocked. */}}
function loadAudioSettings(){try{const saved=JSON.parse(avatarStore?.getItem(`colheita:audio:${avatarUser}`)??'{}');effectsEnabled=typeof saved.effects==='boolean'?saved.effects:false;musicEnabled=typeof saved.music==='boolean'?saved.music:false;effectsVolume=typeof saved.effectsVolume==='number'&&Number.isFinite(saved.effectsVolume)?Math.max(0,Math.min(1,saved.effectsVolume)):.65;musicVolume=typeof saved.musicVolume==='number'&&Number.isFinite(saved.musicVolume)?Math.max(0,Math.min(1,saved.musicVolume)):.25;}catch{effectsEnabled=false;musicEnabled=false;effectsVolume=.65;musicVolume=.25;}}
function syncAudioRow(channel:'music'|'effects'){
 const row=content.querySelector<HTMLElement>(`.audio-setting[data-audio-channel="${channel}"]`);if(!row)return;
 const enabled=channel==='music'?musicEnabled:effectsEnabled,muted=!enabled,slider=row.querySelector<HTMLInputElement>('input[type="range"]'),value=row.querySelector<HTMLOutputElement>('output'),mute=row.querySelector<HTMLButtonElement>('.audio-mute');
 if(!slider||!value||!mute)return;row.classList.toggle('is-muted',muted);slider.style.setProperty('--range-progress',`${slider.value}%`);value.textContent=muted?'Mudo':`${slider.value}%`;mute.setAttribute('aria-pressed',String(muted));mute.setAttribute('aria-label',`${muted?'Ativar':'Silenciar'} ${channel==='music'?'música':'efeitos'}`);mute.replaceChildren(audioIcon(muted));
}
function updateAudioSettings(channel:'music'|'effects',enabled:boolean,volume:number){if(channel==='music'){musicEnabled=enabled;musicVolume=volume;if(music)music.volume=volume;syncMusic();}else{effectsEnabled=enabled;effectsVolume=volume;if(animalSound){animalSound.volume=volume;if(!enabled)animalSound.pause();}if(!enabled)stopEffects();else for(const clip of activeEffects)clip.volume=volume;syncAmbience(periodAt(new Date())==='night');}syncAudioRow(channel);saveAudioSettings();}
function toggleEffects(){effectsEnabled=!effectsEnabled;if(!effectsEnabled){animalSound?.pause();stopEffects();}syncAmbience(periodAt(new Date())==='night');saveAudioSettings();syncAudioRow('effects');}
let ambience:HTMLAudioElement[]=[];
let ambiencePeriod:'day'|'night'|undefined;
function syncAmbience(night:boolean){
 const period=night?'night':'day';
 if(!effectsEnabled||!own){for(const clip of ambience)clip.pause();return;}
 if(ambiencePeriod!==period){
  for(const clip of ambience)clip.pause();
  const tracks=night?['grilos-ambientacao']:['ventos-leves-ambientacao','passaros-ambientacao'];
  ambience=tracks.map(track=>{const clip=new Audio('/assets/sounds/'+track+'.mp3');clip.loop=true;return clip;});
  ambiencePeriod=period;
 }
 for(const clip of ambience){clip.volume=effectsVolume*.18;if(clip.paused)void clip.play().catch(()=>{});}
}
function syncMusic(period=periodAt(new Date()),now=new Date()){
 if(document.hidden)stopEffects();
 syncAmbience(period==='night');
 if(period==='night'||document.hidden||!effectsEnabled)animalSound?.pause();
 if(!musicEnabled||!own){music?.pause();return;}
 const track=musicArtPath(period,now);
 if(!music||musicTrack!==track){music?.pause();music=new Audio('/assets/sounds/'+track);musicTrack=track;music.loop=true;}
 music.volume=musicVolume;if(music.paused)void music.play().catch(()=>{});
}
function toggleMusic(){musicEnabled=!musicEnabled;saveAudioSettings();syncAudioRow('music');syncMusic();}
function shortcutPanel(title:string,open:()=>void){if(shortcutPanelState(modal.open,element('modal-title').textContent,title)==='close')modal.close();else open();}
function actionIcon(action:string,itemId?:string){
 if(action==='CLAIM_DAILY_ALLOWANCE')return 'classic/icons/moeda-comum.png';
 if(action==='SPREAD_INSECTS')return 'classic/effects/minhoca-nova.png';
 if(action==='SPREAD_WEEDS')return 'classic/effects/erva-nova.png';
 const icon:Record<string,string>={PLOW:'hud/pa-ui',PLANT:'hud/saco-ui',WATER:'hud/regador-ui',WEED:'hud/herbicida-ui',PESTICIDE:'hud/pesticida-ui',CLEAN_WEEDS:'hud/herbicida-ui',CLEAN_INSECTS:'hud/pesticida-ui',HARVEST:'hud/mao-restaurada',STEAL:'hud/mao-restaurada',FERTILIZE:'adubo-comum',LOVE:'adubo-amor'};
 if(action==='TEND_ANIMAL'&&itemId)return animalPath(itemId,'ADULT',false,false,false);
 if(action.startsWith('BUY_')||action.startsWith('SELL_'))return `classic/icons/${action.startsWith('BUY_')?'moeda-comum':'moeda-verde'}.png`;
 const path=icon[action];return path?`classic/icons/${path}.png`:undefined;
}
function notifyAction(message:string,action:string,itemId:string|undefined,reward:ReturnType<typeof actionRewardModel>){
 const notice=element('notice');notice.replaceChildren();const icon=actionIcon(action,itemId);if(icon){const image=document.createElement('img');image.src=`/assets/${icon}`;image.alt='';notice.append(image);}
 const text=document.createElement('span');text.textContent=message;notice.append(text);const gains=document.createElement('div');gains.className='notice-rewards';
 for(const [amount,label,asset]of [[reward.xp,'XP','classic/icons/xp.png'],[reward.coins,'ouro','classic/icons/moeda-comum.png'],[reward.greens,'verdes','classic/icons/moeda-verde.png']] as [number,string,string][]){if(amount<=0)continue;const item=document.createElement('span');const image=document.createElement('img');image.src=`/assets/${asset}`;image.alt='';item.append(image,document.createTextNode(`+${amount} ${label}`));gains.append(item);}
 if(gains.childElementCount)notice.append(gains);notice.classList.remove('level-notice');notice.classList.add('reward-notice');
 if(reward.leveledUp){notice.replaceChildren();const title=document.createElement('strong');title.textContent=`Nível ${reward.level}!`;const unlocked=catalog.crops.filter(crop=>crop.requiredLevel===reward.level).map(crop=>crop.name);const sub=document.createElement('span');sub.textContent=unlocked.length?`${unlocked.join(', ')} liberado(s) na Loja`:'Continue colhendo para liberar mais culturas';notice.append(title,sub);notice.classList.add('level-notice');}
 layoutHud();clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>{notice.replaceChildren();notice.classList.remove('level-notice','reward-notice');layoutHud();},reward.leveledUp?2600:3200);
}
function animateGoldBalance(from:number,to:number){
 const balance=element('wallet').querySelector<HTMLElement>('.balances > div[aria-label$="ouro"] strong');
 if(!balance)return;
 if(goldAnimationFrame)cancelAnimationFrame(goldAnimationFrame);
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){balance.textContent=depositNumber.format(to);return;}
 const start=performance.now();
 const tick=(now:number)=>{const progress=Math.min(1,(now-start)/600);balance.textContent=depositNumber.format(from+(to-from)*progress);if(progress<1)goldAnimationFrame=requestAnimationFrame(tick);else goldAnimationFrame=0;};
 balance.textContent=depositNumber.format(from);goldAnimationFrame=requestAnimationFrame(tick);
}
function notifySale(coins:number,greens:number){
 const notice=element('notice');notice.classList.remove('level-notice');notice.classList.add('reward-notice');notice.replaceChildren();
 for(const [amount,currency,icon]of [[coins,'ouro','moeda-comum'],[greens,'verdes','moeda-verde']] as [number,string,string][]){if(amount<=0)continue;const image=document.createElement('img');image.src=`/assets/classic/icons/${icon}.png`;image.alt='';const message=document.createElement('span');message.textContent=`+${depositNumber.format(amount)} ${currency}`;notice.append(image,message);}
 layoutHud();clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>{notice.replaceChildren();notice.classList.remove('reward-notice');layoutHud();},3200);
}
async function fadeSoldDepositRows(fields:CommandFields,farm:Farm){
 const actionName=String(fields.action);if(!['SELL_ITEM','SELL_ITEM_ALL','SELL_ALL'].includes(actionName))return;
 const previous=new Map<string,number>();for(const lot of own?.produceLots??[])previous.set(lot.itemId,(previous.get(lot.itemId)??0)+lot.quantity);
 const remaining=new Set((farm.produceLots??[]).map(lot=>lot.itemId));
 const rows=[...content.querySelectorAll<HTMLElement>('.deposit-item[data-product-id]')].filter(row=>{
  const id=row.dataset.productId!;return (actionName==='SELL_ALL'||id===fields.itemId)&&previous.has(id)&&!remaining.has(id);
 });
 if(!rows.length)return;
 rows.forEach(row=>row.classList.add('is-removing'));
 await new Promise(resolve=>window.setTimeout(resolve,matchMedia('(prefers-reduced-motion: reduce)').matches?0:180));
}
let missionsTimer:number|undefined;
function stopCalendar(){window.clearInterval(calendarTimer);calendarTimer=undefined;calendarContext=undefined;}
function dialog(title:string){stopEvents();stopCalendar();giftContext=undefined;giftReturn=undefined;modal.removeAttribute('closedby');element<HTMLButtonElement>('close-modal').disabled=false;modal.classList.remove('bite-dialog');modal.removeAttribute('aria-describedby');dialogGeneration++;refreshDialog=undefined;closeHealth();element('modal-title').textContent=title;modal.classList.toggle('decorations-dialog',title==='Decorações');modal.classList.toggle('shop-dialog',title==='Loja');modal.classList.toggle('deposit-dialog',title==='Depósito');modal.classList.toggle('settings-dialog',title==='Ajustes');modal.classList.toggle('missions-dialog',title==='Tarefas');modal.classList.toggle('away-dialog',title===AWAY_TITLE);modal.classList.toggle('gift-dialog',title==='Presentear');modal.classList.toggle('login-calendar-dialog',title==='Eventos');if(title!=='Decorações'){decorationPreviewRequest.cancel();decorationImages.clear();decorationVisibleImage=undefined;decorationVisiblePath='';decorationVisibleOwner='';decorationFencePreview=undefined;}if(title!=='Tarefas'){window.clearInterval(missionsTimer);missionsTimer=undefined;}content.className='';content.replaceChildren();content.scrollTop=0;modalFooter.className='';modalFooter.replaceChildren();modalFooter.hidden=true;if(!modal.open)modal.showModal();}
const shownBites=new Set<string>();
function showBite(reply:Reply,actionName?:string){
 if(actionName!=='STEAL'||reply.theftOutcome?.kind!=='BITTEN'||!reply.farm||reply.farm.owner!==own?.owner)return false;
 const key=JSON.stringify([reply.farm.owner,reply.farm.revision]);
 if(shownBites.has(key))return true;
 shownBites.add(key);dialog('Cuidado com o cachorro!');modal.classList.add('bite-dialog');
 content.append(image('classic/animals/cachorro/cachorro.png','bite-dog'));
 const message=paragraph('Você acabou de ser mordido por um cachorro porque estava tentando roubar algo! Você acaba de perder '+depositNumber.format(Number(reply.theftOutcome.goldDebited))+' moedas de ouro tentando fugir.');message.id='bite-message';modal.setAttribute('aria-describedby',message.id);
 paragraph('Seu saldo: '+(own?.coins??'0')+' ouro.').className='bite-balance';
 modalFooter.hidden=false;button('OK',()=>{modal.close();showUpdateNotes();},modalFooter).focus({preventScroll:true});return true;
}
let pendingUpdateNotes: NonNullable<Farm['updateNotes']>[] = [], notesOwner = '';
const shownUpdateNotes = new Set<string>();
const AWAY_TITLE='Sua fazenda rendeu!';
let pendingAway:AwayReport|undefined;const shownAway=new Set<string>(),ackingAway=new Set<string>();
function collectUpdateNotes(farm:Farm){
 if(notesOwner!==farm.owner){notesOwner=farm.owner;shownBites.clear();pendingUpdateNotes=[];shownUpdateNotes.clear();pendingAway=undefined;shownAway.clear();}
 const notes=farm.updateNotes;
 if(!notes?.version?.trim()||!Number.isInteger(notes.prNumber)||notes.prNumber<=0||!/^\d{4}-\d{2}-\d{2}$/.test(notes.date)||!notes.items?.length||!notes.items.every(item=>typeof item==='string'&&item.trim()))return;
 const key=JSON.stringify([notes.version,notes.date]);if(shownUpdateNotes.has(key))return;
 shownUpdateNotes.add(key);pendingUpdateNotes.push(notes);
}
/** Read from every own-farm reply, even one whose snapshot loses to a newer revision: the report is not farm state. */
function collectAwayReport(farm:Farm){
 const report=farm.awayReport;if(!report?.id||farm.owner!==own?.owner)return;
 // Already shown: the server still has it, so the acknowledgement was lost; send it again.
 if(shownAway.has(report.id))acknowledgeAway(report.id);else if(pendingAway?.id!==report.id)pendingAway=report;
}
function acknowledgeAway(id:string){
 const client=api;if(!client||ackingAway.has(id))return;ackingAway.add(id);
 void client.ackAwayReport(id).catch(()=>{}).finally(()=>ackingAway.delete(id));
}
const awayCareKey=()=>`colheita:away-care-open:${own?.owner??''}`;
function awayCareOpen(){try{return window.localStorage.getItem(awayCareKey())==='1';}catch{return false;}}
async function awayCommand(fields:CommandFields){
 const reply=await runAction(fields);
 if(!reply)return 'Aguarde a ação em andamento e tente de novo.';
 return reply.result?.success?undefined:(reply.result?.message??'Não foi possível concluir.');
}
/** The away report goes first: it is about the player's own farm. */
function showAwayReport(){
 if(!own||modal.open||!pendingAway)return false;
 const report=pendingAway;pendingAway=undefined;dialog(AWAY_TITLE);
 const stopLeaves=document.body?startAwayLeaves(document.body):()=>{};modal.addEventListener('close',stopLeaves,{once:true});
 modalFooter.hidden=false;
 let close:HTMLButtonElement;
 // Acknowledge only after the panel is built: a failed render keeps the report on the server for the next reply.
 try{close=renderAwayReport(content,modalFooter,report,{
  renew:serviceId=>awayCommand({action:'BUY_AUTOMATION',itemId:serviceId}),
  feed:animalId=>awayCommand({action:'TEND_ANIMAL',itemId:animalId}),
  renewVip:()=>{modal.close();shop('vip');},
  buyFeed:()=>{modal.close();shop('animals');},
  close:()=>{modal.close();showUpdateNotes();},
  careOpen:awayCareOpen(),
  vipActive:!!own.vipActive,
  onCareToggle:open=>{try{window.localStorage.setItem(awayCareKey(),open?'1':'0');}catch{}},
 });}catch{modal.close();return false;}
 shownAway.add(report.id);acknowledgeAway(report.id);
 close.focus({preventScroll:true});
 return true;
}
function showUpdateNotes(){
 if(showAwayReport())return;
 if(!own||modal.open||!pendingUpdateNotes.length)return;
 const notes=pendingUpdateNotes.shift()!;dialog('Notas da atualização');
 paragraph('PR #'+notes.prNumber+' · '+notes.date.split('-').reverse().join('/'));
 const list=document.createElement('ul');for(const item of notes.items){const row=document.createElement('li');row.textContent=item;list.append(row);}content.append(list);
 button('Entendi',()=>{modal.close();showUpdateNotes();});
}
function confirmVipPurchase(name:string,price:number,days:number,fields:CommandFields){
 if(!own||busy||api?.pending||(modal.open&&element('modal-title').textContent==='Confirmar compra'))return;
 dialog('Confirmar compra');const generation=dialogGeneration,session=sessionGeneration;let submitted=false;
 paragraph(name+' · '+price+' verdes · '+days+' dias. Saldo: '+(own.greenCoins??'0')+' verdes.');
 paragraph(fields.action==='BUY_VIP'?'A renovação acrescenta 30 dias ao prazo vigente ou começa agora se expirado. Os serviços são opcionais e comprados separadamente.':'Exige VIP ativo para comprar e usar. Tem vencimento próprio; a renovação acrescenta a validade ao prazo vigente ou começa agora se expirado. Sem VIP, fica suspenso e isso não estende a validade. Usa os recursos disponíveis da fazenda.');
 button('Cancelar',()=>{if(generation===dialogGeneration){modal.close();showUpdateNotes();}});
 const confirm=button('Confirmar compra',async()=>{if(submitted||busy||!modal.open||generation!==dialogGeneration||session!==sessionGeneration)return;submitted=true;confirm.disabled=true;modal.close();await action(fields);showUpdateNotes();});
 confirm.disabled=Number(own.greenCoins??0)<price||(fields.action==='BUY_AUTOMATION'&&!own.vipActive);
}
function settings(){
 dialog('Ajustes');
 paragraph('Som, perfil e conta da fazenda.',content).className='settings-intro';
 const sections=document.createElement('div');sections.className='settings-sections';content.append(sections);
 const audio=document.createElement('section');audio.className='settings-section settings-audio';sections.append(audio);
 const audioTitle=document.createElement('h3');audioTitle.textContent='Áudio';audio.append(audioTitle);
 for(const [channel,name]of [['music','Música'],['effects','Efeitos']] as const){
  const row=document.createElement('div');row.className='audio-setting';row.setAttribute('data-audio-channel',channel);
  const label=document.createElement('label');label.textContent=name;const volume=document.createElement('input');volume.type='range';volume.id=`audio-volume-${channel}`;volume.min='0';volume.max='100';volume.value=String((channel==='music'?musicVolume:effectsVolume)*100);volume.setAttribute('aria-label',`Volume ${channel==='music'?'da música':'dos efeitos'}`);
  const value=document.createElement('output');value.setAttribute('aria-live','polite');const mute=control('',()=>{const enabled=channel==='music'?musicEnabled:effectsEnabled;updateAudioSettings(channel,!enabled,Number(volume.value)/100);});mute.className='audio-mute';
  volume.oninput=()=>updateAudioSettings(channel,true,Number(volume.value)/100);row.append(label,volume,value,mute);audio.append(row);syncAudioRow(channel);
 }
 paragraph('Preferências salvas por conta neste navegador.',audio).className='muted';
 const connection=document.createElement('section');connection.className='settings-section';sections.append(connection);
 const connectionTitle=document.createElement('h3');connectionTitle.textContent='Conexão';connection.append(connectionTitle);
 paragraph('Teste seguro para enviar ao suporte. Não executa ações nem reenvia uma ação pendente.',connection);
 button('Testar conexão',connectionDiagnostics,connection);
 const profile=document.createElement('section');profile.className='settings-section settings-profile';sections.append(profile);const profileTitle=document.createElement('h3');profileTitle.textContent='Seu perfil';profile.append(profileTitle);
 const player=document.createElement('div');player.className='profile-player';const avatar=document.createElement('img');avatar.className='profile-avatar';avatar.referrerPolicy='no-referrer';avatar.src=avatarSource(own?.avatar?.id as AvatarChoice,own?.avatar?.photoUrl??undefined);avatar.alt=`Avatar de ${own?.name??'jogador'}`;avatar.onerror=()=>{avatar.onerror=null;avatar.src=avatarSource('classic');};const details=document.createElement('div');details.className='profile-details';const playerName=document.createElement('strong');playerName.className='profile-name';playerName.textContent=own?.name??'Jogador';if(own?.vipActive)playerName.append(vipBadge());details.append(playerName);if(!visited)button('Trocar avatar',avatarSettings,details);player.append(avatar,details);profile.append(player);
 if(api)renderPushSettings(sections,avatarUser,api);
 const about=document.createElement('section');about.className='settings-section settings-about';sections.append(about);const aboutTitle=document.createElement('h3');aboutTitle.textContent='Sobre';about.append(aboutTitle);
 const repository=document.createElement('a');repository.className='settings-action repository-link';repository.href='https://github.com/dabb3/colheita-feliz-public';repository.target='_blank';repository.rel='noopener noreferrer';repository.setAttribute('aria-label','Abrir repositório do projeto no GitHub em nova aba');const repositoryName=document.createElement('strong');repositoryName.textContent='Repositório do projeto';const repositoryArrow=document.createElement('span');repositoryArrow.className='repository-external';repositoryArrow.textContent='↗';repository.append(githubIcon(),repositoryName,repositoryArrow);about.append(repository);
 const developers=document.createElement('div');developers.className='developer-links';for(const name of ['dabb3','mrlsouz']){const link=document.createElement('a');link.href=`https://github.com/${name}`;link.append(document.createTextNode(`@${name}`),githubIcon());link.target='_blank';link.rel='noopener noreferrer';developers.append(link);}about.append(developers);
 const logoutButton=button('Sair da conta',logout,modalFooter);logoutButton.className='settings-logout';modalFooter.hidden=false;
}
function connectionDiagnostics(){
 const client=api;if(!client)return;
 dialog('Diagnóstico de conexão');const panel=dialogGeneration,session=sessionGeneration;
 paragraph('O teste é somente leitura e pode levar até 16 segundos. A ação pendente será preservada.');
 const status=paragraph('Preparando teste…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const report=document.createElement('textarea');report.className='connection-report';report.readOnly=true;report.rows=12;report.setAttribute('aria-label','Relatório de diagnóstico para suporte');report.hidden=true;content.append(report);
 let running=false;
 const current=()=>api===client&&sessionGeneration===session&&dialogGeneration===panel&&modal.open;
 const execute=async()=>{
  if(running||!current())return;running=true;run.disabled=true;copy.disabled=true;status.textContent='Testando API e sessão…';
  try{const result=await client.diagnose({browser:navigator.userAgent??'',version:config.buildVersion});if(!current())return;report.value=result.report;report.hidden=false;copy.disabled=false;status.textContent='Teste concluído. Copie o relatório para enviar ao suporte.';}
  catch{if(current())status.textContent='Não foi possível concluir o diagnóstico. Nenhuma ação foi reenviada.';}
  finally{running=false;if(current())run.disabled=false;}
 };
 const run=button('Testar novamente',execute);
 const copy=button('Copiar diagnóstico',async()=>{
  if(!current()||!report.value)return;
  try{if(!navigator.clipboard?.writeText)throw new Error();await navigator.clipboard.writeText(report.value);if(current())status.textContent='Diagnóstico copiado.';}
  catch{if(current()){report.focus();report.select();status.textContent='Cópia automática indisponível. Selecione e copie o relatório acima.';}}
 });copy.disabled=true;void execute();
}
function closeScene(){stopEffects();animalSound?.pause();for(const clip of ambience)clip.pause();sceneResize?.disconnect();sceneResize=undefined;scene?.close();health(null,null);}
function avatarSettings(){
 if(visited)return;avatarChoice=(own?.avatar?.id??'classic') as AvatarChoice;
 dialog('Seu avatar');paragraph('Escolha um dos seis avatares do jogo ou a foto da sua conta Google. Sua escolha fica salva na sua conta.');
 const options=document.createElement('div');options.className='avatar-options';content.append(options);
 for(const {id:choice,label}of [...GAME_AVATARS,{id:'google',label:'Foto do Google'}] as const){
  const pick=button(label,async()=>{if(busy)return;const session=sessionGeneration,panel=dialogGeneration;await action({action:'SET_AVATAR',itemId:choice,...(choice==='google'?{photoUrl:googlePhoto!}:{})});if(own&&session===sessionGeneration&&panel===dialogGeneration&&modal.open)settings();},options);
  pick.setAttribute('aria-pressed',String(avatarChoice===choice));pick.disabled=choice==='google'&&!googlePhoto;
  if(choice!=='google'||googlePhoto){const image=document.createElement('img');image.src=avatarSource(choice,googlePhoto);image.alt='';image.referrerPolicy='no-referrer';pick.prepend(image);}
 }
 if(!googlePhoto)paragraph('A foto do Google não está disponível nesta sessão.');
}
async function logout(){const suppression=suspendPush(api).catch(()=>{});shopQuantities.clear();stopSocialClock();socialSyncedOwner='';socialInFlightAction=undefined;stopCalendar();ownServerClock=undefined;giftContext=undefined;giftReturn=undefined;modal.removeAttribute('closedby');element<HTMLButtonElement>('close-modal').disabled=false;shownBites.clear();pendingUpdateNotes=[];shownUpdateNotes.clear();notesOwner="";sessionGeneration++;navigationGeneration++;busy=false;music?.pause();api=undefined;own=undefined;visited=undefined;closeScene();sessionStorage.removeItem('colheita:local-user');modal.close();element('game').hidden=true;element('welcome').hidden=false;setLoginStep('login');syncPending();stopEvents();await suppression;if(supabase)await supabase.auth.signOut();}
function showConnection(message?:string){element('connection').hidden=!message;element('connection').textContent=message??'';}
function syncPending(){element('pending').hidden=!api?.pending;element<HTMLButtonElement>('retry').disabled=!!api?.busy;paintSocialTools();}
async function retryPending(context?:NonNullable<typeof giftContext>){
 if(!api||busy||!api.pending)return;const client=api,generation=sessionGeneration,panelGeneration=dialogGeneration,pending=client.pending,actionName=(()=>{try{return pending?.body?JSON.parse(pending.body).action:undefined;}catch{return undefined;}})(),recipientId=(()=>{try{return pending?.path==='/v1/gifts'?JSON.parse(pending.body).recipientId:undefined;}catch{return undefined;}})();
 const local=!!context&&giftContext===context&&context.client===client&&context.session===generation&&context.dialog===dialogGeneration&&context.recipientId===recipientId&&modal.open;
 const currentGift=()=>local&&giftContext===context&&context!.client===api&&context!.session===sessionGeneration&&context!.dialog===dialogGeneration&&context!.recipientId===recipientId&&modal.open&&element('modal-title').textContent==='Presentear';
 const currentPanel=()=>generation===sessionGeneration&&api===client&&panelGeneration===dialogGeneration;
 if(local){context!.state.phase='sending';context!.state.canSend=false;modal.setAttribute('closedby','none');element<HTMLButtonElement>('close-modal').disabled=true;context!.paint?.();}
 busy=true;
 try{const reply=await client.retry();if(generation!==sessionGeneration||api!==client)return;
  if(context){if(reply.farm)updateOwnFarm(reply.farm);if(!currentGift())return;if(reply.result?.success)leaveGift(reply.result.message);else{context!.state.phase='ready';context!.state.message=reply.result?.message??'O presente não foi enviado.';}return;}
  if(!currentPanel()){if(reply.farm&&generation===sessionGeneration&&api===client)updateOwnFarm(reply.farm);return;}receive(reply,true,actionName);if(reply.code&&currentPanel()){dialog('Convite confirmado');paragraph(reply.code);}
 }catch(error){if(generation===sessionGeneration&&api===client){if(currentGift()){context!.state.phase=client.pending?.path==='/v1/gifts'?'unknown':'load-error';context!.state.message=error instanceof Error?error.message:'Não foi possível confirmar o presente.';context!.state.canSend=false;context!.paint?.();}else if(!context&&currentPanel())handleError(error);}}
 finally{if(generation===sessionGeneration&&api===client){busy=false;syncPending();if(currentGift()){modal.removeAttribute('closedby');element<HTMLButtonElement>('close-modal').disabled=false;if(context!.state.phase==='ready')context!.reload?.();else context!.paint?.();}else if(!context&&currentPanel()){modal.removeAttribute('closedby');element<HTMLButtonElement>('close-modal').disabled=false;await refresh(true);}}}
}
function closeGiftComposer(){const context=giftContext;if(!context||context.state.phase==='sending'||context.client!==api||context.session!==sessionGeneration||context.dialog!==dialogGeneration||!modal.open)return false;leaveGift(context.client.pending?'O envio continua pendente. Sair não desfaz a tentativa; você pode recuperar o mesmo pedido ao reabrir Presentear nesta fazenda.':undefined);return true;}
/** Gifts start from the visited farm, so leaving the composer closes it and keeps the visit. */
function leaveGift(message?:string){giftContext=undefined;modal.removeAttribute('closedby');modal.close();const gift=element('gift-visit');if(!gift.hidden)gift.focus();if(message)notify(message);}
function giftVisited(){if(!visited||!own||visited.owner===own.owner)return;presentGift({id:visited.owner,name:visited.name,vipActive:visited.vipActive,avatar:visited.avatar});}
/** During a visit the top menu keeps only Minha fazenda, Amigos and Presentear; the social toolbar is separate. */
function syncFarmMenu(){
 const visiting=!!visited;
 for(const id of ['notifications','shop','deposit','missions','achievements','decorations','events','settings','more'])element(id).hidden=visiting;
 element('home').hidden=!visiting;
 const gift=element('gift-visit');gift.hidden=!visiting||visited!.owner===own?.owner;gift.setAttribute('aria-label',visiting?`Presentear ${visited!.name}`:'Presentear amigo');
 setMoreMenuVisiting(visiting);
}
function display(){return visited??own;}
function refreshOpenDialog(){
 if(!modal.open||!refreshDialog)return;
 const hadFocus=content.contains(document.activeElement),key=document.activeElement?.getAttribute('data-focus-key');
 const scrollContainers=()=>[modal,content,...content.querySelectorAll<HTMLElement>('.market-scroll'),...content.querySelectorAll<HTMLElement>('.notification-list')];
 const scroll=scrollContainers().map(node=>({top:node.scrollTop,left:node.scrollLeft}));
 refreshDialog();
 if(hadFocus){
  const target=Array.from(content.querySelectorAll<HTMLButtonElement>('[data-focus-key]')).find(node=>node.getAttribute('data-focus-key')===key&&!node.disabled);
  (target??element('close-modal')).focus({preventScroll:true});
 }
 scrollContainers().forEach((node,index)=>{const position=scroll[index];if(position){node.scrollTop=position.top;node.scrollLeft=position.left;}});
}
function render(){
 if(!own)return;
 const badge=element('notification-badge'),unread=own.unreadNotifications??notificationCount(own.notifications??[]);badge.textContent=String(unread);badge.hidden=unread===0;element('notifications').setAttribute('aria-label',`Notificações, ${unread} não lidas`);
 const moreBadge=element('more-badge');moreBadge.textContent=String(unread);moreBadge.hidden=unread===0;element('more').setAttribute('aria-label',unread?`Mais opções, ${unread} avisos não lidos`:'Mais opções');
 syncMusic();
 element('welcome').hidden=true;element('game').hidden=false;
 const profile=display()!;renderWallet(element('wallet'),profile,visited?.name,avatarSource(profile.avatar?.id as AvatarChoice,profile.avatar?.photoUrl??undefined),visited?undefined:avatarSettings);
 syncFarmMenu();
 const tutorial=element('tutorial');tutorial.hidden=!!visited||!own.tutorial;tutorial.replaceChildren();
 if(own.tutorial){const strong=document.createElement('strong');strong.textContent=own.tutorial.title??'';tutorial.append(strong);paragraph(own.tutorial.hint??'',tutorial);}
 scene?.update(display()!);syncPending();renderTools();refreshOpenDialog();const currentHealthTile=healthTile&&display()?.tiles.find(tile=>tile.column===healthTile!.column&&tile.row===healthTile!.row);health(currentHealthTile??null,healthPoint,'refresh');layoutHud();showUpdateNotes();
}
function renderTools(){
 if(own&&!visited)selectedSeed=seedSelection(catalog.crops,own.seedCounts,selectedSeed);
 const toolbar=element('tools');toolbar.replaceChildren();socialButtons.clear();
 const definitions=visited?[['CURSOR','Inspecionar plantas','cursor-ui'],['STEAL','Furtar colheita','mao-restaurada'],['LOVE','Fertilizante do amor','adubo-amor'],['SPREAD_INSECTS','Lançar inseto','minhoca-nova'],['SPREAD_WEEDS','Lançar erva','erva-nova'],['CLEAN_WEEDS','Tirar ervas do amigo','herbicida-ui'],['CLEAN_INSECTS','Matar insetos do amigo','pesticida-ui']]:toolDefinitions;
 if(!definitions.some(d=>d[0]===tool)){tool=definitions[0][0];trayOpen=false;}
 element('farm').style.cursor='url("/assets/classic/icons/cursor-action.png") 1 1, auto';
 for(const [index,[id,label,icon]] of definitions.entries()){
  const b=button(label,()=>pickTool(id),toolbar);b.classList.add('tool-button');b.setAttribute('data-tool',id);b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(tool===id));b.textContent='';
  const pest=id==='SPREAD_INSECTS'||id==='SPREAD_WEEDS';
  const selectedIcon=id==='FERTILIZE'?`adubo-${selectedFertilizer}`:id==='LOVE'?`adubo-${selectedLoveFertilizer}`:icon,image=document.createElement('img');image.alt='';image.src=pest?`/assets/classic/effects/${icon}.png`:`/assets/classic/icons/${selectedIcon.startsWith('adubo-')?'':'hud/'}${selectedIcon}.png`;b.append(image);
  if(id===tool&&id!=='CURSOR'&&!pest)element('farm').style.cursor=`url("/assets/classic/icons/cursors/${selectedIcon}.png") 16 16, auto`;
  if(isSocialAction(id)){const badge=document.createElement('span');badge.className='social-cooldown';b.setAttribute('data-social-action',id);b.append(badge);socialButtons.set(id,{button:b,badge,label});}
  if(id==='PLANT'){
   const crop=catalog.crops.find(item=>item.id===selectedSeed),seedCount=own?.seedCounts?.[selectedSeed]??0;
   if(crop){const seed=document.createElement('img');seed.className='tool-selected-item';seed.alt='';seed.src=`/assets/${seedArtPath(crop.spriteStem)}`;b.append(seed);const count=document.createElement('span');count.className='tool-count';count.textContent=`x${seedCount}`;b.append(count);b.classList.toggle('empty',seedCount===0);}
  }
  if(id==='FERTILIZE'||id==='LOVE'){const stock=own?.fertilizers?.[id==='LOVE'?selectedLoveFertilizer:selectedFertilizer]??0,count=document.createElement('span');count.className='tool-count';count.textContent=`x${stock}`;b.append(count);b.classList.toggle('empty',stock===0);}
  if(id===tool)element('tool-name').textContent=label;
  if(!visited){const key=document.createElement('span');key.className='tool-key';key.textContent=String(index+1);b.append(key);}
 }
 paintSocialTools();
 renderToolTray();
}
// Friends-only fertilizers keep their own selection so a visit never changes the home Adubar tool.
function stopSocialClock(){window.clearInterval(socialTimer);socialTimer=undefined;}
function invalidateSocialClock(){socialSyncedOwner='';stopSocialClock();paintSocialTools();}
/** Only the social command actually being sent or recovered is labelled Pendente. */
function pendingSocialAction():Parameters<typeof socialCooldown>[0]|undefined{
 const pending=api?.pending;
 if(!pending||typeof pending.path!=='string'||!pending.path.endsWith('/visit-actions'))return undefined;
 try{
  const action:unknown=JSON.parse(pending.body).action;
  return typeof action==='string'&&isSocialAction(action)?action:undefined;
 }catch{return undefined;}
}
function currentSocialState(id:Parameters<typeof socialCooldown>[0]){
 const pending=pendingSocialAction(),ownAttempt=pending===id||socialInFlightAction===id;
 const state=socialCooldown(id,own?.socialCooldowns,socialSyncedOwner===own?.owner&&navigator.onLine?eventNow():Number.NaN,ownAttempt);
 // Other requests prevent new commands but must not claim that all three attempts were spent.
 return !ownAttempt&&(busy||!!api?.pending)
  ? {...state,available:false,label:'Aguarde',message:'Aguarde a conclusão da ação em andamento.',waiting:false}
  : state;
}
function blockSocialAction(id:string){
 if(!visited||!isSocialAction(id))return false;
 const state=currentSocialState(id);if(state.available)return false;
 notify(state.message);return true;
}
function paintSocialTools(){
 let waiting=false;
 for(const [id,{button,badge,label}] of socialButtons){
  if(!isSocialAction(id))continue;
  const state=currentSocialState(id);
  if(badge.textContent!==state.label)badge.textContent=state.label;
  button.setAttribute('aria-disabled',String(!state.available));
  button.setAttribute('aria-label',`${label}. ${state.label}. ${state.message}`);
  button.classList.toggle('social-unavailable',!state.available);
  button.title=`${label}. ${state.message}`;
  if(!state.available&&tool===id&&!busy){tool='CURSOR';trayOpen=false;closeHealth();element('farm').style.cursor='url("/assets/classic/icons/cursor-action.png") 1 1, auto';}
  waiting ||= state.waiting;
 }
 if(visited){for(const button of element('tools').children)button.setAttribute('aria-pressed',String(button.getAttribute('data-tool')===tool));if(tool==='CURSOR')element('tool-name').textContent='Inspecionar plantas';}
 if(visited&&own&&!document.hidden&&waiting){if(socialTimer===undefined)socialTimer=window.setInterval(paintSocialTools,1000);}
 else stopSocialClock();
}
function toolFertilizer(){return tool==='LOVE'?selectedLoveFertilizer:selectedFertilizer;}
function pickTool(id:string){if(blockSocialAction(id))return;const previous=tool;trayOpen=toolbarTrayToggle(previous,id,trayOpen);tool=id;renderTools();if(healthTile&&(id!=='CURSOR'||element('plant-health').dataset.layout==='flow'))closeHealth();else if(healthTile&&healthPoint)renderHealth(healthTile,healthPoint,true);if(id==='SPREAD_INSECTS'||id==='SPREAD_WEEDS')notify('Escolha uma planta de um amigo, em crescimento e já regada. Se a tentativa for bloqueada, ela consome o limite de 3h.');if(id==='CLEAN_WEEDS'||id==='CLEAN_INSECTS')notify('Escolha uma planta do amigo com ervas ou insetos. Limpeza elegível dá 2 XP, até 20 XP de ajuda por dia; limpar a própria praga não dá recompensa.');}
function renderToolTray(){
 const tray=element('tool-tray');tray.replaceChildren();const seeds=tool==='PLANT',fertilizers=tool==='FERTILIZE'||tool==='LOVE';
 tray.hidden=!trayOpen||(!seeds&&!fertilizers);if(tray.hidden)return;
 const title=document.createElement('strong');title.className='tray-title';title.textContent=seeds?'Sementes':tool==='LOVE'?'Fertilizante do amor':'Fertilizantes';tray.append(title);
 const grid=document.createElement('div');grid.className='tray-items';tray.append(grid);
 if(seeds){
  const owned=ownedSeeds(catalog.crops,own?.seedCounts);
  if(!owned.length){grid.append(text('p',EMPTY_SEED_BAG,'tray-empty'));const open=button('Abrir Loja',()=>{trayOpen=false;renderTools();shop('crops');},grid,'tray-open-shop');open.className='tray-empty-shop';}
  for(const crop of owned){const unlocked=(own?.level??0)>=crop.requiredLevel,count=own?.seedCounts?.[crop.id]??0,item=button('',()=>{
   if(!unlocked){notify(`${crop.name} libera no nível ${crop.requiredLevel}.`);return;}
   selectedSeed=crop.id;trayOpen=false;renderTools();notify(`Semente selecionada: ${crop.name}.`);
  },grid);item.className='tray-item';item.setAttribute('aria-pressed',String(selectedSeed===crop.id));item.setAttribute('aria-label',`${crop.name}, ${unlocked?`${count} sementes`:`libera no nível ${crop.requiredLevel}`}`);if(!unlocked)item.classList.add('locked');
   const image=document.createElement('img');image.alt='';image.src=`/assets/${seedArtPath(crop.spriteStem)}`;item.append(image);const badge=document.createElement('span');badge.textContent=unlocked?`x${count}`:`Nv ${crop.requiredLevel}`;item.append(badge);
   item.onmouseenter=()=>{const caption=document.getElementById('tool-tray-caption');if(caption)caption.textContent=unlocked?`${crop.name} · ${count} sementes`:`${crop.name} · libera no nível ${crop.requiredLevel}`;};
   item.onmouseleave=()=>{const caption=document.getElementById('tool-tray-caption');if(caption)caption.textContent=selected?`${selected} · ${detail}`:'';};
  }
 }else{
  for(const fertilizer of catalog.fertilizers.filter(item=>tool==='LOVE'?item.friendsOnly:!item.friendsOnly)){
   const count=own?.fertilizers?.[fertilizer.id]??0,item=button('',()=>{if(tool==='LOVE')selectedLoveFertilizer=fertilizer.id;else selectedFertilizer=fertilizer.id;trayOpen=false;renderTools();notify(`Fertilizante selecionado: ${fertilizer.name}.`);},grid);
   item.className='tray-item';item.setAttribute('aria-pressed',String(toolFertilizer()===fertilizer.id));item.setAttribute('aria-label',`${fertilizer.name}, ${count} no estoque`);
   const image=document.createElement('img');image.alt='';image.src=`/assets/classic/icons/adubo-${fertilizer.id}.png`;item.append(image);const badge=document.createElement('span');badge.textContent=`x${count}`;item.append(badge);
   item.onmouseenter=()=>{const caption=document.getElementById('tool-tray-caption');if(caption)caption.textContent=`${fertilizer.name} · reduz ${formatToolDuration(fertilizer.reductionSeconds)}${fertilizer.friendsOnly?' · plantação de amigos':` · ${count} no estoque`}`;};
   item.onmouseleave=()=>{const caption=document.getElementById('tool-tray-caption');if(caption)caption.textContent=selected?`${selected} · ${detail}`:'';};
  }
 }
 const selected=seeds?ownedSeeds(catalog.crops,own?.seedCounts).find(item=>item.id===selectedSeed)?.name:catalog.fertilizers.find(item=>item.id===toolFertilizer())?.name;
 const count=seeds?own?.seedCounts?.[selectedSeed]??0:own?.fertilizers?.[toolFertilizer()]??0,selectedFertilizerType=catalog.fertilizers.find(item=>item.id===toolFertilizer());
 const detail=seeds?`${count} sementes`:selectedFertilizerType?.friendsOnly?'plantação de amigos':`reduz ${formatToolDuration(selectedFertilizerType?.reductionSeconds??0)} · ${count} no estoque`;
 const caption=document.createElement('span');caption.id='tool-tray-caption';caption.className='tray-caption';caption.textContent=selected?`${selected} · ${detail}`:'';tray.append(caption);
}
let refreshing:{client:ApiClient;generation:number;promise:Promise<void>;again:boolean}|undefined;
function refresh(required=false):Promise<void>{
 if(!api||busy)return Promise.resolve();const client=api,generation=sessionGeneration,navigation=navigationGeneration;
 if(refreshing?.client===client&&refreshing.generation===generation){if(required)refreshing.again=true;return refreshing.promise;}
 const current={client,generation,promise:Promise.resolve(),again:false};refreshing=current;
 current.promise=(async()=>{
  try{
   const farm=await client.get<Farm>('/v1/me/farm');if(generation!==sessionGeneration||api!==client)return;updateOwnFarm(farm);
   if(visited&&navigation===navigationGeneration){const target=visited.owner;const incoming=await client.get<Farm>(`/v1/farms/${target}/visit`);if(generation!==sessionGeneration||api!==client||navigation!==navigationGeneration||visited?.owner!==target)return;visited=acceptFarm(visited,incoming);}
   showConnection();render();void client.prepareRequestId().catch(()=>{});
  }catch(error){if(generation===sessionGeneration&&api===client)handleError(error);}
  finally{if(refreshing===current){
   refreshing=undefined;
   // A mutation can invalidate a GET already in flight; its recovery needs a later snapshot.
   if(current.again&&generation===sessionGeneration&&api===client)await refresh();
  }}
 })();
 return current.promise;
}

function loginRewardPending(client:ApiClient){try{return client.pending?.path==='/v1/me/actions'&&JSON.parse(client.pending.body).action==='CLAIM_LOGIN_REWARD';}catch{return false;}}
function calendarCurrent(context:NonNullable<typeof calendarContext>){return calendarContext===context&&api===context.client&&sessionGeneration===context.session&&dialogGeneration===context.dialog&&modal.open&&element('modal-title').textContent==='Eventos';}
function calendarClock(context:NonNullable<typeof calendarContext>){const clock=ownServerClock?.owner===own?.owner?ownServerClock:undefined;context.anchorServer=clock?.server??Number.NaN;context.anchorClient=clock?.client??performance.now();context.resetAt=own?.loginRewards?.nextResetAt??'';context.checkedResetAt=undefined;}
function loginCountdown(context:NonNullable<typeof calendarContext>){
 const target=Date.parse(context.resetAt),now=context.anchorServer+(performance.now()-context.anchorClient);
 if(!Number.isFinite(target)||!Number.isFinite(now))return 'indisponível';
 const seconds=Math.ceil(Math.max(0,target-now)/1000),hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;
 return `${hours} h ${String(minutes).padStart(2,'0')} min ${String(rest).padStart(2,'0')} s`;
}
function calendarPaint(context:NonNullable<typeof calendarContext>){
 if(!calendarCurrent(context)||!own)return;
 const latestClock=ownServerClock?.owner===own.owner?ownServerClock:undefined,resetAt=own.loginRewards?.nextResetAt??'';
 if(latestClock&&latestClock.client>=context.anchorClient){context.anchorServer=latestClock.server;context.anchorClient=latestClock.client;}
 if(context.resetAt!==resetAt){context.resetAt=resetAt;context.checkedResetAt=undefined;}
 const rewardPending=loginRewardPending(context.client);
 renderLoginRewards(context.root,own.loginRewards,catalog,{phase:context.phase,pending:!!context.client.pending,recoverable:rewardPending,busy:busy||context.client.busy,refreshing:!!context.refreshing,online:navigator.onLine,countdown:loginCountdown(context),message:context.message},{claim:()=>void submitLoginReward(context,false),retry:()=>void submitLoginReward(context,true),refresh:()=>void refreshCalendarAtBoundary(context)});
}
async function refreshCalendarAtBoundary(context:NonNullable<typeof calendarContext>,preserveMessage?:string){
 if(!calendarCurrent(context)||context.refreshing||!navigator.onLine)return;
 context.refreshing=true;context.message=preserveMessage;context.phase=loginRewardPending(context.client)?'unknown':'ready';calendarPaint(context);
 const client=context.client,generation=context.session,resetAt=context.resetAt;
 try{
  const farm=await client.get<Farm>('/v1/me/farm');if(generation!==sessionGeneration||api!==client||farm.owner!==own?.owner)return;
  const target=calendarTarget(context);
  if(!target){own=acceptFarm(own,farm);return;}
  updateOwnFarm(farm);calendarClock(target);if(target===context)context.message=preserveMessage;calendarPaint(target);
 }catch(error){if(calendarCurrent(context)){const message=(error as {message?:unknown})?.message;context.message=preserveMessage?`${preserveMessage} Não foi possível atualizar o calendário: ${typeof message==='string'?message:'erro de conexão'}`:typeof message==='string'?`Não foi possível atualizar o calendário: ${message}`:'Não foi possível atualizar o calendário.';context.phase='error';calendarPaint(context);}}
 finally{if(calendarCurrent(context)){context.refreshing=false;if(context.resetAt===resetAt)context.checkedResetAt=resetAt;calendarPaint(context);}else{const target=calendarTarget(context);if(target)calendarPaint(target);}}
}
function tickLoginCalendar(context:NonNullable<typeof calendarContext>){
 if(!calendarCurrent(context))return;
 const countdown=context.root.querySelector<HTMLElement>('.login-rewards-countdown'),target=Date.parse(context.resetAt),now=context.anchorServer+(performance.now()-context.anchorClient);
 if(countdown)countdown.textContent=Number.isFinite(target)&&Number.isFinite(now)&&now>=target?'Aguardando confirmação do servidor…':`Próximo resgate em ${loginCountdown(context)}.`;
 if(Number.isFinite(target)&&Number.isFinite(now)&&now>=target&&context.checkedResetAt!==context.resetAt){context.checkedResetAt=context.resetAt;void refreshCalendarAtBoundary(context);}
}
/** A claim or refresh answers the calendar that started it or, after leaving and reopening the tab, the calendar now on screen. */
function calendarTarget(context:NonNullable<typeof calendarContext>){
 if(calendarCurrent(context))return context;
 const active=calendarContext;return active&&active.client===context.client&&active.session===context.session&&calendarCurrent(active)?active:undefined;
}
async function submitLoginReward(context:NonNullable<typeof calendarContext>,retry:boolean){
 if(!calendarCurrent(context)||!api||!own||busy||context.client.busy||context.refreshing||!navigator.onLine)return;
 const pending=!!context.client.pending;
 if(retry?!loginRewardPending(context.client):pending||context.phase!=='ready'||!own.loginRewards?.available)return;
 const client=context.client,generation=context.session,fields:CommandFields={action:'CLAIM_LOGIN_REWARD',expectedRevision:own.revision};
 busy=true;context.phase='sending';context.message=undefined;calendarPaint(context);
 try{
  const reply=retry?await client.retry():await client.mutate('/v1/me/actions',fields);
  if(generation!==sessionGeneration||api!==client)return;
  const target=calendarTarget(context);
  if(reply.farm){if(target)updateOwnFarm(reply.farm);else own=acceptFarm(own,reply.farm);}
  if(!target)return;
  if(reply.result?.success){target.phase='ready';target.message=reply.result.message||'Recompensa resgatada.';if(own)calendarClock(target);render();}
  else{target.phase='error';target.message=reply.result?.message??'O servidor não confirmou a recompensa.';calendarPaint(target);}
 }catch(error){
  if(generation!==sessionGeneration||api!==client)return;
  const target=calendarTarget(context);
  if(target){const message=(error as {message?:unknown})?.message;target.phase=loginRewardPending(client)?'unknown':'error';target.message=typeof message==='string'?message:'Não foi possível confirmar o resgate.';calendarPaint(target);if(error instanceof ApiError&&[409,410].includes(error.status)&&!client.pending)await refreshCalendarAtBoundary(target,target.message);}
 }finally{
  if(generation===sessionGeneration&&api===client){busy=false;const target=calendarTarget(context);if(target)calendarPaint(target);syncPending();}
 }
}
/** The daily calendar is a permanent event, so it opens as a tab of Eventos. */
function loginCalendar(){events('calendar');}
function calendarTab(root:HTMLElement){
 const client=api;if(!own||!client)return;
 if(!own.loginRewards){root.className='events-panel';paragraph('Calendário Diário indisponível no momento.',root);return;}
 const context:NonNullable<typeof calendarContext>={root,client,session:sessionGeneration,dialog:dialogGeneration,phase:loginRewardPending(client)?'unknown':'ready',anchorServer:Number.NaN,anchorClient:performance.now(),resetAt:own.loginRewards.nextResetAt};calendarContext=context;calendarClock(context);
 refreshDialog=()=>calendarPaint(context);calendarPaint(context);calendarTimer=window.setInterval(()=>tickLoginCalendar(context),1000);if(!Number.isFinite(context.anchorServer))void refreshCalendarAtBoundary(context);
}
function handleError(error:unknown){
 const message=error instanceof Error?error.message:'Falha de conexão.';
 if(error instanceof ApiError){notify(message);if(error.status===409||error.status===410)void refresh();}
 else{invalidateSocialClock();showConnection('Conexão interrompida. Aguarde o servidor e tente novamente.');notify(message);}
 syncPending();
}
function updateOwnFarm(farm:Farm){
 const previous=own;
 own=acceptFarm(own,farm);
 if(own===farm){
  const timers=mergeSocialCooldowns(previous?.owner===farm.owner?previous.socialCooldowns:undefined,farm.socialCooldowns);
  if(timers!==farm.socialCooldowns)own={...farm,socialCooldowns:timers};
  const server=Date.parse(farm.serverTime??'');
  ownServerClock=Number.isFinite(server)?{owner:farm.owner,server,client:performance.now()}:undefined;
  socialSyncedOwner=Number.isFinite(server)&&!!farm.socialCooldowns?farm.owner:'';
  collectUpdateNotes(farm);
 }
 collectAwayReport(farm);
 if(previous&&own!==previous&&own.tiles.some(tile=>tile.state==='READY'&&previous.tiles.some(old=>
  old.column===tile.column&&old.row===tile.row&&old.cropId===tile.cropId&&old.season===tile.season&&old.state==='GROWING'
 )))playEffect('planta-pronta-para-colher');
 paintSocialTools();
}
function receive(reply:Reply,announce=true,actionName?:string){
 if(reply.farm)updateOwnFarm(reply.farm);
 if(reply.visitedFarm&&visited?.owner===reply.visitedFarm.owner)visited=acceptFarm(visited,reply.visitedFarm);
 render();
 const bitten=showBite(reply,actionName);
 if(reply.result&&announce&&!bitten)notify(reply.result.message);
 return bitten;
}
async function action(fields:CommandFields,path='/v1/me/actions'):Promise<void>{await runAction(fields,path);}
/** Same as action(), but hands the reply to callers that show the result in place. */
async function runAction(fields:CommandFields,path='/v1/me/actions'):Promise<Reply|undefined>{
 if(!api||!own||busy)return;
 if(path.endsWith('/visit-actions')&&blockSocialAction(String(fields.action)))return;
 if(!navigator.onLine){notify('Sem conexão. Reconecte antes de agir.');return;}
 const requested=String(fields.action);
 socialInFlightAction=path.endsWith('/visit-actions')&&isSocialAction(requested)?requested:undefined;
 busy=true;paintSocialTools();let stale=false;const client=api,generation=sessionGeneration,previousFarm=own,animalReady=fields.action==='TEND_ANIMAL'&&own.animals.some(animal=>animal.id===fields.itemId&&animal.status==='READY');
 try{const reply=await client.mutate(path,{...fields,expectedRevision:path==='/v1/me/actions'?own.revision:visited!.revision});if(generation===sessionGeneration){if(reply.result?.success&&reply.farm){await fadeSoldDepositRows(fields,reply.farm);if(generation!==sessionGeneration)return;}const bitten=receive(reply,false,String(fields.action));if(reply.result?.success&&own){const reward=actionRewardModel(previousFarm,own),selling=String(fields.action).startsWith('SELL_');if(selling){notifySale(reward.coins,reward.greens);if(reward.coins>0)animateGoldBalance(Number(previousFarm.coins??0),Number(own.coins??0));}else notifyAction(reply.result.message,String(fields.action),typeof fields.itemId==='string'?fields.itemId:undefined,reward);const cue=reward.leveledUp?'levelup':soundForAction(String(fields.action),animalReady);if(cue)playEffect(cue);}else if(reply.result){playEffect('acao-bloqueada');if(!bitten)notify(reply.result.message);}}return reply;}
 catch(error){stale=error instanceof ApiError&&[409,410].includes(error.status);if(generation===sessionGeneration){if(stale)invalidateSocialClock();handleError(error);}}finally{if(generation===sessionGeneration){socialInFlightAction=undefined;busy=false;syncPending();if(stale)void refresh(true);else void client.prepareRequestId().catch(()=>{});}}
}
let animalSound:HTMLAudioElement|undefined;
function playAnimalSound(id:string){
 if(!effectsEnabled||tool!=='CURSOR'||modal.open||document.hidden||periodAt(new Date())==='night')return;
 animalSound?.pause();
 animalSound=new Audio(animalSoundPath(id));
 animalSound.volume=effectsVolume;
 void animalSound.play().catch(()=>{});
}
const activeEffects=new Set<HTMLAudioElement>();
function stopEffects(){
 for(const audio of activeEffects)audio.pause();
 activeEffects.clear();
}
function playEffect(file:string){
 if(!effectsEnabled||document.hidden)return;
 const audio=new Audio('/assets/sounds/'+file+'.wav');
 const release=()=>activeEffects.delete(audio);
 audio.addEventListener('ended',release,{once:true});
 audio.addEventListener('error',release,{once:true});
 audio.volume=effectsVolume;
 activeEffects.add(audio);
 void audio.play().catch(release);
}
function confirmPlot(tile:Tile){
 if(!own||busy)return;
 dialog('Comprar terra');const generation=dialogGeneration,session=sessionGeneration;
 const currency=tile.currency==='GREEN'?'verdes':'ouro',balance=tile.currency==='GREEN'?own.greenCoins:own.coins;
 paragraph(`Terra ${tile.column+1}, ${tile.row+1} · Nível necessário: ${tile.requiredLevel??'—'}`);
 paragraph(`Preço: ${tile.price??'—'} ${currency} · Saldo: ${balance??'0'} ${currency}`);
 if(!tile.purchasable)paragraph('Esta terra ainda não está disponível. Compre a próxima terra na ordem de expansão.');
 button('Cancelar',()=>modal.close());let submitted=false;
 const confirm=button('Confirmar compra',async()=>{if(submitted||busy||!modal.open||generation!==dialogGeneration||session!==sessionGeneration)return;submitted=true;confirm.disabled=true;modal.close();await action({action:'BUY_PLOT',column:tile.column,row:tile.row});});
 confirm.disabled=!tile.purchasable||tile.price===undefined||tile.requiredLevel===undefined||(own.level??0)<tile.requiredLevel;
}
async function tileAction(tile:Tile){
 if(blockSocialAction(tool))return;
 if(tool==='CURSOR'&&tile.cropId){health(tile,tileCenter(tile.column,tile.row),'tap');return;}
 if(visited&&tool==='CURSOR')return;
 if(visited&&(tool==='CLEAN_WEEDS'||tool==='CLEAN_INSECTS')&&!visitCleanAvailable(tool,tile)){notify(tool==='CLEAN_WEEDS'?'Esta planta não tem ervas daninhas.':'Esta planta não tem insetos.');return;}
 if(visited){await action(tileCommand(tool,tile,selectedSeed,toolFertilizer(),true),`/v1/farms/${visited.owner}/visit-actions`);return;}
 if(!tile.unlocked){confirmPlot(tile);return;}
 if(tool==='CURSOR')return;
 if(tool==='PLANT'&&tile.state==='PLOWED'&&!ownedSeeds(catalog.crops,own?.seedCounts).length){notify(EMPTY_SEED_BAG);return;}
 await action(tileCommand(tool,tile,selectedSeed,selectedFertilizer));
}
let healthKey='',healthDataKey='',healthOpenTimer:number|undefined,healthClockTimer:number|undefined,healthPinned=false,healthTapPinned=false,healthAnchorAt=0,healthBaseRemaining=0,healthBaseNominal=0;
function clearHealthTimers(){window.clearTimeout(healthOpenTimer);window.clearTimeout(healthClockTimer);healthOpenTimer=undefined;healthClockTimer=undefined;}
function closeHealth(){element('game').classList.remove('inspection-flow');clearHealthTimers();healthPinned=false;healthTapPinned=false;healthTile=null;healthPoint=null;animalTooltipId='';animalTooltipPoint=null;healthKey='';healthDataKey='';const panel=element('plant-health');panel.className='crop-tooltip';panel.hidden=true;}
function health(tile:Tile|null,point:{x:number;y:number}|null,pointerType='mouse'){
 if(tool!=='CURSOR'&&(tile?.cropId||healthTile)){closeHealth();return;}
 if(healthPinned&&!['tap','resize','refresh'].includes(pointerType))return;
 const panel=element('plant-health');
 if(pointerType==='touch')return;
 if(tile?.cropId&&animalTooltipId)closeHealth();
 if(!tile?.cropId||!point){if(animalTooltipId){if(['resize','refresh'].includes(pointerType)&&animalTooltipPoint)animalTooltip(animalTooltipId,animalTooltipPoint);return;}if(!healthPinned||pointerType==='refresh')closeHealth();return;}
 if(modal.open){closeHealth();return;}
 const sameTile=healthTile?.column===tile.column&&healthTile?.row===tile.row;
 healthTile=tile;healthPoint=point;
 if(panel.hidden&&pointerType!=='tap'){
  if(sameTile&&healthOpenTimer!==undefined)return;
  window.clearTimeout(healthOpenTimer);healthOpenTimer=window.setTimeout(()=>{healthOpenTimer=undefined;if(healthTile?.column===tile.column&&healthTile?.row===tile.row&&healthPoint)renderHealth(healthTile,healthPoint);},150);return;
 }
 if(pointerType==='tap'){healthTapPinned=true;healthPinned=true;}
 renderHealth(tile,point);
}
function renderHealth(tile:Tile,point:{x:number;y:number},force=false){
 if(tool!=='CURSOR'){closeHealth();return;}
 const panel=element('plant-health'),game=element('game'),farm=display(),crop=catalog.crops.find(item=>item.id===tile.cropId);if(!crop||!farm)return;panel.className='crop-tooltip';
 const dataKey=JSON.stringify([tile.cropId,tile.state,tile.stage,tile.season,tile.seasons,tile.remainingSeconds,tile.nominalRemainingSeconds,tile.watered,tile.dry,tile.paused,tile.weeds,tile.insects,tile.fertilized,tile.protected,farm.serverTime,(visited?own?.vipActive:farm.vipActive)]);
 const key=JSON.stringify([dataKey,tool]);
 if(!force&&key===healthKey){positionHealth(panel,game,point);return;}
 if(dataKey!==healthDataKey){healthDataKey=dataKey;healthAnchorAt=Date.now();healthBaseRemaining=tile.remainingSeconds;healthBaseNominal=tile.nominalRemainingSeconds;}
 healthKey=key;healthTile=tile;healthPoint=point;panel.hidden=false;panel.replaceChildren();
 const remaining=healthRemaining(tile),ready=tile.state==='READY'||tile.state==='GROWING'&&remaining<=0,dead=tile.state==='DEAD',paused=tile.paused;
 const heading=document.createElement('div');heading.className='crop-tooltip-head';const icon=document.createElement('img');icon.className='crop-tooltip-icon';icon.src=`/assets/${seedArtPath(crop.spriteStem)}`;icon.alt='';const name=document.createElement('strong');name.textContent=crop.name;heading.append(icon,name);
 if(!visited&&eventBoosted(own?.sundayHarvestEvent,crop.id,eventNow()))heading.append(text('span','2× XP','event-badge'));
 if(crop.vipOnly){const vip=document.createElement('span');vip.className='crop-vip-badge';vip.textContent='VIP';heading.append(vip);}
 const state=document.createElement('span');state.className=`crop-state-badge${ready?' is-ready':dead?' is-dead':paused||tile.dry?' is-problem':''}`;state.textContent=dead?'Morta':ready?'Pronta':paused?'Parada':tile.dry?'Seca':'Saudável';heading.append(state);panel.append(heading);
 const growth=document.createElement('section');growth.className='crop-growth';const caption=document.createElement('div');caption.className='crop-progress-caption';caption.append(document.createElement('span'));caption.firstElementChild!.textContent='CRESCIMENTO';const value=document.createElement('strong');value.className='crop-growth-value';caption.append(value);const track=document.createElement('div');track.className='crop-growth-track';track.setAttribute('role','progressbar');track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.setAttribute('aria-label','Progresso de crescimento');const fill=document.createElement('span');fill.className='crop-growth-fill';track.append(fill);const estimate=document.createElement('p');estimate.className='crop-growth-estimate';const nominal=document.createElement('p');nominal.className='crop-growth-nominal';const condition=document.createElement('p');condition.className='crop-growth-condition';growth.append(caption,track,nominal,condition,estimate);panel.append(growth);
 const season=document.createElement('section');season.className='crop-season';const seasonLabel=document.createElement('p');seasonLabel.className='crop-season-label';seasonLabel.textContent=`Temporada ${tile.season} de ${tile.seasons}`;seasonLabel.setAttribute('aria-label',seasonLabel.textContent);const segments=document.createElement('div');segments.className='crop-season-track';segments.setAttribute('role','img');segments.setAttribute('aria-label',seasonLabel.textContent);for(let index=0;index<tile.seasons;index++){const segment=document.createElement('span');if(index<tile.season)segment.className='is-filled';segment.setAttribute('aria-hidden','true');segments.append(segment);}season.append(seasonLabel,segments);panel.append(season);
 const chips=document.createElement('div');chips.className='crop-status-chips';if(!dead){if(tile.weeds)addChip(chips,'Ervas','/assets/classic/icons/hud/herbicida-ui.png','problem');if(tile.insects>0)addChip(chips,tile.insects===1?'Inseto':`${tile.insects} insetos`,'/assets/classic/icons/hud/pesticida-ui.png','problem');if(tile.dry&&tile.state!=='READY')addChip(chips,'Seca','/assets/classic/icons/hud/regador-ui.png','problem');if(tile.fertilized)addChip(chips,'Adubada','/assets/classic/icons/adubo-comum.png','benefit');if(farm.own&&tile.protected)addChip(chips,'Protegida',PROTECTED_ICON,'benefit');}if(chips.childElementCount)panel.append(chips);
 const action=healthAction(tile,ready,dead);if(action){const hint=document.createElement('div');hint.className='crop-action-hint';const toolIcon=document.createElement('img');toolIcon.src=action.icon;toolIcon.alt='';const verb=document.createElement('span');verb.textContent=action.label;hint.append(toolIcon,verb);if(action.key){const keycap=document.createElement('kbd');keycap.textContent=action.key;hint.append(keycap);}panel.append(hint);}
 updateHealthDisplay(tile,remaining,ready,dead);positionHealth(panel,game,point);scheduleHealthClock();
}
function healthRemaining(tile:Tile){const elapsed=(Date.now()-healthAnchorAt)/1000;return cropRemainingAfter(tile,healthBaseRemaining,elapsed);}
function healthProgress(tile:Tile){if(tile.state==='READY')return 1;if(tile.state==='DEAD')return 0;const crop=catalog.crops.find(item=>item.id===tile.cropId),duration=crop?(tile.season===1?crop.growthSeconds:crop.regrowthSeconds):0;if(tile.state==='GROWING'&&healthRemaining(tile)<=0)return 1;if(duration<=0)return 0;const elapsed=(Date.now()-healthAnchorAt)/1000,nominalRemaining=cropNominalRemainingAfter(tile,healthBaseNominal,elapsed);return Math.max(0,Math.min(1,1-nominalRemaining/duration));}
function updateHealthDisplay(tile:Tile,remaining=healthRemaining(tile),ready=tile.state==='READY'||tile.state==='GROWING'&&remaining<=0,dead=tile.state==='DEAD'){
 const panel=element('plant-health'),progress=healthProgress(tile),value=panel.querySelector<HTMLElement>('.crop-growth-value'),track=panel.querySelector<HTMLElement>('.crop-growth-track'),fill=panel.querySelector<HTMLElement>('.crop-growth-fill'),estimate=panel.querySelector<HTMLElement>('.crop-growth-estimate'),badge=panel.querySelector<HTMLElement>('.crop-state-badge'),nominal=panel.querySelector<HTMLElement>('.crop-growth-nominal'),condition=panel.querySelector<HTMLElement>('.crop-growth-condition');
 if(!value||!track||!fill||!estimate||!badge||!nominal||!condition)return;
 const unwatered=tile.state==='GROWING'&&!tile.watered;
 value.textContent=dead?'Planta morta':ready?'Pronta para colher':tile.paused?'Crescimento pausado':unwatered?'Regue para começar':formatRemaining(remaining);
 track.setAttribute('aria-valuenow',String(Math.round(progress*100)));fill.style.width=progress*100+'%';track.classList.toggle('is-ready',ready);track.classList.toggle('is-dead',dead);
 const elapsed=(Date.now()-healthAnchorAt)/1000;
 const nominalRemaining=cropNominalRemainingAfter(tile,healthBaseNominal,elapsed),serverAt=Date.parse(display()?.serverTime??'');
 const timing=cropTimingText({...tile,state:ready?'READY':tile.state,remainingSeconds:remaining,nominalRemainingSeconds:nominalRemaining},serverAt+tile.remainingSeconds*1000,serverAt+(elapsed+nominalRemaining)*1000);
 nominal.textContent=timing.nominal;nominal.hidden=!timing.nominal;condition.textContent=timing.condition;condition.hidden=!timing.condition;estimate.textContent=timing.estimate;estimate.hidden=!timing.estimate;
 badge.textContent=dead?'Morta':ready?'Pronta':tile.paused?'Parada':tile.dry?'Seca':'Saudável';badge.classList.toggle('is-ready',ready);badge.classList.toggle('is-dead',dead);badge.classList.toggle('is-problem',!ready&&!dead&&(tile.paused||tile.dry));
}
function formatRemaining(seconds:number){const total=Math.max(0,Math.ceil(seconds));if(total<60)return `${total}s`;const minutes=Math.ceil(total/60),hours=Math.floor(minutes/60),days=Math.floor(hours/24);if(days)return `${days}d ${hours%24}h`;return hours?`${hours}h ${minutes%60}min`:`${minutes}min`;}
function addChip(parent:HTMLElement,label:string,iconPath:string,kind:'problem'|'benefit'){const chip=document.createElement('span');chip.className=`crop-status-chip is-${kind}`;const icon=document.createElement('img');icon.src=iconPath;icon.alt='';chip.append(icon,document.createTextNode(label));parent.append(chip);}
function healthAction(tile:Tile,ready:boolean,dead:boolean){if(visited){if(isSocialAction(tool)&&!currentSocialState(tool).available)return undefined;if(tool==='CURSOR')return undefined;if(tool==='CLEAN_WEEDS'||tool==='CLEAN_INSECTS'){if(dead||!visitCleanAvailable(tool,tile))return undefined;return tool==='CLEAN_WEEDS'?{label:'Tirar ervas do amigo',icon:'/assets/classic/icons/hud/herbicida-ui.png'}:{label:'Matar insetos do amigo',icon:'/assets/classic/icons/hud/pesticida-ui.png'};}if(tool==='SPREAD_INSECTS'||tool==='SPREAD_WEEDS'){if(ready||dead||!tile.watered||(tool==='SPREAD_INSECTS'?tile.insects>0:tile.weeds))return undefined;return tool==='SPREAD_INSECTS'?{label:'Lançar inseto nesta planta · 1/3h',icon:'/assets/classic/effects/minhoca-nova.png'}:{label:'Lançar erva nesta planta · 1/3h',icon:'/assets/classic/effects/erva-nova.png'};}return ready?{label:'Furtar colheita',icon:'/assets/classic/icons/hud/mao-restaurada.png'}:undefined;}if(dead)return{label:'Remover com a pá',icon:'/assets/classic/icons/hud/pa-ui.png',key:'2'};if(tile.weeds)return{label:'Tirar ervas',icon:'/assets/classic/icons/hud/herbicida-ui.png',key:'5'};if(tile.insects>0)return{label:'Matar insetos',icon:'/assets/classic/icons/hud/pesticida-ui.png',key:'6'};if(tile.dry&&tile.state==='GROWING')return{label:'Regar',icon:'/assets/classic/icons/hud/regador-ui.png',key:'4'};if(ready)return{label:'Colher com a luvinha',icon:'/assets/classic/icons/hud/mao-restaurada.png',key:'7'};return undefined;}
function positionHealth(panel:HTMLElement,game:HTMLElement,point:{x:number;y:number}){
 healthPinned=healthTapPinned;
 const animal=panel.className.includes('animal-tooltip'),fixed=!animal&&window.matchMedia('(max-width:1100px)').matches;
 const scrollLeft=window.scrollX||0,scrollTop=window.scrollY||0;
 // Measure the normal scene before deciding whether inspection needs its own flow row.
 panel.style.position=fixed?'fixed':'absolute';
 game.classList.remove('inspection-flow');
 const bounds=game.getBoundingClientRect(),canvas=element('farm').getBoundingClientRect();
 const viewport=window.visualViewport,viewportLeft=viewport?.offsetLeft??0,viewportTop=viewport?.offsetTop??0;
 const viewportWidth=viewport?.width||window.innerWidth||bounds.width,viewportHeight=viewport?.height||window.innerHeight||bounds.height,margin=12;
 const wide=fixed&&window.matchMedia('(orientation:landscape) and (max-height:650px)').matches;
 const visibleLeft=Math.max(bounds.left,viewportLeft)+margin,visibleRight=Math.min(bounds.left+bounds.width,viewportLeft+viewportWidth)-margin;
 const visibleTop=Math.max(bounds.top,viewportTop)+margin;
 let bottom=Math.min(bounds.top+bounds.height,viewportTop+viewportHeight);
 for(const id of ['tools-bar','tool-tray']){const control=element(id),rect=control.getBoundingClientRect();if(!control.hidden&&rect.top>visibleTop-margin)bottom=Math.min(bottom,rect.top);}
 const header=element('farm-header').getBoundingClientRect(),headerBottom=Math.max(visibleTop,header.top+header.height+margin);
 const width=Math.max(0,Math.min(wide?viewportWidth-24:fixed?420:360,visibleRight-visibleLeft));
 panel.style.position=fixed?'fixed':'absolute';panel.dataset.layout=fixed?'fixed':'anchored';panel.style.width=width+'px';
 panel.style.maxHeight=animal?Math.max(0,bottom-margin-headerBottom)+'px':'none';
 const height=panel.getBoundingClientRect().height;
 if(fixed){
  panel.dataset.placement='fixed';
  if(height>bottom-margin-headerBottom){
   healthPinned=true;game.classList.add('inspection-flow');panel.dataset.layout='flow';panel.style.position='relative';panel.style.left='auto';panel.style.top='auto';
   if(scrollLeft||scrollTop)window.scrollTo(scrollLeft,scrollTop);
   return;
  }
  panel.style.left=(visibleLeft+visibleRight-width)/2+'px';panel.style.top=Math.max(headerBottom,bottom-height-margin)+'px';return;
 }
 const projected=worldToScreen(point,sceneTransform(canvas.width,canvas.height)),x=canvas.left-bounds.left+projected.x,y=canvas.top-bounds.top+projected.y;
 const minTop=(height<=bottom-margin-headerBottom?headerBottom:visibleTop)-bounds.top,maxBottom=bottom-bounds.top-margin,tileTop=54,tileSide=54;
 let left=x-width/2,top=y-height-tileTop-margin,placement='above';
 if(top<minTop){
  if(y+tileTop+height+margin<=maxBottom){top=y+tileTop+margin;placement='below';}
  else if(x+tileSide+width+margin<=visibleRight-bounds.left){left=x+tileSide+margin;top=y-height/2;placement='right';}
  else if(x-tileSide-width-margin>=visibleLeft-bounds.left){left=x-tileSide-width-margin;top=y-height/2;placement='left';}
 }
 left=Math.max(visibleLeft-bounds.left,Math.min(visibleRight-bounds.left-width,left));top=Math.max(minTop,Math.min(maxBottom-height,top));
 panel.style.left=left+'px';panel.style.top=top+'px';panel.dataset.placement=placement;
 panel.style.setProperty('--caret-x',Math.max(16,Math.min(width-16,x-left))+'px');panel.style.setProperty('--caret-y',Math.max(16,Math.min(height-16,y-top))+'px');
}
function scheduleHealthClock(){window.clearTimeout(healthClockTimer);const tile=healthTile,panel=element('plant-health');if(panel.hidden||!tile||tile.state!=='GROWING'||!tile.watered||tile.paused||healthRemaining(tile)<=0)return;const remaining=healthRemaining(tile),delay=remaining<60?1000:Math.min(60_000,Math.max(1000,(remaining-59)*1000));healthClockTimer=window.setTimeout(()=>{if(!healthTile||!healthPoint)return;const current=healthTile,point=healthPoint,left=healthRemaining(current);updateHealthDisplay(current,left);if(left<=0)renderHealth(current,point,true);else scheduleHealthClock();},delay);}
function tileList(){dialog('Terras da fazenda');const states:Record<string,string>={GRASS:'grama',PLOWED:'arada',DEAD:'planta morta',READY:'pronta',GROWING:'crescendo'};const grid=document.createElement('div');grid.className='tile-list';content.append(grid);for(const tile of display()?.tiles??[]){const crop=catalog.crops.find(c=>c.id===tile.cropId);const b=button(`Terra ${tile.column+1}, ${tile.row+1}: ${!tile.unlocked?'bloqueada':crop?.name??states[tile.state]}`,async()=>{modal.close();await tileAction(tile);},grid);b.title='Aplicar a ferramenta selecionada';}}
function card(name:string,image?:string){const c=document.createElement('article');c.className='card';if(image){const img=document.createElement('img');img.loading='lazy';img.src='/assets/'+image;img.alt='';c.append(img);}const title=document.createElement('strong');title.textContent=name;c.append(title);return c;}
// Quantity picked per item survives the shop re-render that follows each server reply.
const shopQuantities=new Map<string,number>();
function quantityStepper(name:string,key:string,initial:number,onChange:(quantity:number)=>void){
 const selector=document.createElement('div');selector.className='market-quantity';selector.setAttribute('role','group');selector.setAttribute('aria-label',`Quantidade de ${name}`);
 const input=document.createElement('input');input.type='number';input.min='1';input.max='99';input.step='1';input.inputMode='numeric';input.className='market-quantity-value';input.dataset.focusKey=`qty:${key}`;input.setAttribute('aria-label',`Quantidade de ${name}, de 1 a 99`);
 const minus=button('−',()=>set(quantity-1),selector,`qty-minus:${key}`);minus.className='animal-feed-stepper';minus.setAttribute('aria-label',`Diminuir quantidade de ${name}`);selector.append(input);
 const plus=button('+',()=>set(quantity+1),selector,`qty-plus:${key}`);plus.className='animal-feed-stepper';plus.setAttribute('aria-label',`Aumentar quantidade de ${name}`);
 let quantity=purchaseQuantity(initial);input.value=String(quantity);
 function sync(value:number){quantity=value;minus.disabled=quantity<=1;plus.disabled=quantity>=99;onChange(quantity);}
 function set(value:unknown){sync(purchaseQuantity(value));input.value=String(quantity);}
 // A number being typed already drives the total and the arrows; change/blur clamp the field itself.
 const typed=()=>input.value.trim()!==''&&Number.isFinite(Number(input.value));
 input.oninput=()=>{if(typed())sync(purchaseQuantity(input.value));};
 // An empty or invalid field falls back to the last valid quantity.
 input.onchange=input.onblur=()=>set(typed()?input.value:quantity);
 input.onkeydown=(event:KeyboardEvent)=>{if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();set(quantity+(event.key==='ArrowUp'?1:-1));}};
 return {selector,set};
}
function marketCard(name:string,imagePath:string,details:string,level:number,prices:Record<string,number>,kind:string,id:string,vip=false,stock?:number){
 const c=document.createElement('article');c.className='card market-card';if(kind==='BUY_SEED'&&eventBoosted(own?.sundayHarvestEvent,id,eventNow()))c.append(text('span','2× XP','event-badge'));const title=document.createElement('h3');title.textContent=name;const art=image(imagePath,'market-art','lazy');const description=paragraph(details,c);description.className='market-details';const levelLabel=document.createElement('small');levelLabel.textContent=`Nível ${level}${vip?' · VIP':''}`;
 const locked=(own?.level??0)<level||vip&&!own?.vipActive;if(locked)c.classList.add('locked');c.prepend(title);c.insertBefore(art,description);c.append(levelLabel);
 if(stock!==undefined){const owned=text('small',`Você tem ${stock}`,'market-stock');owned.dataset.marketStock=`${kind}:${id}`;c.append(owned);}
 if(locked){const badge=document.createElement('span');badge.className='lock-badge';badge.textContent=(own?.level??0)<level?`Nível ${level}`:'Exige VIP';c.append(badge);}
 const batch=kind==='BUY_SEED'||kind==='BUY_FERTILIZER',key=`${kind}:${id}`,updates:((quantity:number)=>void)[]=[];
 const stepper=batch&&!locked?quantityStepper(name,key,shopQuantities.get(key)??1,quantity=>{shopQuantities.set(key,quantity);for(const update of updates)update(quantity);}):undefined;if(stepper)c.append(stepper.selector);
 for(const [currency,price]of Object.entries(prices)){
  const label=currency==='GOLD'?'ouro':'verdes',balance=Number(currency==='GOLD'?own?.coins??0:own?.greenCoins??0);
  const buy=button('',()=>{const quantity=batch?shopQuantities.get(key)??1:1;void action(quantity>1?{action:kind,itemId:id,currency,quantity}:{action:kind,itemId:id,currency});},c,`buy:${kind}:${id}:${currency}`);buy.className='market-buy';
  const coin=document.createElement('img');coin.className='price-coin';coin.src=`/assets/classic/icons/moeda-${currency==='GOLD'?'comum':'verde'}.png`;coin.alt='';
  // Touch screens have no tooltip, so the reason for a disabled button is also shown as text.
  const shortage=text('small','','market-shortage');shortage.hidden=true;c.append(shortage);
  const update=(quantity:number)=>{const total=price*quantity,short=batch&&!locked&&balance<total,reason=`Saldo de ${label} insuficiente para ${quantity} ${quantity===1?'unidade':'unidades'}`;buy.disabled=locked||short;buy.replaceChildren(document.createTextNode(`Comprar · ${depositNumber.format(total)}`),coin);
   buy.setAttribute('aria-label',`Comprar ${quantity>1?quantity+' ':''}${name} por ${depositNumber.format(total)} ${label}`);
   buy.title=locked?((own?.level??0)<level?`Nível ${level}`:'Exige VIP'):short?reason:`${depositNumber.format(total)} ${label}`;
   shortage.textContent=short?reason:'';shortage.hidden=!short;};
  updates.push(update);update(1);
 }
 stepper?.set(shopQuantities.get(key)??1);
 return c;
}
type FeedId='producer'|'growth';
const feedDetails:{id:FeedId;name:string;badge:string;description:string;accent:string}[]=[
 {id:'producer',name:'Ração de produção',badge:'🥚',description:'Mantém a produção ativa por até 8 horas.',accent:'production'},
 {id:'growth',name:'Ração de crescimento',badge:'🌱',description:'Mantém o crescimento ativo por até 12 horas.',accent:'growth'},
];
function feedIcon(id:FeedId,size:'small'|'large'){
 const meta=feedDetails.find(item=>item.id===id)!;const icon=document.createElement('span');icon.className=`feed-icon feed-icon-${size} feed-icon-${meta.accent}`;icon.setAttribute('aria-hidden','true');const image=document.createElement('img');image.src='/assets/classic/icons/racao-generica.png';image.alt='';icon.append(image);const badge=text('span',meta.badge,'feed-icon-badge');icon.append(badge);return icon;
}
async function buyFeed(id:FeedId,quantity:number){
 const before=own?.feed?.[id]??0;
 for(let i=0;i<quantity;i++){const current=own?.feed?.[id]??before;await action({action:'BUY_FEED',itemId:id});if((own?.feed?.[id]??current)<=current)break;}
 const purchased=(own?.feed?.[id]??before)-before;if(purchased<=0)return;
 const meta=feedDetails.find(item=>item.id===id)!;notify(`+${purchased} ${meta.name}`);content.querySelector(`[data-feed-stock="${id}"]`)?.classList.add('feed-stock-pulse');
}
const EMPTY_SEED_BAG='Você não tem sementes. Compre na Loja ou resgate recompensas.';
type ShopCategory='crops'|'animals'|'vip';
function shop(category:ShopCategory='crops',focusKey?:string){
 dialog('Loja');modal.dataset.shopCategory=category;const tabs=document.createElement('div');tabs.className='tabs shop-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Seções da Loja');tabs.setAttribute('aria-orientation','horizontal');content.append(tabs);
 refreshDialog=()=>shop(category);
 const tabItems=[['crops','Sementes'],['animals','Animais'],['vip','VIP']] as const;
 for(const [id,label]of tabItems){const tab=button(label,()=>shop(id,`shop-tab:${id}`),tabs,`shop-tab:${id}`);tab.className='shop-tab';tab.id=`shop-tab-${id}`;tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(category===id));tab.setAttribute('aria-controls','shop-panel');tab.tabIndex=category===id?0:-1;}
 enableTabNavigation(tabs);
 const panel=document.createElement('div');panel.className='shop-panel';panel.id='shop-panel';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',`shop-tab-${category}`);panel.tabIndex=0;content.append(panel);
 const scroll=document.createElement('div');scroll.className='market-scroll';panel.append(scroll);
 if(category==='crops'){
  const groups=document.createElement('div');groups.className='tabs seed-tabs';groups.setAttribute('role','tablist');groups.setAttribute('aria-label','Tipo de semente');groups.setAttribute('aria-orientation','horizontal');panel.insertBefore(groups,scroll);
  for(const [id,label]of [['common','Comuns'],['vip','VIP']] as const){const tab=button(label,()=>{seedMarketGroup=id;shop(category,`seed-group:${id}`);},groups,`seed-group:${id}`);tab.className='shop-tab';tab.id=`seed-tab-${id}`;tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(seedMarketGroup===id));tab.setAttribute('aria-controls','seed-panel');tab.tabIndex=seedMarketGroup===id?0:-1;}
  enableTabNavigation(groups);
  const seedPanel=document.createElement('div');seedPanel.className='seed-panel';seedPanel.id='seed-panel';seedPanel.setAttribute('role','tabpanel');seedPanel.setAttribute('aria-labelledby',`seed-tab-${seedMarketGroup}`);seedPanel.tabIndex=0;panel.replaceChild(seedPanel,scroll);seedPanel.append(text('p',CROP_TIME_NOTICE,'muted crop-time-notice'),scroll);
  const cards=document.createElement('div');cards.className='market-cards';scroll.append(cards);
  for(const crop of cropGroups(catalog.crops)[seedMarketGroup])cards.append(marketCard(crop.name,`classic/crops/plants_phase_one_to_five/${crop.spriteStem}_5.png`,seedGrowthLabel(crop),crop.requiredLevel,crop.seedPrices,'BUY_SEED',crop.id,crop.vipOnly,own?.seedCounts?.[crop.id]??0));
  // Fertilizers sit below the seeds whatever Comuns/VIP filter is active.
  const fertilizerSection=document.createElement('section');fertilizerSection.className='market-fertilizers';fertilizerSection.setAttribute('aria-labelledby','market-fertilizers-title');
  const fertilizerTitle=text('h3','Fertilizantes','market-section-title');fertilizerTitle.id='market-fertilizers-title';fertilizerSection.append(fertilizerTitle);
  const fertilizerCards=document.createElement('div');fertilizerCards.className='market-cards';fertilizerSection.append(fertilizerCards);scroll.append(fertilizerSection);
  for(const fertilizer of catalog.fertilizers)fertilizerCards.append(marketCard(fertilizer.name,`classic/icons/adubo-${fertilizer.id}.png`,`Reduz ${fertilizerDuration(fertilizer.reductionSeconds)}${fertilizer.friendsOnly?' · em amigos':''}`,fertilizer.requiredLevel,fertilizer.prices,'BUY_FERTILIZER',fertilizer.id,false,own?.fertilizers?.[fertilizer.id]??0));
 }
 if(category==='animals'){
  const feedMarket=document.createElement('section');feedMarket.className='animal-feed-market';feedMarket.append(text('h3','Rações'));
  for(const meta of feedDetails){let quantity=1;const price=catalog.feedPrices[meta.id],unitPrice=Number(price??0),hasEligibleAnimal=(own?.animals??[]).some(animal=>{const kind=catalog.animals.find(item=>item.id===animal.id)?.kind;return kind==='PROTECTOR'||(meta.id==='producer'?kind==='PRODUCER':kind==='GROWING');});
   const option=document.createElement('article');option.className=`animal-feed-option feed-${meta.accent}`;const main=document.createElement('div');main.className='animal-feed-main';main.append(feedIcon(meta.id,'large'));const description=document.createElement('div');description.className='animal-feed-description';description.append(text('strong',meta.name),text('span',meta.description));main.append(description);const stock=text('span',`×${own?.feed?.[meta.id]??0}`,'deposit-quantity animal-feed-stock');stock.dataset.feedStock=meta.id;stock.setAttribute('role','status');stock.setAttribute('aria-live','polite');stock.setAttribute('aria-label',`${own?.feed?.[meta.id]??0} unidades de ${meta.name.toLocaleLowerCase('pt-BR')}`);main.append(stock);option.append(main);
   const controls=document.createElement('div');controls.className='animal-feed-controls';const selector=document.createElement('div');selector.className='animal-feed-quantity';selector.setAttribute('role','group');selector.setAttribute('aria-label',`Quantidade de ${meta.name.toLocaleLowerCase('pt-BR')}`);const count=document.createElement('output');count.className='animal-feed-quantity-value';count.value='1';count.setAttribute('aria-live','polite');const minus=button('−',()=>{quantity=Math.max(1,quantity-1);update();},selector,'feed-minus');minus.className='animal-feed-stepper';minus.setAttribute('aria-label',`Diminuir quantidade de ${meta.name.toLocaleLowerCase('pt-BR')}`);selector.append(minus,count);const plus=button('+',()=>{quantity=Math.min(99,quantity+1);update();},selector,'feed-plus');plus.className='animal-feed-stepper';plus.setAttribute('aria-label',`Aumentar quantidade de ${meta.name.toLocaleLowerCase('pt-BR')}`);controls.append(selector);
   const buy=button('',()=>void buyFeed(meta.id,quantity),controls,`buy-feed:${meta.id}`);buy.className='animal-feed-buy';buy.setAttribute('aria-label',`Comprar ${quantity} ${meta.name.toLocaleLowerCase('pt-BR')} por ${depositNumber.format(unitPrice*quantity)} ouro`);const coin=document.createElement('img');coin.src='/assets/classic/icons/moeda-comum.png';coin.alt='';coin.setAttribute('aria-hidden','true');
   function update(){const total=unitPrice*quantity,hasGold=unitPrice>0&&Number(own?.coins??0)>=total;count.value=String(quantity);minus.disabled=quantity<=1;plus.disabled=quantity>=99;buy.disabled=!hasEligibleAnimal||!hasGold;buy.replaceChildren();if(!hasEligibleAnimal)buy.append(document.createTextNode('Requer animal compatível'));else if(!hasGold)buy.append(document.createTextNode('Ouro insuficiente'));else buy.append(document.createTextNode(`Comprar · ${depositNumber.format(total)} `),coin);buy.setAttribute('aria-label',!hasEligibleAnimal?`Comprar ${meta.name.toLocaleLowerCase('pt-BR')}: requer animal compatível`:!hasGold?'Ouro insuficiente':`Comprar ${quantity} ${meta.name.toLocaleLowerCase('pt-BR')} por ${depositNumber.format(total)} ouro`);}
   update();option.append(controls);feedMarket.append(option);
  }
  scroll.append(feedMarket);
  const cards=document.createElement('div');cards.className='market-cards';scroll.append(cards);
  for(const animal of catalog.animals)cards.append(marketCard(animal.name,animal.id==='abelha'?'classic/animals/abelha/abelha.png':animalPath(animal.id,'ADULT',false,false,false),`${animal.productName} · ${animalSaleOffer(animal,!!own?.vipActive)}`,animal.requiredLevel,animal.prices,'BUY_ANIMAL',animal.id));
 }
 if(category==='vip'){
  const offer=document.createElement('article');offer.className='vip-offer';
  const cardArt=image('classic/icons/cartao-vip.png');cardArt.alt='Cartão VIP';
  const details=document.createElement('div');details.className='vip-offer-details';
  const heading=document.createElement('div');heading.className='vip-offer-heading';
  heading.append(text('h3','Cartão VIP'),text('span','30 dias','vip-duration'));
  const intro=paragraph('Acesse culturas e preços VIP e libere a compra de serviços automáticos.',details);intro.className='vip-intro';
  const benefits=document.createElement('ul');benefits.className='vip-benefits';
  for(const benefit of ['Acesso às culturas VIP','Preços VIP de venda','Acumule tempo VIP ao renovar antes de expirar'])benefits.append(text('li',benefit));
  const actions=document.createElement('div');actions.className='vip-offer-actions';
  const status=paragraph(own?.vipActive?`VIP ativo até ${new Date(own.vipExpiresAt!).toLocaleString('pt-BR')}`:'VIP inativo',actions);status.className='vip-status';
  const buy=button(`Comprar cartão VIP · ${catalog.vip.greenPrice} verdes`,()=>confirmVipPurchase('Cartão VIP',catalog.vip.greenPrice,30,{action:'BUY_VIP'}),actions);buy.className='vip-buy';buy.setAttribute('aria-label',`Comprar cartão VIP por ${catalog.vip.greenPrice} verdes`);
  const coin=image('classic/icons/moeda-verde.png');coin.alt='';coin.setAttribute('aria-hidden','true');buy.append(coin);
  details.append(heading,intro,benefits,actions);offer.append(cardArt,details);scroll.append(offer);
  const servicesBlock=document.createElement('section');servicesBlock.className='vip-services-block';
  const servicesHeading=document.createElement('h3');servicesHeading.className='vip-services-heading';servicesHeading.append(text('span','Serviços VIP'));
  const servicesNote=paragraph('Serviços vendidos separadamente. Requerem Cartão VIP ativo.',servicesBlock);servicesNote.className='vip-services-note';
  const services=document.createElement('div');services.className='vip-services';servicesBlock.prepend(servicesHeading);servicesBlock.append(services);scroll.append(servicesBlock);
  const serviceArt:Record<string,string>={water:'upgrade_vip_regador.png',pests:'upgrade_vip_praga.png',animals:'upgrade_vip_animal.png'};
  const serviceNames:Record<string,string>={water:'Rega automática',pests:'Controle de pragas',animals:'Cuidador de animais'};
  for(const service of catalog.automationServices??[]){
   const card=document.createElement('article');card.className='vip-service';
   const artFrame=document.createElement('div');artFrame.className='vip-service-art-frame';
   const art=image(`classic/icons/vip/${serviceArt[service.id]??'upgrade_vip_regador.png'}`);art.className='vip-service-art';art.alt='';art.setAttribute('aria-hidden','true');artFrame.append(art);
   const contentNode=document.createElement('div');contentNode.className='vip-service-details';
   contentNode.append(text('h3',serviceNames[service.id]??service.name),text('p',service.description,'vip-service-description'));
   const state=own?.automations?.find(item=>item.id===service.id);
   const labels={ACTIVE:'Ativo',SUSPENDED:'Suspenso: exige VIP ativo',EXPIRED:'Expirado',NOT_PURCHASED:'Não comprado'};
   const purchase=document.createElement('div');purchase.className='vip-service-purchase';
   const meta=document.createElement('div');meta.className='vip-service-meta';meta.append(text('span',`${service.durationDays} dias`,'vip-service-duration'));
   const price=text('span',`${service.greenPrice} verdes`,'vip-service-price'),greenCoin=image('classic/icons/moeda-verde.png');greenCoin.alt='';greenCoin.setAttribute('aria-hidden','true');price.prepend(greenCoin);meta.append(price);purchase.append(meta);
   if(!own?.vipActive)purchase.append(text('span','Requer VIP ativo','vip-service-requirement'));
   else{
    purchase.className+=' vip-service-purchase-active';
    if(state?.status==='ACTIVE')purchase.append(text('span',state.expiresAt?`Ativo até ${new Date(state.expiresAt).toLocaleString('pt-BR')}`:'Ativo','vip-service-status'));
    else if(state?.status==='EXPIRED'||state?.status==='SUSPENDED')purchase.append(text('span',labels[state.status],'vip-service-status'));
    const buyService=button(`Comprar · ${service.greenPrice} verdes`,()=>confirmVipPurchase(service.name,service.greenPrice,service.durationDays,{action:'BUY_AUTOMATION',itemId:service.id}),purchase);
    buyService.className='vip-service-buy';buyService.setAttribute('aria-label',`Comprar ${serviceNames[service.id]??service.name} por ${service.greenPrice} verdes por ${service.durationDays} dias`);
    buyService.disabled=Number(own?.greenCoins??0)<service.greenPrice;
    if(buyService.disabled){buyService.title='Saldo de verdes insuficiente.';purchase.append(text('small','Saldo de verdes insuficiente','vip-service-requirement'));}
   }
   card.append(artFrame,contentNode,purchase);services.append(card);
  }
 }
 if(focusKey){const target=[...content.querySelectorAll<HTMLButtonElement>('[data-focus-key]')].find(item=>item.dataset.focusKey===focusKey);target?.focus({preventScroll:true});}
}
function animalPopup(id:string){
 const farm=display(),animal=farm?.animals.find(item=>item.id===id);if(!animal)return;
 const type=catalog.animals.find(item=>item.id===id);if(!type)return;
 const stage:Record<string,string>={BABY:'Filhote',YOUNG:'Jovem',ADULT:'Adulto'};
 dialog(type.name);
 refreshDialog=()=>animalPopup(id);
 const image=id==='abelha'?'classic/animals/abelha/abelha.png':animalPath(id,animal.stage,false,false,false);
 const detail=card(type.name,image);content.append(detail);
 paragraph(`${stage[animal.stage]??animal.stage} · ${animalStatusText(animal.status,type.kind,animal.remainingSeconds)}`,detail);
 addAnimalProgress(detail,animal,type);
 if(!visited&&farm?.own){
  const sale=animalOwnedSale(animal);if(sale)paragraph(sale,detail);
  const label=animalActionLabel(animal.status,type.kind,animal.stage);if(label)button(label,()=>{modal.close();void action({action:'TEND_ANIMAL',itemId:id});},detail);
  const feedId=type.kind==='PRODUCER'?'producer':'growth';
  button(`Comprar ração · ${catalog.feedPrices[feedId]} ouro`,()=>{modal.close();void action({action:'BUY_FEED',itemId:feedId});},detail);
  if(type.kind==='GROWING'&&animal.stage==='ADULT'&&label!=='Vender adulto')button('Vender adulto',()=>{modal.close();void action({action:'SELL_ANIMAL',itemId:id});},detail);
 }else if(visited&&animal.status==='HUNGRY'){
  const owner=visited.owner,options=friendFeedOptions(type.kind,animal.status,own?.feed);
  if(!options.length)paragraph('Você não tem ração compatível. Compre na Loja, aba Animais.',detail);
  for(const feedId of options)button(`Alimentar com ${feedDetails.find(item=>item.id===feedId)!.name} · ${own?.feed?.[feedId]??0}`,()=>{modal.close();void action({action:'FEED_ANIMAL',itemId:id,feedId},`/v1/farms/${owner}/visit-actions`);},detail);
 }else paragraph('Somente visualização durante a visita.',detail);
}
function animalDuration(type:AnimalType){return type.kind==='PRODUCER'?type.productionSeconds??0:type.kind==='GROWING'?(type.babySeconds??0)+(type.youngSeconds??0):type.kind==='PROTECTOR'?6*60*60:0;}
function addAnimalProgress(parent:HTMLElement,animal:Animal,type:AnimalType){
 const duration=animalDuration(type);if(duration<=0)return;
 const remaining=Math.max(0,animal.remainingSeconds),ready=animal.status==='READY',progress=type.kind==='PROTECTOR'?(animal.status==='HUNGRY'?0:Math.max(0,Math.min(1,remaining/duration))):ready?1:Math.max(0,Math.min(1,1-remaining/duration));
 const section=document.createElement('section');section.className='crop-growth';
 const caption=document.createElement('div');caption.className='crop-progress-caption';caption.append(text('span',type.kind==='GROWING'?'CRESCIMENTO':type.kind==='PROTECTOR'?'ALIMENTAÇÃO':'PRODUÇÃO'));
 const value=text('strong',ready?'Pronto':type.kind==='PROTECTOR'&&animal.status==='HUNGRY'?'Com fome':animal.status==='HUNGRY'?`${formatRemaining(remaining)} · com fome`:`${formatRemaining(remaining)} restantes`);caption.append(value);
 const progressLabel=type.kind==='GROWING'?'Crescimento':type.kind==='PROTECTOR'?'Alimentação':'Produção';
 const track=document.createElement('div');track.className=`crop-growth-track${ready?' is-ready':''}`;track.setAttribute('role','progressbar');track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');track.setAttribute('aria-valuenow',String(Math.round(progress*100)));track.setAttribute('aria-label',`${progressLabel}: ${Math.round(progress*100)}%`);
 const fill=document.createElement('span');fill.className='crop-growth-fill';fill.style.width=`${progress*100}%`;track.append(fill);section.append(caption,track);parent.append(section);
}
function animalTooltip(id:string|null,point?:{x:number;y:number}){
 if(!id||!point){if(healthPinned)return;animalTooltipId='';animalTooltipPoint=null;healthKey='';healthDataKey='';const panel=element('plant-health');panel.className='crop-tooltip';panel.hidden=true;return;}
 const farm=display(),animal=farm?.animals.find(item=>item.id===id),type=catalog.animals.find(item=>item.id===id);
 if(!farm||!animal||!type){animalTooltip(null);return;}
 if(modal.open||healthPinned)return;
 animalTooltipId=id;animalTooltipPoint=point;healthTile=null;healthPoint=point;healthPinned=false;healthTapPinned=false;clearHealthTimers();
 const panel=element('plant-health'),game=element('game'),key=JSON.stringify([id,animal.stage,animal.status,animal.remainingSeconds,farm.serverTime,visited?.owner]);
 if(!panel.hidden&&panel.className.includes('animal-tooltip')&&key===healthDataKey){positionHealth(panel,game,point);return;}
 healthDataKey=key;panel.className='crop-tooltip animal-tooltip';panel.hidden=false;panel.replaceChildren();
 const heading=document.createElement('div');heading.className='crop-tooltip-head';const art=document.createElement('img');art.className='crop-tooltip-icon';art.src=`/assets/${id==='abelha'?'classic/animals/abelha/abelha.png':animalPath(id,animal.stage,false,false,false)}`;art.alt='';
 const name=text('strong',type.name),stage:Record<string,string>={BABY:'Filhote',YOUNG:'Jovem',ADULT:'Adulto'};heading.append(art,name);
 if(type.kind==='GROWING')heading.append(text('span',stage[animal.stage]??animal.stage,'animal-stage-badge'));
 const ready=animal.status==='READY',hungry=animal.status==='HUNGRY',badge=text('span',animalStatusText(animal.status,type.kind,animal.remainingSeconds),`crop-state-badge${ready?' is-ready':hungry?' is-problem':''}`);heading.append(badge);panel.append(heading);
 addAnimalProgress(panel,animal,type);
 if(!visited&&farm.own){
  if(hungry){const chips=document.createElement('div');chips.className='crop-status-chips';addChip(chips,'Precisa de ração','/assets/classic/icons/racao-generica.png','problem');panel.append(chips);}
  const sale=animalOwnedSale(animal);if(sale){const note=document.createElement('p');note.className='crop-growth-estimate';note.textContent=sale;panel.append(note);}
  const label=animalActionLabel(animal.status,type.kind,animal.stage);
  if(label){const hint=document.createElement('div');hint.className='crop-action-hint';const icon=document.createElement('img');icon.src=hungry?'/assets/classic/icons/racao-generica.png':'/assets/classic/icons/hud/mao-restaurada.png';icon.alt='';hint.append(icon,text('span',label));panel.append(hint);}
 }else panel.append(text('p','Somente visualização durante a visita.','crop-growth-estimate'));
 positionHealth(panel,game,point);
}
function deposit(){
 dialog('Depósito');
 refreshDialog=deposit;
 const lots=own?.produceLots??[],totals=own?.depositTotals??{};
 const quote=(source:typeof lots)=>{
  const quoted=source===lots?own?.depositTotals:own?.itemSaleTotals?.[source[0]?.itemId??''];
  const currencies=new Map<string,number>(Object.entries(quoted??{}).map(([currency,amount])=>[currency,Number(amount)]));
  return{quantity:source.reduce((sum,lot)=>sum+lot.quantity,0),currencies};
 };
 const currencyText=(entries:Map<string,number>)=>[...entries].filter(([,amount])=>amount>0).map(([currency,amount])=>`${depositNumber.format(Math.ceil(amount*10)/10)} ${currency==='GOLD'?'ouro':'verdes'}`).join(' e ');
 const summary=document.createElement('section');summary.className='deposit-summary-line';
 const gold=document.createElement('div');gold.className='deposit-total';const goldImage=document.createElement('img');goldImage.src='/assets/classic/icons/moeda-comum.png';goldImage.alt='';const goldAmount=document.createElement('strong');goldAmount.textContent=depositNumber.format(Number(totals.GOLD??0));gold.append(text('span','Total:'),goldAmount,goldImage);summary.append(gold);
 const greenAmount=Number(totals.GREEN??0);if(greenAmount>0){const green=document.createElement('div');green.className='deposit-green';const image=document.createElement('img');image.src='/assets/classic/icons/moeda-verde.png';image.alt='';green.append(text('span',depositNumber.format(greenAmount)),image);summary.append(green);}
 const sellEverything=quote(lots),sellAll=button('Vender tudo',()=>{
  const confirmation=document.createElement('div');confirmation.className='deposit-confirmation';confirmation.setAttribute('role','group');confirmation.setAttribute('aria-label','Confirmar venda total');confirmation.append(text('span',`Vender ${sellEverything.quantity} itens por ${currencyText(sellEverything.currencies)||'0 ouro'}?`));
  const confirm=button('Confirmar venda',()=>action({action:'SELL_ALL'}),confirmation,'confirm-sell-all');confirm.className='deposit-confirm';const cancel=button('Cancelar',()=>deposit(),confirmation,'cancel-sell-all');cancel.className='deposit-cancel';sellAll.replaceWith(confirmation);
 },summary,'sell-all');sellAll.className='deposit-sell-all';sellAll.disabled=sellEverything.quantity===0;sellAll.setAttribute('aria-label',`Vender tudo, ${sellEverything.quantity} itens por ${currencyText(sellEverything.currencies)||'0 ouro'}`);summary.append(sellAll);content.append(summary);

 const products=[...new Set(lots.map(lot=>lot.itemId))].map(id=>{
  const itemLots=lots.filter(lot=>lot.itemId===id),crop=catalog.crops.find(candidate=>candidate.id===id),animal=catalog.animals.find(candidate=>candidate.productId===id),itemQuote=quote(itemLots);
  const icon=crop?`classic/crops/plants_phase_one_to_five/${crop.spriteStem}_5.png`:animal?animal.id==='galinha'||animal.id==='pato'?'classic/animals/ninho-geral/ninho-com-ovos.png':animal.id==='ovelha'?'classic/animals/ovelha/la-ovelha.png':animal.id==='vaca'?'classic/animals/vaca/balde-vaca.png':animalPath(animal.id,'ADULT',false,false,false):'classic/icons/deposit-icon.png';
  return{id,itemLots,crop,animal,name:crop?.name??animal?.productName??id,icon,count:itemLots.reduce((sum,lot)=>sum+lot.quantity,0),...itemQuote};
 }).sort((a,b)=>[...b.currencies.values()].reduce((sum,value)=>sum+value,0)-[...a.currencies.values()].reduce((sum,value)=>sum+value,0));

 const section=document.createElement('section');section.className='deposit-group';const heading=document.createElement('h3');heading.textContent='Colheitas';section.append(heading);
 if(!products.length){const empty=document.createElement('p');empty.className='deposit-harvest-empty';empty.textContent='Nada colhido ainda. Suas colheitas aparecem aqui. 🌾';section.append(empty);}
 for(const item of products){
  const row=document.createElement('article');row.className='deposit-item';row.dataset.productId=item.id;const artwork=document.createElement('div');artwork.className='deposit-artwork';const image=document.createElement('img');image.src=`/assets/${item.icon}`;image.alt='';artwork.append(image);const badge=text('span',`×${item.count}`,'deposit-quantity');badge.setAttribute('aria-label',`${item.count} unidades`);artwork.append(badge);row.append(artwork);
  const details=document.createElement('div');details.className='deposit-item-details';details.append(text('strong',item.name));
  const price=document.createElement('div');price.className='deposit-price';
  const priceGroups=new Map<string,{currency:string;unitCost:number;quantity:number}>();for(const lot of item.itemLots){const key=`${lot.currency}:${lot.unitSale??0}`;const group=priceGroups.get(key)??{currency:lot.currency,unitCost:Number(lot.unitSale??0),quantity:0};group.quantity+=lot.quantity;priceGroups.set(key,group);}
  if(priceGroups.size){for(const group of priceGroups.values()){const unit=group.unitCost,subtotal=unit*group.quantity;const line=document.createElement('span');line.append(document.createTextNode(`${group.quantity} × ${depositPriceNumber.format(unit)} = ${depositPriceNumber.format(subtotal)} `));const coin=document.createElement('img');coin.src=`/assets/classic/icons/moeda-${group.currency==='GOLD'?'comum':'verde'}.png`;coin.alt='';line.append(coin);price.append(line);}}
  details.append(price);
  row.append(details);const actions=document.createElement('div');actions.className='deposit-item-actions';
  const sellQuantity=item.quantity,singlePrice=currencyText(new Map(Object.entries(own?.itemSaleSingles?.[item.id]??{}).map(([currency,amount])=>[currency,Number(amount)]))),single=button(sellQuantity===1?'Vender':'Vender 1',()=>action({action:'SELL_ITEM',itemId:item.id}),actions,`sell-one:${item.id}`);single.disabled=false;single.setAttribute('aria-disabled','false');single.title=`Vender 1 ${item.name} por ${singlePrice}`;single.setAttribute('aria-label',single.title);
  if(sellQuantity>1){const allPrice=currencyText(item.currencies),all=button(`Vender ${sellQuantity}`,()=>action({action:'SELL_ITEM_ALL',itemId:item.id}),actions,`sell-product:${item.id}`);all.disabled=false;all.setAttribute('aria-disabled','false');all.title=`Vender ${sellQuantity} ${item.name} por ${allPrice}`;all.setAttribute('aria-label',all.title);}
  row.append(actions);section.append(row);
 }
 content.append(section);
 const feedSection=document.createElement('section');feedSection.className='deposit-feed';feedSection.append(text('h3','Ração armazenada'));const feed=Object.entries(own?.feed??{}).filter(([,count])=>count>0);
 if(feed.length){for(const [id,count]of feed){const row=document.createElement('article');row.className='deposit-item deposit-feed-row';const art=document.createElement('div');art.className='deposit-artwork';const image=document.createElement('img');image.src='/assets/classic/icons/racao-generica.png';image.alt='';art.append(image,text('span',`×${count}`,'deposit-quantity'));row.append(art);const details=document.createElement('div');details.className='deposit-item-details';details.append(text('strong',id==='producer'?'Ração de produção':'Ração de crescimento'),text('span',`${count} ${count===1?'unidade armazenada':'unidades armazenadas'}`));row.append(details);feedSection.append(row);}}
 else{const empty=document.createElement('p');empty.className='deposit-feed-empty';empty.append(document.createTextNode('Nenhuma ração armazenada · '));const store=button('Ver na Loja ›',()=>shop(),empty,'deposit-feed-shop');store.className='deposit-store-link';feedSection.append(empty);}
 content.append(feedSection);
}
function missions(){
 dialog('Tarefas');
 refreshDialog=missions;
 renderDailyAllowance(content,own?.dailyAllowance,()=>void action({action:'CLAIM_DAILY_ALLOWANCE'}));
 const daily=own?.missions??[],active=daily.filter(mission=>!mission.done),completed=daily.filter(mission=>mission.done),hasTutorial=!!own?.tutorial,activeCount=active.length+(hasTutorial?1:0);
 const activeSection=document.createElement('section');activeSection.className='mission-section';activeSection.append(sectionHeading('Diárias · Em andamento'));
 if(own?.tutorial){const total=Math.max(1,own.tutorialTotal??6),progress=Math.min(own.tutorialStep??0,total);activeSection.append(missionCard('Tutorial',own.tutorial.title??'',own.tutorial.hint??'',progress,total));}
 for(const mission of active)activeSection.append(missionCard('Diária',mission.title,missionDescription(mission.id),mission.progress,mission.target,mission.green));
 const bonus=own?.cooperativeBonus;if(bonus&&!bonus.done)activeSection.append(missionCard('Bônus','Bônus cooperativo','Conclua todas as tarefas de ajuda a amigos do dia.',0,1,bonus.green));
 if(activeCount||(bonus&&!bonus.done))content.append(activeSection);
 else{const empty=document.createElement('div');empty.className='missions-empty';empty.append(text('strong','Tudo feito por hoje! 🌾'),countdownNode(true));content.append(empty);}
 const completedSection=document.createElement('section');completedSection.className='mission-section';completedSection.append(sectionHeading(`Diárias · Concluídas hoje (${completed.length})`));
 for(const mission of completed)completedSection.append(completedMission(mission.title,mission.green));if(bonus?.done)completedSection.append(completedMission('Bônus cooperativo',bonus.green));content.append(completedSection);
 const weekly=own?.weeklyTasks;
 if(weekly){
  const weeklySection=document.createElement('section');weeklySection.className='mission-section weekly-section';weeklySection.append(sectionHeading('Semanais'));
  weeklySection.append(text('p',`${WEEKLY_RESET_TEXT} · ${weeklyCountdownText(weekly.nextResetAt)}`,'muted weekly-reset'));
  for(const task of weekly.tasks.filter(item=>!item.done))weeklySection.append(missionCard('Semanal',task.title,weeklyDescription(task.id),task.progress,task.target,task.rewardXp,'xp'));
  for(const task of weekly.tasks.filter(item=>item.done))weeklySection.append(completedMission(task.title,task.rewardXp,'xp'));
  content.append(weeklySection);
 }
 const footerTimer=countdownNode();
 const timerWrap=document.createElement('div');timerWrap.className='missions-footer-timer';timerWrap.append(footerTimer);
 const vip=document.createElement('div');vip.className='missions-footer-vip';const vipIcon=document.createElement('img');vipIcon.className='missions-vip-icon';vipIcon.src='/assets/classic/icons/cartao-vip.png';vipIcon.alt='';vip.append(vipIcon);if(own?.vipActive){vip.append(text('strong','VIP ativo'));const remaining=remainingVip(own.vipExpiresAt);if(remaining)vip.append(text('span',` · ${remaining}`));}else{vip.append(text('span','Desbloqueie culturas VIP e preços especiais de venda.'));const activate=button('Ativar VIP',()=>shop('vip'),vip);activate.className='missions-vip-button';}
 modalFooter.append(timerWrap,vip);modalFooter.hidden=false;updateMissionCountdown();if(missionsTimer===undefined)missionsTimer=window.setInterval(updateMissionCountdown,60_000);
}
const WEEKLY_RESET_TEXT='Reinicia domingo às 00:00 (horário de Brasília)';
function weeklyDescription(id:string){return id==='harvest'?'Colha plantas maduras na sua fazenda.':id==='buy-animals'?'Compre animais na Loja.':id==='love-friends'?'Use o fertilizante do amor nas plantações de amigos.':'Avance esta tarefa para receber a recompensa.';}
// Server time is authoritative for the reset; this is only the remaining-time hint.
// Server time keeps the countdown right on a device with a wrong clock; the local clock is only a fallback.
function weeklyCountdownText(nextResetAt:string){const server=eventNow(),left=Math.max(0,Date.parse(nextResetAt)-(Number.isFinite(server)?server:Date.now()));if(!Number.isFinite(left))return '';const minutes=Math.ceil(left/60_000),days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60);return `faltam ${days?`${days}d `:''}${hours}h ${minutes%60}min`;}
function decorations(open=false,focusKey?:string){
 if(visited)return;
 if(open){
  decorationTab='background';
  decorationIndex=Math.max(0,BACKGROUND_PACKS.findIndex(pack=>pack.id===(own?.activeBackgroundId??DEFAULT_BACKGROUND)));
  decorationPeriod=periodAt(new Date());decorationConfirm='';
  decorationVisibleImage=undefined;decorationVisiblePath='';decorationFencePreview=undefined;
 }
 dialog('Decorações');refreshDialog=()=>decorations();
 const tabs=document.createElement('div');tabs.className='tabs decoration-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Categorias de decoração');tabs.setAttribute('aria-orientation','horizontal');
 const tabIds:DecorationTab[]=['background','MAIN_HOUSE','DOG_HOUSE','FENCE'];
 for(const id of tabIds){
  const tab=button('',()=>{if(decorationTab===id)return;decorationTab=id;decorationConfirm='';decorationIndex=0;if(id==='background')decorationIndex=Math.max(0,BACKGROUND_PACKS.findIndex(pack=>pack.id===(own?.activeBackgroundId??DEFAULT_BACKGROUND)));else{const items=buildingDecorationItems(own,id);const active=items.findIndex(item=>item.active);decorationIndex=Math.max(0,active);}decorations(false,`decoration-tab:${id}`);},tabs,`decoration-tab:${id}`);
  const full=document.createElement('span');full.className='decoration-tab-full';full.textContent=decorationTabLabel(id);
  const short=document.createElement('span');short.className='decoration-tab-short';short.textContent=decorationTabShortLabel(id);short.setAttribute('aria-hidden','true');
  tab.replaceChildren(full,short);
  tab.className='shop-tab';tab.id=`decoration-tab-${id}`;tab.setAttribute('role','tab');tab.setAttribute('aria-label',decorationTabLabel(id));tab.setAttribute('aria-selected',String(decorationTab===id));tab.setAttribute('aria-controls','decoration-panel');tab.tabIndex=decorationTab===id?0:-1;
 }
 enableTabNavigation(tabs);content.append(tabs);
 const panel=document.createElement('div');panel.id='decoration-panel';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',`decoration-tab-${decorationTab}`);panel.tabIndex=0;content.append(panel);
 if(decorationTab==='background')renderBackgroundDecorations(panel,focusKey);
 else renderBuildingDecorations(panel,decorationTab,focusKey);
 if(focusKey)[...content.querySelectorAll<HTMLElement>('[data-focus-key]')].find(node=>node.dataset.focusKey===focusKey)?.focus({preventScroll:true});
}
function renderBackgroundDecorations(panel:HTMLElement,focusKey?:string){
 const packs=BACKGROUND_PACKS;if(!packs.length){panel.append(text('p','Nenhum cenário disponível.','muted'));return;}
 decorationIndex=((decorationIndex%packs.length)+packs.length)%packs.length;
 const pack=packs[decorationIndex],owned=new Set(own?.ownedBackgroundIds??[DEFAULT_BACKGROUND]),active=(own?.activeBackgroundId??DEFAULT_BACKGROUND)===pack.id,price=Number(own?.backgroundPrice??1_000_000),isDefault=pack.id===DEFAULT_BACKGROUND;
 const carousel=document.createElement('section');carousel.className='decoration-carousel';carousel.setAttribute('aria-roledescription','carrossel');carousel.setAttribute('aria-label','Fundos da fazenda');carousel.tabIndex=0;
 const multi=packs.length>1;
 const move=(step:number)=>{if(!multi)return;decorationIndex=(decorationIndex+step+packs.length)%packs.length;decorationConfirm='';decorations(false,step<0?'decoration-prev':'decoration-next');};
 carousel.onkeydown=(event:KeyboardEvent)=>{if(!multi)return;if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();move(event.key==='ArrowLeft'?-1:1);}};
 const stage=document.createElement('div');stage.className=`decoration-stage${multi?'':' is-single'}`;
 const prev=button('‹',()=>move(-1),stage,'decoration-prev');prev.className='decoration-arrow';prev.setAttribute('aria-label','Fundo anterior');prev.hidden=!multi;prev.disabled=!multi;
 const currentOwner=own?.owner??'',previewPath=`/assets/${backgroundPath(pack.id,decorationPeriod)}`;
 const previewAlt=`${pack.name}, ${decorationPeriod==='day'?'dia':decorationPeriod==='sunset'?'tarde':'noite'}`;
 const previous=decorationVisibleOwner===currentOwner?decorationVisibleImage:undefined;
 const placeholder=document.createElement('div');placeholder.className='decoration-preview-placeholder';placeholder.setAttribute('role','img');placeholder.setAttribute('aria-label','Prévia carregando');
 let shown:HTMLElement=previous??placeholder;stage.append(shown);
 const previewStatus=document.createElement('div');previewStatus.className='decoration-preview-status';previewStatus.setAttribute('role','status');previewStatus.textContent='Carregando prévia…';stage.append(previewStatus);
 const next=button('›',()=>move(1),stage,'decoration-next');next.className='decoration-arrow';next.setAttribute('aria-label','Próximo fundo');next.hidden=!multi;next.disabled=!multi;
 carousel.append(stage);panel.append(carousel);
 const panelGeneration=dialogGeneration;
 const current=()=>dialogGeneration===panelGeneration&&modal.open&&content.contains(stage)&&own?.owner===currentOwner&&decorationTab==='background';
 const warmNeighbors=()=>{
  const left=packs[(decorationIndex+packs.length-1)%packs.length],right=packs[(decorationIndex+1)%packs.length];
  decorationImages.preload([...(['day','sunset','night'] as const).map(period=>`/assets/${backgroundPath(pack.id,period)}`),`/assets/${backgroundPath(left.id,decorationPeriod)}`,`/assets/${backgroundPath(right.id,decorationPeriod)}`]);
 };
 const load=()=>{
  previewStatus.className='decoration-preview-status';previewStatus.replaceChildren(document.createTextNode('Carregando prévia…'));previewStatus.hidden=false;
  void decorationPreviewRequest.show(previewPath,image=>{
   if(!current())return;
   image.className='decoration-preview';image.alt=previewAlt;shown.replaceWith(image);shown=image;
   decorationVisibleImage=image;decorationVisibleOwner=currentOwner;decorationVisiblePath=previewPath;decorationFencePreview=undefined;
   previewStatus.hidden=true;warmNeighbors();
  },()=>{if(!current())return;previewStatus.className='decoration-preview-status is-error';previewStatus.replaceChildren(document.createTextNode('Não foi possível carregar a imagem. '));button('Tentar novamente',load,previewStatus);});
 };
 if(previous&&decorationVisiblePath===previewPath){decorationPreviewRequest.cancel();previous.alt=previewAlt;previewStatus.hidden=true;warmNeighbors();}else load();
 const heading=document.createElement('div');heading.className='decoration-heading';heading.append(text('h3',pack.name),text('span',`${decorationIndex+1} / ${packs.length}`,'decoration-count'));
 const status=isDefault?(active?'Padrão · Equipado':'Padrão'):active?'Equipado':owned.has(pack.id)?'Comprado':'Não comprado';
 heading.append(text('span',status,`decoration-status${active?' active':''}`));carousel.append(heading);
 const periods=document.createElement('div');periods.className='decoration-periods';periods.setAttribute('role','group');periods.setAttribute('aria-label','Prévia do período');
 for(const [id,label]of [['day','Dia'],['sunset','Tarde'],['night','Noite']] as const){const choice=button(label,()=>{decorationPeriod=id;decorations(false,`decoration-period:${id}`);},periods,`decoration-period:${id}`);choice.setAttribute('aria-pressed',String(decorationPeriod===id));}
 carousel.append(periods);
 const actions=document.createElement('div');actions.className='decoration-actions';
 const pending=!!busy||!!api?.pending;
 if(active)actions.append(text('span','Este é o fundo da sua fazenda.','muted'));
 else if(isDefault||owned.has(pack.id)){const apply=button(isDefault?'Aplicar padrão':'Aplicar',()=>{if(pending)return;void action({action:'EQUIP_BACKGROUND',itemId:pack.id});},actions,`decoration-apply:${pack.id}`);apply.className='decoration-buy';apply.disabled=pending;}
 else{
  actions.append(text('span',`${depositNumber.format(price)} ouro · dia, tarde e noite`,'decoration-price'));
  if(Number(own?.coins??0)<price){const short=button('Ouro insuficiente',()=>{},actions,`decoration-buy:${pack.id}`);short.className='decoration-buy';short.disabled=true;}
  else if(decorationConfirm!==pack.id){const buy=button(`Comprar e aplicar · ${depositNumber.format(price)} ouro`,()=>{if(pending)return;decorationConfirm=pack.id;decorations(false,`decoration-confirm:${pack.id}`);},actions,`decoration-buy:${pack.id}`);buy.className='decoration-buy';buy.disabled=pending;}
  else{
   actions.append(text('strong',`Gastar ${depositNumber.format(price)} ouro em ${pack.name}? O fundo é aplicado na hora e fica seu.`,'decoration-confirm'));
   const confirm=button('Confirmar compra',()=>{if(pending)return;decorationConfirm='';void action({action:'BUY_BACKGROUND',itemId:pack.id,currency:'GOLD'});},actions,`decoration-confirm:${pack.id}`);confirm.className='decoration-buy';confirm.disabled=pending;
   const cancel=button('Cancelar',()=>{decorationConfirm='';decorations(false,`decoration-buy:${pack.id}`);},actions,`decoration-cancel:${pack.id}`);cancel.disabled=pending;
  }
 }
 carousel.append(actions);void focusKey;
}
function fencePreviewNode(postPath:string,railPath:string,alt:string):{root:HTMLElement;images:HTMLImageElement[]}{
 // Menu-only: same post/rail pairing as the farm, with 3 posts and 2 rails per segment. Does not change scene geometry.
 const wrap=document.createElement('div');wrap.className='decoration-fence-preview decoration-preview';wrap.setAttribute('role','img');wrap.setAttribute('aria-label',alt);
  const canvas=document.createElement('canvas');canvas.className='decoration-fence-canvas';canvas.width=720;canvas.height=300;
 const post=document.createElement('img'),rail=document.createElement('img');
 const paint=()=>{
  if(!post.complete||!rail.complete||post.naturalWidth<=0||rail.naturalWidth<=0)return;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  // Fit three full posts + two dual-rail spans with padding; scale from sprite aspect.
  const pad=20,postW=48,postH=postW*(post.naturalHeight/post.naturalWidth);
  const usableH=canvas.height-pad*2,scale=Math.min(1,usableH/postH),drawW=postW*scale,drawH=postH*scale;
  const lift=22*scale,railGap=[36*scale,62*scale],railThick=14*scale;
  const spanX=canvas.width-pad*2-drawW,baseY=pad;
  const placed:[[number,number],[number,number],[number,number]]=[[pad+drawW/2,baseY],[pad+drawW/2+spanX/2,baseY+lift],[pad+drawW/2+spanX,baseY+lift*2]];
  for(let i=1;i<placed.length;i++){
   const a=placed[i-1],b=placed[i];
   for(const height of railGap){
    ctx.save();ctx.translate(a[0],canvas.height-a[1]-height);ctx.rotate(Math.atan2(a[1]-b[1],b[0]-a[0]));
    ctx.drawImage(rail,0,-railThick/2,Math.hypot(b[0]-a[0],b[1]-a[1]),railThick);ctx.restore();
   }
  }
  for(const [x,y] of placed)ctx.drawImage(post,x-drawW/2,canvas.height-y-drawH,drawW,drawH);
 };
 post.onload=paint;rail.onload=paint;post.onerror=()=>{};rail.onerror=()=>{};
 post.src=`/assets/${postPath}`;rail.src=`/assets/${railPath}`;
 if(post.complete&&rail.complete)paint();
 wrap.append(canvas);return{root:wrap,images:[post,rail]};
}
function renderBuildingDecorations(panel:HTMLElement,category:Exclude<DecorationTab,'background'>,focusKey?:string){
 const items=buildingDecorationItems(own,category);
 if(!items.length){panel.append(text('p','Nenhuma decoração disponível nesta categoria.','muted'));return;}
 decorationIndex=((decorationIndex%items.length)+items.length)%items.length;
 const item=items[decorationIndex];
 const carousel=document.createElement('section');carousel.className='decoration-carousel';carousel.setAttribute('aria-roledescription','carrossel');carousel.setAttribute('aria-label',decorationTabLabel(category));carousel.tabIndex=0;
 const multi=items.length>1;
 const move=(step:number)=>{if(!multi)return;decorationIndex=(decorationIndex+step+items.length)%items.length;decorationConfirm='';decorations(false,step<0?'decoration-prev':'decoration-next');};
 carousel.onkeydown=(event:KeyboardEvent)=>{if(!multi)return;if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();move(event.key==='ArrowLeft'?-1:1);}};
 const stage=document.createElement('div');stage.className=`decoration-stage${multi?'':' is-single'}`;
 const prev=button('‹',()=>move(-1),stage,'decoration-prev');prev.className='decoration-arrow';prev.setAttribute('aria-label','Item anterior');prev.hidden=!multi;prev.disabled=!multi;
 const currentOwner=own?.owner??'';
 const previewKey=item.preview.kind==='fence'?`fence:${item.preview.post}|${item.preview.rail}`:`building:${item.preview.path}`;
 const previewAlt=item.preview.kind==='fence'?`${item.name}, cerca`:item.name;
 const placeholder=document.createElement('div');placeholder.className='decoration-preview-placeholder';placeholder.setAttribute('role','img');placeholder.setAttribute('aria-label','Prévia carregando');
 let shown:HTMLElement=placeholder;stage.append(shown);
 const previewStatus=document.createElement('div');previewStatus.className='decoration-preview-status';previewStatus.setAttribute('role','status');previewStatus.textContent='Carregando prévia…';stage.append(previewStatus);
 const next=button('›',()=>move(1),stage,'decoration-next');next.className='decoration-arrow';next.setAttribute('aria-label','Próximo item');next.hidden=!multi;next.disabled=!multi;
 carousel.append(stage);panel.append(carousel);
 const panelGeneration=dialogGeneration;
 const current=()=>dialogGeneration===panelGeneration&&modal.open&&content.contains(stage)&&own?.owner===currentOwner&&decorationTab===category;
 const showNode=(node:HTMLElement)=>{if(!current())return;node.setAttribute('aria-label',previewAlt);shown.replaceWith(node);shown=node;decorationVisiblePath=previewKey;decorationVisibleOwner=currentOwner;decorationVisibleImage=undefined;decorationFencePreview=item.preview.kind==='fence'?node:undefined;previewStatus.hidden=true;};
 const load=()=>{
  previewStatus.className='decoration-preview-status';previewStatus.replaceChildren(document.createTextNode('Carregando prévia…'));previewStatus.hidden=false;
  if(item.preview.kind==='fence'){
   decorationPreviewRequest.cancel();
   const preview=fencePreviewNode(item.preview.post,item.preview.rail,previewAlt);
   // Show the composed fence immediately; individual img loads paint in place.
   showNode(preview.root);
   let pending=preview.images.length,failed=false;
   const settle=()=>{if(!current()||pending>0)return;if(!failed)return;previewStatus.className='decoration-preview-status is-error';previewStatus.hidden=false;previewStatus.replaceChildren(document.createTextNode('Não foi possível carregar a imagem. '));button('Tentar novamente',load,previewStatus);};
   for(const image of preview.images){
    if(image.complete&&image.naturalWidth>0){pending--;continue;}
    image.onload=()=>{pending--;settle();};
    image.onerror=()=>{failed=true;pending--;settle();};
   }
   settle();
   return;
  }
  const path=`/assets/${item.preview.path}`;
  void decorationPreviewRequest.show(path,image=>{
   if(!current())return;image.className='decoration-preview';image.alt=previewAlt;showNode(image);decorationVisibleImage=image;
  },()=>{if(!current())return;previewStatus.className='decoration-preview-status is-error';previewStatus.replaceChildren(document.createTextNode('Não foi possível carregar a imagem. '));button('Tentar novamente',load,previewStatus);});
 };
 if(decorationVisibleOwner===currentOwner&&decorationVisiblePath===previewKey&&(item.preview.kind==='fence'?decorationFencePreview:decorationVisibleImage)){
  decorationPreviewRequest.cancel();
  const kept=item.preview.kind==='fence'?decorationFencePreview!:decorationVisibleImage!;
  kept.setAttribute?.(item.preview.kind==='fence'?'aria-label':'alt',previewAlt);shown.replaceWith(kept);shown=kept;previewStatus.hidden=true;
 }else load();
 const heading=document.createElement('div');heading.className='decoration-heading';heading.append(text('h3',item.name),text('span',`${decorationIndex+1} / ${items.length}`,'decoration-count'));
 const status=item.classic?(item.active?'Padrão · Equipado':'Padrão'):item.active?'Equipado':item.owned?'Comprado':item.available?'Não comprado':'Indisponível';
 heading.append(text('span',status,`decoration-status${item.active?' active':''}`));carousel.append(heading);
 const actions=document.createElement('div');actions.className='decoration-actions';
 const pending=!!busy||!!api?.pending;
 const currencyLabel=item.currency==='GREEN'?'verdes':'ouro';
 if(item.active)actions.append(text('span','Esta é a decoração da sua fazenda.','muted'));
 else if(item.classic||item.owned){const apply=button(item.classic?'Aplicar padrão':'Aplicar',()=>{if(pending)return;void action({action:'EQUIP_DECORATION',itemId:item.id,category});},actions,`decoration-apply:${item.id}`);apply.className='decoration-buy';apply.disabled=pending;}
 else if(!item.available)actions.append(text('span','Item indisponível para compra.','muted'));
 else{
  actions.append(text('span',`${depositNumber.format(Number(item.price))} ${currencyLabel}`,'decoration-price'));
  const balance=Number(item.currency==='GREEN'?own?.greenCoins??0:own?.coins??0);
  if(balance<Number(item.price)){const short=button(item.currency==='GREEN'?'Verdes insuficientes':'Ouro insuficiente',()=>{},actions,`decoration-buy:${item.id}`);short.className='decoration-buy';short.disabled=true;}
  else if(decorationConfirm!==item.id){const buy=button(`Comprar e aplicar · ${depositNumber.format(Number(item.price))} ${currencyLabel}`,()=>{if(pending)return;decorationConfirm=item.id;decorations(false,`decoration-confirm:${item.id}`);},actions,`decoration-buy:${item.id}`);buy.className='decoration-buy';buy.disabled=pending;}
  else{
   actions.append(text('strong',`Gastar ${depositNumber.format(Number(item.price))} ${currencyLabel} em ${item.name}? A decoração é aplicada na hora e fica sua.`,'decoration-confirm'));
   const confirm=button('Confirmar compra',()=>{if(pending)return;decorationConfirm='';void action({action:'BUY_DECORATION',itemId:item.id,category,currency:item.currency});},actions,`decoration-confirm:${item.id}`);confirm.className='decoration-buy';confirm.disabled=pending;
   const cancel=button('Cancelar',()=>{decorationConfirm='';decorations(false,`decoration-buy:${item.id}`);},actions,`decoration-cancel:${item.id}`);cancel.disabled=pending;
  }
 }
 carousel.append(actions);void focusKey;
}
// Titles are shown with textContent only: their Unicode art is data, never markup.
function achievements(){
 dialog('Conquistas');refreshDialog=achievements;
 const list=own?.achievements??[],unlockedCount=list.filter(item=>item.unlocked).length;
 const summary=document.createElement('div');summary.className='achievements-summary';
 summary.append(text('strong',`${unlockedCount} de ${list.length} títulos liberados`));
 summary.append(text('span',own?.equippedTitle?`Título ativo: ${own.equippedTitle}`:'Nenhum título ativo','achievements-active'));
 if(own?.equippedTitle){const clear=button('Remover título',()=>void action({action:'CLEAR_TITLE'}),summary,'title-clear');clear.className='achievement-clear';}
 content.append(summary);
 content.append(text('p','Plantio, colheitas, pragas, furtos e verdes gastos contam a partir desta atualização; nível, terrenos e animais usam o estado atual.','muted achievements-note'));
 const categories=new Map<string,{label:string;items:typeof list}>();
 for(const item of list){const group=categories.get(item.category)??{label:item.categoryLabel,items:[]};group.items.push(item);categories.set(item.category,group);}
 for(const [id,group]of categories){
  const section=document.createElement('section');section.className='achievement-category';section.setAttribute('aria-labelledby',`achievement-${id}`);
  const heading=text('h3',group.label,'mission-section-title');heading.id=`achievement-${id}`;section.append(heading);
  for(const item of group.items){
   const card=document.createElement('article');card.className=`achievement-card${item.unlocked?' unlocked':''}`;
   const title=text('strong',item.title,'achievement-title');card.append(title);
   const progress=document.createElement('progress');progress.max=item.target;progress.value=Math.min(item.progress,item.target);progress.setAttribute('aria-label',`${item.title}: ${depositNumber.format(progress.value)} de ${depositNumber.format(item.target)}`);
   card.append(progress,text('span',`${depositNumber.format(progress.value)} / ${depositNumber.format(item.target)}`,'achievement-progress'));
   if(!item.unlocked)card.append(text('span','Bloqueado','achievement-state'));
   else if(own?.equippedTitleId===item.id)card.append(text('span','Equipado','achievement-state equipped'));
   else{const equip=button('Equipar',()=>void action({action:'EQUIP_TITLE',itemId:item.id}),card,`title-equip:${item.id}`);equip.className='achievement-equip';equip.setAttribute('aria-label',`Equipar título ${item.title}`);}
   section.append(card);
  }
  content.append(section);
 }
}
function sectionHeading(label:string){const heading=document.createElement('h3');heading.className='mission-section-title';heading.textContent=label;return heading;}
function missionDescription(id:string){return id==='care'?'Plante, regue, colha ou cuide dos animais.':id==='trade'?'Compre ou venda itens na fazenda.':id==='nature'?'Remova ervas ou insetos nas fazendas de amigos.':id==='animals'?'Alimente com sua ração um animal com fome na fazenda de um amigo.':'Avance esta tarefa para receber a recompensa.';}
function countdownText(showLocalTime=true){const now=new Date(),midnight=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1)),minutes=Math.max(0,Math.ceil((midnight.getTime()-now.getTime())/60_000)),hours=Math.floor(minutes/60),parts=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',hourCycle:'h23'}).formatToParts(midnight),hour=parts.find(part=>part.type==='hour')?.value??'00';return `Novas tarefas diárias em ${hours?`${hours}h `:''}${minutes%60}min${showLocalTime?` (às ${hour}h)`:''}`;}
function countdownNode(compact=false){const timer=text('span','','missions-countdown'),clock=document.createElement('span');clock.className='missions-clock-icon';clock.setAttribute('aria-hidden','true');clock.textContent='◷';timer.dataset.compact=String(compact);timer.append(clock,text('span',countdownText(!compact)));timer.setAttribute('aria-live','off');return timer;}
function updateMissionCountdown(){for(const timer of modal.querySelectorAll<HTMLElement>('.missions-countdown')){const value=timer.lastElementChild;if(value)value.textContent=countdownText(timer.dataset.compact!=='true');}}
function remainingVip(expiresAt?:string){const expiry=Date.parse(expiresAt??'');if(!Number.isFinite(expiry))return '';const minutes=Math.max(0,Math.ceil((expiry-Date.now())/60_000)),days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60);return days?`${days}d ${hours}h restantes`:hours?`${hours}h restantes`:`${minutes%60}min restantes`;}
function missionCard(category:string,titleText:string,description:string,value:number,max:number,reward?:number,kind:RewardKind='green'){const card=document.createElement('article');card.className='mission-card';const heading=document.createElement('div');heading.className='mission-heading';heading.append(text('span',category,'mission-category'),text('strong',titleText));if(reward&&reward>0)heading.append(missionReward(reward,kind));card.append(heading);const detail=text('p','','mission-description');appendKeycaps(detail,description);card.append(detail);const progressRow=document.createElement('div');progressRow.className='mission-progress-row';const progress=document.createElement('progress');progress.max=Math.max(1,max);progress.value=Math.min(value,progress.max);progress.setAttribute('role','progressbar');progress.setAttribute('aria-valuenow',String(progress.value));progress.setAttribute('aria-valuemax',String(progress.max));progress.setAttribute('aria-label',`${titleText}: ${progress.value} de ${progress.max}`);progressRow.append(progress,text('span',`${progress.value} / ${progress.max}`));card.append(progressRow);return card;}
function completedMission(titleText:string,reward:number,kind:RewardKind='green'){const row=document.createElement('article');row.className='mission-card mission-card-completed';const title=document.createElement('strong');const check=text('span','✓','mission-check');check.setAttribute('aria-hidden','true');title.append(check,document.createTextNode(titleText));row.append(title);if(reward<=0)return row;const amount=document.createElement('span');amount.className='mission-completed-reward';amount.append(document.createTextNode(`+${reward} `),rewardIcon(kind),document.createTextNode(' recebido'));row.append(amount);return row;}
type RewardKind='green'|'xp';
// Weekly tasks pay XP, so their chip must never reuse the green-coin icon of the daily ones.
function rewardIcon(kind:RewardKind){const icon=document.createElement('img');icon.src=kind==='xp'?'/assets/classic/icons/xp.png':'/assets/classic/icons/moeda-verde.png';icon.alt=kind==='xp'?'XP':'verdes';return icon;}
function missionReward(value:number,kind:RewardKind='green'){const reward=document.createElement('span');reward.className=`mission-reward mission-reward-${kind}`;reward.append(document.createTextNode(`+${value} `),rewardIcon(kind));return reward;}
function appendKeycaps(parent:HTMLElement,value:string){for(const part of value.split(/\((\d)\)/g)){if(/^\d$/.test(part)){const key=document.createElement('kbd');key.textContent=part;parent.append(key);}else parent.append(document.createTextNode(part));}}
function invitationForm(parent:HTMLElement){
 const input=document.createElement('input');input.placeholder='Cole o código de convite';input.setAttribute('aria-label','Código de convite');input.value=sessionStorage.getItem('colheita:invitation')??'';parent.append(input);
 button('Aceitar convite',async()=>{await acceptInvitation(input.value.trim(),dialogGeneration,modal.open);},parent);
}
function setLoginStep(step:'login'|'invite',name=''){
 const loginStep=element('login-step'),inviteStep=element('invite-step'),target=step==='invite'?inviteStep:loginStep,current=step==='invite'?loginStep:inviteStep;
 if(step==='invite')element('invite-greeting').textContent=`Olá, ${name||'fazendeiro'}!`;
 window.clearTimeout(loginTransitionTimer);
 if(!target.hidden){current.hidden=true;current.classList.remove('is-exiting','is-entering');target.classList.remove('is-exiting','is-entering');return;}
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){current.hidden=true;current.classList.remove('is-exiting');target.hidden=false;target.classList.remove('is-entering');return;}
 current.classList.add('is-exiting');target.hidden=false;target.classList.add('is-entering');window.requestAnimationFrame(()=>target.classList.remove('is-entering'));
 loginTransitionTimer=window.setTimeout(()=>{current.hidden=true;current.classList.remove('is-exiting');target.classList.remove('is-entering');},200);
}
function setupLoginInvitation(){
 const form=element<HTMLFormElement>('login-invite-form'),input=element<HTMLInputElement>('login-invite-code'),submit=element<HTMLButtonElement>('login-invite-submit'),label=element('login-invite-label'),error=element('login-invite-error');
 input.value=sessionStorage.getItem('colheita:invitation')??'';submit.disabled=!input.value.trim();input.oninput=()=>{submit.disabled=!input.value.trim()||submit.getAttribute('aria-busy')==='true';error.hidden=true;};
 form.onsubmit=async event=>{event.preventDefault();const code=input.value.trim();if(!code||submit.disabled)return;const generation=sessionGeneration;error.hidden=true;submit.disabled=true;submit.setAttribute('aria-busy','true');label.textContent='Validando…';
  const accepted=await acceptInvitation(code,0,false,()=>{error.hidden=false;});if(generation!==sessionGeneration)return;submit.removeAttribute('aria-busy');label.textContent='Aceitar convite';submit.disabled=!input.value.trim();if(!accepted)error.hidden=false;
 };
 element<HTMLButtonElement>('login-switch-account').onclick=()=>void logout();
}
async function acceptInvitation(code:string,panelGeneration:number,closeOnSuccess:boolean,onError?:()=>void):Promise<boolean>{
 if(!api){if(onError)onError();else notify('Entre antes de aceitar o convite.');return false;}
 const client=api,generation=sessionGeneration;
 try{await client.mutate('/v1/friend-invitations/accept',{code});if(generation!==sessionGeneration)return false;await refresh(true);if(generation!==sessionGeneration)return false;await migrateAvatar();if(generation!==sessionGeneration)return false;if(own&&closeOnSuccess&&modal.open&&dialogGeneration===panelGeneration)modal.close();return true;}
 catch(error){if(generation!==sessionGeneration)return false;if(onError)onError();else handleError(error);return false;}finally{syncPending();}
}
// Name, VIP badge and public title are rebuilt together, so a list refresh never drops the title.
function friendIdentity(identity:HTMLElement,friend:Friend){const name=document.createElement('strong');name.textContent=friend.name;if(friend.vipActive)name.append(vipBadge());identity.replaceChildren(name);if(friend.equippedTitle)identity.append(text('small',friend.equippedTitle,'player-title'));}
async function friends(){
 if(!api)return;const client=api,generation=sessionGeneration;dialog('Amigos');const panelGeneration=dialogGeneration;
 const invites=document.createElement('section');invites.className='invite-card';const title=document.createElement('h3');title.textContent='Convidar ou adicionar amigo';invites.append(title);paragraph('Crie um link válido por sete dias ou aceite um convite recebido.',invites);button('Criar convite',async()=>{
  try{const reply=await client.mutate('/v1/friend-invitations',{});if(generation!==sessionGeneration)return;let result=invites.querySelector<HTMLElement>('.invite-result');if(!result){result=document.createElement('div');result.className='invite-result';invites.append(result);}result.replaceChildren();const code=document.createElement('strong');code.textContent=reply.code??'';code.id='invite-code';const url=new URL(location.origin);url.searchParams.set('invite',reply.code??'');const link=document.createElement('a');link.href=url.href;link.textContent='Abrir link de convite';const expiry=document.createElement('span');expiry.textContent='Expira em sete dias · uso único';result.append(code,link,expiry);}
  catch(error){handleError(error);}finally{syncPending();}
 },invites);invitationForm(invites);content.append(invites);
 const heading=document.createElement('h3');heading.className='friends-title';heading.textContent='Seus amigos';content.append(heading);const listPanel=document.createElement('div');listPanel.className='friend-list';listPanel.tabIndex=-1;content.append(listPanel);
 let friendRefresh=0;
 refreshDialog=()=>{const request=++friendRefresh;void client.get<Friend[]>('/v1/friends').then(list=>{if(generation!==sessionGeneration||dialogGeneration!==panelGeneration||!modal.open||request!==friendRefresh)return;for(const row of Array.from(listPanel.children)){const identity=row.children[1] as HTMLElement|undefined,friend=list.find(item=>item.id===(row as HTMLElement).dataset.friendId);if(identity&&friend)friendIdentity(identity,friend);}}).catch(()=>{});};
 try{const list=await client.get<Friend[]>('/v1/friends');if(generation!==sessionGeneration||dialogGeneration!==panelGeneration||!modal.open)return;for(const friend of list){const row=document.createElement('article');row.className='friend-card';row.dataset.friendId=friend.id;const badge=friendAvatar(friend);const identity=document.createElement('div');identity.className='friend-identity';friendIdentity(identity,friend);row.append(badge,identity);button('Visitar fazenda',async()=>{const navigation=++navigationGeneration;try{const farm=await client.get<Farm>(`/v1/farms/${friend.id}/visit`);if(generation!==sessionGeneration||navigation!==navigationGeneration||dialogGeneration!==panelGeneration||!modal.open)return;visited=farm;tool='CURSOR';render();modal.close();}catch(error){handleError(error);}},row);listPanel.append(row);}if(!list.length)paragraph('Nenhum amigo adicionado ainda.',listPanel);
 }
 catch(error){handleError(error);}
}
function presentGift(friend:Friend){
 if(!api||!own||busy)return;let savedGift:CommandFields|undefined;if(api.pending){try{const pending=api.pending;if(pending.path!=='/v1/gifts')return;const body=JSON.parse(pending.body);if(body.recipientId!==friend.id){notify('Há um presente pendente para outro amigo. Recupere o resultado em Presentear, na fazenda dele.');return;}savedGift=body;}catch{return;}}
 dialog('Presentear');const client=api,session=sessionGeneration,panel=dialogGeneration,recipientId=friend.id;
 const state:GiftComposerState={phase:'loading',cropId:savedGift?.cropId as string??catalog.crops.find(c=>c.acquisitionSource!=='LOGIN_REWARD'&&giftLimit(own?.seedCounts?.[c.id]??0)>0)?.id??'',quantity:savedGift?.quantity as number??1,seedCounts:{...(own.seedCounts??{})},gifts:null,canSend:false,message:savedGift?'Um envio anterior ainda aguarda confirmação.':''};
 const ctx:{client:ApiClient;session:number;dialog:number;recipientId:string;friend:Friend;state:GiftComposerState;reload?:()=>void;paint?:()=>void;recipientLevel?:number}={client,session,dialog:panel,recipientId,friend,state};giftContext=ctx;
 const current=()=>giftContext===ctx&&api===client&&sessionGeneration===session&&dialogGeneration===panel&&modal.open&&element('modal-title').textContent==='Presentear';let initialized=false;
 const paint=()=>{if(current())renderGiftComposer(content,modalFooter,catalog,ctx.friend,state,{selectSeed(id){const crop=catalog.crops.find(c=>c.id===id);if(state.phase!=='ready'||!crop||crop.acquisitionSource==='LOGIN_REWARD'||(state.seedCounts[id]??0)<=0)return;state.cropId=id;state.quantity=1;evaluate();paint();},setQuantity(value){if(state.phase!=='ready')return;const limit=giftLimit(state.seedCounts[state.cropId]??0);state.quantity=Math.max(1,Math.min(limit,value));evaluate();paint();},send(){void send();},cancel(){if(state.phase!=='sending'&&current())leaveGift();},retry(){if(client.pending?.path==='/v1/gifts'&&JSON.parse(client.pending.body).recipientId===recipientId)void retryPending(ctx);else void loadData(true);},retryLoad(){void loadData(true);}});};ctx.paint=paint;
 const cooldown=()=>state.gifts?.sent.some(g=>g.recipientId===recipientId&&Date.now()-Date.parse(g.createdAt)<86_400_000)??false;
 const evaluate=()=>{const crop=catalog.crops.find(c=>c.id===state.cropId),stock=state.seedCounts[state.cropId]??0;state.blockedReason=!state.gifts?'Carregando disponibilidade.':client.pending?'Resolva o envio pendente antes de iniciar outro presente.':crop?.acquisitionSource==='LOGIN_REWARD'?'Sementes do calendário não podem ser presenteadas.':cooldown()?'Você já presenteou este amigo nas últimas 24 horas.':crop?.vipOnly&&!ctx.friend.vipActive?`${crop.name} exige VIP ativo do seu amigo.`:crop&&typeof ctx.recipientLevel==='number'&&crop.requiredLevel>ctx.recipientLevel?`Seu amigo precisa alcançar o nível ${crop.requiredLevel} para receber ${crop.name}.`:stock<=0?'Esta semente não está mais disponível.':undefined;state.canSend=state.phase==='ready'&&!state.blockedReason&&!!crop&&crop.acquisitionSource!=='LOGIN_REWARD'&&Number.isInteger(state.quantity)&&state.quantity>=1&&state.quantity<=giftLimit(stock)&&!client.pending&&!client.busy&&!busy;};
 refreshDialog=()=>{if(!current()||!own)return;state.seedCounts={...(own.seedCounts??{})};if(!state.pending&&state.phase!=='sending'&&state.phase!=='unknown'){if(state.cropId&&(state.seedCounts[state.cropId]??0)<=0){state.cropId='';state.quantity=1;}else if(state.cropId)state.quantity=Math.min(state.quantity,giftLimit(state.seedCounts[state.cropId]??0)||1);}evaluate();paint();};
 const loadData=async(retry:boolean)=>{if(!current())return;if(retry){state.phase='loading';state.message='Revalidando estoque e disponibilidade…';paint();}try{
   const [gifts,me,target]=await Promise.all([client.get<Gifts>('/v1/gifts'),client.get<Farm>('/v1/me/farm'),client.get<Farm>(`/v1/farms/${recipientId}/visit`)]);
   if(!current())return;if(target.owner!==recipientId)throw new Error('Não foi possível confirmar a fazenda deste amigo.');
   if(me.owner!==own?.owner)throw new Error('Não foi possível confirmar seu estoque.');updateOwnFarm(me);ctx.friend={...ctx.friend,vipActive:target.vipActive};ctx.recipientLevel=target.level;state.seedCounts={...(own?.seedCounts??me.seedCounts??{})};state.gifts=gifts;const pending=client.pending;state.pending=pending?.path==='/v1/gifts'&&JSON.parse(pending.body).recipientId===recipientId;if(state.pending){state.phase='unknown';state.message='Um envio anterior ainda aguarda confirmação. Recuperar consulta o mesmo pedido; sair não desfaz o envio.';}else{state.phase='ready';state.message=undefined;}const selected=catalog.crops.find(c=>c.id===state.cropId);if(!pending&&(!selected||(state.seedCounts[state.cropId]??0)<=0)){if(!initialized){state.cropId=catalog.crops.find(c=>c.acquisitionSource!=='LOGIN_REWARD'&&(state.seedCounts[c.id]??0)>0)?.id??'';state.quantity=1;}else{state.cropId='';state.quantity=1;}}if(!pending)state.quantity=Math.min(state.quantity,giftLimit(state.seedCounts[state.cropId]??0)||1);initialized=true;evaluate();paint();
  }catch(error){if(!current())return;state.phase='load-error';state.pending=client.pending?.path==='/v1/gifts'&&JSON.parse(client.pending.body).recipientId===recipientId;state.canSend=false;state.message=error instanceof Error?`Não foi possível revalidar estoque e requisitos: ${error.message}`:'Não foi possível carregar os presentes.';paint();}};
 ctx.reload=()=>void loadData(true);
 const send=async()=>{if(!current()||state.phase!=='ready'||!state.canSend||client.pending||client.busy||busy||!navigator.onLine)return;if(!state.gifts)return;const crop=catalog.crops.find(c=>c.id===state.cropId),quantity=state.quantity;if(!crop||quantity<1||quantity>giftLimit(state.seedCounts[crop.id]))return;evaluate();if(!state.canSend)return;
   state.phase='sending';state.canSend=false;state.message=undefined;busy=true;modal.setAttribute('closedby','none');element<HTMLButtonElement>('close-modal').disabled=true;paint();
   try{const reply=await client.mutate('/v1/gifts',{recipientId,cropId:crop.id,quantity});if(!current())return;if(reply.farm)updateOwnFarm(reply.farm);if(reply.result?.success){leaveGift(reply.result.message);return;}state.message=reply.result?.message??'O presente não foi enviado.';state.phase='ready';await loadData(true);if(current()&&(state.phase as string)!=='load-error'){state.message=reply.result?.message??state.message;paint();}}
   catch(error){if(!current())return;state.phase=(client.pending as {path:string}|null)?.path==='/v1/gifts'?'unknown':'ready';state.pending=state.phase==='unknown';state.message=error instanceof Error?error.message:'Não foi possível confirmar o presente.';if(state.phase==='unknown')state.message+=' O envio já foi iniciado; sair não desfaz a tentativa. Recuperar resultado usa o mesmo pedido.';state.canSend=false;paint();if((state.phase as string)==='ready'){await loadData(true);if(current()&&(state.phase as string)!=='load-error'){state.message=error instanceof Error?error.message:'O servidor recusou o presente.';paint();}}}
   finally{if(sessionGeneration===session){busy=false;modal.removeAttribute('closedby');element<HTMLButtonElement>('close-modal').disabled=false;if(current()&&state.phase==='ready'){evaluate();paint();}syncPending();}}
 };
 paint();void loadData(false);
}
async function migrateAvatar(){const migration=own&&avatarImport(avatarStore,avatarUser,own.avatarSelected,googlePhoto);if(migration)await action(migration);}
/** A finger tap is for inspection, independent of which farm tool is selected. */
function handleAnimalClick(id:string,pointerType:string){
 if(pointerType==='touch'){playAnimalSound(id);animalPopup(id);return;}
 const command=animalClickCommand(id,!!visited);
 if(command)void action(command);else animalPopup(id);
}
async function connect(user:string,token:()=>Promise<string>,photo?:unknown,displayName=''){
 shownBites.clear();shopQuantities.clear();pendingUpdateNotes=[];shownUpdateNotes.clear();notesOwner='';sessionGeneration++;navigationGeneration++;busy=false;stopSocialClock();socialSyncedOwner='';socialInFlightAction=undefined;music?.pause();music=undefined;musicTrack='';own=undefined;visited=undefined;ownServerClock=undefined;stopCalendar();closeScene();const generation=sessionGeneration;
 api=new ApiClient(config.api,user,token,sessionStorage);syncPending();
 avatarUser=`${config.api}:${user}`;void connectPush(avatarUser,api).catch(()=>{});googlePhoto=googleAvatar(photo);avatarChoice='classic';loadAudioSettings();
 scene=new Scene(element<HTMLCanvasElement>('farm'),catalog,tile=>{if(healthPinned&&!(tool==='CURSOR'&&tile.cropId))closeHealth();void tileAction(tile);},handleAnimalClick,health,syncMusic,()=>{if(healthPinned)closeHealth();},(id,point)=>{if(id&&point){playAnimalSound(id);animalTooltip(id,point);}else animalTooltip(null);},()=>tool==='CURSOR');
syncMobileCamera();
sceneResize=new ResizeObserver(()=>{layoutHud();health(healthTile,healthPoint,'resize');});for(const id of ['farm','farm-header','tools-bar','tool-tray','notice'])sceneResize.observe(element(id));
 try{await refresh();if(generation===sessionGeneration)await migrateAvatar();if(generation===sessionGeneration&&!own)setLoginStep('invite',displayName||user);}
 catch(error){handleError(error);}
}
async function start(){
 login.replaceChildren();
 setupLoginInvitation();const loginError=element('login-error');loginError.hidden=true;element('login-invite-error').hidden=true;
 let googleButton:HTMLButtonElement;
 googleButton=button('Entrar com Google',async()=>{
   if(!supabase)return;
   loginError.hidden=true;googleButton.disabled=true;googleButton.setAttribute('aria-busy','true');googleLabel.textContent='Entrando…';
   try{const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin}});if(error)throw error;}
   catch{googleButton.disabled=false;googleButton.removeAttribute('aria-busy');googleLabel.textContent='Entrar com Google';loginError.hidden=false;}
  },login);
 googleButton.className='login-google';
 const googleMark=document.createElement('span');googleMark.className='login-google-mark';googleMark.setAttribute('aria-hidden','true');
 const logo=document.createElementNS('http://www.w3.org/2000/svg','svg');logo.setAttribute('viewBox','0 0 24 24');
 for(const [fill,path]of [['#4285F4','M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.88c2.27-2.09 3.56-5.17 3.56-8.64z'],['#34A853','M12 24c3.24 0 5.95-1.08 7.93-2.92l-3.88-3c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.1-6.72-4.94H1.27v3.09A12 12 0 0 0 12 24z'],['#FBBC05','M5.28 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.27a12 12 0 0 0 0 10.76l4.01-3.09z'],['#EA4335','M12 4.77c1.76 0 3.34.6 4.58 1.8L20 3.15C17.95 1.24 15.24 0 12 0 7.31 0 3.23 2.69 1.27 6.62l4.01 3.09c.95-2.84 3.6-4.94 6.72-4.94z']] as const){const shape=document.createElementNS('http://www.w3.org/2000/svg','path');shape.setAttribute('fill',fill);shape.setAttribute('d',path);logo.append(shape);}
 googleMark.append(logo);const spinner=document.createElementNS('http://www.w3.org/2000/svg','svg');spinner.classList.add('login-spinner');spinner.setAttribute('viewBox','0 0 24 24');spinner.setAttribute('aria-hidden','true');const ring=document.createElementNS('http://www.w3.org/2000/svg','circle');ring.setAttribute('cx','12');ring.setAttribute('cy','12');ring.setAttribute('r','9');spinner.append(ring);const googleLabel=document.createElement('span');googleLabel.className='login-google-label';googleLabel.textContent='Entrar com Google';googleButton.replaceChildren(googleMark,spinner,googleLabel);
 if(!supabase){googleButton.disabled=true;googleButton.title='Login Google indisponível em desenvolvimento.';}
 showConnection('Conectando à fazenda… O primeiro acesso pode levar cerca de um minuto.');
 try{
  const response=await fetch(config.api+'/health',{signal:AbortSignal.timeout(65_000),cache:'no-store'});if(!response.ok)throw new Error('Servidor indisponível.');const health=await response.json();
  catalog=await (await fetch(config.api+'/v1/catalog',{signal:AbortSignal.timeout(65_000)})).json();selectedSeed=catalog.crops[0]?.id??selectedSeed;
  showConnection();
  if(config.development){if(!health.development)throw new Error('Contas locais exigem servidor de desenvolvimento.');const tests=document.createElement('div');tests.className='login-test-group';const caption=document.createElement('span');caption.className='login-test-label';caption.textContent='Modo de teste';tests.append(caption);const actions=document.createElement('div');actions.className='login-test-actions';for(const name of ['Alice','Bob']){const testButton=button(`Testar como ${name}`,async()=>{sessionStorage.setItem('colheita:local-user',name);await connect(name.toLowerCase(),async()=>`dev-${name.toLowerCase()}`,undefined,name);},actions);testButton.className='login-test-button';}tests.append(actions);login.append(tests);const previous=sessionStorage.getItem('colheita:local-user');if(previous==='Alice'||previous==='Bob')await connect(previous.toLowerCase(),async()=>`dev-${previous.toLowerCase()}`,undefined,previous);}
  else{
   const {data,error}=await supabase!.auth.getSession();if(error)throw error;
   if(data.session){const userId=data.session.user.id,metadata=data.session.user.user_metadata;const displayName=String(metadata?.full_name??metadata?.name??data.session.user.email?.split('@')[0]??'Fazendeiro');await connect(userId,async()=>{const {data,error}=await supabase!.auth.getSession();if(error||!data.session||data.session.user.id!==userId)throw new ApiError(401,'Entre novamente com a mesma conta para continuar.');return data.session.access_token;},metadata?.avatar_url??metadata?.picture,displayName);}else await suspendPush().catch(()=>{});
  }
 }catch(error){showConnection();notify(error instanceof Error?error.message:'Servidor indisponível.');button('Tentar conectar novamente',start,login);}
}
element('notifications').onclick=notifications;element('events').onclick=()=>events();
element('shop').onclick=()=>shop();element('deposit').onclick=deposit;element('missions').onclick=missions;element('achievements').onclick=achievements;element('decorations').onclick=()=>decorations(true);element('friends').onclick=()=>void friends();
element('home').onclick=()=>{navigationGeneration++;visited=undefined;tool='PLOW';render();};element('gift-visit').onclick=giftVisited;element('settings').onclick=()=>shortcutPanel('Ajustes',settings);element('close-modal').onclick=()=>{if(element('modal-title').textContent==='Presentear'){closeGiftComposer();return;}modal.close();showUpdateNotes();};
modal.addEventListener('cancel',event=>{if(element('modal-title').textContent!=='Presentear')return;event.preventDefault();closeGiftComposer();});
modal.addEventListener('close',showUpdateNotes);
element('farm').addEventListener('camerachange',()=>health(healthTile,healthPoint,'resize'));
element('retry').onclick=()=>retryPending();
window.addEventListener('offline',()=>{invalidateSocialClock();showConnection('Sem conexão. Reconecte antes de agir.');});
window.addEventListener('online',()=>{invalidateSocialClock();void refresh();if(api)void reconcilePush(avatarUser,api).catch(()=>{});});
document.addEventListener('pointerdown',event=>{if(healthPinned&&!['farm','plant-health','tools-bar','tool-tray','farm-header'].some(id=>element(id).contains(event.target as Node)))closeHealth();});
modal.addEventListener('close',()=>{stopEvents();if(element('modal-title').textContent==='Eventos')stopCalendar();health(healthTile,healthPoint);window.clearInterval(missionsTimer);missionsTimer=undefined;});
document.addEventListener('keydown',event=>{if(!own||event.repeat||event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement||(event.target as HTMLElement)?.tagName==='TEXTAREA')return;const shortcut=gameShortcut(event.key,!!visited);if(!shortcut)return;if(shortcut.action==='tool'){if(!modal.open)pickTool(shortcut.tool);return;}if(shortcut.action==='shop')shortcutPanel('Loja',()=>shop());else if(shortcut.action==='deposit')shortcutPanel('Depósito',deposit);else if(shortcut.action==='missions')shortcutPanel('Tarefas',missions);else if(shortcut.action==='plots')shortcutPanel('Terras da fazenda',tileList);else if(shortcut.action==='music')toggleMusic();else if(shortcut.action==='effects')toggleEffects();});
document.addEventListener('visibilitychange',()=>{syncMusic();invalidateSocialClock();if(!document.hidden)void refresh();});
window.addEventListener('pageshow',()=>{invalidateSocialClock();if(own)void refresh();});
window.setInterval(()=>{if(!document.hidden)void refresh();},30_000);
void start();

function eventNow(){return ownServerClock?.owner===own?.owner?ownServerClock!.server+performance.now()-ownServerClock!.client:Number.NaN;}
/** The start and the end of the same event share its ID, so each boundary reloads once by its own key. */
function boundaryKey(event:SundayHarvestEvent){return `${event.id}:${event.state==='UPCOMING'?'start:'+event.startsAt:'end:'+event.endsAt}`;}
function stopEvents(){window.clearInterval(eventsTimer);eventsTimer=undefined;eventsBoundary='';eventsRoot=undefined;}
/** Eventos holds the temporary events and the permanent Calendário Diário; each tab owns its timer. */
function events(tab:'events'|'calendar'='events'){
 dialog('Eventos');const tabs=document.createElement('div'),body=document.createElement('div'),panel=dialogGeneration;
 tabs.className='tabs events-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Eventos');body.id='events-tab-panel';body.setAttribute('role','tabpanel');
 const items=[['events','Eventos ativos'],['calendar','Calendário Diário']] as const;
 const show=(next:'events'|'calendar',focus=false)=>{
  if(panel!==dialogGeneration||!modal.open)return;stopEvents();stopCalendar();refreshDialog=undefined;
  for(const tabButton of Array.from(tabs.children) as HTMLButtonElement[]){const selected=tabButton.dataset.tab===next;tabButton.setAttribute('aria-selected',String(selected));tabButton.tabIndex=selected?0:-1;if(selected&&focus)tabButton.focus();}
  body.replaceChildren();body.setAttribute('aria-labelledby',`events-tab-${next}`);if(next==='calendar')calendarTab(body);else eventsTab(body);
 };
 for(const [id,label]of items){const tabButton=button(label,()=>show(id,true),tabs,`events-tab:${id}`);tabButton.className='shop-tab';tabButton.id=`events-tab-${id}`;tabButton.dataset.tab=id;tabButton.setAttribute('role','tab');tabButton.setAttribute('aria-controls','events-tab-panel');}
 enableTabNavigation(tabs);content.append(tabs,body);show(tab);
}
function eventsTab(root:HTMLElement){
 const session=sessionGeneration,panel=dialogGeneration,client=api,current=()=>session===sessionGeneration&&panel===dialogGeneration&&modal.open&&eventsRoot===root;eventsRoot=root;
 const paint=()=>{if(current())renderEvents(root,own?.sundayHarvestEvent,catalog,eventNow());};
 // No manual button: the schedule reloads when the tab opens without data and at each start/end boundary.
 const reload=async()=>{if(!client)return;try{const farm=await client.get<Farm>('/v1/me/farm');if(!current())return;updateOwnFarm(farm);render();paint();}catch{if(current()){paint();paragraph('Não foi possível atualizar os eventos. A programação tenta de novo sozinha.',root);}}};
 refreshDialog=paint;paint();
 eventsTimer=window.setInterval(()=>{if(!current()){stopEvents();return;}const countdown=root.querySelector<HTMLElement>('.event-countdown');if(countdown)countdown.textContent=eventCountdown(eventStatus(own?.sundayHarvestEvent,eventNow()));const event=own?.sundayHarvestEvent,now=eventNow();if(event&&((event.state==='UPCOMING'&&now>=Date.parse(event.startsAt))||(event.state==='ACTIVE'&&now>=Date.parse(event.endsAt)))&&eventsBoundary!==boundaryKey(event)){eventsBoundary=boundaryKey(event);void reload();}},1000);
 if(!own?.sundayHarvestEvent)void reload();
}

function notifications(){
 if(!own)return;dialog('Notificações');refreshDialog=notifications;
 renderNotifications(content,own.notifications??[],id=>{void action({action:'READ_NOTIFICATION',itemId:id});},()=>{void action({action:'READ_ALL_NOTIFICATIONS'});},id=>{void action({action:'DISMISS_NOTIFICATION',itemId:id});},()=>{void action({action:'DISMISS_READ_NOTIFICATIONS'});});
}

window.visualViewport?.addEventListener('resize',()=>health(healthTile,healthPoint,'resize'));
window.visualViewport?.addEventListener('scroll',()=>health(healthTile,healthPoint,'resize'));

element('plant-health').addEventListener('pointerleave',()=>{if(!healthPinned)closeHealth();});
