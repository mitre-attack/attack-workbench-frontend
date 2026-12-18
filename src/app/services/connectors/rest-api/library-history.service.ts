import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, expand, map, reduce } from 'rxjs';
import { getRuntimeConfiguration } from 'src/configuration/runtime-configuration';
import { AttackTypeToPlural } from 'src/app/utils/type-mappings';

export interface InspectionDocument {
  stix: {
    id: string;
    modified: string;
    name?: string;
    description?: string;
    type: string;
  };
  workspace?: {
    edit_number?: number;
    provenance?: {
      edited_at?: string;
      edited_by?: string;
      parent?: { object_modified: string; edit_number: number };
    };
    release_tracks?: {
      id: string;
      type?: 'standard' | 'virtual';
      tier: string;
      status?: string;
    }[];
  };
  revision_protected?: boolean;
}
export interface SnapshotOccurrence {
  track_type?: 'standard' | 'virtual';
  track_id: string;
  track_name: string;
  version: string;
  snapshot_modified: string;
  object_modified: string;
  edit_number?: number;
  object_status?: string;
  auto_promote?: boolean;
}
export interface TrackEntry {
  type?: 'standard' | 'virtual';
  auto_promote?: boolean;
  track_id: string;
  name: string;
  latest_snapshot_modified: string;
  tagged_releases: { snapshot_modified: string; version: string }[];
}
interface OccurrencePage {
  data: SnapshotOccurrence[];
  pagination: { total: number; offset: number };
}
@Injectable({ providedIn: 'root' })
export class LibraryHistoryService {
  private http = inject(HttpClient);
  trackDirectory() {
    const page = (offset: number) =>
      this.http.get<{
        data: TrackEntry[];
        pagination: { total: number; offset: number };
      }>(`${this.base}/release-tracks`, { params: { offset, limit: 100 } });
    return page(0).pipe(
      expand(p =>
        p.data.length &&
        p.pagination.offset + p.data.length < p.pagination.total
          ? page(p.pagination.offset + p.data.length)
          : EMPTY
      ),
      reduce((all, p) => {
        for (const t of p.data) all.set(t.track_id, t);
        return all;
      }, new Map<string, TrackEntry>())
    );
  }
  private get base() {
    return getRuntimeConfiguration().apiUrl.replace(/\/+$/, '');
  }
  private edits(id: string, modified: string) {
    return `${this.base}/attack-objects/${encodeURIComponent(id)}/modified/${encodeURIComponent(modified)}/edits`;
  }
  revisionPage(id: string, modified: string, offset = 0) {
    return this.http.get<{
      data: InspectionDocument[];
      next_offset: number | null;
    }>(this.edits(id, modified), { params: { offset, limit: 20 } });
  }
  revisionEdits(id: string, modified: string) {
    return this.revisionPage(id, modified).pipe(
      expand(page =>
        page.next_offset === null
          ? EMPTY
          : this.revisionPage(id, modified, page.next_offset)
      ),
      reduce((all, page) => all.concat(page.data), [] as InspectionDocument[])
    );
  }
  inspect(id: string, modified: string, edit: string) {
    if (edit === 'unversioned-pin')
      return this.http
        .get<{ data: InspectionDocument[] }>(this.edits(id, modified), {
          params: { requireUnique: true },
        })
        .pipe(map(p => p.data[0]));
    return this.http.get<InspectionDocument>(
      `${this.edits(id, modified)}/${encodeURIComponent(edit)}`,
      { params: { includeProtection: true } }
    );
  }
  current(type: string, id: string) {
    if (!Object.prototype.hasOwnProperty.call(AttackTypeToPlural, type))
      throw new Error('Unknown object type');
    return this.http
      .get<InspectionDocument | InspectionDocument[]>(
        `${this.base}/${AttackTypeToPlural[type]}/${encodeURIComponent(id)}`
      )
      .pipe(map(result => (Array.isArray(result) ? result[0] : result)));
  }
  occurrences(id: string) {
    const get = (offset: number) =>
      this.http.get<OccurrencePage>(
        `${this.base}/release-tracks/objects/${encodeURIComponent(id)}/releases`,
        { params: { order: 'desc', limit: 50, offset } }
      );
    return get(0).pipe(
      expand(p => {
        const next = p.pagination.offset + p.data.length;
        return p.data.length && next < p.pagination.total ? get(next) : EMPTY;
      }),
      reduce((all, p) => all.concat(p.data), [] as SnapshotOccurrence[])
    );
  }
}
