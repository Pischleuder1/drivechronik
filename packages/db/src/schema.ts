import {
  bigint,
  boolean,
  char,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Konventionen:
// - Alle Zeitstempel timestamptz (UTC); Anzeige-Timezone ist App-Konfiguration.
// - Gesyncte Tabellen tragen source/source_id; UNIQUE(source, source_id) ist der
//   Idempotenz-Schlüssel für Upserts und hält das Modell quellen-agnostisch
//   ('teslamate' | 'derived', später 'fleet_telemetry').
// - User-owned Spalten (classification, purpose, customer, project, notes, cost,
//   currency, *_place_locked, Tag-Links) dürfen vom Sync NIE überschrieben werden —
//   der Upsert-Code setzt sie ausschließlich beim INSERT, nie im DO UPDATE SET.

export const driveClassification = pgEnum("drive_classification", [
  "unclassified",
  "private",
  "business",
  "commute",
]);

export const chargerType = pgEnum("charger_type", ["ac", "dc"]);

export const placeType = pgEnum("place_type", [
  "home",
  "work",
  "customer",
  "site",
  "supplier",
  "hotel",
  "charger",
  "parking",
  "other",
]);

// Original documents are stored inside PostgreSQL.
const pdfBinary = customType<{
  data: Buffer;
  driverData: Buffer;
}>({
  dataType() {
    return "bytea";
  },
});

const id = () =>
  bigint("id", { mode: "number" }).generatedAlwaysAsIdentity().primaryKey();

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const vehicles = pgTable(
  "vehicles",
  {
    id: id(),
    displayName: text("display_name").notNull(),
    vin: text("vin"),
    model: text("model"),
    trimBadging: text("trim_badging"),
    // Benutzerdefinierte Fahrzeugvariante.
    // Wird nicht durch den TeslaMate-Sync überschrieben.
    variantOverride: text("variant_override"),
    // Tatsächliche Außenfarbe, soweit bekannt.
    exteriorColor: text("exterior_color"),
    licensePlate: text("license_plate"),
    efficiencyKwhPerKm: doublePrecision("efficiency_kwh_per_km"),
    // User-owned Fallback (Vision §15.3): greift nur solange TeslaMate die
    // Effizienz noch nicht aus Ladevorgängen gelernt hat. Sync fasst es nie an.
    efficiencyOverrideKwhPerKm: doublePrecision("efficiency_override_kwh_per_km"),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("vehicles_source_uq").on(t.source, t.sourceId)],
);

export const places = pgTable("places", {
  id: id(),
  name: text("name").notNull(),
  type: placeType("type").notNull().default("other"),
  lat: doublePrecision("lat").notNull(),
  lon: doublePrecision("lon").notNull(),
  radiusM: integer("radius_m").notNull().default(100),
  address: text("address"),
  // Strompreis am Ort (user-owned) — Basis für automatische Ladekosten:
  // Sessions ohne manuellen/synced Kostenwert bekommen energy_added_kwh * Preis.
  electricityPricePerKwh: numeric("electricity_price_per_kwh", {
    precision: 8,
    scale: 4,
  }),
  electricityPriceCurrency: char("electricity_price_currency", { length: 3 }),
  source: text("source").notNull().default("user"),
  sourceId: text("source_id"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const drives = pgTable(
  "drives",
  {
    id: id(),
    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }), // NULL = Fahrt läuft
    startOdometerKm: doublePrecision("start_odometer_km"),
    endOdometerKm: doublePrecision("end_odometer_km"),
    distanceKm: doublePrecision("distance_km"),
    durationSeconds: integer("duration_seconds"),
    startLat: doublePrecision("start_lat"),
    startLon: doublePrecision("start_lon"),
    endLat: doublePrecision("end_lat"),
    endLon: doublePrecision("end_lon"),
    startPlaceId: bigint("start_place_id", { mode: "number" }).references(
      () => places.id,
      { onDelete: "set null" },
    ),
    endPlaceId: bigint("end_place_id", { mode: "number" }).references(
      () => places.id,
      { onDelete: "set null" },
    ),
    startPlaceLocked: boolean("start_place_locked").notNull().default(false),
    endPlaceLocked: boolean("end_place_locked").notNull().default(false),
    startAddress: text("start_address"),
    endAddress: text("end_address"),
    startSoc: smallint("start_soc"),
    endSoc: smallint("end_soc"),
    consumedEnergyKwh: doublePrecision("consumed_energy_kwh"),
    energyIsEstimated: boolean("energy_is_estimated").notNull().default(true),
    avgConsumptionWhKm: doublePrecision("avg_consumption_wh_km"),
    ascentM: integer("ascent_m"),
    descentM: integer("descent_m"),
    outsideTempAvg: doublePrecision("outside_temp_avg"),
    insideTempAvg: doublePrecision("inside_temp_avg"),
    speedMaxKmh: smallint("speed_max_kmh"),
    powerMaxKw: smallint("power_max_kw"),
    powerMinKw: smallint("power_min_kw"), // negativ = stärkste Rekuperation
    // Historisches Wetter zur Fahrtzeit (Open-Meteo Archive, Worker-Backfill —
    // eigene Quelle, darf vom TeslaMate-Upsert nicht überschrieben werden)
    weatherTempC: doublePrecision("weather_temp_c"),
    weatherPrecipitationMm: doublePrecision("weather_precipitation_mm"),
    weatherWindKmh: doublePrecision("weather_wind_kmh"),
    weatherCode: smallint("weather_code"),
    weatherSyncedAt: timestamp("weather_synced_at", { withTimezone: true }),
    classification: driveClassification("classification")
      .notNull()
      .default("unclassified"),
    // Provenance: gesetzt, wenn eine Auto-Regel klassifiziert hat (Vision §5.6
    // Nachvollziehbarkeit). Regeln fassen nur unclassified-Drives ohne diesen
    // Marker an; manuelle Änderungen lassen ihn als Historie stehen.
    classifiedByRuleId: bigint("classified_by_rule_id", {
      mode: "number",
    }).references(() => classificationRules.id, { onDelete: "set null" }),
    purpose: text("purpose"),
    customer: text("customer"),
    project: text("project"),
    notes: text("notes"),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("drives_source_uq").on(t.source, t.sourceId),
    index("drives_vehicle_start_idx").on(t.vehicleId, t.startTime),
    index("drives_classification_start_idx").on(t.classification, t.startTime),
    index("drives_start_place_idx").on(t.startPlaceId),
    index("drives_end_place_idx").on(t.endPlaceId),
  ],
);

export const parkSessions = pgTable(
  "park_sessions",
  {
    id: id(),
    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }), // NULL = parkt gerade
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    placeId: bigint("place_id", { mode: "number" }).references(
      () => places.id,
      { onDelete: "set null" },
    ),
    placeLocked: boolean("place_locked").notNull().default(false),
    address: text("address"),
    durationSeconds: integer("duration_seconds"),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("park_sessions_source_uq").on(t.source, t.sourceId),
    index("park_sessions_vehicle_start_idx").on(t.vehicleId, t.startTime),
  ],
);

