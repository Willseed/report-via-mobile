import { TestBed } from '@angular/core/testing';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { PwaInstallService } from './pwa-install.service';

function installEvent(prompt: ReturnType<typeof vi.fn>, preventDefault = vi.fn()) {
  const event = new Event('beforeinstallprompt') as Event & { prompt: typeof prompt };
  event.prompt = prompt;
  Object.defineProperty(event, 'preventDefault', { value: preventDefault });
  return event;
}

describe('PwaInstallService', () => {
  let service: PwaInstallService;
  let open: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    open = vi.fn().mockReturnValue({
      onAction: () => new Subject<void>(),
    } as unknown as MatSnackBarRef<TextOnlySnackBar>);
    TestBed.configureTestingModule({ providers: [{ provide: MatSnackBar, useValue: { open } }] });
    service = TestBed.inject(PwaInstallService);
  });

  it('offers installation and clears the deferred prompt afterwards', async () => {
    expect(service).toBeTruthy();
    expect(service.canInstall()).toBeNull();
    await service.promptInstall();
    expect(service.canInstall()).toBeNull();

    service.init();
    const prevented = vi.fn();
    const accepted = installEvent(vi.fn().mockResolvedValue({ outcome: 'accepted' }), prevented);
    globalThis.dispatchEvent(accepted);
    expect(prevented).toHaveBeenCalled();
    expect(service.canInstall()).toBeTruthy();
    await vi.waitFor(() => {
      expect(open).toHaveBeenCalledWith('可將此應用安裝至主畫面', '安裝', { duration: 8000 });
    });
    await service.promptInstall();
    expect(accepted.prompt).toHaveBeenCalled();
    expect(service.canInstall()).toBeNull();

    const dismissed = installEvent(vi.fn().mockResolvedValue({ outcome: 'dismissed' }));
    globalThis.dispatchEvent(dismissed);
    await service.promptInstall();
    expect(service.canInstall()).toBeNull();
  });
});
