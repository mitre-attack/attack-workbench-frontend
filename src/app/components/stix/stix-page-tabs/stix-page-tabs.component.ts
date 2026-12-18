import { ViewEncapsulation } from '@angular/core';
import isEqual from 'lodash/isEqual';
import { ExternalReferences } from 'src/app/classes/external-references';
import { VersionNumber } from 'src/app/classes/version-number';
import {
  AfterViewInit,
  signal,
  ElementRef,
  ViewChild,
  Component,
  EventEmitter,
  Input,
  Output,
  OnChanges,
  OnDestroy,
  TemplateRef,
} from '@angular/core';
import { forkJoin, of, Subscription } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { RestApiConnectorService } from 'src/app/services/connectors/rest-api/rest-api-connector.service';
import { StixObject } from 'src/app/classes/stix/stix-object';
import { StixViewConfig } from 'src/app/views/stix/stix-view-page';

interface CustomTab {
  label: string;
  template: TemplateRef<any>;
  /** Object fields compared in this tab, available before its lazy content loads. */
  diffFields?: string[];
  /** Match the relationship table inside the tab without loading its lazy content. */
  relationshipQuery?: Parameters<RestApiConnectorService['getRelatedTo']>[0];
  /** Reuse objects already loaded by the page, such as Data Source lists. */
  relatedObjects?: StixObject[];
}

