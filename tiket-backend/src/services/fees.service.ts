export interface EventFeeBps {
  platformFeeBps: number;
  gatewayFeeBps: number;
}

export interface EventFees {
  platformFeePercent: number;
  gatewayFeePercent: number;
}

const readBps = (key: string, fallback: number): number => {
  const raw = process.env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 10000)
    throw new Error(`Invalid ${key}`);
  return value;
};

/** Fee rates assigned to a newly created event, in basis points, read from env. */
export function defaultEventFeeBps(): EventFeeBps {
  return {
    platformFeeBps: readBps("PLATFORM_FEE_BPS", 400),
    gatewayFeeBps: readBps("GATEWAY_FEE_BPS", 200),
  };
}

/** Gateway fee on a captured amount. Orders without a saved rate (older orders) owe none. */
export function gatewayFeePaise(
  capturedPaise: number,
  gatewayFeeBps: number | undefined,
): number {
  if (!gatewayFeeBps || capturedPaise <= 0) return 0;
  return Math.round((capturedPaise * gatewayFeeBps) / 10000);
}

/** Converts stored basis points to the percent numbers sent to clients (270 -> 2.7). */
export function eventFeePercents(event: EventFeeBps): EventFees {
  return {
    platformFeePercent: event.platformFeeBps / 100,
    gatewayFeePercent: event.gatewayFeeBps / 100,
  };
}
