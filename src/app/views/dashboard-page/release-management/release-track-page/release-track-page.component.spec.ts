import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { By } from '@angular/platform-browser';
import { WorkbenchChipComponent } from 'src/app/components/workbench-chip/workbench-chip.component';
import { Clipboard } from '@angular/cdk/clipboard';

import { ReleaseTrackPageComponent } from './release-track-page.component';
import { ReleaseTracksConnectorService } from 'src/app/services/connectors/rest-api/release-tracks.service';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import {
  createAsyncObservable,
  createMockReleaseTrackApiConnector,
  createPaginatedResponse,
} from 'src/app/testing/mocks/rest-api-connector.mock';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BreadcrumbService } from 'src/app/services/helpers/breadcrumb.service';
import { RestApiConnectorService } from 'src/app/services/connectors/rest-api/rest-api-connector.service';
import { AddDialogComponent } from 'src/app/components/add-dialog/add-dialog.component';
import { ConfirmationDialogComponent } from 'src/app/components/confirmation-dialog/confirmation-dialog.component';
import { DeleteDialogComponent } from 'src/app/components/delete-dialog/delete-dialog.component';
import { ReleasePreviewDialogComponent } from 'src/app/components/release-preview-dialog/release-preview-dialog.component';
import { SnapshotDescriptionDialogComponent } from 'src/app/components/snapshot-description-dialog/snapshot-description-dialog.component';
import { ReleaseReviewDialogComponent } from 'src/app/components/release-review-dialog/release-review-dialog.component';
import { AuthenticationService } from 'src/app/services/connectors/authentication/authentication.service';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import {
  ConflictPolicy,
  DeduplicationStrategy,
  MemberSyncBehavior,
  MemberSyncPolicy,
  MemberSyncStrategy,
  ReleaseTrackSnapshot,
  ReleaseTrackType,
  ReleaseTrackSnapshotHistoryItem,
  SnapshotHistoryResponse,
  DraftCleanupResult,
  SnapshotScheduleMode,
  SnapshotCreationCause,
} from 'src/app/classes/release-tracks';

type SnapshotHistoryFixture = Partial<
  Omit<SnapshotHistoryResponse, 'pagination'>
> & {
  pagination?: Partial<SnapshotHistoryResponse['pagination']>;
};

function historyResponse(
  input: ReleaseTrackSnapshotHistoryItem[] | SnapshotHistoryFixture
): SnapshotHistoryResponse {
  const response: SnapshotHistoryFixture = Array.isArray(input)
    ? { data: input }
    : input;
  const data = response.data ?? [];
  const modified = (item: ReleaseTrackSnapshotHistoryItem) => {
    const value = item.modified ?? item.snapshot_id ?? item.stix?.modified;
    return value instanceof Date
      ? value.toISOString()
      : value
        ? new Date(value).toISOString()
        : '';
  };
  const sorted = [...data].sort((a, b) =>
    modified(b).localeCompare(modified(a))
  );
  const tagged = data.filter(item => !!item.version).length;
  return {
    data,
    ...response,
    pagination: {
      total: data.length,
      limit: 25,
      offset: 0,
      ...response.pagination,
    },
    counts: response.counts ?? {
      tagged,
      drafts: data.length - tagged,
      total: data.length,
    },
    latest_snapshot_modified:
      response.latest_snapshot_modified !== undefined
        ? response.latest_snapshot_modified
        : sorted.length
          ? modified(sorted[0])
          : null,
    latest_tagged_snapshot_modified:
      response.latest_tagged_snapshot_modified !== undefined
        ? response.latest_tagged_snapshot_modified
        : sorted.some(item => !!item.version)
          ? modified(sorted.find(item => !!item.version)!)
          : null,
  };
}

