import test from 'node:test';
import assert from 'node:assert/strict';
import {ApiClient, ApiError, acceptFarm} from '../src/api.ts';

function memory() { const entries = new Map(); return { getItem: k => entries.get(k) ?? null, setItem: (k,v) => entries.set(k,v), removeItem: k => entries.delete(k) }; }

test('an unconfirmed social attempt keeps the same receipt until its snapshot and result arrive',async()=>{
 let confirmed=false;const bodies=[];
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url,init)=>{
  if(url.endsWith('/v1/request-id'))return new Response('{"requestId":"social-receipt"}');
  bodies.push(init.body);return new Response(JSON.stringify(confirmed?{result:{success:false},farm:{owner:'alice',revision:'2'}}:{}));
 });
 await assert.rejects(api.mutate('/v1/farms/bob/visit-actions',{action:'STEAL'}));assert.ok(api.pending);
 confirmed=true;await api.retry();assert.equal(api.pending,null);assert.equal(bodies[0],bodies[1]);
});
test('a diagnostic logger failure cannot turn a confirmed action into an unknown result',async()=>{
 const previous=console.debug;console.debug=()=>{throw new Error('logger unavailable');};
 try{
  const api=new ApiClient('https://example.invalid','alice',async()=>'token',memory(),async(url)=>new Response(
   url.endsWith('/v1/request-id')?'{"requestId":"id"}':'{"result":{"success":true}}',{headers:{'Server-Timing':'auth;dur=1'}}));
  assert.equal((await api.mutate('/v1/me/actions',{action:'PLOW'})).result.success,true);assert.equal(api.pending,null);
 }finally{console.debug=previous;}
});
test('timing diagnostics contain durations and action but no credentials, request body or player id',async()=>{
 const logs=[],previous=console.debug;console.debug=(...args)=>logs.push(args);
 try{
  const api=new ApiClient('https://example.invalid','private-user',async()=>'private-token',memory(),async(url)=>
   new Response(url.endsWith('/v1/request-id')?'{"requestId":"private-request"}':'{}',{headers:{'Server-Timing':'auth;dur=20, db;dur=100'}}));
  await api.mutate('/v1/farms/00000000-0000-0000-0000-000000000002/visit-actions',{action:'LOVE',itemId:'amor'});
  const output=JSON.stringify(logs);
  assert.match(output,/LOVE/);assert.match(output,/auth;dur=20/);assert.match(output,/durationMs/);
  for(const secret of ['private-token','private-user','private-request','00000000-0000-0000-0000-000000000002','itemId'])assert.equal(output.includes(secret),false);
 }finally{console.debug=previous;}
});
test('a prepared server identifier removes issuance from the action critical path and is single use',async()=>{
 const calls=[],bodies=[];let ids=0;
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url,init)=>{
  calls.push(url);if(url.endsWith('/v1/request-id'))return new Response(JSON.stringify({requestId:`id-${++ids}`}));
  bodies.push(JSON.parse(init.body));return new Response('{}');
 });
 await Promise.all([api.prepareRequestId(),api.prepareRequestId()]);assert.equal(ids,1);
 calls.length=0;await api.mutate('/v1/me/actions',{action:'PLOW'});
 assert.deepEqual(calls,['http://localhost/v1/me/actions']);assert.equal(bodies[0].requestId,'id-1');
 await Promise.all([api.prepareRequestId(),api.prepareRequestId()]);assert.equal(ids,2);
 await api.mutate('/v1/me/actions',{action:'WATER'});assert.equal(ids,2);assert.equal(bodies[1].requestId,'id-2');
});
test('failed preparation can be retried without creating an unknown action',async()=>{
 let fail=true;
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async()=>{
  if(fail)throw new TypeError('offline');return new Response('{"requestId":"fresh"}');
 });
 await assert.rejects(api.prepareRequestId());assert.equal(api.pending,null);
 fail=false;await api.mutate('/v1/me/actions',{action:'PLOW'});assert.equal(api.pending,null);
});
test('an old prepared id is discarded and an unknown POST retry keeps the exact id',async()=>{
 let now=0,ids=0,fail=true;const bodies=[];
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url,init)=>{
  if(url.endsWith('/v1/request-id'))return new Response(JSON.stringify({requestId:`id-${++ids}`}));
  bodies.push(init.body);if(fail)throw new TypeError('offline');return new Response('{}');
 },()=>now);
 await api.prepareRequestId();now=31_000;
 await assert.rejects(api.mutate('/v1/me/actions',{action:'PLOW'}));assert.equal(ids,2);
 now=100_000;await api.prepareRequestId();assert.equal(ids,2);
 fail=false;await api.retry();assert.equal(ids,2);assert.equal(bodies[0],bodies[1]);
 await api.mutate('/v1/me/actions',{action:'WATER'});assert.equal(JSON.parse(bodies[2]).requestId,'id-3');
});
test('unknown purchase result preserves request across reload and blocks new commands', async () => {
 const storage = memory(); const bodies = []; let online = false;
 const send = async (_url, init) => { if (_url.endsWith('/v1/request-id')) return new Response(JSON.stringify({requestId:'019a0000-0000-7000-8000-000000000001'})); bodies.push(init.body); if (!online) throw new TypeError('offline'); return new Response(JSON.stringify({farm:{owner:'alice',revision:'2'}})); };
 const api = new ApiClient('http://localhost', 'alice', async () => 'token', storage, send);
 await assert.rejects(api.mutate('/v1/me/actions',{action:'BUY_SEED',expectedRevision:'1',itemId:'nabo',currency:'GOLD'}));
 assert.ok(api.pending);
 await assert.rejects(api.mutate('/v1/me/actions',{action:'BUY_SEED'}),/pendente/);
 online = true;
 const restored = new ApiClient('http://localhost','alice',async ()=>'token',storage,send);
 await restored.retry(); assert.equal(bodies[0],bodies[1]); assert.equal(restored.pending,null);
 assert.equal(new ApiClient('http://localhost','bob',async ()=>'token',storage,send).pending,null);
});
test('known rejection clears pending but unavailable response preserves it',async()=>{
 const storage=memory(); let status=409;
 const api=new ApiClient('http://localhost','alice',async ()=>'token',storage,async(url)=>url.endsWith('/v1/request-id')?new Response(JSON.stringify({requestId:'019a0000-0000-7000-8000-000000000001'})):new Response('{"error":"revisão"}',{status}));
 await assert.rejects(api.mutate('/v1/me/actions',{})); assert.equal(api.pending,null);
 status=503; await assert.rejects(api.mutate('/v1/me/actions',{})); assert.ok(api.pending);
});
test('gift retry keeps pending when HTTP 200 has no explicit success confirmation',async()=>{
 for(const reply of ['{}','{"result":{}}']){
  const storage=memory();let calls=0;
  const api=new ApiClient('http://localhost','alice',async ()=>'token',storage,async url=>{
   if(url.endsWith('/v1/request-id'))return new Response('{"requestId":"019a0000-0000-7000-8000-000000000001"}');
   calls++;return new Response(reply);
  });
  await assert.rejects(api.mutate('/v1/gifts',{recipientId:'friend',cropId:'turnip',quantity:1}),/confirmou/);
  assert.equal(calls,1);assert.ok(api.pending);assert.equal(JSON.parse(api.pending.body).requestId,'019a0000-0000-7000-8000-000000000001');
 }
});
test('login reward retry keeps pending when HTTP 200 has no explicit success confirmation',async()=>{
 for(const reply of ['{}','{"result":{}}']){
  const storage=memory();let calls=0;
  const api=new ApiClient('http://localhost','alice',async ()=>'token',storage,async url=>{
   if(url.endsWith('/v1/request-id'))return new Response('{"requestId":"019a0000-0000-7000-8000-000000000001"}');
   calls++;return new Response(reply);
  });
  await assert.rejects(api.mutate('/v1/me/actions',{action:'CLAIM_LOGIN_REWARD',expectedRevision:'4'}),/confirmou/);
  assert.equal(calls,1);assert.ok(api.pending);assert.equal(JSON.parse(api.pending.body).requestId,'019a0000-0000-7000-8000-000000000001');
 }
});
test('ambiguous login reward retry reuses the exact action, revision, and request ID',async()=>{
 const storage=memory(),bodies=[];let attempts=0;
 const api=new ApiClient('http://localhost','alice',async ()=>'token',storage,async(url,init)=>{
  if(url.endsWith('/v1/request-id'))return new Response('{"requestId":"019a0000-0000-7000-8000-000000000001"}');
  bodies.push(init.body);if(attempts++===0)throw new TypeError('offline');return new Response('{"result":{"success":true}}');
 });
 await assert.rejects(api.mutate('/v1/me/actions',{action:'CLAIM_LOGIN_REWARD',expectedRevision:'9'}),/offline/);
 assert.ok(api.pending);await api.retry();assert.equal(bodies.length,2);assert.equal(bodies[0],bodies[1]);
 const request=JSON.parse(bodies[0]);assert.equal(request.action,'CLAIM_LOGIN_REWARD');assert.equal(request.expectedRevision,'9');assert.equal(request.requestId,'019a0000-0000-7000-8000-000000000001');assert.equal('day' in request,false);assert.equal('prize' in request,false);
});
test('an old client retry cannot clear a newer stored pending operation',async()=>{
 const storage=memory();let release,online=false;
 const old=new ApiClient('http://localhost','alice',async ()=>'token',storage,async url=>{
  if(url.endsWith('/v1/request-id'))return new Response('{"requestId":"old"}');
  if(!online)throw new TypeError('offline');await new Promise(resolve=>release=resolve);return new Response('{"result":{"success":true}}');
 });
 await assert.rejects(old.mutate('/v1/gifts',{recipientId:'friend',cropId:'turnip',quantity:1}),/offline/);online=true;
 const newer={path:'/v1/gifts',body:'{"requestId":"new","recipientId":"other","cropId":"turnip","quantity":1}'};
 storage.setItem('colheita:pending:http://localhost:alice',JSON.stringify(newer));
 const replay=old.retry();await new Promise(resolve=>setImmediate(resolve));release();await replay;
 assert.deepEqual(JSON.parse(storage.getItem('colheita:pending:http://localhost:alice')),newer);
});
test('an unconfirmed gift reload retries the exact body and requestId',async()=>{
 const storage=memory(),bodies=[];let attempts=0;
 const send=async(url,init)=>{if(url.endsWith('/v1/request-id'))return new Response('{"requestId":"019a0000-0000-7000-8000-000000000001"}');bodies.push(init.body);return new Response(attempts++===0?'{}':'{"result":{"success":true,"message":"Enviado"}}');};
 const first=new ApiClient('http://localhost','alice',async ()=>'token',storage,send);
 await assert.rejects(first.mutate('/v1/gifts',{recipientId:'friend',cropId:'turnip',quantity:2}),/não confirmou/);
 const restored=new ApiClient('http://localhost','alice',async ()=>'token',storage,send);await restored.retry();
 assert.equal(bodies.length,2);assert.equal(bodies[0],bodies[1]);assert.equal(JSON.parse(bodies[1]).requestId,'019a0000-0000-7000-8000-000000000001');assert.equal(restored.pending,null);
});
test('storage removal failure does not drop the in-memory gift receipt',async()=>{
 const storage=memory();let removalFails=false;const original=storage.removeItem;storage.removeItem=key=>{if(removalFails)throw new Error('storage unavailable');original(key);};
 const api=new ApiClient('http://localhost','alice',async ()=>'token',storage,async url=>url.endsWith('/v1/request-id')?new Response('{"requestId":"id"}'):new Response('{"result":{"success":true}}'));
 removalFails=true;await assert.rejects(api.mutate('/v1/gifts',{recipientId:'friend',cropId:'turnip',quantity:1}),/storage unavailable/);assert.ok(api.pending);
});
test('late replay cannot replace a newer farm even beyond safe JS integer',()=>{
 const current={owner:'alice',revision:'9007199254740993'};
 assert.equal(acceptFarm(current,{owner:'alice',revision:'9007199254740992'}),current);
 assert.equal(acceptFarm(current,{owner:'alice',revision:'9007199254740994'}).revision,'9007199254740994');
});

