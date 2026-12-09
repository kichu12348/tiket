import { describe, expect, test, mock, beforeEach } from "bun:test";
import React from "react";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

try {
  GlobalRegistrator.register();
} catch {
  // Already registered
}

// Bridge duplicate React instances between root @testing-library/react and frontend node_modules/react
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rFrontend = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rTesting = require(
    require.resolve("react", {
      paths: [require.resolve("@testing-library/react")],
    }),
  );
  const i1 =
    rFrontend.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const i2 =
    rTesting.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (i1 && i2 && i1 !== i2) {
    Object.defineProperty(i1, "H", {
      get() {
        return i2.H;
      },
      set(v) {
        i2.H = v;
      },
    });
    Object.defineProperty(i1, "A", {
      get() {
        return i2.A;
      },
      set(v) {
        i2.A = v;
      },
    });
  }
} catch {
  // Ignore if already unified
}

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { TicketPassData } from "@/types/ticket";
import { formatLocation } from "../utils/formatLocation";
import { PassFallback } from "../components/PassFallback";
import { PassSkeleton } from "../components/PassSkeleton";
import { PassActions } from "../components/PassActions";
import { PassError } from "../components/PassError";
import { CustomTicketCanvas } from "../components/CustomTicketCanvas";
import { interpolatePassToken } from "../utils/interpolatePassToken";
import { testRouterState } from "@/testing-library";
import TicketPassPage from "@/app/passes/[ticketId]/page";

// Mock @tanstack/react-router
let mockParams = { ticketId: "ticket-active-1" };
Object.defineProperty(testRouterState, "params", {
  get: () => ({ eventId: "evt-test-101", ...mockParams }),
  configurable: true,
});

// Mock framer-motion to simplify DOM testing
mock.module("framer-motion", () => ({
  motion: {
    div: ({
      children,
      className,
      ...props
    }: React.HTMLAttributes<HTMLDivElement>) => (
      <div className={className} {...props}>
        {children}
      </div>
    ),
  },
}));

// Mock api/tickets
const mockGetTicketPass = mock();
const mockInitiateTicketTransfer = mock();
const mockCancelTicket = mock();
const mockRequestTicketRefund = mock();

mock.module("@/api/tickets", () => ({
  getTicketPass: mockGetTicketPass,
  initiateTicketTransfer: mockInitiateTicketTransfer,
  transferTicket: mockInitiateTicketTransfer,
  acceptTicketTransfer: mock(),
  acceptTransfer: mock(),
  cancelTicket: mockCancelTicket,
  requestTicketRefund: mockRequestTicketRefund,
}));

const mockActiveTicket: TicketPassData = {
  id: "ticket-active-1",
  qrCode: "TIKET_ENTRY_QR_ABC123",
  status: "active",
  createdAt: "2026-11-01T10:00:00Z",
  event: {
    id: "event-1",
    title: "Global Tech Summit 2026",
    slug: "global-tech-summit-2026",
    startDate: "2026-12-15T09:30:00Z",
    endDate: "2026-12-15T18:00:00Z",
    locationType: "offline",
    locationDetails: {
      name: "Grand Ballroom",
      address: "100 Innovation Way, Suite 400",
      city: "San Francisco",
      state: "CA",
      country: "USA",
    },
    timezone: "America/Los_Angeles",
    coverImage: null,
  },
  ticketType: {
    id: "tt-vip-1",
    name: "VIP All-Access",
    price: "15000",
    description: "Includes keynote and workshop access",
    isTransferable: true,
    isRefundable: true,
    templateImageUrl: null,
    templateConfig: null,
  },
  attendee: {
    id: "user-1",
    name: "Alex Morgan",
    email: "alex.morgan@example.com",
  },
  order: {
    id: "order-1",
    totalAmount: "15000",
    paymentStatus: "paid",
    createdAt: "2026-11-01T10:00:00Z",
  },
  responses: [
    {
      fieldId: "field-company",
      name: "company",
      label: "Company",
      value: "Antigravity Labs",
    },
    {
      fieldId: "field-tshirt",
      name: "tshirt_size",
      label: "T-Shirt Size",
      value: "Large",
    },
  ],
};

const mockPendingApprovalTicket: TicketPassData = {
  ...mockActiveTicket,
  id: "ticket-pending-1",
  status: "pending_approval",
  qrCode: "TIKET_ENTRY_QR_PENDING",
  ticketType: {
    ...mockActiveTicket.ticketType,
    isTransferable: true,
  },
};

