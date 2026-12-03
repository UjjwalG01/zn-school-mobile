// The bus map page loaded into the WebView: Leaflet from the app bundle (G6-3), tiles from the OpenStreetMap origin the web app uses.
// The app calls window.update(payload) after each poll; names go in as text nodes, never as HTML.
import { LEAFLET_CSS, LEAFLET_JS } from './leaflet.generated';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const mapHtml = (colors: { accent: string; muted: string; destructive: string }) => `<!DOCTYPE html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>${LEAFLET_CSS}html,body,#map{margin:0;height:100%;}</style>
<script>${LEAFLET_JS}</script></head>
<body><div id="map"></div><script>
var map = L.map('map', { zoomControl: true, attributionControl: false });
L.control.attribution({ prefix: false }).addAttribution('\u00a9 OpenStreetMap contributors').addTo(map);
L.tileLayer(${JSON.stringify(TILE_URL)}, { maxZoom: 19 }).addTo(map);
var layer = L.layerGroup().addTo(map), fitted = false;
map.setView([27.7, 85.32], 12);
window.update = function (p) {
  layer.clearLayers();
  var points = [];
  p.stops.forEach(function (s) {
    var m = L.circleMarker([s.lat, s.lng], { radius: s.mine ? 9 : 6, weight: 2, color: ${JSON.stringify(colors.accent)},
      fillColor: s.arrived ? ${JSON.stringify(colors.muted)} : '#fff', fillOpacity: 1 }).addTo(layer);
    var label = document.createElement('span'); label.textContent = s.name;
    m.bindTooltip(label, { permanent: s.mine, direction: 'top' });
    points.push([s.lat, s.lng]);
  });
  if (p.stops.length > 1) L.polyline(points, { color: ${JSON.stringify(colors.accent)}, weight: 3, opacity: 0.5 }).addTo(layer);
  if (p.bus) {
    L.circleMarker([p.bus.lat, p.bus.lng], { radius: 11, weight: 3, color: '#fff',
      fillColor: ${JSON.stringify(colors.destructive)}, fillOpacity: p.faded ? 0.4 : 1 }).addTo(layer);
    points.push([p.bus.lat, p.bus.lng]);
  }
  if (!fitted && points.length) { map.fitBounds(points, { padding: [32, 32], maxZoom: 16 }); fitted = true; }
};
</script></body></html>`;
