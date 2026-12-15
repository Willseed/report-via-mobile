import { provideHttpClient } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOMINATIM_USER_AGENT } from '../../app.config';
import { ReportDraftService } from '../../services/report-draft.service';
import {
  LICENSE_PLATE_MAX_LENGTH,
  VIOLATION_FILTER_DEBOUNCE_MS,
  VIOLATION_MAX_LENGTH,
  ViolationInput,
} from './violation-input';

function inputEvent(value: string): Event {
  return { target: { value } } as unknown as Event;
}

describe('ViolationInput', () => {
  let fixture: ComponentFixture<ViolationInput>;
  let component: ViolationInput;
  let draft: ReportDraftService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [ViolationInput],
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        { provide: NOMINATIM_USER_AGENT, useValue: 'report-via-mobile (https://tools.pylot.dev)' },
      ],
    });
    fixture = TestBed.createComponent(ViolationInput);
    component = fixture.componentInstance;
    draft = TestBed.inject(ReportDraftService);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('validates the violation, filters choices, and sanitizes the license plate', () => {
    expect(component.violation()).toBe('');
    expect(component.licensePlate()).toBe('');
    expect(component['violationForm'].violation().invalid()).toBe(true);
    component['violationForm'].violation().value.set('字'.repeat(VIOLATION_MAX_LENGTH + 1));
    expect(component['violationForm'].violation().invalid()).toBe(true);

    component['onViolationInput'](inputEvent('汽車於紅線停車'));
    vi.advanceTimersByTime(VIOLATION_FILTER_DEBOUNCE_MS);
    expect(component.violation()).toBe('汽車於紅線停車');
    expect(component.valid()).toBe(true);

    component['onViolationInput'](inputEvent('<測試>'));
    vi.advanceTimersByTime(VIOLATION_FILTER_DEBOUNCE_MS);
    expect(component.violation()).toBe('<測試>');
    expect(component['violationForm'].violation().value()).toBe('<測試>');

    draft.updateViolationFilter('紅線');
    expect(component['filteredViolations']().every((value) => value.includes('紅線'))).toBe(true);
    draft.updateViolationFilter('行人穿越道');
    expect(component['filteredViolations']()).toEqual([
      '汽車於人行道、行人穿越道違規臨停',
      '機車於人行道、行人穿越道違規臨停',
    ]);
    draft.updateViolationFilter('汽車於紅線停車');
    expect(component['filteredViolations']()).toEqual(component['violationTypes']);

    expect(component['showLicensePlate']()).toBe(false);
    component['toggleLicensePlate']();
    expect(component['showLicensePlate']()).toBe(true);
    component['onLicensePlateInput'](inputEvent('abc-123!'));
    expect(component.licensePlate()).toBe('ABC123');
    component['violationForm'].licensePlate().value.set('A'.repeat(LICENSE_PLATE_MAX_LENGTH + 1));
    expect(component['violationForm'].licensePlate().invalid()).toBe(true);
    component['violationForm'].licensePlate().value.set('ABC123');
    expect(component['violationForm'].licensePlate().valid()).toBe(true);
    component['clearLicensePlate']();
    expect(component.licensePlate()).toBe('');
    expect(component['showLicensePlate']()).toBe(false);

    component.markAsTouched();
    expect(component['violationForm'].violation().touched()).toBe(true);
    expect(component['violationForm'].licensePlate().touched()).toBe(true);

    component['onViolationInput'](inputEvent('紅'));
    component['violationForm'].violation().value.set('汽車於紅線停車');
    component['onViolationChange']();
    vi.advanceTimersByTime(VIOLATION_FILTER_DEBOUNCE_MS + 1);
    expect(component['violationFilter']()).toBe('汽車於紅線停車');

    component['onViolationInput'](inputEvent('機車'));
    component['onViolationChange']('機車並排停車');
    vi.advanceTimersByTime(VIOLATION_FILTER_DEBOUNCE_MS + 1);
    expect(component.violation()).toBe('機車並排停車');
    expect(component['violationFilter']()).toBe('機車並排停車');

    component['onViolationInput'](inputEvent('紅'));
    fixture.destroy();
    vi.advanceTimersByTime(VIOLATION_FILTER_DEBOUNCE_MS + 1);
    expect(component.violation()).toBe('機車並排停車');
  });
});
