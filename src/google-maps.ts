import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

declare global { interface Window { gm_authFailure?: () => void } }

let libraries: Promise<[google.maps.MapsLibrary, google.maps.CoreLibrary, google.maps.StreetViewLibrary]> | undefined;
let configured = false;
const authentication = new AbortController();
const authenticationError = 'Google Maps authorization failed. Check the site configuration.';

export function loadGoogleMaps(key: string) {
  if (!configured) {
    const previousAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      authentication.abort(new Error(authenticationError));
      previousAuthFailure?.();
    };
    setOptions({ key, v: 'quarterly', region: 'BG', authReferrerPolicy: 'origin' });
    configured = true;
  }
  if (!libraries) {
    libraries = Promise.all([
      importLibrary('maps'), importLibrary('core'), importLibrary('streetView'),
    ]).catch(error => {
      libraries = undefined;
      throw error;
    });
  }
  return libraries;
}

export const googleAuthenticationSignal = authentication.signal;

export function googleRequestSignal(lifetime: AbortSignal, timeout: number) {
  return AbortSignal.any([lifetime, googleAuthenticationSignal, AbortSignal.timeout(timeout)]);
}

/** Google operations cannot be cancelled upstream. Stop waiting and detach our listener. */
export async function waitForGoogle<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([cancelled, operation]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