const mockPerTierTemplateConfig = {
  canvasWidth: 600,
  canvasHeight: 300,
  layers: [
    {
      id: "el-attendee-name",
      type: "text" as const,
      name: "Delegate Name",
      tokenOrText: "{{name}}",
      x: 48,
      y: 110,
      width: 240,
      height: 36,
      rotation: 12,
      fontSize: 22,
      fontWeight: "700",
      fontColor: "#ffffff",
      maxLines: 1,
      lineSpacing: 0,
    },
    {
      id: "el-ticket-type",
      type: "text" as const,
      name: "Ticket Title",
      tokenOrText: "TIER: {{ticket_type}}",
      x: 48,
      y: 160,
      width: 220,
      height: 28,
      rotation: 0,
      fontSize: 16,
      fontWeight: "600",
      fontColor: "#28a745",
      maxLines: 1,
      lineSpacing: 0,
    },
    {
      id: "el-form-company",
      type: "text" as const,
      name: "Company",
      tokenOrText: "{{form.company}}",
      x: 48,
      y: 200,
      width: 220,
      height: 28,
      rotation: 0,
      fontSize: 14,
      fontWeight: "500",
      fontColor: "#cbd5e1",
      maxLines: 1,
      lineSpacing: 0,
    },
    {
      id: "el-qr-code",
      type: "qr" as const,
      name: "QR Code",
      tokenOrText: "{{ticket_code}}",
      x: 420,
      y: 80,
      width: 140,
      height: 140,
      rotation: 45,
      fontSize: 14,
      fontColor: "#000000",
      qrColor: "#000000",
      qrBgColor: "#ffffff",
      maxLines: 1,
      lineSpacing: 0,
    },
  ],
};

const mockCustomActiveTicket: TicketPassData = {
  ...mockActiveTicket,
  id: "ticket-custom-active-1",
  ticketType: {
    ...mockActiveTicket.ticketType,
    templateImageUrl: "https://cdn.example.com/tickets/figma-badge-bg.png",
    templateConfig: mockPerTierTemplateConfig,
  },
};

const mockCustomPendingTicket: TicketPassData = {
  ...mockPendingApprovalTicket,
  id: "ticket-custom-pending-1",
  ticketType: {
    ...mockPendingApprovalTicket.ticketType,
    templateImageUrl: "https://cdn.example.com/tickets/figma-badge-bg.png",
    templateConfig: mockPerTierTemplateConfig,
  },
};

describe("formatLocation utility", () => {
  test("formats online events correctly", () => {
    expect(formatLocation("online")).toBe("Online Event");
  });

  test("formats offline events with place name, city, and state", () => {
    const loc = {
      name: "Grand Palace",
      city: "Bengaluru",
      state: "Karnataka",
    };
    expect(formatLocation("offline", loc)).toBe(
      "Grand Palace, Bengaluru, Karnataka",
    );
  });

  test("formats hybrid events by appending (Hybrid)", () => {
    const loc = {
      name: "Convention Center",
      city: "Austin",
      state: "TX",
    };
    expect(formatLocation("hybrid", loc)).toBe(
      "Convention Center, Austin, TX (Hybrid)",
    );
  });

  test("falls back to Venue TBA when details are empty", () => {
    expect(formatLocation("offline", null)).toBe("Venue TBA");
  });
});

