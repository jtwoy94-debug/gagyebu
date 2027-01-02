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

// 반복을 고친다. 이미 적힌 기록은 그대로 두고, 앞날로 미리 적어 둔 같은 내역은 함께 고친다(안 고치면 applyRepeats가 못 알아보고 또 적는다)
function saveRepeat(data, id, fields, today) {
  const old = data.repeats.find((p) => p.id === id);
  const change = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v !== old[k]));
  if (!Object.keys(change).length) return { next: data, ahead: 0 };
  const { day, ...rest } = change;
  const months = new Set(); // 같은 반복이 두 개일 수 있어 한 달에 하나만 이 반복의 것으로 본다
  let { next } = old;
  let ahead = 0;
  const records = data.records.map((r) => {
    const m = r.date.slice(0, 7);
    if (r.repeatId || !old.memo || m < old.next || months.has(m) || r.memo !== old.memo || r.amount !== old.amount || r.kind !== old.kind) return r;
    months.add(m);
    if (r.date <= today) { // 이번 달 것은 손으로 이미 적었으니 다음 달부터 적는다
      next = nextMonth(m);
      return { ...r, repeatId: id };
    }
    ahead++;
    return { ...r, ...rest, ...(day && { date: dueDate(m, day) }) };
  });
  return { next: { ...data, records, repeats: data.repeats.map((p) => (p === old ? { ...p, ...change, next } : p)) }, ahead };
}

// 그달에 앞으로 적힐 반복. 실제로 적힐 때와 같은 규칙으로 계산하고 저장하지는 않는다
function plannedRecords(data, month) {
  return applyRepeats(data, `${month}-31`).records.slice(data.records.length).filter((r) => r.date.startsWith(month));
}

const SEP = ' · ';

// 기록은 분류를 이름으로 가리킨다. 이름이 겹치면(기타) 같은 구분, 그다음 매출/지출이 같은 쪽을 고른다
function findCategory(categories, name, kind) {
  const same = categories.filter((c) => c.name === name);
  return same.find((c) => c.kind === kind) || same.find((c) => (c.kind === 'sales') === (kind === 'sales')) || same[0];
}

// old 분류의 이름이 바뀔 때, 어떤 분류 이름이 무엇이 되는지 알려 준다
function renamer(categories, old, full) {
  return (name, kind) => {
    const own = findCategory(categories, name, kind);
    if (own === old) return full;
    const below = name.startsWith(old.name + SEP) && findCategory(categories, old.name, own ? own.kind : kind) === old;
    return below ? full + name.slice(old.name.length) : name;
  };
}

// old가 없으면 추가, 있으면 수정. 이름을 바꾸면 하위 분류, 기록, 반복도 함께 바꾼다
function saveCategory(data, old, { name, parent, kind }) {
  const short = name.trim().replace(/\s+/g, ' ');
  if (!short) throw new Error('이름을 적어 주세요.');
  if (short.includes(SEP)) throw new Error("이름에 ' · '는 쓸 수 없습니다.");
  const full = parent ? parent + SEP + short : short;
  const inUse = data.categories.some((c) => c.name === full || c.parent === full) ||
    (old && [...data.records, ...data.repeats].some((x) => x.category === full));
  if (full !== old?.name && inUse) throw new Error('이미 있는 이름입니다.');
  if (!old) return { ...data, categories: [...data.categories, { name: full, parent, kind }] };

  const all = data.categories.includes(old) ? data.categories : [...data.categories, old];
  const rename = renamer(all, old, full);
  const move = (x) => ({ ...x, category: rename(x.category, x.kind) });
  return {
    ...data,
    records: data.records.map(move),
    repeats: data.repeats.map(move),
    categories: all.map((c) => (c === old ? { ...c, name: full, kind }
      : { ...c, name: rename(c.name, c.kind), parent: c.parent && rename(c.parent, c.kind) })),
  };
}

// old를 지우면 선택 목록에서 빠지는 분류들. 대분류는 하위까지 함께 빠진다
function removedWith(categories, old) {
  const all = categories.includes(old) ? categories : [...categories, old];
  return all.filter((c) => c === old || (c.parent && findCategory(all, c.parent, c.kind) === old));
}

// 전에 적은 내용 중 text가 들어간 것을 최근 것부터 다섯 개까지. 같은 내용은 가장 최근 기록 하나만 준다
function suggest(records, text, today) {
  const plain = (s) => s.replace(/\s/g, '').toLowerCase();
  const key = plain(text);
  const latest = new Map();
  if (key) for (const r of records) {
    if (r.date <= today && plain(r.memo).includes(key) && !(latest.get(r.memo)?.date > r.date)) latest.set(r.memo, r);
  }
  return [...latest.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
}

// 한 해의 달별 합계. 매출이 없는 달의 순수익과 남은 돈은 null, 오지 않은 달은 값이 없다. 합계에서도 뺀다
function summarizeYear(records, year, thisMonth) {
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    if (month > thisMonth) return { month };
    const t = summarize(records, month);
    return { month, sales: t.sales, profit: t.sales ? t.profit : null, saving: t.saving, left: t.sales ? t.left : null };
  });
  const sum = (k) => months.reduce((a, m) => (m[k] == null ? a : a + m[k]), null);
  return { months, total: { sales: sum('sales'), profit: sum('profit'), saving: sum('saving'), left: sum('left') } };
}

if (typeof module !== 'undefined') module.exports = { KINDS, summarize, parseAmount, applyRepeats, newId, nextMonth, findCategory, saveCategory, removedWith, plannedRecords, saveRepeat, suggest, summarizeYear };
