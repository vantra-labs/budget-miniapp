interface TelegramApp {
  initData: string;
  viewportHeight: number;
  onEvent(event: 'viewportChanged', callback: () => void): void;
  offEvent(event: 'viewportChanged', callback: () => void): void;
  ready(): void;
  expand(): void;
  isVersionAtLeast(version: string): boolean;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setBottomBarColor(color: string): void;
  disableVerticalSwipes(): void;
  enableVerticalSwipes(): void;
  HapticFeedback: { selectionChanged(): void; notificationOccurred(type: 'success' | 'error' | 'warning'): void };
  BackButton: { show(): void; hide(): void; onClick(callback: () => void): void; offClick(callback: () => void): void };
}
declare global { interface Window { Telegram?: { WebApp?: TelegramApp } } }
export function telegram(): TelegramApp | undefined { return window.Telegram?.WebApp; }
export function initTelegram(): void {
  const app = telegram(); if (!app?.initData) return;
  app.ready(); app.expand();
  if (app.isVersionAtLeast('6.1')) app.setBackgroundColor('#10100e');
  if (app.isVersionAtLeast('6.9')) app.setHeaderColor('#10100e');
  if (app.isVersionAtLeast('7.10')) app.setBottomBarColor('#10100e');
}
export function haptic(type: 'selection' | 'success'): void {
  const app = telegram(); if (!app?.initData || !app.isVersionAtLeast('6.1')) return;
  if (type === 'selection') app.HapticFeedback.selectionChanged(); else app.HapticFeedback.notificationOccurred('success');
}
