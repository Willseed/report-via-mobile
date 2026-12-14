import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeService } from '../theme.service';
import { ThemeToggle } from './theme-toggle';

describe('ThemeToggle', () => {
  let fixture: ComponentFixture<ThemeToggle>;
  let service: ThemeService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [ThemeToggle] });
    service = TestBed.inject(ThemeService);
    fixture = TestBed.createComponent(ThemeToggle);
    fixture.detectChanges();
  });

  function button(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button');
  }

  it('switches the icon, label, and theme', () => {
    expect(fixture.componentInstance).toBeTruthy();
    service.preference.set('light');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.theme-toggle-icon').textContent.trim()).toBe(
      'dark_mode',
    );
    expect(button().getAttribute('aria-label')).toBe('切換為深色模式');
    expect(button().getAttribute('title')).toBe('切換為深色模式');
    button().click();
    expect(service.preference()).toBe('dark');

    service.preference.set('dark');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.theme-toggle-icon').textContent.trim()).toBe(
      'light_mode',
    );
    expect(button().getAttribute('aria-label')).toBe('切換為淺色模式');
    expect(button().getAttribute('title')).toBe('切換為淺色模式');
  });
});
