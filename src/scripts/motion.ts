// One-time scroll reveals for [data-reveal]. Anything already on screen, and every element
// under reduced motion or without JavaScript, is simply visible.
let observer: IntersectionObserver | undefined;

const setup = () => {
  observer?.disconnect();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, boundingClientRect, target } of entries) {
        // Also show what was jumped past, for example with the End key or an anchor link.
        if (!isIntersecting && boundingClientRect.top > 0) continue;
        target.classList.add('is-in');
        observer?.unobserve(target);
      }
    },
    { rootMargin: '0px 0px -12% 0px' },
  );

  for (const el of document.querySelectorAll<HTMLElement>('[data-reveal]')) {
    if (el.getBoundingClientRect().top < innerHeight * 0.92) continue;
    el.classList.add('will-reveal');
    observer.observe(el);
  }
};

document.addEventListener('astro:page-load', setup);
