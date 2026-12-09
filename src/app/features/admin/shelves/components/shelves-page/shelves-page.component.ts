import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIcon } from '@ng-icons/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { Subscription } from 'rxjs';
import { resolveApiErrorMessage } from '../../../../../shared/utils/api-error-resolver.util';
import { AdminTitleCountComponent } from '../../../components/admin-title-count/admin-title-count.component';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { AdminTenantService } from '../../../services/admin-tenant.service';
import { ShelfAssetOut, ShelfDetailOut, ShelfOut } from '../../models/shelves.models';
import { ShelvesService } from '../../services/shelves.service';

/** Matches the backend's shelf slug rule: lowercase words joined by single hyphens. */
export const SHELF_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The selected publisher's shelves: their own quran-pm package sources, installed as
 * `<owner>/<shelf>/<slug>` and labelled community packages. Create, rename, delete, and put the
 * publisher's assets on a shelf or take them off. Read-only without portal_manage_shelves.
 */
@Component({
  selector: 'app-shelves-page',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    NgIcon,
    TranslateModule,
    NzAlertModule,
    NzButtonModule,
    NzDrawerModule,
    NzEmptyModule,
    NzFormModule,
    NzInputModule,
    NzModalModule,
    NzSelectModule,
    NzSpinModule,
    NzTableModule,
    NzTagModule,
    AdminTitleCountComponent,
  ],
  templateUrl: './shelves-page.component.html',
  styleUrl: './shelves-page.component.less',
})
export class ShelvesPageComponent {
  private readonly shelves = inject(ShelvesService);
  private readonly adminAuth = inject(AdminAuthService);
  private readonly tenant = inject(AdminTenantService);
  private readonly translate = inject(TranslateService);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  private readonly fb = inject(FormBuilder);

  readonly canManage = computed(() =>
    this.adminAuth.hasPermission(PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES)
  );

  readonly list = signal<ShelfOut[]>([]);
  readonly loading = signal(false);
  /** Why the list failed to load (the backend's reason when it gave one). */
  readonly loadError = signal<string | null>(null);

  readonly createVisible = signal(false);
  readonly creating = signal(false);
  readonly createForm = this.fb.nonNullable.group({
    slug: [
      '',
      [Validators.required, Validators.maxLength(40), Validators.pattern(SHELF_SLUG_PATTERN)],
    ],
    name: ['', [Validators.required, Validators.maxLength(100)]],
    description: [''],
  });

