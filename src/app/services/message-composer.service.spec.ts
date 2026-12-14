import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { District, POLICE_STATIONS, type PoliceStation } from '../police-stations';
import { MessageComposerService } from './message-composer.service';
import { ReportFormService } from './report-form.service';

const ADDRESS = '臺北市信義區信義路五段7號';
const VIOLATION = '汽車於紅線停車';

function stationFor(district: District): PoliceStation {
  const station = POLICE_STATIONS.find((candidate) => candidate.district === district);
  if (!station) throw new Error(`Missing station fixture: ${district}`);
  return station;
}

describe('MessageComposerService', () => {
  let composer: MessageComposerService;
  let form: ReportFormService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    composer = TestBed.inject(MessageComposerService);
    form = TestBed.inject(ReportFormService);
  });

  it('composes a message only when address, violation, and station are present', () => {
    expect(composer.pendingPreview()).toBe(false);
    form.setAddress(ADDRESS);
    form.setViolation(VIOLATION);
    expect(composer.composedMessage()).toBe('');
    expect(composer.pendingPreview()).toBe(true);

    form.setSelectedStation(stationFor(District.Taipei));
    expect(composer.pendingPreview()).toBe(false);
    expect(composer.composedMessage()).toBe(`${ADDRESS}，有${VIOLATION}，請派員處理`);
    form.setLicensePlate('abc-123');
    const message = composer.composedMessage();
    expect(message).toBe(`${ADDRESS}，有${VIOLATION}，車牌號碼：ABC123，請派員處理`);
    expect(message.split('，')).toEqual([
      ADDRESS,
      `有${VIOLATION}`,
      '車牌號碼：ABC123',
      '請派員處理',
    ]);

    form.resetForm();
    form.setAddress(ADDRESS);
    form.setSelectedStation(stationFor(District.Taipei));
    form.setLicensePlate('abc-123');
    expect(composer.composedMessage()).toBe('');

    const customViolation = '路口車輛違規停放';
    form.setViolation(customViolation);
    expect(form.violationTypes).not.toContain(customViolation);
    const custom = composer.composedMessage();
    expect(custom).toBe(`${ADDRESS}，有${customViolation}，車牌號碼：ABC123，請派員處理`);
    expect(custom).not.toMatch(/[<>]/);

    form.setSelectedStation(null);
    expect(composer.districtMismatch()).toBe(false);
    form.setSelectedStation(stationFor(District.Kaohsiung));
    expect(composer.stationFromAddress()?.district).toBe(District.Taipei);
    expect(composer.districtMismatch()).toBe(true);
    form.setSelectedStation(stationFor(District.Taipei));
    expect(composer.districtMismatch()).toBe(false);
    form.setAddress('國道服務區停車場');
    form.setSelectedStation(stationFor(District.Kaohsiung));
    expect(composer.stationFromAddress()).toBeNull();
    expect(composer.districtMismatch()).toBe(false);
  });
});
