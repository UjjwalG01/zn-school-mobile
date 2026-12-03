import { mapHtml } from '../mapHtml';

const html = mapHtml({ accent: '#123456', muted: '#777777', destructive: '#cc0000' });
const appScript = html.slice(html.indexOf('<div id="map">'));

describe('mapHtml', () => {
  it('writes stop names with textContent', () => {
    expect(appScript).toContain('textContent');
  });

  it('does not write HTML in the app-written script', () => {
    expect(appScript).not.toContain('innerHTML');
  });

  it('bundles Leaflet instead of loading it from a CDN', () => {
    expect(html).not.toContain('<script src');
    expect(html).not.toContain('<link');
  });
});
