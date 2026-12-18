import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subscription } from 'rxjs';
import { SidebarService } from 'src/app/services/sidebar/sidebar.service';
import { editTrackPlacements, placementMarker } from './edit-track-placements';
import {
  InspectionDocument,
  LibraryHistoryService,
  SnapshotOccurrence,
  TrackEntry,
} from 'src/app/services/connectors/rest-api/library-history.service';

@Component({
  selector: 'app-revision-history',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule, MatTooltipModule],
  template: ` <details [open]="expanded" (toggle)="open($event)">
    <summary
      [class.viewed]="viewedRevision"
      [attr.aria-current]="viewedRevision ? 'true' : null">
      <span aria-hidden="true" class="chevron">›</span>
      <span
        ><strong
          >Revision
          {{ modified | date: 'yyyy-MM-dd HH:mm:ss' : 'UTC' }} UTC</strong
        >
        <span
          *ngIf="knownProtected || protectedRevision"
          class="protection-pill"
          tabindex="0"
          [matTooltip]="protectionHelp"
          [attr.aria-label]="'Release-protected. ' + protectionHelp"
          >Release-protected
          <mat-icon aria-hidden="true">info_outline</mat-icon></span
        >
      </span>
    </summary>
    <ng-template #markers let-place>
      <span class="markers">
        <span
          *ngIf="place.trackType as kind"
          class="marker track-kind"
          tabindex="0"
          role="img"
          [attr.aria-label]="(kind | titlecase) + ' track'"
          [matTooltip]="(kind | titlecase) + ' track'"
          ><mat-icon>{{
            kind === 'virtual' ? 'hub' : 'linear_scale'
          }}</mat-icon></span
        >
        <span
          class="marker"
          tabindex="0"
          role="img"
          [attr.aria-label]="place.label"
          [matTooltip]="
            place.label === 'Draft'
              ? 'Draft snapshot'
              : place.label === 'Current selection'
                ? 'Snapshot version unavailable'
                : 'Tagged snapshot ' + place.label
          ">
          <mat-icon *ngIf="place.label === 'Draft'">description</mat-icon>
          <mat-icon *ngIf="place.label === 'Current selection'"
            >help_outline</mat-icon
          >
          <ng-container
            *ngIf="
              place.label !== 'Draft' && place.label !== 'Current selection'
            "
            >{{ place.label }}</ng-container
          >
        </span>
        <span
          *ngIf="marker(place) as status"
          class="marker"
          tabindex="0"
          role="img"
          [attr.aria-label]="status.text"
          [matTooltip]="status.text"
          ><mat-icon>{{ status.icon }}</mat-icon></span
        >
      </span>
    </ng-template>
    <aside
      *ngIf="headEdit && revisionOnlyReleases.length"
      class="revision-references">
      <small>Track snapshots with no edit number recorded</small>
      <div class="track-placement" *ngFor="let rel of revisionOnlyReleases">
        <span>{{ rel.track_name }}</span>
        <ng-container
          *ngTemplateOutlet="
            markers;
            context: {
              $implicit: {
                label: rel.version.startsWith('v')
                  ? rel.version
                  : 'v' + rel.version,
                tier: 'members',
                autoPromote: rel.auto_promote,
                trackType: rel.track_type,
              },
            }
          "></ng-container>
        <div class="edit-actions">
          <a
            *ngIf="canOpenTrack"
            [routerLink]="['/dashboard/release-management', rel.track_id]"
            [queryParams]="{ snapshot: rel.snapshot_modified }"
            matTooltip="View in track"
            aria-label="View in track"
            ><span class="action-label">View in track</span
            ><mat-icon>account_tree</mat-icon></a
          >
        </div>
      </div>
    </aside>
    <p *ngIf="message" role="status">{{ message }}</p>
    <article
      *ngFor="let doc of rows"
      [class.viewed]="
        viewedRevision &&
        viewedEdit !== null &&
        viewedEdit !== undefined &&
        doc.workspace?.edit_number === viewedEdit
      "
      [attr.aria-current]="
        viewedRevision &&
        viewedEdit !== null &&
        viewedEdit !== undefined &&
        doc.workspace?.edit_number === viewedEdit
          ? 'true'
          : null
      "
      [class.in-snapshot]="matching(doc).length > 0"
      [class.on-track]="doc.workspace?.release_tracks?.length > 0">
      <span aria-hidden="true" class="edit-marker">↳</span>
      <div>
        <ng-container *ngIf="placements(doc) as placements">
          <div
            class="edit-heading"
            *ngIf="doc.workspace?.edit_number || !placements.length">
            <strong *ngIf="doc.workspace?.edit_number"
              >Edit {{ doc.workspace.edit_number - 1
              }}{{
                doc.workspace.edit_number === 1 ? ' (original revision)' : ''
              }}</strong
            >
            <small *ngIf="doc.workspace?.provenance as edit"
              ><ng-container *ngIf="edit.edited_at"
                >Edited
                <time [attr.datetime]="edit.edited_at"
                  >{{
                    edit.edited_at | date: 'MMM d, y, HH:mm:ss' : 'UTC'
                  }}
                  UTC</time
                ></ng-container
              ><ng-container *ngIf="edit.edited_by"
                >{{ edit.edited_at ? ' by ' : 'Edited by '
                }}{{ edit.edited_by }}</ng-container
              ></small
            >
            <div class="edit-actions" *ngIf="!placements.length">
              <ng-container *ngTemplateOutlet="libraryLink"></ng-container>
            </div>
          </div>
          <div
            class="track-placement"
            *ngFor="let place of placements; trackBy: placementKey">
            <span>{{ place.name }}</span>
            <ng-container
              *ngTemplateOutlet="
                markers;
                context: { $implicit: place }
              "></ng-container>
            <div class="edit-actions">
              <a
                *ngIf="canOpenTrack"
                aria-label="View in track"
                matTooltip="View in track"
                [routerLink]="['/dashboard/release-management', place.id]"
                [queryParams]="{ snapshot: place.snapshot }"
                ><span class="action-label">View in track</span
                ><mat-icon aria-hidden="true">account_tree</mat-icon></a
              >
              <ng-container *ngTemplateOutlet="libraryLink"></ng-container>
            </div>
          </div>
        </ng-container>
        <ng-template #libraryLink
          ><a
            aria-label="View in library"
            matTooltip="View in library"
            [routerLink]="[
              '/library/inspect',
              type,
              id,
              modified,
              doc.workspace?.edit_number ?? 'unversioned-pin',
            ]"
            ><span class="action-label">View in library</span
            ><mat-icon aria-hidden="true">local_library</mat-icon></a
          >
        </ng-template>
      </div>
    </article>
    <button *ngIf="next !== null && !loading" (click)="load()">
      {{ rows.length ? 'More edits' : 'Load edits' }}
    </button>
  </details>`,
  styleUrls: ['./revision-history.component.scss'],
})
export class RevisionHistoryComponent implements OnChanges, OnDestroy {
  readonly marker = placementMarker;
  @Input() id: string;
  @Input() modified: string;
  @Input() type: string;
  @Input() viewedRevision = false;
  @Input() viewedEdit?: number;
  @Input() knownProtected = false;
  @Input() headEdit?: number;
  @Input() occurrences: SnapshotOccurrence[] = [];
  @Input() canOpenTrack = false;
  @Input() tracks = new Map<string, TrackEntry>();
  private api = inject(LibraryHistoryService);
  private sidebar = inject(SidebarService);
  expanded = false;
  private sub = new Subscription();
  rows: InspectionDocument[] = [];
  next: number | null = 0;
  loading = false;
  protectedRevision = false;
  message = '';
  ngOnChanges(c) {
    if (c.id || c.modified) {
      this.expanded = this.sidebar.expandedRevisions.has(this.modified);
      this.sub.unsubscribe();
      this.sub = new Subscription();
      this.rows = [];
      this.next = 0;
      this.message = '';
      this.loading = false;
      this.protectedRevision = false;
    }
  }
  open(e: Event) {
    this.expanded = (e.target as HTMLDetailsElement).open;
    if (!this.expanded) {
      this.sidebar.expandedRevisions.delete(this.modified);
      return;
    }
    this.sidebar.expandedRevisions.add(this.modified);
    if (!this.rows.length && !this.loading) this.load();
  }
  load() {
    if (this.next === null || this.loading) return;
    this.loading = true;
    this.message = 'Loading edits…';
    this.sub.add(
      this.api.revisionPage(this.id, this.modified, this.next).subscribe({
        next: p => {
          this.rows = this.rows.concat(p.data);
          this.next = p.next_offset;
          this.loading = false;
          this.message = this.rows.length ? '' : 'No visible edits.';
          if (this.rows.length === p.data.length && this.headEdit)
            this.sub.add(
              this.api
                .inspect(this.id, this.modified, String(this.headEdit))
                .subscribe({
                  next: d =>
                    (this.protectedRevision = d.revision_protected === true),
                  error: () =>
                    (this.message =
                      'Release protection could not be verified.'),
                })
            );
        },
        error: () => {
          this.loading = false;
          this.message = 'Could not load this revision.';
        },
      })
    );
  }
  get protectionHelp(): string {
    const release = this.occurrences.find(
      r => r.object_modified === this.modified
    );
    const reason = release
      ? `${release.track_name} ${release.version} includes ${release.edit_number != null ? 'edit ' + (release.edit_number - 1) + ' of this revision' : 'this revision'}.`
      : 'A release track or snapshot depends on this revision.';
    return `${reason} All edits in the revision are protected from changes. Create a new revision to change the content without altering what was released.`;
  }
  placements(doc: InspectionDocument) {
    return editTrackPlacements(doc, this.occurrences, this.tracks);
  }
  placementKey(_: number, p: ReturnType<typeof editTrackPlacements>[number]) {
    return `${p.id}/${p.snapshot}/${p.tier}`;
  }
  get revisionOnlyReleases() {
    return this.occurrences.filter(
      r => r.object_modified === this.modified && r.edit_number == null
    );
  }
  matching(d: InspectionDocument) {
    return this.occurrences.filter(
      r =>
        r.object_modified === this.modified &&
        (r.edit_number ?? null) === (d.workspace?.edit_number ?? null)
    );
  }
  ngOnDestroy() {
    this.sub.unsubscribe();
  }
}
