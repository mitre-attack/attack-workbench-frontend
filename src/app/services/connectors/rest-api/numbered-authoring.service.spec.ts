import { HttpClient } from '@angular/common/http';
import { vi } from 'vitest';
import { NumberedAuthoringService } from './numbered-authoring.service';

vi.mock('src/configuration/runtime-configuration', () => ({
  getRuntimeConfiguration: () => ({ apiUrl: '/api/' }),
}));

describe('NumberedAuthoringService', () => {
  const request = vi.fn();
  const service = new NumberedAuthoringService({
    request,
  } as unknown as HttpClient);

  it('validates and retries the same exact save despite later form changes', () => {
    const modified = '2026-01-01T00:00:00.000Z';
    const source = {
      object_ref: 'attack-pattern--a',
      object_modified: modified,
      edit_number: 2,
    };
    const stix = { id: source.object_ref, modified, description: 'Seen' };
    const op = service.prepare(
      'technique',
      { stix },
      { kind: 'edit', source },
      'Correction'
    );
    op.validate();
    source.edit_number++;
    stix.description = 'Not submitted';
    op.save();
    op.save();
    const [validation, saved, retry] = request.mock.calls;
    expect(validation[2].params.dryRun).toBe('true');
    expect(saved[0]).toBe('PUT');
    expect(saved[1]).toBe(
      '/api/techniques/attack-pattern--a/modified/' +
        encodeURIComponent(modified)
    );
    expect(saved[2].body.change.source.edit_number).toBe(2);
    expect(saved[2].body.stix.description).toBe('Seen');
    expect(saved[2].params.dryRun).toBeUndefined();
    expect(saved[2].headers['Idempotency-Key']).toBeTruthy();
    expect(retry).toEqual(saved);
  });

  it('creates without a source and derives with an explicit source', () => {
    request.mockClear();
    const source = {
      object_ref: 'course-of-action--a',
      object_modified: '2026-01-01T00:00:00.000Z',
      edit_number: 1,
    };
    const stix = {
      id: source.object_ref,
      modified: '2026-02-01T00:00:00.000Z',
    };
    service.prepare('mitigation', { stix }, { kind: 'create' }, 'New').save();
    service
      .prepare(
        'mitigation',
        { stix },
        { kind: 'derive', source },
        'New revision'
      )
      .save();
    const [first, derived] = request.mock.calls;
    expect(first[2].body.change.source).toBeUndefined();
    expect(derived[0]).toBe('POST');
    expect(derived[1]).toBe('/api/mitigations');
    expect(derived[2].body.change.source).toEqual(source);
    expect(derived[2].headers).not.toEqual(first[2].headers);
    expect(() =>
      service.prepare(
        'mitigation',
        { stix },
        { kind: 'edit', source },
        'Mismatch'
      )
    ).toThrow();
  });
});
