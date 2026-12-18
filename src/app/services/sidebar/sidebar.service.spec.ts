import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SidebarService } from './sidebar.service';

describe('SidebarService', () => {
  let service: SidebarService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      schemas: [NO_ERRORS_SCHEMA],
    });
    service = TestBed.inject(SidebarService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('switches panels without closing and closes on a second click', () => {
    for (const panel of ['history', 'search', 'references', 'notes'] as const) {
      service.togglePanel(panel);
      expect(service.opened).toBe(true);
      service.togglePanel(panel);
      expect(service.opened).toBe(false);
      service.togglePanel(panel);
      expect(service.opened).toBe(true);
      expect(service.currentTab).toBe(panel);
    }
  });

  it('does not open a disabled resource', () => {
    service.setEnabled('references', false);
    service.togglePanel('references');
    expect(service.opened).toBe(false);
    expect(service.currentTab).toBe('search');
  });
});
