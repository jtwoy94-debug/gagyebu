const $ = (s) => document.querySelector(s);
const won = (n) => n.toLocaleString('ko-KR');
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

const BIZ_CARD = '사업자카드';
const NAVER_PAY = '네이버페이';

let data = emptyData();
let broken = false; // 저장된 데이터를 못 읽었으면 덮어쓰지 않는다
let openedOn = today();
let month = openedOn.slice(0, 7);
let tab = 'calendar'; // 첫 화면: 달력(calendar) 또는 요약(summary)
let picked = null; // 달력에서 누른 날짜
let editing = null; // 고치는 중인 기록 또는 반복. 반복에만 day가 있다
let listKind = null;
let pay = ''; // 직접 고른 결제수단. 구분을 오가도 기억한다
let year = null; // 한 해 표에서 보는 해
let repeatDay = null; // 반복 내역에서 고른 날짜. null이면 전체 목록
let choices = []; // 칸으로 보여 줄 분류
let chosen = null; // 입력 화면에서 고른 분류
let opened = null; // 하위가 펼쳐진 상위 분류
let managing = false;
let target = null; // 고치는 중인 분류 {old, parent}. 추가할 때 old는 null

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
  for (const v of ['home', 'form', 'list', 'repeats', 'year']) $('#' + v).hidden = v !== id;
  window.scrollTo(0, 0);
}

function notice() {
  const old = !data.lastBackup || Date.now() - new Date(data.lastBackup) > 30 * 86400000;
  const text = broken ? '저장된 데이터를 읽지 못했습니다. 요약에서 백업파일을 불러오세요.'
    : data.records.length && old ? '백업한 지 30일이 지났거나 백업한 적이 없습니다. 요약에서 내보내기를 누르세요.' : '';
  $('#notice').textContent = text;
  $('#notice').hidden = !text;
}

function home() {
  const [y, m] = month.split('-').map(Number);
  $('#month').textContent = `${y}년 ${m}월`;
  const totals = summarize(data.records, month);
  for (const [k, v] of Object.entries(totals)) $(`[data-total="${k}"]`).textContent = won(v);
  for (const t of ['calendar', 'summary']) {
    $('#' + t).hidden = t !== tab;
    $('#tab-' + t).ariaPressed = t === tab;
  }
  drawCalendar();
  notice();
  show('home');
}

// 누른 날짜. 이번 달을 보고 있으면 처음에는 오늘이다
function selectedDay() {
  if (picked?.startsWith(month)) return picked;
  return today().startsWith(month) ? today() : null;
}

function drawCalendar() {
  const rows = data.records.filter((r) => r.date.startsWith(month));
  const plan = plannedRecords(data, month); // 합계에는 넣지 않고 칸과 그날 내역에만 보여 준다
  const sums = (prefix, list = rows) => {
    const t = summarize(list, prefix);
    return { sales: t.sales, spent: t.biz + t.living, saving: t.saving, left: t.left };
  };
  for (const [k, v] of Object.entries(sums(month))) $('#cal-' + k).textContent = won(v);
  const [y, m] = month.split('-').map(Number);
  const lead = new Date(y, m - 1, 1).getDay();
  const count = new Date(y, m, 0).getDate();
  const day = selectedDay();
  $('#days').replaceChildren(...Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) => {
    const d = new Date(y, m - 1, 1 - lead + i);
    if (d.getMonth() !== m - 1) return el('div', d.getDate());
    const date = `${month}-${pad(d.getDate())}`;
    const t = sums(date);
    const names = { sales: '매출', spent: '지출', saving: '저축', left: '남은 돈' };
    const shown = Object.keys(names).filter((k) => (k === 'left' ? t.sales : t[k]));
    const p = sums(date, plan);
    const coming = ['sales', 'spent', 'saving'].filter((k) => p[k]);
    const button = el('button', undefined, {
      type: 'button',
      ariaPressed: date === day,
      ariaLabel: [`${m}월 ${d.getDate()}일`, ...shown.map((k) => `${names[k]} ${won(t[k])}`), ...coming.map((k) => `예정 ${names[k]} ${won(p[k])}`)].join(', '),
      onclick: () => { picked = date; drawCalendar(); $('#days [aria-pressed=true]').focus(); },
    });
    button.append(el('span', d.getDate(), { className: 'date' }), ...shown.map((k) => el('span', won(t[k]), { className: k })),
      ...coming.map((k) => el('span', won(p[k]), { className: `${k} planned` })));
    return button;
  }));
  $('#day-records').hidden = !day;
  if (!day) return;
  const list = rows.filter((r) => r.date === day);
  const coming = plan.filter((r) => r.date === day);
  $('#day-title').textContent = `${m}월 ${Number(day.slice(8))}일 (${'일월화수목금토'[new Date(y, m - 1, Number(day.slice(8))).getDay()]})`;
  const text = (r) => r.memo || r.category || '(없음)';
  $('#day-list').replaceChildren(...list.map((r) => recordButton(r, text(r))), ...coming.map((r) => {
    const row = el('div', undefined, { className: 'planned' });
    row.append(el('span', `${text(r)} (반복 예정)`), amountOf(r));
    return row;
  }));
  if (!list.length && !coming.length) $('#day-list').append(el('p', '기록이 없습니다.'));
}

