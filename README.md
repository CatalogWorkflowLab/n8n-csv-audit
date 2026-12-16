# CSV catalog audit for n8n

## Quick start

**Try a local CSV in n8n:** [Download the portable demo ZIP (v0.1.1)](https://github.com/CatalogWorkflowLab/n8n-csv-audit/releases/download/v0.1.1/n8n-csv-file-demo-v0.1.1.zip). The file-based workflow accepts decimal points and commas. The ZIP includes both sample CSVs and four reference reports.

**Try the CSV audit:** [Open the browser demo](https://catalogworkflowlab.github.io/n8n-csv-audit/) · [Sample price list](docs/price-example.csv) · [Download the n8n workflow](https://raw.githubusercontent.com/CatalogWorkflowLab/n8n-csv-audit/main/workflow.json).

In the sample, import the price column with a decimal comma. `0017` has two different prices and is flagged on both records. `17` is a separate SKU and passes. The browser demo lets you select columns and use decimal commas. The standalone `workflow.json` linked above expects CSV text with `SKU`, `price`, and a decimal point.

**Try the [Price vs. cost practice](https://catalogworkflowlab.github.io/n8n-csv-audit/#price-cost).** Select **Use the cost-only copy**, then **Download comparison CSV**. The report contains one data row for SKU `0017`, with cost changing from `8.00` to `9.00`.

Check a supplier's price list before importing it into a store. The workflow flags missing SKUs, invalid prices, duplicates and conflicting prices. It leaves the source alone and lets the person reviewing the catalog decide which price is correct.

**Try the example.** In [mixed_demo.csv](mixed_demo.csv), A-1 occurs at 10 and 10.00, while C-3 occurs at 7 and 8. The [issue report](mixed_report.csv) distinguishes the duplicate from the conflict. The [annotated catalog](mixed_annotated.csv) keeps all eight records, including the two that passed. There are six issue entries.

## Run in n8n

1. Download [workflow.json](workflow.json) and import it into a new n8n workflow. Leave it unpublished. No credentials or additional nodes are needed.
2. Select **Execute workflow**. Open **Convert to File** to download both outputs. In `demo-report.csv`, SKU C-3 has two prices, 7 and 8. Both records are flagged as `price_conflict`.
3. To compare equivalent prices, open **Manual Trigger**, edit its output in JSON view and save this one-item array.

```json
[
  {"csv":"SKU,price,name\nA-1,10,First\nA-1,10.00,Second"}
]
```

4. Run again. Both rows should appear as `duplicate_same_price` in `report.csv`. Unpin the test input when finished.

For real input, supply **one item** with the full CSV as text in its top-level `csv` field. Extract text from uploaded files first. An empty object runs the example and labels both files with `demo-`. If you see that prefix, your data has not been checked. Missing fields on nonempty items, binary files and batches of items cause an error.

Use synthetic data in public bug reports. In hosted n8n, the input is processed on that host.

## Run the checks locally

With Node.js installed, run this in the project folder. No package installation or n8n account is needed for the tests.

```sh
node test.mjs
```

The tests compare [the source](audit.js) with the code inside the workflow and check its CSV outputs. They simulate the Code node, so file conversion in n8n is a separate manual check.

## Input and limits

- Use unique column names including `SKU` and `price`. Rename any existing `source_row` and `issues` columns first. Header matching ignores case and surrounding spaces. Input may use commas or semicolons. Output uses commas.
- SKU comparison trims surrounding spaces, preserves leading zeros and is case-sensitive. Import the SKU column as text in spreadsheets to preserve those zeros.
- Prices use a decimal point, up to two decimal places and no currency sign, grouping separators or leading zeros other than zero itself. Negative values are flagged.
- `source_row` counts logical records with the header as row 1, skipping blank lines. One record can have more than one issue.
- The entire file must fit in memory. Malformed quotes and mismatched column counts stop the run.
- The exporter prefixes formula-like cells with a tab inside quotes. This changes those exported cells. Spreadsheet behavior varies, so inspect untrusted files as text first.
