import { telegram } from './telegram';

// Use the actual visible area, including iOS keyboard and Telegram viewport
// changes. Never change focus or rewrite a field while the user is typing.
export function observeViewport(): () => void {
  const viewport = window.visualViewport, app = telegram();
  let frame = 0, timer = 0;
  const update = (): void => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const top = viewport?.offsetTop ?? 0;
      const height = Math.min(viewport?.height ?? window.innerHeight, app?.viewportHeight || window.innerHeight);
      document.documentElement.style.setProperty('--visible-height', `${height}px`);
      document.documentElement.style.setProperty('--visible-top', `${top}px`);
      const active = document.activeElement;
      if (!(active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement) || active instanceof HTMLInputElement && active.type === 'checkbox') return;
      const field = active.closest<HTMLElement>('.field,.limit-input,.new-category,.month-select') ?? active;
      const dialog = active.closest('dialog');
      const rect = field.getBoundingClientRect();
      const upper = Math.max(top + 16, dialog?.getBoundingClientRect().top ?? 0) + 12;
      const lower = top + height - 20;
      const delta = rect.bottom > lower ? rect.bottom - lower : rect.top < upper ? rect.top - upper : 0;
      if (delta) {
        if (dialog) dialog.scrollTop += delta;
        else window.scrollBy({ top: delta, behavior: 'instant' });
      }
    });
  };
  const focus = (): void => { update(); window.clearTimeout(timer); timer = window.setTimeout(update, 350); };
  viewport?.addEventListener('resize', update); viewport?.addEventListener('scroll', update);
  window.addEventListener('resize', update); document.addEventListener('focusin', focus);
  app?.onEvent('viewportChanged', update);
  update();
  return () => {
    cancelAnimationFrame(frame); window.clearTimeout(timer);
    viewport?.removeEventListener('resize', update); viewport?.removeEventListener('scroll', update);
    window.removeEventListener('resize', update); document.removeEventListener('focusin', focus);
    app?.offEvent('viewportChanged', update);
  };
}
