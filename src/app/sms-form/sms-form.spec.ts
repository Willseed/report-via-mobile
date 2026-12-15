import { signal } from '@angular/core';
import {
  ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SmsForm } from './sms-form';
import { GeocodingService } from '../geocoding.service';
import { ReportDraftService } from '../services/report-draft.service';
import { LocationWorkflowService } from '../services/location-workflow.service';
import { SmsSubmissionService } from '../services/sms-submission.service';
import { POLICE_STATIONS } from '../police-stations';

const VALID_ADDRESS = '臺北市信義區信義路五段7號';
const VALID_VIOLATION = '汽車於紅線停車';

function query<T extends Element>(fixture: ComponentFixture<SmsForm>, selector: string): T | null {
  return fixture.nativeElement.querySelector(selector);
}

async function renderForm(isDesktop: boolean): Promise<{
  fixture: ComponentFixture<SmsForm>;
  submit: ReturnType<typeof vi.fn>;
}> {
  const submit = vi.fn().mockResolvedValue(undefined);
  await TestBed.configureTestingModule({
    imports: [SmsForm],
    deferBlockBehavior: DeferBlockBehavior.Manual,
    providers: [
      {
        provide: SmsSubmissionService,
        useValue: { isDesktop: signal(isDesktop).asReadonly(), submit },
      },
      {
        provide: GeocodingService,
        useValue: {
          getCurrentPosition: vi.fn(),
          reverseGeocode: vi.fn(),
          fallbackToManualInput: signal(false),
        },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(SmsForm);
  fixture.detectChanges();
  for (const block of await fixture.getDeferBlocks()) {
    await block.render(DeferBlockState.Complete);
  }
  fixture.detectChanges();
  return { fixture, submit };
}

describe('SmsForm', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('submits through SmsSubmissionService and shows the public page copy', async () => {
    const { fixture, submit } = await renderForm(false);
    const text = fixture.nativeElement.textContent as string;

    await fixture.componentInstance['sendSms']();

    expect(submit).toHaveBeenCalledOnce();
    expect(text).toContain('支援地區與適用情境');
    expect(text).toContain('常見問題');
    expect(text).toContain('這個網站會自動幫我報案嗎');
    expect(query(fixture, 'details.disclaimer')?.textContent).toContain('免責聲明');
    expect(query(fixture, '.desktop-warning')).toBeNull();
    expect(query<HTMLButtonElement>(fixture, 'button[mat-flat-button]')?.disabled).toBe(false);
  });

  it('shows the desktop warning, QR code, and a disabled send button', async () => {
    const { fixture } = await renderForm(true);
    const link = query<HTMLAnchorElement>(fixture, '.desktop-link-container a');
    const qrCode = query<HTMLImageElement>(fixture, '#desktop-qr-tooltip img');

    expect(query(fixture, '.desktop-warning')?.textContent).toContain(
      '簡訊連結可能無法在桌面瀏覽器上使用',
    );
    expect(link?.href).toBe('https://tools.pylot.dev/');
    expect(link?.getAttribute('aria-describedby')).toBe('desktop-qr-tooltip');
    expect(qrCode?.getAttribute('src')).toBe('tools-pylot-dev-qr.svg');
    expect(query<HTMLButtonElement>(fixture, 'button[mat-flat-button]')?.disabled).toBe(true);
  });

  it('warns and disables send when the selected district does not match the address', async () => {
    const { fixture } = await renderForm(false);
    const workflow = TestBed.inject(LocationWorkflowService);
    const draft = TestBed.inject(ReportDraftService);
    const kaohsiung = POLICE_STATIONS.find((station) => station.district === '高雄市');

    workflow.updateManualAddress(VALID_ADDRESS);
    workflow.updateStation(kaohsiung ?? null);
    draft.updateViolation(VALID_VIOLATION);
    fixture.detectChanges();

    expect(query(fixture, '.district-mismatch-warning')).not.toBeNull();
    expect(query<HTMLButtonElement>(fixture, 'button[mat-flat-button]')?.disabled).toBe(true);
    expect(query(fixture, '.sms-bubble')?.textContent).toContain(VALID_ADDRESS);
  });
});
