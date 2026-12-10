// WGS 84 to UTM (northern hemisphere) and back, with the Krüger series to
// third order: well under a millimetre within a few degrees of the zone's
// central meridian, which is where site plans in the UAE are drawn.

const a = 6378137;
const f = 1 / 298.257223563;
const k0 = 0.9996;
const E0 = 500000;
const n = f / (2 - f);
const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
const alpha = [n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16, (13 * n ** 2) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240];
const beta = [n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96, n ** 2 / 48 + n ** 3 / 15, (17 * n ** 3) / 480];
const delta = [2 * n - (2 * n ** 2) / 3 - 2 * n ** 3, (7 * n ** 2) / 3 - (8 * n ** 3) / 5, (56 * n ** 3) / 15];
const e2n = (2 * Math.sqrt(n)) / (1 + n);
const rad = Math.PI / 180;
const centralMeridian = (zone: number) => (zone * 6 - 183) * rad;

/** [longitude, latitude] in degrees to [easting, northing] in metres. */
export function toUtm([lon, lat]: number[], zone: number): [number, number] {
  const phi = lat * rad;
  const dl = lon * rad - centralMeridian(zone);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e2n * Math.atanh(e2n * Math.sin(phi)));
  const xi = Math.atan(t / Math.cos(dl));
  const eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let east = eta;
  let north = xi;
  alpha.forEach((value, index) => {
    const j = 2 * (index + 1);
    east += value * Math.cos(j * xi) * Math.sinh(j * eta);
    north += value * Math.sin(j * xi) * Math.cosh(j * eta);
  });
  return [E0 + k0 * A * east, k0 * A * north];
}

/** [easting, northing] in metres to [longitude, latitude] in degrees. */
export function fromUtm([east, north]: number[], zone: number): [number, number] {
  const xi = north / (k0 * A);
  const eta = (east - E0) / (k0 * A);
  let xiP = xi;
  let etaP = eta;
  beta.forEach((value, index) => {
    const j = 2 * (index + 1);
    xiP -= value * Math.sin(j * xi) * Math.cosh(j * eta);
    etaP -= value * Math.cos(j * xi) * Math.sinh(j * eta);
  });
  const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
  let phi = chi;
  delta.forEach((value, index) => {
    phi += value * Math.sin(2 * (index + 1) * chi);
  });
  const lambda = centralMeridian(zone) + Math.atan(Math.sinh(etaP) / Math.cos(xiP));
  // The inverse series alone is off by a fraction of a millimetre; two
  // corrections against the forward series bring it to micrometres.
  let lon = lambda / rad;
  let lat = phi / rad;
  for (let step = 0; step < 2; step++) {
    const [e, nn] = toUtm([lon, lat], zone);
    lat += (north - nn) / (110574 * k0);
    lon += (east - e) / (111320 * k0 * Math.cos(lat * rad));
  }
  return [lon, lat];
}
