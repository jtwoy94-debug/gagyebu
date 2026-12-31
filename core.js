const KINDS = { sales: '매출', biz: '사업비', living: '생활비', saving: '저축' };

function summarize(records, month) {
  const t = { sales: 0, biz: 0, profit: 0, living: 0, saving: 0, left: 0 };
  for (const r of records) if (r.date.startsWith(month)) t[r.kind] += r.amount;
  t.profit = t.sales - t.biz;
  t.left = t.profit - t.living - t.saving;
  return t;
}

function parseAmount(text) {
  const s = String(text).replace(/[,\s]/g, '');
  return /^\d+$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

function nextMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

function dueDate(month, day) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(Math.min(day, new Date(y, m, 0).getDate())).padStart(2, '0')}`;
}

function applyRepeats(data, today) {
  const added = [];
  const used = new Set(); // 손으로 적은 기록 하나는 반복 하나만 대신한다
  const repeats = data.repeats.map((p) => {
    let next = p.next;
    for (; dueDate(next, p.day) <= today; next = nextMonth(next)) {
      const same = data.records.find((r) => !used.has(r) && !r.repeatId && p.memo && r.date.startsWith(next) &&
        r.memo === p.memo && r.amount === p.amount && r.kind === p.kind);
      if (same) used.add(same);
      else added.push({ id: newId(), repeatId: p.id, date: dueDate(next, p.day), amount: p.amount, kind: p.kind, category: p.category, memo: p.memo, pay: p.pay });
    }
    return { ...p, next };
  });
  return { ...data, repeats, records: [...data.records, ...added] };
}

if (typeof module !== 'undefined') module.exports = { KINDS, summarize, parseAmount, applyRepeats, newId, nextMonth };
