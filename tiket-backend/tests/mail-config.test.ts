import { describe, expect, mock, test } from "bun:test";
import {
  compileMailConfig,
  getMailConfig,
  installMailConfig,
  setMailConfigForTests,
} from "../src/mail/define";
import { smtp } from "../src/mail/providers/smtp";
import type {
  MailMessage,
  MailProviderPlugin,
  QuotaLimit,
  SendResult,
} from "../src/mail/types";

type FetchPlugin = Extract<MailProviderPlugin, { adapter: "fetch" }>;

function fetchPlugin(
  id: string,
  overrides: Partial<FetchPlugin> = {},
): FetchPlugin {
  return {
    id,
    adapter: "fetch",
    configured: true,
    from: { email: "no-reply@tiket.test", name: "Tiket" },
    limits: [],
    send: async (): Promise<SendResult> => ({ status: "sent" }),
    ...overrides,
  };
}

const message: MailMessage = {
  to: { email: "guest@example.test" },
  subject: "Hello",
  html: "<p>Hi</p>",
};

function compile(
  providers: MailProviderPlugin[],
  options: { production?: boolean; timeoutMs?: number } = {},
) {
  return compileMailConfig(
    { timeoutMs: options.timeoutMs ?? 5000, providers },
    { production: options.production ?? false },
  );
}

function limitOf(per: "day" | "month", timeZone: string, max = 10): QuotaLimit {
  return { max, per, timeZone };
}

function onlyLimit(limit: QuotaLimit) {
  const [provider] = compile([fetchPlugin("p", { limits: [limit] })]).providers;
  const [entry] = provider?.limits ?? [];
  if (!entry) throw new Error("expected one compiled limit");
  return entry;
}

describe("compileMailConfig validation", () => {
  test("rejects a duplicate provider id", () => {
    expect(() => compile([fetchPlugin("a"), fetchPlugin("a")])).toThrow(
      'Mail provider id "a" is used twice.',
    );
  });

  test("rejects an id that is not lowercase letters, digits and hyphens", () => {
    expect(() => compile([fetchPlugin("Brevo_1")])).toThrow(
      'Mail provider id "Brevo_1"',
    );
  });

  test("rejects a time zone that does not exist", () => {
    expect(() =>
      compile([fetchPlugin("a", { limits: [limitOf("day", "Mars/Olympus")] })]),
    ).toThrow('"Mars/Olympus" is not a valid time zone');
  });

  test("rejects a max that is not a positive integer", () => {
    for (const max of [0, -1, 1.5, Number.NaN]) {
      expect(() =>
        compile([fetchPlugin("a", { limits: [limitOf("day", "UTC", max)] })]),
      ).toThrow("max must be a positive integer");
    }
  });

  test("rejects a timeout that is not a positive integer", () => {
    expect(() => compile([fetchPlugin("a")], { timeoutMs: 0 })).toThrow(
      "timeoutMs must be a positive integer",
    );
  });

  test("rejects an empty from address on a provider that will be used", () => {
    expect(() => compile([fetchPlugin("a", { from: { email: " " } })])).toThrow(
      'Mail provider "a" needs a from address.',
    );
  });

  test("in production a provider without credentials stops startup", () => {
    expect(() =>
      compile([fetchPlugin("a"), fetchPlugin("b", { configured: false })], {
        production: true,
      }),
    ).toThrow('Mail provider "b" has no credentials.');
  });

  test("in production an empty provider list stops startup", () => {
    expect(() => compile([], { production: true })).toThrow(
      "no provider is configured",
    );
  });
});

describe("compileMailConfig in development", () => {
  test("drops a provider without credentials and keeps the rest in order", () => {
    const config = compile([
      fetchPlugin("first", { configured: false }),
      fetchPlugin("second"),
      fetchPlugin("third"),
    ]);
    expect(config.providers.map((provider) => provider.id)).toEqual([
      "second",
      "third",
    ]);
  });

  test("falls back to a console provider when nothing has credentials", async () => {
    const log = mock(() => {});
    const original = console.log;
    console.log = log;
    try {
      const config = compile([fetchPlugin("a", { configured: false })]);
      expect(log).not.toHaveBeenCalled();
      expect(config.providers.map((provider) => provider.id)).toEqual([
        "console",
      ]);
      const result = await config.providers[0]!.send(message);
      expect(result).toEqual({ status: "sent" });
      expect(log).toHaveBeenCalledTimes(1);
    } finally {
      console.log = original;
    }
  });

  test("the compiled config is frozen", () => {
    const config = compile([fetchPlugin("a")]);
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.providers)).toBe(true);
  });
});

