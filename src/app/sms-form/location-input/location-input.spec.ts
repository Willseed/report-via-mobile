import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { LocationInput, DISTRICT_SEARCH_DEBOUNCE_MS, ADDRESS_MAX_LENGTH } from './location-input';
import { GeocodingService } from '../../geocoding.service';
import { POLICE_STATIONS, District } from '../../police-stations';
import { ZH_TW } from '../../i18n';
import { LocationWorkflowService } from '../../services/location-workflow.service';

function fireAddressInput(component: LocationInput, value: string): void {
  component['onAddressInput']({ target: { value } } as unknown as Event);
}

function firePaste(component: LocationInput, value: string): void {
  component['onAddressPaste']({
    clipboardData: { getData: () => value },
  } as unknown as ClipboardEvent);
}

describe('LocationInput', () => {
  let fixture: ComponentFixture<LocationInput>;
  let component: LocationInput;
  let workflow: LocationWorkflowService;
  let geocoding: {
    getCurrentPosition: ReturnType<typeof vi.fn>;
    reverseGeocode: ReturnType<typeof vi.fn>;
    fallbackToManualInput: ReturnType<typeof signal<boolean>>;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    geocoding = {
      getCurrentPosition: vi.fn(),
      reverseGeocode: vi.fn(),
      fallbackToManualInput: signal(false),
    };
    TestBed.configureTestingModule({
      imports: [LocationInput],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: GeocodingService, useValue: geocoding },
      ],
    });
    fixture = TestBed.createComponent(LocationInput);
    component = fixture.componentInstance;
    workflow = TestBed.inject(LocationWorkflowService);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('validates address input and selects a matching district', () => {
    expect(component['address']()).toBe('');
    expect(component['district']()).toBeNull();
    expect(component.districtRequired()).toBe(false);

    fireAddressInput(component, '');
    component.markAsTouched();
    expect(component['addressForm'].address().valid()).toBe(false);

    fireAddressInput(component, '字'.repeat(ADDRESS_MAX_LENGTH + 1));
    expect(component['addressForm'].address().valid()).toBe(false);

    fireAddressInput(component, '某個不含行政區的地址');
    vi.advanceTimersByTime(DISTRICT_SEARCH_DEBOUNCE_MS);
    expect(component['address']()).toBe('某個不含行政區的地址');
    expect(component.valid()).toBe(false);

    fireAddressInput(component, '臺北市信義區信義路');
    vi.advanceTimersByTime(DISTRICT_SEARCH_DEBOUNCE_MS);
    expect(component['district']()?.district).toBe(District.Taipei);
    expect(component.valid()).toBe(true);

    const kaohsiung = POLICE_STATIONS.find((station) => station.district === District.Kaohsiung);
    if (!kaohsiung) throw new Error('missing Kaohsiung station');
    component['onDistrictChange'](kaohsiung);
    expect(component.districtMismatch()).toBe(true);
    workflow.updateStation(null);
    expect(component.districtMismatch()).toBe(false);
  });

  it('requires a district only after the field is touched', async () => {
    expect(component.districtRequired()).toBe(false);
    component.markAsTouched();
    await vi.advanceTimersByTimeAsync(0);
    expect(component.districtRequired()).toBe(true);
  });

  it('locates once, fills the address, and surfaces geolocation errors', async () => {
    let resolvePosition: ((value: unknown) => void) | undefined;
    geocoding.getCurrentPosition.mockReturnValue(
      new Promise((resolve) => {
        resolvePosition = resolve;
      }),
    );
    geocoding.reverseGeocode.mockResolvedValue('臺北市信義區信義路五段7號');

    const firstCall = component['locateUser']();
    const secondCall = component['locateUser']();
    expect(geocoding.getCurrentPosition).toHaveBeenCalledTimes(1);
    resolvePosition?.({ coords: { latitude: 25.033, longitude: 121.565 } });
    await firstCall;
    await secondCall;
    expect(component['address']()).toBe('臺北市信義區信義路五段7號');
    expect(component['district']()?.district).toBe(District.Taipei);
    expect(component['isLocating']()).toBe(false);

    geocoding.getCurrentPosition.mockRejectedValue(new Error('定位權限被拒絕'));
    await component['locateUser']();
    expect(component['locationError']()).toBe('定位權限被拒絕');
  });

  it('normalizes pasted addresses immediately and cancels a pending lookup', async () => {
    firePaste(component, '');
    expect(component['district']()).toBeNull();

    firePaste(component, '臺北市信義區信義路五段7號');
    await vi.advanceTimersByTimeAsync(0);
    expect(component['district']()?.district).toBe(District.Taipei);

    firePaste(component, '台灣臺中市西屯區某路');
    await vi.advanceTimersByTimeAsync(0);
    expect(component['address']()).toBe('臺中市西屯區某路');
    expect(component['district']()?.district).toBe(District.Taichung);

    fireAddressInput(component, '臺北');
    firePaste(component, '242 新北市新莊區某路');
    await vi.advanceTimersByTimeAsync(0);
    vi.advanceTimersByTime(DISTRICT_SEARCH_DEBOUNCE_MS + 50);
    expect(component['address']()).toBe('新北市新莊區某路');
    expect(component['district']()?.district).toBe(District.NewTaipei);
  });

  it('shows the manual-input hint only while geocoding is unavailable', () => {
    const hint = () => fixture.nativeElement.querySelector('.fallback-hint');
    expect(hint()).toBeNull();
    geocoding.fallbackToManualInput.set(true);
    fixture.detectChanges();
    expect(hint()?.textContent).toContain(ZH_TW.location.fallbackHint);
    geocoding.fallbackToManualInput.set(false);
    fixture.detectChanges();
    expect(hint()).toBeNull();
  });
});
