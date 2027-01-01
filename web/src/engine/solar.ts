import { Temporal } from "@js-temporal/polyfill";
import { getPosition } from "suncalc";

export const lisbon = {
  date: "2027-12-21",
  time: "12:30",
  zone: "Europe/Lisbon",
  latitude: "38.7223",
  longitude: "-9.1393",
  bearing: "178.8247991466",
};
export function propagation(a: number, h: number, b: number) {
  const rad = Math.PI / 180,
    delta = (a - b) * rad,
    c = Math.cos(h * rad);
  const direction: [number, number, number] = [
    c * Math.sin(delta),
    -Math.sin(h * rad),
    -c * Math.cos(delta),
  ];
  return {
    direction,
    state:
      h <= 0
        ? "Night"
        : -direction[2] <= 1e-7
          ? "Sun behind window"
          : "Daylight",
  };
}
export function solar(p: typeof lisbon, count: number) {
  function degrees(raw: string, min: number, max: number, name: string) {
    const v = Number(raw);
    if (!raw.trim() || !Number.isFinite(v) || v < min || v > max)
      throw Error(`${name}: enter ${min} to ${max}°`);
    return v;
  }
  const lat = degrees(p.latitude, -90, 90, "Latitude"),
    lon = degrees(p.longitude, -180, 180, "Longitude"),
    b = degrees(p.bearing, 0, 360, "Bearing");
  if (!/^\d{4}-\d\d-\d\d$/.test(p.date) || !/^\d\d:\d\d$/.test(p.time))
    throw Error("Enter a complete local date and time");
  if (!/^[A-Za-z]/.test(p.zone))
    throw Error("Enter an IANA zone, e.g. Europe/Lisbon");
  try {
    new Intl.DateTimeFormat("en", { timeZone: p.zone });
  } catch {
    throw Error("Unknown IANA zone. Try Europe/Lisbon");
  }
  let local;
  try {
    local = Temporal.PlainDateTime.from(`${p.date}T${p.time}`).toZonedDateTime(
      p.zone,
      { disambiguation: "reject" },
    );
  } catch {
    throw Error(
      "Invalid, skipped or repeated local time. Check date or choose another hour",
    );
  }
  const instant = new Date(local.epochMilliseconds),
    pos = getPosition(instant, lat, lon);
  if (!Number.isFinite(pos.azimuth + pos.altitude))
    throw Error("Solar position unavailable");
  const ray = propagation(pos.azimuth, pos.altitude, b);
  return {
    ...pos,
    ...ray,
    state: count ? ray.state : "Zero samples",
    instant: instant.toISOString(),
    offset: local.offset,
  };
}