describe("PassFallback component", () => {
  test("renders a large QR with the attendee name, ticket type and code for an active ticket", () => {
    render(<PassFallback pass={mockActiveTicket} />);

    expect(screen.getByTestId("qr-container")).toBeInTheDocument();
    expect(screen.getByTestId("styled-qr")).toBeInTheDocument();
    expect(screen.getByText("Alex Morgan")).toBeInTheDocument();
    expect(screen.getByText("VIP All-Access")).toBeInTheDocument();
    expect(screen.getByTestId("pass-code")).toHaveTextContent(
      "TIKET_ENTRY_QR_ABC123",
    );
    expect(
      screen.getByText("Present this code at venue entrance"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("status-badge-container")).toBeNull();
  });

  test("does not render form responses, email or location", () => {
    render(<PassFallback pass={mockActiveTicket} />);

    expect(screen.queryByText("alex.morgan@example.com")).toBeNull();
    expect(screen.queryByText("Grand Ballroom, San Francisco, CA")).toBeNull();
    expect(screen.queryByText("Antigravity Labs")).toBeNull();
    expect(screen.queryByTestId("pass-custom-responses")).toBeNull();
  });

  test("hides the QR code and shows a status badge for pending_approval", () => {
    render(<PassFallback pass={mockPendingApprovalTicket} />);

    expect(screen.queryByTestId("qr-container")).toBeNull();
    expect(screen.queryByTestId("styled-qr")).toBeNull();
    expect(screen.getByTestId("ticket-status-badge").textContent).toContain(
      "PENDING APPROVAL",
    );
    expect(
      screen.getByText(/Registration awaiting organizer approval/i),
    ).toBeInTheDocument();
  });

  test("hides the QR code and shows a status badge for cancelled and refunded passes", () => {
    const { unmount } = render(
      <PassFallback pass={{ ...mockActiveTicket, status: "cancelled" }} />,
    );
    expect(screen.queryByTestId("qr-container")).toBeNull();
    expect(screen.getByText("CANCELLED")).toBeInTheDocument();
    unmount();

    render(<PassFallback pass={{ ...mockActiveTicket, status: "refunded" }} />);
    expect(screen.queryByTestId("qr-container")).toBeNull();
    expect(screen.getByText("REFUNDED")).toBeInTheDocument();
  });

  test("keeps the QR but marks a used pass as checked in", () => {
    render(<PassFallback pass={{ ...mockActiveTicket, status: "used" }} />);

    expect(screen.getByTestId("qr-container")).toBeInTheDocument();
    expect(screen.getByTestId("ticket-status-badge")).toHaveTextContent(
      "CHECKED IN",
    );
    expect(screen.getByText("Already checked in")).toBeInTheDocument();
  });
});

describe("PassSkeleton component", () => {
  test("renders a busy placeholder without any ticket details", () => {
    render(<PassSkeleton />);

    const skeleton = screen.getByTestId("pass-skeleton");
    expect(skeleton).toHaveAttribute("aria-busy", "true");
    expect(skeleton.textContent).toBe("");
  });
});

describe("PassActions & Ticket Transfer", () => {
  beforeEach(() => {
    mockInitiateTicketTransfer.mockReset();
  });

  test("renders download pass button and triggers download action", () => {
    const handleDownload = mock();
    render(
      <PassActions
        handleDownload={handleDownload}
        ticketId="ticket-1"
        isTransferable={false}
        status="active"
      />,
    );

    const downloadBtn = screen.getByTestId("download-pass-btn");
    expect(downloadBtn).toBeInTheDocument();
    fireEvent.click(downloadBtn);
    expect(handleDownload).toHaveBeenCalledTimes(1);

    // Transfer button must not exist when isTransferable is false
    expect(screen.queryByTestId("transfer-ticket-btn")).toBeNull();
  });

  test("does not render transfer button when ticket is pending_approval even if isTransferable is true", () => {
    render(
      <PassActions
        handleDownload={mock()}
        ticketId="ticket-pending-1"
        isTransferable={true}
        status="pending_approval"
      />,
    );

    expect(screen.queryByTestId("transfer-ticket-btn")).toBeNull();
  });

  test("renders transfer button for active transferable pass and submits transfer cleanly", async () => {
    mockInitiateTicketTransfer.mockResolvedValueOnce({
      id: "transfer-123",
      ticketId: "ticket-active-1",
      fromUserId: "user-1",
      toUserId: "user-2",
      status: "pending",
      createdAt: "2026-11-04T00:00:00Z",
    });

    const onTransferSuccess = mock();

    render(
      <PassActions
        handleDownload={mock()}
        ticketId="ticket-active-1"
        isTransferable={true}
        status="active"
        onTransferSuccess={onTransferSuccess}
      />,
    );

    const transferBtn = screen.getByTestId("transfer-ticket-btn");
    expect(transferBtn).toBeInTheDocument();

    // Open transfer modal
    fireEvent.click(transferBtn);
    expect(screen.getByTestId("transfer-modal")).toBeInTheDocument();

    const emailInput = screen.getByTestId("transfer-email-input");
    const form = screen.getByTestId("transfer-form");

    // Invalid email triggers validation error
    fireEvent.change(emailInput, { target: { value: "invalid-email" } });
    fireEvent.submit(form);
    expect(screen.getByTestId("transfer-error")).toBeInTheDocument();
    expect(mockInitiateTicketTransfer).not.toHaveBeenCalled();

    // Enter valid email and submit
    fireEvent.change(emailInput, {
      target: { value: "recipient@example.com" },
    });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mockInitiateTicketTransfer).toHaveBeenCalledWith(
        "ticket-active-1",
        { targetEmail: "recipient@example.com" },
      );
    });

    await waitFor(() => {
      expect(onTransferSuccess).toHaveBeenCalledWith("recipient@example.com");
      expect(
        screen.getByTestId("transfer-success-message"),
      ).toBeInTheDocument();
    });
  });
});

