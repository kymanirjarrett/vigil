import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import { serveSeed } from "./test/mockAxios";

// App reads the stored session at import, so each test imports it fresh.
async function renderAppAs(role, path) {
  localStorage.setItem("vigil_token", "access-123");
  localStorage.setItem("vigil_user", JSON.stringify({ id: "u1", email: `${role}@example.com`, role }));
  vi.resetModules();
  const { default: App } = await import("./App.jsx");
  serveSeed(axios);
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

describe("route guards", () => {
  it.each([
    ["analyst", "/app/admin/users"],
    ["analyst", "/app/audit"],
    ["guest", "/app/admin/permissions"],
    ["guest", "/app/sessions"],
  ])("sends %s away from %s to the dashboard", async (role, path) => {
    await renderAppAs(role, path);
    expect(await screen.findByRole("heading", { level: 1, name: "Pipeline health" })).toBeInTheDocument();
  });

  it.each([
    ["admin", "/app/admin/users", "User Management"],
    ["guest", "/app/audit", "Audit Log"],
  ])("lets %s open %s", async (role, path, title) => {
    await renderAppAs(role, path);
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  });
});
