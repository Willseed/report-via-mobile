import { TestBed } from '@angular/core/testing';
import { SwUpdate, UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { describe, it, expect, vi } from 'vitest';
import { Subject } from 'rxjs';
import { PwaUpdateService } from './pwa-update.service';

interface PwaUpdateTestContext {
  service: PwaUpdateService;
  versionUpdates$: Subject<VersionEvent>;
  unrecoverable$: Subject<UnrecoverableStateEvent>;
  snackBarSpy: { open: ReturnType<typeof vi.fn> };
  snackBarAction$: Subject<void>;
  activateUpdateSpy: ReturnType<typeof vi.fn>;
}

function setupPwaUpdateService(
  options: { isEnabled?: boolean; activateUpdate?: ReturnType<typeof vi.fn> } = {},
): PwaUpdateTestContext {
  const { isEnabled = true, activateUpdate } = options;
  const versionUpdates$ = new Subject<VersionEvent>();
  const unrecoverable$ = new Subject<UnrecoverableStateEvent>();
  const snackBarAction$ = new Subject<void>();
  const activateUpdateSpy = activateUpdate ?? vi.fn().mockResolvedValue(undefined);
  const snackBarSpy = {
    open: vi.fn().mockReturnValue({
      onAction: () => snackBarAction$,
    } as unknown as MatSnackBarRef<TextOnlySnackBar>),
  };

  TestBed.configureTestingModule({
    providers: [
      {
        provide: SwUpdate,
        useValue: {
          isEnabled,
          versionUpdates: versionUpdates$,
          unrecoverable: unrecoverable$,
          activateUpdate: activateUpdateSpy,
        },
      },
      { provide: MatSnackBar, useValue: snackBarSpy },
    ],
  });

  return {
    service: TestBed.inject(PwaUpdateService),
    versionUpdates$,
    unrecoverable$,
    snackBarSpy,
    snackBarAction$,
    activateUpdateSpy,
  };
}

describe('PwaUpdateService', () => {
  it('should be created', () => {
    const { service } = setupPwaUpdateService();
    expect(service).toBeTruthy();
  });

  it('should show snackbar when VERSION_READY event fires', async () => {
    const { service, versionUpdates$, snackBarSpy } = setupPwaUpdateService();
    service.init();

    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'abc' },
      latestVersion: { hash: 'def' },
    });

    await vi.waitFor(() => {
      expect(snackBarSpy.open).toHaveBeenCalledWith('有新版本可用', '更新', { duration: 0 });
    });
  });

  it('should not show snackbar for non-VERSION_READY events', async () => {
    const { service, versionUpdates$, snackBarSpy } = setupPwaUpdateService();
    service.init();

    versionUpdates$.next({ type: 'VERSION_DETECTED', version: { hash: 'def' } });
    await settleLazySnackBar();

    expect(snackBarSpy.open).not.toHaveBeenCalled();
  });

  it('should not subscribe when SwUpdate is disabled', async () => {
    const { service, versionUpdates$, snackBarSpy } = setupPwaUpdateService({ isEnabled: false });
    service.init();

    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'abc' },
      latestVersion: { hash: 'def' },
    });
    await settleLazySnackBar();

    expect(snackBarSpy.open).not.toHaveBeenCalled();
  });

  it('shows an error when a new version cannot be installed', async () => {
    const { service, versionUpdates$, snackBarSpy } = setupPwaUpdateService();
    service.init();

    versionUpdates$.next({
      type: 'VERSION_INSTALLATION_FAILED',
      version: { hash: 'def' },
      error: 'hash mismatch',
    });

    await vi.waitFor(() => {
      expect(snackBarSpy.open).toHaveBeenCalledWith(
        '新版本安裝失敗，請稍後重新整理頁面再試',
        '',
        { duration: 5000 },
      );
    });
  });

  it('should call activateUpdate on snackbar action', async () => {
    const { service, versionUpdates$, snackBarSpy, snackBarAction$, activateUpdateSpy } =
      setupPwaUpdateService();
    service.init();

    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'abc' },
      latestVersion: { hash: 'def' },
    });
    await vi.waitFor(() => {
      expect(snackBarSpy.open).toHaveBeenCalled();
    });

    snackBarAction$.next();
    await vi.waitFor(() => {
      expect(activateUpdateSpy).toHaveBeenCalled();
    });
  });

  it('should show error snackbar when activateUpdate fails', async () => {
    const { service, versionUpdates$, snackBarSpy, snackBarAction$ } = setupPwaUpdateService({
      activateUpdate: vi.fn().mockRejectedValue(new Error('SW error')),
    });
    service.init();

    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'abc' },
      latestVersion: { hash: 'def' },
    });
    await vi.waitFor(() => {
      expect(snackBarSpy.open).toHaveBeenCalled();
    });

    snackBarAction$.next();
    await vi.waitFor(() => {
      expect(snackBarSpy.open).toHaveBeenCalledWith('更新失敗，請重新整理頁面', '', {
        duration: 5000,
      });
    });
  });

  it('should show snackbar on unrecoverable state', async () => {
    const { service, unrecoverable$, snackBarSpy } = setupPwaUpdateService();
    service.init();

    unrecoverable$.next({ type: 'UNRECOVERABLE_STATE', reason: 'hash mismatch' });

    await vi.waitFor(() => {
      expect(snackBarSpy.open).toHaveBeenCalledWith('應用程式發生錯誤，將重新載入', '', {
        duration: 3000,
      });
    });
  });
});

function settleLazySnackBar(): Promise<void> {
  return import('@angular/material/snack-bar').then(
    () => new Promise((resolve) => setTimeout(resolve, 0)),
  );
}