const amountOf = (r) => el('span', won(r.amount), { className: r.kind === 'sales' ? 'sales' : r.kind === 'saving' ? 'saving' : 'spent' });

function recordButton(r, text) {
  const button = el('button', undefined, { type: 'button', onclick: () => openForm(r) });
  button.append(el('span', text), amountOf(r));
  return button;
}

// 하나만 고르는 칸들
function fillBoxes(box, name, entries) {
  box.replaceChildren(box.querySelector('legend'), ...entries.map(([value, text]) => {
    const label = el('label');
    label.append(el('input', undefined, { type: 'radio', name, value }), el('span', text));
    return label;
  }));
}

function drawPay() {
  const sales = $('#form').kind.value === 'sales';
  $('#pay-label').textContent = sales ? '받은 방법' : '결제수단';
  // 사업자카드는 매출에, 네이버페이는 지출·저축에 없다. 이미 그렇게 적힌 기록만 그대로 보여 준다
  const other = sales ? BIZ_CARD : NAVER_PAY;
  const hidden = editing?.pay === other && (editing.kind === 'sales') === sales ? null : other;
  const pays = new Set(['현금', '은행', '카드', sales ? NAVER_PAY : BIZ_CARD, editing?.pay]); // 목록에 없는 옛 결제수단도 보여 준다
  fillBoxes($('#f-pay'), 'pay', [...pays].filter((p) => p && p !== hidden).map((p) => [p, p]));
  $('#form').pay.value = pay === hidden ? '카드' : pay;
}

function openForm(record, date) {
  editing = record;
  const repeat = !!record?.day;
  const r = record || { date: date || (tab === 'calendar' && selectedDay()) || today(), amount: '', kind: listKind || 'living', category: '', memo: '', pay: '카드' };
  $('#form-title').textContent = repeat ? '반복 수정' : record ? '수정' : '입력';
  setChoices(r.category, r.kind);
  $('#date-row').hidden = repeat;
  $('#day-row').hidden = $('#repeat-hint').hidden = !repeat;
  if (repeat) $('#f-day').value = r.day; else $('#f-date').value = r.date;
  $('#f-amount').value = withCommas(String(r.amount));
  $('#form').kind.value = r.kind;
  pay = r.pay;
  drawPay();
  $('#f-memo').value = r.memo;
  $('#f-repeat').checked = false;
  $('#repeat-row').hidden = !!record;
  $('#f-more').hidden = !!record;
  $('#f-delete').hidden = !record || repeat;
  $('#saved').textContent = '';
  $('#suggest').hidden = true;
  show('form');
}

const withCommas = (digits) => digits.replace(/\B(?=(\d{3})+$)/g, ',');

// 치는 동안 쉼표를 넣고, 커서는 오른쪽에 남은 숫자 개수로 제자리를 찾는다
function formatAmount() {
  const box = $('#f-amount');
  const digits = box.value.replace(/[,\s]/g, '');
  if (/\D/.test(digits)) return; // 숫자가 아니면 그대로 두고 저장할 때 알린다
  let right = box.value.slice(box.selectionStart).replace(/[,\s]/g, '').length;
  box.value = withCommas(digits);
  let at = box.value.length;
  while (right) if (box.value[--at] !== ',') right--;
  if (box.value[at - 1] === ',') at--; // 쉼표 앞에 두어야 지우기가 숫자를 지운다
  box.setSelectionRange(at, at);
}

