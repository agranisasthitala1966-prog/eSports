import { useEffect, useState, useCallback } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type DeviceFormFactor = 'mobile' | 'tablet' | 'laptop';

interface InstallWindow extends Window {
  __esportsDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  __esportsAppInstalled?: boolean;
}

function detectDeviceInfo(): {
  isIOS: boolean;
  isAndroid: boolean;
  deviceType: DeviceFormFactor;
  deviceLabel: string;
} {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, deviceType: 'laptop', deviceLabel: 'Laptop / PC' };
  }
  const ua = navigator.userAgent || '';
  const lower = ua.toLowerCase();
  const isIPadOS = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
  const isIPad = /ipad/.test(lower) || isIPadOS;
  const isIPhoneOrIPod = /iphone|ipod/.test(lower);
  const isIOS = isIPad || isIPhoneOrIPod;
  const isAndroid = /android/.test(lower);

  if (isIPad) {
    return { isIOS: true, isAndroid: false, deviceType: 'tablet', deviceLabel: 'iPad / Tab' };
  }
  if (isIPhoneOrIPod) {
    return { isIOS: true, isAndroid: false, deviceType: 'mobile', deviceLabel: 'iPhone' };
  }
  if (isAndroid) {
    const isAndroidMobile = /mobile/.test(lower);
    return {
      isIOS: false,
      isAndroid: true,
      deviceType: isAndroidMobile ? 'mobile' : 'tablet',
      deviceLabel: isAndroidMobile ? 'Mobile' : 'Android Tab',
    };
  }
  if (/tablet|playbook|silk/i.test(lower)) {
    return { isIOS: false, isAndroid: false, deviceType: 'tablet', deviceLabel: 'Tablet' };
  }
  return { isIOS: false, isAndroid: false, deviceType: 'laptop', deviceLabel: 'Laptop / PC' };
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches === true ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
    Boolean((window as InstallWindow).__esportsAppInstalled)
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return (window as InstallWindow).__esportsDeferredInstallPrompt || null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [deviceInfo] = useState(() => detectDeviceInfo());
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  useEffect(() => {
    const win = window as InstallWindow;
    setIsInstalled(checkIsStandalone());
    if (win.__esportsDeferredInstallPrompt) {
      setDeferredPrompt(win.__esportsDeferredInstallPrompt);
    }

    const syncPrompt = () => {
      if (win.__esportsDeferredInstallPrompt) {
        setDeferredPrompt(win.__esportsDeferredInstallPrompt);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      win.__esportsDeferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      win.__esportsDeferredInstallPrompt = null;
      win.__esportsAppInstalled = true;
      setDeferredPrompt(null);
      setIsInstalled(true);
    };

    const standaloneMql = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('esports:pwa-installable', syncPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('esports:pwa-installed', handleAppInstalled);
    standaloneMql?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('esports:pwa-installable', syncPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('esports:pwa-installed', handleAppInstalled);
      standaloneMql?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios-guide' | 'manual-guide'> => {
    const win = window as InstallWindow;
    let promptToUse = deferredPrompt || win.__esportsDeferredInstallPrompt || null;

    if (!promptToUse && !deviceInfo.isIOS && !isInIframe) {
      promptToUse = await new Promise<BeforeInstallPromptEvent | null>((resolve) => {
        let settled = false;
        const finish = (ev: BeforeInstallPromptEvent | null) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('beforeinstallprompt', onPrompt);
          window.removeEventListener('esports:pwa-installable', onCustom);
          resolve(ev);
        };
        const onPrompt = (e: Event) => {
          e.preventDefault();
          const pe = e as BeforeInstallPromptEvent;
          win.__esportsDeferredInstallPrompt = pe;
          setDeferredPrompt(pe);
          finish(pe);
        };
        const onCustom = () => {
          if (win.__esportsDeferredInstallPrompt) {
            setDeferredPrompt(win.__esportsDeferredInstallPrompt);
            finish(win.__esportsDeferredInstallPrompt);
          }
        };
        window.addEventListener('beforeinstallprompt', onPrompt);
        window.addEventListener('esports:pwa-installable', onCustom);
        window.setTimeout(() => finish(win.__esportsDeferredInstallPrompt || null), 600);
      });
    }

    if (promptToUse) {
      try {
        await promptToUse.prompt();
        const { outcome } = await promptToUse.userChoice;
        if (outcome === 'accepted') {
          win.__esportsDeferredInstallPrompt = null;
          win.__esportsAppInstalled = true;
          setDeferredPrompt(null);
          setIsInstalled(true);
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        // Fall through to guide if browser rejects programmatic prompt
      }
    }
    return deviceInfo.isIOS ? 'ios-guide' : 'manual-guide';
  }, [deferredPrompt, deviceInfo.isIOS, isInIframe]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isInIframe,
    ...deviceInfo,
    install,
  };
}
