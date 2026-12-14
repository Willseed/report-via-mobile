import { signal, type Signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { POLICE_STATIONS } from '../police-stations';
import { SmsService } from '../sms.service';
import { ConfirmDialog, type ConfirmDialogData } from '../sms-form/confirm-dialog';
import { ReportDraftService } from './report-draft.service';
import { SmsSubmissionService } from './sms-submission.service';

const VALID_MESSAGE = '臺北市信義區信義路五段7號，有汽車於紅線停車，請派員處理';
const VALID_PLATE = 'ABC1234';

interface DraftStub {
  readonly isFormValid: Signal<boolean>;
  readonly submitData: WritableSignal<ConfirmDialogData | null>;
  readonly touchAllFields: ReturnType<typeof vi.fn>;
}

function setup(
  options: {
    isFormValid?: boolean;
    submitData?: ConfirmDialogData | null;
    licensePlate?: string;
    dialogResult?: boolean | 'dismiss';
    isDesktop?: boolean;
  } = {},
) {
  const {
    isFormValid = true,
    submitData,
    licensePlate = '',
    dialogResult = true,
    isDesktop = false,
  } = options;
  const draft: DraftStub = {
    isFormValid: signal(isFormValid).asReadonly(),
    submitData: signal(
      submitData === undefined
        ? {
            stationName: POLICE_STATIONS[0].stationName,
            phoneNumber: POLICE_STATIONS[0].phoneNumber,
            message: VALID_MESSAGE,
            licensePlate: licensePlate || undefined,
          }
        : submitData,
    ),
    touchAllFields: vi.fn(),
  };
  const sms = { sendSms: vi.fn(), isDesktop: vi.fn().mockReturnValue(isDesktop) };
  const dialog = {
    open: vi.fn().mockReturnValue({
      afterClosed: () => of(dialogResult === 'dismiss' ? undefined : dialogResult),
    } as Partial<MatDialogRef<unknown>>),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: ReportDraftService, useValue: draft },
      { provide: SmsService, useValue: sms },
      { provide: MatDialog, useValue: dialog },
    ],
  });
  return { service: TestBed.inject(SmsSubmissionService), draft, sms, dialog };
}

describe('SmsSubmissionService', () => {
  it('sends after confirmation and keeps the desktop flag', async () => {
    const confirmed = setup();
    await confirmed.service.submit();
    expect(confirmed.dialog.open).toHaveBeenCalledWith(ConfirmDialog, {
      data: {
        stationName: POLICE_STATIONS[0].stationName,
        phoneNumber: POLICE_STATIONS[0].phoneNumber,
        message: VALID_MESSAGE,
        licensePlate: undefined,
        warnings: ['尚未送出', '非官方', '需使用者確認'],
      },
      width: '92vw',
      maxWidth: '400px',
    });
    expect(confirmed.sms.sendSms).toHaveBeenCalledWith(
      POLICE_STATIONS[0].phoneNumber,
      VALID_MESSAGE,
    );

    const plated = setup({ licensePlate: VALID_PLATE });
    await plated.service.submit();
    expect(plated.dialog.open).toHaveBeenCalledWith(
      ConfirmDialog,
      expect.objectContaining({
        data: expect.objectContaining({ licensePlate: VALID_PLATE }),
      }),
    );

    const desktop = setup({ isDesktop: true });
    expect(desktop.service.isDesktop()).toBe(true);
    expect(desktop.sms.isDesktop).toHaveBeenCalled();
  });

  it('does not send when confirmation is declined, the form is invalid, or the draft changes', async () => {
    for (const dialogResult of [false, 'dismiss'] as const) {
      const declined = setup({ dialogResult });
      await declined.service.submit();
      expect(declined.dialog.open).toHaveBeenCalled();
      expect(declined.sms.sendSms).not.toHaveBeenCalled();
    }

    const invalid = setup({ isFormValid: false });
    await invalid.service.submit();
    expect(invalid.draft.touchAllFields).toHaveBeenCalled();
    expect(invalid.dialog.open).not.toHaveBeenCalled();

    const missing = setup({ submitData: null });
    await missing.service.submit();
    expect(missing.draft.touchAllFields).not.toHaveBeenCalled();
    expect(missing.dialog.open).not.toHaveBeenCalled();

    const changed = setup();
    changed.dialog.open.mockImplementation(() => {
      changed.draft.submitData.set({
        stationName: POLICE_STATIONS[0].stationName,
        phoneNumber: POLICE_STATIONS[0].phoneNumber,
        message: '變更後的內容',
      });
      return { afterClosed: () => of(true) };
    });
    await changed.service.submit();
    expect(changed.sms.sendSms).not.toHaveBeenCalled();
  });
});
