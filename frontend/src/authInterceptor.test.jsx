import { describe, it, expect, vi } from "vitest";
import axios from "axios";

// App.jsx installs its refresh interceptor once, at import.
const rejected = async () => {
  vi.resetModules();
  await import("./App.jsx");
  const calls = axios.interceptors.response.use.mock.calls;
  return calls[calls.length - 1][1];
};

const refreshCalls = () => axios.post.mock.calls.filter(([url]) => url.endsWith("/auth/refresh"));

describe("refresh interceptor", () => {
  it("treats a 401 from sign-in as a form error, not an expired session", async () => {
    localStorage.setItem("vigil_refresh_token", "refresh-456");
    const onRejected = await rejected();
    const err = { response: { status: 401 }, config: { url: "http://api/api/v1/auth/login" } };

    await expect(onRejected(err)).rejects.toBe(err);
    expect(refreshCalls()).toHaveLength(0);
  });

  it("refreshes when a protected call gets 401", async () => {
    localStorage.setItem("vigil_refresh_token", "refresh-456");
    vi.spyOn(console, "error").mockImplementation(() => {}); // jsdom can't navigate on sign-out
    axios.post.mockRejectedValue(new Error("refresh failed"));
    const onRejected = await rejected();
    const err = { response: { status: 401 }, config: { url: "http://api/api/v1/glue/jobs", headers: {} } };

    await expect(onRejected(err)).rejects.toThrow("refresh failed");
    expect(refreshCalls()).toHaveLength(1);
  });
});
