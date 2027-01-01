const $ = (s) => document.querySelector(s);
const won = (n) => n.toLocaleString('ko-KR');
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

let data = emptyData();
let broken = false; // 저장된 데이터를 못 읽었으면 덮어쓰지 않는다
let openedOn = today();
let month = openedOn.slice(0, 7);
let editing = null;
let listKind = null;
let choices = [];

function el(tag, text, props = {}) {
  const e = Object.assign(document.createElement(tag), props);
  if (text !== undefined) e.textContent = text;
  return e;
}

// 저장에 성공했을 때만 화면의 데이터를 바꾼다
function commit(next) {
  if (broken) { alert('저장된 데이터를 읽지 못해 저장할 수 없습니다. 백업파일을 불러오세요.'); return false; }
  if (!save(localStorage, next)) { alert('저장하지 못했습니다. 저장 공간이나 비공개 모드를 확인하세요.'); return false; }
  data = next;
  return true;
}

function show(id) {
  for (const v of ['home', 'form', 'list', 'repeats']) $('#' + v).hidden = v !== id;
  window.scrollTo(0, 0);
}

function notice() {
  const old = !data.lastBackup || Date.now() - new Date(data.lastBackup) > 30 * 86400000;
  const text = broken ? '저장된 데이터를 읽지 못했습니다. 백업파일을 불러오세요.'
    : data.records.length && old ? '백업한 지 30일이 지났거나 백업한 적이 없습니다. 내보내기를 누르세요.' : '';
  $('#notice').textContent = text;
  $('#notice').hidden = !text;
}

function home() {
  const [y, m] = month.split('-').map(Number);
  $('#month').textContent = `${y}년 ${m}월`;
  const totals = summarize(data.records, month);
  for (const [k, v] of Object.entries(totals)) $(`[data-total="${k}"]`).textContent = won(v);
  notice();
  show('home');
}

function labelPay() {
  $('#pay-label').textContent = $('#f-kind').value === 'sales' ? '받은 방법' : '결제수단';
}

function openForm(record) {
  editing = record;
  const r = record || { date: today(), amount: '', kind: listKind || 'living', category: '', memo: '', pay: '카드' };
  $('#form-title').textContent = record ? '수정' : '입력';
  // 이름이 같은 분류(기타)가 있어 이름이 아니라 순서로 고른다
  choices = [{ name: '', kind: null }, ...data.categories];
  let chosen = choices.findIndex((c) => c.name === r.category && c.kind === r.kind);
  if (chosen < 0) chosen = choices.findIndex((c) => c.name === r.category);
  if (chosen < 0) chosen = choices.push({ name: r.category, kind: null }) - 1;
  $('#f-category').replaceChildren(...choices.map((c, i) => {
    const twin = choices.some((x) => x !== c && x.name === c.name);
    return el('option', (c.name || '(없음)') + (twin && c.kind ? ` (${KINDS[c.kind]})` : ''), { value: i });
  }));
  $('#f-date').value = r.date;
  $('#f-amount').value = r.amount;
  $('#f-category').value = chosen;
  $('#f-kind').value = r.kind;
  labelPay();
  $('#f-memo').value = r.memo;
  if (r.pay && ![...$('#f-pay').options].some((o) => o.value === r.pay)) $('#f-pay').append(el('option', r.pay));
  $('#f-pay').value = r.pay;
  $('#f-repeat').checked = false;
  $('#repeat-row').hidden = !!record;
  $('#f-delete').hidden = !record;
  show('form');
}

function openList(kind) {
  listKind = kind;
  const rows = data.records.filter((r) => r.kind === kind && r.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));
  const sums = new Map();
  for (const r of rows) sums.set(r.category, (sums.get(r.category) || 0) + r.amount);
  $('#list-title').textContent = `${Number(month.slice(5))}월 ${KINDS[kind]}`;
  $('#list-total').textContent = won(rows.reduce((a, r) => a + r.amount, 0));
  $('#by-category').replaceChildren(...[...sums].sort((a, b) => b[1] - a[1]).map(([name, sum]) => {
    const li = el('li');
    li.append(el('span', name || '(없음)'), el('b', won(sum)));
    return li;
  }));
  $('#records').replaceChildren(...rows.map((r) => {
    const button = el('button', undefined, { type: 'button', onclick: () => openForm(r) });
    button.append(el('span', `${r.date.slice(5)} ${r.memo || r.category}`), el('span', won(r.amount)));
    const li = el('li');
    li.append(button);
    return li;
  }));
  show('list');
}

