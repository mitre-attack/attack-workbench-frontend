import { provideHttpClient } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoggerModule, NgxLoggerLevel } from 'ngx-logger';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { AppComponent } from './app.component';
import { InstanceBannerService } from './services/config/instance-banner.service';

describe('AppComponent', () => {
  let banner$: BehaviorSubject<{ message: string; color: string } | null>;

  beforeEach(async () => {
    banner$ = new BehaviorSubject(null);
    // Mock window.matchMedia
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation(query => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    await TestBed.configureTestingModule({
      imports: [LoggerModule.forRoot({ level: NgxLoggerLevel.OFF })],
      declarations: [AppComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        { provide: InstanceBannerService, useValue: { banner$ } },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders the instance banner as plain text between the header and toolbar', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const layout: HTMLElement = fixture.nativeElement;
    const title = document.title;
    fixture.detectChanges();
    expect(layout.querySelector('.instance-banner')).toBeNull();

    const message = 'Production\n<b>Maintenance Friday</b>';
    banner$.next({ message, color: 'amber' });
    fixture.detectChanges();

    const banner = layout.querySelector('.instance-banner');
    expect(banner.textContent.trim()).toBe(message);
    expect(banner.querySelector('b')).toBeNull();
    expect(banner.previousElementSibling.tagName).toBe('APP-HEADER');
    expect(banner.nextElementSibling.tagName).toBe('APP-TOOLBAR');

    banner$.next(null);
    fixture.detectChanges();
    expect(layout.querySelector('.instance-banner')).toBeNull();
    expect(document.title).toBe(title);
  });
});
