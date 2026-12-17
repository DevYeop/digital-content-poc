import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createBookServer } from '../server.mjs';
import { HttpError } from '../payments.mjs';
import { businessDeadline, price, withdrawalDeadline } from '../policy.mjs';

const instant = '2026-12-17T01:00:00.000Z';
const offline = () => new HttpError(503,'GATEWAY_PENDING','테스트 전송 지연');
const fixtureClient = 'test_gck_fixture';
const fixtureSecret = 'test_gsk_fixture';
async function app(options = {}) {
  const server = createBookServer({filename:':memory:',clientKey:fixtureClient,secretKey:fixtureSecret,
    gateway:async () => { throw Error('예기치 않은 결제 요청'); },clock:() => instant,...options});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = async (route, body, cookie, extraHeaders = {}) => {
    const res = await fetch(base + route,{method:body === undefined ? 'GET' : 'POST',
      headers:{'Content-Type':'application/json',...(cookie && {Cookie:cookie}),...extraHeaders},
      body:body === undefined ? undefined : JSON.stringify(body)});
    const data = /application\/json/.test(res.headers.get('content-type')) ? await res.json() : await res.text();
    return {status:res.status,data,cookie:res.headers.get('set-cookie')?.split(';')[0]};
  };
  const stop = () => new Promise(resolve => server.close(resolve));
  return {request,stop};
}
async function signup(a, prefix) {
  const r = await a.request('/api/signup',{email:prefix+'@testing.example',name:prefix,password:'book-fixture-pass'});
  assert.equal(r.status,201);
  return r.cookie;
}
async function prepare(a, cookie) {
  const {data:config} = await a.request('/api/config');
  return (await a.request('/api/orders',{consent:true,disclosureConfirmed:true,policyVersion:config.policyVersion},cookie)).data;
}

test('한국시간 제공·환불 기한과 청약철회 마지막 날', () => {
  assert.equal(businessDeadline('2026-12-24T12:00:00Z',1),'2026-12-28T09:00:00.000Z');
  assert.equal(businessDeadline('2026-12-30T15:30:00Z',1),'2027-01-04T09:00:00.000Z');
  assert.equal(businessDeadline('2026-12-23T12:00:00Z',3,24),'2026-12-29T15:00:00.000Z');
  assert.equal(businessDeadline('2027-02-05T04:00:00Z',1),'2027-02-10T09:00:00.000Z');
  assert.equal(withdrawalDeadline('2026-12-18T01:00:00Z',7),'2026-12-28T14:59:59.999Z');
});

test('실습 계정 6개가 자기 주문에만 접근하고 각 정책대로 환불한다', async t => {
  const a = await app(); t.after(a.stop);
  const {data:{scenarios}} = await a.request('/api/scenarios');
  assert.equal(scenarios.length,6);
  const outsider = await signup(a,'other');
  assert.equal((await a.request('/api/orders')).status,401);
  assert.equal((await a.request('/private/ebook.pdf')).status,404);
  assert.equal((await a.request('/api/logout',{},outsider,{Origin:'https://other.example'})).status,403);
  assert.equal((await a.request('/api/config')).data.secretKey,undefined);
  for (const [i, scenario] of scenarios.entries()) {
    const {cookie} = await a.request('/api/login',{email:scenario.email,password:scenario.password});
    const {data:{orders:[order]}} = await a.request('/api/orders',undefined,cookie);
    const p = '/api/orders/'+order.id;
    assert.equal(order.scenario,scenario.id);
    assert.equal(order.amount,19000);
    assert.equal(order.canOpen,i >= 2);
    assert.equal(order.refundDecision,i < 4 ? 'FULL':'REVIEW');
    assert.equal(Boolean(order.firstOpenedAt),i >= 4);
    assert.equal((await a.request(p+'/file',undefined,outsider)).status,404);
    assert.equal((await a.request(p+'/refund',{},outsider)).status,404);
    assert.equal((await a.request(p+'/contract',undefined,outsider)).status,404);
    const contract = await a.request(p+'/contract',undefined,cookie);
    assert.equal(contract.status,200);
    for (const value of [order.policyVersion,'19,000','판매자','실습 진행자','3영업일','이용약관에 동의']) assert.ok(contract.data.includes(value));
    const result = await a.request(p+'/refund',{reason:'실습 검토'},cookie);
    assert.equal(result.status,200);
    assert.equal(result.data.order.status,i < 4 ? 'REFUNDED':'REVIEW');
    assert.equal(Boolean(result.data.order.refundDueAt), i < 4);
    assert.equal(result.data.order.canRefund,false);
    assert.equal((await a.request(p+'/refund',{reason:'재시도'},cookie)).data.order.status,result.data.order.status);
    if(i < 4) assert.equal((await a.request(p+'/file',undefined,cookie)).status,403);
  }
});

