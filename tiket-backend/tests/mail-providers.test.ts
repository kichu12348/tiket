import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { brevo } from "../src/mail/providers/brevo";
import { classifyFetchFailure } from "../src/mail/providers/fetch-errors";
import { senderNet } from "../src/mail/providers/sender-net";
import { mapSmtpError } from "../src/mail/providers/smtp";
import type {
  MailProviderPlugin,
  OutgoingMail,
  SendResult,
} from "../src/mail/types";

type FetchPlugin = Extract<MailProviderPlugin, { adapter: "fetch" }>;

const from = { email: "no-reply@tiket.test", name: "Tiket" };
const limits = [{ max: 300, per: "day", timeZone: "Asia/Kolkata" }] as const;

const mail: OutgoingMail = {
  from,
  to: { email: "guest@example.test", name: "Guest" },
  subject: "Your ticket",
  html: "<p>Hi</p>",
  jobKey: "order:1:confirmation",
};

function asFetch(plugin: MailProviderPlugin): FetchPlugin {
  if (plugin.adapter !== "fetch") throw new Error("expected a fetch plugin");
  return plugin;
}

function answer(status: number, body: unknown = {}) {
  return spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
}

function fail(error: unknown) {
  return spyOn(globalThis, "fetch").mockRejectedValue(error);
}

function networkError(code: string): Error {
  return Object.assign(new TypeError("Unable to connect"), { code });
}

let fetchSpy: ReturnType<typeof spyOn> | undefined;
afterEach(() => {
  fetchSpy?.mockRestore();
  fetchSpy = undefined;
});

function sendBrevo(): Promise<SendResult> {
  const plugin = asFetch(
    brevo({ id: "brevo-free", adapter: "fetch", apiKey: "xkeysib-1", from, limits }),
  );
  return plugin.send(mail, new AbortController().signal);
}

function sendSender(): Promise<SendResult> {
  const plugin = asFetch(
    senderNet({ id: "sender-free", adapter: "fetch", apiKey: "token-1", from, limits }),
  );
  return plugin.send(mail, new AbortController().signal);
}

describe("brevo", () => {
  test("posts the message to the transactional endpoint", async () => {
    fetchSpy = answer(201, { messageId: "<abc@brevo>" });
    expect(await sendBrevo()).toEqual({
      status: "sent",
      providerMessageId: "<abc@brevo>",
    });
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["api-key"]).toBe("xkeysib-1");
    expect(JSON.parse(String(init.body))).toEqual({
      sender: from,
      to: [{ email: "guest@example.test", name: "Guest" }],
      subject: "Your ticket",
      htmlContent: "<p>Hi</p>",
      headers: { "X-Mailin-custom": "order:1:confirmation" },
    });
  });

  test("202 also counts as accepted", async () => {
    fetchSpy = answer(202, {});
    expect((await sendBrevo()).status).toBe("sent");
  });

  test("402 means the provider is full", async () => {
    fetchSpy = answer(402, { code: "not_enough_credits" });
    expect(await sendBrevo()).toEqual({ status: "quota_exhausted" });
  });

  test("400 means the message is invalid", async () => {
    fetchSpy = answer(400, { message: "bad sender" });
    expect((await sendBrevo()).status).toBe("rejected");
  });

  test("401, 403, 429 and 500 let the next provider try", async () => {
    for (const status of [401, 403, 429, 500, 503]) {
      fetchSpy = answer(status, { message: "nope" });
      const result = await sendBrevo();
      expect(result.status).toBe("provider_error");
      fetchSpy.mockRestore();
    }
    fetchSpy = undefined;
  });

  test("a refused connection sent nothing", async () => {
    fetchSpy = fail(networkError("ECONNREFUSED"));
    expect((await sendBrevo()).status).toBe("provider_error");
  });

  test("an error text never contains the api key", async () => {
    fetchSpy = answer(401, { message: "invalid key" });
    const result = await sendBrevo();
    expect(JSON.stringify(result)).not.toContain("xkeysib-1");
  });

  test("the smtp adapter returns relay settings", () => {
    const plugin = brevo({
      id: "brevo-smtp",
      adapter: "smtp",
      login: "me@x.test",
      smtpKey: "k",
      from,
      limits,
    });
    expect(plugin.adapter).toBe("smtp");
    if (plugin.adapter !== "smtp") return;
    expect(plugin.smtp).toEqual({
      host: "smtp-relay.brevo.com",
      port: 587,
      secure: false,
      auth: { user: "me@x.test", pass: "k" },
    });
    expect(plugin.configured).toBe(true);
  });

  test("an empty key marks the provider as not configured", () => {
    expect(
      brevo({ id: "b", adapter: "fetch", apiKey: "", from, limits }).configured,
    ).toBe(false);
  });
});