describe("PassError component", () => {
  test("renders 401 unauthenticated error with sign-in link", () => {
    render(
      <PassError
        statusCode={401}
        message="Please sign in to view this ticket pass."
      />,
    );

    expect(screen.getByText("Authentication Required")).toBeInTheDocument();
    expect(screen.getByText("Sign In to Tiket")).toBeInTheDocument();
  });

  test("renders 403 access restricted error cleanly", () => {
    render(
      <PassError
        statusCode={403}
        message="You do not have permission to view this ticket pass."
      />,
    );

    expect(screen.getByText("Access Restricted")).toBeInTheDocument();
    expect(
      screen.getByText("You do not have permission to view this ticket pass."),
    ).toBeInTheDocument();
  });

  test("renders 404 ticket not found error cleanly", () => {
    render(<PassError statusCode={404} message="Ticket pass not found." />);

    expect(screen.getByText("Ticket Not Found")).toBeInTheDocument();
    expect(screen.getByText("Ticket pass not found.")).toBeInTheDocument();
  });
});

describe("TicketPassPage Integration", () => {
  beforeEach(() => {
    mockGetTicketPass.mockReset();
  });

  test("shows the skeleton while the pass is loading", () => {
    mockParams = { ticketId: "ticket-active-1" };
    mockGetTicketPass.mockReturnValueOnce(new Promise(() => {}));

    render(<TicketPassPage />);

    expect(screen.getByTestId("pass-skeleton")).toBeInTheDocument();
    expect(screen.queryByTestId("pass-fallback")).toBeNull();
  });

  test("renders the QR fallback with only name, ticket type and code when there is no template", async () => {
    mockParams = { ticketId: "ticket-active-1" };
    mockGetTicketPass.mockResolvedValueOnce(mockActiveTicket);

    render(<TicketPassPage />);

    await waitFor(() => {
      expect(screen.getByTestId("pass-fallback")).toBeInTheDocument();
      expect(screen.getByText("VIP All-Access")).toBeInTheDocument();
      expect(screen.getByText("Alex Morgan")).toBeInTheDocument();
      expect(screen.getByTestId("pass-code")).toHaveTextContent(
        "TIKET_ENTRY_QR_ABC123",
      );
    });

    // The details card with form entries is gone.
    expect(screen.queryByText("alex.morgan@example.com")).toBeNull();
    expect(screen.queryByText("Grand Ballroom, San Francisco, CA")).toBeNull();
    expect(screen.queryByText("Antigravity Labs")).toBeNull();
    expect(screen.queryByTestId("pass-skeleton")).toBeNull();
    expect(screen.queryByTestId("custom-ticket-artboard")).toBeNull();

    // QR container should be present for active ticket
    expect(screen.getByTestId("qr-container")).toBeInTheDocument();

    // Both download and transfer buttons should be available
    expect(screen.getByTestId("download-pass-btn")).toBeInTheDocument();
    expect(screen.getByTestId("transfer-ticket-btn")).toBeInTheDocument();
  });

  test("renders pending_approval ticket pass without entry QR code", async () => {
    mockParams = { ticketId: "ticket-pending-1" };
    mockGetTicketPass.mockResolvedValueOnce(mockPendingApprovalTicket);

    render(<TicketPassPage />);

    await waitFor(() => {
      expect(screen.getByText("Global Tech Summit 2026")).toBeInTheDocument();
      expect(screen.getByTestId("ticket-status-badge")).toBeInTheDocument();
      expect(screen.getByText("PENDING APPROVAL")).toBeInTheDocument();
    });

    // Scannable QR code must be hidden
    expect(screen.queryByTestId("qr-container")).toBeNull();

    // Transfer button must not be shown for pending pass
    expect(screen.queryByTestId("transfer-ticket-btn")).toBeNull();
  });

  test("renders custom ticket canvas when ticketType has templateConfig and templateImageUrl", async () => {
    mockParams = { ticketId: "ticket-custom-active-1" };
    mockGetTicketPass.mockResolvedValueOnce(mockCustomActiveTicket);

    render(<TicketPassPage />);

    await waitFor(() => {
      expect(screen.getByTestId("custom-ticket-artboard")).toBeInTheDocument();
      expect(screen.getByTestId("custom-ticket-bg")).toHaveAttribute(
        "src",
        "https://cdn.example.com/tickets/figma-badge-bg.png",
      );
      expect(
        screen.getByTestId("custom-element-el-attendee-name"),
      ).toHaveTextContent("Alex Morgan");
      expect(
        screen.getByTestId("custom-element-el-ticket-type"),
      ).toHaveTextContent("TIER: VIP All-Access");
      expect(
        screen.getByTestId("custom-element-el-form-company"),
      ).toHaveTextContent("Antigravity Labs");
    });

    expect(screen.getByTestId("qr-container")).toBeInTheDocument();
    expect(screen.getByTestId("download-pass-btn")).toBeInTheDocument();

    // Only the template renders: no details card, no fallback.
    expect(screen.queryByTestId("pass-fallback")).toBeNull();
    expect(screen.queryByText("alex.morgan@example.com")).toBeNull();
    expect(screen.queryByTestId("pass-custom-responses")).toBeNull();

    // A blurred copy of the template image glows behind the ticket.
    expect(screen.getByTestId("template-glow")).toHaveAttribute(
      "src",
      "https://cdn.example.com/tickets/figma-badge-bg.png",
    );
  });

  test("renders custom ticket canvas with locked QR badge when pending approval", async () => {
    mockParams = { ticketId: "ticket-custom-pending-1" };
    mockGetTicketPass.mockResolvedValueOnce(mockCustomPendingTicket);

    render(<TicketPassPage />);

    await waitFor(() => {
      expect(screen.getByTestId("custom-ticket-artboard")).toBeInTheDocument();
      expect(screen.getByTestId("locked-qr-badge")).toBeInTheDocument();
      expect(screen.getByText("PENDING APPROVAL")).toBeInTheDocument();
    });

    // Scannable live QR code must be hidden
    expect(screen.queryByTestId("qr-container")).toBeNull();
    expect(screen.queryByText("TIKET_ENTRY_QR_PENDING")).toBeNull();
  });

  test("renders custom ticket canvas with neutral background when ticketType has templateConfig but no background image", async () => {
    const mockPerTicketNoBg: TicketPassData = {
      ...mockActiveTicket,
      id: "ticket-per-type-2",
      ticketType: {
        ...mockActiveTicket.ticketType,
        templateImageUrl: null,
        templateConfig: {
          canvasWidth: 2082,
          canvasHeight: 576,
          layers: [
            {
              id: "layer-text-1",
              type: "text",
              name: "Attendee Name",
              tokenOrText: "{{attendee.name}}",
              x: 100,
              y: 100,
              width: 400,
              height: 80,
              fontSize: 48,
              fontColor: "#ffffff",
              maxLines: 1,
              lineSpacing: 0,
            },
          ],
        },
      },
    };

    mockParams = { ticketId: "ticket-per-type-2" };
    mockGetTicketPass.mockResolvedValueOnce(mockPerTicketNoBg);

    render(<TicketPassPage />);

    await waitFor(() => {
      expect(screen.getByTestId("custom-ticket-artboard")).toBeInTheDocument();
      expect(screen.queryByTestId("custom-ticket-bg")).toBeNull();
      expect(screen.queryByTestId("template-glow")).toBeNull();
      expect(
        screen.getByTestId("custom-element-layer-text-1"),
      ).toHaveTextContent("Alex Morgan");
    });
  });
});

