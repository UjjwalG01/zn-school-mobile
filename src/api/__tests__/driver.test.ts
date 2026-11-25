import {
  completeTrip,
  endSession,
  getDriverMe,
  getDriverTrips,
  openWorkingHours,
  type LocationPoint,
  resumeSession,
  sendLocations,
  startTrip,
} from '../driver';
import { configureClient } from '../client';

const BASE = 'https://api.test';
const TRIP = '22222222-2222-4222-8222-222222222222';
const SESSION = '33333333-3333-4333-8333-333333333333';

function setup(body: unknown = []) {
  const fetchImpl = jest.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
  configureClient({
    baseUrl: BASE,
    auth: { getAccessToken: () => 'token-1', getTenantId: () => 'tenant-1', refresh: async () => true },
    retryDelaysMs: [],
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return fetchImpl;
}

const sent = (fetchImpl: jest.Mock) => {
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  return {
    url: new URL(url),
    method: init.method,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
  };
};

describe('driver portal requests (/portal/driver/*)', () => {
  it('getDriverMe GETs the profile and keeps the licence fields out of the result', async () => {
    const fetchImpl = setup({
      driver: { id: 'd1', fullName: 'Ram', staffCode: 'S1', licenceNo: 'LIC-9', licenceExpiry: '2027-01-01', ineligibleReason: null },
      today: '2026-11-25',
    });
    const result = await getDriverMe();
    const request = sent(fetchImpl);
    expect(request).toMatchObject({ method: 'GET' });
    expect(request.url.pathname).toBe('/portal/driver/me');
    expect(request.url.searchParams.get('tenantId')).toBe('tenant-1');
    expect(result.driver).toEqual({ id: 'd1', fullName: 'Ram', staffCode: 'S1', ineligibleReason: null });
    expect(result.today).toBe('2026-11-25');
  });

  it('getDriverTrips GETs the trips with no date parameter', async () => {
    const fetchImpl = setup([]);
    await getDriverTrips();
    const { url, method } = sent(fetchImpl);
    expect(method).toBe('GET');
    expect(url.pathname).toBe('/portal/driver/trips');
    expect(url.searchParams.get('tenantId')).toBe('tenant-1');
    expect(url.searchParams.has('date')).toBe(false);
  });

  it('startTrip POSTs the device label to the trip start route', async () => {
    const fetchImpl = setup({});
    await startTrip(TRIP, 'Phone A');
    const { url, method, body } = sent(fetchImpl);
    expect(method).toBe('POST');
    expect(url.pathname).toBe(`/portal/driver/trips/${TRIP}/start`);
    expect(url.searchParams.get('tenantId')).toBe('tenant-1');
    expect(body).toEqual({ deviceLabel: 'Phone A' });
  });

  it('completeTrip POSTs to the trip complete route', async () => {
    const fetchImpl = setup({});
    await completeTrip(TRIP);
    const { url, method } = sent(fetchImpl);
    expect(method).toBe('POST');
    expect(url.pathname).toBe(`/portal/driver/trips/${TRIP}/complete`);
  });

  it('openWorkingHours POSTs the vehicle to the sessions route', async () => {
    const fetchImpl = setup({});
    await openWorkingHours('v1', 'Phone A');
    const { url, method, body } = sent(fetchImpl);
    expect(method).toBe('POST');
    expect(url.pathname).toBe('/portal/driver/sessions');
    expect(url.searchParams.get('tenantId')).toBe('tenant-1');
    expect(body).toEqual({ vehicleId: 'v1', deviceLabel: 'Phone A' });
  });

  it('resumeSession POSTs to the session resume route', async () => {
    const fetchImpl = setup({});
    await resumeSession(SESSION, 'Phone B');
    const { url, method, body } = sent(fetchImpl);
    expect(method).toBe('POST');
    expect(url.pathname).toBe(`/portal/driver/sessions/${SESSION}/resume`);
    expect(body).toEqual({ deviceLabel: 'Phone B' });
  });

  it('endSession POSTs to the session end route', async () => {
    const fetchImpl = setup({});
    await endSession(SESSION);
    const { url, method } = sent(fetchImpl);
    expect(method).toBe('POST');
    expect(url.pathname).toBe(`/portal/driver/sessions/${SESSION}/end`);
  });

  it('sendLocations POSTs the session and its points to the locations route', async () => {
    const fetchImpl = setup({ accepted: 1, duplicates: 0, rejected: [], sessionOpen: true });
    const points: LocationPoint[] = [
      { sourceEventId: 'e1', sequence: 1, capturedAt: '2026-11-25T06:00:00Z', latitude: 27.7, longitude: 85.3 },
    ];
    await sendLocations(SESSION, points);
    const { url, method, body } = sent(fetchImpl);
    expect(method).toBe('POST');
    expect(url.pathname).toBe('/portal/driver/locations');
    expect(url.searchParams.get('tenantId')).toBe('tenant-1');
    expect(body).toEqual({ sessionId: SESSION, points });
  });
});