// 새로 적을 때만 전에 적은 내용을 추천한다
function drawSuggest() {
  const found = editing ? [] : suggest(data.records, $('#f-memo').value, today());
  $('#suggest').hidden = !found.length;
  $('#suggest').replaceChildren(...found.map((r) => {
    const text = el('span', r.memo);
    text.append(el('small', r.category || '(없음)'));
    const button = el('button', undefined, { type: 'button', onclick: () => useSuggestion(r) });
    button.append(text, el('small', `지난번 ${won(r.amount)}`));
    return button;
  }));
}

// 금액은 지난번과 다를 때가 많아 채우지 않는다
function useSuggestion(r) {
  $('#f-memo').value = r.memo;
  $('#form').kind.value = r.kind;
  setChoices(r.category, r.kind);
  pay = r.pay;
  drawPay();
  $('#suggest').hidden = true;
  $($('#f-amount').value ? '#f-category' : '#f-amount').focus({ preventScroll: true });
}

// 목록에 없는 분류(지운 상위 분류, 옛 기록의 분류)도 칸으로 보여 준다
function setChoices(name, kind) {
  choices = [...data.categories];
  const include = (c) => { if (c.name && !findCategory(choices, c.name, c.kind)) choices.push(c); };
  include({ name, parent: name.includes(SEP) ? name.slice(0, name.indexOf(SEP)) : '', kind });
  for (const c of [...choices]) include({ name: c.parent, parent: '', kind: c.kind });
  chosen = findCategory(choices, name, kind) || null;
  $('#f-category').textContent = chosen ? label(chosen, chosen.name) : '(없음)';
}

const isTwin = (name) => choices.filter((c) => c.name === name).length > 1;
const label = (c, name) => name + (isTwin(c.name) ? ` (${KINDS[c.kind]})` : '');
const shortName = (c) => (c.parent && c.name.startsWith(c.parent + SEP) ? c.name.slice(c.parent.length + SEP.length) : c.name);
const parentOf = (c) => (c?.parent ? findCategory(choices, c.parent, c.kind) : c);
// 선택 목록에 있는 칸인지. 하위만 남은 대분류도 목록에 있는 것으로 친다
const isListed = (c) => data.categories.some((x) => x === c || parentOf(x) === c);

function choose(c) {
  chosen = c;
  $('#f-category').textContent = c ? label(c, c.name) : '(없음)';
  if (c) $('#form').kind.value = c.kind;
  drawPay();
}

function tapTile(c) {
  const again = c === chosen;
  const isGroup = choices.some((x) => x.parent && parentOf(x) === c);
  if (!c?.parent) opened = c;
  if (managing) return editCategory(c, c.parent);
  choose(c);
  if (isGroup && !again) drawPicker(c); else $('#picker').close();
}

function editCategory(old, parent) {
  managing = true;
  target = { old, parent };
  const kind = old ? old.kind : parent ? opened.kind : $('#form').kind.value;
  $('#cat-title').textContent = old ? `'${shortName(old)}' 수정` : parent ? `'${parent}' 아래에 추가` : '새 분류 추가';
  $('#cat-name').value = old ? shortName(old) : '';
  $('#cat-form').kind.value = kind;
  // 이름이 겹치는 분류(기타)는 구분으로만 구별되므로 구분을 바꾸지 못하게 한다
  $('#cat-kind-row').hidden = isTwin(parent || old?.name);
  drawPicker(old);
  if (!old) $('#cat-name').focus();
}

// c를 other 자리에 끼워 넣는다
function moveCategory(c, other) {
  const moved = choices.filter((x) => x !== c);
  moved.splice(choices.indexOf(other), 0, c);
  // 하위만 남은 대분류도 순서를 가지려면 저장돼야 한다. 기록에만 남은 분류는 지운 것일 수 있어 직접 옮길 때만 저장한다
  if (!commit({ ...data, categories: moved.filter((x) => x === c || isListed(x)) })) return;
  choices = moved;
  const { scrollTop } = $('#tiles');
  drawPicker();
  $('#tiles').scrollTop = scrollTop;
}

// 칸을 꾹 누르면 끌 수 있다. 대분류끼리, 또는 한 대분류의 하위끼리만 자리를 옮긴다
const sameLevel = (a, b) => !a.parent === !b.parent && (!a.parent || parentOf(a) === parentOf(b));
let drag = null;
let dropped = false; // 끌어 놓은 뒤 따라오는 클릭은 무시한다

function startDrag() {
  const box = $('#tiles');
  Object.assign(drag, { lifted: true, scroll: box.scrollTop, max: box.scrollHeight - box.clientHeight, timer: setInterval(followFinger, 16) });
  drag.button.classList.add('lifted');
}