describe("CustomTicketCanvas component", () => {
  test("renders background image, canonical artboard dimensions and container", () => {
    render(<CustomTicketCanvas pass={mockCustomActiveTicket} />);

    const bg = screen.getByTestId("custom-ticket-bg");
    expect(bg).toBeInTheDocument();
    expect(bg).toHaveAttribute(
      "src",
      "https://cdn.example.com/tickets/figma-badge-bg.png",
    );

    const artboard = screen.getByTestId("custom-ticket-artboard");
    expect(artboard).toBeInTheDocument();
    expect(artboard.style.width).toBe("600px");
    expect(artboard.style.height).toBe("300px");
  });

  test("interpolates {{name}}, {{ticket_type}}, and {{form.company}} at exact canonical x, y, rotation coordinates", () => {
    render(<CustomTicketCanvas pass={mockCustomActiveTicket} />);

    const nameEl = screen.getByTestId("custom-element-el-attendee-name");
    expect(nameEl).toBeInTheDocument();
    expect(nameEl).toHaveTextContent("Alex Morgan");
    expect(nameEl.style.left).toBe("48px");
    expect(nameEl.style.top).toBe("110px");
    expect(nameEl.style.width).toBe("240px");
    expect(nameEl.style.height).toBe("36px");
    expect(nameEl.style.transform).toBe("rotate(12deg)");

    const typeEl = screen.getByTestId("custom-element-el-ticket-type");
    expect(typeEl).toBeInTheDocument();
    expect(typeEl).toHaveTextContent("TIER: VIP All-Access");
    expect(typeEl.style.left).toBe("48px");
    expect(typeEl.style.top).toBe("160px");
    expect(typeEl.style.width).toBe("220px");
    expect(typeEl.style.height).toBe("28px");
    expect(typeEl.style.transform).toBe("rotate(0deg)");

    const companyEl = screen.getByTestId("custom-element-el-form-company");
    expect(companyEl).toHaveTextContent("Antigravity Labs");
  });

  test("renders live scannable QR code at exact canonical coordinates and rotation when status is active", () => {
    render(<CustomTicketCanvas pass={mockCustomActiveTicket} />);

    const qrContainer = screen.getByTestId("qr-container");
    expect(qrContainer).toBeInTheDocument();
    expect(qrContainer.style.left).toBe("420px");
    expect(qrContainer.style.top).toBe("80px");
    expect(qrContainer.style.width).toBe("140px");
    expect(qrContainer.style.height).toBe("140px");
    expect(qrContainer.style.transform).toBe("rotate(45deg)");

    expect(screen.queryByTestId("locked-qr-badge")).toBeNull();
  });

  test("hides live QR code and renders locked status badge for pending_approval, cancelled, and refunded passes", () => {
    const statuses: Array<{ status: TicketPassData["status"]; label: string }> =
      [
        { status: "pending_approval", label: "PENDING APPROVAL" },
        { status: "cancelled", label: "CANCELLED" },
        { status: "refunded", label: "REFUNDED" },
      ];

    for (const { status, label } of statuses) {
      const { unmount } = render(
        <CustomTicketCanvas pass={{ ...mockCustomActiveTicket, status }} />,
      );

      expect(screen.queryByTestId("qr-container")).toBeNull();
      const lockedBadge = screen.getByTestId("locked-qr-badge");
      expect(lockedBadge).toBeInTheDocument();
      expect(lockedBadge).toHaveTextContent(label);
      expect(lockedBadge.style.left).toBe("420px");
      expect(lockedBadge.style.top).toBe("80px");
      expect(lockedBadge.style.width).toBe("140px");
      expect(lockedBadge.style.height).toBe("140px");
      expect(lockedBadge.style.transform).toBe("rotate(45deg)");
      expect(screen.queryByText("TIKET_ENTRY_QR_ABC123")).toBeNull();
      unmount();
    }
  });
});

