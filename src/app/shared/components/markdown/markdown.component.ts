import {
  ChangeDetectionStrategy,
  Component,
  SecurityContext,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Marked } from 'marked';

/** One parser for the app: GitHub-flavoured Markdown, single line breaks kept (people type prose). */
const markdown = new Marked({ gfm: true, breaks: true, async: false });
markdown.use({
  renderer: {
    // No raw HTML: tags the author typed (block or inline) show as text.
    html({ text }) {
      return escapeText(text);
    },
    // GFM task items: the sanitizer drops <input>, so the state is shown as a symbol instead.
    checkbox({ checked }) {
      return `<span class="markdown__task">${checked ? '☑' : '☐'}</span>`;
    },
    // Links leave the app in a new tab and carry no referrer or opener.
    link({ href: rawHref, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      // Marked hands over character references as typed (&amp;, &#x61;): decode them first, so the
      // scheme check sees what the browser will, and the attribute is encoded exactly once below.
      const href = decodeReferences(rawHref);
      // Web, mail and relative links only; another scheme (javascript:, data:, ...) stays plain text.
      if (!isSafeHref(href)) return text;
      const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
      return `<a href="${escapeAttr(href)}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

const NAMED_REFERENCES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** Decodes numeric and the common named character references. */
function decodeReferences(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, ref: string) => {
    if (ref[0] === '#') {
      const code =
        ref[1].toLowerCase() === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return NAMED_REFERENCES[ref.toLowerCase()] ?? match;
  });
}

/** A link with a scheme must be http(s) or mailto; one without a scheme is relative and allowed. */
function isSafeHref(href: string): boolean {
  // Browsers ignore whitespace and control characters inside a scheme ("java\tscript:").
  const compact = [...href].filter((ch) => ch.charCodeAt(0) > 0x20).join('');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact)?.[1]?.toLowerCase();
  return scheme === undefined || scheme === 'http' || scheme === 'https' || scheme === 'mailto';
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Markdown to safe HTML: raw HTML in the source is escaped, then Angular's sanitizer runs too. */
export function renderMarkdown(source: string, sanitizer: DomSanitizer): string {
  if (!source.trim()) return '';
  const html = markdown.parse(source) as string;
  return sanitizer.sanitize(SecurityContext.HTML, html) ?? '';
}

/**
 * Renders Markdown text (an asset's long description) as sanitized HTML. Each block takes its
 * direction from its own text, so Arabic paragraphs read RTL inside an English page and back.
 */
@Component({
  selector: 'app-markdown',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The HTML comes in through innerHTML, which emulated encapsulation never tags, so scoped rules
  // would not reach it. The stylesheet scopes itself under app-markdown instead.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './markdown.component.less',
  template: `<div class="markdown" dir="auto" [innerHTML]="html()"></div>`,
})
export class MarkdownComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly text = input<string | null | undefined>('');

  readonly html = computed(() => renderMarkdown(this.text() ?? '', this.sanitizer));
}
