/**
 * CLI: generate content-calendar ideas for one week (all active brands, or
 * the given ones). Same code path as the weekly cron.
 *
 *   bun run calendar:generate                        # next week, all active brands
 *   bun run calendar:generate --week 2026-12-07      # that date's week
 *   bun run calendar:generate --week 2026-12-07 --brand 3 --brand 5
 *
 * Exits non-zero when any brand failed or the run lock is held.
 */

import {
  addDays,
  isIsoDate,
  mondayOf,
  todayIso,
} from "$lib/services/calendar/calendar";
import { generateWeekIdeasForBrands } from "$lib/services/calendar/calendar-ideas.server";

const HELP = `Usage: bun run calendar:generate [--week YYYY-MM-DD] [--brand <id>]...`;

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let week = addDays(mondayOf(todayIso()), 7);
  const brandIds: number[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--week" && isIsoDate(args[i + 1])) {
      week = mondayOf(args[++i]!);
    } else if (arg === "--brand" && /^\d+$/.test(args[i + 1] ?? "")) {
      brandIds.push(Number(args[++i]));
    } else {
      console.error(
        arg === "--help" || arg === "-h"
          ? HELP
          : `Bad argument: ${arg}\n${HELP}`,
      );
      process.exit(arg === "--help" || arg === "-h" ? 0 : 2);
    }
  }

  const results = await generateWeekIdeasForBrands(
    week,
    brandIds.length ? brandIds : undefined,
  );
  if (results === null) {
    console.error("[calendar] another process holds the ideas lock");
    process.exit(3);
  }
  console.log(`[calendar] week ${week}:`);
  for (const r of results) console.log(`  brand ${r.brandId}:`, r.result);
  if (results.some((r) => r.result.status === "failed")) process.exit(1);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
