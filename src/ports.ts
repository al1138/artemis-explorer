/** What the app needs to know of a MIDI port to recognise the Artemis. */
export interface PortInfo {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
}

/** The id of the Artemis's port among `ports`, or null when it is not connected. */
export function artemisPortId(ports: PortInfo[]): string | null {
  const named = ports.filter(p => /artemis/i.test(p.name ?? ''));
  const own = named.find(p => /dreadbox/i.test(p.manufacturer ?? ''));
  return (own ?? named[0])?.id ?? null;
}
