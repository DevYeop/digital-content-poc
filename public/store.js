'use strict';

const title = '하루 10분, 나만의 소비 기록';
const cover = '/assets/cover.jpg';
const preview = '/preview.pdf';
const main = document.querySelector('main');
const path = location.pathname;
const query = new URLSearchParams(location.search);
const currency = new Intl.NumberFormat('ko-KR');
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' });

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function won(value) {
  return `${currency.format(value)}원`;
}

function when(value) {
  return value ? dateFormat.format(new Date(value)) : '—';
}

async function api(url, body) {
  const response = await fetch(url, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => {
    throw new Error('서버 응답을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  });
  if (!response.ok) throw new Error(result.error || '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  return result;
}

function page(heading, body, size = '') {
  document.title = `${heading} · 정리책방`;
  main.innerHTML = `<div class="frame page ${size}"><a class="crumb" href="/">← 책방 홈</a><h1>${heading}</h1>${body}</div>`;
}

function button(label, href, secondary = false) {
  return `<a class="button${secondary ? ' secondary' : ''}" href="${href}">${label}</a>`;
}

function previewButton() {
  return `<a class="button secondary" href="${preview}" target="_blank" rel="noopener">PDF 미리보기 <span aria-hidden="true">↗</span><span class="visually-hidden">(새 탭)</span></a>`;
}

function bookImage(className = 'book-cover') {
  return `<img class="${className}" src="${cover}" alt="『${title}』 표지" width="400" height="600">`;
}

function home() {
  const display = [
    { name: '통과되는 기획서는 무엇이 다른가', image: '/assets/display-01.png' },
    { name: '기획서로 증명하는 PM의 일머리', crop: 'left' },
    { name: 'PM의 기획서 실전 매뉴얼', crop: 'right' },
    { name: '마흔에 읽는 쇼펜하우어', image: 'https://contents.kyobobook.co.kr/sih/fit-in/300x0/pdt/9791171831951.jpg?t=2995819', source: '교보문고' },
    { name: '에리히 프롬, 사랑을 잃어버린 오늘에게', image: 'https://contents.kyobobook.co.kr/sih/fit-in/300x0/pdt/9791194620501.jpg?t=2995819', source: '교보문고' },
  ];
  main.innerHTML = `<section class="frame hero" aria-labelledby="hero-title">
    <div class="hero-copy">
      <p class="eyebrow">책방의 첫 번째 전자책</p>
      <h1 id="hero-title">하루 10분,<br><em>나만의 소비 기록</em></h1>
      <p class="lead">쓴 돈을 적고, 그날의 선택을 돌아보는<br>가벼운 기록 습관을 시작해 보세요.</p>
      <div class="button-row">${button('전자책 자세히 보기 →', '/book')}${previewButton()}</div>
    </div>
    <div class="hero-art" aria-hidden="true">${bookImage('hero-book')}</div>
  </section>
  <section class="frame collection" id="collection" aria-labelledby="collection-title">
    <div class="collection-head"><h2 id="collection-title">책방의 전자책</h2><p>전자책 ${display.length + 1}종</p></div>
    <div class="book-grid">
      <article class="book-card"><a href="/book"><div class="book-stage">${bookImage()}</div>
        <span class="book-tag">구매 가능 · PDF</span><h3>${title}</h3><p class="book-price">19,000원</p></a></article>
      ${display.map(({ name, image, crop, source }) => {
        const coverMarkup = image
          ? `<img class="book-cover display-image" src="${image}" alt="" loading="lazy" referrerpolicy="no-referrer">`
          : `<div class="book-cover display-pair display-pair-${crop}"></div>`;
        return `<article class="book-card"><div class="book-stage" aria-hidden="true">${coverMarkup}</div><span class="book-tag display">전시용${source ? ' · 표지 출처 ' + source : ''}</span><h3>${name}</h3></article>`;
      }).join('')}
    </div>
  </section>`;
  if (location.hash === '#collection') document.getElementById('collection').scrollIntoView();
}

function book() {
  document.title = `${title} · 정리책방`;
  main.innerHTML = `<div class="frame page wide"><a class="crumb" href="/#collection">← 전자책 둘러보기</a>
    <section class="product-layout"><div class="book-stage">${bookImage()}</div>
      <div><p class="eyebrow">PDF 전자책</p><h1>${title}</h1>
        <p class="lead">오늘 쓴 돈과 쓴 이유를 한 줄씩 적어 보세요. 하루 기록을 모아 나에게 필요한 소비 습관을 발견할 수 있습니다.</p>
        <p class="product-price">19,000원</p><div class="button-row">${button('구매하기', '/checkout')}${previewButton()}</div>
      </div>
    </section>
    <section class="surface"><h2>구매 후 이용 방법</h2><p>결제 승인 다음 영업일 오후 6시까지 내 서재에 본문 PDF가 제공됩니다. 구매 전 무료 미리보기로 내용을 확인해 주세요.</p><a href="/refund-policy">환불 기준과 신청 방법 보기</a></section>
  </div>`;
}

function nextPath() {
  const requested = query.get('next');
  return ['/checkout', '/orders', '/scenarios'].includes(requested) ? requested : '/orders';
}

function auth(signup) {
  const heading = signup ? '회원가입' : '로그인';
  const next = encodeURIComponent(nextPath());
  page(heading, `<p class="lead">${signup ? '전자책을 구매하고 내 서재에서 열어 보세요.' : '구매한 전자책과 주문 내역을 확인하세요.'}</p>
    <form id="auth" class="surface form-grid">
      ${signup ? '<label class="field">이름<input name="name" autocomplete="name" maxlength="80" required></label>' : ''}
      <label class="field">이메일<input name="email" type="email" autocomplete="username" maxlength="100" required></label>
      <label class="field">비밀번호<input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" ${signup ? 'minlength="8"' : ''} maxlength="128" required></label>
      ${signup ? '<p class="small muted">이 실습에서는 가상 이름과 이메일을 써 주세요. 비밀번호는 8자 이상입니다. <a href="/terms">이용약관</a>과 <a href="/privacy">개인정보 처리방침</a>을 확인할 수 있습니다.</p>' : ''}
      <p class="feedback" role="alert"></p><button class="button full">${heading}</button>
    </form>
    <p class="small">${signup ? '이미 계정이 있나요?' : '처음 이용하시나요?'} <a href="/${signup ? 'login' : 'signup'}?next=${next}">${signup ? '로그인' : '회원가입'}</a></p>`, 'narrow');

  const form = document.getElementById('auth');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('button');
    const feedback = form.querySelector('.feedback');
    submit.disabled = true;
    feedback.textContent = '';
    try {
      await api(signup ? '/api/signup' : '/api/login', Object.fromEntries(new FormData(form)));
      location.assign(nextPath());
    } catch (error) {
      feedback.textContent = error.message;
      submit.disabled = false;
    }
  });
}

const refundNotice = `<ul>
  <li>본문을 아직 받을 수 없으면 전액 환불을 신청할 수 있습니다. 약속한 시각이 지났다면 제공 지연으로 표시합니다.</li>
  <li>본문을 아직 열지 않았다면, 열람 가능일로부터 7일 이내에 전액 환불을 신청할 수 있습니다.</li>
  <li>본문을 처음 열면 단순 변심에 따른 청약철회가 제한될 수 있습니다. 상품 설명이나 계약 내용과 다르거나 제공이 늦어진 경우에는 사유를 적어 검토를 요청할 수 있습니다.</li>
  <li>유효한 청약철회는 접수일부터 3영업일 이내에 환불합니다.</li>
</ul>`;

function loadToss() {
  if (typeof window.TossPayments === 'function') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://js.tosspayments.com/v2/standard';
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error('토스페이먼츠 결제 모듈을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'));
    };
    document.head.append(script);
  });
}

