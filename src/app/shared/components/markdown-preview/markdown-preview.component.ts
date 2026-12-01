import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MarkdownComponent } from '../markdown/markdown.component';

/**
 * Sits under a Markdown textarea: says Markdown works and, once there is text, offers a
 * collapsible preview rendered exactly as the gallery will show it.
 */
@Component({
  selector: 'app-markdown-preview',
  standalone: true,
  imports: [MarkdownComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './markdown-preview.component.less',
  template: `
    <p class="md-preview__hint">{{ 'UI.MARKDOWN_SUPPORTED' | translate }}</p>
    @if (text()?.trim()) {
      <details class="md-preview">
        <summary>{{ 'UI.MARKDOWN_PREVIEW' | translate }}</summary>
        <app-markdown class="md-preview__body" [text]="text()" />
      </details>
    }
  `,
})
export class MarkdownPreviewComponent {
  readonly text = input<string | null | undefined>('');
}
