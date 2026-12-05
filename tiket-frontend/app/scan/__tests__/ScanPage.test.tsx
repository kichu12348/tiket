import { describe, expect, test, mock, beforeEach } from "bun:test";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { ScanResultPayload } from "@/types/operations";
import ScanPage from "@/app/scan/page";

const EVENT_ID = "evt-test-101";

const successPayload: ScanResultPayload = {
  message: "Attendee checked in (#1 today, 1 total).",
  status: "used",
  checkInDate: "2030-01-01",
  todayCheckInCount: 1,
  totalCheckIns: 1,
  checkedInAt: "2030-01-01T10:00:00.000Z",
  ticket: { id: "tkt-1", status: "used" },
};

const mockScanTicketCode = mock(
  async (_eventId: string, _code: string): Promise<ScanResultPayload> =>
    successPayload,
);

const mockToggleManualCheckIn = mock(
  async (_eventId: string, _ticketId: string, _undo?: boolean) => ({
    message: "Check-in undone.",
    status: "active",
    checkedInAt: null,
  }),
);

const mockFetchOperationsAttendees = mock(
  async (_eventId: string, _params?: { search?: string; limit?: number }) => ({
    attendees: [
      {
        id: "tkt-1",
        qrCode: "EXO-1001",
        status: "used",
        checkInCount: 1,
        checkedInToday: true,
        checkedInAt: "2030-01-01T10:00:00.000Z",
        ticketName: "VIP Pass",
        user: { id: "u-1", name: "Alice Johnson", email: "alice@example.com" },
      },
    ],
    total: 1,
    page: 1,
    limit: 1,
    totalPages: 1,
  }),
);

mock.module("@/api/operations", () => ({
  scanTicketCode: mockScanTicketCode,
  toggleManualCheckIn: mockToggleManualCheckIn,
  fetchOperationsAttendees: mockFetchOperationsAttendees,
  decideApproval: mock(async () => ({})),
}));

mock.module("sonner", () => ({
  toast: { success: mock(), error: mock(), info: mock(), warning: mock() },
}));

function submitCode(code: string) {
  fireEvent.change(screen.getByTestId("scan-code-input"), {
    target: { value: code },
  });
  fireEvent.click(screen.getByTestId("scan-submit"));
}

describe("ScanPage", () => {
  beforeEach(() => {
    mockScanTicketCode.mockClear();
    mockToggleManualCheckIn.mockClear();
    mockFetchOperationsAttendees.mockClear();
    mockScanTicketCode.mockImplementation(async () => successPayload);
  });

  test("shows a prompt and falls back to typing when there is no camera", () => {
    render(<ScanPage />);

    expect(screen.getByText("Scan Tickets")).toBeDefined();
    expect(screen.getByTestId("scan-feedback-idle")).toBeDefined();
    // happy-dom has no camera, so the viewfinder explains and offers a retry.
    expect(screen.getByTestId("scan-retry-camera")).toBeDefined();
    expect(screen.getByTestId("scan-code-input")).toBeDefined();
  });

  test("checks a ticket in, upper-cases the code and shows the guest", async () => {
    render(<ScanPage />);
    submitCode("exo-1001");

    await waitFor(() => {
      expect(mockScanTicketCode).toHaveBeenCalledWith(EVENT_ID, "EXO-1001");
    });
    await screen.findByTestId("scan-feedback-success");
    await waitFor(() => {
      expect(screen.getAllByText("Alice Johnson").length).toBeGreaterThan(0);
    });
    expect(mockFetchOperationsAttendees).toHaveBeenCalledWith(EVENT_ID, {
      search: "EXO-1001",
      limit: 1,
    });
    expect(screen.getByTestId("scan-recent")).toBeDefined();
    expect(
      (screen.getByTestId("scan-code-input") as HTMLInputElement).value,
    ).toBe("");
  });

  test("shows the server's reason when a ticket is rejected and keeps the code", async () => {
    mockScanTicketCode.mockImplementationOnce(async () => {
      throw { response: { data: { error: "Ticket has already been checked in." } } };
    });
    render(<ScanPage />);
    submitCode("EXO-2002");

    const feedback = await screen.findByTestId("scan-feedback-error");
    expect(feedback.textContent).toContain("Ticket has already been checked in.");
    expect(feedback.textContent).toContain("Not valid");
    expect(
      (screen.getByTestId("scan-code-input") as HTMLInputElement).value,
    ).toBe("EXO-2002");
  });

  test("ignores the same code scanned again within a few seconds", async () => {
    render(<ScanPage />);
    submitCode("EXO-3003");
    await screen.findByTestId("scan-feedback-success");

    submitCode("EXO-3003");
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(mockScanTicketCode).toHaveBeenCalledTimes(1);
  });

  test("undo reverses the check-in", async () => {
    render(<ScanPage />);
    submitCode("EXO-1001");

    fireEvent.click(await screen.findByTestId("scan-undo"));

    await waitFor(() => {
      expect(mockToggleManualCheckIn).toHaveBeenCalledWith(
        EVENT_ID,
        "tkt-1",
        true,
      );
    });
    await screen.findByTestId("scan-feedback-undone");
  });

  test("the check-in button stays disabled until a code is entered", () => {
    render(<ScanPage />);
    const button = screen.getByTestId("scan-submit") as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    fireEvent.change(screen.getByTestId("scan-code-input"), {
      target: { value: "x" },
    });
    expect(button.disabled).toBe(false);
  });
});
