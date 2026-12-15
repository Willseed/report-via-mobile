import { TestBed } from '@angular/core/testing';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { SwUpdate, type UnrecoverableStateEvent, type VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { PwaUpdateService } from './pwa-update.service';

const READY: VersionEvent = {
  type: 'VERSION_READY',
  currentVersion: { hash: 'abc' },
  latestVersion: { hash: 'def' },
};

function settleLazySnackBar(): Promise<void> {
  return import('@angular/material/snack-bar').then(
    () => new Promise((resolve) => setTimeout(resolve, 0)),
  );
}

function setup(options: { isEnabled?: boolean; activateUpdate?: ReturnType<typeof vi.fn> } = {}) {
  const versionUpdates$ = new Subject<VersionEvent>();
  const unrecoverable$ = new Subject<UnrecoverableStateEvent>();
  const action$ = new Subject<void>();
  const activateUpdate = options.activateUpdate ?? vi.fn().mockResolvedValue(undefined);
  const open = vi.fn().mockReturnValue({
    onAction: () => action$,
  } as unknown as MatSnackBarRef<TextOnlySnackBar>);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SwUpdate,
        useValue: {
          isEnabled: options.isEnabled ?? true,
          versionUpdates: versionUpdates$,
          unrecoverable: unrecoverable$,
          activateUpdate,
        },
      },
      { provide: MatSnackBar, useValue: { open } },
    ],
  });
  return {
    service: TestBed.inject(PwaUpdateService),
    versionUpdates$,
    unrecoverable$,
    action$,
    activateUpdate,
    open,
  };
}

describe('PwaUpdateService', () => {
  it('shows an update action and reloads after it is accepted', async () => {
    const ready = setup();
    expect(ready.service).toBeTruthy();
    ready.service.init();
    ready.versionUpdates$.next(READY);
    await vi.waitFor(() => {
      expect(ready.open).toHaveBeenCalledWith('有新版本可用', '更新', { duration: 0 });
    });
    ready.action$.next();
    await vi.waitFor(() => expect(ready.activateUpdate).toHaveBeenCalled());

    const failed = setup({ activateUpdate: vi.fn().mockRejectedValue(new Error('SW error')) });
    failed.service.init();
    failed.versionUpdates$.next(READY);
    await vi.waitFor(() => expect(failed.open).toHaveBeenCalled());
    failed.action$.next();
    await vi.waitFor(() => {
      expect(failed.open).toHaveBeenCalledWith('更新失敗，請重新整理頁面', '', { duration: 5000 });
    });
  });

  it('reports install failures and unrecoverable states, and ignores other events', async () => {
    const disabled = setup({ isEnabled: false });
    disabled.service.init();
    disabled.versionUpdates$.next(READY);

    const detected = setup();
    detected.service.init();
    detected.versionUpdates$.next({ type: 'VERSION_DETECTED', version: { hash: 'def' } });
    await settleLazySnackBar();
    expect(disabled.open).not.toHaveBeenCalled();
    expect(detected.open).not.toHaveBeenCalled();

    const installFailed = setup();
    installFailed.service.init();
    installFailed.versionUpdates$.next({
      type: 'VERSION_INSTALLATION_FAILED',
      version: { hash: 'def' },
      error: 'hash mismatch',
    });
    await vi.waitFor(() => {
      expect(installFailed.open).toHaveBeenCalledWith(
        '新版本安裝失敗，請稍後重新整理頁面再試',
        '',
        { duration: 5000 },
      );
    });

    const broken = setup();
    broken.service.init();
    broken.unrecoverable$.next({ type: 'UNRECOVERABLE_STATE', reason: 'hash mismatch' });
    await vi.waitFor(() => {
      expect(broken.open).toHaveBeenCalledWith('應用程式發生錯誤，將重新載入', '', {
        duration: 3000,
      });
    });
  });
});
