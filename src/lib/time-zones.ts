/** Every time zone this runtime knows, for a picker; `current` stays listed if it isn't one of them. */
export function timeZoneItems(current: string) {
  const zones = Intl.supportedValuesOf("timeZone");
  const all = zones.includes(current) ? zones : [current, ...zones];
  return all.map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") }));
}
