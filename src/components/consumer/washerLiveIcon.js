import L from 'leaflet'
import washerPinUrl from '../../assets/washer-pin.webp'
import './WasherLiveMarker.css'

// Display size of the washer-pin artwork (the asset is 3x: 216×276) and the
// point that sits on the washer's GPS position: the pin's tip.
export const WASHER_PIN_SIZE   = [72, 92]
export const WASHER_PIN_ANCHOR = [34, 90]

// Animated "your washer" marker for the consumer tracking map. Motion is pure
// CSS (WasherLiveMarker.css) on inner elements, so Leaflet's own positioning
// transform on the outer element and the RAF glide in OrderTrackingMap are
// untouched.
export const WASHER_LIVE_ICON = L.divIcon({
  html:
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
    '</div>',
  iconSize:   WASHER_PIN_SIZE,
  iconAnchor: WASHER_PIN_ANCHOR,
  className:  'order-washer-marker',
})
