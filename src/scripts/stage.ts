// Inner pages are dark where a [data-night] part is on screen and follow the theme elsewhere.
// The homepage does the same from Opening.astro, timed to its own scroll.
declare global {
  interface Window {
    __navfolioTheme?: { toggle(): void; sync(): void; isDark(): boolean };
  }
}

let abort: AbortController | undefined;

const setup = () => {
  abort?.abort();
  const parts = [...document.querySelectorAll<HTMLElement>('[data-night]')];
  if (!parts.length) return;
  abort = new AbortController();
  const { signal } = abort;
  const root = document.documentElement;

  const measure = () => {
    const line = innerHeight * 0.55;
    const night = parts.some((part) => {
      const box = part.getBoundingClientRect();
      // The last part carries on through the footer.
      return box.top < line && (box.bottom > line || part.dataset.night === 'end');
    });
    const stage = night ? 'night' : 'day';
    if (stage === root.dataset.stage) return;
    root.dataset.stage = stage;
    window.__navfolioTheme?.sync();
  };

  addEventListener('scroll', measure, { passive: true, signal });
  addEventListener('resize', measure, { signal });
  measure();
};

document.addEventListener('astro:page-load', setup);
document.addEventListener('astro:before-swap', () => abort?.abort());

export {};
