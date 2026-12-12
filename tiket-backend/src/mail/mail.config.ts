import { defineMailConfig } from "./define";
import { brevo } from "./providers/brevo";
import { senderNet } from "./providers/sender-net";

const from = {
  email: process.env.EMAIL_FROM ?? "",
  name: process.env.EMAIL_FROM_NAME ?? "Tiket",
};

/**
 * Platform mail, tried top to bottom. Brevo's daily allowance expires at the
 * end of each day whether it is used or not, so it goes first. Sender's monthly
 * allowance carries over within the month, so it takes what Brevo cannot send.
 */
export default defineMailConfig({
  timeoutMs: 15_000,
  providers: [
    brevo({
      id: "brevo-free",
      adapter: "fetch",
      apiKey: process.env.BREVO_API_KEY ?? "",
      from,
      // Brevo shows "300 emails left until <date>" in its dashboard. The reset
      // is assumed to be midnight India time; if Brevo rejects a send first,
      // the router marks this provider full until the next window anyway.
      limits: [{ max: 300, per: "day", timeZone: "Asia/Kolkata" }],
    }),
    // senderNet({
    //   id: "sender-free",
    //   adapter: "fetch",
    //   apiKey: process.env.SENDER_API_KEY ?? "",
    //   from,
    //   limits: [{ max: 15_000, per: "month", timeZone: "UTC" }],
    // }),
  ],
});