@Component({
  selector: 'app-stix-page-tabs',
  templateUrl: './stix-page-tabs.component.html',
  styleUrls: ['./stix-page-tabs.component.scss'],
  standalone: false,
  encapsulation: ViewEncapsulation.None,
})
export class StixPageTabsComponent
  implements OnChanges, AfterViewInit, OnDestroy
{
  @Input() config!: StixViewConfig;
  @Input() detailsTemplate!: TemplateRef<any>;
  /** Label of the details tab; pages whose first tab is not a plain details view override it. */
  @Input() detailsLabel = 'Details';
  /** Only fields displayed inside Details belong here, excluding page metadata. */
  @Input() detailsFields: string[] = [];
  @Input() customTabs: CustomTab[] = [];
  @Input() showNotes = true;
  @Output() selectedIndexChange = new EventEmitter<number>();

  private relationshipChanges = new Set<string>();
  private relationshipRequest?: Subscription;
  private relationshipQueryKey = '';

  @ViewChild('group', { read: ElementRef })
  private group?: ElementRef<HTMLElement>;
  private viewport?: HTMLElement;
  private resize?: ResizeObserver;
  public readonly overflowing = signal(false);
  public readonly atStart = signal(true);
  public readonly atEnd = signal(false);

  ngAfterViewInit(): void {
    const group = this.group?.nativeElement;
    // Material owns the label viewport; both gestures and buttons scroll that same element.
    this.viewport = group?.querySelector<HTMLElement>(
      '.mat-mdc-tab-label-container'
    );
    const list = this.viewport?.querySelector<HTMLElement>('.mat-mdc-tab-list');
    if (!this.viewport || !list) return;
    this.viewport.addEventListener('scroll', this.updateScroll, {
      passive: true,
    });
    if (typeof ResizeObserver === 'undefined') {
      this.updateScroll();
      return;
    }
    this.resize = new ResizeObserver(this.updateScroll);
    this.resize.observe(this.viewport);
    this.resize.observe(list);
  }

  private updateScroll = (): void => {
    const v = this.viewport;
    if (!v || !v.clientWidth) return;
    const group = this.group.nativeElement;
    this.overflowing.set(v.scrollWidth > group.clientWidth + 1);
    const offset = Math.abs(v.scrollLeft);
    this.atStart.set(offset < 1);
    this.atEnd.set(offset >= v.scrollWidth - v.clientWidth - 1);
  };

  public scrollTabs(direction: number): void {
    const v = this.viewport;
    if (v) v.scrollBy({ left: direction * v.clientWidth * 0.8 });
  }

  constructor(private restApi: RestApiConnectorService) {}

  ngOnChanges(): void {
    const baseline = this.config?.relationshipAddedAfter;
    const cutoff = this.config?.relationshipCreatedBefore;
    const tabs = this.customTabs.filter(tab => {
      const query = tab.relationshipQuery;
      return (
        query && (query.sourceRef || query.targetRef || query.sourceOrTargetRef)
      );
    });
    const key = JSON.stringify([
      this.config?.mode,
      baseline,
      cutoff,
      tabs.map(tab => [tab.label, tab.relationshipQuery]),
    ]);
    // Pages recreate config/tab objects during change detection. Fetch only when
    // the comparison or relationship filters actually change.
    if (key === this.relationshipQueryKey) return;
    this.relationshipQueryKey = key;
    this.relationshipRequest?.unsubscribe();
    this.relationshipChanges = new Set();
    const after = baseline ? new Date(baseline).getTime() : NaN;
    const before = cutoff ? new Date(cutoff).getTime() : Infinity;
    if (
      this.config?.mode !== 'diff' ||
      !Number.isFinite(after) ||
      Number.isNaN(before) ||
      !tabs.length
    )
      return;

    this.relationshipRequest = forkJoin(
      tabs.map(tab =>
        this.restApi
          .getRelatedTo({
            ...tab.relationshipQuery,
            versions: 'latest',
            limit: 0,
            offset: 0,
          })
          .pipe(
            map(result =>
              this.hasRelatedChanges(result.data) ? tab.label : null
            ),
            catchError(() => of(null))
          )
      )
    ).subscribe(labels => {
      this.relationshipChanges = new Set(
        labels.filter((label): label is string => label !== null)
      );
    });
  }

  ngOnDestroy(): void {
    this.viewport?.removeEventListener('scroll', this.updateScroll);
    this.resize?.disconnect();
    this.relationshipRequest?.unsubscribe();
  }

  public tabHasChanges(tab: CustomTab): boolean {
    return (
      this.hasChanges(tab.diffFields) ||
      this.relationshipChanges.has(tab.label) ||
      this.hasRelatedChanges(tab.relatedObjects)
    );
  }

  private hasRelatedChanges(objects: StixObject[] = []): boolean {
    if (this.config?.mode !== 'diff' || !this.config.relationshipAddedAfter)
      return false;
    const after = new Date(this.config.relationshipAddedAfter).getTime();
    const before = this.config.relationshipCreatedBefore
      ? new Date(this.config.relationshipCreatedBefore).getTime()
      : Infinity;
    if (!Number.isFinite(after) || Number.isNaN(before)) return false;
    // Match the relationship table's added/updated markers and staged cutoff.
    return objects.some(object => {
      const created = new Date(object.created).getTime();
      const modified = new Date(object.modified).getTime();
      return (
        Number.isFinite(created) &&
        created <= before &&
        (created > after ||
          (created <= after && Number.isFinite(modified) && modified > after))
      );
    });
  }

  public hasChanges(fields: string[] = []): boolean {
    if (this.config?.mode !== 'diff' || !Array.isArray(this.config.object)) {
      return false;
    }
    const [current, previous] = this.config.object;
    return fields.some(
      field =>
        !isEqual(
          this.comparisonValue(current?.[field], field),
          this.comparisonValue(previous?.[field], field)
        )
    );
  }

  private comparisonValue(value: unknown, field: string): unknown {
    // Alias diff components omit the primary name, which appears above the tabs.
    if (field === 'aliases' && Array.isArray(value)) value = value.slice(1);
    // Reference numbering and citation-validation state are presentation details.
    if (value instanceof ExternalReferences) {
      value = value
        .serialize()
        .sort((a, b) => a.source_name.localeCompare(b.source_name));
    }
    if (value instanceof VersionNumber) return value.toString();
    // Property diffs render missing strings and lists as empty values.
    if (value == null || (Array.isArray(value) && value.length === 0))
      return '';
    return value;
  }
}
