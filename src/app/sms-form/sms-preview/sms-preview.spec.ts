import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SMS_CHAR_LIMIT, SmsPreview } from './sms-preview';

describe('SmsPreview', () => {
  let fixture: ComponentFixture<SmsPreview>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SmsPreview] });
    fixture = TestBed.createComponent(SmsPreview);
  });

  function show(message: string): HTMLElement {
    fixture.componentRef.setInput('message', message);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('renders the bubble, count, and over-limit warning', () => {
    expect(fixture.componentInstance).toBeTruthy();
    expect(show('').querySelector('.sms-preview')).toBeNull();

    const host = show('測試');
    expect(host.querySelector('.sms-bubble')?.textContent?.trim()).toBe('測試');
    expect(host.querySelector('.sms-char-count')?.textContent?.trim()).toBe(
      `2 / ${SMS_CHAR_LIMIT} 字`,
    );
    expect(host.querySelector('.sms-length-warning')).toBeNull();
    expect(fixture.componentInstance['overLimit']()).toBe(false);

    show('字'.repeat(SMS_CHAR_LIMIT));
    expect(fixture.componentInstance['overLimit']()).toBe(false);
    expect(fixture.nativeElement.querySelector('.sms-length-warning')).toBeNull();

    const over = show('字'.repeat(SMS_CHAR_LIMIT + 1));
    expect(fixture.componentInstance['overLimit']()).toBe(true);
    expect(over.querySelector('.sms-length-warning')?.getAttribute('role')).toBe('alert');
    expect(over.querySelector('.sms-char-count')?.classList.contains('over-limit')).toBe(true);
  });
});