export const chargeSessions = pgTable(
  "charge_sessions",
  {
    id: id(),
    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }),
    lat: doublePrecision("lat"),
    lon: doublePrecision("lon"),
    placeId: bigint("place_id", { mode: "number" }).references(
      () => places.id,
      { onDelete: "set null" },
    ),
    placeLocked: boolean("place_locked").notNull().default(false),
    address: text("address"),
    startSoc: smallint("start_soc"),
    endSoc: smallint("end_soc"),
    energyAddedKwh: doublePrecision("energy_added_kwh"),
    energyUsedKwh: doublePrecision("energy_used_kwh"),
    maxPowerKw: doublePrecision("max_power_kw"),
    avgPowerKw: doublePrecision("avg_power_kw"),
    chargerType: chargerType("charger_type"),
    chargerBrand: text("charger_brand"),
    outsideTempAvg: doublePrecision("outside_temp_avg"),
    durationSeconds: integer("duration_seconds"),
    cost: numeric("cost", { precision: 10, scale: 2 }),
    currency: char("currency", { length: 3 }),
    // Herkunft des Kostenwerts: 'synced' (TeslaMate/Import beim Insert),
    // 'manual' (User-Eingabe), 'auto' (aus places.electricity_price_per_kwh).
    // Nur 'auto'-Werte dürfen bei Preisänderungen neu berechnet werden.
    costSource: text("cost_source"),
    notes: text("notes"),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("charge_sessions_source_uq").on(t.source, t.sourceId),
    index("charge_sessions_vehicle_start_idx").on(t.vehicleId, t.startTime),
  ],
);

