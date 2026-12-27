CREATE TABLE "tesla_pdf_invoices" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tesla_pdf_invoices_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"charge_session_id" bigint NOT NULL,
	"import_run_id" bigint NOT NULL,
	"issuer" text NOT NULL,
	"invoice_number" text NOT NULL,
	"invoice_date" date NOT NULL,
	"event_date" date NOT NULL,
	"vin" text NOT NULL,
	"station_name" text NOT NULL,
	"station_serial" text,
	"stall_number" integer,
	"station_power_kw" double precision,
	"billed_energy_kwh" numeric(16, 6) NOT NULL,
	"unit_price_net" numeric(16, 8) NOT NULL,
	"vat_percent" numeric(5, 2) NOT NULL,
	"total_net" numeric(12, 2) NOT NULL,
	"total_vat" numeric(12, 2) NOT NULL,
	"total_gross" numeric(12, 2) NOT NULL,
	"currency" char(3) NOT NULL,
	"match_kind" text NOT NULL,
	"cost_applied" boolean DEFAULT false NOT NULL,
	"pdf_sha256" char(64) NOT NULL,
	"pdf_size_bytes" integer NOT NULL,
	"pdf_content" "bytea" NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tesla_pdf_invoice_number_uq" UNIQUE("issuer","invoice_number"),
	CONSTRAINT "tesla_pdf_invoice_hash_uq" UNIQUE("pdf_sha256"),
	CONSTRAINT "tesla_pdf_invoice_charge_uq" UNIQUE("charge_session_id"),
	CONSTRAINT "tesla_pdf_invoice_energy_ck" CHECK ("tesla_pdf_invoices"."billed_energy_kwh" >= 0),
	CONSTRAINT "tesla_pdf_invoice_price_ck" CHECK ("tesla_pdf_invoices"."unit_price_net" >= 0),
	CONSTRAINT "tesla_pdf_invoice_vat_ck" CHECK ("tesla_pdf_invoices"."vat_percent" >= 0 AND
          "tesla_pdf_invoices"."vat_percent" <= 100),
	CONSTRAINT "tesla_pdf_invoice_totals_ck" CHECK ("tesla_pdf_invoices"."total_net" >= 0 AND
          "tesla_pdf_invoices"."total_vat" >= 0 AND
          "tesla_pdf_invoices"."total_gross" =
          "tesla_pdf_invoices"."total_net" + "tesla_pdf_invoices"."total_vat"),
	CONSTRAINT "tesla_pdf_invoice_currency_ck" CHECK ("tesla_pdf_invoices"."currency" = 'EUR'),
	CONSTRAINT "tesla_pdf_invoice_vin_ck" CHECK (length("tesla_pdf_invoices"."vin") = 17),
	CONSTRAINT "tesla_pdf_invoice_kind_ck" CHECK ("tesla_pdf_invoices"."match_kind" IN ('full', 'partial', 'manual')),
	CONSTRAINT "tesla_pdf_invoice_size_ck" CHECK ("tesla_pdf_invoices"."pdf_size_bytes" BETWEEN 5 AND 5242880 AND
          octet_length("tesla_pdf_invoices"."pdf_content") = "tesla_pdf_invoices"."pdf_size_bytes"),
	CONSTRAINT "tesla_pdf_invoice_sha256_ck" CHECK ("tesla_pdf_invoices"."pdf_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "charge_sessions" ADD COLUMN "charger_brand" text;--> statement-breakpoint
ALTER TABLE "tesla_pdf_invoices" ADD CONSTRAINT "tesla_pdf_invoices_charge_session_id_charge_sessions_id_fk" FOREIGN KEY ("charge_session_id") REFERENCES "public"."charge_sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tesla_pdf_invoices" ADD CONSTRAINT "tesla_pdf_invoices_import_run_id_import_runs_id_fk" FOREIGN KEY ("import_run_id") REFERENCES "public"."import_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tesla_pdf_invoice_run_idx" ON "tesla_pdf_invoices" USING btree ("import_run_id");--> statement-breakpoint
CREATE INDEX "tesla_pdf_invoice_event_date_idx" ON "tesla_pdf_invoices" USING btree ("event_date");