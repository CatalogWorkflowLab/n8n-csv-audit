// Run the same code as the n8n workflow and verify the example reports.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const base = path.dirname(fileURLToPath(import.meta.url));
const workflow = JSON.parse(fs.readFileSync(path.join(base, 'workflow.json'), 'utf8'));
const source = fs.readFileSync(path.join(base, 'audit.js'), 'utf8').replaceAll('\r\n', '\n');
assert.equal(workflow.nodes.find(n => n.name === 'Audit CSV').parameters.jsCode, source);
function execute(...items) {
  return vm.runInNewContext('(() => {\n' + source + '\n})()', {
    $input: { all: () => items },
  });
}
function run(name) {
  const csv = fs.readFileSync(path.join(base, name + '.csv'), 'utf8');
  return execute({ json: { csv } });
}
function check(name, fn) { fn(); console.log('PASS ' + name); }
check('clean CSV', () => {
  const [data, report] = run('clean');
  assert.equal(data.json.row_count, 2);
  assert.equal(report.json.issue_count, 0);
  assert.match(data.json.csv, /A-1,10\.00,Alpha,2,/);
});
check('same-price duplicates', () => {
  const [, report] = run('same_price');
  assert.equal(report.json.issue_count, 2);
  assert.equal((report.json.csv.match(/duplicate_same_price/g) || []).length, 2);
});
check('conflicting prices', () => {
  const [, report] = run('conflict');
  assert.equal(report.json.issue_count, 2);
  assert.equal((report.json.csv.match(/price_conflict/g) || []).length, 2);
});
check('empty SKU', () => {
  const [, report] = run('empty_sku');
  assert.equal(report.json.issue_count, 1);
  assert.match(report.json.csv, /2,,10,empty_sku/);
});
check('quoted commas, escaped quotes and newline', () => {
  const [data, report] = run('quoted');
  assert.equal(data.json.row_count, 2);
  assert.equal(report.json.issue_count, 0);
  assert.match(data.json.csv, /"A,1",10\.00,"Quoted, ""item"""/);
  assert.match(data.json.csv, /"Line one\nLine two"/);
});
check('semicolon delimiter and quoted semicolon', () => {
  const [data, report] = run('semicolon');
  assert.equal(data.json.row_count, 2);
  assert.equal(report.json.issue_count, 0);
  assert.match(data.json.csv, /A;1,10,Part; one,2,/);
});
check('invalid prices', () => {
  const [, report] = run('invalid_price');
  assert.equal(report.json.issue_count, 2);
  assert.equal((report.json.csv.match(/invalid_price/g) || []).length, 2);
});
check('malformed quoted CSV rejected', () => {
  assert.throws(() => run('malformed_quote'), /Unclosed quoted field/);
});
check('mixed demonstration produces separate files', () => {
  const [data, report] = run('mixed_demo');
  assert.equal(data.json.file_name, 'annotated.csv');
  assert.equal(report.json.file_name, 'report.csv');
  assert.equal(data.json.row_count, 8);
  assert.equal(report.json.issue_count, 6);
  assert.equal(report.json.csv, fs.readFileSync(path.join(base, 'mixed_report.csv'), 'utf8'));
  assert.equal(data.json.csv, fs.readFileSync(path.join(base, 'mixed_annotated.csv'), 'utf8'));
});

check('formula-like cells encoded for spreadsheet viewing', () => {
  const csv = 'SKU,price,name\nF-1,1,=1+1\n=1+1,2,plain\nG-1,=1+1,plain';
  const [annotated, report] = execute({ json: { csv } });
  assert.match(annotated.json.csv, /F-1,1,"\t=1\+1"/);
  assert.match(annotated.json.csv, /"\t=1\+1",2,plain/);
  assert.match(report.json.csv, /4,G-1,"\t=1\+1",invalid_price/);
  assert.equal(report.json.issue_count, 1);
  assert.match(csv, /F-1,1,=1\+1/);
});
check('manual demo explicitly labels outputs', () => {
  const [rows, issues] = execute({ json: {} });
  assert.equal(rows.json.file_name, 'demo-annotated.csv');
  assert.equal(issues.json.file_name, 'demo-report.csv');
  assert.equal(issues.json.issue_count, 2);
  assert.equal((issues.json.csv.match(/price_conflict/g) || []).length, 2);
});
check('invalid mappings cannot silently fall back to a demo', () => {
  for (const json of [{ csv: null }, { csv: 42 }, { json: { csv: 'bad' } }, { data: '' }]) {
    assert.throws(() => execute({ json }), /top-level field csv/);
  }
  assert.throws(() => execute({ json: { csv: '' } }), /CSV is empty/);
  assert.throws(() => execute({ json: {}, binary: { data: {} } }), /Convert the file/);
});
check('never silently ignore extra items', () => {
  assert.throws(() => execute({ json: {} }, { json: {} }), /one input item/);
  assert.throws(() => execute(), /one input item/);
});
check('reserved columns rejected, regardless of case or spaces', () => {
  for (const key of [' issues ', 'Source_Row']) {
    assert.throws(() => execute({ json: { csv: 'sku,price,' + key + '\nA,1,x' } }), /Reserved header/);
  }
});
check('SKU 0017 is different from 17', () => {
  const [, issues] = execute({ json: { csv: 'SKU,price\n0017,8\n17,9' } });
  assert.equal(issues.json.issue_count, 0);
});
