import { describe, expect, it } from 'vitest';

import { compareDiskState } from '../app/useFileWatch';
import { activeForPage } from '../components/Outline';
import { webSpreadsheet } from '../components/viewers/SpreadsheetView';
import { nodeLabel, parseXmlText } from '../components/viewers/XmlView';
import { activeHeadingIndex } from '../hooks/useOutlineSpy';
import { easeStep, looksLikeTouchpad } from '../hooks/useSmoothWheel';
import { normalizeRecent, normalizeSettings } from '../store/appStore';
import { DEFAULT_THEME_FALLBACK } from './defaults';
import type { DocFile } from './types';

const file: DocFile = { path: 'D:\\a.md', name: 'a.md', ext: 'md', size: 10, modified: 100, key: 'k', kind: 'markdown' };

describe('compareDiskState (U14)', () => {
  it('detects changed and missing files', () => {
    expect(compareDiskState(file, { ...file })).toBe('same');
    expect(compareDiskState(file, { ...file, modified: 200 })).toBe('changed');
    expect(compareDiskState(file, { ...file, size: 11 })).toBe('changed');
    expect(compareDiskState(file, null)).toBe('missing');
  });
});

describe('activeForPage (U9)', () => {
  it('marks the last bookmark at or before the current page', () => {
    const items = [
      { id: 'a', text: 'A', level: 1, page: 1 },
      { id: 'b', text: 'B', level: 1, page: 5 },
      { id: 'c', text: 'C', level: 1, page: 9 },
    ];
    expect(activeForPage(items, 7)?.id).toBe('b');
    expect(activeForPage(items, 1)?.id).toBe('a');
    expect(activeForPage(items, 100)?.id).toBe('c');
  });
});

describe('activeHeadingIndex (U9)', () => {
  it('returns the last heading above the reading line', () => {
    expect(activeHeadingIndex([0, 400, 900], 450)).toBe(1);
    expect(activeHeadingIndex([100, 400], 50)).toBe(-1);
  });
});

describe('smooth wheel helpers (U12)', () => {
  it('treats fractional pixel deltas as a touchpad', () => {
    expect(looksLikeTouchpad(new WheelEvent('wheel', { deltaY: 3, deltaMode: 0 }))).toBe(true);
    expect(looksLikeTouchpad(new WheelEvent('wheel', { deltaY: 100, deltaMode: 0 }))).toBe(false);
  });

  it('eases by elapsed time, not by frame', () => {
    expect(easeStep(16.7)).toBeCloseTo(0.22, 2);
    expect(easeStep(8.3)).toBeLessThan(easeStep(16.7));
    expect(easeStep(1000)).toBe(easeStep(64));
  });
});

describe('webSpreadsheet (C8)', () => {
  it('detects semicolons and builds the compact payload', () => {
    const doc = webSpreadsheet('a.csv', 'csv', 'id;name;amount\n1;Widget;9.99\n2;"Semi;colon";3');
    const sheet = doc.sheets[0];
    expect(sheet.col_count).toBe(3);
    expect(sheet.rows[2][1]).toBe('Semi;colon');
    expect(sheet.types[1]).toBe('nsn');
    expect(sheet.header_row).toBe(true);
  });
});

describe('XML helpers (C10)', () => {
  it('keeps qualified names and reports errors', () => {
    const doc = parseXmlText('<xs:schema xmlns:xs="urn:x"><xs:element name="order"/></xs:schema>');
    expect(doc.root.name).toBe('xs:schema');
    expect(doc.root.attributes[0].name).toBe('xmlns:xs');
    expect(nodeLabel(doc.root.children[0])).toBe('xs:element (order)');
    expect(parseXmlText('<a><b></a>').error).toBeTruthy();
  });
});

describe('store normalization', () => {
  it('validates enum settings and drops unknown theme mappings', () => {
    const settings = normalizeSettings(
      { uiDensity: 'huge', shellTheme: 'active-document', extensionThemes: { pdf: 'missing-theme' } },
      [DEFAULT_THEME_FALLBACK],
    );
    expect(settings.uiDensity).toBe('standard');
    expect(settings.shellTheme).toBe('active-document');
    expect(settings.extensionThemes).toEqual({});
  });

  it('removes the verbatim prefix from recent paths and de-duplicates them', () => {
    const recent = normalizeRecent([
      { path: String.raw`\\?\D:\a.md`, name: 'a.md' },
      { path: String.raw`D:\a.md`, name: 'a.md' },
      { name: 'broken' },
    ]);
    expect(recent).toHaveLength(1);
    expect(recent[0].path).toBe(String.raw`D:\a.md`);
  });
});
