import { expect, it, vi } from "vitest";

vi.mock("$lib/server/prisma", () => ({ prisma: {} }));
vi.mock("$lib/server/mailer.server", () => ({ sendEmail: vi.fn() }));
vi.mock("./calendar-ideas.server", () => ({ listCalendarBrands: vi.fn() }));

const { buildPostsEmail } = await import("./calendar-posts.server");

it("buildPostsEmail escapes user text and links each post", () => {
  const email = buildPostsEmail(
    "Due tomorrow",
    "Hi <b>Anna</b>",
    [
      {
        id: "p1",
        title: '<script>alert("x")</script>',
        publishDate: new Date("2026-12-04T00:00:00Z"),
        publishTime: "18:30",
        channel: "instagram",
        brand: { name: "Pizza Hut" },
      },
    ],
    "https://tools.example.com",
  );
  expect(email.html).not.toContain("<script>");
  expect(email.html).toContain("&lt;b&gt;Anna&lt;/b&gt;");
  expect(email.html).toContain(
    'href="https://tools.example.com/copywriter/calendar/posts/p1"',
  );
  expect(email.text).toContain("2026-12-04 18:30 · Pizza Hut · Instagram");
});