function followFinger() {
  const box = $('#tiles');
  const { top, bottom } = box.getBoundingClientRect();
  // 끝으로 끌고 가면 목록이 따라 움직인다
  if (drag.y < top + 24 && drag.y < drag.startY) box.scrollTop -= 4;
  if (drag.y > bottom - 24 && drag.y > drag.startY) box.scrollTop = Math.min(drag.max, box.scrollTop + 4);
  drag.button.style.transform = `translate(${drag.x - drag.startX}px, ${drag.y - drag.startY + box.scrollTop - drag.scroll}px)`;
  const under = document.elementsFromPoint(drag.x, drag.y).find((e) => e.category && e !== drag.button);
  drag.over?.classList.remove('over');
  drag.over = under && sameLevel(drag.button.category, under.category) ? under : null;
  drag.over?.classList.add('over');
}

function endDrag(drop) {
  if (!drag) return;
  const { button, over, lifted, timer } = drag;
  clearTimeout(timer);
  drag = null;
  if (!lifted) return;
  dropped = true;
  button.classList.remove('lifted');
  button.style.transform = '';
  over?.classList.remove('over');
  if (drop && over) moveCategory(button.category, over.category);
}

function drawPicker(reveal) {
  const active = managing ? target?.old : chosen;
  let shown;
  const tile = (c) => {
    const kids = c.parent ? [] : choices.filter((x) => x.parent && parentOf(x) === c);
    const button = el('button', label(c, shortName(c)), { type: 'button', ariaPressed: c === active, onclick: () => tapTile(c), category: c });
    if (c === reveal) shown = button;
    if (!kids.length && (c.parent || !managing)) return [button];
    button.ariaExpanded = c === opened;
    if (c !== opened) return [button];
    const sub = el('div', undefined, { className: 'sub' });
    sub.append(...kids.flatMap(tile));
    if (managing) sub.append(el('button', '+ 하위 추가', { type: 'button', onclick: () => editCategory(null, c.name) }));
    return [button, sub];
  };
  const none = el('button', '(없음)', { type: 'button', ariaPressed: !chosen, onclick: () => tapTile(null) });
  const add = el('button', '+ 추가', { type: 'button', onclick: () => { opened = null; editCategory(null, ''); } });
  $('#tiles').replaceChildren(...choices.filter((c) => !c.parent).flatMap(tile), ...(managing ? [] : [none]), add);
  $('#manage').ariaPressed = managing;
  $('#manage-hint').hidden = !managing || !!target;
  $('#cat-form').hidden = !target;
  $('#cat-delete').hidden = !target?.old || !isListed(target.old);
  $('#tiles .sub')?.scrollIntoView({ block: 'nearest' });
  shown?.focus();
}

function openList(kind, keepOpen) {
  listKind = kind;
  const opened = keepOpen ? [...document.querySelectorAll('#records details[open]')].map((d) => d.dataset.name) : [];
  const rows = data.records.filter((r) => r.kind === kind && r.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));
  const groups = new Map();
  for (const r of rows) groups.set(r.category, [...(groups.get(r.category) || []), r]);
  const sum = (list) => list.reduce((a, r) => a + r.amount, 0);
  $('#list-title').textContent = `${Number(month.slice(5))}월 ${KINDS[kind]}`;
  $('#list-total').textContent = won(sum(rows));
  $('#records').replaceChildren(...[...groups].sort((a, b) => sum(b[1]) - sum(a[1])).map(([name, list]) => {
    const summary = el('summary');
    summary.append(el('span', name || '(없음)'), el('b', won(sum(list))));
    const details = el('details', undefined, { open: opened.includes(name) });
    details.dataset.name = name;
    details.append(summary, ...list.map((r) => recordButton(r, `${r.date.slice(5)} ${r.memo || r.category}`)));
    return details;
  }));
  show('list');
}

function drawYear() {
  const { months, total } = summarizeYear(data.records, year, today().slice(0, 7));
  const row = (head, t) => {
    const tr = el('tr');
    const th = el('th');
    th.append(head);
    tr.append(th, ...['sales', 'profit', 'saving', 'left'].map((k) => el('td', t[k] === undefined ? '' : t[k] === null ? '–' : won(t[k]))));
    return tr;
  };
  $('#year-title').textContent = `${year}년`;
  const sum = row('합계', total);
  sum.className = 'total';
  $('#year-rows').replaceChildren(...months.map((t) => {
    const tr = row(el('button', `${Number(t.month.slice(5))}월`, { type: 'button' }), t);
    tr.onclick = () => { month = t.month; tab = 'summary'; home(); };
    return tr;
  }), sum);
  show('year');
}