describe("compiled provider send", () => {
  test("adds the provider's from address and a timeout signal", async () => {
    const send = mock(
      async (): Promise<SendResult> => ({
        status: "sent",
        providerMessageId: "m1",
      }),
    );
    const config = compile([fetchPlugin("a", { send })]);
    const result = await config.providers[0]!.send(message);
    expect(result).toEqual({ status: "sent", providerMessageId: "m1" });
    const [mail, signal] = send.mock.calls[0] as unknown as [
      { from: { email: string }; subject: string },
      AbortSignal,
    ];
    expect(mail.from.email).toBe("no-reply@tiket.test");
    expect(mail.subject).toBe("Hello");
    expect(signal.aborted).toBe(false);
  });

  test("a plugin that throws is reported as uncertain, never as an error", async () => {
    const config = compile([
      fetchPlugin("a", {
        send: async () => {
          throw new Error("boom");
        },
      }),
    ]);
    const result = await config.providers[0]!.send(message);
    expect(result).toEqual({ status: "uncertain", error: "boom" });
  });

  test("an SMTP provider compiles without opening a connection", () => {
    const config = compile([
      smtp({
        id: "relay",
        from: { email: "no-reply@tiket.test" },
        smtp: {
          host: "smtp.example.test",
          port: 587,
          secure: false,
          auth: { user: "u", pass: "p" },
        },
      }),
    ]);
    expect(config.providers[0]?.id).toBe("relay");
    expect(config.providers[0]?.limits).toEqual([]);
  });
});

describe("quota windows", () => {
  test("a day in Asia/Kolkata rolls over at 18:30 UTC", () => {
    const entry = onlyLimit(limitOf("day", "Asia/Kolkata"));
    const before = new Date("2026-12-12T18:29:59Z");
    const after = new Date("2026-12-12T18:30:00Z");
    expect(entry.windowKey(before)).toBe("2026-12-12");
    expect(entry.nextReset(before).toISOString()).toBe(
      "2026-12-12T18:30:00.000Z",
    );
    expect(entry.windowKey(after)).toBe("2026-12-13");
    expect(entry.nextReset(after).toISOString()).toBe(
      "2026-12-13T18:30:00.000Z",
    );
  });

  test("a month in UTC rolls over at the first of the next month", () => {
    const entry = onlyLimit(limitOf("month", "UTC"));
    const lastSecond = new Date("2026-12-31T23:59:59Z");
    expect(entry.windowKey(lastSecond)).toBe("2026-12");
    expect(entry.nextReset(lastSecond).toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
    expect(entry.windowKey(new Date("2027-01-01T00:00:00Z"))).toBe("2027-01");
  });

  test("a day follows daylight saving time", () => {
    const entry = onlyLimit(limitOf("day", "America/New_York"));
    // New York switches to daylight time on 2026-03-08, so that day has 23 hours.
    expect(
      entry.nextReset(new Date("2026-03-07T12:00:00Z")).toISOString(),
    ).toBe("2026-03-08T05:00:00.000Z");
    expect(
      entry.nextReset(new Date("2026-03-08T06:00:00Z")).toISOString(),
    ).toBe("2026-03-09T04:00:00.000Z");
  });

  test("the reset is always after now", () => {
    const entry = onlyLimit(limitOf("day", "Asia/Kolkata"));
    for (let hour = 0; hour < 48; hour++) {
      const now = new Date(Date.UTC(2026, 11, 12, hour, 7, 0));
      expect(entry.nextReset(now).getTime()).toBeGreaterThan(now.getTime());
      expect(
        entry.nextReset(now).getTime() - now.getTime(),
      ).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    }
  });
});

describe("getMailConfig", () => {
  test("outside production, code without a startup compile gets a console-only config", () => {
    setMailConfigForTests(null);
    try {
      expect(getMailConfig().providers.map((provider) => provider.id)).toEqual([
        "console",
      ]);
    } finally {
      setMailConfigForTests(null);
    }
  });

  test("in production a missing startup compile is an error", () => {
    setMailConfigForTests(null);
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(() => getMailConfig()).toThrow("has not been compiled");
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  test("returns the config installed at startup", () => {
    const config = compile([fetchPlugin("installed")]);
    installMailConfig(config);
    try {
      expect(getMailConfig()).toBe(config);
    } finally {
      setMailConfigForTests(null);
    }
  });
});