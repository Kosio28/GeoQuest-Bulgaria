import { importLibrary, setOptions } from '@googlemaps/js-api-loader';
import type { Coordinates } from './boundary.ts';
import type { RoundResult } from './game.ts';
import { t } from './i18n.ts';
import { initialMapZoom, mapCenter, type ChoosePoint, type GameMap } from './map-provider.ts';

declare global {
  interface Window { gm_authFailure?: () => void }
}

const authentication = new AbortController();
let libraries: Promise<[google.maps.MapsLibrary, google.maps.CoreLibrary]> | undefined;

function loadLibraries(key: string) {
  if (!libraries) {
    const previousAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      authentication.abort(new Error('Google Maps authentication failed'));
      previousAuthFailure?.();
    };
    setOptions({ key, v: 'quarterly', region: 'BG', authReferrerPolicy: 'origin' });
    libraries = Promise.all([importLibrary('maps'), importLibrary('core')]);
  }
  return libraries;
}

function latLng([lng, lat]: Readonly<Coordinates>): google.maps.LatLngLiteral {
  return { lat, lng };
}

export class GoogleGuessMap implements GameMap {
  private readonly viewport = document.createElement('div');
  private readonly controls = document.createElement('div');
  private readonly zoomIn = document.createElement('button');
  private readonly zoomOut = document.createElement('button');
  private readonly map: google.maps.Map;
  private readonly lineColor = window.matchMedia('(prefers-color-scheme: dark)').matches ? '#c7aff8' : '#36236c';
  private readonly overlays: Array<google.maps.OverlayView | google.maps.Polyline> = [];
  private readonly markers: Array<{ element: HTMLElement; kind: 'guess' | 'actual'; label: string }> = [];
  private readonly events = new AbortController();
  private rounds: readonly RoundResult[] = [];
  private pendingFit?: google.maps.MapsEventListener;

  static async create(container: HTMLElement, choose: ChoosePoint, key: string, lifetime: AbortSignal) {
    const signal = AbortSignal.any([lifetime, authentication.signal, AbortSignal.timeout(8000)]);
    signal.throwIfAborted();
    let rejectOnAbort: (() => void) | undefined;
    const aborted = new Promise<never>((_, reject) => {
      rejectOnAbort = () => reject(signal.reason);
      signal.addEventListener('abort', rejectOnAbort, { once: true });
    });
    let map: GoogleGuessMap | undefined;
    try {
      const [maps, core] = await Promise.race([loadLibraries(key), aborted]);
      signal.throwIfAborted();
      const activeMap = new GoogleGuessMap(container, choose, maps, core);
      map = activeMap;
      await Promise.race([
        new Promise<void>(resolve => core.event.addListenerOnce(activeMap.map, 'tilesloaded', resolve)),
        aborted,
      ]);
      signal.throwIfAborted();
      return map;
    } catch (error) {
      map?.destroy();
      container.replaceChildren();
      throw error;
    } finally {
      if (rejectOnAbort) signal.removeEventListener('abort', rejectOnAbort);
    }
  }

  private constructor(
    container: HTMLElement, choose: ChoosePoint,
    private readonly maps: google.maps.MapsLibrary, private readonly core: google.maps.CoreLibrary,
  ) {
    this.viewport.className = 'google-map-viewport';
    this.viewport.dataset.dynamic = '';
    this.viewport.tabIndex = 0;
    this.viewport.setAttribute('role', 'region');
    const surface = document.createElement('div');
    surface.className = 'google-map-surface';
    this.viewport.append(surface);
    this.controls.className = 'google-map-controls';
    this.controls.append(this.zoomIn, this.zoomOut);
    container.append(this.viewport, this.controls);

    this.map = new maps.Map(surface, {
      center: latLng(mapCenter), zoom: initialMapZoom, minZoom: 2, maxZoom: 19,
      colorScheme: 'FOLLOW_SYSTEM', disableDefaultUI: true, clickableIcons: false,
      streetViewControl: false, gestureHandling: 'greedy', keyboardShortcuts: false,
      tiltInteractionEnabled: false, headingInteractionEnabled: false,
    });
    const signal = this.events.signal;
    this.zoomIn.type = this.zoomOut.type = 'button';
    this.zoomIn.textContent = '+';
    this.zoomOut.textContent = '−';
    this.zoomIn.addEventListener('click', () => this.map.setZoom((this.map.getZoom() ?? initialMapZoom) + 1), { signal });
    this.zoomOut.addEventListener('click', () => this.map.setZoom((this.map.getZoom() ?? initialMapZoom) - 1), { signal });

    const place = (point: google.maps.LatLng) => {
      const coordinates: Coordinates = [point.lng(), point.lat()];
      if (this.rounds.length || !choose(coordinates)) return;
      this.clearOverlays();
      this.pin(coordinates, 'guess');
      this.localize();
    };
    this.map.addListener('click', ({ latLng: point }: google.maps.MapMouseEvent) => { if (point) place(point); });
    this.viewport.addEventListener('keydown', event => {
      if (event.target !== this.viewport) return;
      const offsets: Record<string, [number, number]> = {
        ArrowLeft: [-70, 0], ArrowRight: [70, 0], ArrowUp: [0, -70], ArrowDown: [0, 70],
      };
      const offset = offsets[event.key];
      if (offset) {
        event.preventDefault();
        this.map.panBy(...offset);
      } else if (event.key === 'Enter' && !event.repeat && !this.rounds.length) {
        event.preventDefault();
        const center = this.map.getCenter();
        if (center) place(center);
      }
    }, { signal });
    window.addEventListener('languagechange', this.localize, { signal });
    this.localize();
  }

