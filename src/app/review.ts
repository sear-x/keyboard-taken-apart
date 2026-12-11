/**
 * True in the dev server and in the review build (`vite build --mode review`, which is what
 * `npm run capture` photographs). False in the site visitors get.
 *
 * Everything that exists only to make review pictures sits behind this: the address-bar look
 * switches, the frame-stepping capture mode, the comparison lighting and its 1.5 MB photo, the
 * extra darkening pass, and the comparison typeface.
 *
 * `__REVIEW__` is set in vite.config.ts and replaced with `true` or `false` when the site is
 * built. Where a whole file must stay out of the real build (a dynamic `import()`), the code tests
 * `__REVIEW__` itself, in place: the bundler only drops a branch when the constant is written
 * right there. Everywhere else, use `REVIEW`.
 */
declare global {
  const __REVIEW__: boolean;
}

export const REVIEW: boolean = __REVIEW__;
