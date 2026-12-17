export const price = 19000;
export const bookTitle = '하루 10분, 나만의 소비 기록';
export const policy = Object.freeze({
  version: '2026-12-17.2',
  bookTitle, price, currency: 'KRW', timezone: 'Asia/Seoul',
  provisionBusinessDays: 1, provisionDueHour: 18, withdrawalDays: 7, refundBusinessDays: 3,
  terms: [
    '판매자 및 이용 범위 | 정리책방은 전자책 거래 실습용 가상 판매자입니다. 이 상점은 토스페이먼츠 테스트 결제를 사용합니다.',
    '계정과 주문 | 회원은 로그인한 계정으로 전자책을 주문할 수 있습니다. 주문서에 표시되는 판매자, 상품, 총액, 제공 기한, 청약철회 안내를 확인하고 결제를 진행합니다. 토스페이먼츠의 승인 결과가 서버에 기록되면 결제가 완료됩니다.',
    '콘텐츠 제공 | 결제 승인 다음 영업일 18:00(한국시간)까지 내 서재에 PDF 본문을 제공하며, 구매한 계정으로 열람할 수 있습니다. 본문을 처음 열 때 이용 일시가 기록됩니다. 무료 미리보기는 결제 및 본문 이용 기록에 영향을 주지 않습니다.',
    '청약철회와 환불 | 이 계약의 환불 안내에서 신청 방법, 기간, 제공 지연, 이용 후 검토 사유를 확인할 수 있습니다. 이 약관은 관련 법률에 따른 소비자의 권리를 제한하지 않습니다.',
  ].join('\n'),
  notice: [
    '주문 안내 | 정리책방 (가상 판매자) / 하루 10분, 나만의 소비 기록 / 전자책 PDF 1권 / 총액 19,000원 / 토스페이먼츠 테스트 결제',
    '기한과 기준 | 계약 내용을 받은 날부터 7일, 콘텐츠 제공이 더 늦으면 실제 제공일부터 7일 이내에 청약철회를 신청할 수 있습니다. 본문 제공 전 또는 약속한 시각 이후 미제공이면 전액 환불합니다. 제공 후에도 해당 기간 안에 본문을 이용하지 않았다면 전액 환불합니다.',
    '이용 후 또는 기간 경과 | 본문 이용을 시작하면 단순 변심에 따른 청약철회가 제한될 수 있습니다. 상품이 표시·광고 또는 계약 내용과 다른 경우에는 공급받은 날부터 3개월 이내이면서 그 사실을 알았거나 알 수 있었던 날부터 30일 이내에 청약철회할 수 있습니다. 제공 지연이나 계약 불일치 등 개별 사유는 검토 요청으로 접수합니다.',
    '문의 및 신청 | 이용 문의는 실습 진행자에게 하세요. 로그인 후 내 서재에서 해당 주문의 전액 환불 신청 또는 환불 검토 요청을 선택합니다. 주문에서 처리 상태를 확인할 수 있으며, 유효한 청약철회는 접수일부터 3영업일 이내에 환불합니다.',
  ].join('\n'),
  consent: '이용약관에 동의하며, 본문 PDF를 처음 열어 파일을 받은 뒤에는 단순 변심에 따른 청약철회가 제한될 수 있음을 확인했습니다.',
});
const dayMs = 86400000;
// Published KASA 2026 and 2027 calendars, including substitutes and election day.
const holidays = new Set([
  ...'01-01 02-16 02-17 02-18 03-01 03-02 05-01 05-05 05-24 05-25 06-03 06-06 07-17 08-15 08-17 09-24 09-25 09-26 10-03 10-05 10-09 12-25'.split(' ').map(d => '2026-' + d),
  ...'01-01 02-06 02-07 02-08 02-09 03-01 05-01 05-03 05-05 05-13 06-06 07-17 07-19 08-15 08-16 09-14 09-15 09-16 10-03 10-04 10-09 10-11 12-25 12-27'.split(' ').map(d => '2027-' + d),
]);
function isBusinessDay(date) {
  return date.getUTCDay() !== 0 && date.getUTCDay() !== 6 && !holidays.has(date.toISOString().slice(0, 10));
}

export function businessDeadline(instant, days, hour = 18) {
  const kst = new Date(Date.parse(instant) + 9 * 3600000);
  kst.setUTCHours(0, 0, 0, 0);
  while (days > 0) {
    kst.setUTCDate(kst.getUTCDate() + 1);
    if (isBusinessDay(kst)) days--;
  }
  return new Date(kst.getTime() + (hour - 9) * 3600000).toISOString();
}

export function withdrawalDeadline(instant, days) {
  const kst = new Date(Date.parse(instant) + 9 * 3600000);
  kst.setUTCHours(0, 0, 0, 0);
  kst.setUTCDate(kst.getUTCDate() + days);
  while (!isBusinessDay(kst)) kst.setUTCDate(kst.getUTCDate() + 1);
  return new Date(kst.getTime() + dayMs - 9 * 3600000 - 1).toISOString();
}

export const scenarioDefinitions = [
  ['S1', '제공 기한 전 · 미제공', '아직 제공 기한이 남았습니다. 본문을 받기 전에 전액 환불을 신청합니다.'],
  ['S2', '제공 기한 경과 · 미제공', '제공 기한이 지났지만 본문을 받지 못했습니다. 제공 지연을 사유로 전액 환불을 신청합니다.'],
  ['S3', '기한 내 제공 · 미이용', '기한 안에 제공된 본문을 아직 열지 않았습니다. 제공 후 7일 이내에 전액 환불을 신청합니다.'],
  ['S4', '지연 제공 · 미이용', '늦게 제공된 본문을 아직 열지 않았습니다. 실제 제공 시점부터 7일 이내에 전액 환불을 신청합니다.'],
  ['S5', '기한 내 제공 · 이용 시작', '기한 안에 제공된 본문을 이미 열었습니다. 환불을 신청하면 사유와 이용 기록을 검토합니다.'],
  ['S6', '지연 제공 · 이용 시작', '늦게 제공된 본문을 이미 열었습니다. 제공 지연과 이용 기록을 함께 검토합니다.'],
];

export function entitlement(order, now) {
  const rules = JSON.parse(order.policySnapshot);
  if (!order.paidAt) return ['NONE', '결제 승인 전입니다.'];
  if (!order.availableAt || order.availableAt > now) {
    return ['FULL', now > order.provisionDueAt
      ? '제공 기한이 지난 뒤에도 본문을 받지 못해 전액 환불 대상입니다.'
      : '본문 제공 전이므로 기한이 남아 있어도 전액 환불 대상입니다.'];
  }
  const late = order.availableAt > order.provisionDueAt ? '기한을 지나 제공한' : '기한 안에 제공한';
  if (order.firstOpenedAt) return ['REVIEW', late + ' 본문을 이용한 기록이 있어 환불 사유를 검토합니다.'];
  if (now <= withdrawalDeadline(order.availableAt, rules.withdrawalDays))
    return ['FULL', late + ' 본문을 이용하지 않았고 실제 제공 후 7일 이내여서 전액 환불 대상입니다.'];
  return ['EXPIRED', '실제 제공 후 7일이 지나 단순 변심에 따른 전액 환불 기간이 끝났습니다.'];
}
