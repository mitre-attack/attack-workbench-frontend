import { describe, expect, it } from 'vitest';
import { placementMarker } from './edit-track-placements';

describe('placement markers', () => {
  it.each([
    ['candidates', 'work-in-progress', 'Candidates', 'Work in progress'],
    ['staged', 'awaiting-review', 'Staged', 'Awaiting review'],
    ['members', undefined, 'Members', 'Reviewed'],
  ])('uses snapshot policy for %s', (tier, status, manual, automatic) => {
    expect(placementMarker({ tier, status, autoPromote: false }).text).toBe(
      manual
    );
    expect(placementMarker({ tier, status, autoPromote: true }).text).toBe(
      automatic
    );
  });
  it('does not infer review from staging', () => {
    expect(placementMarker({ tier: 'staged', autoPromote: true }).text).toBe(
      'Review status unavailable'
    );
  });
});