export const teslaChargingRecords = pgTable(
  "tesla_charging_records",
  {
    id: id(),

    chargeSessionId: bigint("charge_session_id", { mode: "number" }).references(
      () => chargeSessions.id,
      { onDelete: "set null" },
    ),

    chargeStartTime: timestamp("charge_start_time", {
      withTimezone: true,
    }).notNull(),

    name: text("name"),
    vin: text("vin").notNull(),
    model: text("model"),
    country: text("country"),
    siteLocationName: text("site_location_name"),
    description: text("description"),

    quantityBaseRaw: text("quantity_base_raw"),
    energyKwh: doublePrecision("energy_kwh"),
    unitCostBaseRaw: text("unit_cost_base_raw"),

    vatRaw: text("vat_raw"),
    totalExVat: numeric("total_ex_vat", { precision: 12, scale: 2 }),
    totalIncVat: numeric("total_inc_vat", { precision: 12, scale: 2 }),
    currency: char("currency", { length: 3 }),

    invoiceNumber: text("invoice_number"),
    status: text("status"),
    invoiceUrl: text("invoice_url"),

    sourceHash: text("source_hash").notNull(),
    rawData: text("raw_data").notNull(),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("tesla_charging_records_source_hash_uq").on(t.sourceHash),
    index("tesla_charging_records_charge_session_idx").on(t.chargeSessionId),
    index("tesla_charging_records_start_idx").on(t.chargeStartTime),
    index("tesla_charging_records_vin_idx").on(t.vin),
  ],
);

export const routePoints = pgTable(
  "route_points",
  {
    id: id(),
    driveId: bigint("drive_id", { mode: "number" })
      .notNull()
      .references(() => drives.id, { onDelete: "cascade" }),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
    lat: doublePrecision("lat").notNull(),
    lon: doublePrecision("lon").notNull(),
    elevationM: doublePrecision("elevation_m"),
    speedKmh: doublePrecision("speed_kmh"),
    odometerKm: doublePrecision("odometer_km"),
    soc: smallint("soc"),
    createdAt: createdAt(),
  },
  (t) => [index("route_points_drive_ts_idx").on(t.driveId, t.ts)],
);

export const tags = pgTable("tags", {
  id: id(),
  name: text("name").notNull().unique(),
  color: text("color"),
  category: text("category"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// Auto-Klassifizierungs-Regeln (Vision §13): Bedingungen sind AND-verknüpft,
// null = beliebig; mindestens eine Bedingung muss gesetzt sein (erzwingt die
// Action/UI). Anwendung: erste passende Regel nach priority ASC, id ASC gewinnt;
// nur Drives mit classification='unclassified' und classified_by_rule_id IS NULL.
export const classificationRules = pgTable("classification_rules", {
  id: id(),
  name: text("name").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  priority: integer("priority").notNull().default(0),
  // Bedingungen
  startPlaceId: bigint("start_place_id", { mode: "number" }).references(
    () => places.id,
    { onDelete: "cascade" },
  ),
  endPlaceId: bigint("end_place_id", { mode: "number" }).references(
    () => places.id,
    { onDelete: "cascade" },
  ),
  weekdays: smallint("weekdays").array(), // ISO 1=Mo … 7=So, null = alle Tage
  startMinuteFrom: integer("start_minute_from"),
  startMinuteTo: integer("start_minute_to"),
  // Aktionen (null = Feld nicht setzen)
  classification: driveClassification("classification"),
  tagId: bigint("tag_id", { mode: "number" }).references(() => tags.id, {
    onDelete: "cascade",
  }),
  purpose: text("purpose"),
  customer: text("customer"),
  project: text("project"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const driveTags = pgTable(
  "drive_tags",
  {
    driveId: bigint("drive_id", { mode: "number" })
      .notNull()
      .references(() => drives.id, { onDelete: "cascade" }),
    tagId: bigint("tag_id", { mode: "number" })
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.driveId, t.tagId] })],
);

export const chargeSessionTags = pgTable(
  "charge_session_tags",
  {
    chargeSessionId: bigint("charge_session_id", { mode: "number" })
      .notNull()
      .references(() => chargeSessions.id, { onDelete: "cascade" }),
    tagId: bigint("tag_id", { mode: "number" })
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.chargeSessionId, t.tagId] })],
);

