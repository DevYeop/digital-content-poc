import { businessDeadline, entitlement } from './policy.mjs';

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const pendingError = () => new HttpError(503, 'GATEWAY_PENDING', '토스페이먼츠에서 거래 결과를 확인 중입니다. 내 서재에서 다시 확인해 주세요.');
const mismatch = () => new HttpError(409, 'PAYMENT_MISMATCH', '토스페이먼츠 거래와 주문 정보가 일치하지 않습니다. 주문 내역을 확인해 주세요.');

export function tossGateway(secret) {
  return async function call(method, path, body, nonce) {
    const response = await fetch('https://api.tosspayments.com/v1/payments' + path, {
      method, signal: AbortSignal.timeout(12000), redirect: 'error',
      headers: {
        Authorization: 'Basic ' + Buffer.from(secret + ':').toString('base64'),
        'Content-Type': 'application/json', ...(nonce ? { 'Idempotency-Key': nonce } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => { throw pendingError(); });
    const data = await response.json().catch(() => { throw pendingError(); });
    if (!response.ok) {
      const code = /^[A-Z0-9_]{1,80}$/.test(data.code) ? data.code : 'GATEWAY_ERROR';
      throw new HttpError(response.status >= 500 ? 503 : 409, code,
        '토스페이먼츠에서 거래를 처리하지 못했습니다. 내 서재에서 상태를 확인해 주세요. (' + code + ')');
    }
    return data;
  };
}

function checkIdentity(order, payment) {
  if (payment.orderId !== order.id || payment.paymentKey !== order.paymentKey ||
      payment.totalAmount !== order.amount || payment.currency !== 'KRW') throw mismatch();
}

export function paymentService(db, call, clock) {
  const load = (id) => db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  const readRemote = (order) => call('GET', '/' + encodeURIComponent(order.paymentKey));

  function finishApproved(order, payment) {
    checkIdentity(order, payment);
    if (payment.status !== 'DONE' || payment.balanceAmount !== order.amount || !Number.isFinite(Date.parse(payment.approvedAt))) throw mismatch();
    const paidAt = new Date(payment.approvedAt).toISOString();
    const rules = JSON.parse(order.policySnapshot);
    const dueAt = businessDeadline(paidAt, rules.provisionBusinessDays, rules.provisionDueHour);
    db.prepare(`UPDATE orders SET status='PAID', providerApprovedAt=?, paidAt=?, provisionDueAt=?, availableAt=?,providerBalanceAmount=?
      WHERE id=? AND status='CONFIRMING' AND paymentKey=?`).run(paidAt, paidAt, dueAt, clock(),payment.balanceAmount,order.id,order.paymentKey);
    return load(order.id);
  }

  function finishCanceled(order, payment) {
    checkIdentity(order, payment);
    if (payment.status !== 'CANCELED' || payment.balanceAmount !== 0) throw pendingError();
    const entry = payment.cancels?.findLast(c => c.cancelStatus === 'DONE' && Number.isFinite(Date.parse(c.canceledAt)) && c.transactionKey);
    if (!entry) throw pendingError();
    const canceledAt = new Date(entry.canceledAt).toISOString();
    db.prepare(`UPDATE orders SET status='REFUNDED', refundedAt=?, providerCanceledAt=?, providerCancelTransactionKey=?, providerBalanceAmount=?
      WHERE id=? AND status='CANCEL_PENDING'`).run(canceledAt,canceledAt,entry.transactionKey,payment.balanceAmount,order.id);
    return load(order.id);
  }

  async function confirm(order, paymentKey, amount) {
    if (order.scenario || amount !== order.amount || (order.paymentKey && order.paymentKey !== paymentKey)) throw mismatch();
    if (!['CREATED', 'CONFIRMING'].includes(order.status)) return order;
    const wasPending = order.status === 'CONFIRMING';
    if (!wasPending) {
      const other = db.prepare('SELECT id FROM orders WHERE paymentKey=? AND id!=?').get(paymentKey, order.id);
      if (other) throw mismatch();
      db.prepare("UPDATE orders SET status='CONFIRMING', paymentKey=? WHERE id=? AND status='CREATED'").run(paymentKey, order.id);
      order = load(order.id);
    }
    if (wasPending) {
      try {
        const payment = await readRemote(order);
        checkIdentity(order, payment);
        if (payment.status === 'DONE') return finishApproved(order, payment);
        if (['EXPIRED','ABORTED'].includes(payment.status)) {
          db.prepare("UPDATE orders SET status='FAILED' WHERE id=? AND status='CONFIRMING'").run(order.id);
          throw new HttpError(409, 'PAYMENT_FAILED', '승인이 종료된 주문입니다. 결제를 새로 시작해 주세요.');
        }
      } catch (error) { if (error.code !== 'NOT_FOUND_PAYMENT') throw error; }
    }
    let approved;
    try {
      approved = await call('POST', '/confirm', {paymentKey, orderId: order.id, amount}, order.confirmNonce);
    } catch (error) {
      // A lost response can still mean the provider approved the original transaction.
      let remote;
      try { remote = await readRemote(order); } catch (lookupError) {
        if (lookupError.code === 'NOT_FOUND_PAYMENT' && ['NOT_FOUND_PAYMENT','EXPIRED_PAYMENT','INVALID_PAYMENT_KEY'].includes(error.code)) {
          db.prepare("UPDATE orders SET status='FAILED' WHERE id=? AND status='CONFIRMING'").run(order.id);
        }
        throw error;
      }
      if (remote.status !== 'DONE') throw error;
      approved = remote;
    }
    return finishApproved(order, approved);
  }

  async function refund(order, reason) {
    if (['REVIEW','REFUNDED'].includes(order.status)) return order;
    if (!['PAID','CANCEL_PENDING'].includes(order.status)) throw new HttpError(409, 'NOT_PAID', '결제가 완료된 주문에서 신청해 주세요.');
    const now = order.scenarioNow || clock();
    if (order.status === 'PAID') {
      const [decision, detail] = entitlement(order, now);
      if (decision === 'EXPIRED' || decision === 'REVIEW') {
        if (!reason) throw new HttpError(400,'REASON_REQUIRED','검토가 필요한 사유를 적어 주세요.');
        db.prepare(`UPDATE orders SET status='REVIEW',reviewRequestedAt=?,refundRequestedAt=?,
          recordedDecision=?,recordedReason=?,customerReason=? WHERE id=? AND status='PAID'`).run(now, now,'REVIEW',detail,reason,order.id);
        return load(order.id);
      }
      const rules = JSON.parse(order.policySnapshot);
      const due = new Date(Date.parse(businessDeadline(now, rules.refundBusinessDays, 24)) - 1).toISOString();
      db.prepare(`UPDATE orders SET status='CANCEL_PENDING',refundRequestedAt=?,refundDueAt=?,
        recordedDecision=?,recordedReason=?,customerReason=? WHERE id=? AND status='PAID'`).run(now, due, decision, detail, reason, order.id);
      order = load(order.id);
    }
    if (order.scenario) {
      db.prepare("UPDATE orders SET status='REFUNDED', refundedAt=? WHERE id=? AND status='CANCEL_PENDING'").run(now, order.id);
      return load(order.id);
    }
    const current = await readRemote(order);
    checkIdentity(order, current);
    if (current.status === 'CANCELED') return finishCanceled(order, current);
    if (current.status !== 'DONE' || current.balanceAmount !== order.amount) throw mismatch();
    let canceled;
    try {
      canceled = await call('POST', '/' + encodeURIComponent(order.paymentKey) + '/cancel',
        {cancelReason: '구매자 청약철회 신청', cancelAmount: order.amount}, order.cancelNonce);
    } catch (error) {
      const remote = await readRemote(order);
      if (remote.status !== 'CANCELED') throw error;
      canceled = remote;
    }
    return finishCanceled(order, canceled);
  }
  return { confirm, refund };
}
