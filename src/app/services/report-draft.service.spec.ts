import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POLICE_STATIONS } from '../police-stations';
import { LocationResolverService } from './location-resolver.service';
import { ReportDraftService } from './report-draft.service';
import { ReportFormService } from './report-form.service';

const ADDRESS = '臺北市信義區信義路五段7號';
const VIOLATION = '汽車於紅線停車';
const MANUAL = '國道服務區停車場';

describe('ReportDraftService', () => {
  let draft: ReportDraftService;
  let form: ReportFormService;
  const location = { clearAddressDebounce: vi.fn(), resetLocationState: vi.fn() };

  beforeEach(() => {
    location.clearAddressDebounce.mockReset();
    location.resetLocationState.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: LocationResolverService, useValue: location }],
    });
    draft = TestBed.inject(ReportDraftService);
    form = TestBed.inject(ReportFormService);
  });

  it('builds submit data from the selected station and can reset it', () => {
    expect(form.addressForm.address().touched()).toBe(false);
    draft.touchAllFields();
    expect(form.addressForm.address().touched()).toBe(true);
    expect(form.violationForm.violation().touched()).toBe(true);
    expect(form.violationForm.licensePlate().touched()).toBe(true);
    expect(form.districtRequired()).toBe(true);

    form.setAddress(ADDRESS);
    form.setSelectedStation(POLICE_STATIONS[0]);
    draft.updateViolation(VIOLATION);
    draft.updateLicensePlate('abc-123!');
    expect(draft.isFormValid()).toBe(true);
    expect(draft.submitData()).toEqual({
      stationName: POLICE_STATIONS[0].stationName,
      phoneNumber: POLICE_STATIONS[0].phoneNumber,
      message: `${ADDRESS}，有${VIOLATION}，車牌號碼：ABC123，請派員處理`,
      licensePlate: 'ABC123',
    });

    form.setAddress(MANUAL);
    form.setSelectedStation(POLICE_STATIONS[5]);
    draft.updateLicensePlate('');
    expect(draft.submitData()).toEqual({
      stationName: POLICE_STATIONS[5].stationName,
      phoneNumber: POLICE_STATIONS[5].phoneNumber,
      message: `${MANUAL}，有${VIOLATION}，請派員處理`,
      licensePlate: undefined,
    });

    draft.resetForm();
    expect(form.address()).toBe('');
    expect(form.station()).toBeNull();
    expect(draft.selectedViolation()).toBe('');
    expect(draft.licensePlate()).toBe('');
    expect(draft.smsMessage()).toBe('');
    expect(location.clearAddressDebounce).toHaveBeenCalledOnce();
    expect(location.resetLocationState).toHaveBeenCalledOnce();
  });
});
