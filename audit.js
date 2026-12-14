// n8n Code node, mode: Run Once for All Items. No external packages or API calls.
const DEMO_CSV = 'SKU,price,name\nC-3,7,First\nC-3,8,Changed';
const items = $input.all();
if (items.length !== 1) throw new Error('Pass one input item with the entire CSV as text.');
const item = items[0];
if (item.binary && Object.keys(item.binary).length) {
  throw new Error('Convert the file to text in the csv field before running the audit.');
}
const demo = item.json && Object.keys(item.json).length === 0;
const inputCsv = demo ? DEMO_CSV : item.json?.csv;
if (typeof inputCsv !== 'string') throw new Error('Set the top-level field csv to a string.');
const prefix = demo ? 'demo-' : '';

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false, afterQuote = false;
  text = text.replace(/^\uFEFF/, '');
  let commaCount = 0, semicolonCount = 0, headerQuoted = false;
  for (let i = 0; i < text.length && text[i] !== '\n' && text[i] !== '\r'; i++) {
    if (text[i] === '"') {
      if (headerQuoted && text[i + 1] === '"') i++;
      else headerQuoted = !headerQuoted;
    } else if (!headerQuoted && text[i] === ',') commaCount++;
    else if (!headerQuoted && text[i] === ';') semicolonCount++;
  }
  const delimiter = semicolonCount > commaCount ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; afterQuote = true; }
      else field += c;
    } else if (afterQuote) {
      if (c === delimiter) { row.push(field); field = ''; afterQuote = false; }
      else if (c === '\n' || c === '\r') {
        row.push(field); rows.push(row); row = []; field = ''; afterQuote = false;
        if (c === '\r' && text[i + 1] === '\n') i++;
      } else if (c !== ' ' && c !== '\t') throw new Error(`Unexpected character after quote at offset ${i}`);
    } else {
      if (c === '"') {
        if (field !== '') throw new Error(`Unexpected quote at offset ${i}`);
        quoted = true;
      } else if (c === delimiter) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        row.push(field); rows.push(row); row = []; field = '';
        if (c === '\r' && text[i + 1] === '\n') i++;
      } else field += c;
    }
  }
  if (quoted) throw new Error('Unclosed quoted field');
  if (field !== '' || row.length || afterQuote) { row.push(field); rows.push(row); }
  return rows;
}

function csvCell(value) {
  const s = String(value ?? '');
  // Spreadsheet-viewing output only: make formula-like cells text. The input is unchanged.
  const formulaLike = /^[\u0000-\u0020]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(s);
  const output = formulaLike ? '\t' + s : s;
  return formulaLike || /[",\r\n]/.test(output) ? '"' + output.replace(/"/g, '""') + '"' : output;
}
function toCsv(rows) { return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
function normalizedPrice(value) {
  const s = value.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction = ''] = s.split('.');
  return `${whole}.${(fraction + '00').slice(0, 2)}`;
}

const parsed = parseCsv(inputCsv);
if (!parsed.length) throw new Error('CSV is empty');
const headers = parsed[0];
const keys = headers.map(h => h.trim().toLowerCase());
if (new Set(keys).size !== headers.length) throw new Error('Duplicate header');
if (keys.includes('issues') || keys.includes('source_row')) {
  throw new Error('Reserved header: rename source_row or issues in the input CSV.');
}
const skuIndex = keys.indexOf('sku');
const priceIndex = keys.indexOf('price');
if (skuIndex < 0 || priceIndex < 0) throw new Error('Headers SKU and price are required');
const data = parsed.slice(1).filter(row => !(row.length === 1 && row[0] === ''));
for (let i = 0; i < data.length; i++) {
  if (data[i].length !== headers.length) throw new Error(`Column count mismatch on data row ${i + 2}`);
}
const groups = new Map();
const records = data.map((row, i) => {
  const sku = row[skuIndex].trim();
  const price = normalizedPrice(row[priceIndex]);
  const record = { row, rowNumber: i + 2, sku, price, issues: [] };
  if (!sku) record.issues.push('empty_sku');
  if (price === null) record.issues.push('invalid_price');
  if (sku) {
    if (!groups.has(sku)) groups.set(sku, []);
    groups.get(sku).push(record);
  }
  return record;
});
for (const group of groups.values()) {
  if (group.length < 2) continue;
  const validPrices = [...new Set(group.map(r => r.price).filter(p => p !== null))];
  const issue = validPrices.length > 1 ? 'price_conflict' :
    group.some(r => r.price === null) ? 'duplicate_sku' : 'duplicate_same_price';
  for (const record of group) record.issues.push(issue);
}
const annotated = toCsv([
  [...headers, 'source_row', 'issues'],
  ...records.map(r => [...r.row, r.rowNumber, r.issues.join(';')]),
]);
const reportRows = records.filter(r => r.issues.length).flatMap(r =>
  r.issues.map(issue => [r.rowNumber, r.row[skuIndex], r.row[priceIndex], issue]));
const report = toCsv([['source_row', 'SKU', 'price', 'issue'], ...reportRows]);
return [
  { json: { file_name: prefix + 'annotated.csv', csv: annotated, row_count: records.length } },
  { json: { file_name: prefix + 'report.csv', csv: report, issue_count: reportRows.length } },
];
