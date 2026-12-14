import { DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, take } from 'rxjs';
import { ZH_TW } from './i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

@Injectable({ providedIn: 'root' })
export class PwaInstallService {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  private readonly deferredPrompt = signal<BeforeInstallPromptEvent | null>(null);
  readonly canInstall = this.deferredPrompt.asReadonly();

  init(): void {
    fromEvent<BeforeInstallPromptEvent>(globalThis, 'beforeinstallprompt')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        event.preventDefault();
        this.deferredPrompt.set(event);
        void this.openSnackBar(ZH_TW.pwa.installPrompt, ZH_TW.pwa.installAction, 8000).then(
          (snackBarRef) => {
            snackBarRef?.onAction().pipe(take(1)).subscribe(() => void this.promptInstall());
          },
        );
      });
  }

  async promptInstall(): Promise<void> {
    const prompt = this.deferredPrompt();
    if (!prompt) return;

    try {
      await prompt.prompt();
    } catch {
      // Browser rejected the install prompt
    }
    this.deferredPrompt.set(null);
  }

  private openSnackBar(message: string, action: string, duration: number) {
    return import('@angular/material/snack-bar').then(({ MatSnackBar }) => {
      if (this.destroyRef.destroyed) return null;
      return this.injector.get(MatSnackBar).open(message, action, { duration });
    });
  }
}
