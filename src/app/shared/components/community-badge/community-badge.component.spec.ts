import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';

import { CommunityBadgeComponent, type AssetShelf } from './community-badge.component';

describe('CommunityBadgeComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommunityBadgeComponent, TranslateModule.forRoot()],
    }).compileComponents();
  });

  function render(shelf: AssetShelf | null): HTMLElement {
    const fixture = TestBed.createComponent(CommunityBadgeComponent);
    fixture.componentRef.setInput('shelf', shelf);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('labels a package from a shelf as community', () => {
    const tag = render({ address: 'tafsir-center/notes', name: 'Notes' }).querySelector(
      '.community-badge'
    );
    expect(tag?.getAttribute('data-shelf')).toBe('tafsir-center/notes');
    expect(tag?.textContent).toContain('COMMUNITY_BADGE.LABEL');
  });

  it('renders nothing for an official asset', () => {
    expect(render(null).querySelector('.community-badge')).toBeNull();
  });
});
