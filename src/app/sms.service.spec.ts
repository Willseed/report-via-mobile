import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Platform } from '@angular/cdk/platform';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { composeSmsMessage } from './domain/sms-message.utils';
import { ZH_TW } from './i18n';
import { SmsService } from './sms.service';

function createService(platform: Partial<Platform> = {}) {
  const assign = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: Platform, useValue: { ANDROID: false, IOS: false, ...platform } },
      { provide: DOCUMENT, useValue: { location: { assign } } },
    ],
  });
  return { service: TestBed.inject(SmsService), assign };
}

describe('SmsService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds sms links for Android and iOS', () => {
    const rows: [Partial<Platform>, string, string, string][] = [
      [{ ANDROID: true }, '0912345678', 'Hello', 'sms:0912345678?body=Hello'],
      [{ IOS: true }, '0912345678', 'Hello', 'sms:0912345678&body=Hello'],
      [{ ANDROID: true }, '+886-912-345-678', 'Hi', 'sms:+886912345678?body=Hi'],
      [
        { ANDROID: true },
        '0912345678',
        'Hello World & Goodbye',
        'sms:0912345678?body=Hello%20World%20%26%20Goodbye',
      ],
      [{ ANDROID: true }, '0912345678', 'Hello\nWorld', 'sms:0912345678?body=Hello%20World'],
      [{ ANDROID: true }, '0912345678', '', 'sms:0912345678?body='],
      [
        { IOS: true },
        '0912345678',
        '臺北市\n信義區，請派員處理',
        `sms:0912345678&body=${encodeURIComponent('臺北市 信義區，請派員處理')}`,
      ],
      [{ IOS: true }, '0912345678', '', 'sms:0912345678&body='],
    ];
    for (const [platform, phone, body, expected] of rows) {
      expect(createService(platform).service.generateSmsLink(phone, body)).toBe(expected);
    }

    const message = composeSmsMessage({
      address: '臺北市{violation}$&\n信義區',
      violation: "違停{address}$$$`$'",
      licensePlate: '{plateSegment}$&',
    });
    const expectedBody =
      "臺北市{violation}$& 信義區，有違停{address}$$$`$'，車牌號碼：{plateSegment}$&，請派員處理";
    for (const [platform, separator] of [
      [{ ANDROID: true }, '?'],
      [{ IOS: true }, '&'],
    ] as const) {
      const link = createService(platform).service.generateSmsLink('0912345678', message);
      expect(link).toBe(`sms:0912345678${separator}body=${encodeURIComponent(expectedBody)}`);
      expect(decodeURIComponent(link.split(`${separator}body=`)[1])).toBe(expectedBody);
    }
  });

  it('opens the composer and blocks oversized iOS messages', () => {
    const android = createService({ ANDROID: true });
    android.service.sendSms('0912345678', 'Hello');
    expect(android.assign).toHaveBeenCalledWith('sms:0912345678?body=Hello');

    const ios = createService({ IOS: true });
    ios.service.sendSms('+886-912-345-678', '臺北市\n信義區，請派員處理');
    expect(ios.assign).toHaveBeenCalledWith(
      `sms:+886912345678&body=${encodeURIComponent('臺北市 信義區，請派員處理')}`,
    );

    const empty = createService({ ANDROID: true });
    empty.service.sendSms('0912345678', '');
    expect(empty.assign).toHaveBeenCalledWith('sms:0912345678?body=');

    const alertSpy = vi.fn();
    vi.stubGlobal('alert', alertSpy);
    const limited = createService({ IOS: true });
    expect(limited.service.openSmsComposer('0912345678', '警'.repeat(1600))).toBe(false);
    expect(alertSpy).toHaveBeenCalledWith(ZH_TW.smsForm.iosLengthWarning);
    expect(limited.assign).not.toHaveBeenCalled();
    expect(limited.service.openSmsComposer('0912345678', '警')).toBe(true);
  });

  it('treats only non-mobile platforms as desktop', () => {
    expect(createService().service.isDesktop()).toBe(true);
    expect(createService({ ANDROID: true }).service.isDesktop()).toBe(false);
    expect(createService({ IOS: true }).service.isDesktop()).toBe(false);
    expect(createService({ ANDROID: true, isBrowser: false }).service.isDesktop()).toBe(false);
  });
});