describe("senderNet", () => {
  test("posts the message with a bearer token", async () => {
    fetchSpy = answer(200, { success: true, data: { id: 42 } });
    expect(await sendSender()).toEqual({ status: "sent", providerMessageId: "42" });
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sender.net/v2/message/send");
    expect((init.headers as Record<string, string>).authorization).toBe(
      "Bearer token-1",
    );
    expect(JSON.parse(String(init.body))).toMatchObject({
      from,
      to: { email: "guest@example.test", name: "Guest" },
      subject: "Your ticket",
      html: "<p>Hi</p>",
    });
  });

  test("an accepted message without an id is still sent", async () => {
    fetchSpy = answer(200, "not json");
    expect(await sendSender()).toEqual({ status: "sent", providerMessageId: undefined });
  });

  test("400 and 422 mean the message is invalid", async () => {
    for (const status of [400, 422]) {
      fetchSpy = answer(status, { errors: { to: ["invalid"] } });
      expect((await sendSender()).status).toBe("rejected");
      fetchSpy.mockRestore();
    }
    fetchSpy = undefined;
  });

  test("401, 429 and 500 let the next provider try", async () => {
    for (const status of [401, 429, 500]) {
      fetchSpy = answer(status, {});
      expect((await sendSender()).status).toBe("provider_error");
      fetchSpy.mockRestore();
    }
    fetchSpy = undefined;
  });

  test("the smtp adapter returns relay settings", () => {
    const plugin = senderNet({
      id: "sender-smtp",
      adapter: "smtp",
      user: "u",
      password: "p",
      from,
      limits,
    });
    expect(plugin.adapter === "smtp" && plugin.smtp.host).toBe("smtp.sender.net");
  });
});

describe("classifyFetchFailure", () => {
  test("a timeout means the message may have been sent", () => {
    const controller = new AbortController();
    controller.abort();
    expect(classifyFetchFailure(new Error("aborted"), controller.signal).status).toBe(
      "uncertain",
    );
  });

  test("a failure before connecting sent nothing", () => {
    const signal = new AbortController().signal;
    for (const code of ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]) {
      expect(classifyFetchFailure(networkError(code), signal).status).toBe(
        "provider_error",
      );
    }
  });

  test("any other failure is uncertain", () => {
    const signal = new AbortController().signal;
    expect(classifyFetchFailure(networkError("ECONNRESET"), signal).status).toBe(
      "uncertain",
    );
    expect(classifyFetchFailure("weird", signal).status).toBe("uncertain");
  });
});

describe("mapSmtpError", () => {
  function smtpError(fields: {
    message?: string;
    command?: string;
    responseCode?: number;
    response?: string;
  }) {
    return Object.assign(new Error(fields.message ?? "smtp failed"), fields);
  }

  test("a quota answer means the provider is full", () => {
    expect(
      mapSmtpError(
        smtpError({
          command: "MAIL FROM",
          responseCode: 452,
          response: "452 Daily sending limit exceeded",
        }),
      ),
    ).toEqual({ status: "quota_exhausted" });
  });

  test("authentication and connection failures sent nothing", () => {
    for (const command of ["AUTH PLAIN", "AUTH LOGIN", "CONN", "EHLO", "STARTTLS"]) {
      expect(mapSmtpError(smtpError({ command })).status).toBe("provider_error");
    }
  });

  test("a permanent refusal of the recipient is a rejected message", () => {
    expect(
      mapSmtpError(
        smtpError({ command: "RCPT TO", responseCode: 550, response: "550 no such user" }),
      ).status,
    ).toBe("rejected");
  });

  test("a failure while the body is sent is uncertain", () => {
    expect(mapSmtpError(smtpError({ command: "DATA" })).status).toBe("uncertain");
    expect(mapSmtpError(new Error("socket closed")).status).toBe("uncertain");
    expect(mapSmtpError("weird").status).toBe("uncertain");
  });
});
