import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$lib/server/auth-guards", () => ({
  requireApiPermission: vi.fn().mockResolvedValue({ user: { id: "u1" } }),
  getAuthenticatedUserRole: vi.fn(),
}));
vi.mock("$lib/services/calendar/calendar-ideas.server", () => ({
  generateWeekIdeas: vi
    .fn()
    .mockResolvedValue({ status: "ran", created: 5, kept: 0 }),
  listCalendarBrands: vi.fn().mockResolvedValue([{ id: 1 }]),
}));

const auth = await import("$lib/server/auth-guards");
const { POST } = await import("./+server");
const roleMock = auth.getAuthenticatedUserRole as unknown as ReturnType<
  typeof vi.fn
>;

function call() {
  const request = new Request("http://localhost/api/calendar/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ weekStart: "2099-01-05", brandIds: [1] }),
  });
  return POST({ request } as Parameters<typeof POST>[0]);
}

describe("POST /api/calendar/generate role gate", () => {
  beforeEach(() => roleMock.mockReset());

  it.each(["copywriter", "user", null])(
    "rejects role %s with 403",
    async (role) => {
      roleMock.mockResolvedValue(role);
      await expect(call()).rejects.toMatchObject({ status: 403 });
    },
  );

  it.each(["brandManager", "admin", "superUser", "copywriter,brandManager"])(
    "allows role %s",
    async (role) => {
      roleMock.mockResolvedValue(role);
      const res = await call();
      expect(res.status).toBe(200);
    },
  );
});
