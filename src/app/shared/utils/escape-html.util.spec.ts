import { escapeHtml } from './escape-html.util';

describe('escapeHtml', () => {
  it('escapes every character HTML gives a meaning to', () => {
    expect(escapeHtml(`<b class="x">Tafsir & 'Co'</b>`)).toBe(
      '&lt;b class=&quot;x&quot;&gt;Tafsir &amp; &#39;Co&#39;&lt;/b&gt;'
    );
  });

  it('leaves plain and Arabic text alone', () => {
    expect(escapeHtml('مركز التفسير claude.ai')).toBe('مركز التفسير claude.ai');
  });
});
