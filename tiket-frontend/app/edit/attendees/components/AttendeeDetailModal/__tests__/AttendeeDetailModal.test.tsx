import "@/happydom";
import { describe, expect, test, mock, beforeEach } from "bun:test";
import React from "react";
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
import type {
  AttendeeDetailResponse,
  AttendeeFormResponsesResponse,
} from "@/types/attendee";
import AttendeeDetailModal from "../index";

const detail: AttendeeDetailResponse = {
  attendee: {
    id: "tkt-1",
    qrCode: "QR-1",
    status: "active",
    createdAt: "2026-02-01T10:00:00.000Z",
    user: { id: "usr-1", name: "Alice Johnson", email: "alice@example.com" },
    ticketType: { id: "tt-1", name: "General Admission", price: "0.00" },
    order: {
      id: "ord-1",
      totalAmount: "0.00",
      paymentStatus: "success",
      createdAt: "2026-02-01T10:00:00.000Z",
    },
    checkedInAt: null,
  },
  checkIns: [],
};

let formResponses: AttendeeFormResponsesResponse = { responses: [] };
const mockGetAttendeeFormResponses = mock(async () => formResponses);

// Spread the real module so other test files keep the exports they rely on.
const actualAttendeesApi = await import("@/api/attendees");
mock.module("@/api/attendees", () => ({
  ...actualAttendeesApi,
  getAttendeeFormResponses: mockGetAttendeeFormResponses,
}));

async function openAnswers() {
  render(
    <AttendeeDetailModal
      eventId="evt-1"
      detail={detail}
      isLoading={false}
      onClose={mock()}
      onToggleCheckIn={mock()}
      onCancelTicket={mock()}
    />,
  );
  fireEvent.click(screen.getByText("Registration Form Answers"));
  await waitFor(() => {
    expect(mockGetAttendeeFormResponses).toHaveBeenCalled();
  });
}

describe("AttendeeDetailModal registration answers", () => {
  beforeEach(() => {
    mockGetAttendeeFormResponses.mockClear();
  });

  test("a plain answer still renders as text", async () => {
    formResponses = {
      responses: [
        {
          fieldId: "f-diet",
          label: "Dietary",
          fieldType: "text",
          value: "Vegetarian",
        },
      ],
    };
    await openAnswers();
    const text = await screen.findByText("Vegetarian");
    expect(text.tagName).not.toBe("LI");
  });

  test("a file answer keeps its download button", async () => {
    formResponses = {
      responses: [
        {
          fieldId: "f-id",
          label: "Government ID",
          fieldType: "file",
          value: "file:upload-1",
        },
      ],
    };
    await openAnswers();
    expect(await screen.findByText("Download file")).toBeInTheDocument();
  });

  test("an empty answer shows the placeholder", async () => {
    formResponses = {
      responses: [
        {
          fieldId: "f-empty",
          label: "Company",
          fieldType: "text",
          value: "",
        },
      ],
    };
    await openAnswers();
    expect(await screen.findByText("(No answer provided)")).toBeInTheDocument();
  });

  test("an empty Multi Select answer shows the placeholder", async () => {
    formResponses = {
      responses: [
        {
          fieldId: "f-skills",
          label: "Skills",
          fieldType: "multi_select",
          value: [],
        },
      ],
    };
    await openAnswers();
    expect(await screen.findByText("(No answer provided)")).toBeInTheDocument();
  });

  test("a Multi Select answer renders one list item per option", async () => {
    formResponses = {
      responses: [
        {
          fieldId: "f-skills",
          label: "Skills",
          fieldType: "multi_select",
          value: ["React", "Bun"],
        },
      ],
    };
    await openAnswers();

    const react = await screen.findByText("React");
    const bun = await screen.findByText("Bun");
    expect(react.tagName).toBe("LI");
    expect(bun.tagName).toBe("LI");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText(/\[/)).toBeNull();
    expect(screen.queryByText(/"/)).toBeNull();
  });
});
