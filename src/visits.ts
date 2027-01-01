/**
 * Counts visits with GoatCounter (no cookies, no personal details, nothing about your plays).
 *
 * Sign up at https://www.goatcounter.com and put the code you picked here. With the code
 * "my-site", the numbers are at https://my-site.goatcounter.com. Empty means nothing is counted.
 */
const CODE: string = 'kdoshi2';

/** Only the published site counts, so your own work on localhost does not. */
export const COUNTING = CODE !== '' && import.meta.env.PROD && !/^(localhost|127\.|0\.0\.0\.0|192\.168\.)/.test(location.hostname);

const seen = new Set<string>();

/** Count something once per visit: the page itself, or an event such as "play-it". */
export function countVisit(path: string, event = true): void {
  if (!COUNTING || seen.has(path)) return;
  seen.add(path);
  const query = new URLSearchParams({ p: path, t: path, r: event ? '' : document.referrer, s: String(screen.width), rnd: String(Math.random()) });
  if (event) query.set('e', 'true');
  if (navigator.webdriver) query.set('b', '153');
  new Image().src = `https://${CODE}.goatcounter.com/count?${query}`;
}
