import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { EVENT, TelemetryService } from './telemetry.service';

describe('in-app storefront telemetry', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    spyOn(Storage.prototype, 'getItem').and.throwError('Storage denied');
    spyOn(Storage.prototype, 'setItem').and.throwError('Storage denied');
    spyOnProperty(document, 'referrer').and.returnValue('');
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('posts an Instagram landing and keeps the same session for subsequent events without storage', async () => {
    spyOnProperty(navigator, 'userAgent').and.returnValue('Mozilla/5.0 Instagram 359.0 Android');
    spyOnProperty(navigator, 'geolocation').and.throwError('Location denied');
    const service = TestBed.inject(TelemetryService);
    const http = TestBed.inject(HttpTestingController);
    await service.trackVisit('shop');
    const visit = http.expectOne(req => req.body.type === EVENT.STOREFRONT_VISIT);
    expect(visit.request.body.src).toBe('social');
    expect(visit.request.body.state).toBeUndefined();
    const session = visit.request.body.session_id;
    expect(session).toBeTruthy();
    visit.flush({});

    expect(service.markEntry()).toBeFalse();
    service.track('shop', EVENT.PRODUCT_VIEW);
    const view = http.expectOne(req => req.body.type === EVENT.PRODUCT_VIEW);
    expect(view.request.body.session_id).toBe(session);
    view.flush({});
  });

  it('does not label an unbranded WebView as social', () => {
    spyOnProperty(navigator, 'userAgent').and.returnValue('Mozilla/5.0 (Linux; Android; wv) Chrome/130');
    TestBed.inject(TelemetryService).track('shop', EVENT.PRODUCT_VIEW);
    const view = TestBed.inject(HttpTestingController).expectOne(req => req.body.type === EVENT.PRODUCT_VIEW);
    expect(view.request.body.src).toBeUndefined();
    view.flush({});
  });
});
