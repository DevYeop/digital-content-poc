import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, existsSync, realpathSync } from 'node:fs';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore, passwordHash, passwordMatches } from './database.mjs';
import { bookTitle, entitlement, policy, price, scenarioDefinitions } from './policy.mjs';
import { HttpError, paymentService, tossGateway } from './payments.mjs';

const appDir = fileURLToPath(new URL('.', import.meta.url));
const publicDir = resolve(appDir, 'public');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.pdf':'application/pdf','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2'};
const pages = new Set(['/', '/book', '/login', '/signup', '/checkout', '/orders', '/terms', '/privacy', '/refund-policy', '/scenarios', '/payment/success', '/payment/fail']);
const fail = (status, code, message) => { throw new HttpError(status, code, message); };
const fingerprint = s => createHash('sha256').update(s).digest('hex');
const cleanUser = ({id, email, name}) => ({id,email,name});
const noOrder = () => fail(404,'ORDER_NOT_FOUND','주문을 찾을 수 없습니다.');

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415,'JSON_REQUIRED','JSON 요청이 필요합니다.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > 16384) { req.resume(); fail(413,'TOO_LARGE','입력한 내용이 너무 깁니다.'); }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  fail(400,'INVALID_JSON','요청 내용을 확인해 주세요.');
}