test('equal revisions keep the newest server projection regardless of arrival order',()=>{
 const newer={owner:'alice',revision:'9007199254740993',serverTime:'2026-11-01T12:01:00Z',status:'READY'};
 const older={...newer,serverTime:'2026-11-01T12:00:00Z',status:'PRODUCING'};
 assert.equal(acceptFarm(newer,older),newer);
 assert.equal(acceptFarm(older,newer),newer);
});

test('revision and owner take precedence over projection time',()=>{
 const current={owner:'alice',revision:'9007199254740993',serverTime:'2026-11-01T12:01:00Z'};
 const next={...current,revision:'9007199254740994',serverTime:'2026-11-01T12:00:00Z'};
 assert.equal(acceptFarm(current,next),next);
 assert.equal(acceptFarm(next,current),next);
 const other={...current,owner:'bob',revision:'1',serverTime:'2026-11-01T11:00:00Z'};
 assert.equal(acceptFarm(current,other),other);
 assert.equal(acceptFarm(undefined,current),current);
});

test('equal revision falls back to the incoming reply when either projection time is unavailable',()=>{
 const current={owner:'alice',revision:'7',serverTime:'2026-11-01T12:01:00Z'};
 for(const invalid of [undefined,'','invalid date']){
  const incoming={...current,serverTime:invalid};
  assert.equal(acceptFarm(current,incoming),incoming);
  assert.equal(acceptFarm(incoming,current),current);
 }
 const equal={...current};assert.equal(acceptFarm(current,equal),equal);
});

