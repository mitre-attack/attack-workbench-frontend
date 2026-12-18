import { describe, expect, it } from 'vitest';
import { editTrackPlacements } from './edit-track-placements';

describe('edit track placements', () => {
  const doc = {
    stix: { id: 'object', type: 'attack-pattern', modified: 'revision' },
    workspace: {
      edit_number: 3,
      release_tracks: [
        { id: 'core', tier: 'members' },
        { id: 'def', tier: 'candidates' },
      ],
    },
  };
  const release = {
    track_id: 'core',
    track_name: 'Core Team',
    object_modified: 'revision',
    version: '1.0',
    snapshot_modified: 'snap1',
    edit_number: 3,
  };
  const core = {
    track_id: 'core',
    name: 'Core Team',
    latest_snapshot_modified: 'snap1',
    tagged_releases: [{ snapshot_modified: 'snap1', version: '1.0' }],
  };
  const defense = {
    track_id: 'def',
    name: 'Defense Team',
    latest_snapshot_modified: 'snap2',
    tagged_releases: [],
  };
  it('combines the tagged member with its current backref and keeps an independent draft track', () => {
    const rows = editTrackPlacements(
      doc,
      [release, { ...release, edit_number: 2, version: '0.9' }],
      new Map([
        ['core', core],
        ['def', defense],
      ])
    );
    expect(rows.map(r => [r.name, r.label, r.tier, r.snapshot])).toEqual([
      ['Core Team', 'v1.0', 'members', 'snap1'],
      ['Defense Team', 'Draft', 'candidates', 'snap2'],
    ]);
  });
  it('preserves a released and a later working snapshot on the same track', () => {
    const rows = editTrackPlacements(
      doc,
      [release],
      new Map([['core', { ...core, latest_snapshot_modified: 'snap3' }]])
    );
    expect(rows.filter(r => r.id === 'core').map(r => r.label)).toEqual([
      'Draft',
      'v1.0',
    ]);
    expect(rows.find(r => r.id === 'def')?.label).toBe('Current selection');
  });
  it('does not repeat a revision-only snapshot as an exact edit via a member backref', () => {
    const rows = editTrackPlacements(
      doc,
      [{ ...release, edit_number: undefined }],
      new Map([['core', core]])
    );
    expect(rows.map(row => row.id)).toEqual(['def']);
  });
});
