import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOMINATIM_USER_AGENT } from './app.config';
import {
  GEOCODE_CIRCUIT_OPEN_MSG,
  GEOCODE_RATE_LIMITED_MSG,
  GEOCODE_SERVICE_UNAVAILABLE_MSG,
  GeocodingService,
} from './geocoding.service';
import { ZH_TW } from './i18n';

const UA = 'report-via-mobile (https://tools.pylot.dev)';
const SERVER_ERROR = { status: 500, statusText: 'Server Error' };
const TAIPEI = { display_name: '臺北市', address: { city: '臺北市' } };

function geoError(code: number): GeolocationPositionError {
  return { code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' };
}

function nominatim(http: HttpTestingController) {
  return http.expectOne((request) => request.url.includes('nominatim'));
}

describe('GeocodingService', () => {
  let service: GeocodingService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NOMINATIM_USER_AGENT, useValue: UA },
      ],
    });
    service = TestBed.inject(GeocodingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function failLookup(
    lat: number,
    error: { status: number; statusText: string },
    message: string,
  ): Promise<void> {
    const promise = service.reverseGeocode(lat, 121);
    nominatim(http).flush('Error', error);
    await vi.advanceTimersByTimeAsync(1000);
    nominatim(http).flush('Error', error);
    await expect(promise).rejects.toThrow(message);
  }

  it('resolves a position, falls back to high accuracy, and maps geolocation errors', async () => {
    const position = { coords: { latitude: 25.033, longitude: 121.565 } } as GeolocationPosition;
    const success = vi.fn((resolve: PositionCallback) => { resolve(position); });
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: success } });
    await expect(service.getCurrentPosition()).resolves.toBe(position);
    expect(success).toHaveBeenCalledTimes(1);

    const fallback = vi.fn(
      (resolve: PositionCallback, reject: PositionErrorCallback, options?: PositionOptions) => {
        if (options?.enableHighAccuracy) resolve(position);
        else reject(geoError(3));
      },
    );
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: fallback } });
    await expect(service.getCurrentPosition()).resolves.toBe(position);
    expect(fallback).toHaveBeenCalledTimes(2);

    for (const [code, message, calls] of [
      [1, ZH_TW.geocoding.permissionDenied, 1],
      [2, ZH_TW.geocoding.positionUnavailable, 2],
      [3, ZH_TW.geocoding.timeout, 2],
      [99, ZH_TW.geocoding.defaultError, 2],
    ] as const) {
      const spy = vi.fn((_resolve: PositionCallback, reject: PositionErrorCallback) => {
        reject(geoError(code));
      });
      vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: spy } });
      await expect(service.getCurrentPosition()).rejects.toThrow(message);
      expect(spy).toHaveBeenCalledTimes(calls);
    }

    vi.stubGlobal('navigator', {});
    await expect(service.getCurrentPosition()).rejects.toThrow(ZH_TW.geocoding.browserNotSupported);
  });

  it('formats addresses, sends the user agent, and reuses the nearby cache', async () => {
    for (const [lat, lon] of [
      [91, 121],
      [-91, 121],
      [Number.NaN, 121],
      [25, 181],
      [25, -181],
      [25, Infinity],
    ] as const) {
      await expect(service.reverseGeocode(lat, lon)).rejects.toThrow(
        ZH_TW.geocoding.invalidCoordinates,
      );
    }

    const samples: [number, number, object, string][] = [
      [
        25.033,
        121.565,
        {
          display_name: '7號, 信義路五段, 信義區, 臺北市, 110, 臺灣',
          address: { house_number: '7號', road: '信義路五段', suburb: '信義區', city: '臺北市' },
        },
        '臺北市信義區信義路五段7號',
      ],
      [
        24.859,
        121.823,
        {
          display_name: '中正路100號, 頭城鎮, 宜蘭縣, 臺灣',
          address: { house_number: '100號', road: '中正路', town: '頭城鎮', county: '宜蘭縣' },
        },
        '宜蘭縣頭城鎮中正路100號',
      ],
      [23.5, 121, { display_name: '某個地方, 臺灣', address: {} }, '某個地方, 臺灣'],
    ];
    for (const [lat, lon, body, expected] of samples) {
      const promise = service.reverseGeocode(lat, lon);
      const request = nominatim(http);
      if (lat === 25.033) {
        expect(request.request.method).toBe('GET');
        expect(request.request.url).toContain('addressdetails=1');
        expect(request.request.headers.get('User-Agent')).toBe(UA);
      }
      request.flush(body);
      await expect(promise).resolves.toBe(expected);
    }

    const empty = service.reverseGeocode(23.6, 121);
    nominatim(http).flush({});
    await expect(empty).rejects.toThrow(ZH_TW.geocoding.parseError);

    const cached = { display_name: '臺北市信義區', address: { city: '臺北市', suburb: '信義區' } };
    const first = service.reverseGeocode(21.03301, 121.56501);
    nominatim(http).flush(cached);
    await expect(first).resolves.toBe('臺北市信義區');
    await expect(service.reverseGeocode(21.03304, 121.56504)).resolves.toBe('臺北市信義區');
    http.expectNone((request) => request.url.includes('nominatim'));
  });

  it('retries once, skips the cache after a failure, and logs the status without coordinates', async () => {
    vi.useFakeTimers();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await failLookup(25.033, SERVER_ERROR, ZH_TW.geocoding.queryFailed);
    expect(logged).toHaveBeenCalledWith('Geocoding error:', 500);
    expect(JSON.stringify(logged.mock.calls)).not.toContain('25.033');

    const retried = service.reverseGeocode(25.04, 121.565);
    nominatim(http).flush('Error', SERVER_ERROR);
    await vi.advanceTimersByTimeAsync(1000);
    nominatim(http).flush(TAIPEI);
    await expect(retried).resolves.toBe('臺北市');

    const again = service.reverseGeocode(25.033, 121.565);
    nominatim(http).flush(TAIPEI);
    await expect(again).resolves.toBe('臺北市');
  });

  it('fails a lookup that times out on both attempts', async () => {
    vi.useFakeTimers();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const promise = service.reverseGeocode(25.8, 121.2);
    const rejection = expect(promise).rejects.toThrow(ZH_TW.geocoding.queryFailed);
    nominatim(http);
    await vi.advanceTimersByTimeAsync(8000);
    await vi.advanceTimersByTimeAsync(1000);
    nominatim(http);
    await vi.advanceTimersByTimeAsync(8000);
    await rejection;
    expect(logged).toHaveBeenCalledWith('Geocoding error:', 'request_failed');
  });

  it('opens the circuit after three failures and allows a probe after the cooldown', async () => {
    vi.useFakeTimers();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(service.fallbackToManualInput()).toBe(false);
    for (let index = 0; index < 3; index += 1) {
      await failLookup(25 + index * 0.01, SERVER_ERROR, ZH_TW.geocoding.queryFailed);
    }
    expect(service.fallbackToManualInput()).toBe(true);
    await expect(service.reverseGeocode(26, 121)).rejects.toThrow(GEOCODE_CIRCUIT_OPEN_MSG);
    await expect(service.reverseGeocode(28, 121)).rejects.toThrow(GEOCODE_CIRCUIT_OPEN_MSG);
    http.expectNone((request) => request.url.includes('nominatim'));
    expect(logged).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(30_000);
    const probe = service.reverseGeocode(30, 121);
    nominatim(http).flush(TAIPEI);
    await expect(probe).resolves.toBe('臺北市');
    expect(service.fallbackToManualInput()).toBe(false);
  });

  it('opens the circuit immediately for rate limiting and service outages', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cases = [
      [429, 'Too Many Requests', GEOCODE_RATE_LIMITED_MSG, 18.1, 18.3],
      [503, 'Service Unavailable', GEOCODE_SERVICE_UNAVAILABLE_MSG, 18.4, 18.6],
    ] as const;
    for (const [status, statusText, message, lat, probeLat] of cases) {
      await failLookup(lat, { status, statusText }, message);
      expect(service.fallbackToManualInput()).toBe(true);
      await expect(service.reverseGeocode(lat + 0.1, 121)).rejects.toThrow(
        GEOCODE_CIRCUIT_OPEN_MSG,
      );
      http.expectNone((request) => request.url.includes('nominatim'));
      await vi.advanceTimersByTimeAsync(30_000);
      const probe = service.reverseGeocode(probeLat, 121);
      nominatim(http).flush(TAIPEI);
      await expect(probe).resolves.toBe('臺北市');
      expect(service.fallbackToManualInput()).toBe(false);
    }
  });

  it('evicts the oldest cache entry after one hundred lookups', async () => {
    for (let index = 0; index < 100; index += 1) {
      const promise = service.reverseGeocode(20 + index * 0.01, 121);
      nominatim(http).flush({ display_name: `地址${index}`, address: { city: `城市${index}` } });
      await promise;
    }
    const added = service.reverseGeocode(30, 121);
    nominatim(http).flush({ display_name: '新地址', address: { city: '新城市' } });
    await added;
    const evicted = service.reverseGeocode(20, 121);
    nominatim(http).flush({ display_name: '舊地址', address: { city: '舊城市' } });
    await expect(evicted).resolves.toBe('舊城市');
  });
});
