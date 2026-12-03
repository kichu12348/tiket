import "@/happydom";
import { describe, expect, mock, test } from "bun:test";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import CheckoutReview from "../index";
import type { TicketType } from "@/types/ticketType";
import type { Quote } from "@/types/commerce";

const paidTicket: TicketType = {
  id: "tt-paid",
  eventId: "evt-1",
  name: "VIP Pass",
  description: "Full access",
  price: "1000.00",
  quantityLimit: 100,
  saleStart: null,
  saleEnd: null,
  isHidden: false,
  isClosed: false,
  isRefundable: false,
  refundableUntil: null,
  isTransferable: true,
  maxTransfers: 1,
  passFeeToCustomer: true,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("CheckoutReview (server-driven quote)", () => {
  test("renders exact server quote breakdown with coupon discount, tax, and passed fee", () => {
    const quote: Quote = {
      totalPaise: 104436,
      currency: "INR",
      lines: [
        {
          ticketTypeId: "tt-paid",
          unitPricePaise: 100000,
          discountPaise: 20000,
          ticketTaxPaise: 14400,
          platformFeePaise: 8500,
          feeTaxPaise: 1536,
          totalPaise: 104436,
          passFeeToCustomer: true,
        },
      ],
      policy: { version: "v1" },
      coupon: {
        code: "VIP20",
        kind: "percent",
        value: 2000,
        ticketTypeIds: [],
      },
    };

    const onRemoveCoupon = mock();
    const onSubmit = mock();

    render(
      <CheckoutReview
        selectedTicket={paidTicket}
        attendee={{ name: "Aarav", email: "aarav@example.com" }}
        quote={quote}
        couponCode="VIP20"
        onCouponChange={mock()}
        appliedCoupon={quote.coupon ?? null}
        onApplyCoupon={mock()}
        onRemoveCoupon={onRemoveCoupon}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText("Aarav")).toBeInTheDocument();
    expect(screen.getByText("VIP Pass")).toBeInTheDocument();
    expect(screen.queryByText(/×/)).toBeNull();
    expect(screen.getByText("aarav@example.com")).toBeInTheDocument();
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
    expect(screen.getByText("Discount (VIP20)")).toBeInTheDocument();
    expect(screen.getByText("GST / Tax")).toBeInTheDocument();
    expect(screen.getByText("Platform fee")).toBeInTheDocument();
    expect(screen.getByText("Fee tax")).toBeInTheDocument();
    expect(screen.getByText("₹1,044.36")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Pay ₹1,044\.36/ }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove coupon" }));
    expect(onRemoveCoupon).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Pay ₹1,044\.36/ }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test("hides platform fee and fee tax when absorbed by organizer", () => {
    const quote: Quote = {
      totalPaise: 50000,
      currency: "INR",
      lines: [
        {
          ticketTypeId: "tt-paid",
          unitPricePaise: 50000,
          discountPaise: 0,
          ticketTaxPaise: 0,
          platformFeePaise: 2000,
          feeTaxPaise: 360,
          totalPaise: 50000,
          passFeeToCustomer: false,
        },
      ],
      policy: { version: "v1" },
      coupon: null,
    };

    render(
      <CheckoutReview
        selectedTicket={{ ...paidTicket, passFeeToCustomer: false }}
        attendee={{ name: "Guest", email: "guest@example.com" }}
        quote={quote}
        couponCode=""
        onCouponChange={mock()}
        appliedCoupon={null}
        onApplyCoupon={mock()}
        onRemoveCoupon={mock()}
        onSubmit={mock()}
      />,
    );

    expect(screen.queryByText("Platform fee")).not.toBeInTheDocument();
    expect(screen.queryByText("Fee tax")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Pay ₹500\.00/ }),
    ).toBeInTheDocument();
  });

  test("displays backend coupon error and triggers applyCoupon", () => {
    const onApplyCoupon = mock();
    const quote: Quote = {
      totalPaise: 100000,
      currency: "INR",
      lines: [
        {
          ticketTypeId: "tt-paid",
          unitPricePaise: 100000,
          discountPaise: 0,
          ticketTaxPaise: 0,
          platformFeePaise: 0,
          feeTaxPaise: 0,
          totalPaise: 100000,
          passFeeToCustomer: true,
        },
      ],
      policy: { version: "v1" },
      coupon: null,
    };

    render(
      <CheckoutReview
        selectedTicket={paidTicket}
        attendee={{ name: "Guest", email: "guest@example.com" }}
        quote={quote}
        couponCode="BADCODE"
        onCouponChange={mock()}
        appliedCoupon={null}
        onApplyCoupon={onApplyCoupon}
        onRemoveCoupon={mock()}
        couponError="Code is invalid or expired."
        onSubmit={mock()}
      />,
    );

    expect(screen.getByText("Code is invalid or expired.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApplyCoupon).toHaveBeenCalledWith("BADCODE");
  });
});