test('실제 결제 경로에서 승인·취소 응답을 잃어도 재시작 후 PG를 조회해 정확히 한 번만 처리한다', async t => {
  const scratch = process.platform === 'win32' ? (existsSync('D:/') ? 'D:/saju-scratch' : null) : tmpdir();
  let folder;
  if (scratch) {
    await mkdir(scratch,{recursive:true});
    folder = await mkdtemp(join(scratch,'digital-content-backend-tests-'));
  }
  const filename = folder ? join(folder,'app.db') : 'file:'+randomUUID()+'?mode=memory&cache=shared';
  // Classroom PCs with only a C: drive keep this test database in memory across the two server instances.
  const keeper = folder ? null : new DatabaseSync(filename);
  let remote, permitLookup = false, consentAt = instant;
  const calls = [];
  const gateway = async (method,path,body,nonce) => {
    calls.push({method,path,body,nonce});
    if (method === 'GET') { if (!permitLookup) throw offline(); return remote; }
    if (path === '/confirm') {
      remote = {orderId:body.orderId,paymentKey:body.paymentKey,currency:'KRW',totalAmount:body.amount,balanceAmount:body.amount,status:'DONE',approvedAt:instant};
      throw offline();
    }
    assert.equal(path,'/gateway-test-order/cancel');
    assert.deepEqual(body,{cancelReason:'구매자 청약철회 신청',cancelAmount:price});
    permitLookup = false;
    remote = {...remote,status:'CANCELED',balanceAmount:0,cancels:[{cancelStatus:'DONE',canceledAt:'2026-12-17T10:03:00+09:00',transactionKey:'recorded-cancel-id'}]};
    throw offline();
  };
  const options = {filename,gateway,clock:() => consentAt};
  let a = await app(options);
  t.after(async () => {
    await a.stop();
    keeper?.close();
    if (folder) await rm(folder,{recursive:true});
  });
  const cookie = await signup(a,'buyer');
  const intruder = await signup(a,'visitor');
  assert.equal((await a.request('/api/orders',{consent:false},cookie)).status,400);
  const config = (await a.request('/api/config')).data;
  assert.ok(config.disclosure.terms && config.disclosure.notice);
  assert.equal((await a.request('/api/orders',{consent:true,policyVersion:config.policyVersion},cookie)).status,400);
  const draft = await prepare(a,cookie);
  assert.equal((await prepare(a,cookie)).orderId,draft.orderId);
  const url = '/api/orders/'+draft.orderId;
  const fields = {orderId:draft.orderId,paymentKey:'gateway-test-order',amount:draft.amount};
  assert.equal((await a.request('/api/payments/confirm',{...fields,amount:100},cookie)).status,409);
  assert.equal((await a.request('/api/payments/confirm',fields,intruder)).status,404);
  assert.equal(calls.length,0);
  assert.equal((await a.request('/api/payments/confirm',fields,cookie)).status,503);
  assert.equal((await a.request(url+'/file',undefined,cookie)).status,403);
  assert.equal((await a.request('/api/orders',undefined,cookie)).data.orders[0].status,'CONFIRMING');
  await a.stop();
  a = await app(options);
  permitLookup = true;
  const paid = (await a.request(url+'/retry',{},cookie)).data.order;
  assert.equal(paid.status,'PAID');
  assert.equal(paid.providerApprovedAt,instant);
  assert.equal(paid.providerBalanceAmount,19000);
  assert.equal(paid.firstOpenedAt,null);
  assert.equal(paid.provisionDueAt,'2026-12-18T09:00:00.000Z');
  assert.equal(JSON.stringify(paid).includes(fields.paymentKey),false);
  const otherKey = await a.request('/api/payments/confirm',{...fields,paymentKey:'another-key'},cookie);
  assert.equal(otherKey.status,409);
  consentAt = '2026-12-17T01:03:01.000Z';
  assert.equal((await a.request(url+'/refund',{reason:'비공개 사유'},cookie)).status,503);
  assert.equal((await a.request(url+'/file',undefined,cookie)).status,403);
  assert.equal((await a.request('/api/orders',undefined,cookie)).data.orders[0].status,'CANCEL_PENDING');
  permitLookup = true;
  const result = (await a.request(url+'/retry',{},cookie)).data.order;
  assert.equal(result.status,'REFUNDED');
  assert.equal(result.providerCancelTransactionKey,'recorded-cancel-id');
  assert.equal(result.providerBalanceAmount,0);
  assert.equal(result.refundedAt,'2026-12-17T01:03:00.000Z');
  assert.equal((await a.request(url+'/refund',{},cookie)).data.order.refundedAt,result.refundedAt);
  assert.equal((await a.request('/api/payments/confirm',fields,cookie)).data.order.status,'REFUNDED');
  assert.equal((await a.request(url+'/file',undefined,cookie)).status,403);
  const posts = calls.filter(c => c.method === 'POST');
  assert.equal(posts.length,2);
  assert.ok(posts.every(c => c.nonce));
  assert.notEqual(posts[0].nonce,posts[1].nonce);
});

