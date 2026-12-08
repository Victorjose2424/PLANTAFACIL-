import test from 'node:test';
import assert from 'node:assert/strict';
import { DXF_LAYERS, generateProjectDxf } from './dxf';
import { buildProjectSchedules, generateTechnicalPdf } from './pdf';
import { createDemoProject } from './storage';

test('generates valid ASCII DXF with 1:1 meters, all 6 layers, and LINE/LWPOLYLINE/ARC/TEXT entities', () => {
  const project = createDemoProject();
  const dxf = generateProjectDxf(project);

  assert.ok(dxf.includes('SECTION\n2\nHEADER'));
  assert.ok(dxf.includes('$INSUNITS\n70\n6'));
  assert.ok(dxf.includes('SECTION\n2\nENTITIES'));
  assert.ok(dxf.endsWith('EOF\n'));

  for (const layer of DXF_LAYERS) {
    assert.ok(dxf.includes(layer.name), `Missing layer ${layer.name}`);
  }

  assert.ok(dxf.includes('0\nLWPOLYLINE'));
  assert.ok(dxf.includes('0\nLINE'));
  assert.ok(dxf.includes('0\nARC'));
  assert.ok(dxf.includes('0\nTEXT'));
});

test('builds project schedules and generates A4 and A3 technical PDFs', () => {
  const project = createDemoProject();
  const schedules = buildProjectSchedules(project);

  assert.equal(schedules.compartmentSummaries.length, 1);
  assert.equal(schedules.openingRows.length, 4); // P1, P2, J1, PL1

  const pdfA4 = generateTechnicalPdf(project, 'a4');
  assert.ok(pdfA4.scaleLabel.startsWith('1:'));
  assert.ok(pdfA4.blob.size > 1000);

  const pdfA3 = generateTechnicalPdf(project, 'a3');
  assert.ok(pdfA3.scaleLabel.startsWith('1:'));
  assert.ok(pdfA3.blob.size > 1000);
});