test('fetch is called without binding API instance as browser receiver',async()=>{
 const api=new ApiClient('http://localhost','alice',async ()=>'token',memory(),async function(){assert.equal(this,undefined);return new Response('{}');});
 await api.get('/health');
});

test('request uses server id, guards concurrent issuance, and expires without automatic resubmission',async()=>{
 let release;const lease=new Promise(resolve=>release=resolve);let posts=0,leases=0;const bodies=[];
 const api=new ApiClient('http://localhost','alice',async ()=>'token',memory(),async(url,init)=>{
  if(url.endsWith('/v1/request-id')){leases++;await lease;return new Response(JSON.stringify({requestId:'019a0000-0000-7000-8000-000000000001'}));}
  posts++;bodies.push(init.body);return new Response('{"error":"expired"}',{status:410});
 });
 const attempt=api.mutate('/v1/me/actions',{action:'PLOW'});
 await assert.rejects(api.mutate('/v1/me/actions',{action:'PLOW'}),/pendente/);
 release();await assert.rejects(attempt);
 assert.equal(JSON.parse(bodies[0]).requestId,'019a0000-0000-7000-8000-000000000001');
 assert.equal(api.pending,null);assert.equal(leases,1);assert.equal(posts,1);
});


const serverDate='Sat, 31 Oct 2026 12:00:00 GMT';
const id1='019a0000-0000-7000-8000-000000000001',id2='019a0000-0000-7000-8000-000000000002';
function leased(requestId=id1,expiresAt='2026-10-31T12:05:00Z',date=serverDate,status=200) {
 return new Response(JSON.stringify({requestLease:{requestId,expiresAt}}),{status,headers:date?{Date:date}:{}});
}
test('farm and action replies supply single-use server ids without an issuance GET',async()=>{
 const calls=[],bodies=[];let now=9_000_000;
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url,init)=>{
  calls.push(url);assert.equal(url.endsWith('/v1/request-id'),false);
  if(init.method==='POST'){bodies.push(JSON.parse(init.body));return leased(id2);}
  return leased();
 },()=>now);
 await api.get('/v1/me/farm');await api.prepareRequestId();
 now+=100;await api.mutate('/v1/me/actions',{action:'PLOW'});await api.prepareRequestId();
 now+=100;await api.mutate('/v1/me/actions',{action:'WATER'});
 assert.deepEqual(bodies.map(body=>body.requestId),[id1,id2]);assert.equal(calls.length,3);
});
test('expired, nearly expired, malformed and undated reply leases fall back to issuance',async()=>{
 for(const response of [leased(id1,'2026-10-31T11:59:00Z'),leased(id1,'2026-10-31T12:00:30Z'),
  leased(id1,'bad'),leased(id1,undefined,''),leased(id1,undefined,'bad'),leased('bad')]){
  let issued=0;const bodies=[];
  const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url,init)=>{
   if(url.endsWith('/v1/request-id')){issued++;return new Response(JSON.stringify({requestId:id2}));}
   if(init.method==='POST'){bodies.push(JSON.parse(init.body));return new Response('{}');}
   return response;
  });
  await api.get('/v1/me/farm');await api.mutate('/v1/me/actions',{});
  assert.equal(issued,1);assert.equal(bodies[0].requestId,id2);
 }
});
test('error replies cannot prepare an id and adopted leases expire on the monotonic clock',async()=>{
 let now=0,issued=0,status=409;
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url)=>{
  if(url.endsWith('/v1/request-id')){issued++;return new Response(JSON.stringify({requestId:id2}));}
  return leased(id1,undefined,serverDate,status);
 },()=>now);
 await assert.rejects(api.get('/v1/me/farm'));await api.prepareRequestId();assert.equal(issued,1);
 status=200;await api.get('/v1/me/farm');now=30_000;
 await api.prepareRequestId();assert.equal(issued,2);
});
test('an older issuance failure cannot discard a lease adopted from a newer response',async()=>{
 let reject,issued=0;const gate=new Promise((_,r)=>reject=r);
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url)=>{
  if(url.endsWith('/v1/request-id')){issued++;return gate;}
  return leased();
 });
 const preparation=api.prepareRequestId();await new Promise(resolve=>setImmediate(resolve));
 await api.get('/v1/me/farm');reject(new TypeError('offline'));await assert.rejects(preparation);
 await api.prepareRequestId();assert.equal(issued,1);
});
test('consuming an older issuance preserves a newer adopted lease for the next action',async()=>{
 let release,issued=0;const gate=new Promise(resolve=>release=resolve),bodies=[];
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async(url,init)=>{
  if(url.endsWith('/v1/request-id')){issued++;await gate;return new Response(JSON.stringify({requestId:id2}));}
  if(init.method==='POST'){bodies.push(JSON.parse(init.body));return new Response('{}');}
  return leased();
 });
 const action=api.mutate('/v1/me/actions',{action:'PLOW'});
 await new Promise(resolve=>setImmediate(resolve));
 await api.get('/v1/me/farm');release();await action;
 await api.mutate('/v1/me/actions',{action:'WATER'});
 assert.deepEqual(bodies.map(body=>body.requestId),[id2,id1]);assert.equal(issued,1);
});


