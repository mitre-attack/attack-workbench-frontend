import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { of, Subject } from 'rxjs';
import { vi } from 'vitest';
import { SidebarService } from '../sidebar/sidebar.service';

import { EditorService } from './editor.service';

describe('EditorService', () => {
  let service: EditorService;
  const root = { snapshot: { data: { editable: true } } };
  let navigation: Subject<NavigationEnd>;
  let router: Partial<Router>;

  beforeEach(() => {
    navigation = new Subject<NavigationEnd>();
    router = {
      url: '/',
      events: navigation,
      routerState: {
        root,
        firstChild: () => null,
      } as unknown as Router['routerState'],
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            root: {
              firstChild: { snapshot: { data: { breadcrumb: 'software' } } },
            },
            params: of({}),
            queryParams: of({}),
          },
        },
        provideHttpClient(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    service = TestBed.inject(EditorService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('keeps the panel and expansion state only for the same object', () => {
    const sidebar = TestBed.inject(SidebarService);
    vi.spyOn(service, 'getRelationships').mockReturnValue(of(0));
    const visit = (url: string) => {
      Object.assign(router, { url });
      navigation.next(new NavigationEnd(1, url, url));
    };
    visit('/software/malware--a');
    sidebar.currentTab = 'membership';
    sidebar.opened = true;
    sidebar.expandedRevisions.add('2026-01-01');
    visit('/library/inspect/software/malware--a/2026-01-01/2');
    expect(service.editable).toBe(false);
    expect(sidebar.currentTab).toBe('membership');
    expect(sidebar.opened).toBe(true);
    expect(sidebar.expandedRevisions.has('2026-01-01')).toBe(true);
    sidebar.currentTab = 'history';
    visit('/library/inspect/software/malware--a/2026-01-01/1');
    expect(sidebar.currentTab).toBe('history');
    sidebar.opened = false;
    visit('/software/malware--a');
    expect(sidebar.opened).toBe(false);
    expect(sidebar.currentTab).toBe('history');
    visit('/software/malware--b');
    expect(sidebar.currentTab).not.toBe('history');
    expect(sidebar.expandedRevisions.size).toBe(0);
  });
});
