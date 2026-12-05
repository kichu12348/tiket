import { afterAll, describe, expect, test, mock, beforeEach } from "bun:test";
import { render, fireEvent } from "@testing-library/react";
import { useSidebarStore } from "@/store/useSidebarStore";

// mock.module is process-wide in bun, so keep the real module to put back.
const realRouter = { ...(await import("@tanstack/react-router")) };

mock.module("@tanstack/react-router", () => ({
  useLocation: () => "/edit/evt-1/overview",
  Link: ({
    children,
    to,
    className,
    title,
    onClick,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
    title?: string;
    onClick?: () => void;
  }) => (
    <a href={to} className={className} title={title} onClick={onClick}>
      {children}
    </a>
  ),
}));

const { default: SidebarNav } = await import("../index");

afterAll(() => {
  mock.module("@tanstack/react-router", () => realRouter);
});

function backdropOf(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('[aria-hidden="true"]');
  if (!el) throw new Error("backdrop not rendered");
  return el;
}

describe("SidebarNav mobile menu backdrop", () => {
  beforeEach(() => {
    useSidebarStore.setState({ isCollapsed: true });
  });

  test("marks the menu open only while it is expanded", () => {
    const collapsed = render(<SidebarNav eventId="evt-1" />);
    expect(
      collapsed.container.querySelector("nav")?.getAttribute("data-sidebar-open"),
    ).toBe("false");
    collapsed.unmount();

    useSidebarStore.setState({ isCollapsed: false });
    const expanded = render(<SidebarNav eventId="evt-1" />);
    expect(
      expanded.container.querySelector("nav")?.getAttribute("data-sidebar-open"),
    ).toBe("true");
  });

  test("tapping the backdrop closes the menu", () => {
    useSidebarStore.setState({ isCollapsed: false });
    const { container } = render(<SidebarNav eventId="evt-1" />);

    fireEvent.click(backdropOf(container));

    expect(useSidebarStore.getState().isCollapsed).toBe(true);
  });
});
