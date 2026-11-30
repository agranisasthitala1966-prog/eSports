import React from 'react';
import { X, Smartphone, Tablet, Laptop, Share, MoreVertical, Download } from 'lucide-react';
import { DeviceFormFactor } from '../hooks/usePWAInstall';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  isIOS: boolean;
  isAndroid: boolean;
  isInIframe: boolean;
  deviceType: DeviceFormFactor;
  deviceLabel: string;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  isOpen,
  onClose,
  isIOS,
  isAndroid,
  isInIframe,
  deviceType,
  deviceLabel,
}) => {
  if (!isOpen) return null;

  const DeviceIcon = deviceType === 'mobile' ? Smartphone : deviceType === 'tablet' ? Tablet : Laptop;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-modal-title"
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-slate-900 px-4 py-3 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600 flex items-center justify-center shrink-0">
              <DeviceIcon className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 id="pwa-install-modal-title" className="text-sm font-extrabold leading-tight">
                Install eSports App
              </h3>
              <p className="text-[11px] text-slate-300 font-medium">
                Direct app installation for {deviceLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close install instructions"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs text-slate-700">
          {isInIframe && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900 font-medium leading-snug">
              Direct one-tap OS install prompts are restricted inside embedded preview frames. On your phone, tablet, or laptop app view, tapping Install App installs directly to your device.
            </div>
          )}

          {isIOS ? (
            <div className="space-y-2 bg-slate-50 rounded-xl p-3 border border-slate-200">
              <p className="font-bold text-slate-900 flex items-center gap-1.5">
                <Share className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Add to Home Screen ({deviceLabel})</span>
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-700 leading-relaxed">
                <li>
                  Tap the <strong>Share</strong> icon in the toolbar.
                </li>
                <li>
                  Choose <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to install eSports as a standalone app.
                </li>
              </ol>
            </div>
          ) : isAndroid ? (
            <div className="space-y-2 bg-slate-50 rounded-xl p-3 border border-slate-200">
              <p className="font-bold text-slate-900 flex items-center gap-1.5">
                <MoreVertical className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Install on {deviceLabel}</span>
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-700 leading-relaxed">
                <li>
                  Tap the menu icon (<strong>⋮</strong>) at the top-right corner.
                </li>
                <li>
                  Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
                <li>
                  Confirm <strong>Install</strong> to place the standalone app on your home screen.
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-2 bg-slate-50 rounded-xl p-3 border border-slate-200">
              <p className="font-bold text-slate-900 flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Install on {deviceLabel}</span>
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-700 leading-relaxed">
                <li>
                  Click the <strong>Install eSports</strong> icon on the right side of the top bar (or open menu <strong>⋮</strong> &rarr; <strong>Install eSports</strong>).
                </li>
                <li>
                  Confirm <strong>Install</strong> to launch eSports directly as a desktop app without opening a browser.
                </li>
              </ol>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
