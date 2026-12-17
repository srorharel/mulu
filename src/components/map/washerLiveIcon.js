import L from 'leaflet'
import washerPinUrl from '../../assets/washer-pin.webp'
import './WasherLiveMarker.css'

// Display size of the washer-pin artwork (the asset is 3x: 216×276) and the
// point that sits on the washer's GPS position: the pin's tip.
export const WASHER_PIN_SIZE   = [72, 92]
export const WASHER_PIN_ANCHOR = [34, 90]

const HTML =
  '<div class="washer-live" aria-hidden="true">' +
    '<span class="washer-live__ground">' +
      '<span class="washer-live__shadow"></span>' +
      '<span class="washer-live__ripple"></span>' +
      '<span class="washer-live__ripple washer-live__ripple--late"></span>' +
    '</span>' +
    '<div class="washer-live__bob"><div class="washer-live__sway">' +
      `<img class="washer-live__pin" src="${washerPinUrl}" alt="" draggable="false" />` +
      '<span class="washer-live__drop washer-live__drop--1"></span>' +
      '<span class="washer-live__drop washer-live__drop--2"></span>' +
      '<span class="washer-live__drop washer-live__drop--3"></span>' +
    '</div></div>' +
  '</div>'

// Animated MULU washer pin, shared by the consumer tracking map
// (OrderTrackingMap) and the washer's own map (WorkerMap). Motion is pure CSS
// (WasherLiveMarker.css) on inner elements, so Leaflet's positioning transform
// on the outer element is untouched. `extraClass` lets a map hang its own
// rules on that outer element (WorkerMap adds its 1s GPS-glide transition).
export function washerLiveIcon(extraClass = '') {
  return L.divIcon({
    html:       HTML,
    iconSize:   WASHER_PIN_SIZE,
    iconAnchor: WASHER_PIN_ANCHOR,
    className:  `washer-live-icon ${extraClass}`.trim(),
  })
}
