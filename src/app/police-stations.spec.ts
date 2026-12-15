import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import type { AddressNormalizationRule } from './i18n/address-normalization';
import {
  District,
  POLICE_STATIONS,
  StationLookupService,
  findStationByAddress,
  normalizeAddress,
} from './police-stations';

describe('police stations', () => {
  it('normalizes Taiwanese addresses', () => {
    expect(normalizeAddress('台北市信義區')).toBe('臺北市信義區');
    expect(normalizeAddress('110 臺北市信義區')).toBe('臺北市信義區');
    expect(normalizeAddress('台灣台北市')).toBe('臺北市');
    expect(normalizeAddress('中華民國臺北市')).toBe('臺北市');
    expect(normalizeAddress('Taiwan臺北市')).toBe('臺北市');
    expect(normalizeAddress('ROC臺北市')).toBe('臺北市');
    expect(normalizeAddress('  臺北市  ')).toBe('臺北市');
    expect(normalizeAddress('')).toBe('');
    expect(normalizeAddress(normalizeAddress('  台灣台北市  '))).toBe('臺北市');
    const customRules: AddressNormalizationRule[] = [{ pattern: /foo/g, replacement: 'bar' }];
    expect(normalizeAddress('foo123', customRules)).toBe('bar123');
  });

  it('finds a station from an address without confusing adjacent cities', () => {
    expect(findStationByAddress('臺北市信義區信義路五段7號')?.district).toBe(District.Taipei);
    expect(findStationByAddress('臺北市信義區信義路五段7號')?.stationName).toBe('臺北市政府警察局');
    expect(findStationByAddress('台中市西區')?.district).toBe(District.Taichung);
    expect(findStationByAddress('東京都渋谷区')).toBeNull();
    expect(findStationByAddress('國道服務區停車場')).toBeNull();
    expect(findStationByAddress('新北市三重區重新路，鄰近臺北市交界')?.district).toBe(
      District.NewTaipei,
    );
    expect(findStationByAddress('臺北市信義區；備註：車輛往新北市方向移動')?.district).toBe(
      District.Taipei,
    );
    expect(findStationByAddress('110 Taiwan 台北市信義區信義路五段7號')?.district).toBe(
      District.Taipei,
    );
    expect(findStationByAddress('110 臺北市信義區')?.district).toBe(District.Taipei);
    for (const station of POLICE_STATIONS) {
      expect(findStationByAddress(`${station.district}某路100號`)?.district).toBe(station.district);
    }
  });

  it('memoizes station lookup hits and misses', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(StationLookupService);
    const taipei = service.findStation('臺北市信義區信義路五段7號');
    expect(taipei?.district).toBe(District.Taipei);
    expect(service.findStation('臺北市信義區信義路五段7號')).toBe(taipei);
    expect(service.findStation('高雄市前鎮區')?.district).toBe(District.Kaohsiung);
    const missing = service.findStation('unknown');
    expect(missing).toBeNull();
    expect(service.findStation('unknown')).toBe(missing);
  });
});
