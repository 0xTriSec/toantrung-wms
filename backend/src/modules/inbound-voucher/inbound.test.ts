// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck
// Test fixtures intentionally use structural fake adapters; production contracts are typed in ports.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { InboundVoucherModule } from './inbound-voucher.module';
import {InboundService} from './inbound-service.js';

import {voucher} from './validation.js';
const actor={userId:'user-demo'};
const data={warehouseId:'warehouse-demo',receivedDate:'2026-11-02',supplierId:'supplier-demo',lines:[{materialId:'material-demo',quantity:'100'}]};
function fixture() {
 let state={v:null,movements:0,audits:0}; let tail=Promise.resolve(); let fail; let denied=false;
 const adapters={
 access:{can:async()=>!denied},
 catalog:{validate:async()=>{if(fail==='catalog')throw new Error('catalog');}},
 inventory:{postInbound:async()=>{state.movements++;if(fail==='posting')throw new Error('posting');}},
 repository:{
 transaction:async work=>{const previous=tail;let release;tail=new Promise(r=>release=r);await previous;const backup=structuredClone(state);try{return await work({});}catch(e){state=backup;throw e;}finally{release();}},
 create:async(tx,d,a)=>state.v={...structuredClone(d),id:'v1',status:'DRAFT',version:1,createdBy:a.userId},
 get:async()=>structuredClone(state.v),list:async()=>({items:state.v?[structuredClone(state.v)]:[],total:state.v?1:0}),
 lock:async()=>structuredClone(state.v),
 replace:async(tx,id,v,d)=>state.v={...state.v,...structuredClone(d),version:v+1},
 markConfirmed:async(tx,id,v,a)=>state.v={...state.v,status:'CONFIRMED',version:v+1,confirmedBy:a.userId},
 audit:async()=>{state.audits++;if(fail==='audit')throw new Error('audit');}
 }};
 return {adapters,service:new InboundService(adapters),state:()=>state,fail:x=>fail=x,deny:()=>denied=true};
}
test('draft create/update do not change stock; stale update rejected',async()=>{const f=fixture();await f.service.create(actor,data);await f.service.update(actor,'v1',{...data,version:1});assert.equal(f.state().movements,0);await assert.rejects(f.service.update(actor,'v1',{...data,version:1}),{status:409});});
test('concurrent confirms post once; confirmed voucher cannot be edited',async()=>{const f=fixture();await f.service.create(actor,data);const r=await Promise.allSettled([f.service.confirm(actor,'v1',{version:1}),f.service.confirm(actor,'v1',{version:1})]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.state().movements,1);await assert.rejects(f.service.update(actor,'v1',{...data,version:2}),{status:409});});
for(const failure of ['posting','audit','catalog'])test('rollback on '+failure,async()=>{const f=fixture();await f.service.create(actor,data);f.fail(failure);await assert.rejects(f.service.confirm(actor,'v1',{version:1}));assert.equal(f.state().movements,0);assert.equal(f.state().v.status,'DRAFT');assert.equal(f.state().audits,1);});
test('permissions and authentication fail closed',async()=>{const f=fixture();await assert.rejects(f.service.create(null,data),{status:401});f.deny();await assert.rejects(f.service.create(actor,data),{status:403});assert.equal(f.state().v,null);});
test('missing voucher returns 404',async()=>{const f=fixture();await assert.rejects(f.service.confirm(actor,'missing',{version:1}),{status:404});});
test('validation rejects invalid quantities, dates and injected fields',()=>{for(const input of [{...data,receivedDate:'2026-02-30'},{...data,lines:[]},{...data,status:'CONFIRMED'},...['0','-1','1e3','0.0000001'].map(quantity=>({...data,lines:[{materialId:'m',quantity}]}))])assert.throws(()=>voucher(input),{status:400});assert.equal(voucher(data).lines[0].quantity,'100');});

test('Nest HTTP routes, validation, permissions and Swagger',async t=>{
 const f=fixture();
 f.adapters.authenticate=async req=>req.headers.authorization==='Bearer test'?actor:null;
 @Module({imports:[InboundVoucherModule.register(f.adapters)]})
 class TestApp {}
 const app=await NestFactory.create(TestApp,{logger:false});
 app.setGlobalPrefix('api/v1');
 t.after(()=>app.close());
 await app.listen(0,'127.0.0.1');
 const url=(await app.getUrl())+'/api/v1/inbound-vouchers';
 const headers={authorization:'Bearer test','content-type':'application/json'};
 assert.equal((await fetch(url)).status,401);
 const request=(method,path,body)=>fetch(url+path,{method,headers,body:JSON.stringify(body)});
 for(const body of [{...data,receivedDate:'2026-02-30'},{...data,projectId:null},{...data,status:'CONFIRMED'},{...data,lines:[{...data.lines[0],quantity:'0'}]},{...data,lines:[{...data.lines[0],injected:true}]}]){
   assert.equal((await request('POST','',body)).status,400);
 }
 assert.equal(f.state().v,null);
 let res=await request('POST','',data);assert.equal(res.status,201);assert.equal((await res.json()).status,'DRAFT');
 res=await fetch(url,{headers});assert.equal((await res.json()).total,1);
 assert.equal((await fetch(url+'?pageSize=101',{headers})).status,400);
 assert.equal((await fetch(url+'?unknown=true',{headers})).status,400);
 res=await request('PUT','/v1',{...data,note:'updated',version:1});assert.equal(res.status,200);assert.equal((await res.json()).version,2);
 assert.equal((await request('POST','/v1/confirm',{version:1})).status,409);
 res=await request('POST','/v1/confirm',{version:2});assert.equal(res.status,200);assert.equal((await res.json()).status,'CONFIRMED');
 assert.equal((await request('POST','/v1/confirm',{version:3})).status,409);
 assert.equal((await fetch(url,{method:'POST',headers,body:'{'})).status,400);
 f.deny();assert.equal((await fetch(url,{headers})).status,403);
 const doc=SwaggerModule.createDocument(app,new DocumentBuilder().setTitle('Inbound API').setVersion('1').addBearerAuth().build());
 assert.equal(Object.keys(doc.paths).length,3);
 assert.ok(doc.paths['/api/v1/inbound-vouchers'].post.requestBody);
 assert.ok(doc.components.schemas.CreateInboundVoucherDto);
 assert.ok(doc.components.schemas.InboundVoucherResponseDto);
});
