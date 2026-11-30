import { env } from "$env/dynamic/private";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const globalForEnv = globalThis as typeof globalThis & {
  imageGeneratorEnvCache?: ImageGeneratorEnv;
  imageGeneratorEnvFileValues?: Record<string, string>;
  appBuildVersionFile?: string | null;
  imageGeneratorEnvWarned?: boolean;
};

/**
 * Strips an inline comment from a raw `.env` value, dotenv-style: a quoted
 * value ends at its closing quote (anything after it is ignored), an unquoted
 * value ends at the first ` #`. `#` inside quotes is preserved.
 */
function parseEnvFileValue(rawValue: string): string {
  const value = rawValue.trim();
  const quote =
    value.startsWith('"') || value.startsWith("'") ? value[0] : null;

  if (quote) {
    const closingIndex = value.indexOf(quote, 1);
    if (closingIndex > 0) {
      return value.slice(1, closingIndex);
    }
    return value;
  }

  const commentMatch = /\s#/.exec(value);
  return commentMatch ? value.slice(0, commentMatch.index).trim() : value;
}

/** Parses `.env` file contents into key/value pairs (exported for tests). */
export function parseEnvFileContents(
  fileContents: string,
): Record<string, string> {
  const values: Record<string, string> = {};

  for (const rawLine of fileContents.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");

    if (separatorIndex <= 0) {
      continue;
    }

    const key = line
      .slice(0, separatorIndex)
      .trim()
      .replace(/^export\s+/, "");
    values[key] = parseEnvFileValue(line.slice(separatorIndex + 1));
  }

  return values;
}

function loadEnvFileValues(): Record<string, string> {
  const envFilePath = join(process.cwd(), ".env");

  if (!existsSync(envFilePath)) {
    return {};
  }

  return parseEnvFileContents(readFileSync(envFilePath, "utf8"));
}

function readEnv(name: string): string | undefined {
  globalForEnv.imageGeneratorEnvFileValues ??= loadEnvFileValues();

  const value =
    globalForEnv.imageGeneratorEnvFileValues[name] ??
    process.env[name] ??
    env[name as keyof typeof env];

  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return value;
}

const csvList = z
  .string()
  .optional()
  .transform((raw) =>
    raw
      ? raw
          .split(",")
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      : [],
  );

