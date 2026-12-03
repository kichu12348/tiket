import "@/happydom";
import { describe, expect, test } from "bun:test";
import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { TicketType } from "@/types/ticketType";
import { TicketSelector } from "../index";

const base: TicketType = {
  id: "tt-1",
  eventId: "evt-1",
  name: "Workshop",
  description: null,
  price: "200.00",
  quantityLimit: 100,
  saleStart: null,
  saleEnd: null,
  isHidden: false,
  isClosed: false,
  isRefundable: false,
  refundableUntil: null,
  isTransferable: false,
  maxTransfers: 0,
  passFeeToCustomer: true,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
const tickets: TicketType[] = [
  base,
  { ...base, id: "tt-2", name: "Community", price: "0.00" },
];

function Harness({ onSelect }: { onSelect?: (id: string) => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <TicketSelector
      ticketTypes={tickets}
      selectedId={selectedId}
      onSelect={(id) => {
        onSelect?.(id);
        setSelectedId(id);
      }}
      hasError={false}
    />
  );
}

describe("TicketSelector", () => {
  test("has no increment or decrement controls", () => {
    render(<Harness />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.queryByLabelText(/quantity/i)).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(tickets.length);
  });

  test("selects one ticket at a time", () => {
    const picked: string[] = [];
    render(<Harness onSelect={(id) => picked.push(id)} />);
    const [first, second] = screen.getAllByRole("radio");
    expect(first).toHaveAttribute("aria-checked", "false");
    fireEvent.click(first!);
    expect(first).toHaveAttribute("aria-checked", "true");
    expect(second).toHaveAttribute("aria-checked", "false");
    fireEvent.click(second!);
    expect(first).toHaveAttribute("aria-checked", "false");
    expect(second).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getAllByRole("radio").filter(
        (card) => card.getAttribute("aria-checked") === "true",
      ),
    ).toHaveLength(1);
    expect(picked).toEqual(["tt-1", "tt-2"]);
  });
});