describe('ReleaseTrackPageComponent', () => {
  it('formats creator names without attributing automated or historical snapshots to a user', () => {
    const name = ReleaseTrackPageComponent.prototype.getSnapshotCreatorName;
    expect(
      name({
        kind: 'user',
        user_account_id: 'editor',
        user: { id: 'editor', displayName: 'First Last', username: 'flast' },
      })
    ).toBe('First Last');
    expect(name({ kind: 'user', user_account_id: 'deleted' })).toBe(
      'Unknown user'
    );
    expect(name({ kind: 'system' })).toBe('Automated');
    expect(name()).toBe('Creator unavailable');
  });
  let component: ReleaseTrackPageComponent;
  let fixture: ComponentFixture<ReleaseTrackPageComponent>;
  let mockReleaseTrackApiConnector: any;
  let mockDialog: any;
  let mockRestApiConnector: any;
  let mockRouter: any;
  let mockAuthenticationService: any;
  let mockSnackbar: any;
  let mockClipboard: any;
  let routeParams: Subject<Record<string, string>>;

  beforeEach(async () => {
    routeParams = new Subject<Record<string, string>>();
    mockReleaseTrackApiConnector = createMockReleaseTrackApiConnector({
      getLatestSnapshot: vi.fn(() => createAsyncObservable(null)),
      listReleaseTracks: vi.fn(() => createAsyncObservable({ data: [] })),
      listSnapshots: vi.fn(() => createAsyncObservable(historyResponse([]))),
      exportLatestSnapshot: vi.fn(() => createAsyncObservable({})),
      exportSnapshotByModified: vi.fn(() => createAsyncObservable({})),
      retrieveSnapshotByModified: vi.fn(() => createAsyncObservable(null)),
      updateSnapshotDescription: vi.fn(() => createAsyncObservable({})),
      createVirtualSnapshot: vi.fn(() => createAsyncObservable({})),
      previewRelease: vi.fn(() => createAsyncObservable({})),
      releaseLatest: vi.fn(() => createAsyncObservable({})),
      releaseSnapshot: vi.fn(() => createAsyncObservable({})),
      retagRelease: vi.fn(() => createAsyncObservable({})),
      getConfig: vi.fn(() => createAsyncObservable(null)),
      updateConfig: vi.fn(() => createAsyncObservable({})),
      updateComposition: vi.fn(() => createAsyncObservable({})),
      updateSchedule: vi.fn(() =>
        createAsyncObservable({ snapshot_schedule: { mode: 'manual' } })
      ),
      reviewCandidates: vi.fn(() => createAsyncObservable({})),
      updateMetadataByLatest: vi.fn(() => createAsyncObservable({})),
      addCandidates: vi.fn(() => createAsyncObservable({})),
      deleteReleaseTrack: vi.fn(() => createAsyncObservable({})),
      deleteSnapshotByModified: vi.fn(() => createAsyncObservable(undefined)),
      convertReleaseToDraft: vi.fn(() => createAsyncObservable({})),
      listDraftCleanup: vi.fn(() => of({ data: [] })),
      retryDraftCleanup: vi.fn(() => of({})),
    });
    mockDialog = {
      open: vi.fn(),
      openDialogs: [],
    };
    mockSnackbar = {
      open: vi.fn(),
      openFromTemplate: vi.fn(),
      dismiss: vi.fn(),
    };
    mockClipboard = {
      copy: vi.fn(() => true),
    };
    mockRestApiConnector = {
      getAllObjects: vi.fn(() => of(createPaginatedResponse([]))),
      getAllCollections: vi.fn(() => of(createPaginatedResponse([]))),
      postNote: vi.fn(() => of({})),
      triggerBrowserDownload: vi.fn(),
    };
    const mockBreadcrumbService = {
      changeBreadcrumb: vi.fn(),
    };
    mockRouter = {
      navigate: vi.fn(),
      events: of(),
    };
    mockAuthenticationService = {
      canEdit: vi.fn(() => true),
      isAuthorized: vi.fn(() => true),
      canDelete: vi.fn(() => true),
    };

    await TestBed.configureTestingModule({
      declarations: [ReleaseTrackPageComponent],
      imports: [
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        WorkbenchChipComponent,
      ],
      providers: [
        {
          provide: ReleaseTracksConnectorService,
          useValue: mockReleaseTrackApiConnector,
        },
        {
          provide: RestApiConnectorService,
          useValue: mockRestApiConnector,
        },
        {
          provide: AuthenticationService,
          useValue: mockAuthenticationService,
        },
        {
          provide: MatDialog,
          useValue: mockDialog,
        },
        {
          provide: MatSnackBar,
          useValue: mockSnackbar,
        },
        {
          provide: Clipboard,
          useValue: mockClipboard,
        },
        {
          provide: BreadcrumbService,
          useValue: mockBreadcrumbService,
        },
        {
          provide: Router,
          useValue: mockRouter,
        },
        {
          provide: ActivatedRoute,
          useValue: {
            params: routeParams,
            queryParams: of({}),
            snapshot: {},
          },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(ReleaseTrackPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('automatic release history', () => {
    const latest = '2026-09-20T00:00:00.000Z';
    const released = '2026-09-19T00:00:00.000Z';
    const draft = {
      type: ReleaseTrackType.Virtual,
      modified: latest,
      version: null,
    };
    const release = {
      type: ReleaseTrackType.Virtual,
      modified: released,
      version: '1.0',
    };

    beforeEach(() => {
      fixture.destroy();
      vi.useFakeTimers();
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      fixture = TestBed.createComponent(ReleaseTrackPageComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      component.id = 'release-track--virtual';
      component.releaseTrack = new ReleaseTrackSnapshot({
        ...draft,
        id: component.id,
        snapshot_count: 999,
        tagged_release_count: 999,
      });
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([]))
      );
    });

    afterEach(() => {
      fixture.destroy();
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it.each([
      {
        filter: 'all' as const,
        tagged: undefined,
        data: [release, draft],
        counts: { tagged: 26, drafts: 78, total: 104 },
      },
      {
        filter: 'drafts' as const,
        tagged: false,
        data: [draft],
        counts: { tagged: 0, drafts: 78, total: 78 },
      },
      {
        filter: 'releases' as const,
        tagged: true,
        data: [release],
        counts: { tagged: 26, drafts: 0, total: 26 },
      },
    ])(
      'uses exact $filter filtering and query-wide counts on later pages',
      ({ filter, tagged, data, counts }) => {
        mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
          of(
            historyResponse({
              data,
              counts,
              pagination: { total: counts.total, offset: 25 },
              latest_snapshot_modified: latest,
              latest_tagged_snapshot_modified: released,
            })
          )
        );
        if (filter !== 'all') component.onHistoryFilterChange(filter);
        component.onHistoryPageChange({
          pageIndex: 1,
          pageSize: 25,
          length: counts.total,
        });
        expect(
          mockReleaseTrackApiConnector.listSnapshots
        ).toHaveBeenLastCalledWith(component.id, {
          tagged,
          limit: 25,
          offset: 25,
        });
        expect(component.historyCounts).toEqual(counts);
        expect(component.historyTotal).toBe(counts.total);
        expect(component.snapshotHistory.map(item => item.modified)).toEqual(
          filter === 'all'
            ? [latest, released]
            : filter === 'drafts'
              ? [latest]
              : [released]
        );
        expect(
          component.snapshotHistory.filter(item => item.isCurrentDraft).length
        ).toBe(filter === 'releases' ? 0 : 1);
        expect(
          component.snapshotHistory.find(item => item.isLatestRelease)?.modified
        ).toBe(filter === 'drafts' ? undefined : released);
      }
    );

    it.each(['all', 'drafts', 'releases'] as const)(
      'renders zero counters for empty %s results',
      filter => {
        component.onHistoryFilterChange(filter);
        fixture.detectChanges();
        const tabs = fixture.debugElement.query(By.css('app-stix-page-tabs'));
        const view = tabs.properties['detailsTemplate'].createEmbeddedView({});
        try {
          view.detectChanges();
          const root = view.rootNodes.find(
            (node: Node) => node instanceof HTMLElement
          );
          expect(
            Array.from<HTMLElement>(
              root.querySelectorAll('.snapshot-history-summary span')
            ).map((node: HTMLElement) => node.textContent.trim().split(': ')[1])
          ).toEqual(['0', '0', '0']);
          expect(root.querySelector('.snapshot-history-entry')).toBeNull();
        } finally {
          view.destroy();
        }
      }
    );

    it('does not grant latest-only actions to the newest item on an older filtered page', () => {
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(
          historyResponse({
            data: [release],
            latest_snapshot_modified: latest,
            latest_tagged_snapshot_modified: '2026-09-19T12:00:00.000Z',
          })
        )
      );
      component.onHistoryFilterChange('releases');
      const item = component.snapshotHistory[0];
      expect(item.isLatest).toBe(false);
      expect(item.isLatestRelease).toBe(false);
      component.onConvertReleaseToDraft(item);
      component.onDeleteDraft(item);
      expect(mockDialog.open).not.toHaveBeenCalled();
    });

    it('observes external creation, tagging and deletion without fetching track contents or config', () => {
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([release]))
      );
      component.onSelectedTabChange(0);
      expect(component.snapshotHistory[0].isLatestRelease).toBe(true);
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([draft, release]))
      );
      vi.advanceTimersByTime(30_000);
      expect(component.historyCounts).toEqual({
        tagged: 1,
        drafts: 1,
        total: 2,
      });
      expect(component.snapshotHistory[0].isCurrentDraft).toBe(true);
      const tagged = { ...draft, version: '2.0' };
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([tagged, release]))
      );
      vi.advanceTimersByTime(30_000);
      expect(component.historyCounts).toEqual({
        tagged: 2,
        drafts: 0,
        total: 2,
      });
      expect(component.snapshotHistory[0]).toEqual(
        expect.objectContaining({
          isLatest: true,
          isLatestRelease: true,
          isCurrentDraft: false,
        })
      );
      const newer = { ...draft, modified: '2026-09-21T00:00:00.000Z' };
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([newer, tagged, release]))
      );
      vi.advanceTimersByTime(30_000);
      expect(component.snapshotHistory[0].isCurrentDraft).toBe(true);
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([tagged, release]))
      );
      vi.advanceTimersByTime(30_000);
      expect(component.snapshotHistory.map(item => item.modified)).toEqual([
        latest,
        released,
      ]);
      expect(component.snapshotHistory[0].isLatest).toBe(true);
      expect(
        mockReleaseTrackApiConnector.listDraftCleanup
      ).toHaveBeenCalledTimes(5);
      expect(
        mockReleaseTrackApiConnector.getLatestSnapshot
      ).not.toHaveBeenCalled();
      expect(mockReleaseTrackApiConnector.getConfig).not.toHaveBeenCalled();
      expect(
        mockReleaseTrackApiConnector.listReleaseTracks
      ).not.toHaveBeenCalled();
      expect(mockRestApiConnector.getAllObjects).not.toHaveBeenCalled();
    });

    it('refreshes on visible tab entry and focus, and pauses for hidden documents and other tabs', () => {
      component.onSelectedTabChange(1);
      vi.advanceTimersByTime(30_000);
      window.dispatchEvent(new Event('focus'));
      expect(mockReleaseTrackApiConnector.listSnapshots).not.toHaveBeenCalled();
      component.onSelectedTabChange(0);
      window.dispatchEvent(new Event('focus'));
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        2
      );
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(60_000);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        2
      );
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        3
      );
      component.onSelectedTabChange(1);
      vi.advanceTimersByTime(30_000);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        3
      );
    });

    it('pauses edits, dialogs and mutations and resumes without overlapping history or cleanup requests', () => {
      component.onSelectedTabChange(0);
      mockReleaseTrackApiConnector.listSnapshots.mockClear();
      for (const field of [
        'isEditingConfig',
        'isEditingDescription',
        'isCreatingDraft',
        'isReleasing',
        'isDeleting',
        'isSavingConfig',
        'isSavingDescription',
        'isLoadingConfig',
      ] as const) {
        component[field] = true;
        vi.advanceTimersByTime(30_000);
        window.dispatchEvent(new Event('focus'));
        component[field] = false;
      }
      mockDialog.openDialogs = [{}];
      vi.advanceTimersByTime(30_000);
      mockDialog.openDialogs = [];
      expect(mockReleaseTrackApiConnector.listSnapshots).not.toHaveBeenCalled();
      const pendingHistory = new Subject<SnapshotHistoryResponse>();
      const pendingCleanup = new Subject<any>();
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValueOnce(
        pendingHistory
      );
      mockReleaseTrackApiConnector.listDraftCleanup.mockReturnValueOnce(
        pendingCleanup
      );
      vi.advanceTimersByTime(30_000);
      vi.advanceTimersByTime(60_000);
      window.dispatchEvent(new Event('focus'));
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        1
      );
      pendingHistory.next(historyResponse([draft]));
      vi.advanceTimersByTime(30_000);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        1
      );
      pendingCleanup.next({ data: [] });
      vi.advanceTimersByTime(30_000);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        2
      );
    });

    it('waits for a local deletion and its authoritative refresh before polling again', () => {
      const deletion = new Subject<void>();
      const trackRefresh = new Subject<ReleaseTrackSnapshot>();
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([draft, release]))
      );
      component.onSelectedTabChange(0);
      mockDialog.open.mockReturnValue({ afterClosed: () => of(true) });
      mockReleaseTrackApiConnector.deleteSnapshotByModified.mockReturnValue(
        deletion
      );
      mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
        trackRefresh
      );
      component.onDeleteDraft(component.snapshotHistory[0]);
      vi.advanceTimersByTime(30_000);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        1
      );
      deletion.next();
      vi.advanceTimersByTime(30_000);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        1
      );
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([release]))
      );
      trackRefresh.next(
        new ReleaseTrackSnapshot({ ...release, id: component.id })
      );
      expect(component.snapshotHistory.map(item => item.modified)).toEqual([
        released,
      ]);
      vi.advanceTimersByTime(30_000);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        3
      );
    });

    it('discards a background response if editing starts while it is in flight', () => {
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([release]))
      );
      component.onSelectedTabChange(0);
      const pending = new Subject<SnapshotHistoryResponse>();
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValueOnce(pending);
      vi.advanceTimersByTime(30_000);
      component.isEditingDescription = true;
      pending.next(historyResponse([draft, release]));
      expect(component.snapshotHistory.map(item => item.modified)).toEqual([
        released,
      ]);
      component.isEditingDescription = false;
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([draft, release]))
      );
      vi.advanceTimersByTime(30_000);
      expect(component.snapshotHistory[0].modified).toBe(latest);
    });

    it('preserves the filter, page, DOM row and scroll until a deletion requires page clamping', () => {
      const scroll = vi.spyOn(window, 'scrollTo');
      const response = historyResponse({
        data: [draft],
        counts: { tagged: 0, drafts: 80, total: 80 },
        pagination: { total: 80, offset: 50 },
      });
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(of(response));
      component.onHistoryFilterChange('drafts');
      component.onHistoryPageChange({ pageIndex: 2, pageSize: 25, length: 80 });
      fixture.detectChanges();
      const tabs = fixture.debugElement.query(By.css('app-stix-page-tabs'));
      const view = tabs.properties['detailsTemplate'].createEmbeddedView({});
      try {
        view.detectChanges();
        const root = view.rootNodes.find(
          (node: Node) => node instanceof HTMLElement
        );
        const card = root.querySelector('.snapshot-history-entry');
        component.onSelectedTabChange(0);
        vi.advanceTimersByTime(30_000);
        view.detectChanges();
        expect(root.querySelector('.snapshot-history-entry')).toBe(card);
        expect(component.historyPageIndex).toBe(2);
        expect(component.historyFilter).toBe('drafts');
        expect(scroll).not.toHaveBeenCalled();
        mockReleaseTrackApiConnector.listSnapshots
          .mockReturnValueOnce(
            of(
              historyResponse({
                data: [],
                counts: { tagged: 0, drafts: 1, total: 1 },
                pagination: { total: 1, offset: 50 },
                latest_snapshot_modified: latest,
              })
            )
          )
          .mockReturnValueOnce(of(historyResponse([draft])));
        vi.advanceTimersByTime(30_000);
        expect(component.historyPageIndex).toBe(0);
        expect(component.snapshotHistory[0].modified).toBe(latest);
        expect(
          mockReleaseTrackApiConnector.listSnapshots
        ).toHaveBeenLastCalledWith(component.id, {
          tagged: false,
          limit: 25,
          offset: 0,
        });
      } finally {
        view.destroy();
      }
    });

    it('cancels stale filters, routes and destroyed requests and removes timer and focus listeners', () => {
      const stale = new Subject<SnapshotHistoryResponse>();
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValueOnce(stale);
      component.onSelectedTabChange(0);
      const filtered = new Subject<SnapshotHistoryResponse>();
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValueOnce(filtered);
      component.onHistoryFilterChange('releases');
      stale.next(historyResponse([draft]));
      expect(component.snapshotHistory).toEqual([]);
      filtered.next(historyResponse([release]));
      expect(component.snapshotHistory.map(item => item.modified)).toEqual([
        released,
      ]);
      expect(stale.observed).toBe(false);
      const previousRoute = new Subject<SnapshotHistoryResponse>();
      const cleanup = new Subject<any>();
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValueOnce(
        previousRoute
      );
      mockReleaseTrackApiConnector.listDraftCleanup.mockReturnValueOnce(
        cleanup
      );
      vi.advanceTimersByTime(30_000);
      mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
        of(
          new ReleaseTrackSnapshot({
            id: 'release-track--next',
            type: ReleaseTrackType.Virtual,
          })
        )
      );
      mockReleaseTrackApiConnector.getConfig.mockReturnValue(of({}));
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(historyResponse([]))
      );
      component.previewReport = { reportId: 'previous-track' };
      component.publicationReport = { reportId: 'previous-publication' };
      component.exemptionReports = [{ reportId: 'previous-review' }];
      routeParams.next({ id: 'release-track--next' });
      expect(component.previewReport).toBeUndefined();
      expect(component.publicationReport).toBeUndefined();
      expect(component.exemptionReports).toEqual([]);
      previousRoute.next(historyResponse([draft]));
      expect(previousRoute.observed).toBe(false);
      expect(cleanup.observed).toBe(false);
      expect(component.id).toBe('release-track--next');
      expect(component.snapshotHistory).toEqual([]);
      const pending = new Subject<SnapshotHistoryResponse>();
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValueOnce(pending);
      component.onSelectedTabChange(0);
      fixture.destroy();
      const calls =
        mockReleaseTrackApiConnector.listSnapshots.mock.calls.length;
      pending.next(historyResponse([draft]));
      vi.advanceTimersByTime(60_000);
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      expect(pending.observed).toBe(false);
      expect(component.snapshotHistory).toEqual([]);
      expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledTimes(
        calls
      );
    });

    it('does not resurrect dismissed cleanup notifications on polling', () => {
      const completed: DraftCleanupResult = {
        operation_id: 'cleanup--done',
        kind: 'retention',
        status: 'completed',
        eligible_count: 2,
        deleted_count: 2,
        protected_count: 0,
      };
      mockReleaseTrackApiConnector.listDraftCleanup.mockReturnValue(
        of({ data: [completed] })
      );
      component.onSelectedTabChange(0);
      component.dismissCleanupNotification();
      vi.advanceTimersByTime(60_000);
      expect(mockSnackbar.openFromTemplate).toHaveBeenCalledTimes(1);
      expect(component.draftCleanupResults).toEqual([]);
    });
  });

  it('saves recurring retention only within config editing without creating a content draft', () => {
    component.id = 'release-track--virtual';
    component.releaseTrack = new ReleaseTrackSnapshot({
      id: component.id,
      type: ReleaseTrackType.Virtual,
      snapshot_schedule: {
        mode: 'cron',
        cron: '0 * * * *',
        draft_retention: { max_drafts: 10 },
      },
    });
    const originalModified = component.releaseTrack.modified;
    vi.spyOn(component, 'getReleaseTrack').mockImplementation(() => undefined);
    vi.spyOn(component, 'getConfig').mockImplementation(() => undefined);
    mockReleaseTrackApiConnector.updateSchedule.mockImplementation(
      (_id, schedule) => of({ snapshot_schedule: schedule })
    );
    component.retentionForm.patchValue({ enabled: true, maxDrafts: 2 });
    component.onSaveConfig();
    expect(mockReleaseTrackApiConnector.updateSchedule).not.toHaveBeenCalled();

    component.onEditConfig();
    component.retentionForm.patchValue({ enabled: false, maxDrafts: 2 });
    component.onCancelConfigEdit();
    expect(component.retentionForm.value).toEqual({
      enabled: true,
      maxDrafts: 10,
    });
    component.onEditConfig();
    component.retentionForm.patchValue({ enabled: true, maxDrafts: 0 });
    component.onSaveConfig();
    expect(mockReleaseTrackApiConnector.updateSchedule).not.toHaveBeenCalled();
    component.retentionForm.patchValue({ maxDrafts: 2 });
    component.onSaveConfig();
    expect(component.releaseTrack.snapshot_schedule).toEqual({
      mode: 'cron',
      cron: '0 * * * *',
      draft_retention: { max_drafts: 2 },
    });
    expect(component.releaseTrack.modified).toBe(originalModified);
    expect(
      mockReleaseTrackApiConnector.updateComposition
    ).not.toHaveBeenCalled();
    expect(mockReleaseTrackApiConnector.updateConfig).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.createVirtualSnapshot
    ).not.toHaveBeenCalled();
  });

  it('preserves recurring retention for editor timing edits and removes it when leaving cron', () => {
    component.id = 'release-track--virtual';
    component.releaseTrack = new ReleaseTrackSnapshot({
      id: component.id,
      type: ReleaseTrackType.Virtual,
      snapshot_schedule: {
        mode: 'cron',
        cron: '0 * * * *',
        draft_retention: { max_drafts: 7 },
      },
    });
    mockAuthenticationService.isAuthorized.mockReturnValue(false);
    vi.spyOn(component, 'getReleaseTrack').mockImplementation(() => undefined);
    vi.spyOn(component, 'getConfig').mockImplementation(() => undefined);
    mockReleaseTrackApiConnector.updateSchedule.mockImplementation(
      (_id, schedule) => of({ snapshot_schedule: schedule })
    );
    component.onEditConfig();
    component.configForm.patchValue({ virtualCronMinute: 5 });
    component.retentionForm.patchValue({ enabled: true, maxDrafts: 1 });
    component.onSaveConfig();
    expect(component.releaseTrack.snapshot_schedule).toEqual({
      mode: 'cron',
      cron: '5 * * * *',
      draft_retention: { max_drafts: 7 },
    });
    component.onEditConfig();
    component.configForm.patchValue({ virtualSnapshotScheduleMode: 'manual' });
    component.onSaveConfig();
    expect(component.releaseTrack.snapshot_schedule).toEqual({
      mode: 'manual',
    });
    expect(mockReleaseTrackApiConnector.updateConfig).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.updateComposition
    ).not.toHaveBeenCalled();
  });

  it('uses fresh authoritative counters after draft creation and ignores older overlapping refreshes', () => {
    const oldLatest = new Subject<ReleaseTrackSnapshot>();
    const freshLatest = new Subject<ReleaseTrackSnapshot>();
    const oldHistory = new Subject<any>();
    const freshHistory = new Subject<any>();
    component.id = 'release-track--virtual';
    component.releaseTrack = new ReleaseTrackSnapshot({
      id: component.id,
      type: ReleaseTrackType.Virtual,
      snapshot_count: 80,
      composition: { component_tracks: [{ track_id: 'source' }] },
    });
    mockReleaseTrackApiConnector.listSnapshots
      .mockReturnValueOnce(oldHistory)
      .mockReturnValueOnce(freshHistory);
    component.getSnapshotHistory();
    mockReleaseTrackApiConnector.getLatestSnapshot
      .mockReturnValueOnce(oldLatest)
      .mockReturnValueOnce(freshLatest);
    component.getReleaseTrack();
    mockDialog.open.mockReturnValue({
      afterClosed: () =>
        of({ description: 'New draft', draft_retention: { max_drafts: 2 } }),
    });
    mockReleaseTrackApiConnector.createVirtualSnapshot.mockReturnValue(of({}));
    component.onDraft();
    freshLatest.next(
      new ReleaseTrackSnapshot({
        id: component.id,
        type: ReleaseTrackType.Virtual,
        snapshot_count: 4,
        tagged_release_count: 2,
        modified: '2026-09-23T00:00:00Z',
      })
    );
    freshHistory.next(
      historyResponse({
        data: [
          {
            type: ReleaseTrackType.Virtual,
            modified: '2026-09-23T00:00:00.000Z',
          },
        ],
        pagination: { total: 4 },
        counts: { tagged: 2, drafts: 2, total: 4 },
      })
    );
    oldLatest.next(
      new ReleaseTrackSnapshot({
        id: component.id,
        type: ReleaseTrackType.Virtual,
        snapshot_count: 80,
      })
    );
    oldHistory.next(historyResponse({ data: [], pagination: { total: 80 } }));
    expect(component.releaseTrack.snapshot_count).toBe(4);
    expect(component.historyCounts.tagged).toBe(2);
    expect(component.historyTotal).toBe(4);
    expect(component.snapshotHistory[0].modified).toBe(
      '2026-09-23T00:00:00.000Z'
    );
  });

  it('dismisses completed cleanup from the overlay without resurrecting it on refresh', () => {
    const completed: DraftCleanupResult = {
      operation_id: 'cleanup--done',
      kind: 'retention',
      status: 'completed',
      eligible_count: 8,
      deleted_count: 8,
      protected_count: 0,
    };
    component.releaseTrack = new ReleaseTrackSnapshot({
      type: ReleaseTrackType.Virtual,
    });
    mockReleaseTrackApiConnector.listDraftCleanup.mockReturnValue(
      of({ data: [completed] })
    );
    component.loadDraftCleanup();
    const notification = mockSnackbar.openFromTemplate.mock.calls[0];
    const view = notification[0].createEmbeddedView({
      $implicit: notification[1].data,
    });
    view.detectChanges();
    const notificationElement = view.rootNodes.find(
      node => node.nodeType === 1
    ) as HTMLElement;
    notificationElement
      .querySelector<HTMLButtonElement>('button[aria-label]')!
      .click();
    expect(mockSnackbar.dismiss).toHaveBeenCalled();
    component.loadDraftCleanup();
    expect(mockSnackbar.openFromTemplate).toHaveBeenCalledTimes(1);
    expect(component.draftCleanupResults).toEqual([]);
    expect(component.cleanupMessage).toBe('');
    view.destroy();
  });

  it('tags the reviewed historical snapshot and repairs partial cleanup without tagging twice', () => {
    const target = '2026-09-10T00:00:00.000Z';
    const current = new ReleaseTrackSnapshot({
      id: 'release-track--virtual',
      type: ReleaseTrackType.Virtual,
      modified: '2026-09-20T00:00:00.000Z',
    });
    const failed: DraftCleanupResult = {
      operation_id: 'cleanup--original',
      kind: 'squash',
      status: 'failed',
      target_modified: target,
      release_committed: true,
      eligible_count: 7,
      deleted_count: 3,
      protected_count: 1,
      error: 'Manifest repair interrupted',
    };
    component.id = current.id;
    component.releaseTrack = current;
    component.historyFilter = 'all';
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [
            { type: ReleaseTrackType.Virtual, modified: target, version: null },
          ],
          pagination: { total: 1, limit: 25, offset: 0 },
        })
      )
    );
    component.getSnapshotHistory();
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      of({
        type: ReleaseTrackType.Virtual,
        source_snapshot_modified: target,
        draft_squash: {
          lower_bound: null,
          upper_bound: target,
          eligible_count: 7,
          protected_count: 1,
          fingerprint: 'reviewed-set',
        },
      })
    );
    mockReleaseTrackApiConnector.retrieveSnapshotByModified.mockReturnValue(
      of(
        new ReleaseTrackSnapshot({
          id: current.id,
          type: ReleaseTrackType.Virtual,
          modified: target,
        })
      )
    );
    mockDialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          version: '1.0',
          description: '',
          squash_drafts: true,
          squash_fingerprint: 'reviewed-set',
        }),
    });
    mockReleaseTrackApiConnector.releaseSnapshot.mockReturnValue(
      of({
        modified: target,
        version: '1.0',
        draft_cleanup: failed,
      })
    );
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
      of(
        new ReleaseTrackSnapshot({
          ...current,
          snapshot_count: 7,
          tagged_release_count: 1,
        })
      )
    );
    mockReleaseTrackApiConnector.listDraftCleanup.mockReturnValue(
      of({ data: [failed] })
    );
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [
            {
              type: ReleaseTrackType.Virtual,
              modified: target,
              version: '1.0',
            },
          ],
          counts: { tagged: 1, drafts: 6, total: 7 },
          pagination: { total: 7 },
          latest_snapshot_modified: current.modified.toISOString(),
          latest_tagged_snapshot_modified: target,
        })
      )
    );

    component.onTagSnapshot(component.snapshotHistory[0]);

    expect(mockReleaseTrackApiConnector.releaseSnapshot).toHaveBeenCalledWith(
      current.id,
      target,
      {
        version: '1.0',
        description: '',
        squash_drafts: true,
        squash_fingerprint: 'reviewed-set',
      }
    );
    expect(component.draftCleanupResults[0].status).toBe('failed');
    expect(component.draftCleanupResults[0].release_committed).toBe(true);
    expect(component.releaseTrack?.snapshot_count).toBe(7);
    expect(component.historyCounts.tagged).toBe(1);
    const completed: DraftCleanupResult = {
      ...failed,
      status: 'completed',
      deleted_count: 7,
      error: undefined,
    };
    mockReleaseTrackApiConnector.retryDraftCleanup.mockReturnValue(
      of(completed)
    );
    mockReleaseTrackApiConnector.listDraftCleanup.mockReturnValue(
      of({ data: [] })
    );
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
      of(
        new ReleaseTrackSnapshot({
          ...current,
          snapshot_count: 3,
          tagged_release_count: 1,
        })
      )
    );
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [
            {
              type: ReleaseTrackType.Virtual,
              modified: target,
              version: '1.0',
            },
          ],
          counts: { tagged: 1, drafts: 2, total: 3 },
          pagination: { total: 3 },
          latest_snapshot_modified: current.modified.toISOString(),
          latest_tagged_snapshot_modified: target,
        })
      )
    );
    component.historyPageIndex = 3;
    component.retryDraftCleanup(failed);

    expect(component.draftCleanupResults).toEqual([]);
    expect(mockSnackbar.openFromTemplate).toHaveBeenCalledWith(
      component.cleanupNotification,
      expect.objectContaining({ data: completed })
    );
    expect(component.historyPageIndex).toBe(0);
    expect(component.releaseTrack?.snapshot_count).toBe(3);
    expect(component.historyCounts.tagged).toBe(1);
    expect(mockReleaseTrackApiConnector.retryDraftCleanup).toHaveBeenCalledWith(
      current.id,
      failed.operation_id
    );
    expect(mockReleaseTrackApiConnector.releaseSnapshot).toHaveBeenCalledTimes(
      1
    );
    expect(mockReleaseTrackApiConnector.releaseLatest).not.toHaveBeenCalled();
  });

  it('explains a disappeared draft instead of opening a release dialog', () => {
    component.id = 'release-track--virtual';
    component.releaseTrack = new ReleaseTrackSnapshot({
      type: ReleaseTrackType.Virtual,
      modified: '2026-09-20T00:00:00.000Z',
    });
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [{ modified: '2026-09-20T00:00:00.000Z', version: null }],
        })
      )
    );
    component.getSnapshotHistory();
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      throwError(() => ({ status: 404 }))
    );

    component.onTagSnapshot(component.snapshotHistory[0]);

    expect(mockDialog.open).not.toHaveBeenCalled();
    expect(mockReleaseTrackApiConnector.releaseSnapshot).not.toHaveBeenCalled();
  });

  it('requires a fresh preview after a stale squash and rediscovers a partially committed release', () => {
    const current = new ReleaseTrackSnapshot({
      id: 'release-track--virtual',
      type: ReleaseTrackType.Virtual,
      modified: '2026-09-20T00:00:00.000Z',
    });
    component.id = current.id;
    component.releaseTrack = current;
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [current],
        })
      )
    );
    component.getSnapshotHistory();
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      of({
        type: ReleaseTrackType.Virtual,
        draft_squash: {
          lower_bound: null,
          upper_bound: current.modified.toISOString(),
          eligible_count: 2,
          protected_count: 0,
          fingerprint: 'old',
        },
      })
    );
    mockReleaseTrackApiConnector.retrieveSnapshotByModified.mockReturnValue(
      of(current)
    );
    mockDialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          increment: 'minor',
          description: '',
          squash_drafts: true,
          squash_fingerprint: 'old',
        }),
    });
    mockReleaseTrackApiConnector.releaseSnapshot.mockReturnValue(
      throwError(() => ({
        status: 409,
        error: { message: 'Fingerprint changed' },
      }))
    );

    component.onTagSnapshot(component.snapshotHistory[0]);

    expect(mockReleaseTrackApiConnector.releaseSnapshot).toHaveBeenCalledTimes(
      1
    );
    expect(
      mockReleaseTrackApiConnector.retryDraftCleanup
    ).not.toHaveBeenCalled();
    const pending: DraftCleanupResult = {
      operation_id: 'cleanup--partial',
      kind: 'squash',
      status: 'pending',
      release_committed: true,
      eligible_count: 2,
      deleted_count: 0,
      protected_count: 0,
    };
    mockReleaseTrackApiConnector.releaseSnapshot.mockReturnValue(
      throwError(() => ({
        status: 500,
        error: {
          operation_id: pending.operation_id,
          release_committed: true,
          draft_cleanup: pending,
        },
      }))
    );
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(of(current));
    mockReleaseTrackApiConnector.listDraftCleanup.mockReturnValue(
      of({ data: [pending] })
    );

    component.onTagSnapshot(component.snapshotHistory[0]);

    expect(component.draftCleanupResults[0]).toEqual(pending);
    expect(mockReleaseTrackApiConnector.releaseSnapshot).toHaveBeenCalledTimes(
      2
    );
    expect(mockReleaseTrackApiConnector.listDraftCleanup).toHaveBeenCalledWith(
      current.id
    );
  });

  function withSnapshotHeader(
    snapshot: any,
    check: (header: HTMLElement) => void
  ) {
    component.id = 'release-track--header';
    component.releaseTrack = new ReleaseTrackSnapshot({
      id: component.id,
      ...snapshot,
    });
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(historyResponse([snapshot]))
    );
    component.getSnapshotHistory();
    fixture.detectChanges();
    const tabs = fixture.debugElement.query(By.css('app-stix-page-tabs'));
    const template = tabs.properties['customTabs'][0].template;
    const view = template.createEmbeddedView({});
    try {
      view.detectChanges();
      const root = view.rootNodes.find(
        (node: Node) => node instanceof HTMLElement
      );
      check(root.querySelector('.snapshot-history-card-header'));
    } finally {
      view.destroy();
    }
  }

  it('renders snapshot and tagging timestamps as distinct metadata pills', () => {
    const modified = '2026-09-09T23:08:38.000Z';
    withSnapshotHeader(
      {
        modified,
        version: '1.1',
        tagged_at: '2026-09-09T23:09:00.000Z',
        version_history: [
          { version: '1.1', modified, tagged_at: '2026-09-09T23:09:00.000Z' },
        ],
      },
      header => {
        const pills = header.querySelectorAll('.snapshot-history-date');
        expect(pills).toHaveLength(2);
        expect(pills[0].textContent).toContain('Snapshot');
        expect(pills[0].querySelector('time')?.getAttribute('datetime')).toBe(
          modified
        );
        expect(pills[1].textContent).toContain('Tagged');
        expect(pills[1].querySelector('time')?.getAttribute('datetime')).toBe(
          '2026-09-09T23:09:00.000Z'
        );
        expect(header.querySelector('.snapshot-history-title > p')).toBeNull();
      }
    );
  });

  it('shows only the snapshot date when historical tagging time is unavailable', () => {
    withSnapshotHeader(
      { modified: '2026-09-09T23:08:38.000Z', version: '1.0' },
      header => {
        expect(header.querySelectorAll('.snapshot-history-date')).toHaveLength(
          1
        );
        expect(header.querySelector('time')?.getAttribute('datetime')).toBe(
          '2026-09-09T23:08:38.000Z'
        );
      }
    );
  });

  describe('comparison menu', () => {
    const objectRef = 'attack-pattern--shared';
    const memberModified = '2025-01-01T00:00:00.000Z';
    const stagedModified = '2026-01-01T00:00:00.000Z';
    const candidateModified = '2026-02-01T00:00:00.000Z';
    let candidate: any;
    let staged: any;
    let member: any;
    const release = {
      stixID: 'x-mitre-collection--enterprise',
      name: 'Enterprise ATT&CK',
      version: '18.0',
      imported: new Date('2026-03-01'),
      modified: new Date('2025-10-01'),
      contents: [
        { object_ref: objectRef, object_modified: new Date('2024-01-01') },
      ],
    };

    beforeEach(() => {
      candidate = { object_ref: objectRef, object_modified: candidateModified };
      staged = { object_ref: objectRef, object_modified: stagedModified };
      member = { object_ref: objectRef, object_modified: memberModified };
      component.releaseTrack = {
        candidates: [candidate],
        staged: [staged],
        members: [member],
      } as any;
      mockRestApiConnector.getAllCollections.mockReturnValue(
        of(createPaginatedResponse([release]))
      );
      component.loadDiffReleases();
    });

    it('offers all candidate baselines and only member/release baselines for staged', () => {
      expect(
        component.getDiffOptions(candidate).map(option => option.label)
      ).toEqual(['Staged', 'Members', 'Enterprise ATT&CK v18.0']);
      expect(
        component.getDiffOptions(staged).map(option => option.label)
      ).toEqual(['Members', 'Enterprise ATT&CK v18.0']);
      expect(component.getDiffOptions(member)).toEqual([]);
      component.releaseTrack.staged = [];
      component.releaseTrack.members = [];
      expect(
        component.getDiffOptions(candidate).map(option => option.kind)
      ).toEqual(['attack-release']);
      expect(component.shouldShowDiff(candidate)).toBe(true);
    });

    it('fetches the selected exact release revision and keeps staged relationship bounds', () => {
      vi.spyOn(component as any, 'fetchObjectVersion').mockImplementation(
        (_id, modified) => of({ modified })
      );
      const option = component
        .getDiffOptions(staged)
        .find(entry => entry.kind === 'attack-release')!;
      component.onDiff(staged, option);
      expect(mockDialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          data: expect.objectContaining({
            object: [
              { modified: stagedModified },
              { modified: release.contents[0].object_modified },
            ],
            relationshipCreatedBefore: stagedModified,
            relationshipAddedAfter: release.contents[0].object_modified,
          }),
        })
      );
    });

    it.each([
      ['staged', stagedModified],
      ['member', memberModified],
    ])(
      'uses the selected %s revision as the candidate relationship baseline',
      (kind, modified) => {
        vi.spyOn(component as any, 'fetchObjectVersion').mockImplementation(
          (_id, modified) => of({ modified })
        );
        const option = component
          .getDiffOptions(candidate)
          .find(entry => entry.kind === kind)!;
        component.onDiff(candidate, option);
        expect(mockDialog.open).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            data: expect.objectContaining({
              object: [{ modified: candidateModified }, { modified }],
              relationshipCreatedBefore: undefined,
              relationshipAddedAfter: modified,
            }),
          })
        );
      }
    );

    it('does not substitute latest when a historical version is missing or fails', () => {
      const fetch = vi
        .spyOn(component as any, 'fetchObjectVersion')
        .mockReturnValue(of(null));
      component.onDiff(candidate, component.getDiffOptions(candidate)[2]);
      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockSnackbar.open).toHaveBeenCalled();
      fetch.mockReturnValue(throwError(() => new Error('missing baseline')));
      component.onDiff(candidate, component.getDiffOptions(candidate)[2]);
      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockSnackbar.open).toHaveBeenCalledTimes(2);
    });

    it('distinguishes loading, failure, and no history, and retries release loading', () => {
      const pending = new Subject<any>();
      const newObject = { object_ref: 'attack-pattern--new' };
      mockRestApiConnector.getAllCollections.mockReturnValue(pending);
      component.loadDiffReleases();
      expect(component.getDiffUnavailableMessage(newObject)).toBe(
        'Loading comparison versions…'
      );
      pending.error(new Error('network'));
      expect(component.diffReleasesError).toBe(true);
      expect(component.getDiffUnavailableMessage(newObject)).toContain(
        'Unable to load'
      );
      mockRestApiConnector.getAllCollections.mockReturnValue(
        of(createPaginatedResponse([]))
      );
      component.loadDiffReleases();
      expect(component.diffReleasesError).toBe(false);
      expect(component.shouldShowDiff(newObject)).toBe(false);
      expect(component.getDiffUnavailableMessage(newObject)).toBe(
        'No comparison version available'
      );
    });

    it('ignores stale lookup results and stale menu selections', () => {
      const pending = new Subject<any>();
      mockRestApiConnector.getAllCollections.mockReturnValue(pending);
      component.loadDiffReleases();
      mockRestApiConnector.getAllCollections.mockReturnValue(
        of(createPaginatedResponse([]))
      );
      component.loadDiffReleases();
      pending.next(createPaginatedResponse([release]));
      expect(
        component.getDiffOptions(candidate).map(option => option.kind)
      ).toEqual(['staged', 'member']);
      const stagedOption = component.getDiffOptions(candidate)[0];
      component.releaseTrack.staged = [];
      const fetch = vi.spyOn(component as any, 'fetchObjectVersion');
      component.onDiff(candidate, stagedOption);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('waits for a resolved pin before offering a dynamic member baseline', () => {
      member.object_modified = 'latest';
      expect(
        component.getDiffOptions(staged).map(option => option.kind)
      ).toEqual(['attack-release']);
      member.resolved_object_modified = memberModified;
      expect(component.getDiffOptions(staged)[0].baseline.object_modified).toBe(
        memberModified
      );
    });
  });

  it('should delete the release track after confirmation', () => {
    mockDialog.open.mockReturnValue({
      afterClosed: () => of(true),
    });
    mockReleaseTrackApiConnector.deleteReleaseTrack.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = { name: 'Enterprise Release' } as any;

    component.onDeleteReleaseTrack();

    expect(mockDialog.open).toHaveBeenCalledWith(
      DeleteDialogComponent,
      expect.objectContaining({
        maxWidth: '35em',
        disableClose: true,
        autoFocus: false,
        data: expect.objectContaining({
          title: 'Are you sure you want to delete this release track?',
          warning:
            'Enterprise Release and its snapshots will be permanently deleted.',
          stixId: 'release-track--123',
        }),
      })
    );
    expect(
      mockReleaseTrackApiConnector.deleteReleaseTrack
    ).toHaveBeenCalledWith('release-track--123');
    expect(mockRouter.navigate).toHaveBeenCalledWith([
      '/dashboard/release-management',
    ]);
  });

  it('should not delete the release track when confirmation is cancelled', () => {
    mockDialog.open.mockReturnValue({
      afterClosed: () => of(false),
    });
    component.id = 'release-track--123';

    component.onDeleteReleaseTrack();

    expect(
      mockReleaseTrackApiConnector.deleteReleaseTrack
    ).not.toHaveBeenCalled();
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('should not open the delete dialog without editor authorization', () => {
    mockAuthenticationService.canEdit.mockReturnValue(false);
    component.id = 'release-track--123';

    component.onDeleteReleaseTrack();

    expect(mockDialog.open).not.toHaveBeenCalled();
  });

  it('should export a standard draft snapshot as a sealed bundle', () => {
    const exportPayload = { type: 'bundle', objects: [] };
    mockDialog.open.mockReturnValue({
      afterClosed: () => of('bundle-stix-2.0'),
    });
    mockReleaseTrackApiConnector.exportSnapshotByModified.mockReturnValue(
      of(exportPayload)
    );
    component.id = 'release-track--123';
    component.releaseTrack = {
      name: 'Enterprise Release',
      type: ReleaseTrackType.Standard,
    } as any;

    component.onExportSnapshot({
      snapshot: {
        modified: '2024-05-21T07:00:00.000Z',
        type: ReleaseTrackType.Standard,
        version: null,
      },
      title: 'Draft Snapshot',
      created: new Date('2024-05-21T07:00:00.000Z'),
      modified: '2024-05-21T07:00:00.000Z',
      taggedAt: null,
      isTagged: false,
      stats: [],
      addedCount: 0,
      modifiedCount: 0,
      totalObjects: 0,
    } as any);

    expect(
      mockReleaseTrackApiConnector.exportSnapshotByModified
    ).toHaveBeenCalledWith(
      'release-track--123',
      '2024-05-21T07:00:00.000Z',
      'bundle',
      { stixVersion: '2.0' }
    );
    expect(mockRestApiConnector.triggerBrowserDownload).toHaveBeenCalledWith(
      exportPayload,
      'enterprise-release-draft-bundle-stix-2.0.json'
    );
  });

  it.each([
    ['2.0', 'bundle-stix-2.0'],
    ['2.1', 'bundle-stix-2.1'],
  ] as const)(
    'should export a cached tagged standard snapshot as STIX %s without staged content',
    (stixVersion, choice) => {
      mockDialog.open.mockReturnValue({
        afterClosed: () => of(choice),
      });
      mockReleaseTrackApiConnector.exportSnapshotByModified.mockReturnValue(
        of({ type: 'bundle', objects: [] })
      );
      component.id = 'release-track--123';
      component.releaseTrack = {
        name: 'Enterprise Release',
        type: ReleaseTrackType.Standard,
      } as any;

      component.onExportSnapshot({
        snapshot: {
          modified: '2024-04-15T06:00:00.000Z',
          type: ReleaseTrackType.Standard,
          version: '1.3',
          snapshot_description: 'Published analyst context',
        },
        title: 'v1.3',
        created: new Date('2024-04-15T06:00:00.000Z'),
        modified: '2024-04-15T06:00:00.000Z',
        taggedAt: new Date('2024-04-15T06:30:00.000Z'),
        isTagged: true,
        stats: [],
        addedCount: 0,
        modifiedCount: 0,
        totalObjects: 0,
      } as any);

      expect(
        mockReleaseTrackApiConnector.exportSnapshotByModified
      ).toHaveBeenCalledWith(
        'release-track--123',
        '2024-04-15T06:00:00.000Z',
        'bundle',
        { stixVersion }
      );
      expect(mockRestApiConnector.triggerBrowserDownload).toHaveBeenCalledWith(
        { type: 'bundle', objects: [] },
        `enterprise-release-v1.3-bundle-stix-${stixVersion}.json`
      );
    }
  );

  it('should export a virtual draft snapshot without staged content', () => {
    mockDialog.open.mockReturnValue({
      afterClosed: () => of('bundle-stix-2.0'),
    });
    mockReleaseTrackApiConnector.exportSnapshotByModified.mockReturnValue(
      of({ type: 'bundle', objects: [] })
    );
    component.id = 'release-track--virtual';
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
    } as any;

    component.onExportSnapshot({
      snapshot: {
        modified: '2024-05-21T07:00:00.000Z',
        type: ReleaseTrackType.Virtual,
        version: null,
      },
      title: 'Draft Snapshot',
      created: new Date('2024-05-21T07:00:00.000Z'),
      modified: '2024-05-21T07:00:00.000Z',
      taggedAt: null,
      isTagged: false,
      stats: [],
      addedCount: 0,
      modifiedCount: 0,
      totalObjects: 0,
    } as any);

    expect(
      mockReleaseTrackApiConnector.exportSnapshotByModified
    ).toHaveBeenCalledWith(
      'release-track--virtual',
      '2024-05-21T07:00:00.000Z',
      'bundle',
      { stixVersion: '2.0' }
    );
  });

  it('should export a snapshot in workbench format with all tiers', () => {
    const exportPayload = { id: 'release-track--123', members: [] };
    mockDialog.open.mockReturnValue({
      afterClosed: () => of('workbench'),
    });
    mockReleaseTrackApiConnector.exportSnapshotByModified.mockReturnValue(
      of(exportPayload)
    );
    component.id = 'release-track--123';
    component.releaseTrack = {
      name: 'Enterprise Release',
      type: ReleaseTrackType.Standard,
    } as any;

    component.onExportSnapshot({
      snapshot: {
        modified: '2024-05-21T07:00:00.000Z',
        type: ReleaseTrackType.Standard,
        version: null,
      },
      title: 'Draft Snapshot',
      created: new Date('2024-05-21T07:00:00.000Z'),
      modified: '2024-05-21T07:00:00.000Z',
      taggedAt: null,
      isTagged: false,
      stats: [],
      addedCount: 0,
      modifiedCount: 0,
      totalObjects: 0,
    } as any);

    expect(
      mockReleaseTrackApiConnector.exportSnapshotByModified
    ).toHaveBeenCalledWith(
      'release-track--123',
      '2024-05-21T07:00:00.000Z',
      'workbench',
      { include: 'all' }
    );
    expect(mockRestApiConnector.triggerBrowserDownload).toHaveBeenCalledWith(
      exportPayload,
      'enterprise-release-draft-workbench.json'
    );
  });

  it('should copy a concise snapshot summary without requesting an export', () => {
    mockDialog.open.mockReturnValue({
      afterClosed: () => of('copy-summary'),
    });
    component.id = 'release-track--123';
    component.releaseTrack = {
      name: 'Enterprise Release',
      type: ReleaseTrackType.Standard,
    } as any;

    component.onExportSnapshot({
      snapshot: {
        id: 'release-track--123',
        name: 'Enterprise Release',
        modified: '2024-04-15T06:00:00.000Z',
        type: ReleaseTrackType.Standard,
        version: '1.3',
        snapshot_description: 'Published analyst context',
        members_count: 120,
        staged_count: 4,
        candidates_count: 9,
        content_manifest_id: 'release-track-graph-manifest--sealed',
        bundle_id: 'bundle--release',
        content_statistics: {
          primary_count: 120,
          secondary_count: 18,
          relationship_count: 42,
          supporting_count: 3,
          link_target_count: 2,
          total_count: 185,
        },
      },
      title: 'v1.3',
      created: new Date('2024-04-15T06:00:00.000Z'),
      modified: '2024-04-15T06:00:00.000Z',
      taggedAt: new Date('2024-04-15T06:30:00.000Z'),
      isTagged: true,
      isLatest: false,
      stats: [],
      contentStats: [],
      contentTotal: 185,
      addedCount: 0,
      modifiedCount: 0,
      totalObjects: 120,
    } as any);

    const choices = mockDialog.open.mock.calls[0][1].data.choices;
    expect(choices.map((choice: any) => choice.value)).toEqual([
      'bundle-stix-2.0',
      'bundle-stix-2.1',
      'workbench',
      'copy-summary',
    ]);
    expect(choices.map((choice: any) => choice.label)).toEqual([
      'Bundle (STIX 2.0)',
      'Bundle (STIX 2.1)',
      'Workbench',
      'Summary',
    ]);
    expect(
      mockReleaseTrackApiConnector.exportSnapshotByModified
    ).not.toHaveBeenCalled();
    expect(mockClipboard.copy).toHaveBeenCalledOnce();
    expect(JSON.parse(mockClipboard.copy.mock.calls[0][0])).toEqual({
      id: 'release-track--123',
      name: 'Enterprise Release',
      type: 'standard',
      version: '1.3',
      notes: 'Published analyst context',
      modified: '2024-04-15T06:00:00.000Z',
      tagged: true,
      latest: false,
      counts: {
        members: 120,
        staged: 4,
        candidates: 9,
      },
      content: {
        manifest_id: 'release-track-graph-manifest--sealed',
        statistics: {
          primary_count: 120,
          secondary_count: 18,
          relationship_count: 42,
          supporting_count: 3,
          link_target_count: 2,
          total_count: 185,
        },
      },
      bundle_id: 'bundle--release',
    });
    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Snapshot summary copied to the clipboard.',
      null,
      { duration: 3000 }
    );
  });

  it('should report when a snapshot summary cannot be copied', () => {
    mockDialog.open.mockReturnValue({
      afterClosed: () => of('copy-summary'),
    });
    mockClipboard.copy.mockReturnValue(false);
    component.id = 'release-track--123';

    component.onExportSnapshot({
      snapshot: {
        modified: '2024-05-21T07:00:00.000Z',
        type: ReleaseTrackType.Virtual,
        version: null,
        members_count: 8,
        quarantine_count: 2,
      },
      title: 'Draft Snapshot',
      modified: '2024-05-21T07:00:00.000Z',
      isTagged: false,
      isLatest: true,
    } as any);

    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Unable to copy the snapshot summary.',
      null,
      { duration: 5000, panelClass: 'error' }
    );
  });

  it('should load the latest release track with the snapshot model response', () => {
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
      of({ name: 'Enterprise Release' })
    );
    component.id = 'release-track--123';

    component.getReleaseTrack();

    expect(mockReleaseTrackApiConnector.getLatestSnapshot).toHaveBeenCalledWith(
      'release-track--123',
      { format: 'workbench', include: 'all' }
    );
    expect(component.releaseTrack?.name).toBe('Enterprise Release');
  });

  it('should adopt the canonical id when the route carries an alias', () => {
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
      of({ id: 'release-track--123', alias: 'core-team', name: 'Core Team' })
    );
    component.id = 'core-team';

    component.getReleaseTrack();

    expect(mockReleaseTrackApiConnector.getLatestSnapshot).toHaveBeenCalledWith(
      'core-team',
      { format: 'workbench', include: 'all' }
    );
    expect(component.id).toBe('release-track--123');
    expect(component.configForm.get('alias')?.value).toBe('core-team');
    expect(component.aliasUrlPreview).toBe(
      '/dashboard/release-management/core-team'
    );
  });

  it('should save an alias change through metadata before the config', () => {
    vi.spyOn(component, 'getReleaseTrack').mockImplementation(() => undefined);
    vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
      () => undefined
    );
    mockReleaseTrackApiConnector.updateMetadataByLatest.mockReturnValue(of({}));
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = {
      id: 'release-track--123',
      alias: null,
      config: {},
    } as any;
    component.configForm.patchValue({ alias: 'core-team' });
    component.isEditingConfig = true;

    component.onSaveConfig();

    expect(
      mockReleaseTrackApiConnector.updateMetadataByLatest
    ).toHaveBeenCalledWith('release-track--123', { alias: 'core-team' });
    expect(mockReleaseTrackApiConnector.updateConfig).toHaveBeenCalled();
    expect(component.getReleaseTrack).toHaveBeenCalled();
  });

  it('should clear an alias by saving an empty value', () => {
    vi.spyOn(component, 'getReleaseTrack').mockImplementation(() => undefined);
    mockReleaseTrackApiConnector.updateMetadataByLatest.mockReturnValue(of({}));
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = {
      id: 'release-track--123',
      alias: 'core-team',
      config: {},
    } as any;
    component.configForm.patchValue({ alias: '' });
    component.isEditingConfig = true;

    component.onSaveConfig();

    expect(
      mockReleaseTrackApiConnector.updateMetadataByLatest
    ).toHaveBeenCalledWith('release-track--123', { alias: null });
  });

  it('should not save the config while the alias is invalid', () => {
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = { id: 'release-track--123', config: {} } as any;
    component.configForm.patchValue({ alias: 'Bad Alias' });
    component.isEditingConfig = true;

    component.onSaveConfig();

    expect(
      mockReleaseTrackApiConnector.updateMetadataByLatest
    ).not.toHaveBeenCalled();
    expect(mockReleaseTrackApiConnector.updateConfig).not.toHaveBeenCalled();
    expect(component.configForm.get('alias')?.touched).toBe(true);
  });

  it('should leave metadata alone when the alias is unchanged', () => {
    vi.spyOn(component, 'getReleaseTrack').mockImplementation(() => undefined);
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = {
      id: 'release-track--123',
      alias: 'core-team',
      config: {},
    } as any;
    component.configForm.patchValue({ alias: 'core-team' });
    component.isEditingConfig = true;

    component.onSaveConfig();

    expect(
      mockReleaseTrackApiConnector.updateMetadataByLatest
    ).not.toHaveBeenCalled();
    expect(mockReleaseTrackApiConnector.updateConfig).toHaveBeenCalled();
  });

  it('should load release track summary when latest snapshot is unavailable', () => {
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(of(null));
    mockReleaseTrackApiConnector.listReleaseTracks.mockReturnValue(
      of({
        data: [
          {
            track_id: 'release-track--virtual',
            type: ReleaseTrackType.Virtual,
            name: 'Virtual Release',
            composition: {
              component_tracks: [{ track_id: 'release-track--standard' }],
            },
          },
        ],
      })
    );
    component.id = 'release-track--virtual';

    component.getReleaseTrack();

    expect(component.releaseTrack?.name).toBe('Virtual Release');
    expect(component.canCreateDraft).toBe(true);
  });

  it('should expose virtual release track composition and resolution details', () => {
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      composition: {
        component_tracks: [
          {
            track_id: 'release-track--component-one',
            resolution_strategy: 'latest_tagged',
            priority: 0,
            filters: {
              object_types: ['attack-pattern'],
              domains: ['enterprise-attack'],
            },
          },
          {
            track_id: 'release-track--component-two',
            resolution_strategy: 'latest_tagged',
            priority: 1,
          },
        ],
      },
      composition_resolution: {
        component_snapshots: [
          {
            track_id: 'release-track--component-one',
            track_name: 'Resolved Component One',
            resolved_version: '1.0',
            objects_contributed: 8,
            objects_after_filter: 8,
          },
          {
            track_id: 'release-track--component-two',
            track_name: 'Component Two',
            resolved_version: '2.0',
            objects_contributed: 12,
            objects_after_filter: 12,
          },
        ],
        summary: {
          total_objects: 20,
        },
        deduplication: {
          duplicates_found: 2,
          conflicts_resolved: [{ object_ref: 'attack-pattern--one' }],
        },
      },
      members: [
        {
          object_ref: 'x-mitre-collection--enterprise',
          object_modified: '2026-01-01T00:00:00.000Z',
          attack_id: 'NX0001',
          name: 'Enterprise ATT&CK',
        },
      ],
      quarantine: [{ object_ref: 'attack-pattern--quarantined' }],
    } as any;
    (component as any).virtualComponentTrackSummaries = new Map([
      [
        'release-track--component-one',
        {
          trackId: 'release-track--component-one',
          name: 'Component One',
          candidatesCount: 9,
          stagedCount: 3,
          membersCount: 72,
        },
      ],
      [
        'release-track--component-two',
        {
          trackId: 'release-track--component-two',
          name: 'Component Two',
          candidatesCount: 2,
          stagedCount: 1,
          membersCount: 20,
        },
      ],
    ]);

    expect(component.isVirtualReleaseTrack).toBe(true);
    expect(component.virtualComponentTracks).toHaveLength(2);
    expect(component.resolvedComponentSnapshots).toHaveLength(2);
    expect(component.virtualResolvedObjectCount).toBe(20);
    expect(component.virtualDuplicateCount).toBe(2);
    expect(component.virtualConflictCount).toBe(1);
    expect(component.quarantineObjects).toHaveLength(1);
    expect(
      component.getComponentTrackLabel(component.virtualComponentTracks[0])
    ).toBe('Component One');
    expect(
      component.getComponentTrackFilters(component.virtualComponentTracks[0])
    ).toEqual(['attack pattern', 'enterprise']);
    expect(
      component.getVirtualComponentTrackDomains(
        component.virtualComponentTracks[0]
      )
    ).toEqual(['enterprise']);
    expect(component.virtualResolutionRows[0]).toEqual(
      expect.objectContaining({
        trackId: 'release-track--component-one',
        trackName: 'Component One',
        strategy: 'latest_tagged',
        resolvedVersion: '1.0',
        candidatesCount: 9,
        stagedCount: 3,
        membersCount: 72,
      })
    );
    expect(
      component.getVirtualResolvedVersion(component.virtualResolutionRows[0])
    ).toBe('v1.0');
    expect(component.getVirtualTierCount(9)).toBe('9');
    expect(component.getVirtualObjectTitle(component.members[0])).toBe(
      'Enterprise ATT&CK'
    );
    expect(component.getVirtualObjectSubtitle(component.members[0])).toBe(
      'NX0001'
    );
    expect(
      component.getVirtualSourceVersion({ source_snapshot_version: '1.2' })
    ).toBe('v1.2');
    expect(
      component.getVirtualSourceVersion({ source_snapshot_version: 'v2.0' })
    ).toBe('v2.0');
  });

  it('should load component track summaries alongside a virtual track', () => {
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
      of({
        type: ReleaseTrackType.Virtual,
        name: 'Virtual Release',
        composition: {
          component_tracks: [
            {
              track_id: 'release-track--component-one',
              resolution_strategy: 'latest_tagged',
            },
          ],
        },
      })
    );
    mockReleaseTrackApiConnector.listReleaseTracks.mockReturnValue(
      of({
        data: [
          {
            track_id: 'release-track--component-one',
            name: 'Component One',
            summary: {
              candidates_count: 9,
              staged_count: 3,
              members_count: 72,
            },
          },
        ],
      })
    );
    component.id = 'release-track--virtual';

    component.getReleaseTrack();

    expect(mockReleaseTrackApiConnector.listReleaseTracks).toHaveBeenCalled();
    expect(component.virtualResolutionRows[0]).toEqual(
      expect.objectContaining({
        trackName: 'Component One',
        candidatesCount: 9,
        stagedCount: 3,
        membersCount: 72,
      })
    );
  });

  it('should navigate to a component release track page', () => {
    component.onOpenComponentTrack({
      trackId: 'release-track--component-one',
    });

    expect(mockRouter.navigate).toHaveBeenCalledWith([
      '/dashboard/release-management',
      'release-track--component-one',
    ]);
  });

  it('should load snapshot history from summary counts', () => {
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [
            {
              id: 'release-track--123',
              modified: '2024-05-21T07:00:00.000Z',
              version: null,
              type: ReleaseTrackType.Standard,
              name: 'Enterprise',
              added_count: 2,
              modified_count: 1,
              candidates_count: 4,
              staged_count: 3,
              members_count: 20,
            },
            {
              id: 'release-track--456',
              version: '1.3',
              content_manifest_id: 'release-track-graph-manifest--sealed',
              tagged_at: '2024-04-15T06:30:00.000Z',
              modified: '2024-04-15T06:00:00.000Z',
              type: ReleaseTrackType.Virtual,
              name: 'Combined',
              members_count: 5,
              quarantine_count: 1,
              composition_resolution: {
                resolved_at: '2024-04-15T05:55:00.000Z',
                component_snapshots: [
                  {
                    track_id: 'release-track--component-one',
                    track_name: 'Component One At Resolution',
                    track_type: 'standard',
                    resolved_snapshot_id: '2024-04-01T08:15:30.000Z',
                    resolved_version: '2.4',
                    strategy_used: 'latest_tagged',
                    filters_applied: {
                      object_types: ['attack-pattern'],
                      domains: ['enterprise'],
                    },
                    total_objects_in_source: 30,
                    objects_after_filter: 12,
                    objects_contributed: 10,
                  },
                ],
                deduplication: {
                  total_objects_before: 12,
                  total_objects_after: 10,
                  duplicates_found: 2,
                  conflicts_resolved: [],
                },
                summary: {
                  total_objects: 10,
                  quarantined_objects: 1,
                },
              },
              content_statistics: {
                primary_count: 5,
                secondary_count: 8,
                relationship_count: 12,
                supporting_count: 2,
                link_target_count: 1,
                total_count: 28,
              },
            },
          ],
          pagination: { total: 2, limit: 50, offset: 0 },
        })
      )
    );
    component.id = 'release-track--123';

    component.getSnapshotHistory();

    expect(mockReleaseTrackApiConnector.listSnapshots).toHaveBeenCalledWith(
      'release-track--123'
    );
    expect(component.snapshotHistory[0]).toEqual(
      expect.objectContaining({
        title: 'Draft Snapshot',
        addedCount: 2,
        modifiedCount: 1,
        totalObjects: 27,
        isTagged: false,
        contentStats: [],
        contentTotal: 0,
        stats: [
          expect.objectContaining({ label: 'Added', value: '+2' }),
          expect.objectContaining({ label: 'Modified', value: 1 }),
          expect.objectContaining({ label: 'Candidates', value: 4 }),
          expect.objectContaining({ label: 'Staged', value: 3 }),
          expect.objectContaining({ label: 'Members', value: 20 }),
        ],
      })
    );
    expect(component.snapshotHistory[1]).toEqual(
      expect.objectContaining({
        title: 'v1.3',
        addedCount: 0,
        modifiedCount: 0,
        totalObjects: 6,
        taggedAt: new Date('2024-04-15T06:30:00.000Z'),
        isTagged: true,
        hasCompositionResolution: true,
        compositionResolvedAt: new Date('2024-04-15T05:55:00.000Z'),
        compositionResolutionRows: [
          {
            trackId: 'release-track--component-one',
            trackName: 'Component One At Resolution',
            strategy: 'latest_tagged',
            resolvedVersion: '2.4',
            resolvedSnapshotId: '2024-04-01T08:15:30.000Z',
            filters: ['attack pattern', 'enterprise'],
            totalObjectsInSource: 30,
            objectsAfterFilter: 12,
            objectsContributed: 10,
          },
        ],
        contentTotal: 28,
        contentStats: [
          expect.objectContaining({ label: 'Members', value: 5 }),
          expect.objectContaining({ label: 'Relationships', value: 12 }),
          expect.objectContaining({ label: 'Dependencies', value: 3 }),
          expect.objectContaining({ label: 'Legacy secondary', value: 8 }),
        ],
        stats: [
          expect.objectContaining({ label: 'Members', value: 5 }),
          expect.objectContaining({ label: 'Quarantine', value: 1 }),
        ],
      })
    );
    expect(component.historyCounts.tagged).toBe(1);
    expect(component.snapshotHistory.some(item => item.isCurrentDraft)).toBe(
      true
    );
  });

  it('should keep composition provenance scoped to each virtual snapshot', () => {
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      modified: new Date('2024-06-01T00:00:00.000Z'),
      composition_resolution: {
        component_snapshots: [
          {
            track_id: 'release-track--component',
            resolved_version: '9.9',
          },
        ],
      },
    } as any;
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [
            {
              modified: '2024-06-01T00:00:00.000Z',
              version: null,
              type: ReleaseTrackType.Virtual,
              composition_resolution: null,
            },
            {
              modified: '2024-05-01T00:00:00.000Z',
              version: '2.0',
              type: ReleaseTrackType.Virtual,
              composition_resolution: {
                resolved_at: '2024-04-30T23:59:00.000Z',
                component_snapshots: [
                  {
                    track_id: 'release-track--component',
                    track_name: 'Component',
                    track_type: 'standard',
                    resolved_snapshot_id: '2024-04-20T10:00:00.000Z',
                    resolved_version: null,
                    strategy_used: 'latest_draft',
                    total_objects_in_source: 40,
                    objects_after_filter: 40,
                    objects_contributed: 38,
                  },
                ],
              },
            },
            {
              modified: '2024-03-01T00:00:00.000Z',
              version: '1.0',
              type: ReleaseTrackType.Virtual,
              composition_resolution: {
                resolved_at: '2024-02-29T23:59:00.000Z',
                component_snapshots: [
                  {
                    track_id: 'release-track--component',
                    track_name: 'Component',
                    track_type: 'standard',
                    resolved_snapshot_id: '2024-02-15T10:00:00.000Z',
                    resolved_version: '1.3',
                    strategy_used: 'latest_tagged',
                    total_objects_in_source: 30,
                    objects_after_filter: 30,
                    objects_contributed: 30,
                  },
                ],
              },
            },
          ],
        })
      )
    );
    component.id = 'release-track--virtual';
    component.historyFilter = 'all';

    component.getSnapshotHistory();

    expect(component.snapshotHistory[0].hasCompositionResolution).toBe(false);
    expect(component.snapshotHistory[0].compositionResolutionRows).toEqual([]);
    expect(
      component.snapshotHistory[1].compositionResolutionRows[0].resolvedVersion
    ).toBeNull();
    expect(
      component.snapshotHistory[1].compositionResolutionRows[0]
        .resolvedSnapshotId
    ).toBe('2024-04-20T10:00:00.000Z');
    expect(
      component.snapshotHistory[1].compositionResolutionRows[0].strategy
    ).toBe('latest_draft');
    fixture.detectChanges();
    const tabs = fixture.debugElement.query(By.css('app-stix-page-tabs'));
    const view = tabs.properties['detailsTemplate'].createEmbeddedView({});
    try {
      view.detectChanges();
      const root: HTMLElement = view.rootNodes.find(
        (node: Node) => node instanceof HTMLElement
      );
      const provenance = root.querySelector('.snapshot-component-provenance');
      expect(
        provenance?.querySelector('.snapshot-component-version')?.textContent
      ).toContain('Draft');
      expect(provenance?.textContent).toContain('2024-04-20T10:00:00.000Z');
      expect(provenance?.textContent).not.toContain('vnull');
      provenance
        ?.querySelector<HTMLButtonElement>('.snapshot-component-track')
        ?.click();
      expect(mockRouter.navigate).toHaveBeenCalledWith([
        '/dashboard/release-management',
        'release-track--component',
      ]);
    } finally {
      view.destroy();
    }
    expect(
      component.snapshotHistory[2].compositionResolutionRows[0].resolvedVersion
    ).toBe('1.3');
  });

  it.each([
    { resolvedVersion: null, label: /draft preview/i },
    { resolvedVersion: '2.4', label: /v2\.4/ },
  ])(
    'shows preview provenance for source version $resolvedVersion without changing its source link or timestamp',
    ({ resolvedVersion, label }) => {
      component.id = 'release-track--virtual';
      component.releaseTrack = new ReleaseTrackSnapshot({
        type: ReleaseTrackType.Virtual,
      });
      mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
        of(
          historyResponse({
            data: [
              {
                modified: '2024-06-01T00:00:00.000Z',
                version: null,
                type: ReleaseTrackType.Virtual,
                composition_resolution: {
                  component_snapshots: [
                    {
                      track_id: 'release-track--preview-source',
                      track_name: 'Preview source',
                      track_type: 'standard',
                      resolved_snapshot_id: '2024-05-20T10:00:00.000Z',
                      resolved_version: resolvedVersion,
                      strategy_used: 'latest_preview',
                      total_objects_in_source: 42,
                      objects_after_filter: 42,
                      objects_contributed: 42,
                    },
                  ],
                },
              },
            ],
          })
        )
      );
      component.getSnapshotHistory();
      fixture.detectChanges();
      const tabs = fixture.debugElement.query(By.css('app-stix-page-tabs'));
      const view = tabs.properties['detailsTemplate'].createEmbeddedView({});
      try {
        view.detectChanges();
        const root: HTMLElement = view.rootNodes.find(
          (node: Node) => node instanceof HTMLElement
        );
        const provenance = root.querySelector('.snapshot-component-provenance');
        const versionLabel = provenance?.querySelector(
          '.snapshot-component-version'
        )?.textContent;
        expect(versionLabel).toMatch(label);
        if (resolvedVersion) expect(versionLabel).not.toMatch(/draft/i);
        expect(provenance?.textContent).toContain('2024-05-20T10:00:00.000Z');
        provenance
          ?.querySelector<HTMLButtonElement>('.snapshot-component-track')
          ?.click();
        expect(mockRouter.navigate).toHaveBeenCalledWith([
          '/dashboard/release-management',
          'release-track--preview-source',
        ]);
      } finally {
        view.destroy();
      }
    }
  );

  it('should convert the most recent release to draft after typed confirmation', () => {
    const item = {
      snapshot: {
        version: '1.1',
        content_manifest_id: 'release-track-content-manifest--x',
      },
      title: 'v1.1',
      modified: '2026-07-23T13:37:28.000Z',
      isTagged: true,
      isLatestRelease: true,
    } as any;
    mockDialog.open.mockReturnValue({ afterClosed: () => of(true) });
    mockReleaseTrackApiConnector.convertReleaseToDraft.mockReturnValue(
      of(undefined)
    );
    const trackSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
      () => undefined
    );
    component.id = 'release-track--123';

    component.onConvertReleaseToDraft(item);

    expect(mockDialog.open).toHaveBeenCalledWith(
      DeleteDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Convert release 1.1 to draft?',
          stixId: '1.1',
        }),
      })
    );
    expect(
      mockReleaseTrackApiConnector.convertReleaseToDraft
    ).toHaveBeenCalledWith('release-track--123', item.modified, '1.1');
    expect(trackSpy).toHaveBeenCalled();
    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Release 1.1 converted to draft.',
      null,
      { duration: 5000 }
    );
  });

  it('should hide a preserved release-source draft until rollback', () => {
    const sourceModified = '2026-07-23T13:37:27.000Z';
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [
            {
              id: 'release-track--123',
              modified: '2026-07-23T13:37:28.000Z',
              version: '1.0',
              release_source_modified: sourceModified,
            },
            {
              id: 'release-track--123',
              modified: sourceModified,
              version: null,
            },
          ],
        })
      )
    );
    component.id = 'release-track--123';

    component.getSnapshotHistory();

    expect(component.snapshotHistory).toHaveLength(1);
    expect(component.snapshotHistory[0].title).toBe('v1.0');
    expect(component.snapshotHistory.some(item => item.isCurrentDraft)).toBe(
      false
    );
  });

  it('should not offer release conversion to non-administrators or for drafts', () => {
    mockAuthenticationService.canDelete.mockReturnValue(false);
    component.id = 'release-track--123';
    component.onConvertReleaseToDraft({
      snapshot: { version: '1.0' },
      modified: '2026-07-23T13:37:28.000Z',
      isTagged: true,
      isLatestRelease: true,
    } as any);
    mockAuthenticationService.canDelete.mockReturnValue(true);
    component.onConvertReleaseToDraft({
      snapshot: {},
      modified: '2026-07-23T13:37:28.000Z',
      isTagged: false,
    } as any);

    expect(mockDialog.open).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.convertReleaseToDraft
    ).not.toHaveBeenCalled();
  });

  it('deletes the current draft and refreshes the surviving latest snapshot and counters', () => {
    component.id = 'release-track--123';
    const item = {
      snapshot: { version: null },
      modified: '2026-07-23T13:37:28.000Z',
      isTagged: false,
      isCurrentDraft: true,
    } as any;
    mockDialog.open.mockReturnValue({ afterClosed: () => of(true) });
    mockReleaseTrackApiConnector.deleteSnapshotByModified.mockReturnValue(
      of(undefined)
    );
    component.releaseTrack = new ReleaseTrackSnapshot({
      id: component.id,
      type: ReleaseTrackType.Virtual,
      modified: item.modified,
      snapshot_count: 4,
      tagged_release_count: 2,
    });
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
      of(
        new ReleaseTrackSnapshot({
          id: component.id,
          type: ReleaseTrackType.Virtual,
          modified: '2026-07-22T00:00:00.000Z',
          version: '2.0',
          snapshot_count: 3,
          tagged_release_count: 2,
        })
      )
    );
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [{ modified: '2026-07-22T00:00:00.000Z', version: '2.0' }],
          pagination: { total: 3 },
          counts: { tagged: 2, drafts: 1, total: 3 },
        })
      )
    );
    component.onDeleteDraft(item);
    expect(
      mockReleaseTrackApiConnector.deleteSnapshotByModified
    ).toHaveBeenCalledWith(component.id, item.modified);
    expect(
      mockReleaseTrackApiConnector.convertReleaseToDraft
    ).not.toHaveBeenCalled();
    expect(component.releaseTrack.snapshot_count).toBe(3);
    expect(component.historyCounts.tagged).toBe(2);
    expect(component.snapshotHistory.some(item => item.isCurrentDraft)).toBe(
      false
    );
    expect(component.snapshotHistory[0].modified).toBe(
      '2026-07-22T00:00:00.000Z'
    );
  });

  it('should not offer deletion for tagged or historical snapshots', () => {
    component.id = 'release-track--123';
    for (const flags of [
      { isTagged: true, isCurrentDraft: true },
      { isTagged: false, isCurrentDraft: false },
    ]) {
      component.onDeleteDraft({
        snapshot: {},
        modified: '2026-07-23T13:37:28.000Z',
        ...flags,
      } as any);
    }
    expect(mockDialog.open).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.deleteSnapshotByModified
    ).not.toHaveBeenCalled();
  });

  it('should preserve the draft card and explain a dependency rejection', () => {
    component.id = 'release-track--123';
    const item = {
      snapshot: {},
      modified: '2026-07-23T13:37:28.000Z',
      isTagged: false,
      isCurrentDraft: true,
    } as any;
    mockDialog.open.mockReturnValue({ afterClosed: () => of(true) });
    mockReleaseTrackApiConnector.deleteSnapshotByModified.mockReturnValue(
      throwError(() => ({ error: { dependent_snapshots: [{}] } }))
    );
    component.onDeleteDraft(item);
    expect(component.isDeletingDraft(item)).toBe(false);
    expect(mockSnackbar.open).toHaveBeenCalledWith(
      expect.stringContaining('downstream virtual snapshots depend on it'),
      null,
      expect.anything()
    );
  });

  it('should edit notes on a draft snapshot', () => {
    const modified = '2026-07-23T13:37:28.000Z';
    const item = {
      snapshot: {
        snapshot_description: 'Original context',
      },
      title: 'Draft Snapshot',
      modified,
      isTagged: false,
    } as any;
    mockDialog.open.mockReturnValue({
      afterClosed: () => of('Updated analyst context'),
    });
    mockReleaseTrackApiConnector.updateSnapshotDescription.mockReturnValue(
      of({
        modified,
        snapshot_description: 'Updated analyst context',
      })
    );
    component.id = 'release-track--123';
    component.releaseTrack = {
      modified: new Date(modified),
      snapshot_description: 'Original context',
    } as any;

    component.onEditSnapshotDescription(item);

    expect(mockDialog.open).toHaveBeenCalledWith(
      SnapshotDescriptionDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Edit snapshot notes',
          description: 'Original context',
        }),
      })
    );
    expect(
      mockReleaseTrackApiConnector.updateSnapshotDescription
    ).toHaveBeenCalledWith('release-track--123', modified, {
      description: 'Updated analyst context',
    });
    expect(item.modified).toBe(modified);
    expect(item.snapshot.snapshot_description).toBe('Updated analyst context');
    expect(component.releaseTrack?.snapshot_description).toBe(
      'Updated analyst context'
    );
    expect(component.isUpdatingSnapshotDescription(item)).toBe(false);
    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Snapshot notes saved.',
      null,
      { duration: 3000 }
    );
  });

  it('should not open the notes editor for a released snapshot', () => {
    const item = {
      snapshot: {
        content_manifest_id: 'release-track-graph-manifest--sealed',
        snapshot_description: 'Frozen release notes',
      },
      title: 'v1.0',
      modified: '2026-07-23T13:37:28.000Z',
      isTagged: true,
      isLatestRelease: true,
    } as any;
    component.id = 'release-track--123';

    component.onEditSnapshotDescription(item);

    expect(mockDialog.open).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.updateSnapshotDescription
    ).not.toHaveBeenCalled();
  });

  it('should copy a server-provided bundle hash to the clipboard', () => {
    const modified = '2026-07-23T13:37:28.000Z';
    const item = {
      snapshot: {
        content_manifest_id: 'release-track-graph-manifest--sealed',
        bundle_hashes: {
          manifest_id: 'release-track-graph-manifest--sealed',
          stix_2_0: 'a'.repeat(64),
          stix_2_1: 'b'.repeat(64),
        },
      },
      title: 'v1.0',
      modified,
      isTagged: true,
      isLatestRelease: true,
    } as any;

    component.copySnapshotBundleHash(item, '2.1');

    expect(mockClipboard.copy).toHaveBeenCalledWith('b'.repeat(64));
    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'STIX 2.1 bundle SHA-256 copied to the clipboard.',
      null,
      { duration: 3000 }
    );
  });

  it('should use latest snapshot summary counts for the latest history row', () => {
    component.releaseTrack = {
      modified: new Date('2024-05-21T07:00:00.000Z'),
      type: ReleaseTrackType.Standard,
      summary: {
        added_count: 5,
        modified_count: 2,
      },
    } as any;
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse([
          {
            modified: '2024-05-21T07:00:00.000Z',
            version: null,
            type: ReleaseTrackType.Standard,
            is_latest: true,
            candidates_count: 1,
            staged_count: 2,
            members_count: 3,
          },
        ])
      )
    );
    component.id = 'release-track--123';

    component.getSnapshotHistory();

    expect(component.snapshotHistory[0].stats).toEqual([
      expect.objectContaining({ label: 'Added', value: '+5' }),
      expect.objectContaining({ label: 'Modified', value: 2 }),
      expect.objectContaining({ label: 'Candidates', value: 1 }),
      expect.objectContaining({ label: 'Staged', value: 2 }),
      expect.objectContaining({ label: 'Members', value: 3 }),
    ]);
  });

  it('should only mark the latest draft snapshot as current', () => {
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse([
          {
            modified: '2024-05-21T07:00:00.000Z',
            version: null,
            type: ReleaseTrackType.Standard,
          },
          {
            modified: '2024-05-20T07:00:00.000Z',
            version: null,
            type: ReleaseTrackType.Standard,
          },
          {
            modified: '2024-05-19T07:00:00.000Z',
            version: '1.0',
            type: ReleaseTrackType.Standard,
          },
        ])
      )
    );
    component.id = 'release-track--123';

    component.getSnapshotHistory();

    expect(component.snapshotHistory[0]).toEqual(
      expect.objectContaining({
        modified: '2024-05-21T07:00:00.000Z',
        isTagged: false,
        isLatest: true,
        isCurrentDraft: true,
      })
    );
    expect(component.snapshotHistory[1]).toEqual(
      expect.objectContaining({
        modified: '2024-05-20T07:00:00.000Z',
        isTagged: false,
        isLatest: false,
        isCurrentDraft: false,
      })
    );
    expect(component.snapshotHistory[2]).toEqual(
      expect.objectContaining({
        modified: '2024-05-19T07:00:00.000Z',
        isTagged: true,
        isLatest: false,
        isCurrentDraft: false,
      })
    );
    expect(component.snapshotHistory.some(item => item.isCurrentDraft)).toBe(
      true
    );
  });

  it('should mark a tagged current snapshot as latest', () => {
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse([
          {
            modified: '2024-05-21T07:00:00.000Z',
            version: '1.1',
            type: ReleaseTrackType.Standard,
          },
          {
            modified: '2024-05-20T07:00:00.000Z',
            version: null,
            type: ReleaseTrackType.Standard,
          },
        ])
      )
    );
    component.id = 'release-track--123';

    component.getSnapshotHistory();

    expect(component.snapshotHistory[0]).toEqual(
      expect.objectContaining({
        modified: '2024-05-21T07:00:00.000Z',
        isTagged: true,
        isLatest: true,
        isCurrentDraft: false,
      })
    );
    expect(component.snapshotHistory[1]).toEqual(
      expect.objectContaining({
        modified: '2024-05-20T07:00:00.000Z',
        isTagged: false,
        isLatest: false,
        isCurrentDraft: false,
      })
    );
    expect(component.snapshotHistory.some(item => item.isCurrentDraft)).toBe(
      false
    );
  });

  it('refreshes the current draft and clamps an emptied virtual page after creation', () => {
    const draft = new ReleaseTrackSnapshot({
      id: 'release-track--123',
      type: ReleaseTrackType.Virtual,
      name: 'Virtual Release',
      modified: '2024-05-21T07:00:00.000Z',
      snapshot_description: 'Draft analyst context',
      members: [{ object_ref: 'attack-pattern--member' }],
      quarantine: [{ object_ref: 'attack-pattern--quarantined' }],
      composition: {
        component_tracks: [{ track_id: 'release-track--standard' }],
      },
    });
    mockDialog.open.mockReturnValue({
      afterClosed: () => of({ description: 'Draft analyst context' }),
    });
    mockReleaseTrackApiConnector.createVirtualSnapshot.mockReturnValue(
      of(draft)
    );
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(of(draft));
    mockReleaseTrackApiConnector.listSnapshots.mockReturnValue(
      of(
        historyResponse({
          data: [{ ...draft, members_count: 1, quarantine_count: 1 }],
        })
      )
    );
    component.id = draft.id;
    component.releaseTrack = new ReleaseTrackSnapshot({
      ...draft,
      modified: '2024-05-20T07:00:00.000Z',
      version: '1.0',
    });
    component.historyPageIndex = 3;

    component.onDraft();

    expect(
      mockReleaseTrackApiConnector.createVirtualSnapshot
    ).toHaveBeenCalledWith(draft.id, {
      description: 'Draft analyst context',
    });
    expect(component.historyPageIndex).toBe(0);
    expect(component.snapshotHistory[0]).toEqual(
      expect.objectContaining({
        modified: '2024-05-21T07:00:00.000Z',
        isCurrentDraft: true,
        totalObjects: 2,
      })
    );
    expect(component.snapshotHistory[0].stats).toEqual([
      expect.objectContaining({ label: 'Members', value: 1 }),
      expect.objectContaining({ label: 'Quarantine', value: 1 }),
    ]);
  });

  it('should not create a draft snapshot without a release track id', () => {
    component.id = '';
    component.releaseTrack = { type: ReleaseTrackType.Virtual } as any;

    component.onDraft();

    expect(mockDialog.open).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.createVirtualSnapshot
    ).not.toHaveBeenCalled();
  });

  it('should not create a draft snapshot for a standard release track', () => {
    component.id = 'release-track--123';
    component.releaseTrack = { type: ReleaseTrackType.Standard } as any;

    component.onDraft();

    expect(mockDialog.open).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.createVirtualSnapshot
    ).not.toHaveBeenCalled();
  });

  it('should not create a draft snapshot for a virtual track without components', () => {
    component.id = 'release-track--123';
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      composition: {
        component_tracks: [],
      },
    } as any;

    component.onDraft();

    expect(mockDialog.open).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.createVirtualSnapshot
    ).not.toHaveBeenCalled();
  });

  it('should open the all objects table to add candidates', () => {
    mockDialog.open.mockImplementation((_component: any, config: any) => {
      config.data.select.select('attack-pattern--1234');
      return {
        afterClosed: () => of(true),
      };
    });
    mockReleaseTrackApiConnector.addCandidates.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = { id: 'release-track--123' } as any;

    component.onAddCandidate();

    expect(mockRestApiConnector.getAllObjects).not.toHaveBeenCalled();
    expect(mockDialog.open).toHaveBeenCalledWith(
      AddDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Add candidates',
          stixListConfig: expect.objectContaining({
            showUserSearch: true,
            excludeAttackTypes: ['relationship', 'note', 'collection'],
            select: 'many',
          }),
        }),
      })
    );
    expect(mockReleaseTrackApiConnector.addCandidates).toHaveBeenCalledWith(
      'release-track--123',
      ['attack-pattern--1234']
    );
  });

  it('should preview and tag the current draft from its card', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
      () => undefined
    );
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      of({
        type: ReleaseTrackType.Standard,
        version: '1.2',
        before: {
          members_count: 10,
          staged_count: 3,
          candidates_count: 1,
        },
        after: {
          members_count: 13,
          staged_count: 0,
          candidates_count: 1,
        },
        changes: {
          promoted_count: 3,
        },
        conflicts: [],
      })
    );
    mockReleaseTrackApiConnector.retrieveSnapshotByModified.mockReturnValue(
      of({
        id: 'release-track--123',
        name: 'Core Objects',
        version: null,
        members: [],
        staged: [],
        candidates: [
          {
            object_ref: 'attack-pattern--candidate',
            name: 'Canonical Candidate',
            type: 'attack-pattern',
            x_mitre_version: '2.1',
            object_status: 'awaiting-review',
          },
        ],
      })
    );
    mockReleaseTrackApiConnector.releaseSnapshot.mockReturnValue(of({}));
    mockDialog.open.mockReturnValue({
      afterClosed: () =>
        of({ increment: 'minor', description: 'First release context' }),
    });
    component.id = 'release-track--123';

    component.onTagSnapshot({
      modified: '2026-07-30T14:00:00.000Z',
      isTagged: false,
      snapshot: {},
    } as any);

    expect(mockReleaseTrackApiConnector.previewRelease).toHaveBeenCalledWith(
      'release-track--123',
      { format: 'summary', increment: 'minor' },
      '2026-07-30T14:00:00.000Z'
    );
    expect(mockRestApiConnector.getAllObjects).not.toHaveBeenCalled();
    expect(mockDialog.open).toHaveBeenCalledWith(
      ReleasePreviewDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          track: expect.objectContaining({
            id: 'release-track--123',
            candidates: [
              expect.objectContaining({
                name: 'Canonical Candidate',
                attack_type: 'technique',
                x_mitre_version: '2.1',
                object_status: 'awaiting-review',
              }),
            ],
          }),
        }),
      })
    );
    expect(mockReleaseTrackApiConnector.releaseSnapshot).toHaveBeenCalledWith(
      'release-track--123',
      '2026-07-30T14:00:00.000Z',
      { increment: 'minor', description: 'First release context' }
    );
    expect(mockReleaseTrackApiConnector.releaseLatest).not.toHaveBeenCalled();
    expect(refreshSpy).toHaveBeenCalled();
    expect(component.isReleasing).toBe(false);
  });

  it('should tag the selected draft snapshot from history', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
      () => undefined
    );
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      of({
        type: ReleaseTrackType.Standard,
        version: '2.0',
        before: {
          members_count: 10,
          staged_count: 3,
          candidates_count: 1,
        },
        after: {
          members_count: 13,
          staged_count: 0,
          candidates_count: 1,
        },
        changes: {
          promoted_count: 3,
        },
        conflicts: [],
      })
    );
    mockReleaseTrackApiConnector.releaseSnapshot.mockReturnValue(of({}));
    mockReleaseTrackApiConnector.retrieveSnapshotByModified.mockReturnValue(
      of({
        id: 'release-track--123',
        members: [
          {
            object_ref: 'malware--replacement',
            object_modified: '2026-07-01T12:00:00.000Z',
            attack_id: 'S0001',
            name: 'Replacement Example',
            type: 'malware',
            x_mitre_version: '1.0',
          },
        ],
        staged: [
          {
            object_ref: 'malware--replacement',
            object_modified: '2026-07-23T12:00:00.000Z',
            attack_id: 'S0001',
            name: 'Replacement Example',
            type: 'malware',
            x_mitre_version: '1.1',
          },
        ],
        candidates: [],
      })
    );
    mockDialog.open.mockReturnValue({
      afterClosed: () =>
        of({ version: '1.5', description: 'Exact release context' }),
    });
    component.id = 'release-track--123';

    component.onTagSnapshot({
      modified: '2026-07-23T13:37:28.000Z',
      isTagged: false,
      snapshot: {},
    } as any);

    expect(mockReleaseTrackApiConnector.previewRelease).toHaveBeenCalledWith(
      'release-track--123',
      { format: 'summary', increment: 'minor' },
      '2026-07-23T13:37:28.000Z'
    );
    expect(
      mockReleaseTrackApiConnector.retrieveSnapshotByModified
    ).toHaveBeenCalledWith('release-track--123', '2026-07-23T13:37:28.000Z', {
      format: 'workbench',
      include: 'all',
    });
    expect(mockRestApiConnector.getAllObjects).not.toHaveBeenCalled();
    expect(mockDialog.open).toHaveBeenCalledWith(
      ReleasePreviewDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          track: expect.objectContaining({
            members: [
              expect.objectContaining({
                x_mitre_version: '1.0',
                attack_type: 'software',
              }),
            ],
            staged: [
              expect.objectContaining({
                x_mitre_version: '1.1',
                attack_type: 'software',
              }),
            ],
          }),
        }),
      })
    );
    expect(mockReleaseTrackApiConnector.releaseSnapshot).toHaveBeenCalledWith(
      'release-track--123',
      '2026-07-23T13:37:28.000Z',
      { version: '1.5', description: 'Exact release context' }
    );
    expect(mockReleaseTrackApiConnector.releaseLatest).not.toHaveBeenCalled();
    expect(refreshSpy).toHaveBeenCalled();
    expect(component.isReleasing).toBe(false);
  });

  it('should not tag a release when preview returns conflicts', () => {
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      of({
        type: ReleaseTrackType.Standard,
        version: '1.2',
        conflicts: [
          {
            object_ref: 'attack-pattern--123',
            incumbent_version: '2024-01-15T10:00:00Z',
            incoming_version: '2024-02-20T10:00:00Z',
          },
        ],
      })
    );
    mockReleaseTrackApiConnector.retrieveSnapshotByModified.mockReturnValue(
      of({ id: 'release-track--123', members: [], staged: [], candidates: [] })
    );
    mockDialog.open.mockReturnValue({
      afterClosed: () => of(undefined),
    });
    component.id = 'release-track--123';

    component.onTagSnapshot({
      modified: '2026-07-30T14:00:00.000Z',
      isTagged: false,
      snapshot: {},
    } as any);

    expect(mockDialog.open).toHaveBeenCalledWith(
      ReleasePreviewDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          conflicts: expect.arrayContaining([
            expect.objectContaining({
              object_ref: 'attack-pattern--123',
            }),
          ]),
        }),
      })
    );
    expect(mockReleaseTrackApiConnector.releaseSnapshot).not.toHaveBeenCalled();
  });

  it('should not create a snapshot when the preview is cancelled', () => {
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      of({
        version: '1.1',
        conflicts: [],
      })
    );
    mockReleaseTrackApiConnector.retrieveSnapshotByModified.mockReturnValue(
      of({ id: 'release-track--123', members: [], staged: [], candidates: [] })
    );
    mockDialog.open.mockReturnValue({
      afterClosed: () => of(undefined),
    });
    component.id = 'release-track--123';

    component.onTagSnapshot({
      modified: '2026-07-30T14:00:00.000Z',
      isTagged: false,
      snapshot: {},
    } as any);

    expect(mockDialog.open).toHaveBeenCalledWith(
      ReleasePreviewDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          track: expect.objectContaining({
            id: 'release-track--123',
          }),
        }),
      })
    );
    expect(mockReleaseTrackApiConnector.releaseSnapshot).not.toHaveBeenCalled();
  });

  it('should stop releasing when the preview request fails', () => {
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      throwError(() => new Error('preview failed'))
    );
    component.id = 'release-track--123';

    component.onTagSnapshot({
      modified: '2026-07-30T14:00:00.000Z',
      isTagged: false,
      snapshot: {},
    } as any);

    expect(component.isReleasing).toBe(false);
    expect(component.previewingSnapshotModified).toBeNull();
    expect(mockDialog.open).not.toHaveBeenCalled();
  });

  it('should describe in-flight work in the activity bar', () => {
    expect(component.activityMessage).toBeNull();

    component.isCreatingDraft = true;
    expect(component.activityMessage).toContain('Creating the draft snapshot');
    component.isCreatingDraft = false;

    component.isReleasing = true;
    component.previewingSnapshotModified = '2026-07-30T14:00:00.000Z';
    expect(component.activityMessage).toContain(
      'Preparing the release preview'
    );
    component.previewingSnapshotModified = null;
    expect(component.activityMessage).toContain('Tagging the release');
    component.isReleasing = false;

    component.isDeleting = true;
    expect(component.activityMessage).toContain('Deleting the release track');
    component.isDeleting = false;

    component.isSavingConfig = true;
    expect(component.activityMessage).toContain(
      'Saving the track configuration'
    );
    component.isSavingConfig = false;

    expect(component.activityMessage).toBeNull();
  });

  it('should show the activity bar while a draft is being created', () => {
    component.id = 'release-track--123';
    component.releaseTrack = { id: 'release-track--123' } as any;
    component.isCreatingDraft = true;
    fixture.detectChanges();

    const activity = fixture.nativeElement.querySelector('.page-activity');
    expect(activity).toBeTruthy();
    expect(activity.querySelector('mat-progress-bar')).toBeTruthy();
    expect(activity.textContent).toContain('Creating the draft snapshot');
  });

  it('should ignore tagging requests for released snapshots', () => {
    component.id = 'release-track--123';

    component.onTagSnapshot({
      modified: '2026-07-30T14:00:00.000Z',
      isTagged: true,
      snapshot: {},
    } as any);

    expect(mockReleaseTrackApiConnector.previewRelease).not.toHaveBeenCalled();
    expect(mockDialog.open).not.toHaveBeenCalled();
  });

  it('should load release track config into the config form', () => {
    mockReleaseTrackApiConnector.getConfig.mockReturnValue(
      of({
        auto_promote: false,
        candidacy_threshold: 'awaiting-review',
        promotion_conflicts: {
          candidates_to_staged: 'always_reject',
          staged_to_members: 'abort',
        },
        member_sync: {
          strategy: 'track_latest',
          supplant: {
            behavior: 'queue',
            status_policy: 'reset',
          },
        },
      })
    );
    component.id = 'release-track--123';

    component.getConfig();

    expect(mockReleaseTrackApiConnector.getConfig).toHaveBeenCalledWith(
      'release-track--123'
    );
    expect(component.configForm.getRawValue()).toEqual(
      expect.objectContaining({
        autoPromote: false,
        candidacyThreshold: 'awaiting-review',
        memberSyncStrategy: 'track_latest',
        memberSyncSupplantBehavior: 'queue',
        memberSyncSupplantStatusPolicy: 'reset',
        candidatesToStagedConflict: 'always_reject',
        stagedToMembersConflict: 'abort',
      })
    );
    expect(component.configForm.get('candidacyThreshold')?.disabled).toBe(true);
  });

  it('should save release track config and refresh state', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
      () => undefined
    );
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = { config: {} } as any;
    component.configForm.patchValue({
      autoPromote: true,
      candidacyThreshold: 'reviewed',
      memberSyncStrategy: MemberSyncStrategy.Manual,
      memberSyncSupplantBehavior: MemberSyncBehavior.Replace,
      memberSyncSupplantStatusPolicy: MemberSyncPolicy.Preserve,
      candidatesToStagedConflict: ConflictPolicy.PreferLatest,
      stagedToMembersConflict: ConflictPolicy.Abort,
    });
    component.isEditingConfig = true;

    component.onSaveConfig();

    expect(mockReleaseTrackApiConnector.updateConfig).toHaveBeenCalledWith(
      'release-track--123',
      {
        auto_promote: true,
        candidacy_threshold: 'reviewed',
        promotion_conflicts: {
          candidates_to_staged: 'prefer_latest',
          staged_to_members: 'abort',
        },
        publication: {
          collection_id: null,
          created: null,
          created_by_ref: { inherit: true },
          object_marking_refs: { inherit: true },
        },
        member_sync: {
          strategy: 'manual',
          supplant: {
            behavior: 'replace',
            status_policy: 'preserve',
          },
        },
      }
    );
    expect(component.isEditingConfig).toBe(false);
    expect(refreshSpy).toHaveBeenCalled();
  });

  it('should save release track config without a candidacy threshold when auto-promotion is off', () => {
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = { config: {} } as any;
    component.configForm.patchValue({
      autoPromote: false,
      candidacyThreshold: 'reviewed',
      memberSyncStrategy: MemberSyncStrategy.Manual,
      memberSyncSupplantBehavior: MemberSyncBehavior.Replace,
      memberSyncSupplantStatusPolicy: MemberSyncPolicy.Preserve,
      candidatesToStagedConflict: ConflictPolicy.PreferLatest,
      stagedToMembersConflict: ConflictPolicy.Abort,
      includeSecondaryObjects: false,
      secondaryObjectThreshold: 'reviewed',
    });
    component.isEditingConfig = true;

    component.onSaveConfig();

    expect(mockReleaseTrackApiConnector.updateConfig).toHaveBeenCalledWith(
      'release-track--123',
      expect.not.objectContaining({
        candidacy_threshold: expect.anything(),
      })
    );
    expect(
      mockReleaseTrackApiConnector.updateConfig.mock.calls[0][1]
        .candidacy_threshold
    ).toBeUndefined();
  });

  it('should load virtual release track config from composition fields', () => {
    mockReleaseTrackApiConnector.getLatestSnapshot.mockReturnValue(
      of({
        type: ReleaseTrackType.Virtual,
        name: 'Virtual Release',
        composition: {
          component_tracks: [
            {
              track_id: 'release-track--component-one',
              resolution_strategy: 'latest_tagged',
              priority: 0,
            },
          ],
          deduplication: {
            strategy: DeduplicationStrategy.Quarantine,
          },
        },
        snapshot_schedule: {
          mode: SnapshotScheduleMode.Cron,
          cron: '0 0 1 1,7 *',
        },
        config: {},
      })
    );
    component.id = 'release-track--virtual';

    component.getReleaseTrack();

    expect(component.configForm.getRawValue()).toEqual(
      expect.objectContaining({
        virtualDeduplicationStrategy: DeduplicationStrategy.Quarantine,
        virtualSnapshotScheduleMode: SnapshotScheduleMode.Cron,
        virtualSnapshotScheduleCron: '0 0 1 1,7 *',
      })
    );
  });

  it('should save a changed preview strategy while preserving loaded pinned strategies and selectors', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
      () => undefined
    );
    mockReleaseTrackApiConnector.updateComposition.mockReturnValue(of({}));
    mockReleaseTrackApiConnector.updateSchedule.mockReturnValue(
      of({ snapshot_schedule: { mode: SnapshotScheduleMode.Manual } })
    );
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--virtual';
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      composition: {
        component_tracks: [
          {
            track_id: 'release-track--component-one',
            resolution_strategy: 'specific_version',
            version: '1.2',
            priority: 40,
          },
          {
            track_id: 'release-track--draft',
            resolution_strategy: 'latest_preview',
            version: 'stale-selector',
            snapshot: '2024-01-01T00:00:00.000Z',
            priority: 7,
          },
          {
            track_id: 'release-track--pinned',
            resolution_strategy: 'specific_snapshot',
            snapshot: '2024-04-20T10:00:00.000Z',
            priority: 12,
          },
          {
            track_id: 'release-track--version-pinned',
            resolution_strategy: 'specific_version',
            version: '3.2',
            priority: 25,
          },
        ],
        deduplication: {
          strategy: DeduplicationStrategy.PrioritizeLatestObject,
        },
      },
    } as any;
    component.configForm.patchValue({
      virtualDeduplicationStrategy: DeduplicationStrategy.Quarantine,
    });
    component.onEditConfig();
    component.setVirtualComponentTrackResolution(
      component.virtualConfigComponentTracks[0],
      component.ResolutionStrategy.LatestPreview
    );
    component.configForm.patchValue({
      virtualDeduplicationStrategy: DeduplicationStrategy.Quarantine,
    });

    component.onSaveConfig();

    expect(mockReleaseTrackApiConnector.updateComposition).toHaveBeenCalledWith(
      'release-track--virtual',
      {
        component_tracks: [
          {
            track_id: 'release-track--component-one',
            resolution_strategy: 'latest_preview',
            priority: 40,
          },
          {
            track_id: 'release-track--draft',
            resolution_strategy: 'latest_preview',
            priority: 7,
          },
          {
            track_id: 'release-track--pinned',
            resolution_strategy: 'specific_snapshot',
            snapshot: '2024-04-20T10:00:00.000Z',
            priority: 12,
          },
          {
            track_id: 'release-track--version-pinned',
            resolution_strategy: 'specific_version',
            version: '3.2',
            priority: 25,
          },
        ],
        deduplication: {
          strategy: DeduplicationStrategy.Quarantine,
        },
      }
    );
    expect(mockReleaseTrackApiConnector.updateSchedule).toHaveBeenCalledWith(
      'release-track--virtual',
      { mode: SnapshotScheduleMode.Manual }
    );
    expect(mockReleaseTrackApiConnector.updateConfig).not.toHaveBeenCalled();
    expect(component.isEditingConfig).toBe(false);
    expect(refreshSpy).toHaveBeenCalled();
  });

  it('saves a priority-only edit without reordering, and restores priorities on cancel', () => {
    vi.spyOn(component, 'getReleaseTrack').mockImplementation(() => undefined);
    vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
      () => undefined
    );
    mockReleaseTrackApiConnector.updateComposition.mockReturnValue(of({}));
    mockReleaseTrackApiConnector.updateSchedule.mockReturnValue(
      of({ snapshot_schedule: { mode: SnapshotScheduleMode.Manual } })
    );
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--virtual';
    component.releaseTrack = new ReleaseTrackSnapshot({
      type: ReleaseTrackType.Virtual,
      composition: {
        component_tracks: [
          {
            track_id: 'release-track--one',
            resolution_strategy: 'specific_version',
            version: '1.2',
            priority: 40,
            filters: { domains: ['enterprise'] },
          },
          {
            track_id: 'release-track--two',
            resolution_strategy: 'latest_preview',
            priority: 7,
          },
        ],
      },
    });
    component.onEditConfig();
    component.virtualConfigComponentTracks[0].priority = 7;
    expect(component.isVirtualCompositionValid).toBe(false);
    component.onSaveConfig();
    expect(
      mockReleaseTrackApiConnector.updateComposition
    ).not.toHaveBeenCalled();
    component.virtualConfigComponentTracks[0].priority = -1;
    expect(component.isVirtualCompositionValid).toBe(false);
    component.onSaveConfig();
    expect(mockReleaseTrackApiConnector.updateConfig).not.toHaveBeenCalled();

    component.onCancelConfigEdit();
    component.onEditConfig();
    expect(
      component.virtualConfigComponentTracks.map(track => track.priority)
    ).toEqual([40, 7]);
    component.virtualConfigComponentTracks[0].priority = 0;
    expect(component.isVirtualCompositionValid).toBe(true);
    expect(
      component.releaseTrack.composition.component_tracks[0].priority
    ).toBe(40);
    component.onSaveConfig();
    expect(mockReleaseTrackApiConnector.updateComposition).toHaveBeenCalledWith(
      component.id,
      expect.objectContaining({
        component_tracks: [
          {
            track_id: 'release-track--one',
            resolution_strategy: 'specific_version',
            version: '1.2',
            priority: 0,
            filters: { domains: ['enterprise'] },
          },
          {
            track_id: 'release-track--two',
            resolution_strategy: 'latest_preview',
            priority: 7,
          },
        ],
      })
    );
  });

  it.each([
    ['latest_preview', 'LatestPreview'],
    ['latest_tagged', 'LatestTagged'],
  ] as const)(
    'requires explicit replacement of a retired rule with %s before saving',
    (strategy, enumKey) => {
      vi.spyOn(component, 'getReleaseTrack').mockImplementation(
        () => undefined
      );
      vi.spyOn(component, 'getSnapshotHistory').mockImplementation(
        () => undefined
      );
      mockReleaseTrackApiConnector.updateComposition.mockReturnValue(of({}));
      mockReleaseTrackApiConnector.updateSchedule.mockReturnValue(
        of({ snapshot_schedule: { mode: SnapshotScheduleMode.Manual } })
      );
      mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
      component.id = 'release-track--virtual';
      component.releaseTrack = new ReleaseTrackSnapshot({
        type: ReleaseTrackType.Virtual,
        composition: {
          component_tracks: [
            {
              track_id: 'release-track--legacy-source',
              resolution_strategy: 'latest_draft',
              priority: 0,
            },
          ],
        },
      });

      component.onEditConfig();
      expect(
        component.virtualConfigComponentTracks[0].resolution_strategy
      ).toBe('latest_draft');
      expect(component.isVirtualCompositionValid).toBe(false);
      expect(component.canCreateDraft).toBe(false);
      component.onSaveConfig();
      component.onDraft();
      expect(
        mockReleaseTrackApiConnector.updateComposition
      ).not.toHaveBeenCalled();
      expect(mockReleaseTrackApiConnector.updateConfig).not.toHaveBeenCalled();
      expect(mockDialog.open).not.toHaveBeenCalled();

      component.setVirtualComponentTrackResolution(
        component.virtualConfigComponentTracks[0],
        component.ResolutionStrategy[enumKey]
      );
      expect(component.isVirtualCompositionValid).toBe(true);
      expect(component.virtualComponentTracks[0].resolution_strategy).toBe(
        'latest_draft'
      );
      expect(component.canCreateDraft).toBe(false);
      component.onSaveConfig();
      expect(
        mockReleaseTrackApiConnector.updateComposition
      ).toHaveBeenCalledWith(
        'release-track--virtual',
        expect.objectContaining({
          component_tracks: [
            {
              track_id: 'release-track--legacy-source',
              resolution_strategy: strategy,
              priority: 0,
            },
          ],
        })
      );
    }
  );

  it('should suggest hourly from partial text and apply only a selected preset', () => {
    component.configForm.patchValue({
      virtualSnapshotScheduleMode: SnapshotScheduleMode.Cron,
    });
    const previous = component.virtualCronExpression;
    component.configForm.patchValue({ virtualScheduleSearch: 'hou' });
    expect(
      component.filteredSchedulePresets.map(preset => preset.label)
    ).toEqual(['Hourly — at minute 0']);
    expect(component.virtualCronExpression).toBe(previous);
    expect(component.isVirtualScheduleValid).toBe(false);
    component.selectSchedulePreset(component.filteredSchedulePresets[0]);
    expect(component.virtualCronExpression).toBe('0 * * * *');
    expect(component.isVirtualScheduleValid).toBe(true);
    expect(component.virtualCronUsesExistingExpression).toBe(false);
  });

  it('should apply every preset and allow subsequent guided customization', () => {
    for (const preset of component.schedulePresets) {
      component.selectSchedulePreset(preset);
      expect(component.virtualCronExpression).toBe(preset.cron);
      expect(component.virtualCronUsesExistingExpression).toBe(false);
    }
    component.configForm.patchValue({ virtualScheduleSearch: 'EVERY 15' });
    component.selectSchedulePreset(component.filteredSchedulePresets[0]);
    expect(component.virtualCronExpression).toBe('*/15 * * * *');
    component.configForm.patchValue({ virtualCronInterval: 30 });
    expect(component.virtualCronExpression).toBe('*/30 * * * *');
    expect(component.configForm.get('virtualScheduleSearch')?.value).toBeNull();
    component.configForm.patchValue({ virtualScheduleSearch: 'tomorrowish' });
    expect(component.filteredSchedulePresets).toEqual([]);
    component.selectSchedulePreset({ label: 'Invalid', cron: 'bad' });
    expect(component.virtualCronExpression).toBe('*/30 * * * *');
  });

  it('should describe configuration, scheduled, manual, and legacy snapshot causes', () => {
    expect(
      component.getSnapshotCreationCauseLabel(
        SnapshotCreationCause.ConfigurationUpdated
      )
    ).toBe('Configuration updated');
    expect(
      component.getSnapshotCreationCauseLabel(
        SnapshotCreationCause.ScheduledSnapshot
      )
    ).toBe('Scheduled snapshot');
    expect(
      component.getSnapshotCreationCauseLabel(
        SnapshotCreationCause.ManualSnapshot
      )
    ).toBe('Manual snapshot');
    expect(component.getSnapshotCreationCauseLabel()).toBe(
      'Creation cause unavailable'
    );
    expect(
      component.getSnapshotCreationCauseLabel(
        'future_cause' as SnapshotCreationCause
      )
    ).toBe('Creation cause unavailable');
  });

  it('should generate a controlled weekly UTC cron schedule', () => {
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      snapshot_schedule: { mode: SnapshotScheduleMode.Manual },
    } as any;
    component.onEditConfig();
    component.configForm.patchValue({
      virtualSnapshotScheduleMode: SnapshotScheduleMode.Cron,
      virtualCronCadence: 'weekly',
      virtualCronHour: 9,
      virtualCronMinute: 15,
      virtualCronWeekdays: [3, 1],
    });

    expect(component.virtualCronExpression).toBe('15 9 * * 1,3');
    expect(component.isVirtualScheduleValid).toBe(true);
  });

  it('should save every 15 minutes without resubmitting a server-shaped composition', () => {
    mockReleaseTrackApiConnector.updateSchedule.mockReturnValue(
      of({
        snapshot_schedule: {
          mode: SnapshotScheduleMode.Cron,
          cron: '*/15 * * * *',
        },
      })
    );
    mockReleaseTrackApiConnector.updateConfig.mockReturnValue(of({}));
    component.id = 'release-track--virtual';
    component.releaseTrack = {
      id: component.id,
      type: ReleaseTrackType.Virtual,
      snapshot_schedule: { mode: SnapshotScheduleMode.Manual },
      composition: {
        component_tracks: [
          {
            track_id: 'release-track--0ac85c02-e554-41cc-bdf9-8f89a1ce1fd1',
            resolution_strategy: 'latest_tagged',
            priority: 10,
            filters: { domains: ['enterprise-attack'] },
          },
        ],
        deduplication: {
          strategy: DeduplicationStrategy.PrioritizeLatestObject,
        },
      },
    } as any;
    component.onEditConfig();
    component.configForm.patchValue({
      virtualSnapshotScheduleMode: SnapshotScheduleMode.Cron,
    });
    component.selectSchedulePreset(
      component.schedulePresets.find(preset => preset.cron === '*/15 * * * *')!
    );

    component.onSaveConfig();

    expect(
      mockReleaseTrackApiConnector.updateComposition
    ).not.toHaveBeenCalled();
    expect(mockReleaseTrackApiConnector.updateSchedule).toHaveBeenCalledWith(
      component.id,
      { mode: SnapshotScheduleMode.Cron, cron: '*/15 * * * *' }
    );
    expect(mockReleaseTrackApiConnector.updateConfig).not.toHaveBeenCalled();
    expect(
      mockReleaseTrackApiConnector.createVirtualSnapshot
    ).not.toHaveBeenCalled();
  });

  it('should preserve an existing cron expression the guided editor cannot represent', () => {
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      snapshot_schedule: {
        mode: SnapshotScheduleMode.Cron,
        cron: '*/10 8-17 * * 1-5',
      },
    } as any;

    component.onEditConfig();

    expect(component.virtualCronUsesExistingExpression).toBe(true);
    expect(component.virtualCronExpression).toBe('*/10 8-17 * * 1-5');
  });

  it('should add unique future UTC schedule dates and require at least one', () => {
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      snapshot_schedule: { mode: SnapshotScheduleMode.Dates, dates: [] },
    } as any;
    component.onEditConfig();
    component.configForm.patchValue({
      virtualSnapshotScheduleMode: SnapshotScheduleMode.Dates,
      virtualScheduleDateDraft: '2099-07-15',
      virtualScheduleDateHour: 9,
      virtualScheduleDateMinute: 30,
    });

    expect(component.isVirtualScheduleValid).toBe(false);
    component.addVirtualScheduleDate();
    component.configForm.patchValue({ virtualScheduleDateDraft: '2099-07-15' });
    component.addVirtualScheduleDate();

    expect(component.virtualScheduleDates).toEqual([
      '2099-07-15T09:30:00.000Z',
    ]);
    expect(component.isVirtualScheduleValid).toBe(true);
  });

  it('should retain object types when clearing component-track domains', () => {
    const track: any = {
      filters: {
        object_types: ['malware'],
        domains: ['mobile'],
      },
    };

    (component as any).setVirtualComponentTrackDomains(track, []);

    expect(track.filters).toEqual({
      object_types: ['malware'],
    });
  });

  it('preserves component priorities when removing and adding tracks', () => {
    mockReleaseTrackApiConnector.updateComposition.mockReturnValue(of({}));
    component.id = 'release-track--virtual';
    component.releaseTrack = {
      type: ReleaseTrackType.Virtual,
      composition: {
        component_tracks: [
          {
            track_id: 'release-track--component-one',
            resolution_strategy: 'latest_tagged',
            priority: 0,
          },
        ],
      },
    } as any;
    component.virtualComponentTrackOptions = [
      {
        trackId: 'release-track--component-one',
        name: 'Component One',
        description: '',
        latestTaggedVersion: '1.0',
        taggedReleaseCount: 1,
      },
      {
        trackId: 'release-track--component-two',
        name: 'Component Two',
        description: '',
        latestTaggedVersion: null,
        taggedReleaseCount: 0,
      },
    ];
    component.onEditConfig();

    expect(component.filteredVirtualComponentTrackOptions).toEqual([
      expect.objectContaining({
        trackId: 'release-track--component-two',
      }),
    ]);

    component.selectVirtualComponentTrack({
      option: {
        value: component.virtualComponentTrackOptions[1],
      },
    });
    component.setVirtualComponentTrackObjectTypes(
      component.virtualConfigComponentTracks[1],
      ['attack-pattern']
    );
    component.removeVirtualComponentTrack(
      component.virtualConfigComponentTracks[0]
    );
    component.selectVirtualComponentTrack({
      option: { value: component.virtualComponentTrackOptions[0] },
    });

    component.onSaveConfig();

    expect(mockReleaseTrackApiConnector.updateComposition).toHaveBeenCalledWith(
      'release-track--virtual',
      expect.objectContaining({
        component_tracks: [
          {
            track_id: 'release-track--component-two',
            resolution_strategy: 'latest_tagged',
            priority: 1,
            filters: {
              object_types: ['attack-pattern'],
            },
          },
          {
            track_id: 'release-track--component-one',
            resolution_strategy: 'latest_tagged',
            priority: 2,
          },
        ],
      })
    );
  });

  it('should split auto-promotion release tracks into workflow lanes', () => {
    component.releaseTrack = {
      config: { auto_promote: true },
      candidates: [
        {
          object_ref: 'attack-pattern--wip',
        },
        {
          object_ref: 'attack-pattern--candidate',
          object_status: 'awaiting-review',
        },
        {
          object_ref: 'attack-pattern--reviewed-candidate',
          object_status: 'reviewed',
        },
      ],
      staged: [
        {
          object_ref: 'attack-pattern--staged',
          object_status: 'reviewed',
        },
      ],
      members: [
        {
          object_ref: 'attack-pattern--member',
        },
      ],
    } as any;

    const lanes = component.workspaceLanes;

    expect(lanes.map(lane => lane.title)).toEqual([
      'Candidates WIP',
      'Candidates Awaiting Review',
      'Staged',
      'Released Members',
    ]);
    expect(lanes.map(lane => lane.items.map(item => item.object_ref))).toEqual([
      ['attack-pattern--wip'],
      ['attack-pattern--candidate'],
      ['attack-pattern--staged'],
      ['attack-pattern--member'],
    ]);
    expect(component.canReviewAndApprove(lanes[1].items[0], lanes[1])).toBe(
      true
    );
    expect(component.canManuallyPromote(lanes[0])).toBe(false);
    expect(lanes[3].isReleasedMembers).toBe(true);
  });

  it('should keep manual release tracks in candidate and staged lanes', () => {
    component.releaseTrack = {
      config: { auto_promote: false },
      candidates: [
        {
          object_ref: 'attack-pattern--candidate',
          object_status: 'awaiting-review',
        },
      ],
      staged: [
        {
          object_ref: 'attack-pattern--staged',
        },
      ],
      members: [],
    } as any;

    const lanes = component.workspaceLanes;

    expect(lanes.map(lane => lane.title)).toEqual([
      'Candidates',
      'Staged',
      'Released Members',
    ]);
    expect(lanes[0].items.map(item => item.object_ref)).toEqual([
      'attack-pattern--candidate',
    ]);
    expect(component.canManuallyPromote(lanes[0])).toBe(true);
    expect(component.canManuallyDemote(lanes[1])).toBe(true);
    expect(component.canReviewAndApprove(lanes[0].items[0], lanes[0])).toBe(
      true
    );
  });

  it('should hide released members until toggled open', () => {
    expect(component.showReleasedMembers).toBe(false);

    component.toggleReleasedMembers();

    expect(component.showReleasedMembers).toBe(true);
  });

  it('should update the release track description', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    mockReleaseTrackApiConnector.updateMetadataByLatest.mockReturnValue(of({}));
    component.id = 'release-track--123';
    component.releaseTrack = {
      name: 'Enterprise Release',
      description: 'Original description',
    } as any;

    component.onEditDescription();
    component.descriptionDraft = 'Updated description';
    component.onSaveDescription();

    expect(
      mockReleaseTrackApiConnector.updateMetadataByLatest
    ).toHaveBeenCalledWith('release-track--123', {
      description: 'Updated description',
    });
    expect(component.isEditingDescription).toBe(false);
    expect(refreshSpy).toHaveBeenCalled();
  });

  it('should review and approve a single awaiting-review candidate', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    const candidate = {
      object_ref: 'attack-pattern--123',
      object_modified: new Date('2024-04-20T00:00:00.000Z'),
      object_status: 'awaiting-review',
    } as any;
    vi.spyOn(component as any, 'resolveReviewDiffObjects').mockReturnValue(
      of({ current: { type: 'attack-pattern' }, prior: null })
    );
    mockReleaseTrackApiConnector.reviewCandidates.mockReturnValue(of({}));
    mockDialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          approved: [candidate],
          updateRequests: [],
        }),
    });
    component.id = 'release-track--123';

    component.onReviewAndApprove(candidate);

    expect(mockDialog.open).toHaveBeenCalledWith(
      ReleaseReviewDialogComponent,
      expect.objectContaining({
        data: {
          items: [
            expect.objectContaining({
              item: candidate,
            }),
          ],
        },
      })
    );

    expect(mockReleaseTrackApiConnector.reviewCandidates).toHaveBeenCalledWith(
      'release-track--123',
      {
        from: 'awaiting-review',
        to: 'reviewed',
        object_refs: [
          {
            id: 'attack-pattern--123',
            modified: '2024-04-20T00:00:00.000Z',
          },
        ],
      }
    );
    expect(refreshSpy).toHaveBeenCalled();
  });

  it('should attach a note when updates are requested', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    const candidate = {
      object_ref: 'attack-pattern--123',
      object_status: 'awaiting-review',
      name: 'Example technique',
    } as any;
    vi.spyOn(component as any, 'resolveReviewDiffObjects').mockReturnValue(
      of({ current: { type: 'attack-pattern' }, prior: null })
    );
    mockDialog.open.mockReturnValue({
      afterClosed: () =>
        of({
          approved: [],
          updateRequests: [{ item: candidate, note: 'Clarify the procedure.' }],
        }),
    });
    component.id = 'release-track--123';

    component.onReviewAndApprove(candidate);

    expect(mockRestApiConnector.postNote).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Updates requested: Example technique',
        content: 'Clarify the procedure.',
        object_refs: ['attack-pattern--123'],
      })
    );
    expect(refreshSpy).toHaveBeenCalled();
  });

  it('should restrict review actions to team leads and admins', () => {
    mockAuthenticationService.isAuthorized.mockReturnValue(false);
    const lane = {
      type: 'candidate',
      statusFallback: 'awaiting-review',
      items: [{ object_ref: 'attack-pattern--123' }],
    } as any;

    expect(component.canReviewAndApprove(lane.items[0], lane)).toBe(false);
    expect(component.canReviewLane(lane)).toBe(false);
  });

  it('should step through all awaiting-review candidates in bulk review', () => {
    const candidates = [
      {
        object_ref: 'attack-pattern--one',
        object_status: 'awaiting-review',
      },
      {
        object_ref: 'attack-pattern--wip',
        object_status: 'work-in-progress',
      },
      {
        object_ref: 'attack-pattern--two',
        object_status: 'awaiting-review',
      },
    ] as any[];
    vi.spyOn(component as any, 'resolveReviewDiffObjects').mockReturnValue(
      of({ current: { type: 'attack-pattern' }, prior: null })
    );
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.onReviewAll(candidates);

    expect(mockDialog.open).toHaveBeenCalledWith(
      ReleaseReviewDialogComponent,
      expect.objectContaining({
        data: {
          items: [
            expect.objectContaining({ item: candidates[0] }),
            expect.objectContaining({ item: candidates[2] }),
          ],
        },
      })
    );
  });

  it('should confirm before approving all awaiting-review candidates', () => {
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    const candidates = [
      {
        object_ref: 'attack-pattern--one',
        object_status: 'awaiting-review',
      },
      {
        object_ref: 'attack-pattern--wip',
        object_status: 'work-in-progress',
      },
      {
        object_ref: 'attack-pattern--two',
        object_status: 'awaiting-review',
      },
    ] as any[];
    component.id = 'release-track--123';
    mockDialog.open.mockReturnValue({ afterClosed: () => of(true) });
    mockReleaseTrackApiConnector.reviewCandidates.mockReturnValue(of({}));

    component.onApproveAll(candidates);

    expect(mockDialog.open).toHaveBeenCalledWith(
      ConfirmationDialogComponent,
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Approve all awaiting-review objects?',
          yes_label: 'Approve all (2)',
        }),
      })
    );
    expect(mockReleaseTrackApiConnector.reviewCandidates).toHaveBeenCalledWith(
      'release-track--123',
      {
        from: 'awaiting-review',
        to: 'reviewed',
        object_refs: ['attack-pattern--one', 'attack-pattern--two'],
      }
    );
    expect(refreshSpy).toHaveBeenCalled();
  });

  it('should not bulk approve when confirmation is cancelled', () => {
    mockDialog.open.mockReturnValue({ afterClosed: () => of(false) });

    component.onApproveAll([
      {
        object_ref: 'attack-pattern--review',
        object_status: 'awaiting-review',
      },
    ] as any);

    expect(
      mockReleaseTrackApiConnector.reviewCandidates
    ).not.toHaveBeenCalled();
  });

  it('should not open review without permission or awaiting-review objects', () => {
    component.onReviewAll([
      {
        object_ref: 'attack-pattern--wip',
        object_status: 'work-in-progress',
      },
    ] as any);
    expect(mockDialog.open).not.toHaveBeenCalled();

    mockAuthenticationService.isAuthorized.mockReturnValue(false);
    component.onReviewAll([
      {
        object_ref: 'attack-pattern--review',
        object_status: 'awaiting-review',
      },
    ] as any);
    expect(mockDialog.open).not.toHaveBeenCalled();

    component.onApproveAll([
      {
        object_ref: 'attack-pattern--review',
        object_status: 'awaiting-review',
      },
    ] as any);
    expect(mockDialog.open).not.toHaveBeenCalled();
  });

  it('should report when review objects cannot be loaded', () => {
    vi.spyOn(component as any, 'resolveReviewDiffObjects').mockReturnValue(
      of({ current: null, prior: null })
    );

    component.onReviewAll([
      {
        object_ref: 'attack-pattern--missing',
        object_status: 'awaiting-review',
      },
    ] as any);

    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Unable to load the objects awaiting review.',
      undefined,
      { duration: 4000, panelClass: 'error' }
    );
    expect(mockDialog.open).not.toHaveBeenCalled();
  });

  it('should omit review objects that fail to resolve', () => {
    const candidates = [
      {
        object_ref: 'attack-pattern--loaded',
        object_status: 'awaiting-review',
      },
      {
        object_ref: 'attack-pattern--missing',
        object_status: 'awaiting-review',
      },
    ] as any[];
    vi.spyOn(component as any, 'resolveReviewDiffObjects').mockImplementation(
      (item: any) =>
        of({
          current:
            item.object_ref === 'attack-pattern--loaded'
              ? { type: 'attack-pattern' }
              : null,
          prior: null,
        })
    );
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    component.onReviewAll(candidates);

    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Some objects could not be loaded and were omitted from review.',
      undefined,
      { duration: 4000 }
    );
    expect(mockDialog.open).toHaveBeenCalledWith(
      ReleaseReviewDialogComponent,
      expect.objectContaining({
        data: { items: [expect.objectContaining({ item: candidates[0] })] },
      })
    );
  });

  it('should report an error while loading review objects', () => {
    const consoleSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    vi.spyOn(component as any, 'resolveReviewDiffObjects').mockReturnValue(
      throwError(() => new Error('load failed'))
    );

    component.onReviewAll([
      {
        object_ref: 'attack-pattern--error',
        object_status: 'awaiting-review',
      },
    ] as any);

    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Unable to load the objects awaiting review.',
      undefined,
      { duration: 4000, panelClass: 'error' }
    );
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('should resolve review diffs against the released member', () => {
    const candidate = {
      object_ref: 'attack-pattern--123',
      object_modified: '2026-01-02T00:00:00.000Z',
    } as any;
    component.releaseTrack = {
      members: [
        {
          object_ref: 'attack-pattern--123',
          object_modified: '2026-01-01T00:00:00.000Z',
        },
      ],
    } as any;
    const fetchSpy = vi
      .spyOn(component as any, 'fetchObjectVersion')
      .mockImplementation((_id: string, modified: string) =>
        of({ modified } as any)
      );
    let result: any;

    (component as any)
      .resolveReviewDiffObjects(candidate)
      .subscribe((value: any) => (result = value));

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.current.modified).toBe('2026-01-02T00:00:00.000Z');
    expect(result.prior.modified).toBe('2026-01-01T00:00:00.000Z');
  });

  it('should resolve a new review object without a member baseline', () => {
    const candidate = {
      object_ref: 'attack-pattern--new',
      object_modified: '2026-01-02T00:00:00.000Z',
    } as any;
    component.releaseTrack = { members: [] } as any;
    vi.spyOn(component as any, 'fetchObjectVersion').mockReturnValue(
      of({ type: 'attack-pattern' } as any)
    );
    let result: any;

    (component as any)
      .resolveReviewDiffObjects(candidate)
      .subscribe((value: any) => (result = value));

    expect(result.current).toEqual({ type: 'attack-pattern' });
    expect(result.prior).toBeNull();
  });

  it('should refresh and notify when saving review actions fails', () => {
    const consoleSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const refreshSpy = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    mockReleaseTrackApiConnector.reviewCandidates.mockReturnValue(
      throwError(() => new Error('save failed'))
    );
    component.id = 'release-track--123';

    (component as any).applyReviewResult({
      approved: [{ object_ref: 'attack-pattern--123' }],
      updateRequests: [],
    });

    expect(mockSnackbar.open).toHaveBeenCalledWith(
      'Unable to save all review updates.',
      undefined,
      { duration: 5000, panelClass: 'error' }
    );
    expect(refreshSpy).toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('should ignore empty or cancelled review results', () => {
    (component as any).applyReviewResult(undefined);
    component.id = 'release-track--123';
    (component as any).applyReviewResult({
      approved: [],
      updateRequests: [],
    });

    expect(
      mockReleaseTrackApiConnector.reviewCandidates
    ).not.toHaveBeenCalled();
    expect(mockRestApiConnector.postNote).not.toHaveBeenCalled();
  });
  it('retains actual publication evidence on success independently of earlier preview/review reports', () => {
    component.id = 'release-track--actual';
    const actual = {
      reportId: 'actual-publication',
      policyRevision: 2,
      state: 'completed',
    };
    const review = { reportId: 'earlier-review' };
    component.exemptionReports = [review];
    component.publicationReport = { reportId: 'earlier-publication' };
    mockReleaseTrackApiConnector.releaseSnapshot.mockReturnValue(
      of({ exemptionReport: actual })
    );
    const refresh = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    const previewCount =
      mockReleaseTrackApiConnector.previewRelease.mock.calls.length;
    (component as any).releaseSnapshot(
      { increment: 'minor' },
      { modified: '2026-10-08T01:00:00.000Z' }
    );
    expect(component.publicationReport).toBe(actual);
    expect(component.exemptionReports).toEqual([review]);
    expect(component.isReleasing).toBe(false);
    expect(refresh).toHaveBeenCalledOnce();
    expect(mockReleaseTrackApiConnector.previewRelease.mock.calls.length).toBe(
      previewCount
    );
  });
  it('retains actual partial publication evidence while preserving committed-repair handling', () => {
    component.id = 'release-track--actual';
    const actual = {
      reportId: 'failed-publication',
      policyRevision: 3,
      state: 'partial',
    };
    component.publicationReport = { reportId: 'earlier-publication' };
    mockReleaseTrackApiConnector.releaseSnapshot.mockReturnValue(
      throwError(() => ({
        status: 500,
        error: {
          release_committed: true,
          operation_id: 'repair-op',
          exemptionReport: actual,
        },
      }))
    );
    const refresh = vi
      .spyOn(component, 'getReleaseTrack')
      .mockImplementation(() => undefined);
    (component as any).releaseSnapshot(
      { increment: 'minor' },
      { modified: '2026-10-08T01:00:00.000Z' }
    );
    expect(component.publicationReport).toBe(actual);
    expect(component.isReleasing).toBe(false);
    expect(component.cleanupMessage).toContain('Do not tag again');
    expect(refresh).toHaveBeenCalledOnce();
    expect(mockReleaseTrackApiConnector.releaseSnapshot).toHaveBeenCalledOnce();
  });
  it('retains failed preview evidence on the page and clears it for the next preview', () => {
    const partial = { reportId: 'failed-preview', state: 'partial' };
    component.id = 'release-track--123';
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(
      throwError(() => ({
        status: 400,
        error: { message: 'ADM failed', exemptionReport: partial },
      }))
    );
    const item = {
      modified: '2026-07-30T14:00:00.000Z',
      isTagged: false,
      snapshot: {},
    } as any;
    component.onTagSnapshot(item);
    expect(component.previewReport).toBe(partial);
    expect(mockDialog.open).not.toHaveBeenCalled();
    fixture.detectChanges();
    const details = fixture.debugElement.queryAll(
      By.css('app-adm-validation-details')
    );
    expect(
      details.some(element => element.properties['report'] === partial)
    ).toBe(true);
    mockReleaseTrackApiConnector.previewRelease.mockReturnValue(new Subject());
    component.onTagSnapshot(item);
    expect(component.previewReport).toBeUndefined();
  });

  it.each(['approval-first', 'note-first'])(
    'retains approval evidence when a note fails (%s)',
    order => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      vi.spyOn(component, 'getReleaseTrack').mockImplementation(
        () => undefined
      );
      component.id = 'release-track--123';
      const approval = new Subject<any>();
      const note = new Subject<any>();
      const completed = { reportId: 'committed-approval' };
      const partial = { reportId: 'failed-note' };
      mockReleaseTrackApiConnector.reviewCandidates.mockReturnValue(approval);
      mockRestApiConnector.postNote.mockReturnValue(note);
      (component as any).applyReviewResult({
        approved: [{ object_ref: 'attack-pattern--123' }],
        updateRequests: [
          {
            item: { object_ref: 'attack-pattern--other', name: 'Other' },
            note: 'Please update',
          },
        ],
      });
      const finishApproval = () => {
        approval.next({ exemptionReport: completed });
        approval.complete();
      };
      if (order === 'approval-first') {
        finishApproval();
        note.error({ error: { exemptionReport: partial } });
        expect(component.exemptionReports).toEqual([completed, partial]);
      } else {
        note.error({ error: { exemptionReport: partial } });
        expect(component.boardMutations).toBe(1);
        finishApproval();
        expect(component.exemptionReports).toEqual([partial, completed]);
      }
      expect(component.boardMutations).toBe(0);
    }
  );
});