async function checkout() {
  page('주문하기', '<p class="muted" role="status">주문 정보를 불러오는 중입니다.</p>', 'wide');
  const [{ user }, config] = await Promise.all([api('/api/me'), api('/api/config')]);
  if (!user) {
    location.replace('/login?next=/checkout');
    return;
  }
  page('주문하기', `<div class="checkout-layout">
    <form id="checkout" class="surface">
      <h2>결제 전 확인</h2>
      <p class="small muted">테스트 결제입니다. 실제 결제 금액은 청구되지 않습니다.</p>
      <dl class="facts"><dt>판매자</dt><dd>정리책방 (가상 판매자)</dd><dt>문의 및 접수</dt><dd>이용 문의는 실습 진행자에게, 환불 신청은 내 서재에서 접수합니다.</dd><dt>총 결제금액</dt><dd>${won(config.price)}</dd><dt>제공 기한</dt><dd>결제 승인 다음 영업일 18:00 (한국시간)</dd><dt>제공 방법</dt><dd>로그인 후 내 서재에서 본문 PDF를 엽니다.</dd></dl>
      <div class="notice"><strong>디지털 콘텐츠 청약철회 안내</strong>${refundNotice}</div>
      <p class="small"><a href="${preview}" target="_blank" rel="noopener">PDF 미리보기 (새 탭)</a> · <a href="/refund-policy" target="_blank" rel="noopener">환불 안내</a> · <a href="/terms" target="_blank" rel="noopener">이용약관</a> · <a href="/privacy" target="_blank" rel="noopener">개인정보 처리방침</a></p>
      <label class="check"><input type="checkbox" name="consent" required><span>위 사전고지를 확인하고 이용약관에 동의합니다. 본문 PDF를 받은 뒤에는 단순 변심에 따른 청약철회가 제한될 수 있음을 확인했습니다. (필수)</span></label>
      ${config.clientKey && config.checkoutMode === 'widget' ? '<div id="toss-methods"></div><div id="toss-agreement"></div>' : ''}
      <div class="checkout-action"><p class="feedback" role="alert"></p><button class="button full" type="submit" disabled>${won(config.price)} 테스트 결제하기</button></div>
    </form>
    <aside class="surface"><h2>주문 상품</h2><div class="summary">${bookImage()}<div><strong>${escapeHtml(config.bookTitle)}</strong><p class="small muted">PDF 전자책 · 1권</p></div></div><div class="summary-total"><span>결제 금액</span><strong>${won(config.price)}</strong></div></aside>
  </div>`, 'wide');

  const form = document.getElementById('checkout');
  const submit = form.querySelector('button[type="submit"]');
  const feedback = form.querySelector('.feedback');
  const consent = form.elements.consent;
  let providerReady = false;
  let toss;
  let widgets;

  function updateConsentState() {
    submit.disabled = !providerReady || !consent.checked;
  }

  consent.addEventListener('change', updateConsentState);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!providerReady || !consent.checked) return;
    submit.disabled = true;
    feedback.textContent = '';
    try {
      const order = await api('/api/orders', { disclosureConfirmed: consent.checked, consent: consent.checked, policyVersion: config.policyVersion });
      const amount = { currency: 'KRW', value: order.amount };
      const request = {
        orderId: order.orderId,
        orderName: order.orderName,
        windowTarget: 'self',
        successUrl: `${location.origin}/payment/success`,
        failUrl: `${location.origin}/payment/fail`,
      };
      if (config.checkoutMode === 'window') {
        await toss.payment({ customerKey: order.customerKey }).requestPayment({ ...request, method: 'CARD', amount });
        return;
      }
      await widgets.requestPayment(request);
    } catch (error) {
      feedback.textContent = error.message || '결제창을 열지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
      updateConsentState();
    }
  });

  if (!config.clientKey) {
    feedback.textContent = '로컬 .env에 토스페이먼츠 테스트 키를 설정하면 결제할 수 있습니다.';
    return;
  }
  try {
    await loadToss();
    toss = window.TossPayments(config.clientKey);
    if (config.checkoutMode === 'widget') {
      widgets = toss.widgets({ customerKey: user.id });
      await widgets.setAmount({ currency: 'KRW', value: config.price });
      await Promise.all([
        widgets.renderPaymentMethods({ selector: '#toss-methods', variantKey: 'DEFAULT' }),
        widgets.renderAgreement({ selector: '#toss-agreement', variantKey: 'AGREEMENT' }),
      ]);
    }
    providerReady = true;
    updateConsentState();
  } catch (error) {
    feedback.textContent = error.message || '토스페이먼츠 결제 영역을 불러오지 못했습니다.';
  }
}

