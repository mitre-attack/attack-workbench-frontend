import { objectLocation } from 'src/app/views/stix/object-history-location';
import {
  Component,
  Input,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import {
  forkJoin,
  Subscription,
  of,
  catchError,
  from,
  mergeMap,
  switchMap,
  toArray,
  map,
  Observable,
} from 'rxjs';
import { StixTypeToClass } from 'src/app/utils/class-mappings';
import { Software } from 'src/app/classes/stix/software';
import { Collection } from 'src/app/classes/stix/collection';
import { Relationship } from 'src/app/classes/stix/relationship';
import { StixObject } from 'src/app/classes/stix/stix-object';
import { VersionNumber } from 'src/app/classes/version-number';
import { RestApiConnectorService } from 'src/app/services/connectors/rest-api/rest-api-connector.service';
import { EditorService } from 'src/app/services/editor/editor.service';
import { StixDialogComponent } from 'src/app/views/stix/stix-dialog/stix-dialog.component';

import {
  LibraryHistoryService,
  SnapshotOccurrence,
  TrackEntry,
} from 'src/app/services/connectors/rest-api/library-history.service';
import { AuthenticationService } from 'src/app/services/connectors/authentication/authentication.service';
import { Role } from 'src/app/classes/authn/role';

interface HistoryEvent {
  change_types: {
    versionChanged: boolean; // did the version number change? corresponds to prior_version
    stateChanged: boolean; // did the workflow state change?
    objectCreated: boolean; // was the object created?
    objectImported: boolean; // was the object imported for the first time,
    release: boolean; //for collections, was this a release?
  };
  icon: string; // icon representing the change
  name: string; //name of the object being changed
  description: string; // description of what happened in the event
  sdo: StixObject; // StixObject version corresponding to the event (post-change)
  prior_sdo: StixObject; // StixObject version corresponding to the event (pre-change)
  prior_version?: VersionNumber; // if specified, the version number changed; this field is the prior version number
  prior_state?: string; // if specified, the workflow state changed; this field is the prior workflow state
}

@Component({
  selector: 'app-history-timeline',
  templateUrl: './history-timeline.component.html',
  styleUrls: ['./history-timeline.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: false,
})
export class HistoryTimelineComponent implements OnInit, OnDestroy {
  @Input() revisionLayout = false;
  tracks = new Map<string, TrackEntry>();
  @Input() selectedModified?: string;
  @Input() selectedEdit?: number;
  @Input() knownProtectedRevision?: string;
  public historyEvents: HistoryEvent[];
  public loading = false;
  public hoveredHistoryEvent: HistoryEvent = null;
  public showObjectHistory = true;
  public showRelationshipHistory = true;
  public occurrences: SnapshotOccurrence[] = [];
  public warning = '';
  public objectRef = '';
  private request?: Subscription;
  get canOpenTrack() {
    return this.auth.isAuthorized([Role.TEAM_LEAD, Role.ADMIN]);
  }
  public onEditStopSubscription: Subscription;

  constructor(
    private router: Router,
    private library: LibraryHistoryService,
    private auth: AuthenticationService,
    private apiService: RestApiConnectorService,
    private dialog: MatDialog,
    private editorService: EditorService
  ) {
    this.onEditStopSubscription = this.editorService.onEditingStopped.subscribe(
      {
        next: () => {
          this.loadHistory();
        },
      }
    );
  }

  ngOnInit(): void {
    this.loadHistory();
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.onEditStopSubscription.unsubscribe();
  }

  private buildObjectHistory(objectVersions: StixObject[]): void {
    // ensure that the stix objects are sorted in ascending order of date
    objectVersions = objectVersions.sort(
      (a, b) =>
        a.modified.getTime() - b.modified.getTime() ||
        (a.workspace?.edit_number ?? 0) - (b.workspace?.edit_number ?? 0)
    );

    let previousSdo = null;
    let previousVersion = null;
    let previousState = null;
    for (const objectVersion of objectVersions) {
      const versionChanged =
        previousVersion &&
        objectVersion.version.compareTo(previousVersion) != 0;
      const stateChanged =
        previousState && objectVersion.workflow?.state
          ? objectVersion.workflow.state != previousState
          : false;
      const objectCreated =
        (!previousSdo ||
          previousSdo.modified.getTime() !==
            objectVersion.modified.getTime()) &&
        objectVersion.created.getTime() == objectVersion.modified.getTime() &&
        !(objectVersion.workspace?.edit_number > 1);
      const release =
        objectVersion.attackType == 'collection' &&
        (objectVersion as Collection).release;
      const objectImported = !objectCreated && !previousVersion;

      // set up icon and tooltip
      const [description, icon] = this.getStixObjectEventDescription(
        objectCreated,
        objectImported,
        objectVersion['name']
      );

      // add historyEvent
      this.historyEvents.push({
        change_types: {
          versionChanged: versionChanged,
          stateChanged: stateChanged,
          objectImported: objectImported,
          objectCreated: objectCreated,
          release: release,
        },
        icon: icon,
        name: objectVersion['name'],
        description: versionChanged
          ? `Object version changed: ${previousVersion} → ${objectVersion.version}`
          : stateChanged
            ? `Workflow changed: ${previousState} → ${objectVersion.workflow.state}`
            : previousSdo &&
                previousSdo.description !== objectVersion.description
              ? 'Description edited'
              : description,
        sdo: objectVersion,
        prior_sdo: previousSdo ?? null,
        prior_version: versionChanged ? previousVersion : null,
        prior_state: stateChanged ? previousState : 'unset',
      });
      previousSdo = objectVersion;
      previousVersion = objectVersion.version;
      previousState = objectVersion.workflow
        ? objectVersion.workflow.state
        : 'unset';
    }
  }

  private buildRelationshipHistory(relationships: Relationship[]): void {
    // ensure that the stix objects are sorted in ascending order of date
    relationships = relationships.sort(
      (a, b) => (a.modified as any) - (b.modified as any)
    );

    // group relationships by ID
    const stixIDtoRelVersions = this.groupObjectsById(relationships);

    for (const relationshipID in stixIDtoRelVersions) {
      let previousSdo = null;
      for (const relationshipVersion of stixIDtoRelVersions[relationshipID]) {
        const objectCreated =
          relationshipVersion.created.getTime() ==
          relationshipVersion.modified.getTime();
        const objectImported = !objectCreated && !previousSdo;
        const relationshipName = `${relationshipVersion.source_name} ${relationshipVersion.relationship_type} ${relationshipVersion.target_name}`;

        // set up icon and tooltip
        const [, icon] = this.getStixObjectEventDescription(
          objectCreated,
          objectImported,
          relationshipName
        );

        this.historyEvents.push({
          change_types: {
            versionChanged: false,
            stateChanged: false,
            objectImported: objectImported,
            objectCreated: objectCreated,
            release: false,
          },
          icon: icon,
          name: relationshipName,
          description: `${objectCreated ? 'Relationship added' : objectImported ? 'Relationship imported' : 'Relationship edited'}: ${relationshipName}`,
          sdo: relationshipVersion,
          prior_sdo: previousSdo,
        });
        previousSdo = relationshipVersion;
      }
    }
  }

  private getStixObjectEventDescription(
    objectCreated: boolean,
    objectImported: boolean,
    name: string
  ): string[] {
    let description = '';
    let icon;
    if (objectCreated) {
      description = `${name} was created`;
      icon = 'add';
    } else if (objectImported) {
      description = `Earliest imported version of ${name}`;
      icon = 'cloud_download';
    } else {
      description = `${name} was edited`;
      icon = 'edit';
    }
    return [description, icon];
  }

  private groupObjectsById(objectVersions: StixObject[]): any {
    const stixIDtoVersions = {};
    for (const version of objectVersions) {
      if (version.stixID in stixIDtoVersions)
        stixIDtoVersions[version.stixID].push(version);
      else stixIDtoVersions[version.stixID] = [version];
    }
    return stixIDtoVersions;
  }

  /**
   * transform the object versions into HistoryEvent objects
   */
  private parseHistory(
    objectVersions: StixObject[],
    relationships: Relationship[]
  ): void {
    // clear previously parsed historyEvents
    this.historyEvents = [];

    // build historyEvents
    this.buildObjectHistory(objectVersions);
    this.buildRelationshipHistory(relationships);

    // sort historyEvents
    this.historyEvents.sort(
      (a, b) =>
        b.sdo.modified.getTime() - a.sdo.modified.getTime() ||
        (b.sdo.workspace?.edit_number ?? 0) -
          (a.sdo.workspace?.edit_number ?? 0)
    );
  }

  public preview(sdo: StixObject, prior_sdo: StixObject) {
    this.dialog.open(StixDialogComponent, {
      data: {
        object: [sdo, prior_sdo],
        relationshipAddedAfter: prior_sdo?.modified ?? new Date(0),
        relationshipCreatedBefore: sdo.modified,
        mode: 'diff',
        editable: false,
        sidebarControl: 'disable',
      },
      maxHeight: '75vh',
      autoFocus: false, // prevents auto focus on toolbar buttons
    });
  }

  public loadHistory() {
    this.loading = true;
    const { type: objectType, id: objectStixID } = objectLocation(
      this.router.url
    );
    // set up subscribers to get object versions
    let objects$: Observable<StixObject[]>;
    if (objectType == 'software')
      objects$ = this.apiService.getSoftware(objectStixID, null, 'all');
    else if (objectType == 'group')
      objects$ = this.apiService.getGroup(objectStixID, null, 'all');
    else if (objectType == 'matrix')
      objects$ = this.apiService.getMatrix(objectStixID, null, 'all');
    else if (objectType == 'mitigation')
      objects$ = this.apiService.getMitigation(objectStixID, null, 'all');
    else if (objectType == 'tactic')
      objects$ = this.apiService.getTactic(objectStixID, null, 'all');
    else if (objectType == 'campaign')
      objects$ = this.apiService.getCampaign(objectStixID, null, 'all');
    else if (objectType == 'technique')
      objects$ = this.apiService.getTechnique(objectStixID, null, 'all');
    else if (objectType == 'collection')
      objects$ = this.apiService.getCollection(objectStixID, null, 'all');
    else if (objectType == 'data-source')
      objects$ = this.apiService.getDataSource(objectStixID, null, 'all');
    else if (objectType == 'data-component')
      objects$ = this.apiService.getDataComponent(objectStixID, null, 'all');
    else if (objectType == 'asset')
      objects$ = this.apiService.getAsset(objectStixID, null, 'all');
    else if (objectType == 'analytic')
      objects$ = this.apiService.getAnalytic(objectStixID, null, 'all');
    else if (objectType == 'detection-strategy')
      objects$ = this.apiService.getDetectionStrategy(
        objectStixID,
        null,
        'all'
      );
    else if (objectType === 'relationship')
      objects$ = this.apiService.getRelationship(objectStixID, null, 'all');

    // set up subscribers to get relationships and collections
    const relationships$ = this.apiService.getRelatedTo({
      sourceOrTargetRef: objectStixID,
      versions: 'all',
      includeDeprecated: true,
    });
    this.request?.unsubscribe();
    this.objectRef = objectStixID;
    this.warning = '';
    this.request = forkJoin({
      objectVersions: this.revisionLayout
        ? objects$
        : objects$.pipe(
            switchMap(heads =>
              from(heads).pipe(
                mergeMap(
                  head =>
                    head.workspace?.edit_number
                      ? this.library
                          .revisionEdits(
                            head.stixID,
                            head.modified.toISOString()
                          )
                          .pipe(
                            map(docs =>
                              docs.map(doc =>
                                doc.stix.type === 'tool' ||
                                doc.stix.type === 'malware'
                                  ? new Software(doc.stix.type, doc)
                                  : new StixTypeToClass[doc.stix.type](doc)
                              )
                            )
                          )
                      : of([head]),
                  4
                ),
                toArray(),
                map(groups => ([] as StixObject[]).concat(...groups))
              )
            )
          ),
      relationships: this.revisionLayout ? of({ data: [] }) : relationships$,
      tracks: this.revisionLayout
        ? this.library
            .trackDirectory()
            .pipe(catchError(() => of(new Map<string, TrackEntry>())))
        : of(new Map<string, TrackEntry>()),
      releases: !this.revisionLayout
        ? of([])
        : this.library.occurrences(objectStixID).pipe(
            catchError(() => {
              this.warning = 'Release annotations unavailable.';
              return of([]);
            })
          ),
    }).subscribe({
      next: result => {
        this.occurrences = result.releases;
        this.tracks = result.tracks;
        this.parseHistory(
          result.objectVersions as StixObject[],
          result.relationships.data as Relationship[]
        );
        this.loading = false;
      },
      error: () => {
        this.historyEvents = [];
        this.warning = 'History could not be loaded.';
        this.loading = false;
      },
    });
  }
}