const positiveInt = z
  .string()
  .optional()
  .transform((raw, ctx) => {
    if (raw === undefined) {
      return undefined;
    }

    const parsed = Number.parseInt(raw, 10);

    if (!Number.isFinite(parsed) || parsed <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Expected a positive integer, received "${raw}"`,
      });
      return z.NEVER;
    }

    return parsed;
  });

const providerName = z.enum(["imagerouter", "openai"]);

const imageGeneratorEnvSchema = z.object({
  IMAGE_ROUTER_API_KEY: z.string().optional(),
  IMAGE_ROUTER_BASE_URL: z
    .string()
    .url()
    .optional()
    .transform((value) => value ?? "https://api.imagerouter.io"),
  IMAGE_ROUTER_MODELS: csvList,
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_IMAGE_MODELS: csvList,
  DEFAULT_PROVIDER: providerName
    .optional()
    .transform((value) => value ?? "imagerouter"),
  DEFAULT_MODEL: z
    .string()
    .optional()
    .transform((value) => value ?? "gpt-image-1"),
  UPLOADS_DIR: z
    .string()
    .optional()
    .transform((value) => value ?? "./uploads"),
  SAMPLES_PER_MODEL_MAX: positiveInt.transform((value) => value ?? 5),
});

export type ImageGeneratorEnv = z.infer<typeof imageGeneratorEnvSchema>;

function loadImageGeneratorEnv(): ImageGeneratorEnv {
  const raw = {
    IMAGE_ROUTER_API_KEY: readEnv("IMAGE_ROUTER_API_KEY"),
    IMAGE_ROUTER_BASE_URL: readEnv("IMAGE_ROUTER_BASE_URL"),
    IMAGE_ROUTER_MODELS: readEnv("IMAGE_ROUTER_MODELS"),
    OPENAI_API_KEY: readEnv("OPENAI_API_KEY"),
    OPENAI_IMAGE_MODELS: readEnv("OPENAI_IMAGE_MODELS"),
    DEFAULT_PROVIDER: readEnv("DEFAULT_PROVIDER"),
    DEFAULT_MODEL: readEnv("DEFAULT_MODEL"),
    UPLOADS_DIR: readEnv("UPLOADS_DIR"),
    SAMPLES_PER_MODEL_MAX: readEnv("SAMPLES_PER_MODEL_MAX"),
  };

  const result = imageGeneratorEnvSchema.safeParse(raw);

  if (!result.success) {
    console.warn(
      "[image-generator] Invalid env configuration; falling back to defaults.",
      result.error.flatten().fieldErrors,
    );
    return imageGeneratorEnvSchema.parse({});
  }

  if (!globalForEnv.imageGeneratorEnvWarned) {
    if (!result.data.IMAGE_ROUTER_API_KEY) {
      console.warn(
        "[image-generator] IMAGE_ROUTER_API_KEY is not set — ImageRouter provider will be disabled.",
      );
    }
    if (!result.data.OPENAI_API_KEY) {
      console.warn(
        "[image-generator] OPENAI_API_KEY is not set — OpenAI provider and prompt enhancement will be disabled.",
      );
    }
    globalForEnv.imageGeneratorEnvWarned = true;
  }

  return result.data;
}

export function getImageGeneratorEnv(): ImageGeneratorEnv {
  globalForEnv.imageGeneratorEnvCache ??= loadImageGeneratorEnv();
  return globalForEnv.imageGeneratorEnvCache;
}

export function hasImageRouterProvider(): boolean {
  return Boolean(getImageGeneratorEnv().IMAGE_ROUTER_API_KEY);
}

export function hasOpenAIProvider(): boolean {
  return Boolean(getImageGeneratorEnv().OPENAI_API_KEY);
}

export function resetImageGeneratorEnvForTesting(): void {
  globalForEnv.imageGeneratorEnvCache = undefined;
  globalForEnv.imageGeneratorEnvFileValues = undefined;
  globalForEnv.imageGeneratorEnvWarned = undefined;
}

/**
 * Supabase Storage configuration for the shared object store. When all three
 * values are present the app stores image/reference/brand bytes in the
 * Supabase bucket (shared across every machine that talks to the same
 * database); when they are absent it falls back to local-filesystem storage
 * under `UPLOADS_DIR` (dev + tests). See `object-store.server.ts`.
 */
export interface StorageEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_STORAGE_BUCKET?: string;
}

export function getStorageEnv(): StorageEnv {
  return {
    SUPABASE_URL: readEnv("SUPABASE_URL"),
    SUPABASE_SERVICE_ROLE_KEY: readEnv("SUPABASE_SERVICE_ROLE_KEY"),
    SUPABASE_STORAGE_BUCKET: readEnv("SUPABASE_STORAGE_BUCKET"),
  };
}

export function hasSupabaseStorage(): boolean {
  const env = getStorageEnv();
  return Boolean(
    env.SUPABASE_URL &&
    env.SUPABASE_SERVICE_ROLE_KEY &&
    env.SUPABASE_STORAGE_BUCKET,
  );
}

/**
 * Base URL of the remote competition scraper server (POST /scrape and
 * /scrape-all). Returns `undefined` when unset so callers can surface a clear
 * configuration error. A missing protocol defaults to HTTP (for host:port
 * deployment values) and any trailing slash is trimmed so endpoint paths can be
 * concatenated directly.
 */
export function getRemoteScraperUrl(): string | undefined {
  const value = readEnv("REMOTE_SCRAPER_URL");

  if (!value) {
    return undefined;
  }

  const trimmedValue = value.trim();
  if (!trimmedValue) {
    return undefined;
  }

  const hasProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmedValue);
  const absoluteUrl = hasProtocol ? trimmedValue : `http://${trimmedValue}`;

  return absoluteUrl.replace(/\/+$/, "");
}

/**
 * Base URL of the Google Reviews scraper API (`/scrape-queries`, `/brands`)
 * used by the `/admin/google-reviews/places` tool. Same normalisation as
 * `getRemoteScraperUrl`; `undefined` when `GOOGLE_PLACES_API` is unset.
 */
export function getGooglePlacesApiUrl(): string | undefined {
  return normaliseBaseUrl(readEnv("GOOGLE_PLACES_API"));
}

/**
 * AES-256 key protecting the Google Analytics service-account credentials
 * stored in `brand_google_analytics_property` (see
 * `google-analytics-crypto.server.ts`). `undefined` when unset — the admin
 * card then refuses to store credentials. A set-but-malformed value throws so
 * a typo cannot silently encrypt with the wrong key.
 */
export function getGoogleAnalyticsCredentialsKey(): Buffer | undefined {
  const raw = readEnv("GOOGLE_ANALYTICS_CREDENTIALS_KEY")?.trim();

  if (!raw) {
    return undefined;
  }

  const key = Buffer.from(raw, "base64");

  if (key.length !== 32) {
    throw new Error(
      "GOOGLE_ANALYTICS_CREDENTIALS_KEY must be 32 bytes, base64-encoded (e.g. `openssl rand -base64 32`)",
    );
  }

  return key;
}

/**
 * How long a cached `/google-analytics` report (one row per property, range
 * and widget in `google_analytics_report_cache`) is served without asking
 * Google again. Dashboards end yesterday, so the data barely moves within a
 * day; default 6 h. `0` disables the freshness window (always re-fetch, still
 * served stale when Google fails).
 */
export function getGoogleAnalyticsCacheTtlMs(): number {
  const raw = readEnv("GOOGLE_ANALYTICS_CACHE_TTL_MS");
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 21_600_000;
}

/**
 * Configuration for the Google Analytics refresh queue: reports Google refused
 * (quota / 5xx) are retried by an in-process croner tick until they land. See
 * `src/lib/services/google-analytics/refresh-queue.server.ts`.
 */
export type GoogleAnalyticsRefreshEnv = {
  /** Start the in-process retry sweep. */
  GOOGLE_ANALYTICS_REFRESH_ENABLED: boolean;
  /** croner pattern for the sweep; default every minute. */
  GOOGLE_ANALYTICS_REFRESH_CRON: string;
  /** Jobs older than this are marked failed (the stale cache keeps serving). */
  GOOGLE_ANALYTICS_REFRESH_MAX_AGE_HOURS: number;
};

export function getGoogleAnalyticsRefreshEnv(): GoogleAnalyticsRefreshEnv {
  return {
    GOOGLE_ANALYTICS_REFRESH_ENABLED: readBooleanFlag(
      "GOOGLE_ANALYTICS_REFRESH_ENABLED",
      true,
    ),
    GOOGLE_ANALYTICS_REFRESH_CRON:
      readEnv("GOOGLE_ANALYTICS_REFRESH_CRON")?.trim() || "* * * * *",
    GOOGLE_ANALYTICS_REFRESH_MAX_AGE_HOURS: readPositiveInt(
      "GOOGLE_ANALYTICS_REFRESH_MAX_AGE_HOURS",
      48,
    ),
  };
}

/**
 * Configuration for the Open WebUI bridge — the OpenAI-compatible endpoint
 * under `/api/openai/v1` and the OpenAPI tool server under
 * `/api/openwebui-tools`. See `docs/openwebui-integration.md`.
 *
 * `OPENWEBUI_SHARED_SECRET` unset disables the bridge entirely (both route
 * families answer 503). Header names are compared lowercase (Fetch headers
 * are case-insensitive anyway).
 */
export interface OpenWebUiEnv {
  OPENWEBUI_SHARED_SECRET?: string;
  OPENWEBUI_USER_EMAIL_HEADER: string;
  OPENWEBUI_TASK_HEADER: string;
  OPENWEBUI_CHAT_ID_HEADER: string;
  /** Browser origins allowed to call the tool server directly (CORS). */
  OPENWEBUI_ORIGIN: string[];
  /** Wall-clock budget for one tool-server `ask-sales` call. */
  OPENWEBUI_ASK_TIMEOUT_MS: number;
  /** Public base URL used in the OpenAPI `servers[].url`; falls back to ORIGIN. */
  PUBLIC_BASE_URL?: string;
}

function readHeaderName(name: string, fallback: string): string {
  return (readEnv(name) ?? fallback).trim().toLowerCase();
}

function readPositiveInt(name: string, fallback: number): number {
  const raw = readEnv(name);
  const parsed = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Configuration for the Sales Forecasts feature — the Python forecast sidecar
 * (`forecast-service/`) plus the ClickHouse lookback and server-side caches.
 * See `docs/forecast-service.md`.
 *
 * `FORECAST_SERVICE_URL` unset means the feature is not configured; callers
 * surface `NOT_CONFIGURED` rather than crashing. The URL is normalised like
 * `getRemoteScraperUrl` (protocol defaults to http://, trailing slash trimmed)
 * so endpoint paths can be concatenated directly.
 */
export interface ForecastEnv {
  FORECAST_SERVICE_URL?: string;
  /** Shared bearer secret; omitted header when empty (dev with FORECAST_ALLOW_NO_AUTH=1). */
  FORECAST_SERVICE_TOKEN?: string;
  /** Node-side wall-clock budget per engine call; keep above FORECAST_TIMEOUT_S * 1000. */
  FORECAST_TIMEOUT_MS: number;
  /** ClickHouse lookback (calendar days ending at the brand's latest sales date). */
  FORECAST_HISTORY_DAYS: number;
  /** TTL of the server-side forecast result cache. */
  FORECAST_CACHE_TTL_MS: number;
  /** TTL of the engine model-catalog cache. */
  FORECAST_MODELS_TTL_MS: number;
  /** ISO country code used for holiday calendars. */
  FORECAST_DEFAULT_COUNTRY: string;
  /** ClickHouse database holding the POS `transactions` table (identifier). */
  CLICKHOUSE_SALES_DATABASE: string;
}

function normaliseBaseUrl(value: string | undefined): string | undefined {
  const trimmedValue = value?.trim();

  if (!trimmedValue) {
    return undefined;
  }

  const hasProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmedValue);
  const absoluteUrl = hasProtocol ? trimmedValue : `http://${trimmedValue}`;

  return absoluteUrl.replace(/\/+$/, "");
}

export function getForecastEnv(): ForecastEnv {
  const token = readEnv("FORECAST_SERVICE_TOKEN")?.trim();
  const country = readEnv("FORECAST_DEFAULT_COUNTRY")?.trim().toUpperCase();
  const salesDatabase = readEnv("CLICKHOUSE_SALES_DATABASE")?.trim();

  return {
    FORECAST_SERVICE_URL: normaliseBaseUrl(readEnv("FORECAST_SERVICE_URL")),
    FORECAST_SERVICE_TOKEN: token ? token : undefined,
    FORECAST_TIMEOUT_MS: readPositiveInt("FORECAST_TIMEOUT_MS", 75_000),
    FORECAST_HISTORY_DAYS: readPositiveInt("FORECAST_HISTORY_DAYS", 1095),
    FORECAST_CACHE_TTL_MS: readPositiveInt("FORECAST_CACHE_TTL_MS", 21_600_000),
    FORECAST_MODELS_TTL_MS: readPositiveInt("FORECAST_MODELS_TTL_MS", 600_000),
    FORECAST_DEFAULT_COUNTRY: country ? country : "CY",
    CLICKHOUSE_SALES_DATABASE: salesDatabase ? salesDatabase : "default",
  };
}

/**
 * Test helper — drops the memoised `.env` file snapshot so the next
 * `getForecastEnv()` re-reads the environment. Values themselves are not
 * cached; only the `.env` file contents are (shared with the other getters).
 */
export function resetForecastEnvForTesting(): void {
  globalForEnv.imageGeneratorEnvFileValues = undefined;
}

export function getOpenWebUiEnv(): OpenWebUiEnv {
  const secret = readEnv("OPENWEBUI_SHARED_SECRET")?.trim();
  const baseUrl = (readEnv("PUBLIC_BASE_URL") ?? readEnv("ORIGIN"))?.trim();

  return {
    OPENWEBUI_SHARED_SECRET: secret ? secret : undefined,
    OPENWEBUI_USER_EMAIL_HEADER: readHeaderName(
      "OPENWEBUI_USER_EMAIL_HEADER",
      "x-openwebui-user-email",
    ),
    OPENWEBUI_TASK_HEADER: readHeaderName(
      "OPENWEBUI_TASK_HEADER",
      "x-openwebui-task",
    ),
    OPENWEBUI_CHAT_ID_HEADER: readHeaderName(
      "OPENWEBUI_CHAT_ID_HEADER",
      "x-openwebui-chat-id",
    ),
    OPENWEBUI_ORIGIN: (readEnv("OPENWEBUI_ORIGIN") ?? "")
      .split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter((origin) => origin.length > 0),
    OPENWEBUI_ASK_TIMEOUT_MS: readPositiveInt(
      "OPENWEBUI_ASK_TIMEOUT_MS",
      90_000,
    ),
    PUBLIC_BASE_URL: baseUrl ? baseUrl.replace(/\/+$/, "") : undefined,
  };
}

/**
 * Configuration for the offers data-quality gap-queue snapshot: the nightly
 * rebuild schedule (croner pattern + IANA timezone), the resolved-gap grace
 * window and the per-process page cache TTL. See
 * `src/lib/services/gap-queue-snapshot.server.ts`.
 */
export type DataQualityEnv = {
  /** Start the in-process nightly rebuild cron. */
  DQ_SNAPSHOT_ENABLED: boolean;
  /** croner pattern; default 04:00 every day. */
  DQ_SNAPSHOT_CRON: string;
  /** IANA timezone the cron pattern is evaluated in. */
  DQ_SNAPSHOT_TIMEZONE: string;
  /**
   * Items whose latest gap was resolved less than this many hours ago are not
   * re-detected (the ClickHouse dim_offers mutation is asynchronous).
   */
  DQ_SNAPSHOT_RESOLVED_GRACE_HOURS: number;
  /** TTL of the per-process gap-queue page cache; 0 disables it. */
  DQ_QUEUE_CACHE_TTL_MS: number;
};

function readBooleanFlag(name: string, fallback: boolean): boolean {
  const raw = readEnv(name);

  if (raw === undefined) {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}

function readNonNegativeInt(name: string, fallback: number): number {
  const raw = readEnv(name);
  const parsed = raw === undefined ? Number.NaN : Number.parseInt(raw, 10);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function getDataQualityEnv(): DataQualityEnv {
  return {
    DQ_SNAPSHOT_ENABLED: readBooleanFlag("DQ_SNAPSHOT_ENABLED", true),
    DQ_SNAPSHOT_CRON: readEnv("DQ_SNAPSHOT_CRON")?.trim() || "0 4 * * *",
    DQ_SNAPSHOT_TIMEZONE:
      readEnv("DQ_SNAPSHOT_TIMEZONE")?.trim() || "Europe/Nicosia",
    DQ_SNAPSHOT_RESOLVED_GRACE_HOURS: readPositiveInt(
      "DQ_SNAPSHOT_RESOLVED_GRACE_HOURS",
      24,
    ),
    DQ_QUEUE_CACHE_TTL_MS: readNonNegativeInt("DQ_QUEUE_CACHE_TTL_MS", 60_000),
  };
}

/**
 * Configuration for page-view analytics (live-monitoring history): the nightly
 * rollup + purge schedule, raw-row retention, and the timezone that defines a
 * calendar day. See `src/lib/services/page-views/page-view-rollup.server.ts`.
 */
export type PageViewEnv = {
  /** Start the in-process nightly rollup cron. */
  PAGE_VIEW_ROLLUP_ENABLED: boolean;
  /** croner pattern; default 04:30 every day (after the 04:00 DQ rebuild). */
  PAGE_VIEW_ROLLUP_CRON: string;
  /** IANA timezone for the cron pattern AND for bucketing views into days. */
  ACTIVITY_TIMEZONE: string;
  /** Days of raw page_view rows to keep; older rows survive only as rollups. */
  PAGE_VIEW_RETENTION_DAYS: number;
};

export function getPageViewEnv(): PageViewEnv {
  return {
    PAGE_VIEW_ROLLUP_ENABLED: readBooleanFlag("PAGE_VIEW_ROLLUP_ENABLED", true),
    PAGE_VIEW_ROLLUP_CRON:
      readEnv("PAGE_VIEW_ROLLUP_CRON")?.trim() || "30 4 * * *",
    ACTIVITY_TIMEZONE: readEnv("ACTIVITY_TIMEZONE")?.trim() || "Europe/Nicosia",
    PAGE_VIEW_RETENTION_DAYS: readPositiveInt("PAGE_VIEW_RETENTION_DAYS", 180),
  };
}

/**
 * Daily rebuild of the /sales/offers value cache (croner pattern + IANA
 * timezone). See `src/lib/services/sales-offers.server.ts`.
 */
export type SalesOffersCacheEnv = {
  /** Start the in-process daily rebuild cron. */
  SALES_OFFERS_CACHE_ENABLED: boolean;
  /** croner pattern; default 05:00 every day, after the 04:xx jobs. */
  SALES_OFFERS_CACHE_CRON: string;
  /** IANA timezone the cron pattern is evaluated in. */
  SALES_OFFERS_CACHE_TIMEZONE: string;
};

export function getSalesOffersCacheEnv(): SalesOffersCacheEnv {
  return {
    SALES_OFFERS_CACHE_ENABLED: readBooleanFlag(
      "SALES_OFFERS_CACHE_ENABLED",
      true,
    ),
    SALES_OFFERS_CACHE_CRON:
      readEnv("SALES_OFFERS_CACHE_CRON")?.trim() || "0 5 * * *",
    SALES_OFFERS_CACHE_TIMEZONE:
      readEnv("SALES_OFFERS_CACHE_TIMEZONE")?.trim() || "Europe/Nicosia",
  };
}

/** Weekly content-calendar idea generation (/copywriter/calendar). */
export type CalendarIdeasCronEnv = {
  /** Off by default: each run costs LLM + search calls per brand. */
  CALENDAR_IDEAS_ENABLED: boolean;
  /** croner pattern; default Thursday 04:00, generates the NEXT week. */
  CALENDAR_IDEAS_CRON: string;
  CALENDAR_IDEAS_TIMEZONE: string;
};

export function getCalendarIdeasCronEnv(): CalendarIdeasCronEnv {
  return {
    CALENDAR_IDEAS_ENABLED: readBooleanFlag("CALENDAR_IDEAS_ENABLED", false),
    CALENDAR_IDEAS_CRON: readEnv("CALENDAR_IDEAS_CRON")?.trim() || "0 4 * * 4",
    CALENDAR_IDEAS_TIMEZONE:
      readEnv("CALENDAR_IDEAS_TIMEZONE")?.trim() || "Europe/Nicosia",
  };
}

/** Planned-post emails on /copywriter/calendar: assignment + daily "due tomorrow". */
export type CalendarPostEmailsEnv = {
  /** Off by default so dev/test never mails real users on the shared DB. */
  CALENDAR_POST_EMAILS_ENABLED: boolean;
  /** croner pattern; default 09:00 daily, reminds owners of tomorrow's unready posts. */
  CALENDAR_POST_REMINDERS_CRON: string;
  CALENDAR_POST_REMINDERS_TIMEZONE: string;
};

export function getCalendarPostEmailsEnv(): CalendarPostEmailsEnv {
  return {
    CALENDAR_POST_EMAILS_ENABLED: readBooleanFlag(
      "CALENDAR_POST_EMAILS_ENABLED",
      false,
    ),
    CALENDAR_POST_REMINDERS_CRON:
      readEnv("CALENDAR_POST_REMINDERS_CRON")?.trim() || "0 9 * * *",
    CALENDAR_POST_REMINDERS_TIMEZONE:
      readEnv("CALENDAR_POST_REMINDERS_TIMEZONE")?.trim() || "Europe/Nicosia",
  };
}

/**
 * Configuration for forecast validation runs: the daily croner sweep that
 * compares recorded forecasts with the sales that actually happened, the
 * default window of `bun run forecast:validate`, how long to wait for lagging
 * warehouse data, and how many engine calls to keep in flight when recording.
 * See `src/lib/services/forecasts/forecast-validation.server.ts`.
 */
export type ForecastValidationEnv = {
  /** Start the in-process daily evaluation cron. */
  FORECAST_VALIDATION_ENABLED: boolean;
  /** croner pattern; default 06:00 every day. */
  FORECAST_VALIDATION_CRON: string;
  /** IANA timezone the cron pattern is evaluated in. */
  FORECAST_VALIDATION_TIMEZONE: string;
  /** Horizon used by `bun run forecast:validate` when `--days` is omitted. */
  FORECAST_VALIDATION_DEFAULT_DAYS: number;
  /**
   * A pending run whose window ended more than this many days ago and still
   * has no complete actuals is marked failed instead of waiting forever.
   */
  FORECAST_VALIDATION_MAX_LAG_DAYS: number;
  /** Engine calls kept in flight while recording (stay below FORECAST_MAX_INFLIGHT). */
  FORECAST_VALIDATION_CONCURRENCY: number;
};

export function getForecastValidationEnv(): ForecastValidationEnv {
  return {
    FORECAST_VALIDATION_ENABLED: readBooleanFlag(
      "FORECAST_VALIDATION_ENABLED",
      true,
    ),
    FORECAST_VALIDATION_CRON:
      readEnv("FORECAST_VALIDATION_CRON")?.trim() || "0 6 * * *",
    FORECAST_VALIDATION_TIMEZONE:
      readEnv("FORECAST_VALIDATION_TIMEZONE")?.trim() || "Europe/Nicosia",
    FORECAST_VALIDATION_DEFAULT_DAYS: readPositiveInt(
      "FORECAST_VALIDATION_DEFAULT_DAYS",
      7,
    ),
    FORECAST_VALIDATION_MAX_LAG_DAYS: readPositiveInt(
      "FORECAST_VALIDATION_MAX_LAG_DAYS",
      14,
    ),
    FORECAST_VALIDATION_CONCURRENCY: readPositiveInt(
      "FORECAST_VALIDATION_CONCURRENCY",
      2,
    ),
  };
}

/**
 * Build identifier stamped onto release notes at publish time. Precedence:
 * `APP_BUILD_VERSION` env (explicit override), then the `BUILD_VERSION` file the
 * Dockerfile writes next to the app (`YYYYMMDD-<sha7>`, see
 * scripts/build-version.ts), then `"dev"` (every local dev server).
 */
export function getAppBuildVersion(): string {
  const fromEnv = readEnv("APP_BUILD_VERSION")?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  if (globalForEnv.appBuildVersionFile === undefined) {
    const path = join(process.cwd(), "BUILD_VERSION");
    globalForEnv.appBuildVersionFile = existsSync(path)
      ? readFileSync(path, "utf8").trim() || null
      : null;
  }
  return globalForEnv.appBuildVersionFile || "dev";
}

/**
 * Absolute app URL for links in outbound email (`PUBLIC_BASE_URL`, falling
 * back to `ORIGIN`), without a trailing slash. Null when neither is set.
 */
export function getPublicBaseUrl(): string | null {
  const raw = (readEnv("PUBLIC_BASE_URL") ?? readEnv("ORIGIN"))?.trim();
  return raw ? raw.replace(/\/+$/, "") : null;
}
