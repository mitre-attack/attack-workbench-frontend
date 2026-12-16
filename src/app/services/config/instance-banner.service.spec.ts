import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { getRuntimeConfiguration } from 'src/configuration/runtime-configuration';
import { InstanceBannerService } from './instance-banner.service';

describe('InstanceBannerService', () => {
  it('updates the shared banner after a successful save and keeps it on a failed save', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const service = TestBed.inject(InstanceBannerService);
    const http = TestBed.inject(HttpTestingController);
    const url = `${getRuntimeConfiguration().apiUrl}/config/instance-banner`;
    const banners = [];
    const subscription = service.banner$.subscribe(banner =>
      banners.push(banner)
    );
    http
      .expectOne({ method: 'GET', url })
      .flush(null, { status: 204, statusText: 'No Content' });

    const settings = {
      enabled: true,
      message: 'Production\nMaintenance Friday',
      color: 'purple',
    } as const;
    service.saveSettings(settings).subscribe();
    const save = http.expectOne({ method: 'PUT', url: `${url}/settings` });
    expect(save.request.body).toEqual(settings);
    save.flush(settings);

    const disabled = { ...settings, enabled: false };
    service.saveSettings(disabled).subscribe({ error: () => undefined });
    http.expectOne({ method: 'PUT', url: `${url}/settings` }).flush(null, {
      status: 503,
      statusText: 'Service Unavailable',
    });
    expect(banners).toEqual([
      null,
      { message: settings.message, color: settings.color },
    ]);

    service.saveSettings(disabled).subscribe();
    http.expectOne({ method: 'PUT', url: `${url}/settings` }).flush(disabled);
    expect(banners.at(-1)).toBeNull();
    subscription.unsubscribe();
    http.verify();
  });
});
