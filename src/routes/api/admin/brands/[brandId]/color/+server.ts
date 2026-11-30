import { error, json } from "@sveltejs/kit";
import { z } from "zod";
import { requireApiPermission } from "$lib/server/auth-guards";
import { prisma } from "$lib/server/prisma";
import type { RequestHandler } from "./$types";

const bodySchema = z.object({
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "color must be #rrggbb")
    .nullable(),
});

/** Brand chip colour on /copywriter/calendar; null restores the palette default. */
export const PUT: RequestHandler = async (event) => {
  await requireApiPermission(event, { brand: ["manage"] });
  const brandId = Number.parseInt(event.params.brandId ?? "", 10);
  if (!Number.isInteger(brandId) || brandId <= 0) {
    error(400, "brandId must be a positive integer");
  }

  let raw: unknown;
  try {
    raw = await event.request.json();
  } catch {
    error(400, "Expected JSON body");
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    error(400, parsed.error.issues.map((i) => i.message).join("; "));
  }

  const result = await prisma.brand.updateMany({
    where: { id: brandId },
    data: { color: parsed.data.color?.toLowerCase() ?? null },
  });
  if (result.count === 0) {
    error(404, "Brand not found");
  }
  return json({ color: parsed.data.color });
};
