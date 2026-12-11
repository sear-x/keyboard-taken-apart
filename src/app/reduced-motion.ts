const query = matchMedia('(prefers-reduced-motion: reduce)');

/** Read this each time it matters; the visitor can change the setting while the page is open. */
export function prefersReducedMotion(): boolean {
  return query.matches;
}

export function onReducedMotionChange(listener: (reduced: boolean) => void): () => void {
  const handler = (event: MediaQueryListEvent) => listener(event.matches);
  query.addEventListener('change', handler);
  return () => query.removeEventListener('change', handler);
}
