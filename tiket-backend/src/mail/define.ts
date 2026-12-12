import { classifyFetchFailure } from "./providers/fetch-errors";
import { createSmtpSender } from "./providers/smtp";
import type {
  MailAddress,
  MailConfigInput,
  MailMessage,
  MailProviderPlugin,
  QuotaLimit,
  SendResult,
} from "./types";

/** Only types its argument, like Vite's `defineConfig`. */
export function defineMailConfig(input: MailConfigInput): MailConfigInput {
  return input;
}

export interface CompiledLimit {
  readonly limit: QuotaLimit;
  /** Names the window `now` falls in: "2026-12-12" for a day, "2026-12" for a month, in the limit's time zone. */
  windowKey(now: Date): string;
  /** The instant the next window starts. */
  nextReset(now: Date): Date;
}

export interface CompiledProvider {
  readonly id: string;
  readonly limits: readonly CompiledLimit[];
  send(message: MailMessage): Promise<SendResult>;
}

export interface CompiledMailConfig {
  readonly providers: readonly CompiledProvider[];
}

export interface CompileOptions {
  /** Defaults to `NODE_ENV === "production"`. */
  production?: boolean;
}

const PROVIDER_ID_PATTERN = /^[a-z0-9-]+$/;
const DEV_FROM: MailAddress = { email: "dev@localhost", name: "Tiket (dev)" };

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function createZonedFormatter(timeZone: string, label: string) {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
  } catch {
    throw new Error(`${label}: "${timeZone}" is not a valid time zone.`);
  }
  return (date: Date): ZonedParts => {
    const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
    for (const part of formatter.formatToParts(date)) {
      if (part.type !== "literal") parts[part.type] = Number(part.value);
    }
    return {
      year: parts.year ?? 0,
      month: parts.month ?? 0,
      day: parts.day ?? 0,
      hour: parts.hour ?? 0,
      minute: parts.minute ?? 0,
      second: parts.second ?? 0,
    };
  };
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

function compileLimit(limit: QuotaLimit, label: string): CompiledLimit {
  if (!Number.isInteger(limit.max) || limit.max <= 0) {
    throw new Error(`${label}: max must be a positive integer.`);
  }
  if (limit.per !== "day" && limit.per !== "month") {
    throw new Error(`${label}: per must be "day" or "month".`);
  }
  const zoned = createZonedFormatter(limit.timeZone, label);

  /** The offset of the zone from UTC at `instant`, in milliseconds. */
  const offsetAt = (instant: number): number => {
    const parts = zoned(new Date(instant));
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    return asUtc - Math.floor(instant / 1000) * 1000;
  };

  return {
    limit,
    windowKey(now) {
      const parts = zoned(now);
      return limit.per === "day"
        ? `${pad(parts.year, 4)}-${pad(parts.month, 2)}-${pad(parts.day, 2)}`
        : `${pad(parts.year, 4)}-${pad(parts.month, 2)}`;
    },
    nextReset(now) {
      const parts = zoned(now);
      // Midnight of the next window as a wall-clock time in the zone.
      const wallClock =
        limit.per === "day"
          ? Date.UTC(parts.year, parts.month - 1, parts.day + 1)
          : Date.UTC(parts.year, parts.month, 1);
      // Convert to an instant. The offset is read twice because it can differ at the reset itself.
      const first = wallClock - offsetAt(wallClock);
      return new Date(wallClock - offsetAt(first));
    },
  };
}

function compileProvider(
  plugin: MailProviderPlugin,
  timeoutMs: number,
): CompiledProvider {
  const limits = plugin.limits.map((limit, index) =>
    compileLimit(limit, `Mail provider "${plugin.id}" limit ${index + 1}`),
  );

  if (plugin.adapter === "smtp") {
    const sender = createSmtpSender({ settings: plugin.smtp, timeoutMs });
    return {
      id: plugin.id,
      limits,
      send: (message) => sender.send({ ...message, from: plugin.from }),
    };
  }

  return {
    id: plugin.id,
    limits,
    async send(message) {
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        return await plugin.send({ ...message, from: plugin.from }, signal);
      } catch (error) {
        return classifyFetchFailure(error, signal);
      }
    },
  };
}

/** Logs the message instead of sending it. Used in development when no provider has credentials. */
function consoleProvider(): CompiledProvider {
  return {
    id: "console",
    limits: [],
    async send(message) {
      console.log(
        `\n[DEV MAIL FALLBACK]\nTo: ${message.to.name ? `${message.to.name} <${message.to.email}>` : message.to.email}\nSubject: ${message.subject}\nFrom: ${DEV_FROM.email}\n${message.html}\n---------------------\n`,
      );
      return { status: "sent" };
    },
  };
}

/**
 * Checks the config and builds what the sender needs, once, at startup. A
 * mistake throws here and stops the server. Nothing is checked again per send.
 */
export function compileMailConfig(
  input: MailConfigInput,
  options: CompileOptions = {},
): CompiledMailConfig {
  const production =
    options.production ?? process.env.NODE_ENV === "production";

  if (!Number.isInteger(input.timeoutMs) || input.timeoutMs <= 0) {
    throw new Error("Mail config: timeoutMs must be a positive integer.");
  }

  const seen = new Set<string>();
  for (const plugin of input.providers) {
    if (!PROVIDER_ID_PATTERN.test(plugin.id)) {
      throw new Error(
        `Mail provider id "${plugin.id}" must use only lowercase letters, digits and hyphens.`,
      );
    }
    if (seen.has(plugin.id)) {
      throw new Error(`Mail provider id "${plugin.id}" is used twice.`);
    }
    seen.add(plugin.id);
  }

  const usable: MailProviderPlugin[] = [];
  for (const plugin of input.providers) {
    if (plugin.configured) {
      if (plugin.from.email.trim() === "") {
        throw new Error(`Mail provider "${plugin.id}" needs a from address.`);
      }
      usable.push(plugin);
    } else if (production) {
      throw new Error(`Mail provider "${plugin.id}" has no credentials.`);
    }
  }

  if (usable.length === 0) {
    if (production) throw new Error("Mail config: no provider is configured.");
    return Object.freeze({ providers: Object.freeze([consoleProvider()]) });
  }

  return Object.freeze({
    providers: Object.freeze(
      usable.map((plugin) => compileProvider(plugin, input.timeoutMs)),
    ),
  });
}

let compiled: CompiledMailConfig | null = null;

/** Called once from `src/index.ts` before the server starts listening. */
export function installMailConfig(config: CompiledMailConfig): void {
  compiled = config;
}

/**
 * The config built at startup. Outside production, code that runs without the
 * server (tests, scripts) gets a config that only prints mail, so it can never
 * reach a real provider by accident.
 */
export function getMailConfig(): CompiledMailConfig {
  if (!compiled) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("The mail config has not been compiled.");
    }
    compiled = compileMailConfig(
      { timeoutMs: 1000, providers: [] },
      { production: false },
    );
  }
  return compiled;
}

export function setMailConfigForTests(config: CompiledMailConfig | null): void {
  compiled = config;
}
