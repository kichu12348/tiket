import "@/happydom";
import { describe, expect, mock, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import Navbar from "../index";

function openMenu() {
  fireEvent.pointerDown(screen.getByRole("button", { name: "Account menu" }), {
    button: 0,
    ctrlKey: false,
  });
}

describe("Navbar", () => {
  test("shows Sign In when signed out", () => {
    render(<Navbar isAuthenticated={false} />);
    expect(screen.getByRole("link", { name: "Sign In" })).toHaveAttribute(
      "href",
      "/signin",
    );
    expect(screen.queryByRole("button", { name: "Account menu" })).toBeNull();
  });

  test("shows the user's initials on the account button", () => {
    render(<Navbar isAuthenticated user={{ name: "Ada Lovelace" }} />);
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent(
      "AL",
    );
  });

  test("falls back to a smiley when there is no user data", () => {
    render(<Navbar isAuthenticated />);
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent(
      ":)",
    );
  });

  test("the menu links to Home, Settings and the public profile", async () => {
    render(
      <Navbar isAuthenticated user={{ name: "Ada Lovelace", slug: "ada" }} />,
    );
    openMenu();
    expect(await screen.findByRole("menuitem", { name: "Home" })).toHaveAttribute(
      "href",
      "/home",
    );
    expect(screen.getByRole("menuitem", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings",
    );
    expect(
      screen.getByRole("menuitem", { name: "View profile" }),
    ).toHaveAttribute("href", "/usr/ada");
  });

  test("hides View profile when the username is unknown", async () => {
    render(<Navbar isAuthenticated user={{ name: "Ada" }} />);
    openMenu();
    await screen.findByRole("menuitem", { name: "Settings" });
    expect(screen.queryByRole("menuitem", { name: "View profile" })).toBeNull();
  });

  test("only offers Sign out when a handler is given, and calls it", async () => {
    const { unmount } = render(<Navbar isAuthenticated user={{ name: "Ada" }} />);
    openMenu();
    await screen.findByRole("menuitem", { name: "Settings" });
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).toBeNull();
    unmount();

    const onSignOut = mock(async () => {});
    render(
      <Navbar isAuthenticated user={{ name: "Ada" }} onSignOut={onSignOut} />,
    );
    openMenu();
    const item = await screen.findByRole("menuitem", { name: "Sign out" });
    await act(async () => {
      fireEvent.click(item);
    });
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