// Aktueller Fahrzeugzustand für die Startseite — eine Zeile pro Fahrzeug,
// vom Worker bei jedem Zyklus aus TeslaMates letzter Position/State überschrieben.
export const vehicleStatus = pgTable("vehicle_status", {
  vehicleId: bigint("vehicle_id", { mode: "number" })
    .primaryKey()
    .references(() => vehicles.id, { onDelete: "cascade" }),
  ts: timestamp("ts", { withTimezone: true }),
  lat: doublePrecision("lat"),
  lon: doublePrecision("lon"),
  soc: smallint("soc"),
  ratedRangeKm: doublePrecision("rated_range_km"),
  odometerKm: doublePrecision("odometer_km"),
  state: text("state"), // TeslaMate states.state: driving | charging | online | asleep | offline | ...
  stateSince: timestamp("state_since", { withTimezone: true }),
  tpmsFlBar: doublePrecision("tpms_fl_bar"),
  tpmsFrBar: doublePrecision("tpms_fr_bar"),
  tpmsRlBar: doublePrecision("tpms_rl_bar"),
  tpmsRrBar: doublePrecision("tpms_rr_bar"),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
});

// Historische Fahrzeug-Zustandsperioden aus TeslaMate `states`.
// Anders als `vehicle_status` bleibt hier jede Periode erhalten.
// `source` + `source_id` erlaubt später weitere Datenquellen wie Fleet Telemetry.
export const vehicleStatePeriods = pgTable(
  "vehicle_state_periods",
  {
    id: id(),
    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),

    state: text("state").notNull(),

    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }),

    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),

    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("vehicle_state_periods_source_uq").on(t.source, t.sourceId),
    index("vehicle_state_periods_vehicle_start_idx").on(
      t.vehicleId,
      t.startTime,
    ),
  ],
);

// Historische Fahrzeug-Messwerte. Anders als `vehicle_status` werden diese
// nicht überschrieben und bilden die Grundlage für Reichweiten-, Kilometerstands-
// und Batterie-Trends. `source` hält die Tabelle für spätere Datenquellen offen.
export const vehicleMetrics = pgTable(
  "vehicle_metrics",
  {
    id: id(),
    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
    soc: smallint("soc"),
    ratedRangeKm: doublePrecision("rated_range_km"),
    odometerKm: doublePrecision("odometer_km"),

    // Historische Reifendruckwerte aus TeslaMate positions.
    // Anders als vehicle_status bleiben diese Messwerte erhalten.
    tpmsFlBar: doublePrecision("tpms_fl_bar"),
    tpmsFrBar: doublePrecision("tpms_fr_bar"),
    tpmsRlBar: doublePrecision("tpms_rl_bar"),
    tpmsRrBar: doublePrecision("tpms_rr_bar"),

    source: text("source").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("vehicle_metrics_vehicle_ts_source_uq").on(t.vehicleId, t.ts, t.source),
    index("vehicle_metrics_vehicle_ts_idx").on(t.vehicleId, t.ts),
  ],
);

// Ladekurve: downsampled Leistungsverlauf je Ladevorgang aus TeslaMate `charges`.
// Idempotent per delete+reinsert je Session (wie route_points je Drive).
export const chargePoints = pgTable(
  "charge_points",
  {
    id: id(),
    chargeSessionId: bigint("charge_session_id", { mode: "number" })
      .notNull()
      .references(() => chargeSessions.id, { onDelete: "cascade" }),
    ts: timestamp("ts", { withTimezone: true }).notNull(),
    powerKw: doublePrecision("power_kw"),
    soc: smallint("soc"),
    outsideTemp: doublePrecision("outside_temp"),
  },
  (t) => [index("charge_points_session_ts_idx").on(t.chargeSessionId, t.ts)],
);

