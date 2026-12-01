import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';

import { MarkdownPreviewComponent } from './markdown-preview.component';

describe('MarkdownPreviewComponent', () => {
  function render(text: string) {
    TestBed.configureTestingModule({
      imports: [MarkdownPreviewComponent, TranslateModule.forRoot()],
    });
    const fixture = TestBed.createComponent(MarkdownPreviewComponent);
    fixture.componentRef.setInput('text', text);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('always says Markdown is supported', () => {
    expect(render('').querySelector('.md-preview__hint')?.textContent).toContain(
      'UI.MARKDOWN_SUPPORTED'
    );
  });

  it('offers a rendered preview once there is text', () => {
    const el = render('Some **bold** text');

    expect(el.querySelector('details.md-preview summary')).not.toBeNull();
    expect(el.querySelector('.md-preview .markdown strong')?.textContent).toBe('bold');
  });

  it('has no preview while the field is empty', () => {
    expect(render('   ').querySelector('details.md-preview')).toBeNull();
  });
});
