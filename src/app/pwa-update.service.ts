import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, take } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ZH_TW } from './i18n';

@Injectable({ providedIn: 'root' })
export class PwaUpdateService {
  private readonly swUpdate = inject(SwUpdate);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  init(): void {
    if (!this.swUpdate.isEnabled) return;

    this.swUpdate.versionUpdates
      .pipe(
        filter((event): event is VersionReadyEvent => event.type === 'VERSION_READY'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        void this.openSnackBar(ZH_TW.pwa.updateAvailable, ZH_TW.pwa.updateAction, 0).then(
          (snackBarRef) => {
            snackBarRef?.onAction().pipe(take(1)).subscribe(() => {
              this.activateUpdate();
            });
          },
        );
      });

    this.swUpdate.versionUpdates
      .pipe(
        filter((event) => event.type === 'VERSION_INSTALLATION_FAILED'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        void this.openSnackBar(ZH_TW.pwa.updateInstallFailed, '', 5000);
      });

    this.swUpdate.unrecoverable
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        void this.openSnackBar(ZH_TW.pwa.unrecoverableError, '', 3000);
        setTimeout(() => { location.reload(); }, 3000);
      });
  }

  private activateUpdate(): void {
    this.swUpdate
      .activateUpdate()
      .then(() => {
        location.reload();
      })
      .catch(() => {
        void this.openSnackBar(ZH_TW.pwa.updateFailed, '', 5000);
      });
  }

  private openSnackBar(message: string, action: string, duration: number) {
    return import('@angular/material/snack-bar').then(({ MatSnackBar }) => {
      if (this.destroyRef.destroyed) return null;
      return this.injector.get(MatSnackBar).open(message, action, { duration });
    });
  }
}
