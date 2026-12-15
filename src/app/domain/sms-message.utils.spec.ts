import { describe, expect, it } from 'vitest';
import { ZH_TW } from '../i18n';
import { composeSmsMessage } from './sms-message.utils';

const ADDRESS = '臺北市信義區信義路五段7號';
const VIOLATION = '汽車於紅線停車';
const PLATE = 'ABC-1234';

describe('composeSmsMessage', () => {
  it('keeps the stable message format and treats replacement syntax as literal text', () => {
    expect(composeSmsMessage({ address: ADDRESS, violation: VIOLATION, licensePlate: PLATE })).toBe(
      `${ADDRESS}，有${VIOLATION}，車牌號碼：${PLATE}，請派員處理`,
    );
    for (const licensePlate of [undefined, '']) {
      expect(composeSmsMessage({ address: ADDRESS, violation: VIOLATION, licensePlate })).toBe(
        `${ADDRESS}，有${VIOLATION}，請派員處理`,
      );
    }
    for (const [licensePlates, segment] of [
      [['ABC-1234', 'XYZ-5678'], '，車牌號碼：ABC-1234、XYZ-5678'],
      [[], ''],
      [[''], '，車牌號碼：'],
    ] as const) {
      expect(
        composeSmsMessage({
          address: ADDRESS,
          violation: VIOLATION,
          licensePlate: 'IGNORED',
          licensePlates,
        }),
      ).toBe(`${ADDRESS}，有${VIOLATION}${segment}，請派員處理`);
    }
    expect(composeSmsMessage({ address: '', violation: '', licensePlate: '' })).toBe(
      '，有，請派員處理',
    );

    const address = '臺北市{violation}{plateSegment}$&\n';
    const violation = "違停{address}{plateSegment}$$$`$'";
    const licensePlates = ['{address}$&', '{violation}$$', '{plateSegment}$'] as const;
    expect(composeSmsMessage({ address, violation, licensePlates })).toBe(
      `${address}，有${violation}，車牌號碼：{address}$&、{violation}$$、{plateSegment}$，請派員處理`,
    );
  });

  it('replaces only the legal placeholders in the active template', () => {
    const original = ZH_TW.smsMessage.template;
    const setTemplate = (value: string) => {
      Object.defineProperty(ZH_TW.smsMessage, 'template', { configurable: true, value });
    };
    try {
      setTemplate('{plateSegment}|{address}|{violation}|{address}|{plateSegment}|{violation}');
      const address = '{violation}$&';
      const violation = '{plateSegment}$$';
      const licensePlate = '{address}$`';
      expect(composeSmsMessage({ address, violation, licensePlate })).toBe(
        `，車牌號碼：${licensePlate}|${address}|${violation}|${address}|，車牌號碼：${licensePlate}|${violation}`,
      );

      setTemplate("{unknown}|{Address}|{licensePlate}|{addressExtra}|{address}|$&|$$|$`|$'");
      expect(
        composeSmsMessage({ address: ADDRESS, violation: VIOLATION, licensePlate: PLATE }),
      ).toBe(`{unknown}|{Address}|{licensePlate}|{addressExtra}|${ADDRESS}|$&|$$|$\`|$'`);

      setTemplate('{address}{address}|{violation}{violation}|{plateSegment}{plateSegment}');
      expect(composeSmsMessage({ address: '', violation: '', licensePlate: '' })).toBe('||');
    } finally {
      setTemplate(original);
    }
  });
});
