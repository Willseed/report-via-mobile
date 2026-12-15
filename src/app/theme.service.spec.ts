import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeService } from './theme.service';

function createService(): ThemeService {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({});
  return TestBed.inject(ThemeService);
}

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.removeProperty('color-scheme');
    document.body.style.removeProperty('color-scheme');
  });

  it('loads, toggles, and applies the stored preference', () => {
    expect(createService().preference()).toBe('auto');
    localStorage.setItem('theme-preference', 'dark');
    expect(createService().preference()).toBe('dark');
    localStorage.setItem('theme-preference', 'invalid');
    const service = createService();
    expect(service.preference()).toBe('auto');

    service.preference.set('light');
    service.toggle();
    expect(service.preference()).toBe('dark');
    expect(service.isDark()).toBe(true);
    service.toggle();
    expect(service.preference()).toBe('light');
    expect(service.isDark()).toBe(false);

    service.preference.set('dark');
    TestBed.flushEffects();
    expect(localStorage.getItem('theme-preference')).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('color-scheme')).toBe('dark');
    expect(document.body.style.getPropertyValue('color-scheme')).toBe('dark');

    service.preference.set('light');
    TestBed.flushEffects();
    expect(document.documentElement.style.getPropertyValue('color-scheme')).toBe('light');
    service.preference.set('auto');
    TestBed.flushEffects();
    expect(document.documentElement.style.getPropertyValue('color-scheme')).toBe('light dark');
    expect(typeof service.isDark()).toBe('boolean');
  });
});
