import { Component, computed, inject, input, signal } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzMessageService } from 'ng-zorro-antd/message';

import type { AssetPackage } from '../../models/assets.model';

/** Where users get the quran-pm CLI, until it has its own landing page. */
export const QURAN_PM_URL = 'https://github.com/Itqan-community/quran-pm';

/**
 * `quran-pm add <slug>`, with `--language` when the chosen language isn't the source one.
 * A community package is named through its shelf: `<owner>/<shelf>/<slug>`.
 */
export function quranPmAddCommand(
  pkg: AssetPackage,
  language: string | null,
  shelf?: string | null
): string {
  const name = shelf ? `${shelf}/${pkg.slug}` : pkg.slug;
  const chosen =
    pkg.languages.find((lang) => lang.language === language) ??
    pkg.languages.find((lang) => lang.is_source) ??
    pkg.languages[0];
  return chosen && !chosen.is_source
    ? `quran-pm add ${name} --language ${chosen.language}`
    : `quran-pm add ${name}`;
}

/** The `quran-pm add` command that installs an asset, with a copy button and a link to get the CLI. */
@Component({
  selector: 'app-quran-pm-add-command',
  imports: [TranslateModule, NgIcon, NzButtonModule],
  templateUrl: './quran-pm-add-command.component.html',
  styleUrl: './quran-pm-add-command.component.less',
})
export class QuranPmAddCommandComponent {
  private readonly message = inject(NzMessageService);
  private readonly translate = inject(TranslateService);

  readonly package = input.required<AssetPackage>();
  /** The language picked on the page; the source language when it isn't installable. */
  readonly language = input<string | null>(null);
  /** The shelf address of a community package; null for official assets. */
  readonly shelf = input<string | null>(null);

  readonly cliUrl = QURAN_PM_URL;
  readonly copied = signal(false);

  readonly command = computed(() =>
    quranPmAddCommand(this.package(), this.language(), this.shelf())
  );

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.command());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
      this.message.success(this.translate.instant('GALLERY.QURAN_PM.COPIED'));
    } catch (err) {
      console.warn('[QuranPmAddCommand] clipboard unavailable', err);
    }
  }
}
