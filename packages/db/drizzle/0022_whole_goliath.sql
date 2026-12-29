CREATE TABLE "provider_pdf_invoice_items" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "provider_pdf_invoice_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"invoice_id" bigint NOT NULL,
	"charge_session_id" bigint,
	"line_number" integer NOT NULL,
	"event_date" date NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"duration_seconds" integer NOT NULL,
	"station_address" text NOT NULL,
	"postal_code" text NOT NULL,
	"city" text NOT NULL,
	"charger_type" text NOT NULL,
	"evse_id" text NOT NULL,
	"transaction_id" text NOT NULL,
	"payment_method" text NOT NULL,
	"energy_kwh" numeric(16, 6) NOT NULL,
	"total_net" numeric(12, 2) NOT NULL,
	"total_gross" numeric(12, 2) NOT NULL,
	"match_kind" text DEFAULT 'unmatched' NOT NULL,
	"cost_applied" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_pdf_item_line_uq" UNIQUE("invoice_id","line_number"),
	CONSTRAINT "provider_pdf_item_transaction_uq" UNIQUE("invoice_id","transaction_id"),
	CONSTRAINT "provider_pdf_item_energy_ck" CHECK ("provider_pdf_invoice_items"."energy_kwh" >= 0),
	CONSTRAINT "provider_pdf_item_amounts_ck" CHECK ("provider_pdf_invoice_items"."total_net" >= 0 AND
          "provider_pdf_invoice_items"."total_gross" >= "provider_pdf_invoice_items"."total_net"),
	CONSTRAINT "provider_pdf_item_duration_ck" CHECK ("provider_pdf_invoice_items"."duration_seconds" >= 0 AND
          "provider_pdf_invoice_items"."end_time" >= "provider_pdf_invoice_items"."start_time"),
	CONSTRAINT "provider_pdf_item_charger_type_ck" CHECK ("provider_pdf_invoice_items"."charger_type" IN ('ac', 'dc')),
	CONSTRAINT "provider_pdf_item_match_kind_ck" CHECK ("provider_pdf_invoice_items"."match_kind" IN ('unmatched', 'full', 'partial', 'manual'))
);
--> statement-breakpoint
CREATE TABLE "provider_pdf_invoices" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "provider_pdf_invoices_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"import_run_id" bigint NOT NULL,
	"issuer" text NOT NULL,
	"invoice_number" text NOT NULL,
	"invoice_date" date NOT NULL,
	"billing_month" text NOT NULL,
	"total_net" numeric(12, 2) NOT NULL,
	"total_vat" numeric(12, 2) NOT NULL,
	"total_gross" numeric(12, 2) NOT NULL,
	"currency" char(3) NOT NULL,
	"pdf_sha256" char(64) NOT NULL,
	"pdf_size_bytes" integer NOT NULL,
	"pdf_content" "bytea" NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_pdf_invoice_number_uq" UNIQUE("issuer","invoice_number"),
	CONSTRAINT "provider_pdf_invoice_hash_uq" UNIQUE("pdf_sha256"),
	CONSTRAINT "provider_pdf_invoice_totals_ck" CHECK ("provider_pdf_invoices"."total_net" >= 0 AND
          "provider_pdf_invoices"."total_vat" >= 0 AND
          "provider_pdf_invoices"."total_gross" = "provider_pdf_invoices"."total_net" + "provider_pdf_invoices"."total_vat"),
	CONSTRAINT "provider_pdf_invoice_currency_ck" CHECK ("provider_pdf_invoices"."currency" = 'EUR'),
	CONSTRAINT "provider_pdf_invoice_size_ck" CHECK ("provider_pdf_invoices"."pdf_size_bytes" BETWEEN 5 AND 5242880 AND
          octet_length("provider_pdf_invoices"."pdf_content") = "provider_pdf_invoices"."pdf_size_bytes"),
	CONSTRAINT "provider_pdf_invoice_sha256_ck" CHECK ("provider_pdf_invoices"."pdf_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "provider_pdf_invoice_items" ADD CONSTRAINT "provider_pdf_invoice_items_invoice_id_provider_pdf_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."provider_pdf_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_pdf_invoice_items" ADD CONSTRAINT "provider_pdf_invoice_items_charge_session_id_charge_sessions_id_fk" FOREIGN KEY ("charge_session_id") REFERENCES "public"."charge_sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_pdf_invoices" ADD CONSTRAINT "provider_pdf_invoices_import_run_id_import_runs_id_fk" FOREIGN KEY ("import_run_id") REFERENCES "public"."import_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "provider_pdf_item_session_idx" ON "provider_pdf_invoice_items" USING btree ("charge_session_id");--> statement-breakpoint
CREATE INDEX "provider_pdf_item_event_date_idx" ON "provider_pdf_invoice_items" USING btree ("event_date");--> statement-breakpoint
CREATE INDEX "provider_pdf_invoice_run_idx" ON "provider_pdf_invoices" USING btree ("import_run_id");--> statement-breakpoint
CREATE INDEX "provider_pdf_invoice_date_idx" ON "provider_pdf_invoices" USING btree ("invoice_date");