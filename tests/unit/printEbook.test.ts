import { describe, it, expect } from 'vitest';
import { printDocHtml, printScale, PRINT_WIDTH_PX } from '../../src/lib/printEbook';

describe('print helpers', () => {
  it('renders A4 at ~150 dpi, never above 3x', () => {
    expect(printScale(595)).toBeCloseTo(PRINT_WIDTH_PX / 595);
    expect(printScale(100)).toBe(3);
    expect(printScale(0)).toBe(1);
  });
  it('one image per page, no margins, page breaks, escaped title', () => {
    const html = printDocHtml('Ebook <A>', ['blob:1', 'blob:2']);
    expect(html).toContain('<title>Ebook &lt;A&gt;</title>');
    expect(html.match(/<img /g)).toHaveLength(2);
    expect(html).toContain('@page{margin:0}');
    expect(html).toContain('break-after:page');
  });
});
