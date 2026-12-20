import { NgClass, NgTemplateOutlet } from '@angular/common';
import { Component, inject, input, signal } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzPopoverModule } from 'ng-zorro-antd/popover';
import { NgIcon } from '@ng-icons/core';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { Licenses, LicensesColors, licenseDeedUrl } from '../../../core/enums/licenses.enum';
import { ViewportService } from '../../../core/services/viewport.service';

@Component({
  selector: 'app-license-tag',
  standalone: true,
  imports: [NgClass, NgTemplateOutlet, NzTagModule, NzPopoverModule, NgIcon, TranslateModule],
  templateUrl: './license-tag.component.html',
  styleUrls: ['./license-tag.component.less'],
})
export class LicenseTagComponent {
  license = input.required<Licenses>();
  muted = input<boolean>(false);
  mode = input<'default' | 'inline'>('default');

  expanded = signal(false);

  private viewportService = inject(ViewportService);
  isMobileView = this.viewportService.isMobile;

  private translate = inject(TranslateService);

  handleTagClick() {
    if (this.mode() === 'inline') {
      this.expanded.update((v) => !v);
    }
  }

  get nzColor() {
    return LicensesColors[this.license()];
  }

  get licenseTitle() {
    return this.translate.instant(`LICENSES.${this.license()}`);
  }

  get licenseFullTitle() {
    return (
      this.translate.instant(`LICENSES.${this.license()}`) +
      ' - ' +
      this.translate.instant(`LICENSES_LABELS.${this.license()}`)
    );
  }

  get description() {
    return this.translate.instant(`LICENSES_DESCRIPTIONS.${this.license()}`);
  }

  get LearnMoreText() {
    return this.translate.instant('HOME.LEARN_MORE');
  }

  get deedUrl(): string | null {
    return licenseDeedUrl(this.license(), this.translate.getCurrentLang());
  }
}
