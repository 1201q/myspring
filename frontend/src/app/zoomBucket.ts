/**
 * Quantizes continuous MapLibre zoom values into the discrete buckets actually
 * consumed by React UI and Deck.gl layers (`< 10`, `< 11`, `< 13`, `< 15`, `>= 15`).
 *
 * Returning the same bucket value across intermediate zoom frames lets React's
 * `Object.is` state bailout skip ~60fps root re-renders during wheel/pinch zoom.
 */
export function quantizeZoom(zoom: number): number {
  if (zoom < 10) return 9;
  if (zoom < 11) return 10;
  if (zoom < 13) return 11;
  if (zoom < 15) return 13;
  return 15;
}