test('미리보기 후 미열람 유지, 첫 본문 열람 후 검토로 전환', async t => {
  const a = await app(); t.after(a.stop);
  const scenarios = (await a.request('/api/scenarios')).data.scenarios;
  const {email,password} = scenarios.find(s => s.id === 'S3');
  const {cookie} = await a.request('/api/login',{email,password});
  const order = (await a.request('/api/orders',undefined,cookie)).data.orders[0];
  const url = '/api/orders/'+order.id;
  assert.equal((await a.request('/preview.pdf',undefined,cookie)).data.slice(0,4),'%PDF');
  assert.equal((await a.request('/api/orders',undefined,cookie)).data.orders[0].firstOpenedAt,null);
  assert.equal((await a.request(url+'/file',undefined,cookie)).data.slice(0,4),'%PDF');
  const opened = (await a.request('/api/orders',undefined,cookie)).data.orders[0];
  assert.equal(opened.firstOpenedAt,order.scenarioNow);
  assert.equal(opened.refundDecision,'REVIEW');
  assert.equal((await a.request(url+'/refund',{},cookie)).status,400);
  assert.equal((await a.request(url+'/refund',{reason:'표시 내용과 달라요.'},cookie)).data.order.status,'REVIEW');
});

test('승인 재전송 시 같은 멱등키를 쓰며, 제공 후 철회 기간이 끝나도 계약 불일치 검토를 받는다', async t => {
  let now = instant, attempts = 0, remote;
  const postKeys = [];
  const gateway = async (method,path,body,key) => {
    if (method === 'GET') return remote;
    assert.equal(path,'/confirm');
    attempts++;
    postKeys.push(key);
    remote = {orderId:body.orderId,paymentKey:body.paymentKey,currency:'KRW',status:attempts === 1 ? 'IN_PROGRESS' : 'DONE',
      totalAmount:price,balanceAmount:price,approvedAt:instant};
    if (attempts === 1) throw offline();
    return remote;
  };
  const a = await app({gateway,clock:() => now}); t.after(a.stop);
  const cookie = await signup(a,'retry');
  const draft = await prepare(a,cookie);
  const p = '/api/orders/'+draft.orderId;
  assert.equal((await a.request('/api/payments/confirm',{orderId:draft.orderId,amount:price,paymentKey:'test-retry'},cookie)).status,503);
  assert.equal((await a.request(p+'/retry',{},cookie)).data.order.status,'PAID');
  assert.equal(postKeys.length,2);
  assert.equal(postKeys[0],postKeys[1]);
  now = '2026-12-24T14:59:59.999Z';
  assert.equal((await a.request('/api/orders',undefined,cookie)).data.orders[0].refundDecision,'FULL');
  now = '2026-12-24T15:00:00.000Z';
  assert.equal((await a.request('/api/orders',undefined,cookie)).data.orders[0].refundDecision,'EXPIRED');
  assert.equal((await a.request(p+'/refund',{reason:'제공된 내용과 상품 설명이 달라요.'},cookie)).data.order.status,'REVIEW');
  assert.equal(attempts,2);
});