async function confirmation() {
  page('결제 승인 확인 중', '<p class="muted" role="status">토스페이먼츠의 승인 결과를 확인하고 있습니다.</p>', 'narrow');
  const orderId = query.get('orderId');
  const paymentKey = query.get('paymentKey');
  const amount = Number(query.get('amount'));
  try {
    if (!orderId || !paymentKey || !Number.isSafeInteger(amount) || amount <= 0) throw new Error('결제 승인에 필요한 정보가 없습니다.');
    const { order } = await api('/api/payments/confirm', { orderId, paymentKey, amount });
    if (order.status !== 'PAID') throw new Error('결제가 아직 완료되지 않았습니다. 주문 상태는 내 서재에서 확인할 수 있습니다.');
    history.replaceState(null, '', '/orders');
    await orders('토스페이먼츠 테스트 결제가 승인되었습니다.');
  } catch (error) {
    page('결제 승인 결과', `<p class="feedback" role="alert">${escapeHtml(error.message)}</p>${button('내 서재에서 확인', '/orders')}`, 'narrow');
  }
}

function paymentFailure() {
  const code = query.get('code');
  const cancelled = code === 'PAY_PROCESS_CANCELED' || code === 'USER_CANCEL';
  if (location.search) history.replaceState(null, '', '/payment/fail');
  page(cancelled ? '결제를 취소했습니다' : '결제를 완료하지 못했습니다', `<p class="lead">${cancelled ? '결제를 다시 시작할 수 있습니다.' : '결제 내역을 확인하거나 주문을 다시 진행해 주세요.'}</p>
    ${code ? `<p class="small muted">결제 응답 코드 ${escapeHtml(code.slice(0, 70))}</p>` : ''}<div class="button-row">${button('주문 화면으로', '/checkout')}${button('내 서재', '/orders', true)}</div>`, 'narrow');
}

