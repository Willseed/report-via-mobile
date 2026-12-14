import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, type ConfirmDialogData } from './confirm-dialog';

const DATA: ConfirmDialogData = {
  stationName: '臺北市政府警察局',
  phoneNumber: '0911510914',
  message: '臺北市信義區信義路五段7號，有汽車於紅線停車，請派員處理',
};

describe('ConfirmDialog', () => {
  let fixture: ComponentFixture<ConfirmDialog>;
  const dialogRef = { close: vi.fn() };

  beforeEach(async () => {
    dialogRef.close.mockReset();
    await TestBed.configureTestingModule({
      imports: [ConfirmDialog],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: DATA },
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ConfirmDialog);
    fixture.detectChanges();
  });

  function show(data: ConfirmDialogData): string {
    const next = TestBed.createComponent(ConfirmDialog);
    Object.defineProperty(next.componentInstance, 'data', { value: data });
    next.detectChanges();
    return next.nativeElement.textContent as string;
  }

  it('shows the draft and closes with the selected action', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('確認開啟簡訊草稿');
    expect(text).toContain(DATA.stationName);
    expect(text).toContain(DATA.phoneNumber);
    expect(text).toContain(DATA.message);
    expect(text).not.toContain('車牌號碼');
    expect(text).toContain('開啟簡訊 App');
    expect(text).toContain('取消');

    fixture.componentInstance['confirm']();
    expect(dialogRef.close).toHaveBeenCalledWith(true);
    fixture.componentInstance['cancel']();
    expect(dialogRef.close).toHaveBeenCalledWith(false);

    const plated = show({ ...DATA, licensePlate: 'ABC1234' });
    expect(plated).toContain('車牌號碼');
    expect(plated).toContain('ABC1234');
    const warned = show({ ...DATA, warnings: ['尚未送出', '非官方'] });
    expect(warned).toContain('提醒');
    expect(warned).toContain('尚未送出');
    expect(warned).toContain('非官方');
  });
});
