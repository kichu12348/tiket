import "@/happydom";
import { afterEach, describe, expect, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import StatusBanner from "../components/StatusBanner";
import TicketList from "../components/TicketList";
import ReceiptSection from "../components/ReceiptSection";
import OrderReceipt from "../components/ReceiptSection/components/OrderReceipt";
import { lineItem, order, ticket } from "./fixtures";

const TZ = "Asia/Kolkata";

describe("StatusBanner", () => {
  const cases = [
    ["confirmed", "You're in"],
    ["pending_approval", "Awaiting approval"],
    ["declined", "Registration declined"],
    ["cancelled", "Registration cancelled"],
    ["refund_pending", "Refund in progress"],
  ] as const;
  for (const [status, title] of cases) {
    test(`shows "${title}" for ${status}`, () => {
      render(<StatusBanner status={status} hasPaidOrder={false} />);
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
      expect(screen.getByTestId("registration-status")).toHaveAttribute(
        "data-status",
        status,
      );
    });
  }

  test("a declined paid order says the payment is being refunded", () => {
    render(<StatusBanner status="declined" hasPaidOrder />);
    expect(screen.getByText(/payment is being refunded/)).toBeInTheDocument();
  });

  test("a declined free order makes no refund claim", () => {
    render(<StatusBanner status="declined" hasPaidOrder={false} />);
    expect(screen.queryByText(/refund/i)).toBeNull();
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
    const links = screen.getAllByRole("link", { name: "View pass" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/passes/a",
      "/passes/u",
    ]);
  });

  test("shows type, holder, code and a status label", () => {
    render(<TicketList timeZone={TZ} tickets={[ticket()]} />);
    expect(screen.getByRole("heading", { name: "Your ticket" })).toBeInTheDocument();
    expect(screen.getByText("General Admission")).toBeInTheDocument();
    expect(screen.getByText(/Priya Sharma/)).toBeInTheDocument();
    expect(screen.getByText("GFS-482910")).toBeInTheDocument();
    expect(screen.getByTestId("ticket-status")).toHaveTextContent("Active");
  });

  test("pluralises the heading for several tickets", () => {
    render(
      <TicketList
        timeZone={TZ}
        tickets={[ticket({ id: "a" }), ticket({ id: "b" })]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Your tickets" })).toBeInTheDocument();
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
    expect(screen.getByTestId("ticket-status")).toHaveTextContent("Checked in");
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

  test("lists answers under the ticket and omits the block when there are none", () => {
    const { rerender } = render(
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
    const answers = screen.getByTestId("registration-answers");
    expect(within(answers).getByText("College")).toBeInTheDocument();
    expect(within(answers).getByText("NIT Calicut")).toBeInTheDocument();

    rerender(<TicketList timeZone={TZ} tickets={[ticket({ responses: [] })]} />);
    expect(screen.queryByTestId("registration-answers")).toBeNull();
  });
});

describe("OrderReceipt", () => {
  afterEach(() => {
    delete (window as { print?: unknown }).print;
  });

  test("labels the document Receipt, never Tax Invoice", () => {
    render(<ReceiptSection timeZone={TZ} orders={[order()]} />);
    expect(screen.getByRole("heading", { name: "Receipt" })).toBeInTheDocument();
    expect(screen.queryByText(/tax invoice/i)).toBeNull();
  });

  test("shows reference, provider, transaction id and paid status", () => {
    render(<OrderReceipt timeZone={TZ} order={order()} />);
    expect(screen.getByText("#ORD1ABCD")).toBeInTheDocument();
    expect(screen.getByTestId("receipt-provider")).toHaveTextContent("Razorpay");
    expect(screen.getByTestId("receipt-transaction")).toHaveTextContent("pay_Abc123");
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
    expect(screen.getByTestId("receipt-free")).toHaveTextContent("Free registration");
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
    expect(rows).toEqual(["price", "discount", "tax", "platformFee", "gatewayFee"]);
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

  test("Download receipt marks this receipt for print, prints, then clears the mark", () => {
    let printed = 0;
    window.print = () => {
      printed += 1;
    };
    render(<OrderReceipt timeZone={TZ} order={order()} />);
    const receipt = screen.getByTestId("order-receipt");
    fireEvent.click(screen.getByTestId("download-receipt"));
    expect(printed).toBe(1);
    expect(receipt).toHaveAttribute("data-print-target", "true");
    window.dispatchEvent(new Event("afterprint"));
    expect(receipt).not.toHaveAttribute("data-print-target");
  });

  test("renders nothing when there are no orders", () => {
    const { container } = render(<ReceiptSection timeZone={TZ} orders={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