const statuses = {
  CREATED: '미결제',
  CONFIRMING: '결제 승인 확인 중',
  PAID: '결제 완료',
  REVIEW: '환불 검토 중',
  CANCEL_PENDING: '결제 취소 확인 중',
  REFUNDED: '환불 완료',
};

function orderCard(order) {
  const refund = order.canRefund && order.refundDecision === 'FULL';
  const review = order.canRefund && !refund;
  const id = encodeURIComponent(order.id);
  const now = order.scenarioNow ? Date.parse(order.scenarioNow) : Date.now();
  const available = order.availableAt && Date.parse(order.availableAt) <= now;
  const due = order.provisionDueAt && Date.parse(order.provisionDueAt);
  const late = due && (available ? Date.parse(order.availableAt) : now) > due;
  const provision = order.firstOpenedAt ? '열람 완료' : available ? '제공됨 · 미열람' : late ? '미제공 · 기한 지남' : '미제공';
  const formTitle = refund ? '전액 환불 신청' : '환불 검토 요청';
  return `<article class="surface">
    <header class="order-title"><div><h3>${escapeHtml(order.title)}</h3><p class="small muted">주문번호 ${escapeHtml(order.id)}${order.scenario ? ` · ${escapeHtml(order.scenario)}` : ''}</p></div><div class="order-total"><span class="status">${escapeHtml(statuses[order.status] || order.status)}</span><strong>${won(order.amount)}</strong></div></header>
    <dl class="facts">
      <dt>결제 일시</dt><dd>${when(order.paidAt)}</dd>
      <dt>본문 이용 상태</dt><dd>${provision}</dd>
      <dt>제공 기한</dt><dd>${when(order.provisionDueAt)}</dd>
      <dt>제공 일시</dt><dd>${when(order.availableAt)}${available && late ? ' (지연 제공)' : ''}</dd>
      <dt>첫 열람 일시</dt><dd>${when(order.firstOpenedAt)}</dd>
      ${order.scenarioNow ? `<dt>시나리오 기준 시각</dt><dd>${when(order.scenarioNow)}</dd>` : ''}
      ${order.refundRequestedAt ? `<dt>환불 신청 일시</dt><dd>${when(order.refundRequestedAt)}</dd>` : ''}
      ${order.refundDueAt ? `<dt>환불 처리 기한</dt><dd>${when(order.refundDueAt)}</dd>` : ''}
      ${order.refundedAt ? `<dt>환불 완료 일시</dt><dd>${when(order.refundedAt)}</dd>` : ''}
      ${order.providerCanceledAt ? `<dt>토스 잔액</dt><dd>${won(order.providerBalanceAmount)}</dd>` : ''}
      ${order.reviewRequestedAt ? `<dt>검토 접수 일시</dt><dd>${when(order.reviewRequestedAt)}</dd>` : ''}
    </dl>
    ${order.refundReason ? `<p class="notice">${escapeHtml(order.refundReason)}</p>` : ''}
    ${order.canOpen ? `<div class="order-actions button-row"><a class="button" href="/api/orders/${id}/file" data-open target="_blank" rel="noopener">${order.firstOpenedAt ? '본문 PDF 다시 열기' : '본문 PDF 처음 열기'} <span aria-hidden="true">↗</span><span class="visually-hidden">(새 탭)</span></a>${!order.firstOpenedAt ? '<span class="small muted">처음 열면 열람 시각이 기록되며 청약철회가 제한될 수 있습니다.</span>' : ''}</div>` : ''}
    ${refund || review ? `<details class="refund-actions"><summary class="button secondary">${formTitle}</summary><form class="form-grid" data-refund="${id}"><label class="field">${refund ? '신청 사유 (선택)' : '검토가 필요한 사유'}<textarea name="reason" ${review ? 'required' : ''} rows="3" maxlength="1000" placeholder="${review ? '상품 설명과 다른 부분, 제공이 지연된 경우 등' : '입력하지 않아도 신청할 수 있습니다.'}"></textarea></label><p class="feedback" role="alert"></p><div><button class="button secondary">${refund ? '환불 확정' : '검토 요청 보내기'}</button></div></form></details>` : ''}
    ${['CONFIRMING', 'CANCEL_PENDING'].includes(order.status) ? `<div class="order-actions"><button class="button secondary" data-retry="${id}">토스 처리 결과 다시 확인</button><p class="feedback" role="alert"></p></div>` : ''}
    ${order.status === 'CREATED' ? `<div class="order-actions">${button('결제 화면으로', '/checkout', true)}</div>` : ''}
  </article>`;
}

