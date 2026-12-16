import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
  Observable,
  Subject,
  catchError,
  defer,
  merge,
  of,
  shareReplay,
  takeUntil,
  tap,
} from 'rxjs';
import { getRuntimeConfiguration } from 'src/configuration/runtime-configuration';

export const INSTANCE_BANNER_COLORS = {
  amber: '#ffe095',
  blue: '#bce5fc',
  green: '#c7edc4',
  purple: '#e8d1f8',
} as const;

export const INSTANCE_BANNER_MAX_LENGTH = 240;

interface InstanceBanner {
  message: string;
  color: keyof typeof INSTANCE_BANNER_COLORS;
}

export interface InstanceBannerSettings extends InstanceBanner {
  enabled: boolean;
}

@Injectable({ providedIn: 'root' })
export class InstanceBannerService {
  private readonly savedBanner = new Subject<InstanceBanner | null>();

  readonly banner$ = merge(
    this.savedBanner,
    defer(() => this.http.get<InstanceBanner | null>(this.url)).pipe(
      takeUntil(this.savedBanner),
      catchError(() => of(null))
    )
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));

  private get url(): string {
    return `${getRuntimeConfiguration().apiUrl}/config/instance-banner`;
  }

  constructor(private http: HttpClient) {}

  getSettings(): Observable<InstanceBannerSettings> {
    return this.http.get<InstanceBannerSettings>(`${this.url}/settings`);
  }

  saveSettings(
    settings: InstanceBannerSettings
  ): Observable<InstanceBannerSettings> {
    return this.http
      .put<InstanceBannerSettings>(`${this.url}/settings`, settings)
      .pipe(
        tap(({ enabled, message, color }) =>
          this.savedBanner.next(enabled ? { message, color } : null)
        )
      );
  }
}
