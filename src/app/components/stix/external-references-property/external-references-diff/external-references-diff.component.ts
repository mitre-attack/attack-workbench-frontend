import { Component, Input, OnInit } from '@angular/core';
import {
  ExternalReference,
  ExternalReferences,
} from 'src/app/classes/external-references';
import { StixObject } from 'src/app/classes/stix/stix-object';
import { ExternalReferencesPropertyConfig } from '../external-references-property.component';

@Component({
  selector: 'app-external-references-diff',
  templateUrl: './external-references-diff.component.html',
  styleUrl: './external-references-diff.component.scss',
  standalone: false,
})
export class ExternalReferencesDiffComponent implements OnInit {
  @Input() public config: ExternalReferencesPropertyConfig;

  public referenceDiffList: {
    beforeIndex: number;
    before: ExternalReference | null;
    afterIndex: number;
    after: ExternalReference | null;
  }[] = [];

  ngOnInit(): void {
    this.referenceDiffList = this.mergeReferences();
  }

  private getReferences(
    object: StixObject
  ): [number, ExternalReference, string][] {
    const references: ExternalReferences =
      object?.[this.config.referencesField];
    if (!references) return [];
    if (object.type !== 'relationship') return references.list();

    // The numbered list omits references without descriptions.
    return references
      .serialize()
      .map((ref, index) => [index + 1, ref, ref.source_name]);
  }

  public mergeReferences(): any[] {
    const merged = new Map();

    // add after state to map
    for (const item of this.getReferences(this.config.object[0])) {
      merged.set(item[2], {
        afterIndex: item[0], // reference index
        after: item[1], // reference description/url
        beforeIndex: null,
        before: null,
      });
    }

    // add before state to map
    for (const item of this.getReferences(this.config.object[1])) {
      if (merged.has(item[2])) {
        merged.get(item[2]).beforeIndex = item[0]; // reference index
        merged.get(item[2]).before = item[1]; // reference description/url
      } else {
        merged.set(item[2], {
          afterIndex: null,
          after: null,
          beforeIndex: item[0],
          before: item[1],
        });
      }
    }

    const referenceArr = Array.from(merged.values());
    referenceArr.sort((a, b) => {
      // sort by afterIndex, if available, otherwise use beforeIndex
      const aIndex = a.afterIndex ?? a.beforeIndex;
      const bIndex = b.afterIndex ?? b.beforeIndex;
      return aIndex - bIndex;
    });
    return referenceArr;
  }
}