  reset() {
    this.finishFit();
    this.clearOverlays();
    this.rounds = [];
    this.localize();
    this.map.moveCamera({ center: latLng(mapCenter), zoom: initialMapZoom });
  }

  reveal(rounds: readonly RoundResult[]) {
    if (rounds.length === this.rounds.length && rounds.every((round, index) => round === this.rounds[index])) return;
    this.finishFit();
    this.clearOverlays();
    this.rounds = rounds;
    const bounds = new this.core.LatLngBounds();
    for (const [index, round] of rounds.entries()) {
      const label = rounds.length > 1 ? String(index + 1) : '';
      const same = round.meters !== null && round.meters < 1;
      if (round.guess) {
        this.pin(round.guess, 'guess', label, same ? -9 : 0);
        bounds.extend(latLng(round.guess));
        this.overlays.push(new this.maps.Polyline({
          map: this.map, path: [latLng(round.guess), latLng(round.actual)],
          clickable: false, strokeOpacity: 0,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: this.lineColor, strokeOpacity: 1, scale: 3 }, repeat: '10px' }],
        }));
      }
      this.pin(round.actual, 'actual', label, same ? 9 : 0);
      bounds.extend(latLng(round.actual));
    }
    this.localize();
    if (bounds.isEmpty()) return;
    if (bounds.getSouthWest().equals(bounds.getNorthEast())) {
      this.map.moveCamera({ center: bounds.getCenter(), zoom: 15 });
      return;
    }
    this.map.setOptions({ maxZoom: 15 });
    this.pendingFit = this.core.event.addListenerOnce(this.map, 'idle', () => this.finishFit());
    this.map.fitBounds(bounds, 38);
  }

  destroy() {
    this.events.abort();
    this.finishFit();
    this.clearOverlays();
    this.core.event.clearInstanceListeners(this.map);
    this.map.unbindAll();
    this.viewport.remove();
    this.controls.remove();
  }

  private localize = () => {
    this.viewport.setAttribute('aria-label', t('Location map'));
    if (this.rounds.length) this.viewport.removeAttribute('aria-description');
    else this.viewport.setAttribute('aria-description', t('Use arrow keys to move the map. Press Enter to place your guess at the center.'));
    this.zoomIn.title = t('Zoom in');
    this.zoomOut.title = t('Zoom out');
    this.zoomIn.setAttribute('aria-label', this.zoomIn.title);
    this.zoomOut.setAttribute('aria-label', this.zoomOut.title);
    for (const { element, kind, label } of this.markers) {
      const name = kind === 'guess' ? t('Your guess') : t('Actual location');
      element.title = label ? name + ' · ' + t('Round') + ' ' + label : name;
      element.setAttribute('aria-label', element.title);
    }
  };

  private pin(point: Readonly<Coordinates>, kind: 'guess' | 'actual', label = '', offset = 0) {
    const position = latLng(point);
    const element = document.createElement('div');
    element.className = 'pin google-map-pin ' + kind;
    element.textContent = label;
    element.setAttribute('role', 'img');
    const overlay = new class extends this.maps.OverlayView {
      onAdd() { this.getPanes()?.overlayLayer.append(element); }
      draw() {
        const pixel = this.getProjection().fromLatLngToDivPixel(position);
        if (pixel) {
          element.style.left = (pixel.x + offset) + 'px';
          element.style.top = pixel.y + 'px';
        }
      }
      onRemove() { element.remove(); }
    }();
    overlay.setMap(this.map);
    this.overlays.push(overlay);
    this.markers.push({ element, kind, label });
  }

  private finishFit() {
    if (!this.pendingFit) return;
    this.pendingFit.remove();
    this.pendingFit = undefined;
    this.map.setOptions({ maxZoom: 19 });
  }

  private clearOverlays() {
    for (const overlay of this.overlays) overlay.setMap(null);
    this.overlays.length = this.markers.length = 0;
  }
}
