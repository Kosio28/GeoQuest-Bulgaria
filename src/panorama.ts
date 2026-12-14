import { inBulgaria, type Coordinates } from './boundary.ts';
import { googleAuthenticationSignal, googleRequestSignal, loadGoogleMaps, waitForGoogle } from './google-maps.ts';
import type { LocationSeed } from './locations.ts';

export class PanoramaError extends Error {}
export interface GooglePanoramaLocation { pano: string; point: Coordinates }
let metadataService: google.maps.StreetViewService | undefined;

export async function findPanorama(
  seed: LocationSeed, key: string, lifetime: AbortSignal,
): Promise<GooglePanoramaLocation | undefined> {
  const signal = googleRequestSignal(lifetime, 8000);
  signal.throwIfAborted();
  try {
    const [, , streetView] = await waitForGoogle(loadGoogleMaps(key), signal);
    signal.throwIfAborted();
    metadataService ??= new streetView.StreetViewService();
    const [lng, lat] = seed.point;
    const { data } = await waitForGoogle(metadataService.getPanorama({
      location: { lat, lng }, radius: 150, preference: streetView.StreetViewPreference.NEAREST,
      sources: [streetView.StreetViewSource.GOOGLE, streetView.StreetViewSource.OUTDOOR],
    }), signal);
    const position = data?.location?.latLng;
    const point: Coordinates | undefined = position ? [position.lng(), position.lat()] : undefined;
    const pano = data?.location?.pano;
    if (pano && point && inBulgaria(point)) return { pano, point };
  } catch (error) {
    lifetime.throwIfAborted();
    googleAuthenticationSignal.throwIfAborted();
    if (error === 'ZERO_RESULTS' || (error as { code?: string } | null)?.code === 'ZERO_RESULTS') return;
    throw new PanoramaError('Google Street View could not find a panorama. Check the connection and try again.');
  }
}

export class StreetViewGame {
  private readonly observer: ResizeObserver;
  private loadedPano?: string;

  static async create(container: HTMLElement, key: string, lifetime: AbortSignal) {
    const signal = googleRequestSignal(lifetime, 8000);
    signal.throwIfAborted();
    const [, core, streetView] = await waitForGoogle(loadGoogleMaps(key), signal);
    signal.throwIfAborted();
    const panorama = new streetView.StreetViewPanorama(container, {
      visible: false, addressControl: false, fullscreenControl: true,
      linksControl: false, clickToGo: false, motionTracking: false, motionTrackingControl: false,
      panControl: true, panControlOptions: { position: core.ControlPosition.LEFT_BOTTOM },
      zoomControl: true, zoomControlOptions: { position: core.ControlPosition.LEFT_BOTTOM },
      enableCloseButton: false,
      imageDateControl: false, showRoadLabels: false, controlSize: 44,
    });
    return new StreetViewGame(container, core, panorama);
  }

  private constructor(
    container: HTMLElement, private readonly core: google.maps.CoreLibrary,
    private readonly panorama: google.maps.StreetViewPanorama,
  ) {
    this.observer = new ResizeObserver(() => {
      if (!container.hidden) this.core.event.trigger(this.panorama, 'resize');
    });
    this.observer.observe(container);
  }

  async show(pano: string, lifetime: AbortSignal) {
    const signal = googleRequestSignal(lifetime, 12000);
    signal.throwIfAborted();
    // Navigation stays disabled until the starting panorama is ready.
    this.setNavigation(false);
    if (this.loadedPano !== pano || this.panorama.getPano() !== pano || this.panorama.getStatus() !== 'OK') {
      this.loadedPano = undefined;
      let listener: google.maps.MapsEventListener | undefined;
      try {
        const ready = new Promise<void>((resolve, reject) => {
          listener = this.panorama.addListener('status_changed', () => {
            if (this.panorama.getStatus() !== 'OK') {
              reject(new PanoramaError('Google Street View could not load this panorama. Check your connection and retry.'));
            } else if (this.panorama.getPano() === pano) {
              resolve();
            }
          });
        });
        this.panorama.setPano(pano);
        this.panorama.setVisible(true);
        await waitForGoogle(ready, signal);
        this.loadedPano = pano;
      } finally {
        listener?.remove();
      }
    }
    this.panorama.setPov({ heading: 0, pitch: 0 });
    this.panorama.setZoom(0);
    this.panorama.setVisible(true);
  }

  setNavigation(canMove: boolean) {
    this.panorama.setOptions({ linksControl: canMove, clickToGo: canMove });
  }

  hide() { this.panorama.setVisible(false); }
  destroy() {
    this.observer.disconnect();
    this.hide();
    this.core.event.clearInstanceListeners(this.panorama);
    this.panorama.unbindAll();
  }
}