function openRepeats() {
  $('#repeat-list').replaceChildren(...data.repeats.map((p) => {
    const select = el('select', undefined, { ariaLabel: `${p.memo} 구분` });
    select.append(...Object.entries(KINDS).map(([value, name]) => el('option', name, { value })));
    select.value = p.kind;
    select.onchange = () => {
      commit({ ...data, repeats: data.repeats.map((x) => (x.id === p.id ? { ...x, kind: select.value } : x)) });
      openRepeats();
    };
    const remove = el('button', '삭제', {
      type: 'button',
      onclick: () => {
        if (!confirm(`'${p.memo || p.category}' 반복을 삭제할까요? 이미 적힌 기록은 남습니다.`)) return;
        commit({ ...data, repeats: data.repeats.filter((x) => x.id !== p.id) });
        openRepeats();
      },
    });
    const li = el('li');
    li.append(el('span', `${p.day}일 ${p.memo || p.category} ${won(p.amount)}`), select, remove);
    return li;
  }));
  show('repeats');
}

function catchUp() {
  if (broken) return;
  const next = applyRepeats(data, today());
  if (JSON.stringify(next) !== JSON.stringify(data)) commit(next);
}

function back() {
  editing = null;
  if (listKind) openList(listKind); else home();
}

$('#f-kind').replaceChildren(...Object.entries(KINDS).map(([value, name]) => el('option', name, { value })));
$('#f-category').onchange = () => {
  const { kind } = choices[$('#f-category').value];
  if (kind) $('#f-kind').value = kind;
  labelPay();
};
$('#f-kind').onchange = labelPay;

$('#form').onsubmit = (e) => {
  e.preventDefault();
  const amount = parseAmount($('#f-amount').value);
  const date = $('#f-date').value;
  if (!amount) return alert('금액은 1 이상의 숫자로 적어 주세요.');
  if (!date) return alert('날짜를 골라 주세요.');
  const fields = { date, amount, kind: $('#f-kind').value, category: choices[$('#f-category').value].name, memo: $('#f-memo').value.trim(), pay: $('#f-pay').value };
  const records = editing
    ? data.records.map((r) => (r.id === editing.id ? { ...r, ...fields } : r))
    : [...data.records, { id: newId(), ...fields }];
  let repeats = data.repeats;
  if (!editing && $('#f-repeat').checked) {
    const { date: _, ...rest } = fields;
    repeats = [...repeats, { id: newId(), ...rest, day: Number(date.slice(8)), next: nextMonth(date.slice(0, 7)) }];
  }
  if (!commit({ ...data, records, repeats })) return;
  catchUp();
  back();
};

$('#f-delete').onclick = () => {
  if (!confirm('이 기록을 삭제할까요?')) return;
  if (commit({ ...data, records: data.records.filter((r) => r.id !== editing.id) })) back();
};

// 파일이 실제로 저장됐을 때만 백업한 것으로 친다
$('#export').onclick = async () => {
  if (broken) return alert('읽지 못한 데이터는 내보낼 수 없습니다.');
  const next = { ...data, lastBackup: new Date().toISOString() };
  const file = new File([JSON.stringify(next)], `gagyebu-${today()}.json`, { type: 'application/json' });
  // 아이폰 홈 화면 앱은 다운로드 링크가 불안정해 공유 창을 쓴다
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name !== 'AbortError') alert('내보내지 못했습니다. 다시 시도해 주세요.');
      return;
    }
  } else {
    const a = el('a', undefined, { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    if (!confirm('백업파일이 저장됐나요?')) return;
  }
  commit({ ...data, lastBackup: next.lastBackup });
  notice();
};

async function importFile(input) {
  const file = input.files[0];
  if (!file) return;
  let next;
  try {
    next = parseData(await file.text());
  } catch {
    return alert('가계부 파일이 아니거나 손상됐습니다. 기존 기록은 그대로입니다.');
  } finally {
    input.value = '';
  }
  if (!confirm(`현재 기록 ${broken ? '(읽지 못함)' : data.records.length + '건'}을 ${next.records.length}건으로 교체합니다.`)) return;
  const wasBroken = broken;
  broken = false;
  if (!commit(next)) { broken = wasBroken; return; }
  catchUp();
  listKind = null;
  home();
  if (data.repeats.length) openRepeats();
}

$('#import').onchange = (e) => importFile(e.target);
$('#add').onclick = () => openForm(null);
$('#show-repeats').onclick = openRepeats;
for (const b of document.querySelectorAll('[data-kind]')) b.onclick = () => openList(b.dataset.kind);
for (const b of document.querySelectorAll('.back')) {
  b.onclick = () => {
    if (b.closest('#form')) return back();
    listKind = null;
    home();
  };
}
for (const [id, step] of [['prev', -1], ['next', 1]]) {
  $('#' + id).onclick = () => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + step, 1);
    month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    home();
  };
}
// 홈 화면 앱은 새로 열지 않고 다시 보이는 경우가 많다
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  catchUp();
  if (openedOn !== today()) {
    if (month === openedOn.slice(0, 7)) month = today().slice(0, 7);
    openedOn = today();
  }
  if (!$('#home').hidden) home();
});

try { data = load(localStorage); } catch { broken = true; }
catchUp();
home();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
