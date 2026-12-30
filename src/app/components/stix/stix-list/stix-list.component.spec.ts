import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { NEVER, of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';

import { StixListComponent, StixListConfig } from './stix-list.component';
import { ExternalReference } from 'src/app/classes/external-references';
import { Relationship } from 'src/app/classes/stix/relationship';
import { PropertyDiffComponent } from '../../property-diff/property-diff.component';
import { DescriptivePropertyComponent } from '../descriptive-property/descriptive-property.component';
import { DescriptiveDiffComponent } from '../descriptive-property/descriptive-diff/descriptive-diff.component';
import { ExternalReferencesPropertyComponent } from '../external-references-property/external-references-property.component';
import { ExternalReferencesDiffComponent } from '../external-references-property/external-references-diff/external-references-diff.component';
import { EditorService } from 'src/app/services/editor/editor.service';
import { RelationshipViewComponent } from 'src/app/views/stix/relationship-view/relationship-view.component';
import { StixDialogComponent } from 'src/app/views/stix/stix-dialog/stix-dialog.component';
import { StixViewConfig } from 'src/app/views/stix/stix-view-page';
import { RestApiConnectorService } from 'src/app/services/connectors/rest-api/rest-api-connector.service';
import { AuthenticationService } from 'src/app/services/connectors/authentication/authentication.service';

describe('StixListComponent', () => {
  let component: StixListComponent;
  let fixture: ComponentFixture<StixListComponent>;

  const defaultConfig: StixListConfig = {
    type: 'technique',
  };

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      declarations: [
        StixListComponent,
        RelationshipViewComponent,
        DescriptivePropertyComponent,
        DescriptiveDiffComponent,
        ExternalReferencesPropertyComponent,
        ExternalReferencesDiffComponent,
        PropertyDiffComponent,
      ],
      imports: [NoopAnimationsModule],
      providers: [
        {
          provide: EditorService,
          useValue: { stixId: 'attack-pattern--test' },
        },
        {
          provide: RestApiConnectorService,
          useValue: {
            getRelationship: vi.fn(),
            getAllAllowedValues: vi.fn(() => of([])),
            getAllObjects: vi.fn(() =>
              of({ data: [], pagination: { total: 0, limit: 0, offset: 0 } })
            ),
            getAllTechniques: vi.fn(() =>
              of({ data: [], pagination: { total: 0, limit: 0, offset: 0 } })
            ),
          },
        },
        {
          provide: AuthenticationService,
          useValue: {
            canEdit: vi.fn(() => true),
          },
        },
        {
          provide: MatDialog,
          useValue: {
            open: vi.fn(() => ({ afterClosed: () => NEVER })),
          },
        },
        {
          provide: Router,
          useValue: {
            navigate: vi.fn(),
          },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(StixListComponent);
    component = fixture.componentInstance;
    component.config = { ...defaultConfig };
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should order all objects columns as ID, Name, Type, Domain, Modified', () => {
    component.config = { columnsPreset: 'all-objects' };
    component.tableColumns = [];
    component.tableColumns_settings = new Map<string, any>();

    (component as any).buildTable();

    expect(component.tableColumns).toEqual([
      'attackID',
      'name',
      'attackType',
      'domains',
      'modified',
    ]);
  });

  it('should not show the workflow status column for STIX object lists', () => {
    const types: StixListConfig['type'][] = [
      'asset',
      'campaign',
      'data-component',
      'data-source',
      'detection-strategy',
      'group',
      'matrix',
      'mitigation',
      'software',
      'tactic',
      'technique',
    ];

    types.forEach(type => {
      component.config = { type };
      component.tableColumns = [];
      component.tableColumns_settings = new Map<string, any>();

      (component as any).buildTable();

      expect(component.tableColumns).not.toContain('workflow');
      expect(component.tableColumns).toContain('state');
    });
  });
  it('should ignore objects without domains when filtering local objects by domain', () => {
    const domainlessObject = {
      stixID: 'campaign--1',
      name: 'Operation Triangulation',
    };
    const domainObject = {
      stixID: 'attack-pattern--1',
      name: 'Technique',
      domains: ['enterprise-attack'],
    };

    const result = (component as any).filterLocalObjects(
      [domainlessObject, domainObject],
      {
        deprecated: false,
        revoked: false,
        state: undefined,
        platforms: [],
        domains: ['enterprise-attack'],
        exclusiveDeprecated: false,
        exclusiveRevoked: false,
      }
    );

    expect(result).toEqual([domainObject]);
  });

  it('identifies an existing relationship modified after the candidate baseline', () => {
    component.config = {
      type: 'relationship',
      relationshipAddedAfter: '2026-07-02T00:00:00.000Z',
    } as any;

    expect(
      (component as any).isChangedRelationship({
        created: new Date('2026-07-01T00:00:00.000Z'),
        modified: new Date('2026-07-03T00:00:00.000Z'),
      })
    ).toBe(true);
    expect(
      (component as any).isChangedRelationship({
        created: new Date('2026-07-03T00:00:00.000Z'),
        modified: new Date('2026-07-03T00:00:00.000Z'),
      })
    ).toBe(false);
  });

  describe('relationship row comparisons', () => {
    let api: RestApiConnectorService;

    beforeEach(() => {
      api = TestBed.inject(RestApiConnectorService);
      component.config = {
        type: 'relationship',
        clickBehavior: 'dialog',
        relationshipAddedAfter: '2026-07-02T00:00:00Z',
      };
    });

    function selectRow(row: Relationship): StixViewConfig {
      component.rowClick(row);
      const [dialog, options] = vi.mocked(component.dialog.open).mock.calls[0];
      expect(dialog).toBe(StixDialogComponent);
      return options.data as StixViewConfig;
    }

    function renderComparison(config: StixViewConfig): HTMLElement {
      const view = TestBed.createComponent(RelationshipViewComponent);
      view.componentInstance.config = config;
      view.detectChanges();
      return view.nativeElement;
    }

    function revision(
      day: number,
      reference: ExternalReference,
      relationship_type = 'uses'
    ) {
      return new Relationship({
        stix: {
          id: 'relationship--example',
          type: 'relationship',
          relationship_type,
          created: '2026-07-01T00:00:00Z',
          modified: `2026-07-0${day}T00:00:00Z`,
          description: `See (Citation: ${reference.source_name})`,
          external_references: [reference],
        },
      });
    }

    it.each([
      ['uses', 'Report title'],
      ['mitigates', ''],
    ])(
      'shows the citation URL change between the selected %s revisions',
      (type, description) => {
        const report = (day: number, path: string) =>
          revision(
            day,
            {
              source_name: 'Report',
              description,
              url: `https://example.org/${path}`,
            },
            type
          );
        const previous = report(2, 'old');
        const current = report(3, 'new');
        const latest = report(4, 'later');
        component.config.relationshipCreatedBefore = current.modified;
        vi.mocked(api.getRelationship).mockReturnValue(
          of([latest, report(1, 'first'), previous, current])
        );

        const config = selectRow(latest);

        expect(api.getRelationship).toHaveBeenCalledWith(
          latest.stixID,
          undefined,
          'all'
        );
        expect(config).toMatchObject({
          mode: 'diff',
          editable: false,
          object: [current, previous],
        });
        const reference = renderComparison(config).querySelector(
          'app-external-references-diff li'
        );
        expect(reference.textContent).toContain('Report');
        expect(reference.querySelector('a del').textContent).toBe('old');
        expect(reference.querySelector('a ins').textContent).toBe('new');
      }
    );

    it('marks removed and added citations and their references', () => {
      const current = revision(3, {
        source_name: 'New',
        description: 'New report',
      });
      const prior = revision(1, {
        source_name: 'Old',
        description: 'Old report',
      });
      vi.mocked(api.getRelationship).mockReturnValue(of([current, prior]));

      const view = renderComparison(selectRow(current));
      expect(view.querySelector('app-descriptive-diff del').textContent).toBe(
        'Old'
      );
      expect(view.querySelector('app-descriptive-diff ins').textContent).toBe(
        'New'
      );
      expect(
        Array.from(view.querySelectorAll('li del'), el => el.textContent)
      ).toEqual(['Old', 'Old report']);
      expect(
        Array.from(view.querySelectorAll('li ins'), el => el.textContent)
      ).toEqual(['New', 'New report']);
    });

    it('shows new relationships as additions without fetching history', () => {
      const row = new Relationship();
      row.created = row.modified = new Date('2026-07-03T00:00:00Z');
      expect(selectRow(row)).toMatchObject({
        mode: 'diff',
        object: [row, undefined],
      });
      expect(api.getRelationship).not.toHaveBeenCalled();
    });

    it('keeps the normal dialog for unchanged relationships', () => {
      const row = new Relationship();
      row.created = row.modified = new Date('2026-07-01T00:00:00Z');
      expect(selectRow(row).object).toBe(row);
      expect(api.getRelationship).not.toHaveBeenCalled();
    });
  });
});
