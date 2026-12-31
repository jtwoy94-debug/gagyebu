const KEY = 'gagyebu';
const emptyData = () => ({ version: 1, records: [], repeats: [], categories: [], lastBackup: null });

function parseData(json) {
  const d = JSON.parse(json);
  const str = (v) => typeof v === 'string';
  const item = (x) => x && str(x.id) && Number.isInteger(x.amount) && x.amount > 0 &&
    ['sales', 'biz', 'living', 'saving'].includes(x.kind) && str(x.category) && str(x.memo) && str(x.pay);
  const valid = d && d.version === 1 &&
    Array.isArray(d.records) && d.records.every((r) => item(r) && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) &&
    Array.isArray(d.repeats) && d.repeats.every((p) => item(p) && /^\d{4}-\d{2}$/.test(p.next) && p.day >= 1 && p.day <= 31) &&
    Array.isArray(d.categories) && d.categories.every((c) => c && str(c.name) && str(c.parent) && str(c.kind));
  if (!valid) throw new Error('가계부 파일 형식이 아닙니다');
  return d;
}

// 손상된 데이터는 던진다. 빈 데이터로 덮어쓰면 복구할 수 없다.
function load(storage) {
  const json = storage.getItem(KEY);
  return json === null ? emptyData() : parseData(json);
}

function save(storage, data) {
  try {
    storage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

if (typeof module !== 'undefined') module.exports = { parseData, load, save, emptyData };
