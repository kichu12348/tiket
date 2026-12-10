import "@/happydom";
import { afterEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { RegistrationStatus } from "@/types/registration";
import LocationCard from "../components/LocationCard";
import RegistrationHero from "../components/RegistrationHero";
import TicketList from "../components/TicketList";
import ReceiptSection from "../components/ReceiptSection";
import OrderReceipt from "../components/ReceiptSection/components/OrderReceipt";
import { event, lineItem, order, registration, ticket } from "./fixtures";

const TZ = "Asia/Kolkata";
const { location } = registration();

function renderHero(
  status: RegistrationStatus,
  overrides: {
    hasPaidOrder?: boolean;
    tickets?: ReturnType<typeof ticket>[];
  } = {},
) {
  return render(
    <RegistrationHero
      event={event}
      location={location}
      status={status}
      hasPaidOrder={overrides.hasPaidOrder ?? false}
      tickets={overrides.tickets ?? [ticket()]}
    />,
  );
}

describe("RegistrationHero", () => {
  const cases = [
    ["confirmed", "You're in"],
    ["pending_approval", "Awaiting approval"],
    ["declined", "Registration declined"],
    ["cancelled", "Registration cancelled"],
    ["refund_pending", "Refund in progress"],
  ] as const;
  for (const [status, title] of cases) {
    test(`shows "${title}" for ${status}`, () => {
      renderHero(status);
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
      expect(screen.getByTestId("registration-status")).toHaveAttribute(
        "data-status",
        status,
      );
    });
  }

  test("a declined paid order says the payment is being refunded", () => {
    renderHero("declined", { hasPaidOrder: true });
    expect(screen.getByText(/payment is being refunded/)).toBeInTheDocument();
  });

  test("a declined free order makes no refund claim", () => {
    renderHero("declined");
    expect(screen.queryByText(/refund/i)).toBeNull();
  });

  test("View pass is the primary action when exactly one ticket works", () => {
    renderHero("confirmed", { tickets: [ticket({ id: "only" })] });
    expect(screen.getByRole("link", { name: "View pass" })).toHaveAttribute(
      "href",
      "/passes/only",
    );
  });

  test("no View pass with several passes or none", () => {
    const { unmount } = renderHero("confirmed", {
      tickets: [ticket({ id: "a" }), ticket({ id: "b" })],
    });
    expect(screen.queryByRole("link", { name: "View pass" })).toBeNull();
    unmount();
    renderHero("pending_approval", {
      tickets: [ticket({ status: "pending_approval" })],
    });
    expect(screen.queryByRole("link", { name: "View pass" })).toBeNull();
  });

  test("offers Add to calendar only while the registration can be honoured", () => {
    for (const status of ["confirmed", "pending_approval"] as const) {
      const { unmount } = renderHero(status);
      expect(screen.getByTestId("add-to-calendar-btn")).toBeInTheDocument();
      unmount();
    }
    for (const status of ["declined", "cancelled", "refund_pending"] as const) {
      const { unmount } = renderHero(status);
      expect(screen.queryByTestId("add-to-calendar-btn")).toBeNull();
      unmount();
    }
  });

  test("the calendar menu opens with Google Calendar and a .ics download", async () => {
    renderHero("confirmed");
    expect(screen.queryByTestId("calendar-menu")).toBeNull();
    fireEvent.keyDown(screen.getByTestId("add-to-calendar-btn"), {
      key: "Enter",
    });
    const menu = await screen.findByTestId("calendar-menu");
    expect(
      within(menu)
        .getByTestId("add-to-google-calendar-btn")
        .getAttribute("href"),
    ).toContain("calendar.google.com");
    const ics = within(menu).getByTestId("download-ics-btn");
    expect(ics.getAttribute("href")).toStartWith("data:text/calendar");
    expect(ics).toHaveAttribute("download", "guest-flow-summit.ics");
  });
});

describe("LocationCard", () => {
  test("shows the venue, its address and a maps link", () => {
    render(<LocationCard location={location} />);
    expect(screen.getByText("Hall A")).toBeInTheDocument();
    expect(screen.getByText("1 MG Road")).toBeInTheDocument();
    expect(screen.getByText("Kochi, Kerala")).toBeInTheDocument();
    expect(screen.getByTestId("map-link")).toBeInTheDocument();
  });

  test("says the venue is withheld when no name or address is known", () => {
    render(
      <LocationCard
        location={{
          type: "offline",
          details: {
            name: null,
            address: null,
            city: "Kochi",
            state: null,
            country: null,
            link: null,
            placeId: null,
            lat: null,
            lng: null,
          },
        }}
      />,
    );
    expect(screen.getByText("Venue shared once confirmed")).toBeInTheDocument();
    expect(screen.queryByTestId("map-link")).toBeNull();
  });

  test("an online event links to the meeting, or explains the link comes later", () => {
    const details = {
      name: null,
      address: null,
      city: null,
      state: null,
      country: null,
      link: "https://meet.example.com/abc",
      placeId: null,
      lat: null,
      lng: null,
    };
    const { rerender } = render(
      <LocationCard location={{ type: "online", details }} />,
    );
    expect(screen.getByTestId("join-online-link")).toHaveAttribute(
      "href",
      "https://meet.example.com/abc",
    );
    rerender(
      <LocationCard
        location={{ type: "online", details: { ...details, link: null } }}
      />,
    );
    expect(screen.queryByTestId("join-online-link")).toBeNull();
    expect(screen.getByText(/link is shared once/)).toBeInTheDocument();
  });
});

describe("TicketList", () => {
  test("links to the pass for active and used tickets only", () => {
    render(
      <TicketList
        timeZone={TZ}
        tickets={[
          ticket({ id: "a", status: "active" }),
          ticket({ id: "u", status: "used" }),
          ticket({ id: "p", status: "pending_approval" }),
          ticket({ id: "c", status: "cancelled" }),
          ticket({ id: "r", status: "refunded" }),
        ]}
      />,
    );
    const links = screen.getAllByRole("link", { name: /View pass/ });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/passes/a",
      "/passes/u",
    ]);
  });

  test("shows type, holder and code", () => {
    render(<TicketList timeZone={TZ} tickets={[ticket()]} />);
    expect(
      screen.getByRole("heading", { name: "Your ticket" }),
    ).toBeInTheDocument();
    expect(screen.getByText("General Admission")).toBeInTheDocument();
    expect(screen.getByText(/Priya Sharma/)).toBeInTheDocument();
    expect(screen.getByText("GFS-482910")).toBeInTheDocument();
  });

  test("pluralises the heading for several tickets", () => {
    render(
      <TicketList
        timeZone={TZ}
        tickets={[ticket({ id: "a" }), ticket({ id: "b" })]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Your tickets" }),
    ).toBeInTheDocument();
  });

  test("renders nothing without tickets", () => {
    const { container } = render(<TicketList timeZone={TZ} tickets={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  test("shows the latest check-in in the event timezone", () => {
    render(
      <TicketList
        timeZone={TZ}
        tickets={[
          ticket({ status: "used", checkedInAt: "2099-01-10T10:00:00.000Z" }),
        ]}
      />,
    );
    expect(screen.getByTestId("ticket-checked-in")).toHaveTextContent(
      /Checked in .*3:30 PM/,
    );
  });

  test("shows a pending transfer with the recipient", () => {
    render(
      <TicketList
        timeZone={TZ}
        tickets={[ticket({ pendingTransferTo: "friend@example.com" })]}
      />,
    );
    expect(screen.getByTestId("ticket-transfer-pending")).toHaveTextContent(
      "Transfer pending to friend@example.com",
    );
  });

  test("shows a refund request status and amount", () => {
    render(
      <TicketList
        timeZone={TZ}
        tickets={[
          ticket({
            refundRequest: {
              id: "rr-1",
              status: "pending",
              amountPaise: 100000,
              createdAt: "2099-01-02T00:00:00.000Z",
            },
          }),
        ]}
      />,
    );
    expect(screen.getByTestId("ticket-refund-request")).toHaveTextContent(
      "Refund requested · ₹1,000.00",
    );
  });

  test("never shows the registration form answers", () => {
    render(
      <TicketList
        timeZone={TZ}
        tickets={[
          ticket({
            responses: [
              { fieldId: "f1", label: "College", value: "NIT Calicut" },
            ],
          }),
        ]}
      />,
    );
    expect(screen.queryByText("College")).toBeNull();
    expect(screen.queryByText("NIT Calicut")).toBeNull();
    expect(screen.queryByTestId("registration-answers")).toBeNull();
  });
});

describe("ReceiptSection", () => {
  afterEach(() => {
    delete (window as { print?: unknown }).print;
  });

  test("a payment is one collapsed line until the receipt is opened", () => {
    render(<ReceiptSection timeZone={TZ} orders={[order()]} />);
    const row = screen.getByTestId("order-row");
    expect(within(row).getByText("₹1,000.00")).toBeInTheDocument();
    expect(within(row).getByText(/Paid · /)).toBeInTheDocument();
    expect(screen.queryByTestId("order-receipt")).toBeNull();

    const toggle = screen.getByTestId("receipt-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("order-receipt")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByTestId("order-receipt")).toBeNull();
  });

  test("labels the document Receipt, never Tax Invoice", () => {
    render(<ReceiptSection timeZone={TZ} orders={[order()]} />);
    fireEvent.click(screen.getByTestId("receipt-toggle"));
    expect(
      screen.getByRole("heading", { name: "Receipt" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/tax invoice/i)).toBeNull();
  });

  test("free registrations have no payment section", () => {
    const { container } = render(
      <ReceiptSection
        timeZone={TZ}
        orders={[order({ isFree: true, paymentStatus: "pending" })]}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  test("lists paid orders only", () => {
    render(
      <ReceiptSection
        timeZone={TZ}
        orders={[
          order({ id: "paid" }),
          order({ id: "free", isFree: true, paymentStatus: "pending" }),
        ]}
      />,
    );
    expect(screen.getAllByTestId("order-row")).toHaveLength(1);
  });

  test("renders nothing when there are no orders", () => {
    const { container } = render(<ReceiptSection timeZone={TZ} orders={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  test("Print receipt marks this receipt for print, prints, then clears the mark", () => {
    let printed = 0;
    window.print = () => {
      printed += 1;
    };
    render(<ReceiptSection timeZone={TZ} orders={[order()]} />);
    fireEvent.click(screen.getByTestId("receipt-toggle"));
    const receipt = screen.getByTestId("order-receipt");
    fireEvent.click(screen.getByTestId("download-receipt"));
    expect(printed).toBe(1);
    expect(receipt).toHaveAttribute("data-print-target", "true");
    window.dispatchEvent(new Event("afterprint"));
    expect(receipt).not.toHaveAttribute("data-print-target");
  });
});

describe("OrderReceipt", () => {
  test("shows reference, provider, transaction id and paid status", () => {
    render(<OrderReceipt timeZone={TZ} order={order()} />);
    expect(screen.getByText("#ORD1ABCD")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-provider")).toHaveTextContent(
      "Razorpay",
    );
    expect(screen.getByTestId("receipt-transaction")).toHaveTextContent(
      "pay_Abc123",
    );
    expect(screen.getByTestId("receipt-paid-at")).toBeInTheDocument();
    expect(screen.getByTestId("payment-status")).toHaveTextContent("Paid");
    expect(screen.getByTestId("receipt-total")).toHaveTextContent("₹1,000.00");
  });

  test("a free order says so and shows no payment rows", () => {
    render(
      <OrderReceipt
        timeZone={TZ}
        order={order({
          isFree: true,
          paymentStatus: "pending",
          paymentProvider: null,
          transactionId: null,
          paidAt: null,
          items: [lineItem({ unitPricePaise: 0, totalPaise: 0 })],
        })}
      />,
    );
    expect(screen.getByTestId("receipt-free")).toHaveTextContent(
      "Free registration",
    );
    expect(screen.queryByTestId("receipt-provider")).toBeNull();
    expect(screen.queryByTestId("receipt-transaction")).toBeNull();
    expect(screen.queryByTestId("receipt-total")).toBeNull();
    expect(screen.queryByTestId("payment-status")).toBeNull();
  });

  test("hides zero rows and shows each charged amount", () => {
    render(
      <OrderReceipt
        timeZone={TZ}
        order={order({
          items: [
            lineItem({
              unitPricePaise: 100000,
              discountPaise: 10000,
              taxPaise: 8100,
              platformFeePaise: 4000,
              feeTaxPaise: 0,
              gatewayFeePaise: 2000,
              totalPaise: 104100,
            }),
          ],
          totals: {
            subtotalPaise: 100000,
            discountPaise: 10000,
            taxPaise: 8100,
            feesPaise: 6000,
            totalPaise: 104100,
            refundedPaise: 0,
            netPaidPaise: 104100,
          },
        })}
      />,
    );
    const items = screen.getByTestId("receipt-items");
    const rows = Array.from(items.querySelectorAll("[data-row]")).map((el) =>
      el.getAttribute("data-row"),
    );
    expect(rows).toEqual([
      "price",
      "discount",
      "tax",
      "platformFee",
      "gatewayFee",
    ]);
    expect(within(items).getByText("-₹100.00")).toBeInTheDocument();
    expect(within(items).queryByText("GST on platform fee")).toBeNull();
    expect(screen.getByTestId("receipt-total")).toHaveTextContent("₹1,041.00");
  });

  test("shows the coupon code only when one was used", () => {
    const { rerender } = render(
      <OrderReceipt timeZone={TZ} order={order({ couponCode: "SAVE10" })} />,
    );
    expect(screen.getByTestId("receipt-coupon")).toHaveTextContent("SAVE10");
    rerender(<OrderReceipt timeZone={TZ} order={order()} />);
    expect(screen.queryByTestId("receipt-coupon")).toBeNull();
  });

  test("lists refunds and the net paid amount", () => {
    render(
      <OrderReceipt
        timeZone={TZ}
        order={order({
          paymentStatus: "partially_refunded",
          totals: {
            subtotalPaise: 100000,
            discountPaise: 0,
            taxPaise: 0,
            feesPaise: 0,
            totalPaise: 100000,
            refundedPaise: 30000,
            netPaidPaise: 70000,
          },
          refunds: [
            {
              id: "rf-1",
              amountPaise: 30000,
              status: "processed",
              createdAt: "2099-01-05T10:00:00.000Z",
              providerRefundId: "rfnd_123",
            },
            {
              id: "rf-2",
              amountPaise: 20000,
              status: "processing",
              createdAt: "2099-01-06T10:00:00.000Z",
              providerRefundId: null,
            },
          ],
        })}
      />,
    );
    const refunds = screen.getAllByTestId("receipt-refund");
    expect(refunds).toHaveLength(2);
    expect(refunds[0]).toHaveTextContent("₹300.00");
    expect(refunds[0]).toHaveTextContent("Refunded");
    expect(refunds[0]).toHaveTextContent("Ref rfnd_123");
    expect(refunds[1]).toHaveTextContent("Processing");
    expect(screen.getByTestId("receipt-net-paid")).toHaveTextContent("₹700.00");
    expect(screen.getByTestId("payment-status")).toHaveTextContent(
      "Partially refunded",
    );
  });
});