export function createBookServer({ filename, clientKey = '', secretKey = '', gateway, clock = () => new Date().toISOString(), ebook = resolve(appDir,'private','ebook.pdf') }) {
  const db = openStore(filename);
  const keysReady = (/^test_gck_\S+$/.test(clientKey) && /^test_gsk_\S+$/.test(secretKey)) ||
    (/^test_ck_\S+$/.test(clientKey) && /^test_sk_\S+$/.test(secretKey));
  const service = paymentService(db, gateway || tossGateway(secretKey), clock);
  const owned = (id, userId) => db.prepare('SELECT * FROM orders WHERE id=? AND userId=?').get(id,userId) || noOrder();
  function describe(order) {
    const now = order.scenarioNow || clock();
    const [decision, reason] = entitlement(order, now);
    const {userId, paymentKey, confirmNonce, cancelNonce, policySnapshot, recordedDecision, recordedReason, ...visible} = order;
    return {...visible, policyVersion: JSON.parse(policySnapshot).version, refundDecision: recordedDecision || decision,
      refundReason: recordedReason || reason, canRefund: order.status === 'PAID',
      canOpen: ['PAID','REVIEW'].includes(order.status) && Boolean(order.availableAt && order.availableAt <= now)};
  }
  const cookieName = 'book_session';
  const sessionDuration = 7 * 86400000;
  function login(res, user, previous) {
    if (previous) db.prepare('DELETE FROM sessions WHERE digest=?').run(previous);
    const token = randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expiresAt <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(fingerprint(token),user.id,Date.now()+sessionDuration);
    res.setHeader('Set-Cookie', cookieName + '=' + token + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800');
    return {user:cleanUser(user)};
  }
  const server = createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    const json = (value,status=200) => res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));
    try {
      const port = server.address()?.port;
      const host = req.headers.host;
      if (!['127.0.0.1:' + port,'localhost:' + port].includes(host)) fail(403,'LOCAL_ONLY','이 컴퓨터의 로컬 주소로 접속해 주세요.');
      const path = req.url.split('?')[0];
      const get = req.method === 'GET', post = req.method === 'POST';
      if (get && path === '/health') return json({app:'digital-content-poc',status:'ok'});
      if (post && (req.headers.origin && req.headers.origin !== 'http://' + host || req.headers['sec-fetch-site'] === 'cross-site'))
        fail(403,'ORIGIN','책방에서 다시 시도해 주세요.');
      if (!path.startsWith('/api/')) {
        if (!get && req.method !== 'HEAD') fail(405,'METHOD','지원하지 않는 요청입니다.');
        const asset = pages.has(path) ? '/index.html' : path === '/preview.pdf' ? '/assets/preview.pdf' : path;
        if (!/^\/(?:[\w-]+\/)*[\w-]+\.[\w]+$/.test(asset) || !types[extname(asset)]) fail(404,'NOT_FOUND','페이지를 찾을 수 없습니다.');
        const f = resolve(publicDir,'.'+asset);
        if (!existsSync(f) || !realpathSync(f).startsWith(realpathSync(publicDir)+sep)) fail(404,'NOT_FOUND','파일을 찾을 수 없습니다.');
        res.writeHead(200,{'Content-Type':types[extname(asset)]});
        return res.end(req.method === 'HEAD' ? undefined : readFileSync(f));
      }
      const token = req.headers.cookie?.match(/(?:^|;\s*)book_session=([a-f0-9]{64})(?:;|$)/)?.[1];
      const session = token ? fingerprint(token) : null;
      const user = session && db.prepare('SELECT users.* FROM users JOIN sessions ON users.id=sessions.userId WHERE digest=? AND expiresAt>?').get(session,Date.now());
      if (get && path === '/api/me') return json({user:user ? cleanUser(user) : null});
      if (get && path === '/api/config') return json({clientKey:keysReady ? clientKey : '',bookTitle,price,policyVersion:policy.version,
        disclosure:{notice:policy.notice,terms:policy.terms},checkoutMode:clientKey.startsWith('test_ck_') ? 'window':'widget'});
      if (get && path === '/api/scenarios') return json({scenarios:scenarioDefinitions.map(([id,label,description]) => ({
        id,label,description,...db.prepare('SELECT u.email,s.practicePassword AS password FROM scenarios s JOIN users u ON s.userId=u.id WHERE s.id=?').get(id)
      }))});
      const body = post ? await readJson(req) : {};
      if (post && ['/api/signup','/api/login'].includes(path)) {
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = body.password;
        if (typeof password !== 'string' || password.length > 128 || !/^\S+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 100)
          fail(400,'BAD_CREDENTIALS','이메일 주소와 비밀번호를 확인해 주세요.');
        const existing = db.prepare('SELECT * FROM users WHERE email=?').get(email);
        if (path === '/api/login') {
          if (!existing || !passwordMatches(password,existing.passwordHash)) fail(401,'INVALID_LOGIN','이메일 또는 비밀번호가 일치하지 않습니다.');
          return json(login(res,existing,session));
        }
        const name = (typeof body.name === 'string' && body.name.trim()) || email.split('@')[0];
        if (password.length < 8 || name.length > 100) fail(400,'INVALID_SIGNUP','비밀번호는 8~128자, 이름은 100자 이내로 입력해 주세요.');
        if (existing) fail(409,'EMAIL_IN_USE','이미 등록된 이메일입니다.');
        const id = randomUUID();
        db.prepare('INSERT INTO users VALUES (?,?,?,?)').run(id,email,name,passwordHash(password));
        return json(login(res,{id,email,name},session),201);
      }
      if (post && path === '/api/logout') {
        if (session) db.prepare('DELETE FROM sessions WHERE digest=?').run(session);
        res.setHeader('Set-Cookie',cookieName + '=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
        return json({ok:true});
      }
      if (!user) fail(401,'LOGIN_REQUIRED','로그인해 주세요.');
      if (get && path === '/api/orders') return json({orders:db.prepare('SELECT * FROM orders WHERE userId=? ORDER BY createdAt DESC, rowid DESC').all(user.id).map(describe)});
      if (post && path === '/api/orders') {
        if (!keysReady) fail(503,'TEST_KEYS_REQUIRED','서버에 토스페이먼츠 테스트 키 한 쌍을 설정해 주세요.');
        if (body.consent !== true || body.disclosureConfirmed !== true || body.policyVersion !== policy.version)
          fail(400,'CONSENT_REQUIRED','결제 전 안내를 확인하고 최신 약관에 동의해 주세요.');
        if (body.amount !== undefined && body.amount !== price) fail(400,'AMOUNT','주문 금액이 다릅니다.');
        const now = clock();
        let order = db.prepare("SELECT * FROM orders WHERE userId=? AND status='CREATED' AND createdAt>=? AND policySnapshot=? ORDER BY createdAt DESC LIMIT 1")
          .get(user.id,new Date(Date.parse(now)-600000).toISOString(),JSON.stringify(policy));
        if (!order) {
          const id = 'book-' + randomUUID();
          db.prepare(`INSERT INTO orders (id,userId,title,amount,status,createdAt,consentAt,disclosureConfirmedAt,policySnapshot,confirmNonce,cancelNonce)
            VALUES (?,?,?,?,'CREATED',?,?,?,?,?,?)`).run(id,user.id,bookTitle,price,now,now,now,JSON.stringify(policy),randomUUID(),randomUUID());
          order = owned(id,user.id);
        } else if (!order.disclosureConfirmedAt) {
          db.prepare("UPDATE orders SET disclosureConfirmedAt=?, consentAt=? WHERE id=? AND status='CREATED'").run(now,now,order.id);
        }
        return json({orderId:order.id,orderName:order.title,amount:order.amount,customerKey:user.id,customerEmail:user.email,customerName:user.name,clientKey},201);
      }
      if (post && path === '/api/payments/confirm') {
        if (!keysReady) fail(503,'TEST_KEYS_REQUIRED','테스트 키 설정을 확인해 주세요.');
        if (typeof body.orderId !== 'string' || typeof body.paymentKey !== 'string' || !body.paymentKey.trim() || body.paymentKey.length > 200 || !Number.isSafeInteger(body.amount))
          fail(400,'INVALID_PAYMENT','결제 승인 정보를 확인해 주세요.');
        const draft = owned(body.orderId,user.id);
        if (draft.status === 'CREATED' && !draft.disclosureConfirmedAt)
          fail(409,'CONSENT_REQUIRED','주문 화면으로 돌아가 결제 전 안내를 확인해 주세요.');
        const order = await service.confirm(draft,body.paymentKey,body.amount);
        return json({order:describe(order)});
      }
      const match = /^\/api\/orders\/([\w-]+)\/(file|contract|refund|retry)$/.exec(path);
      if (!match) fail(404,'NOT_FOUND','페이지를 찾을 수 없습니다.');
      const order = owned(match[1],user.id);
      if (get && match[2] === 'file') {
        if (req.headers['sec-fetch-site'] === 'cross-site' || req.headers['sec-purpose']?.includes('prefetch')) fail(403,'BOOK_ONLY','내 서재에서 본문을 열어 주세요.');
        if (!describe(order).canOpen) fail(403,'ACCESS_DENIED','현재 이 주문의 본문을 열 수 없습니다.');
        const bytes = readFileSync(ebook);
        db.prepare('UPDATE orders SET firstOpenedAt=COALESCE(firstOpenedAt,?) WHERE id=?').run(order.scenarioNow||clock(),order.id);
        return res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="spending-journal.pdf"'}).end(bytes);
      }
      if (get && match[2] === 'contract') {
        const saved = JSON.parse(order.policySnapshot);
        const date = s => s ? new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})+' (한국시간)' : '승인 전';
        const content = ['정리책방 전자책 주문 계약서', '주문번호 '+order.id,'구매자 '+user.name+' ('+user.email+')',
          '상품 '+order.title,'총액 '+order.amount.toLocaleString('ko-KR')+'원','약관 버전 '+saved.version,
          '동의 일시 '+date(order.consentAt),'결제 전 안내 확인 '+(order.disclosureConfirmedAt ? date(order.disclosureConfirmedAt) : '별도 기록 없음'),
          '결제 승인 '+date(order.paidAt),'제공 기한 '+date(order.provisionDueAt),
          saved.terms,saved.notice,saved.consent].filter(Boolean).join('\r\n\r\n');
        return res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="order-contract.txt"'}).end('\uFEFF'+content);
      }
      if (post && (match[2] === 'refund' || match[2] === 'retry')) {
        if (!order.scenario && !keysReady) fail(503,'TEST_KEYS_REQUIRED','테스트 키 설정을 확인해 주세요.');
        if (match[2] === 'retry' && order.status === 'CONFIRMING')
          return json({order:describe(await service.confirm(order,order.paymentKey,order.amount))});
        if (match[2] === 'retry' && order.status !== 'CANCEL_PENDING') return json({order:describe(order)});
        if (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 1000)) fail(400,'REASON','신청 사유는 1,000자 이내로 입력해 주세요.');
        return json({order:describe(await service.refund(order,(body.reason || '').trim()))});
      }
      fail(405,'METHOD','지원하지 않는 요청입니다.');
    } catch (error) {
      if (!(error instanceof HttpError)) console.error('서버 요청 처리 오류', error.code || error.name);
      if (!res.headersSent) json({error:error instanceof HttpError ? error.message : '서버에서 요청을 처리하지 못했습니다.',code:error instanceof HttpError ? error.code : 'SERVER_ERROR'},error instanceof HttpError ? error.status : 500);
      else res.end();
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dotenv = resolve(appDir,'.env');
  if (existsSync(dotenv)) process.loadEnvFile(dotenv);
  const dir = resolve(process.env.APP_DATA_DIR || resolve(appDir,'data'));
  mkdirSync(dir,{recursive:true});
  const port = Number(process.env.PORT || 4600);
  const server = createBookServer({filename:resolve(dir,'app.db'),clientKey:process.env.TOSS_CLIENT_KEY,secretKey:process.env.TOSS_SECRET_KEY});
  server.listen(port,'127.0.0.1',() => console.log('Ready http://127.0.0.1:'+server.address().port));
}
