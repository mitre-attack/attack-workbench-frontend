import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { ExactEditRef } from 'src/app/classes/release-tracks/tiers';
import { AttackTypeToPlural } from 'src/app/utils/type-mappings';
import { AttackType } from 'src/app/utils/types';
import { getRuntimeConfiguration } from 'src/configuration/runtime-configuration';
import { InspectionDocument } from './library-history.service';

type AuthoringIntent =
  | { kind: 'create'; source?: never }
  | { kind: 'derive' | 'edit'; source: ExactEditRef };

type AuthoringType = Exclude<
  AttackType,
  'collection' | 'note' | 'marking-definition'
>;

@Injectable({ providedIn: 'root' })
export class NumberedAuthoringService {
  constructor(private http: HttpClient) {}

  // Prepare once per user decision. Retrying the returned save must not
  // serialize a newer form, reselect a head, or generate another operation.
  prepare(
    type: AuthoringType,
    document: { stix: { id?: string; modified?: string }; workspace?: object },
    intent: AuthoringIntent,
    reason: string,
    parentTechniqueId?: string
  ) {
    const { source, kind } = intent;
    const edit = kind === 'edit';
    if (
      source &&
      (source.object_ref !== document.stix.id ||
        !Number.isSafeInteger(source.edit_number) ||
        source.edit_number < 1 ||
        (edit && source.object_modified !== document.stix.modified))
    ) {
      throw new Error('The selected edit does not match the save request.');
    }
    const base = getRuntimeConfiguration().apiUrl.replace(/\/+$/, '');
    let url = `${base}/${AttackTypeToPlural[type]}`;
    if (kind === 'edit') {
      url += `/${encodeURIComponent(source.object_ref)}/modified/${encodeURIComponent(source.object_modified)}`;
    }
    const key = crypto.randomUUID();
    const body = structuredClone({
      stix: document.stix,
      workspace: document.workspace ?? {},
      change: { reason, source },
    });
    const send = (dryRun: boolean) => {
      const params: Record<string, string> = {};
      if (dryRun) params.dryRun = 'true';
      if (!edit && type === 'technique' && parentTechniqueId) {
        params.parentTechniqueId = parentTechniqueId;
      }
      return this.http.request<InspectionDocument>(edit ? 'PUT' : 'POST', url, {
        body: structuredClone(body),
        params,
        headers: { 'Idempotency-Key': key },
      });
    };
    return { validate: () => send(true), save: () => send(false) };
  }
}
