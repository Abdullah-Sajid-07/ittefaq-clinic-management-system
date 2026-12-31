import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ITTEFAQ_SHOP_STOCK,
  mergeImportedStockItems,
  parseStockImportText,
} from './stockImport';

test('ITTEFAQ_SHOP_STOCK has exact verified item count, total units, and resolved clarifications', () => {
  assert.equal(ITTEFAQ_SHOP_STOCK.length, 262);
  const totalUnits = ITTEFAQ_SHOP_STOCK.reduce((sum, item) => sum + item.quantity, 0);
  assert.equal(totalUnits, 356);

  const find = (remedy: string, potency?: string) =>
    ITTEFAQ_SHOP_STOCK.find(
      (i) =>
        i.remedy.toLowerCase() === remedy.toLowerCase() &&
        (!potency || i.potency.toLowerCase() === potency.toLowerCase())
    );

  // User clarifications & merged totals
  assert.equal(find('Avena Sativa', 'Q')?.quantity, 2);
  assert.equal(find('Teucrium Marum', '30 (Masood)')?.quantity, 2);
  assert.equal(find('Kali Carbonicum', '30 (Masood)')?.quantity, 2);
  assert.equal(find('Paul Brooks No. 23')?.quantity, 1);
  assert.equal(find('Paul Brooks No. 4')?.quantity, 1);
  assert.equal(find('Broncal Syrup')?.quantity, 5);
  assert.equal(find('Ruta Syrup')?.quantity, 6);
  assert.equal(find('Hensels Syrup')?.quantity, 6);
  assert.equal(find('Vomit Skne Syrup')?.quantity, 1);
  assert.equal(find('Urynil Syrup')?.quantity, 3);
  assert.equal(find('Cure Cream')?.quantity, 2);
  assert.equal(find('Vision Bright Tablets')?.quantity, 1);
  assert.equal(find('BM No. 133')?.quantity, 2);
  assert.equal(find('BM No. 205')?.quantity, 2);
  assert.equal(find('BM No. 106')?.quantity, 2);
  assert.equal(find('BM No. 66')?.quantity, 2);
  assert.equal(find('MS No. 1')?.quantity, 2);
  assert.equal(find('Crystopan Plus Drops')?.quantity, 1);
  assert.equal(find('Rauwolfia Compound Drops')?.quantity, 2);
  assert.equal(find('Rene Cure Drops')?.quantity, 2);
  assert.equal(find('CT-1 Anemrosis')?.quantity, 2);
  assert.equal(find('CT-15 Bio Plasma')?.quantity, 2);
  assert.equal(find('HR No. 74')?.potency, 'HR Loose Bottle');
  assert.equal(find('HR No. 90')?.quantity, 3);
  assert.equal(find('FF-Cure')?.quantity, 2);

  // Ensure no duplicate (remedy + potency) keys exist in shop stock
  const keys = new Set(
    ITTEFAQ_SHOP_STOCK.map(
      (i) => `${i.remedy.trim().toLowerCase()}||${i.potency.trim().toLowerCase()}`
    )
  );
  assert.equal(keys.size, ITTEFAQ_SHOP_STOCK.length);
});

test('parseStockImportText supports CSV rows, informal lines, and replaces duplicates with newer lines', () => {
  const raw = `
    Remedy, Potency, Quantity, Unit, Price
    Sulphur, 200, 5, Bottle (30ml), 350
    2 Diarnil Syrup
    Broncal Syrup 1 more
    Broncal Syrup 3 more
    HR No 12 — Quantity 2
    Kent 7
  `;
  const parsed = parseStockImportText(raw);
  assert.equal(parsed.length, 5);

  const sulphur = parsed.find((p) => p.remedy === 'Sulphur');
  assert.equal(sulphur?.potency, '200');
  assert.equal(sulphur?.quantity, 5);
  assert.equal(sulphur?.price, 350);

  const diarnil = parsed.find((p) => p.remedy === 'Diarnil Syrup');
  assert.equal(diarnil?.unit, 'Syrup');
  assert.equal(diarnil?.quantity, 2);

  // Later line replaces earlier Broncal Syrup count
  const broncal = parsed.find((p) => p.remedy === 'Broncal Syrup');
  assert.equal(broncal?.quantity, 3);

  const hr12 = parsed.find((p) => p.remedy === 'HR No 12');
  assert.equal(hr12?.quantity, 2);
});

test('mergeImportedStockItems prevents duplicate items and respects update vs skip conflict modes', () => {
  const first = mergeImportedStockItems([], ITTEFAQ_SHOP_STOCK.slice(0, 10), {
    conflictMode: 'update',
    defaultMinThreshold: 1,
  });
  assert.equal(first.addedCount, 10);
  assert.equal(first.updatedCount, 0);
  assert.equal(first.nextStock.length, 10);

  // Re-importing with 'skip' does not duplicate or touch existing items
  const skipped = mergeImportedStockItems(
    first.nextStock,
    ITTEFAQ_SHOP_STOCK.slice(0, 12),
    { conflictMode: 'skip', defaultMinThreshold: 1 }
  );
  assert.equal(skipped.addedCount, 2);
  assert.equal(skipped.skippedCount, 10);
  assert.equal(skipped.nextStock.length, 12);

  // Re-importing with modified qty in 'update' updates matching item in place
  const updatedDraft = { ...ITTEFAQ_SHOP_STOCK[0], quantity: 9 };
  const updated = mergeImportedStockItems(first.nextStock, [updatedDraft], {
    conflictMode: 'update',
  });
  assert.equal(updated.addedCount, 0);
  assert.equal(updated.updatedCount, 1);
  assert.equal(updated.nextStock.length, 10);
  assert.equal(
    updated.nextStock.find((s) => s.remedy === updatedDraft.remedy)?.quantity,
    9
  );
});

test('mergeImportedStockItems generates deterministic cross-device IDs for identical items', () => {
  const sample = ITTEFAQ_SHOP_STOCK.slice(0, 5);
  const deviceA = mergeImportedStockItems([], sample, { conflictMode: 'update' });
  const deviceB = mergeImportedStockItems([], sample, { conflictMode: 'update' });

  assert.deepEqual(
    deviceA.nextStock.map((s) => s.id),
    deviceB.nextStock.map((s) => s.id)
  );
  for (const item of deviceA.nextStock) {
    assert.match(item.id, /^stk-[a-z0-9-]+$/);
    assert.ok(item.id.length <= 120);
  }
});