async function orders(message = '') {
  if (!message) page('내 서재', '<p class="muted" role="status">주문을 불러오는 중입니다.</p>');
  const { user } = await api('/api/me');
  if (!user) {
    location.replace('/login?next=/orders');
    return;
  }
  const { orders: items } = await api('/api/orders');
  page('내 서재', `<p class="lead">${escapeHtml(user.name)}님의 주문과 전자책을 확인하세요.</p>
    ${message ? `<p class="notice" role="status">${escapeHtml(message)}</p>` : ''}
    <h2 class="order-section">거래내역</h2>
    <div class="order-list">${items.length ? items.map(orderCard).join('') : `<div class="surface"><p>아직 주문 내역이 없습니다.</p>${button('전자책 둘러보기', '/#collection')}</div>`}</div>`);

  main.querySelectorAll('[data-retry]').forEach(button => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await api(`/api/orders/${button.dataset.retry}/retry`, {});
        await orders('토스페이먼츠의 거래 상태를 다시 확인했습니다.');
      } catch (error) {
        button.nextElementSibling.textContent = error.message;
        button.disabled = false;
      }
    });
  });

  main.querySelectorAll('[data-open]').forEach(link => {
    link.addEventListener('click', () => {
      window.addEventListener('focus', () => { orders().catch(showError); }, { once: true });
    });
  });
  main.querySelectorAll('[data-refund]').forEach(form => {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const submit = form.querySelector('button');
      const feedback = form.querySelector('.feedback');
      submit.disabled = true;
      feedback.textContent = '';
      try {
        const { order } = await api(`/api/orders/${form.dataset.refund}/refund`, { reason: form.elements.reason.value.trim() });
        const outcome = order.status === 'REFUNDED' ? '환불이 완료되었습니다.' : order.status === 'REVIEW' ? '환불 검토 요청이 접수되었습니다.' : '환불을 접수했습니다. 처리 상태를 내 서재에서 확인할 수 있습니다.';
        await orders(outcome);
      } catch (error) {
        feedback.textContent = error.message;
        submit.disabled = false;
      }
    });
  });
}