  readonly open = signal<ShelfDetailOut | null>(null);
  readonly detailLoading = signal(false);
  readonly saving = signal(false);
  readonly editForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    description: [''],
  });
  readonly available = signal<ShelfAssetOut[]>([]);
  readonly assetToAdd = signal<number | null>(null);
  /** The asset being put on or taken off the open shelf. */
  readonly movingAssetId = signal<number | null>(null);
  readonly deletingId = signal<number | null>(null);

  private loadSub?: Subscription;
  private detailSub?: Subscription;

  constructor() {
    effect(() => {
      this.tenant.selectedPublisherId();
      untracked(() => {
        this.close();
        this.load();
      });
    });
  }

  /** What a consumer runs to install one of the shelf's packages. */
  installCommand(shelf: ShelfOut, slug: string): string {
    return `quran-pm add ${shelf.address}/${slug}`;
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.loadSub?.unsubscribe();
    this.loadSub = this.shelves.list().subscribe({
      next: (shelves) => {
        this.list.set(shelves);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loadError.set(
          resolveApiErrorMessage(err, { fallbackKey: 'ADMIN.SHELVES.LIST_ERROR' }, this.translate)
        );
        this.loading.set(false);
      },
    });
  }

  // --- Create ---

  openCreate(): void {
    this.createForm.reset();
    this.createVisible.set(true);
  }

  closeCreate(): void {
    this.createVisible.set(false);
  }

  submitCreate(): void {
    const publisherId = this.tenant.selectedPublisherId();
    if (this.createForm.invalid || publisherId == null) {
      this.createForm.markAllAsTouched();
      Object.values(this.createForm.controls).forEach((c) => c.updateValueAndValidity());
      return;
    }
    const { slug, name, description } = this.createForm.getRawValue();
    this.creating.set(true);
    this.shelves
      .create({ publisher_id: publisherId, slug, name: name.trim(), description })
      .subscribe({
        next: (shelf) => {
          this.creating.set(false);
          this.createVisible.set(false);
          this.message.success(this.translate.instant('ADMIN.SHELVES.MESSAGES.CREATED'));
          this.load();
          this.openShelf(shelf);
        },
        error: (err: unknown) => {
          this.creating.set(false);
          this.showError(err, 'ADMIN.SHELVES.MESSAGES.CREATE_FAILED');
        },
      });
  }

  // --- Detail ---

  openShelf(shelf: ShelfOut): void {
    this.detailLoading.set(true);
    this.detailSub?.unsubscribe();
    this.detailSub = this.shelves.get(shelf.id).subscribe({
      next: (detail) => {
        this.detailLoading.set(false);
        this.open.set(detail);
        this.editForm.reset({ name: detail.name, description: detail.description });
        this.assetToAdd.set(null);
        this.loadAvailable(detail.id);
      },
      error: (err: unknown) => {
        this.detailLoading.set(false);
        this.showError(err, 'ADMIN.SHELVES.MESSAGES.LOAD_FAILED');
      },
    });
  }

  close(): void {
    this.detailSub?.unsubscribe();
    this.detailLoading.set(false);
    this.open.set(null);
    this.available.set([]);
  }

  save(): void {
    const shelf = this.open();
    if (!shelf || this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }
    const { name, description } = this.editForm.getRawValue();
    this.saving.set(true);
    this.shelves.update(shelf.id, { name: name.trim(), description }).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.open.set({ ...shelf, ...updated });
        this.message.success(this.translate.instant('ADMIN.SHELVES.MESSAGES.SAVED'));
        this.load();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.showError(err, 'ADMIN.SHELVES.MESSAGES.SAVE_FAILED');
      },
    });
  }

  addAsset(): void {
    const shelf = this.open();
    const assetId = this.assetToAdd();
    if (!shelf || assetId == null) return;
    this.movingAssetId.set(assetId);
    this.shelves.addAsset(shelf.id, assetId).subscribe({
      next: () => this.afterMove(shelf, 'ADMIN.SHELVES.MESSAGES.ASSET_ADDED'),
      error: (err: unknown) => {
        this.movingAssetId.set(null);
        this.showError(err, 'ADMIN.SHELVES.MESSAGES.ASSET_ADD_FAILED');
      },
    });
  }

  removeAsset(asset: ShelfAssetOut): void {
    const shelf = this.open();
    if (!shelf) return;
    this.movingAssetId.set(asset.id);
    this.shelves.removeAsset(shelf.id, asset.id).subscribe({
      next: () => this.afterMove(shelf, 'ADMIN.SHELVES.MESSAGES.ASSET_REMOVED'),
      error: (err: unknown) => {
        this.movingAssetId.set(null);
        this.showError(err, 'ADMIN.SHELVES.MESSAGES.ASSET_REMOVE_FAILED');
      },
    });
  }

  // --- Delete ---

  confirmDelete(shelf: ShelfOut): void {
    this.modal.confirm({
      nzTitle: this.translate.instant('ADMIN.SHELVES.DELETE_TITLE', { address: shelf.address }),
      nzContent: this.translate.instant('ADMIN.SHELVES.DELETE_CONFIRM'),
      nzOkText: this.translate.instant('ADMIN.SHELVES.ACTIONS.DELETE'),
      nzOkType: 'primary',
      nzOkDanger: true,
      nzCancelText: this.translate.instant('ADMIN.SHELVES.ACTIONS.CANCEL'),
      nzDirection: this.translate.currentLang === 'ar' ? 'rtl' : 'ltr',
      nzOnOk: () => this.deleteShelf(shelf),
    });
  }

  deleteShelf(shelf: ShelfOut): void {
    this.deletingId.set(shelf.id);
    this.shelves.delete(shelf.id).subscribe({
      next: () => {
        this.deletingId.set(null);
        if (this.open()?.id === shelf.id) this.close();
        this.message.success(this.translate.instant('ADMIN.SHELVES.MESSAGES.DELETED'));
        this.load();
      },
      error: (err: unknown) => {
        this.deletingId.set(null);
        this.showError(err, 'ADMIN.SHELVES.MESSAGES.DELETE_FAILED');
      },
    });
  }

  private afterMove(shelf: ShelfOut, successKey: string): void {
    this.movingAssetId.set(null);
    this.message.success(this.translate.instant(successKey));
    this.openShelf(shelf);
    this.load();
  }

  private loadAvailable(shelfId: number): void {
    if (!this.canManage()) return;
    this.shelves.availableAssets(shelfId).subscribe({
      next: (assets) => this.available.set(assets),
      error: (err: unknown) => this.showError(err, 'ADMIN.SHELVES.MESSAGES.LOAD_FAILED'),
    });
  }

  private showError(err: unknown, fallbackKey: string): void {
    this.message.error(resolveApiErrorMessage(err, { fallbackKey }, this.translate));
  }
}