describe("interpolatePassToken utility", () => {
  test("interpolates attendee, event, ticket, and form tokens by name, fieldId, and label", () => {
    expect(interpolatePassToken("{{name}} <{{email}}>", mockActiveTicket)).toBe(
      "Alex Morgan <alex.morgan@example.com>",
    );
    expect(
      interpolatePassToken(
        "{{event_title}} | {{ticket_type}} | {{ticket_code}} | {{ticket_id}}",
        mockActiveTicket,
      ),
    ).toBe(
      "Global Tech Summit 2026 | VIP All-Access | TIKET_ENTRY_QR_ABC123 | ticket-active-1",
    );
    expect(interpolatePassToken("{{event_location}}", mockActiveTicket)).toBe(
      "Grand Ballroom, San Francisco, CA",
    );
    expect(interpolatePassToken("{{event_date}}", mockActiveTicket)).not.toBe(
      "",
    );

    // Match form field by name, fieldId, and label
    expect(interpolatePassToken("{{form.tshirt_size}}", mockActiveTicket)).toBe(
      "Large",
    );
    expect(
      interpolatePassToken("{{form.field-tshirt}}", mockActiveTicket),
    ).toBe("Large");
    expect(
      interpolatePassToken("{{form.T-Shirt Size}}", mockActiveTicket),
    ).toBe("Large");
    expect(
      interpolatePassToken("{{form.unknown_field}}", mockActiveTicket),
    ).toBe("");
  });
});

