import { error, json } from "@sveltejs/kit";
import { writeFile } from "node:fs/promises";
import { requireApiPermission } from "$lib/server/auth-guards";
import { exportCsvAsXlsx } from "$lib/server/csv-to-xlsx.server";
import { generateExcelFile } from "$lib/server/mastra/tools/generate-excel";
import { withSingleBrand } from "$lib/services/sales-dashboard";
import { resolveSalesDashboardScope } from "$lib/services/sales-dashboard.server";
import {
  OFFER_VERDICT_LABELS,
  parseOfferDateRange,
  parseOfferLocations,
  scopeOfferLocations,
  type OfferValue,
} from "$lib/services/sales-offers";
import {
  getCachedOfferValues,
  getOfferFilterOptions,
  getOfferValuesForRange,
} from "$lib/services/sales-offers.server";
import type { RequestHandler } from "./$types";

const money = (value: number | null) =>
  value === null ? null : Math.round(value * 100) / 100;
const pct = (value: number | null) =>
  value === null ? null : Math.round(value * 10_000) / 100;
// Quoted CSV text (names may hold commas); a leading space defuses `=` (officecli import makes formulas).
const csvText = (value: string | null) =>
  value === null
    ? ""
    : `"${(value.startsWith("=") ? ` ${value}` : value).replaceAll('"', '""')}"`;
const csvNumber = (value: number | null) => (value === null ? "" : value);

/**
 * Grouped by month: one data row per offer-month and a Pivot sheet laid out
 * like the page (a block per month, a line per offer, month subtotals).
 * CSV import, not generateExcelFile: its 20k-cell cap fails long ranges.
 */
async function exportByMonth(filename: string, offers: OfferValue[]) {
  if (offers.length === 0) error(404, "No offers sold in these dates");
  const lines = [
    "Month,Offer,Code,Name,Channel,Category,Verdict,First sale,Last sale,Days on sale,Units,Orders,Offer net (EUR),Discount given (EUR),Food cost (EUR),Add-on net (EUR),Contribution (EUR),Margin (%),Add-on / order (EUR)",
    ...offers.map((offer) =>
      [
        // Text, not a date: the pivot lists plain YYYY-MM items.
        (offer.month ?? "").slice(0, 7),
        // Name + code, as on the page; names alone can repeat across codes.
        csvText(`${offer.name} (${offer.code})`),
        csvText(offer.code),
        csvText(offer.name),
        csvText(offer.channel),
        csvText(offer.category),
        OFFER_VERDICT_LABELS[offer.verdict],
        offer.firstSale,
        offer.lastSale,
        offer.daysOnSale,
        Math.round(offer.units),
        offer.orders,
        csvNumber(money(offer.offerNet)),
        csvNumber(money(offer.discountGiven)),
        csvNumber(money(offer.foodCost)),
        csvNumber(money(offer.addonNet)),
        csvNumber(money(offer.contribution)),
        csvNumber(pct(offer.marginPct)),
        csvNumber(
          money(offer.orders > 0 ? offer.addonNet / offer.orders : null),
        ),
      ].join(","),
    ),
  ];

  try {
    const { downloadUrl } = await exportCsvAsXlsx(
      filename,
      (csvPath) => writeFile(csvPath, `${lines.join("\n")}\n`, "utf8"),
      {
        source: `Sheet1!A1:S${lines.length}`,
        position: "A3",
        rows: "Month,Offer",
        filters: "Channel,Category,Verdict",
        values:
          // max: summed days in a month subtotal mean nothing.
          "Days on sale:max,Units:sum,Orders:sum,Offer net (EUR):sum,Discount given (EUR):sum,Food cost (EUR):sum,Add-on net (EUR):sum,Contribution (EUR):sum",
        // Ratios of the sums, so month subtotals and the grand total stay right
        // (summing the row-level Margin % / per-order columns is wrong).
        calculatedField1:
          "Margin %:='Contribution (EUR)'/('Offer net (EUR)'+'Add-on net (EUR)')*100",
        calculatedField2: "Qty per txn:=Units/Orders",
        calculatedField3: "Add-on per order:='Add-on net (EUR)'/Orders",
        layout: "tabular",
      },
    );
    return { downloadUrl };
  } catch (cause) {
    console.error(`[sales-offers] month export failed:`, cause);
    error(500, "The Excel export could not be generated");
  }
}

/**
 * .xlsx of every offer of the page's brand and date range (re-queried
 * server-side, never client data): same numbers as the table, all rows,
 * ignoring the on-screen verdict filter and search.
 */
export const GET: RequestHandler = async (event) => {
  const { user } = await requireApiPermission(event, { sales: ["view"] });
  const scope = await resolveSalesDashboardScope(event, user.id);
  if (!scope) error(403, "No brands assigned");

  const filters = withSingleBrand(scope.filters);
  const { brands, channels } = filters;
  const brand = brands[0];
  const range = parseOfferDateRange(event.url.searchParams);
  // Same city → location resolution as the page, so the file matches the table.
  const { locations: locationOptions } = await getOfferFilterOptions(
    filters,
    range,
  );
  const { scoped: locations } = scopeOfferLocations(
    locationOptions,
    parseOfferLocations(event.url.searchParams),
    filters.cities ?? [],
  );
  const byMonth = event.url.searchParams.get("byMonth") === "1";
  const values =
    range || channels.length > 0 || locations.length > 0 || byMonth
      ? await getOfferValuesForRange(brand, range, channels, locations, byMonth)
      : await getCachedOfferValues(brand);
  if (!values) error(404, "This brand's offers have not been computed yet");

  const filename = `offers-${brand}-${range ? `${range.from}-to-${range.to}` : "all-time"}${channels.length > 0 ? `-${channels.join("-")}` : ""}${locations.length > 0 ? `-${locations.length}-locations` : ""}`;

  if (byMonth)
    return json(await exportByMonth(`${filename}-by-month`, values.offers));

  const result = await generateExcelFile({
    filename,
    sheets: [
      {
        name: "Offers",
        columns: [
          "Code",
          "Offer",
          "Channel",
          "Category",
          "First sale",
          "Last sale",
          "Days on sale",
          "Units",
          "Orders",
          "Offer net (EUR)",
          "Discount given vs list price (EUR)",
          "Food cost (EUR)",
          "Add-on net (EUR)",
          "Add-on / order (EUR)",
          "Contribution (EUR)",
          "Margin (%)",
          "Verdict",
          "Catalogue FC (%)",
          "Catalogue FC (EUR)",
          "Catalogue selling price (EUR)",
        ],
        rows: values.offers.map((offer) => [
          offer.code,
          offer.name,
          offer.channel,
          offer.category,
          offer.firstSale,
          offer.lastSale,
          offer.daysOnSale,
          Math.round(offer.units),
          offer.orders,
          money(offer.offerNet),
          money(offer.discountGiven),
          money(offer.foodCost),
          money(offer.addonNet),
          money(offer.orders > 0 ? offer.addonNet / offer.orders : null),
          money(offer.contribution),
          pct(offer.marginPct),
          OFFER_VERDICT_LABELS[offer.verdict],
          pct(offer.fcPerc),
          money(offer.fcEur),
          money(offer.sellingPrice),
        ]),
      },
    ],
  });

  if (!result.ok) {
    console.error(`[sales-offers] export failed: ${result.error}`);
    error(500, "The Excel export could not be generated");
  }

  return json({ downloadUrl: result.downloadUrl });
};