function terms() {
  page('이용약관', `<div class="legal">
    <p class="lead">정리책방에서 전자책을 주문하고 이용할 때 적용하는 조건입니다.</p>
    <section><h2>판매자 및 이용 범위</h2><p>정리책방은 전자책 거래 흐름을 확인하기 위한 가상 판매자입니다. 이 상점은 토스페이먼츠 테스트 결제를 사용합니다.</p></section>
    <section><h2>계정과 주문</h2><p>회원은 로그인한 계정으로 전자책을 주문할 수 있습니다. 주문서에 표시되는 판매자, 상품, 총액, 제공 기한, 청약철회 안내를 확인하고 결제를 진행합니다. 토스페이먼츠의 승인 결과가 서버에 기록되면 결제가 완료됩니다.</p></section>
    <section><h2>콘텐츠 제공</h2><p>결제 승인 다음 영업일 18:00(한국시간)까지 내 서재에 PDF 본문을 제공하며, 구매한 계정으로 열람할 수 있습니다. 본문을 처음 열 때 열람 일시가 기록됩니다. 무료 미리보기는 결제 및 본문 열람 기록에 영향을 주지 않습니다.</p></section>
    <section><h2>청약철회와 환불</h2><p>신청 방법, 기간, 제공이 늦어진 경우의 처리, 열람 후 검토 사유는 <a href="/refund-policy">환불 안내</a>에서 확인할 수 있습니다. 이 약관은 관련 법률에 따른 소비자의 권리를 제한하지 않습니다.</p></section>
  </div>`);
}

function privacy() {
  page('개인정보 처리방침', `<div class="legal">
    <p class="lead">정리책방 실습에서 회원가입, 전자책 주문, 환불을 처리할 때 사용하는 정보입니다.</p>
    <section><h2>처리 항목과 목적</h2><p>회원가입 시 이름, 이메일, 비밀번호를 받아 계정을 만들고 본인 주문을 확인합니다. 비밀번호는 해시로 저장합니다. 로그인 상태를 유지하는 세션 쿠키를 사용합니다.</p><p>주문번호, 결제 금액과 결제 상태, 결제 식별자, 제공·열람 시간, 결제 전 동의 기록 및 환불 신청 내용을 주문 처리와 환불 판단에 사용합니다.</p></section>
    <section><h2>결제 처리</h2><p>테스트 결제를 위해 토스페이먼츠에 임의로 만든 사용자 식별자, 주문번호, 상품명과 금액을 전달합니다. 결제수단 정보는 토스페이먼츠 결제 화면에서 입력합니다.</p></section>
    <section><h2>외부 표지 이미지</h2><p>전시용 일부 도서 표지는 교보문고 이미지 서버에서 불러옵니다. 이때 브라우저가 해당 서버에 연결하며 계정이나 주문 정보는 이미지 요청에 포함하지 않습니다.</p></section>
    <section><h2>보관과 파기</h2><p>계정과 주문 기록은 이 컴퓨터의 실습용 데이터베이스에 저장합니다. 운영자가 실습 환경을 초기화할 때 로컬 데이터베이스를 삭제하면 앱에 기록된 정보도 함께 파기됩니다. 토스페이먼츠에 생성된 테스트 거래는 토스페이먼츠에서 관리합니다.</p></section>
    <section><h2>권리 행사와 문의</h2><p>실습 정보의 열람·정정·삭제 또는 처리정지를 원하면 이 컴퓨터의 실습 진행자에게 요청해 주세요.</p></section>
  </div>`);
}

