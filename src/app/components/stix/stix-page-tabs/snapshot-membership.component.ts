import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ReplaySubject,
  catchError,
  distinctUntilChanged,
  map,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import {
  LibraryHistoryService,
  SnapshotOccurrence,
} from 'src/app/services/connectors/rest-api/library-history.service';

@Component({
  selector: 'app-snapshot-membership',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: ` <section *ngIf="state$ | async as state">
    <h3>Track snapshots</h3>
    <p *ngIf="state.message" role="status">{{ state.message }}</p>
    <details *ngFor="let group of state.groups">
      <summary>
        <strong>{{ group[1][0].track_name }}</strong>
        <span class="meta"
          >{{ group[1].length }} tagged
          {{ group[1].length === 1 ? 'snapshot' : 'snapshots' }}</span
        >
      </summary>
      <article *ngFor="let row of group[1]">
        <strong>Release {{ row.version }}</strong>
        <div>{{ row.snapshot_modified | date: 'medium' : 'UTC' }} UTC</div>
        <div>
          Revision: <time>{{ row.object_modified }}</time>
        </div>
        <div>
          Edit:
          {{
            row.edit_number === null || row.edit_number === undefined
              ? 'Not recorded in snapshot'
              : row.edit_number - 1
          }}
        </div>
        <div *ngIf="row.object_status">Workflow: {{ row.object_status }}</div>
        <a
          [routerLink]="[
            '/library/inspect',
            type,
            objectId,
            row.object_modified,
            row.edit_number ?? 'unversioned-pin',
          ]"
          >View in Object Library</a
        >
        <a
          *ngIf="canOpenTrack"
          [routerLink]="['/dashboard/release-management', row.track_id]"
          [queryParams]="{ snapshot: row.snapshot_modified }"
          >View track snapshot</a
        >
      </article>
    </details>
  </section>`,
  styleUrls: ['./expandable-track-card.scss'],
})
export class SnapshotMembershipComponent {
  private ids = new ReplaySubject<string>(1);
  private api = inject(LibraryHistoryService);
  objectId: string;
  @Input() set id(value: string) {
    this.objectId = value;
    this.ids.next(value);
  }
  @Input() type: string;
  @Input() canOpenTrack = false;
  readonly state$ = this.ids.pipe(
    distinctUntilChanged(),
    switchMap(id =>
      this.api.occurrences(id).pipe(
        map(rows => {
          const groups = new Map<string, SnapshotOccurrence[]>();
          for (const row of rows) {
            if (!groups.has(row.track_id)) groups.set(row.track_id, []);
            groups.get(row.track_id).push(row);
          }
          return {
            groups: [...groups],
            message: rows.length
              ? ''
              : 'No tagged snapshot lists this object as a member.',
          };
        }),
        catchError(() =>
          of({ groups: [], message: 'Snapshot history could not be loaded.' })
        ),
        startWith({ groups: [], message: 'Loading snapshots…' })
      )
    )
  );
}
