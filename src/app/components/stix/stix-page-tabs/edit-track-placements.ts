import type {
  InspectionDocument,
  SnapshotOccurrence,
  TrackEntry,
} from 'src/app/services/connectors/rest-api/library-history.service';

interface Placement {
  id: string;
  name: string;
  snapshot?: string;
  label: string;
  tier: string;
  status?: string;
  trackType?: 'standard' | 'virtual';
  autoPromote?: boolean;
}
const versionLabel = (version: string) =>
  /^v/i.test(version) ? version : `v${version}`;

export function editTrackPlacements(
  doc: InspectionDocument,
  releases: SnapshotOccurrence[],
  tracks: Map<string, TrackEntry>
): Placement[] {
  const rows: Placement[] = releases
    .filter(
      r =>
        r.object_modified === doc.stix.modified &&
        (r.edit_number ?? null) === (doc.workspace?.edit_number ?? null)
    )
    .map(r => ({
      id: r.track_id,
      name: r.track_name,
      snapshot: r.snapshot_modified,
      label: versionLabel(r.version),
      tier: 'members',
      status: r.object_status,
      autoPromote: r.auto_promote,
      trackType: r.track_type,
    }));
  for (const ref of doc.workspace?.release_tracks ?? []) {
    const track = tracks.get(ref.id);
    const snapshot = track?.latest_snapshot_modified;
    if (
      snapshot &&
      ref.tier === 'members' &&
      releases.some(
        r =>
          r.track_id === ref.id &&
          r.snapshot_modified === snapshot &&
          r.object_modified === doc.stix.modified
      )
    )
      continue;
    const tag = track?.tagged_releases?.find(
      r => r.snapshot_modified === snapshot
    );
    rows.push({
      id: ref.id,
      name:
        track?.name ??
        releases.find(r => r.track_id === ref.id)?.track_name ??
        ref.id,
      snapshot,
      label: tag
        ? versionLabel(tag.version)
        : snapshot && track?.tagged_releases
          ? 'Draft'
          : 'Current selection',
      tier: ref.tier,
      status: ref.status,
      autoPromote: track?.auto_promote,
      trackType: track?.type ?? ref.type,
    });
  }
  return rows.sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      (b.snapshot ?? '').localeCompare(a.snapshot ?? '')
  );
}

const markers: Record<string, { icon: string; text: string }> = {
  'work-in-progress': { icon: 'edit', text: 'Work in progress' },
  'awaiting-review': { icon: 'hourglass_empty', text: 'Awaiting review' },
  'reviewed': { icon: 'check_circle', text: 'Reviewed' },
  'candidates': { icon: 'playlist_add', text: 'Candidates' },
  'staged': { icon: 'layers', text: 'Staged' },
  'members': { icon: 'group', text: 'Members' },
  'quarantine': { icon: 'warning', text: 'Quarantine' },
};
export function placementMarker(
  place: Pick<Placement, 'tier' | 'status' | 'autoPromote'>
) {
  // Members are reviewed by definition. Other tiers do not imply review.
  const status = place.tier === 'members' ? 'reviewed' : place.status;
  const key =
    place.autoPromote && place.tier !== 'quarantine' ? status : place.tier;
  return (
    markers[key] ?? { icon: 'help_outline', text: 'Review status unavailable' }
  );
}