function refundPolicy() {
  page('환불 안내', `<div class="legal">
    <p class="lead">전자책이 제공됐는지, 본문을 처음 열었는지에 따라 내 서재에서 신청할 수 있는 유형이 달라집니다.</p>
    <section><h2>제공 기한과 환불 신청 기준</h2><p>결제 승인 다음 영업일 18:00(한국시간)까지 내 서재에 PDF 본문을 제공합니다. 주문 상세에 해당 주문의 제공 기한과 제공 일시를 표시합니다.</p>${refundNotice}<p>일반적인 청약철회 기간은 계약 내용을 받은 날부터 7일입니다. 콘텐츠 제공이 그보다 늦으면 제공이 시작된 날부터 7일입니다. 무료 미리보기 열람은 본문을 열었다는 기록으로 남지 않습니다.</p></section>
    <section><h2>계약 내용과 다른 경우</h2><p>상품이 표시·광고와 다르거나 계약 내용과 다르게 제공된 경우, 콘텐츠를 받은 날부터 3개월 이내이면서 그 사실을 알았거나 알 수 있었던 날부터 30일 이내에 청약철회할 수 있습니다. 내 서재에서 환불 검토 요청을 선택하고 사유를 남겨 주세요.</p><p><a href="https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&amp;lsJoLnkSeq=1027063337" target="_blank" rel="noopener">전자상거래법 제17조 (새 탭)</a></p></section>
    <section><h2>신청 방법</h2><p>로그인 후 내 서재에서 해당 주문을 찾고, 표시된 전액 환불 신청 또는 환불 검토 요청을 선택하세요. 처리 상태와 처리 기한은 주문 상세에서 확인할 수 있습니다.</p><div class="button-row">${button('내 서재 열기', '/orders')}${previewButton()}</div></section>
  </div>`);
}

async function scenarios() {
  page('환불 시나리오', '<p class="muted" role="status">테스트 주문을 불러오는 중입니다.</p>');
  const { scenarios: cases } = await api('/api/scenarios');
  if (!cases.length) {
    page('환불 시나리오', '<p>현재 이 환경에는 테스트 주문이 준비되어 있지 않습니다.</p>');
    return;
  }
  page('환불 시나리오', `<p class="lead">가상 주문 6건으로 제공 여부와 첫 열람 기록에 따른 환불 처리를 확인할 수 있습니다. 테스트 계정으로 로그인하면 현재 로그인한 계정이 바뀝니다.</p>
    <div class="scenario-grid">${cases.map((item, index) => `<article class="surface"><span class="status">${escapeHtml(item.id)}</span><h2>${escapeHtml(item.label)}</h2><p>${escapeHtml(item.description)}</p>
    <details><summary>테스트 로그인 정보</summary><p class="small">${escapeHtml(item.email)}<br>${escapeHtml(item.password)}</p></details>
    <p class="feedback" role="alert"></p><button class="button secondary" data-case="${index}">이 주문 확인</button></article>`).join('')}</div>`);
  main.querySelectorAll('button[data-case]').forEach(submit => {
    submit.addEventListener('click', async () => {
      const item = cases[Number(submit.dataset.case)];
      const feedback = submit.parentElement.querySelector('.feedback');
      submit.disabled = true;
      feedback.textContent = '';
      try {
        await api('/api/login', { email: item.email, password: item.password });
        location.assign('/orders');
      } catch (error) {
        feedback.textContent = error.message;
        submit.disabled = false;
      }
    });
  });
}

function showError(error) {
  page('요청을 처리하지 못했습니다', `<p role="alert" class="feedback">${escapeHtml(error.message)}</p>${button('책방으로 돌아가기', '/')}`, 'narrow');
}

const routes = {
  '/': home,
  '/book': book,
  '/checkout': checkout,
  '/login': () => auth(false),
  '/signup': () => auth(true),
  '/orders': orders,
  '/terms': terms,
  '/privacy': privacy,
  '/refund-policy': refundPolicy,
  '/scenarios': scenarios,
  '/payment/success': confirmation,
  '/payment/fail': paymentFailure,
};

Promise.resolve().then(() => {
  if (Object.hasOwn(routes, path)) return routes[path]();
  page('페이지를 찾을 수 없습니다', '<p>주소를 확인하거나 책방 홈으로 돌아가 주세요.</p>');
}).catch(showError);

api('/api/me').then(({ user }) => {
  if (!user) return;
  const link = document.getElementById('account-link');
  const logout = document.createElement('button');
  logout.className = link.className;
  logout.type = 'button';
  logout.textContent = '로그아웃';
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
      await api('/api/logout', {});
      location.assign('/');
    } catch (error) {
      logout.disabled = false;
      showError(error);
    }
  });
  link.replaceWith(logout);
}).catch(() => {});
