import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';

import { MarkdownComponent, renderMarkdown } from './markdown.component';

describe('renderMarkdown', () => {
  let sanitizer: DomSanitizer;
  const render = (md: string) => renderMarkdown(md, sanitizer);

  beforeEach(() => {
    sanitizer = TestBed.inject(DomSanitizer);
  });

  it('renders the usual Markdown', () => {
    const html = render('# Title\n\n**bold** and _it_\n\n- one\n- two');

    expect(html).toContain('<h1');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>it</em>');
    expect(html).toContain('<li>two</li>');
  });

  it('keeps single line breaks', () => {
    expect(render('line one\nline two')).toContain('<br');
  });

  it('opens links in a new tab without opener or referrer', () => {
    const html = render('[Itqan](https://itqan.dev)');

    expect(html).toContain('href="https://itqan.dev"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('shows raw HTML as text instead of rendering it', () => {
    const html = render('<b>x</b> <script>alert(1)</script>\n\n<img src=x onerror="alert(1)">');

    expect(html).not.toContain('<script');
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('keeps the text of javascript: links but not the link', () => {
    const html = render('[click](javascript:alert(1))');

    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<a');
    expect(html).toContain('click');
  });

  it('keeps path-relative links clickable', () => {
    for (const href of ['./guide', '../guide', 'guide.html', '/guide', '#section']) {
      expect(render(`[go](${href})`)).toContain(`href="${href}"`);
    }
  });

  it('decodes character references in a link once, not twice', () => {
    expect(render('[q](https://x.dev/?a=1&amp;b=2)')).toContain(
      'href="https://x.dev/?a=1&amp;b=2"'
    );
    expect(render('[q](https://x.dev/?a=1&amp;b=2)')).not.toContain('&amp;amp;');
  });

  it('sees through an entity-encoded javascript: scheme', () => {
    const html = render('[x](jav&#x61;script:alert(1))');

    expect(html).not.toContain('<a');
    expect(html).toContain('x');
  });

  it('keeps the state of task-list items', () => {
    const html = render('- [x] done\n- [ ] to do');
    const shown = document.createElement('div');
    shown.innerHTML = html;

    expect(shown.textContent).toContain('☑ done');
    expect(shown.textContent).toContain('☐ to do');
    expect(html).not.toContain('<input');
  });

  it('keeps angle brackets inside code as written', () => {
    expect(render('`a<b`')).toContain('<code>a&lt;b</code>');
  });

  it('renders nothing for empty text', () => {
    expect(render('   ')).toBe('');
  });
});

describe('MarkdownComponent', () => {
  it('renders its text into the page', () => {
    const fixture = TestBed.createComponent(MarkdownComponent);
    fixture.componentRef.setInput('text', 'Hello **world**');
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.markdown strong')?.textContent).toBe('world');
  });

  it('sets headings clearly apart from body text', () => {
    @Component({
      standalone: true,
      imports: [MarkdownComponent],
      template: `<app-markdown [text]="text" />`,
    })
    class HeadingHostComponent {
      text = 'intro\n\n## Section\n\nbody text\n\n### Sub\n\nmore';
    }
    const fixture = TestBed.createComponent(HeadingHostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const size = (s: string) =>
      parseFloat(getComputedStyle(fixture.nativeElement.querySelector(s) as HTMLElement).fontSize);
    const top = (s: string) =>
      parseFloat(getComputedStyle(fixture.nativeElement.querySelector(s) as HTMLElement).marginTop);

    expect(size('h2')).toBeGreaterThanOrEqual(size('p') * 1.4);
    expect(size('h3')).toBeGreaterThanOrEqual(size('p') * 1.2);
    expect(size('h2')).toBeGreaterThan(size('h3'));
    expect(top('h2')).toBeGreaterThan(0);
    fixture.nativeElement.remove();
  });

  it('styles the generated HTML (code blocks read left to right inside RTL text)', () => {
    // A real <app-markdown> element: TestBed's own host is a div, which the scoped styles skip.
    @Component({
      standalone: true,
      imports: [MarkdownComponent],
      template: `<div dir="rtl"><app-markdown [text]="text" /></div>`,
    })
    class HostComponent {
      text = 'نص\n\n```\ncode\n```';
    }
    const fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();

    const pre = fixture.nativeElement.querySelector('pre') as HTMLElement;
    expect(getComputedStyle(pre).direction).toBe('ltr');
    fixture.nativeElement.remove();
  });
});
