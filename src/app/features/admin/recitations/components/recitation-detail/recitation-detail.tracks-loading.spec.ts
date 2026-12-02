import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { Subject, of } from 'rxjs';
import { AdminAuthService } from '../../../services/admin-auth.service';
import { GoogleAnalyticsService } from '../../../../../core/services/google-analytics.service';
import type { RecitationDetails } from '../../models/recitations.models';
import type { RecitationQualityOut } from '../../models/recitation-qualities.models';
import { RecitationsService } from '../../services/recitations.service';
import { RecitationTracksUploadOrchestratorService } from '../../services/recitation-tracks-upload.orchestrator';
import { RecitationDetailComponent } from './recitation-detail.component';

describe('RecitationDetailComponent tracks loading state', () => {
  let component: RecitationDetailComponent;
  let service: jasmine.SpyObj<RecitationsService>;
  let qualities$: Subject<RecitationQualityOut[]>;
  let tracks$: Subject<{ results: never[]; count: number }>;

  beforeEach(() => {
    qualities$ = new Subject();
    tracks$ = new Subject();
    service = jasmine.createSpyObj<RecitationsService>('RecitationsService', [
      'getDetail',
      'recitationQualitiesList',
      'recitationTracksList',
    ]);
    service.getDetail.and.returnValue(of({ id: 42, slug: 'rec' } as unknown as RecitationDetails));
    service.recitationQualitiesList.and.returnValue(qualities$);
    service.recitationTracksList.and.returnValue(tracks$);

    TestBed.configureTestingModule({
      imports: [RecitationDetailComponent],
      providers: [
        { provide: RecitationsService, useValue: service },
        {
          provide: NzMessageService,
          useValue: jasmine.createSpyObj<NzMessageService>('NzMessageService', ['error']),
        },
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', ['navigate']) },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { slug: 'rec' }, queryParamMap: convertToParamMap({}) },
          },
        },
        { provide: AdminAuthService, useValue: { hasPermission: () => true } },
        {
          provide: RecitationTracksUploadOrchestratorService,
          useValue: jasmine.createSpyObj('Orchestrator', ['hasInFlight']),
        },
        {
          provide: GoogleAnalyticsService,
          useValue: jasmine.createSpyObj<GoogleAnalyticsService>('GA', ['trackEvent']),
        },
        { provide: TranslateService, useValue: { currentLang: 'en', instant: (k: string) => k } },
      ],
    });
    TestBed.overrideComponent(RecitationDetailComponent, { set: { template: '' } });
    TestBed.overrideProvider(NzModalService, {
      useValue: jasmine.createSpyObj<NzModalService>('NzModalService', ['confirm']),
    });
    const fixture = TestBed.createComponent(RecitationDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('counts as loading while the qualities are still on their way, before tracks are asked for', () => {
    expect(service.recitationTracksList).not.toHaveBeenCalled();
    expect(component.tracksLoading()).toBeTrue();
  });

  it('stays loading until the tracks response arrives', () => {
    qualities$.next([]);
    expect(service.recitationTracksList).toHaveBeenCalled();
    expect(component.tracksLoading()).toBeTrue();
  });

  it('stops loading once the tracks answer with none, so the empty state can show', () => {
    qualities$.next([]);
    tracks$.next({ results: [], count: 0 });
    expect(component.tracksLoading()).toBeFalse();
    expect(component.tracksList()).toEqual([]);
  });

  it('stops loading when the qualities request fails and the tracks answer', () => {
    qualities$.error(new Error('boom'));
    tracks$.next({ results: [], count: 0 });
    expect(component.tracksLoading()).toBeFalse();
  });
});