function openRepeats(all) {
  repeatDay = all ? null : 0;
  drawRepeats();
  show('repeats');
}

function drawRepeats() {
  const all = repeatDay === null;
  const sorted = [...data.repeats].sort((a, b) => a.day - b.day);
  // 고른 날에 반복이 없으면 오늘이나 그다음으로 가까운 날을 보여 준다
  if (!all && !sorted.some((p) => p.day === repeatDay)) {
    const now = Number(today().slice(8));
    repeatDay = (sorted.find((p) => p.day >= now) || sorted[0])?.day || 0;
  }
  $('#repeat-all').textContent = all ? '날짜별로 보기' : '전체 목록';
  $('#repeat-days').hidden = all;
  $('#repeat-days').replaceChildren(...Array.from({ length: 31 }, (_, i) => {
    const day = i + 1;
    const count = sorted.filter((p) => p.day === day).length;
    const button = el('button', undefined, { type: 'button', disabled: !count, ariaPressed: day === repeatDay, onclick: () => { repeatDay = day; drawRepeats(); } });
    button.append(el('span', `${day}일`), el('small', count ? `${count}건` : ''));
    return button;
  }));
  $('#repeat-list').replaceChildren(...sorted.filter((p) => all || p.day === repeatDay).map((p) => {
    const select = el('select', undefined, { ariaLabel: `${p.memo} 구분` });
    select.append(...Object.entries(KINDS).map(([value, name]) => el('option', name, { value })));
    select.value = p.kind;
    select.onchange = () => {
      changeRepeat(p.id, { kind: select.value });
      drawRepeats();
    };
    const remove = el('button', '삭제', {
      type: 'button',
      className: 'remove',
      onclick: () => {
        if (!confirm(`'${p.memo || p.category}' 반복을 삭제할까요? 이미 적힌 기록은 남습니다.`)) return;
        commit({ ...data, repeats: data.repeats.filter((x) => x.id !== p.id) });
        drawRepeats();
      },
    });
    const li = el('li');
    li.append(el('button', `${p.day}일 ${p.memo || p.category} ${won(p.amount)}`, { type: 'button', className: 'edit', onclick: () => openForm(p) }), select, remove);
    return li;
  }));
}

function changeRepeat(id, fields) {
  const { next, ahead } = saveRepeat(data, id, fields, today());
  if (ahead && !confirm(`앞날로 미리 적어 둔 같은 내역 ${ahead}건도 함께 바뀝니다. 바꿀까요?`)) return false;
  if (!commit(next)) return false;
  catchUp();
  return true;
}

function catchUp() {
  if (broken) return;
  const next = applyRepeats(data, today());
  if (JSON.stringify(next) !== JSON.stringify(data)) commit(next);
}

function back() {
  const repeat = editing?.day;
  editing = null;
  if (repeat) {
    drawRepeats();
    return show('repeats');
  }
  if (listKind) openList(listKind, true); else home();
}