describe("PassActions Refund Request & Cancellation Flows", () => {
  beforeEach(() => {
    mockCancelTicket.mockReset();
    mockRequestTicketRefund.mockReset();
  });

  test("paid refundable active ticket shows Request Refund modal and submits reason", async () => {
    mockRequestTicketRefund.mockResolvedValueOnce({
      id: "rr-1",
      status: "pending",
      amount: "1500.00",
      reason: "Schedule conflict",
      createdAt: "2026-11-28T10:00:00Z",
    });

    const onCancelSuccess = mock();

    render(
      <PassActions
        handleDownload={mock()}
        ticketId="ticket-paid-1"
        status="active"
        isRefundable={true}
        price="1500.00"
        onCancelSuccess={onCancelSuccess}
      />,
    );

    const requestBtn = screen.getByTestId("request-refund-btn");
    expect(requestBtn).toBeInTheDocument();
    expect(requestBtn).toHaveTextContent("Request Refund");
    expect(screen.queryByTestId("cancel-ticket-btn")).toBeNull();

    fireEvent.click(requestBtn);
    expect(screen.getByTestId("refund-request-modal")).toBeInTheDocument();

    const reasonInput = screen.getByTestId("refund-reason-input");
    fireEvent.change(reasonInput, { target: { value: "Schedule conflict" } });
    fireEvent.submit(screen.getByTestId("refund-request-form"));

    await waitFor(() => {
      expect(mockRequestTicketRefund).toHaveBeenCalledWith(
        "ticket-paid-1",
        "Schedule conflict",
      );
      expect(onCancelSuccess).toHaveBeenCalledTimes(1);
      expect(
        screen.getByTestId("refund-request-success-message"),
      ).toBeInTheDocument();
    });
  });

  test("paid active ticket with pending refundRequest hides Request Refund button and shows status badge", () => {
    render(
      <PassActions
        handleDownload={mock()}
        ticketId="ticket-paid-2"
        status="active"
        isRefundable={true}
        price="1500.00"
        refundRequest={{
          id: "rr-pending-1",
          status: "pending",
          amount: "1500.00",
          reason: "Cannot attend",
          createdAt: "2026-11-28T10:00:00Z",
        }}
      />,
    );

    expect(screen.queryByTestId("request-refund-btn")).toBeNull();
    expect(screen.queryByTestId("cancel-ticket-btn")).toBeNull();
    const statusBanner = screen.getByTestId("refund-request-status");
    expect(statusBanner).toBeInTheDocument();
    expect(statusBanner).toHaveTextContent(
      "Refund Requested (Pending Organizer Approval)",
    );
  });

  test("paid non-refundable active ticket hides cancel and refund buttons", () => {
    render(
      <PassActions
        handleDownload={mock()}
        ticketId="ticket-paid-3"
        status="active"
        isRefundable={false}
        price="1500.00"
      />,
    );

    expect(screen.queryByTestId("request-refund-btn")).toBeNull();
    expect(screen.queryByTestId("cancel-ticket-btn")).toBeNull();
  });

  test("free active ticket shows Cancel Registration flow and calls cancelTicket", async () => {
    mockCancelTicket.mockResolvedValueOnce({
      message: "Ticket cancelled successfully.",
    });

    const onCancelSuccess = mock();

    render(
      <PassActions
        handleDownload={mock()}
        ticketId="ticket-free-1"
        status="active"
        isRefundable={false}
        price="0.00"
        onCancelSuccess={onCancelSuccess}
      />,
    );

    const cancelBtn = screen.getByTestId("cancel-ticket-btn");
    expect(cancelBtn).toBeInTheDocument();
    expect(cancelBtn).toHaveTextContent("Cancel Registration");
    expect(screen.queryByTestId("request-refund-btn")).toBeNull();

    fireEvent.click(cancelBtn);
    expect(screen.getByTestId("cancel-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("confirm-cancel-btn"));

    await waitFor(() => {
      expect(mockCancelTicket).toHaveBeenCalledWith("ticket-free-1");
      expect(onCancelSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