test('HTTP errors retain status without exposing HTML or requiring a JSON body',async()=>{
 for(const [status,body] of [[502,'<html>private proxy details</html>'],[503,''],[429,'busy'],[409,'null']]){
  const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async()=>new Response(body,{status}));
  await assert.rejects(api.get('/v1/me/farm'),error=>error instanceof ApiError&&error.status===status&&!error.message.includes('private proxy details'));
 }
});
test('non-JSON mutation errors preserve uncertain receipts and clear definitive rejections',async()=>{
 for(const status of [503,409]){
  const storage=memory();
  const api=new ApiClient('http://localhost','alice',async()=>'token',storage,async url=>url.endsWith('/v1/request-id')?new Response('{"requestId":"receipt"}'):new Response('<html>proxy</html>',{status}));
  await assert.rejects(api.mutate('/v1/me/actions',{action:'PLOW'}),error=>error instanceof ApiError&&error.status===status);
  assert.equal(!!api.pending,status===503);
 }
});
test('a malformed success cannot clear an uncertain action receipt',async()=>{
 const api=new ApiClient('http://localhost','alice',async()=>'token',memory(),async url=>url.endsWith('/v1/request-id')?new Response('{"requestId":"receipt"}'):new Response('<html>not a confirmation</html>'));
 await assert.rejects(api.mutate('/v1/me/actions',{action:'PLOW'}));assert.ok(api.pending);
});

test('feed batch keeps quantity, revision and request ID through a retry', async () => {
 const bodies = [];
 const api = new ApiClient('http://localhost','alice',async()=> 'token',memory(),async(url,init)=>{
  if(url.endsWith('/v1/request-id'))return new Response('{"requestId":"feed-receipt"}');
  bodies.push(JSON.parse(init.body));
  if(bodies.length===1)throw new TypeError('offline');
  return new Response('{"result":{"success":true},"farm":{"owner":"alice","revision":"8","feed":{"growth":99}}}');
 });
 const batch={action:'BUY_FEED',itemId:'growth',quantity:99,expectedRevision:'7'};
 await assert.rejects(api.mutate('/v1/me/actions',batch),/offline/);
 assert.deepEqual(bodies,[{...batch,requestId:'feed-receipt'}]);
 const reply=await api.retry();
 assert.deepEqual(bodies[1],bodies[0]);
 assert.equal(reply.farm.feed.growth,99);
 assert.equal(api.pending,null);
});