$('#f-day').append(...Array.from({ length: 31 }, (_, i) => el('option', `${i + 1}일`, { value: i + 1 })));
for (const id of ['#f-kind', '#cat-kind-row']) fillBoxes($(id), 'kind', Object.entries(KINDS));
$('#f-category').onclick = () => {
  managing = false;
  target = null;
  opened = parentOf(chosen);
  $('#picker').showModal();
  drawPicker(chosen);
};
$('#picker-close').onclick = () => $('#picker').close();
$('#manage').onclick = () => {
  managing = !managing;
  target = null;
  drawPicker();
};
$('#tiles').onpointerdown = (e) => {
  if (!e.isPrimary || e.button) return;
  endDrag(false);
  dropped = false;
  const button = e.target.closest('button');
  if (!button?.category) return;
  const { clientX: x, clientY: y } = e;
  drag = { button, startX: x, startY: y, x, y, timer: setTimeout(startDrag, 400) };
};
document.addEventListener('pointermove', (e) => {
  if (!drag || !e.isPrimary) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (drag.lifted) followFinger();
  else if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 8) endDrag(false); // 목록을 넘기는 중
});
document.addEventListener('pointerup', (e) => { if (e.isPrimary) endDrag(true); });
document.addEventListener('pointercancel', (e) => { if (e.isPrimary) endDrag(false); });
// 끄는 동안 아이폰이 목록을 넘기지 않게 한다
$('#tiles').addEventListener('touchmove', (e) => { if (drag?.lifted) e.preventDefault(); }, { passive: false });
$('#tiles').addEventListener('click', (e) => { if (dropped && e.detail) e.stopPropagation(); }, true);
$('#tiles').oncontextmenu = (e) => e.preventDefault();
$('#cat-delete').onclick = () => {
  const { old } = target;
  const gone = removedWith(data.categories, old);
  const used = data.records.filter((r) => gone.includes(findCategory(choices, r.category, r.kind))).length;
  const below = gone.length > 1 ? `하위 분류 ${gone.length - 1}개도 함께 목록에서 빠집니다.\n` : '';
  if (!confirm(`'${label(old, old.name)}' 분류를 삭제할까요?\n${below}이미 적은 기록 ${won(used)}건과 매월 반복은 지워지지 않고 그대로 남습니다.`)) return;
  if (!commit({ ...data, categories: data.categories.filter((c) => !gone.includes(c)) })) return;
  if (!gone.includes(chosen)) setChoices(chosen ? chosen.name : '', chosen?.kind);
  else if (!editing) setChoices('');
  else {
    // 수정 중인 기록은 원래 분류로 둔다. 다른 분류를 골랐다가 지웠으면 구분도 되돌린다
    if (chosen.name !== editing.category) $('#form').kind.value = editing.kind;
    setChoices(editing.category, editing.kind);
    drawPay();
  }
  opened = parentOf(old);
  target = null;
  drawPicker(opened);
};
$('#cat-form').onsubmit = (e) => {
  e.preventDefault();
  const { old, parent } = target;
  let next;
  try {
    next = saveCategory(data, old, { name: $('#cat-name').value, parent, kind: $('#cat-form').kind.value });
  } catch (err) {
    return alert(err.message);
  }
  const at = data.categories.indexOf(old);
  if (!commit(next)) return;
  const saved = data.categories.at(at); // 목록에 없던 분류는 맨 뒤(-1)에 들어간다
  const rename = old ? renamer(choices, old, saved.name) : (name) => name;
  setChoices(chosen ? rename(chosen.name, chosen.kind) : '', chosen === old ? saved.kind : chosen?.kind);
  opened = parentOf(saved);
  managing = false;
  target = null;
  drawPicker(saved);
};
$('#f-amount').oninput = formatAmount;
$('#f-memo').oninput = drawSuggest;
$('#f-kind').onchange = drawPay;
$('#f-pay').onchange = () => { pay = $('#form').pay.value; };

$('#form').onsubmit = (e) => {
  e.preventDefault();
  const amount = parseAmount($('#f-amount').value);
  const date = $('#f-date').value;
  if (!amount) return alert('금액은 1 이상의 숫자로 적어 주세요.');
  if (!date && !editing?.day) return alert('날짜를 골라 주세요.');
  const fields = { date, amount, kind: $('#form').kind.value, category: chosen ? chosen.name : '', memo: $('#f-memo').value.trim(), pay: $('#form').pay.value };
  if (editing?.day) {
    // 내용이 있어야 손으로 적은 같은 기록을 알아본다
    if (editing.memo && !fields.memo) return alert('내용을 적어 주세요.');
    const { date: _, ...rest } = fields;
    const day = Number($('#f-day').value);
    if (!changeRepeat(editing.id, { ...rest, day })) return;
    if (repeatDay !== null) repeatDay = day;
    return back();
  }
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
  if (e.submitter?.id !== 'f-more') return back();
  openForm(null, date);
  $('#saved').textContent = `저장했습니다: ${fields.memo || fields.category || KINDS[fields.kind]} ${won(amount)}`;
  $('#f-amount').focus({ preventScroll: true });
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
  if (data.repeats.length) openRepeats(true);
}

$('#import').onchange = (e) => importFile(e.target);
for (const t of ['calendar', 'summary']) $('#tab-' + t).onclick = () => { tab = t; home(); };
$('#add').onclick = () => openForm(null);
$('#show-year').onclick = () => { year = month.slice(0, 4); drawYear(); };
for (const [id, step] of [['prev', -1], ['next', 1]]) $('#year-' + id).onclick = () => { year = String(Number(year) + step); drawYear(); };
$('#show-repeats').onclick = () => openRepeats(false);
$('#repeat-all').onclick = () => openRepeats(repeatDay !== null);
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
    picked = null;
  }
  if (!$('#home').hidden) home();
});

try { data = load(localStorage); } catch { broken = true; }
catchUp();
home();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
