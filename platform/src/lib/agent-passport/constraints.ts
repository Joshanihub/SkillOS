import { isIP } from 'node:net';

type ParsedIpRange = {
  family: 4 | 6;
  network: bigint;
  prefix: number;
  width: 32 | 128;
};

function parseIp(value: string): { family: 4 | 6; address: bigint; width: 32 | 128 } | null {
  if (isIP(value) === 4) {
    const address = value.split('.').reduce((result, octet) => (result << 8n) | BigInt(Number(octet)), 0n);
    return { family: 4, address, width: 32 };
  }

  if (isIP(value) !== 6) return null;
  let normalized = value.toLowerCase();
  const ipv4Tail = normalized.match(/(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (ipv4Tail) {
    const octets = ipv4Tail[1].split('.').map(Number);
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = normalized.slice(0, -ipv4Tail[1].length) + `${high}:${low}`;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const groups = [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8 || groups.some(group => !/^[0-9a-f]{1,4}$/.test(group))) return null;

  const address = groups.reduce((result, group) => (result << 16n) | BigInt(`0x${group}`), 0n);
  return { family: 6, address, width: 128 };
}

function parseRange(value: string): ParsedIpRange | null {
  if (typeof value !== 'string' || value.length === 0 || value.trim() !== value) return null;
  const parts = value.split('/');
  if (parts.length > 2) return null;
  if (parts.length === 2 && !/^\d+$/.test(parts[1])) return null;
  const parsedIp = parseIp(parts[0]);
  if (!parsedIp) return null;
  const prefix = parts.length === 1 ? parsedIp.width : Number(parts[1]);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > parsedIp.width) return null;
  const hostBits = BigInt(parsedIp.width - prefix);
  const mask = prefix === 0 ? 0n : ((1n << BigInt(parsedIp.width)) - 1n) ^ ((1n << hostBits) - 1n);
  return { family: parsedIp.family, network: parsedIp.address & mask, prefix, width: parsedIp.width };
}

/** Returns false for malformed inputs and for addresses outside the range. */
export function isIpInRange(ip: string, range: string): boolean {
  const parsedIp = parseIp(ip);
  const parsedRange = parseRange(range);
  if (!parsedIp || !parsedRange || parsedIp.family !== parsedRange.family) return false;
  const hostBits = BigInt(parsedRange.width - parsedRange.prefix);
  const mask = parsedRange.prefix === 0 ? 0n : ((1n << BigInt(parsedRange.width)) - 1n) ^ ((1n << hostBits) - 1n);
  return (parsedIp.address & mask) === parsedRange.network;
}

/** Returns true only when every address in child is contained by parent. */
export function isIpRangeSubset(child: string, parent: string): boolean {
  const parsedChild = parseRange(child);
  const parsedParent = parseRange(parent);
  if (!parsedChild || !parsedParent || parsedChild.family !== parsedParent.family) return false;
  return parsedChild.prefix >= parsedParent.prefix &&
    isIpInRange(child.split('/')[0], parent);
}

/** Invalid dates, clocks, or time zones deny access. Windows include both endpoints. */
export function isWithinTimeWindow(
  now: Date,
  window: { startTime: string; endTime: string },
  timezone: string,
): boolean {
  if (!Number.isFinite(now.getTime()) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(window.startTime) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(window.endTime) || typeof timezone !== 'string' || !timezone) return false;

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const hour = Number(parts.find(part => part.type === 'hour')?.value);
    const minute = Number(parts.find(part => part.type === 'minute')?.value);
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) return false;

    const current = hour * 60 + minute;
    const [startHour, startMinute] = window.startTime.split(':').map(Number);
    const [endHour, endMinute] = window.endTime.split(':').map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    return end < start ? current >= start || current <= end : current >= start && current <= end;
  } catch {
    return false;
  }
}

/** Vercel overwrites this header with the connecting client IP. Other runtimes fail closed. */
export function getTrustedRequestIp(headers: Headers): string | undefined {
  if (process.env.VERCEL !== '1') return undefined;
  const forwardedFor = headers.get('x-forwarded-for');
  const candidate = forwardedFor?.split(',')[0]?.trim();
  return candidate && isIP(candidate) ? candidate : undefined;
}