// Software-Update-Historie aus TeslaMate `updates`.
export const softwareUpdates = pgTable(
  "software_updates",
  {
    id: id(),
    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    version: text("version"),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
  },
  (t) => [
    unique("software_updates_source_uq").on(t.source, t.sourceId),
    index("software_updates_vehicle_idx").on(t.vehicleId, t.startTime),
  ],
);

export const journeyType = pgEnum("journey_type", [
  "vacation",
  "business_trip",
  "roadtrip",
  "other",
]);

export const journeys = pgTable(
  "journeys",
  {
    id: id(),
    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id),
    name: text("name").notNull(),
    type: journeyType("type").notNull().default("other"),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    color: text("color"),
    description: text("description"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("journeys_start_idx").on(t.startTime),
    index("journeys_vehicle_start_idx").on(t.vehicleId, t.startTime),
  ],
);

// Mitgliedschaft ist explizit (Zeitraum-Auto-Zuordnung legt Rows an, manuelle
// Korrekturen ändern sie): assignedBy unterscheidet auto/manual; excluded=true
// heißt "vom Nutzer entfernt, Auto-Zuordnung darf nicht erneut hinzufügen".
export const journeyItems = pgTable(
  "journey_items",
  {
    id: id(),
    journeyId: bigint("journey_id", { mode: "number" })
      .notNull()
      .references(() => journeys.id, { onDelete: "cascade" }),
    itemType: text("item_type").notNull(), // 'drive' | 'charge' | 'park'
    itemId: bigint("item_id", { mode: "number" }).notNull(),
    sortOrder: integer("sort_order"),
    assignedBy: text("assigned_by").notNull().default("auto"), // 'auto' | 'manual'
    excluded: boolean("excluded").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("journey_items_uq").on(t.journeyId, t.itemType, t.itemId),
    index("journey_items_journey_idx").on(t.journeyId),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    entityType: text("entity_type").notNull(),
    entityId: bigint("entity_id", { mode: "number" }).notNull(),
    field: text("field").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    changedAt: timestamp("changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    changedBy: text("changed_by").notNull(),
    eventId: text("event_id"),
    eventType: text("event_type").notNull().default("change"),
    previousHash: text("previous_hash"),
    entryHash: text("entry_hash"),
    metadata: jsonb("metadata"),
  },
  (t) => [index("audit_log_entity_idx").on(t.entityType, t.entityId)],
);

export const monthSeals = pgTable(
  "month_seals",
  {
    id: id(),

    vehicleId: bigint("vehicle_id", { mode: "number" })
      .notNull()
      .references(() => vehicles.id),

    month: text("month").notNull(),
    revision: integer("revision").notNull(),

    // Identität zum Zeitpunkt des Abschlusses.
    // Spätere Änderungen an Fahrer/Fahrzeug verändern alte Abschlüsse nicht.
    driverName: text("driver_name").notNull(),
    licensePlate: text("license_plate"),
    vehicleDisplayName: text("vehicle_display_name").notNull(),
    vehicleVin: text("vehicle_vin"),

    // Zusammenfassung des tatsächlich versiegelten Monatsinhalts.
    driveCount: integer("drive_count").notNull(),
    distanceKm: doublePrecision("distance_km").notNull(),

    // Audit-Stand und kryptografische Fingerabdrücke des Abschlusses.
    lastAuditHash: text("last_audit_hash"),
    contentHash: text("content_hash").notNull(),

    // Vollständiger unveränderlicher Monatsstand zum Zeitpunkt des Abschlusses.
    // Grundlage für die spätere reproduzierbare Ausgabe jeder Seal-Revision.
    snapshot: jsonb("snapshot"),

    sealHash: text("seal_hash").notNull(),
    signatureAlgorithm: text("signature_algorithm"),
    signature: text("signature"),
    signingPublicKey: text("signing_public_key"),

    sealedAt: timestamp("sealed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    sealedBy: text("sealed_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("month_seals_vehicle_month_revision_uq").on(
      t.vehicleId,
      t.month,
      t.revision,
    ),
    index("month_seals_vehicle_month_idx").on(t.vehicleId, t.month),
  ],
);

export const syncState = pgTable(
  "sync_state",
  {
    source: text("source").notNull(),
    entity: text("entity").notNull(),
    watermarkTs: timestamp("watermark_ts", { withTimezone: true }),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastStatus: text("last_status"),
    lastError: text("last_error"),
    rowsUpserted: integer("rows_upserted"),
  },
  (t) => [primaryKey({ columns: [t.source, t.entity] })],
);

export const importJobs = pgTable(
  "import_jobs",
  {
    id: id(),
    source: text("source").notNull(),
    status: text("status").notNull(),
    phase: text("phase"),
    progressPercent: integer("progress_percent").notNull().default(0),
    processed: integer("processed").notNull().default(0),
    total: integer("total"),
    vehicleId: bigint("vehicle_id", { mode: "number" }).references(
      () => vehicles.id,
      { onDelete: "set null" },
    ),
    stagingPath: text("staging_path").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    error: text("error"),
    result: jsonb("result"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("import_jobs_status_idx").on(t.status),
    index("import_jobs_created_at_idx").on(t.createdAt),
  ],
);


export const importRuns = pgTable(
  "import_runs",
  {
    id: id(),

    // tronity | tesla_charging | tessie | teslafi
    source: text("source").notNull(),

    // running | completed | failed | rollback_partial | rolled_back
    status: text("status").notNull().default("running"),

    vehicleId: bigint("vehicle_id", { mode: "number" }).references(
      () => vehicles.id,
      { onDelete: "set null" },
    ),

    // Bei Tessie kann der Lauf dem vorhandenen Worker-Job zugeordnet werden.
    importJobId: bigint("import_job_id", { mode: "number" }).references(
      () => importJobs.id,
      { onDelete: "set null" },
    ),

    fileName: text("file_name"),
    createdBy: text("created_by").notNull().default("system"),

    summary: jsonb("summary"),
    rollbackSummary: jsonb("rollback_summary"),

    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    rolledBackAt: timestamp("rolled_back_at", { withTimezone: true }),

    updatedAt: updatedAt(),
  },
  (t) => [
    index("import_runs_source_idx").on(t.source),
    index("import_runs_status_idx").on(t.status),
    index("import_runs_started_at_idx").on(t.startedAt),
  ],
);

export const importChanges = pgTable(
  "import_changes",
  {
    id: id(),

    importRunId: bigint("import_run_id", { mode: "number" })
      .notNull()
      .references(() => importRuns.id, { onDelete: "cascade" }),

    // charge_session | tesla_charging_record | drive |
    // route_points | charge_points
    entityType: text("entity_type").notNull(),

    // ID des Datensatzes bzw. bei Punkt-Snapshots die Parent-ID.
    entityId: bigint("entity_id", { mode: "number" }).notNull(),

    // insert | update | replace_children
    action: text("action").notNull(),

    // Es werden nur die für den Rollback relevanten Werte gespeichert.
    before: jsonb("before"),
    after: jsonb("after"),
    metadata: jsonb("metadata"),

    createdAt: createdAt(),
  },
  (t) => [
    index("import_changes_run_idx").on(t.importRunId),
    index("import_changes_entity_idx").on(t.entityType, t.entityId),
  ],
);

// Original Tesla charging invoices and extracted billing data.
// The charging session remains the source of recorded energy.
export const teslaPdfInvoices = pgTable(
  "tesla_pdf_invoices",
  {
    id: id(),

    chargeSessionId: bigint(
      "charge_session_id",
      { mode: "number" },
    )
      .notNull()
      .references(() => chargeSessions.id, {
        onDelete: "restrict",
      }),

    importRunId: bigint(
      "import_run_id",
      { mode: "number" },
    )
      .notNull()
      .references(() => importRuns.id, {
        onDelete: "restrict",
      }),

    issuer: text("issuer").notNull(),
    invoiceNumber: text("invoice_number").notNull(),

    invoiceDate: date(
      "invoice_date",
      { mode: "string" },
    ).notNull(),

    eventDate: date(
      "event_date",
      { mode: "string" },
    ).notNull(),

    vin: text("vin").notNull(),

    stationName: text("station_name").notNull(),
    stationSerial: text("station_serial"),
    stallNumber: integer("stall_number"),

    stationPowerKw: doublePrecision(
      "station_power_kw",
    ),

    billedEnergyKwh: numeric(
      "billed_energy_kwh",
      { precision: 16, scale: 6 },
    ).notNull(),

    unitPriceNet: numeric(
      "unit_price_net",
      { precision: 16, scale: 8 },
    ).notNull(),

    vatPercent: numeric(
      "vat_percent",
      { precision: 5, scale: 2 },
    ).notNull(),

    totalNet: numeric(
      "total_net",
      { precision: 12, scale: 2 },
    ).notNull(),

    totalVat: numeric(
      "total_vat",
      { precision: 12, scale: 2 },
    ).notNull(),

    totalGross: numeric(
      "total_gross",
      { precision: 12, scale: 2 },
    ).notNull(),

    currency: char("currency", {
      length: 3,
    }).notNull(),

    // full | partial | manual
    matchKind: text("match_kind").notNull(),

    // Indicates whether the invoice was also applied
    // to the charging session's cost field.
    costApplied: boolean("cost_applied")
      .notNull()
      .default(false),

    pdfSha256: char("pdf_sha256", {
      length: 64,
    }).notNull(),

    pdfSizeBytes: integer("pdf_size_bytes").notNull(),

    pdfContent: pdfBinary("pdf_content").notNull(),

    createdBy: text("created_by").notNull(),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("tesla_pdf_invoice_number_uq")
      .on(t.issuer, t.invoiceNumber),

    unique("tesla_pdf_invoice_hash_uq")
      .on(t.pdfSha256),

    unique("tesla_pdf_invoice_charge_uq")
      .on(t.chargeSessionId),

    index("tesla_pdf_invoice_run_idx")
      .on(t.importRunId),

    index("tesla_pdf_invoice_event_date_idx")
      .on(t.eventDate),

    check(
      "tesla_pdf_invoice_energy_ck",
      sql`${t.billedEnergyKwh} >= 0`,
    ),

    check(
      "tesla_pdf_invoice_price_ck",
      sql`${t.unitPriceNet} >= 0`,
    ),

    check(
      "tesla_pdf_invoice_vat_ck",
      sql`${t.vatPercent} >= 0 AND
          ${t.vatPercent} <= 100`,
    ),

    check(
      "tesla_pdf_invoice_totals_ck",
      sql`${t.totalNet} >= 0 AND
          ${t.totalVat} >= 0 AND
          ${t.totalGross} =
          ${t.totalNet} + ${t.totalVat}`,
    ),

    check(
      "tesla_pdf_invoice_currency_ck",
      sql`${t.currency} = 'EUR'`,
    ),

    check(
      "tesla_pdf_invoice_vin_ck",
      sql`length(${t.vin}) = 17`,
    ),

    check(
      "tesla_pdf_invoice_kind_ck",
      sql`${t.matchKind} IN ('full', 'partial', 'manual')`,
    ),

    check(
      "tesla_pdf_invoice_size_ck",
      sql`${t.pdfSizeBytes} BETWEEN 5 AND 5242880 AND
          octet_length(${t.pdfContent}) = ${t.pdfSizeBytes}`,
    ),

    check(
      "tesla_pdf_invoice_sha256_ck",
      sql`${t.pdfSha256} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);


// Provider invoices can contain several charging positions or none at all.
// Tesla's existing one-invoice-per-session table remains unchanged.
export const providerPdfInvoices = pgTable(
  "provider_pdf_invoices",
  {
    id: id(),

    importRunId: bigint(
      "import_run_id",
      { mode: "number" },
    )
      .notNull()
      .references(() => importRuns.id, {
        onDelete: "restrict",
      }),

    issuer: text("issuer").notNull(),
    invoiceNumber: text("invoice_number").notNull(),

    invoiceDate: date(
      "invoice_date",
      { mode: "string" },
    ).notNull(),

    billingMonth: text("billing_month").notNull(),

    totalNet: numeric(
      "total_net",
      { precision: 12, scale: 2 },
    ).notNull(),

    totalVat: numeric(
      "total_vat",
      { precision: 12, scale: 2 },
    ).notNull(),

    totalGross: numeric(
      "total_gross",
      { precision: 12, scale: 2 },
    ).notNull(),

    currency: char("currency", {
      length: 3,
    }).notNull(),

    pdfSha256: char("pdf_sha256", {
      length: 64,
    }).notNull(),

    pdfSizeBytes: integer("pdf_size_bytes").notNull(),
    pdfContent: pdfBinary("pdf_content").notNull(),
    createdBy: text("created_by").notNull(),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("provider_pdf_invoice_number_uq")
      .on(t.issuer, t.invoiceNumber),

    unique("provider_pdf_invoice_hash_uq")
      .on(t.pdfSha256),

    index("provider_pdf_invoice_run_idx")
      .on(t.importRunId),

    index("provider_pdf_invoice_date_idx")
      .on(t.invoiceDate),

    check(
      "provider_pdf_invoice_totals_ck",
      sql`${t.totalNet} >= 0 AND
          ${t.totalVat} >= 0 AND
          ${t.totalGross} = ${t.totalNet} + ${t.totalVat}`,
    ),

    check(
      "provider_pdf_invoice_currency_ck",
      sql`${t.currency} = 'EUR'`,
    ),

    check(
      "provider_pdf_invoice_size_ck",
      sql`${t.pdfSizeBytes} BETWEEN 5 AND 5242880 AND
          octet_length(${t.pdfContent}) = ${t.pdfSizeBytes}`,
    ),

    check(
      "provider_pdf_invoice_sha256_ck",
      sql`${t.pdfSha256} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

export const providerPdfInvoiceItems = pgTable(
  "provider_pdf_invoice_items",
  {
    id: id(),

    invoiceId: bigint(
      "invoice_id",
      { mode: "number" },
    )
      .notNull()
      .references(() => providerPdfInvoices.id, {
        onDelete: "cascade",
      }),

    chargeSessionId: bigint(
      "charge_session_id",
      { mode: "number" },
    ).references(() => chargeSessions.id, {
      onDelete: "restrict",
    }),

    lineNumber: integer("line_number").notNull(),

    eventDate: date(
      "event_date",
      { mode: "string" },
    ).notNull(),

    startTime: timestamp(
      "start_time",
      { withTimezone: true },
    ).notNull(),

    endTime: timestamp(
      "end_time",
      { withTimezone: true },
    ).notNull(),

    durationSeconds: integer(
      "duration_seconds",
    ).notNull(),

    stationAddress: text("station_address").notNull(),
    postalCode: text("postal_code").notNull(),
    city: text("city").notNull(),
    chargerType: text("charger_type").notNull(),

    evseId: text("evse_id").notNull(),
    transactionId: text("transaction_id").notNull(),
    paymentMethod: text("payment_method").notNull(),

    energyKwh: numeric(
      "energy_kwh",
      { precision: 16, scale: 6 },
    ).notNull(),

    totalNet: numeric(
      "total_net",
      { precision: 12, scale: 2 },
    ).notNull(),

    totalGross: numeric(
      "total_gross",
      { precision: 12, scale: 2 },
    ).notNull(),

    // unmatched | full | partial | manual
    matchKind: text("match_kind")
      .notNull()
      .default("unmatched"),

    costApplied: boolean("cost_applied")
      .notNull()
      .default(false),

    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("provider_pdf_item_line_uq")
      .on(t.invoiceId, t.lineNumber),

    unique("provider_pdf_item_transaction_uq")
      .on(t.invoiceId, t.transactionId),

    index("provider_pdf_item_session_idx")
      .on(t.chargeSessionId),

    index("provider_pdf_item_event_date_idx")
      .on(t.eventDate),

    check(
      "provider_pdf_item_energy_ck",
      sql`${t.energyKwh} >= 0`,
    ),

    check(
      "provider_pdf_item_amounts_ck",
      sql`${t.totalNet} >= 0 AND
          ${t.totalGross} >= ${t.totalNet}`,
    ),

    check(
      "provider_pdf_item_duration_ck",
      sql`${t.durationSeconds} >= 0 AND
          ${t.endTime} >= ${t.startTime}`,
    ),

    check(
      "provider_pdf_item_charger_type_ck",
      sql`${t.chargerType} IN ('ac', 'dc')`,
    ),

    check(
      "provider_pdf_item_match_kind_ck",
      sql`${t.matchKind} IN ('unmatched', 'full', 'partial', 'manual')`,
    ),
  ],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

export const users = pgTable("users", {
  id: id(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    // sha256-Hex des Session-Tokens — das Klartext-Token existiert nur im Cookie
    id: text("id").primaryKey(),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);
