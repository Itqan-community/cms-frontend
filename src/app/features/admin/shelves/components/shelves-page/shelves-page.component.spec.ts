import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideSquarePen, lucideTrash2 } from '@ng-icons/lucide';
import { TranslateModule } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of, throwError } from 'rxjs';
import { PORTAL_PERMISSIONS } from '../../../constants/portal-permission.constants';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { AdminTenantService } from '../../../services/admin-tenant.service';
import { ShelfDetailOut, ShelfOut } from '../../models/shelves.models';
import { ShelvesService } from '../../services/shelves.service';
import { ShelvesPageComponent } from './shelves-page.component';

const NOTES: ShelfOut = {
  id: 4,
  publisher_id: 3,
  owner: 'tafsir-center',
  slug: 'notes',
  address: 'tafsir-center/notes',
  name: 'Notes',
  description: '',
  is_suspended: false,
  suspension_reason: '',
  package_count: 1,
  created_at: '2026-12-09T00:00:00Z',
};
const NOTES_DETAIL: ShelfDetailOut = {
  ...NOTES,
  assets: [
    {
      id: 9,
      slug: 'tafsir-notes',
      name: 'Tafsir notes',
      category: 'tafsir',
      status: 'ready',
      in_cli: true,
    },
  ],
};

describe('ShelvesPageComponent', () => {
  let fixture: ComponentFixture<ShelvesPageComponent>;
  let component: ShelvesPageComponent;
  let shelves: jasmine.SpyObj<ShelvesService>;
  let granted: Set<string>;

  function setup(codes: string[]): void {
    granted = new Set(codes);
    shelves = jasmine.createSpyObj<ShelvesService>('ShelvesService', [
      'list',
      'get',
      'create',
      'update',
      'delete',
      'availableAssets',
      'addAsset',
      'removeAsset',
    ]);
    shelves.list.and.returnValue(of([NOTES]));
    shelves.get.and.returnValue(of(NOTES_DETAIL));
    shelves.availableAssets.and.returnValue(
      of([
        { id: 11, slug: 'other', name: 'Other', category: 'mushaf', status: 'ready', in_cli: true },
      ])
    );

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ShelvesPageComponent, TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        provideIcons({ lucidePlus, lucideSquarePen, lucideTrash2 }),
        { provide: ShelvesService, useValue: shelves },
        {
          provide: AdminAuthService,
          useValue: { hasPermission: (code: string) => granted.has(code) },
        },
        { provide: AdminTenantService, useValue: { selectedPublisherId: signal(3) } },
      ],
    });
    fixture = TestBed.createComponent(ShelvesPageComponent);
    spyOn(fixture.debugElement.injector.get(NzModalService), 'confirm');
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it('lists the shelves by address', () => {
    setup([PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES]);

    expect(host().querySelector('tr[data-shelf="tafsir-center/notes"]')).not.toBeNull();
    expect(host().querySelector('[data-testid="shelves-create"]')).not.toBeNull();
  });

  it('hides create without the manage permission', () => {
    setup([]);

    expect(host().querySelector('[data-testid="shelves-create"]')).toBeNull();
  });

  it('creates a shelf for the selected publisher', () => {
    setup([PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES]);
    shelves.create.and.returnValue(of(NOTES));
    component.openCreate();
    component.createForm.setValue({ slug: 'notes', name: ' Notes ', description: '' });

    component.submitCreate();

    expect(shelves.create).toHaveBeenCalledWith({
      publisher_id: 3,
      slug: 'notes',
      name: 'Notes',
      description: '',
    });
    expect(shelves.get).toHaveBeenCalledWith(NOTES.id);
  });

  it('refuses a slug the backend would reject', () => {
    setup([PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES]);
    component.openCreate();
    component.createForm.setValue({ slug: 'Not Valid', name: 'Notes', description: '' });

    component.submitCreate();

    expect(shelves.create).not.toHaveBeenCalled();
  });

  it("shows the backend's reason when creating fails", () => {
    setup([PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES]);
    const message = TestBed.inject(NzMessageService);
    spyOn(message, 'error');
    shelves.create.and.returnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: {
              error_name: 'shelf_slug_taken',
              message: 'You already have a shelf named notes.',
            },
          })
      )
    );
    component.openCreate();
    component.createForm.setValue({ slug: 'notes', name: 'Notes', description: '' });

    component.submitCreate();

    expect(message.error).toHaveBeenCalledWith('You already have a shelf named notes.');
  });

  it('shows the install command of each package on the open shelf', () => {
    setup([PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES]);

    component.openShelf(NOTES);

    expect(component.available().map((a) => a.id)).toEqual([11]);
    expect(component.installCommand(NOTES, 'tafsir-notes')).toBe(
      'quran-pm add tafsir-center/notes/tafsir-notes'
    );
  });

  it('puts the chosen asset on the shelf', () => {
    setup([PORTAL_PERMISSIONS.PORTAL_MANAGE_SHELVES]);
    shelves.addAsset.and.returnValue(of(NOTES_DETAIL.assets[0]));
    component.openShelf(NOTES);
    component.assetToAdd.set(11);

    component.addAsset();

    expect(shelves.addAsset).toHaveBeenCalledWith(NOTES.id, 11);
  });
});
