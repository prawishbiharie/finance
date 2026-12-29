CREATE TYPE "public"."finance_account_kind" AS ENUM('bank', 'cash', 'savings', 'investment', 'card', 'prepaid', 'loan', 'receivable', 'payable', 'equity', 'income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."finance_account_type" AS ENUM('asset', 'liability', 'equity', 'income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."finance_document_kind" AS ENUM('payable', 'receivable');--> statement-breakpoint
CREATE TYPE "public"."finance_entry_kind" AS ENUM('expense', 'income', 'transfer', 'payable', 'receivable', 'payment', 'receipt', 'opening', 'refund');--> statement-breakpoint
CREATE TYPE "public"."finance_flow_type" AS ENUM('expense', 'income');--> statement-breakpoint
CREATE TYPE "public"."finance_frequency" AS ENUM('weekly', 'biweekly', 'monthly', 'quarterly', 'half_yearly', 'yearly');--> statement-breakpoint
CREATE TABLE "app_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"sign_up_open" boolean DEFAULT true NOT NULL,
	CONSTRAINT "app_settings_one_row" CHECK ("app_settings"."id")
);
--> statement-breakpoint
CREATE TABLE "finance_audit_change" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "finance_audit_change_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"event_id" bigint NOT NULL,
	"table_name" text NOT NULL,
	"row_id" text NOT NULL,
	"item_id" text NOT NULL,
	"label" text,
	"derived" boolean DEFAULT false NOT NULL,
	"before" jsonb,
	"after" jsonb
);
--> statement-breakpoint
CREATE TABLE "finance_audit_event" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "finance_audit_event_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"workspace_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" text,
	"actor_name" text,
	"action" text NOT NULL,
	"detail" jsonb
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "passkey" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"public_key" text NOT NULL,
	"user_id" text NOT NULL,
	"credential_id" text NOT NULL,
	"counter" integer NOT NULL,
	"device_type" text NOT NULL,
	"backed_up" boolean NOT NULL,
	"transports" text,
	"created_at" timestamp with time zone DEFAULT now(),
	"aaguid" text
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "two_factor" (
	"id" text PRIMARY KEY NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"user_id" text NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"failed_verification_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"display_name" text,
	"date_format" text,
	"number_format" text,
	"week_start" integer,
	"last_workspace_id" text,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_file" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"bucket" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_account" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" "finance_account_kind" NOT NULL,
	"type" "finance_account_type" NOT NULL,
	"icon" text,
	"color" integer,
	"currency" char(3),
	"system" boolean DEFAULT false NOT NULL,
	"stated_balance" numeric(20, 4),
	"balance_date" date,
	"details" jsonb,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_attachment" (
	"entry_id" text NOT NULL,
	"file_id" text NOT NULL,
	CONSTRAINT "finance_attachment_entry_id_file_id_pk" PRIMARY KEY("entry_id","file_id")
);
--> statement-breakpoint
CREATE TABLE "finance_budget" (
	"workspace_id" text NOT NULL,
	"category_id" text NOT NULL,
	"month" date NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_budget_workspace_id_category_id_month_pk" PRIMARY KEY("workspace_id","category_id","month"),
	CONSTRAINT "finance_budget_amount_positive" CHECK ("finance_budget"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "finance_document" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"kind" "finance_document_kind" NOT NULL,
	"counterparty" text NOT NULL,
	"description" text NOT NULL,
	"reference" text,
	"issue_date" date NOT NULL,
	"due_date" date,
	"currency" char(3) NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_document_amount_positive" CHECK ("finance_document"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "finance_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"kind" "finance_entry_kind" NOT NULL,
	"date" date NOT NULL,
	"description" text NOT NULL,
	"counterparty" text,
	"notes" text,
	"currency" char(3) NOT NULL,
	"recurring_id" text,
	"occurrence" date,
	"refund_of_id" text,
	"fee_of_id" text,
	"in_opening" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_entry_tag" (
	"entry_id" text NOT NULL,
	"tag_id" text NOT NULL,
	CONSTRAINT "finance_entry_tag_entry_id_tag_id_pk" PRIMARY KEY("entry_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "finance_goal" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"target_amount" numeric(20, 4) NOT NULL,
	"currency" char(3) NOT NULL,
	"target_date" date,
	"account_id" text,
	"saved_amount" numeric(20, 4) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_goal_target_positive" CHECK ("finance_goal"."target_amount" > 0),
	CONSTRAINT "finance_goal_saved_not_negative" CHECK ("finance_goal"."saved_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "finance_notice_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"notice_days" integer DEFAULT 7 NOT NULL,
	"notice_income" boolean DEFAULT true NOT NULL,
	"notice_off" text[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_notice_state" (
	"workspace_id" text NOT NULL,
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"until" date,
	CONSTRAINT "finance_notice_state_workspace_id_user_id_key_pk" PRIMARY KEY("workspace_id","user_id","key")
);
--> statement-breakpoint
CREATE TABLE "finance_payee" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}' NOT NULL,
	"kind" text,
	"category_id" text,
	"account_id" text,
	"contact" text,
	"website" text,
	"bank" text,
	"account_number" text,
	"notes" text,
	"picture" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_posting" (
	"id" text PRIMARY KEY NOT NULL,
	"entry_id" text NOT NULL,
	"workspace_id" text NOT NULL,
	"account_id" text NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"currency" char(3) NOT NULL,
	"weight" numeric(20, 4) NOT NULL,
	"document_id" text,
	CONSTRAINT "finance_posting_nonzero" CHECK ("finance_posting"."amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "finance_rate" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"currency" char(3) NOT NULL,
	"base_currency" char(3) NOT NULL,
	"rate" numeric(34, 20) NOT NULL,
	"date" date NOT NULL,
	"source" text DEFAULT 'auto' NOT NULL,
	"buy_rate" numeric(34, 20),
	"end_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_rate_positive" CHECK ("finance_rate"."rate" > 0),
	CONSTRAINT "finance_rate_buy_positive" CHECK ("finance_rate"."buy_rate" > 0)
);
--> statement-breakpoint
CREATE TABLE "finance_reconciliation" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"account_id" text NOT NULL,
	"date" date NOT NULL,
	"balance" numeric(20, 4) NOT NULL,
	"pending_entry_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_recurring" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"type" "finance_flow_type" NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category_id" text NOT NULL,
	"splits" jsonb,
	"account_id" text,
	"amount" numeric(20, 4) NOT NULL,
	"currency" char(3) NOT NULL,
	"frequency" "finance_frequency" NOT NULL,
	"next_date" date NOT NULL,
	"anchor_day" integer NOT NULL,
	"end_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_recurring_amount_positive" CHECK ("finance_recurring"."amount" > 0),
	CONSTRAINT "finance_recurring_anchor_day" CHECK ("finance_recurring"."anchor_day" between 1 and 31)
);
--> statement-breakpoint
CREATE TABLE "finance_rule" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"match" text NOT NULL,
	"type" "finance_flow_type" NOT NULL,
	"amount_over" numeric(20, 4),
	"category_id" text,
	"tag_id" text,
	"payee" text,
	"position" integer NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_rule_amount_positive" CHECK ("finance_rule"."amount_over" > 0)
);
--> statement-breakpoint
CREATE TABLE "finance_tag" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_watched_currency" (
	"workspace_id" text NOT NULL,
	"currency" char(3) NOT NULL,
	CONSTRAINT "finance_watched_currency_workspace_id_currency_pk" PRIMARY KEY("workspace_id","currency")
);
--> statement-breakpoint
CREATE TABLE "finance_dashboard" (
	"workspace_id" text NOT NULL,
	"user_id" text NOT NULL,
	"layout" text NOT NULL,
	CONSTRAINT "finance_dashboard_workspace_id_user_id_pk" PRIMARY KEY("workspace_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "finance_member" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token" text NOT NULL,
	"member_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_member_token_unique" UNIQUE("token"),
	CONSTRAINT "finance_member_role" CHECK ("finance_member"."role" in ('editor', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "finance_workspace" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"base_currency" char(3) NOT NULL,
	"time_zone" text NOT NULL,
	"color" text DEFAULT 'neutral' NOT NULL,
	"picture" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "finance_audit_change" ADD CONSTRAINT "finance_audit_change_event_id_finance_audit_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."finance_audit_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_audit_event" ADD CONSTRAINT "finance_audit_event_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passkey" ADD CONSTRAINT "passkey_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_file" ADD CONSTRAINT "finance_file_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_account" ADD CONSTRAINT "finance_account_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_attachment" ADD CONSTRAINT "finance_attachment_entry_id_finance_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."finance_entry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_attachment" ADD CONSTRAINT "finance_attachment_file_id_finance_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."finance_file"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budget" ADD CONSTRAINT "finance_budget_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_budget" ADD CONSTRAINT "finance_budget_category_id_finance_account_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."finance_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_document" ADD CONSTRAINT "finance_document_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entry" ADD CONSTRAINT "finance_entry_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entry" ADD CONSTRAINT "finance_entry_recurring_id_finance_recurring_id_fk" FOREIGN KEY ("recurring_id") REFERENCES "public"."finance_recurring"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entry" ADD CONSTRAINT "finance_entry_refund_of_id_finance_entry_id_fk" FOREIGN KEY ("refund_of_id") REFERENCES "public"."finance_entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entry" ADD CONSTRAINT "finance_entry_fee_of_id_finance_entry_id_fk" FOREIGN KEY ("fee_of_id") REFERENCES "public"."finance_entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entry_tag" ADD CONSTRAINT "finance_entry_tag_entry_id_finance_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."finance_entry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_entry_tag" ADD CONSTRAINT "finance_entry_tag_tag_id_finance_tag_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."finance_tag"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_goal" ADD CONSTRAINT "finance_goal_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_goal" ADD CONSTRAINT "finance_goal_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_notice_settings" ADD CONSTRAINT "finance_notice_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_notice_state" ADD CONSTRAINT "finance_notice_state_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_notice_state" ADD CONSTRAINT "finance_notice_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_payee" ADD CONSTRAINT "finance_payee_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_payee" ADD CONSTRAINT "finance_payee_category_id_finance_account_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_payee" ADD CONSTRAINT "finance_payee_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_posting" ADD CONSTRAINT "finance_posting_entry_id_finance_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."finance_entry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_posting" ADD CONSTRAINT "finance_posting_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_posting" ADD CONSTRAINT "finance_posting_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_posting" ADD CONSTRAINT "finance_posting_document_id_finance_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."finance_document"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_rate" ADD CONSTRAINT "finance_rate_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_reconciliation" ADD CONSTRAINT "finance_reconciliation_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_reconciliation" ADD CONSTRAINT "finance_reconciliation_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_recurring" ADD CONSTRAINT "finance_recurring_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_recurring" ADD CONSTRAINT "finance_recurring_category_id_finance_account_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."finance_account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_recurring" ADD CONSTRAINT "finance_recurring_account_id_finance_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_rule" ADD CONSTRAINT "finance_rule_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_rule" ADD CONSTRAINT "finance_rule_category_id_finance_account_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."finance_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_rule" ADD CONSTRAINT "finance_rule_tag_id_finance_tag_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."finance_tag"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_tag" ADD CONSTRAINT "finance_tag_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_watched_currency" ADD CONSTRAINT "finance_watched_currency_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_dashboard" ADD CONSTRAINT "finance_dashboard_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_dashboard" ADD CONSTRAINT "finance_dashboard_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_member" ADD CONSTRAINT "finance_member_workspace_id_finance_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."finance_workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_member" ADD CONSTRAINT "finance_member_member_id_user_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_workspace" ADD CONSTRAINT "finance_workspace_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "finance_audit_change_event_idx" ON "finance_audit_change" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "finance_audit_change_item_idx" ON "finance_audit_change" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "finance_audit_change_row_idx" ON "finance_audit_change" USING btree ("row_id");--> statement-breakpoint
CREATE INDEX "finance_audit_change_document_idx" ON "finance_audit_change" USING btree ((coalesce("after", "before") ->> 'document_id')) WHERE "finance_audit_change"."table_name" = 'finance_posting';--> statement-breakpoint
CREATE INDEX "finance_audit_event_workspace_idx" ON "finance_audit_event" USING btree ("workspace_id","id");--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "passkey_user_idx" ON "passkey" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "passkey_credential_idx" ON "passkey" USING btree ("credential_id");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "two_factor_user_idx" ON "two_factor" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "two_factor_secret_idx" ON "two_factor" USING btree ("secret");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "finance_file_workspace_idx" ON "finance_file" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "finance_file_deleted_idx" ON "finance_file" USING btree ("deleted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_file_bucket_key_idx" ON "finance_file" USING btree ("bucket","key");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_account_workspace_name_idx" ON "finance_account" USING btree ("workspace_id",lower("name"),coalesce("currency", ''));--> statement-breakpoint
CREATE INDEX "finance_attachment_file_idx" ON "finance_attachment" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "finance_budget_category_idx" ON "finance_budget" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "finance_document_workspace_kind_idx" ON "finance_document" USING btree ("workspace_id","kind");--> statement-breakpoint
CREATE INDEX "finance_entry_workspace_date_idx" ON "finance_entry" USING btree ("workspace_id","date");--> statement-breakpoint
CREATE INDEX "finance_entry_workspace_payee_idx" ON "finance_entry" USING btree ("workspace_id",lower("counterparty"));--> statement-breakpoint
CREATE INDEX "finance_entry_refund_idx" ON "finance_entry" USING btree ("refund_of_id");--> statement-breakpoint
CREATE INDEX "finance_entry_fee_idx" ON "finance_entry" USING btree ("fee_of_id");--> statement-breakpoint
CREATE INDEX "finance_entry_recurring_idx" ON "finance_entry" USING btree ("recurring_id");--> statement-breakpoint
CREATE INDEX "finance_entry_tag_tag_idx" ON "finance_entry_tag" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "finance_goal_workspace_idx" ON "finance_goal" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "finance_goal_account_idx" ON "finance_goal" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_payee_workspace_name_idx" ON "finance_payee" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "finance_payee_category_idx" ON "finance_payee" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "finance_payee_account_idx" ON "finance_payee" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "finance_posting_entry_idx" ON "finance_posting" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "finance_posting_workspace_idx" ON "finance_posting" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "finance_posting_account_idx" ON "finance_posting" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "finance_posting_document_idx" ON "finance_posting" USING btree ("document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_rate_unique_idx" ON "finance_rate" USING btree ("workspace_id","currency","base_currency","date","source");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_reconciliation_account_date_idx" ON "finance_reconciliation" USING btree ("account_id","date");--> statement-breakpoint
CREATE INDEX "finance_recurring_workspace_idx" ON "finance_recurring" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "finance_recurring_category_idx" ON "finance_recurring" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "finance_recurring_account_idx" ON "finance_recurring" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "finance_rule_workspace_idx" ON "finance_rule" USING btree ("workspace_id","position");--> statement-breakpoint
CREATE INDEX "finance_rule_category_idx" ON "finance_rule" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "finance_rule_tag_idx" ON "finance_rule" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_tag_workspace_name_idx" ON "finance_tag" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "finance_member_workspace_email_idx" ON "finance_member" USING btree ("workspace_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "finance_member_workspace_member_idx" ON "finance_member" USING btree ("workspace_id","member_id");--> statement-breakpoint
CREATE INDEX "finance_member_member_idx" ON "finance_member" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "finance_member_email_idx" ON "finance_member" USING btree ("email");--> statement-breakpoint
CREATE INDEX "finance_workspace_owner_idx" ON "finance_workspace" USING btree ("owner_id");--> statement-breakpoint
CREATE FUNCTION "finance_check_entry_balance"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  "touched" text;
BEGIN
  FOREACH "touched" IN ARRAY ARRAY[NEW."entry_id", OLD."entry_id"] LOOP
    IF (SELECT coalesce(sum("weight"), 0) FROM "finance_posting" WHERE "entry_id" = "touched") <> 0 THEN
      RAISE EXCEPTION 'entry % does not balance', "touched" USING ERRCODE = 'check_violation', CONSTRAINT = 'finance_posting_balanced';
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "finance_posting_balanced"
AFTER INSERT OR UPDATE OR DELETE ON "finance_posting"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "finance_check_entry_balance"();--> statement-breakpoint
CREATE FUNCTION "finance_audit_json"("line" jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_object_agg("key", CASE WHEN jsonb_typeof("value") = 'number' THEN to_jsonb("value" #>> '{}') ELSE "value" END)
  FROM jsonb_each("line")
  WHERE "key" NOT IN ('workspace_id', 'user_id', 'owner_id', 'updated_at', 'token')
$$;--> statement-breakpoint
CREATE FUNCTION "finance_audit_row"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  "raw" jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  "was" jsonb := CASE WHEN TG_OP <> 'INSERT' THEN "finance_audit_json"(to_jsonb(OLD)) END;
  "is" jsonb := CASE WHEN TG_OP <> 'DELETE' THEN "finance_audit_json"(to_jsonb(NEW)) END;
  "books" text;
  "event" bigint;
  "called" text;
BEGIN
  IF "was" IS NOT DISTINCT FROM "is" THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'finance_rate' AND "raw"->>'source' = 'auto' THEN RETURN NULL; END IF;

  "books" := coalesce(
    CASE TG_TABLE_NAME WHEN 'finance_workspace' THEN "raw"->>'id' ELSE "raw"->>'workspace_id' END,
    (SELECT e."workspace_id" FROM "finance_entry" e WHERE e."id" = "raw"->>'entry_id'),
    nullif(current_setting('finance.event_books', true), '')
  );
  IF NOT EXISTS (SELECT 1 FROM "finance_workspace" w WHERE w."id" = "books") THEN RETURN NULL; END IF;

  "event" := nullif(current_setting('finance.event', true), '')::bigint;
  IF "event" IS NULL OR current_setting('finance.event_books', true) IS DISTINCT FROM "books" THEN
    INSERT INTO "finance_audit_event" ("workspace_id", "actor_id", "actor_name", "action", "detail")
    VALUES (
      "books",
      nullif(current_setting('finance.actor_id', true), ''),
      nullif(current_setting('finance.actor_name', true), ''),
      coalesce(nullif(current_setting('finance.action', true), ''), 'outside'),
      nullif(current_setting('finance.detail', true), '')::jsonb
    )
    RETURNING "id" INTO "event";
    PERFORM set_config('finance.event', "event"::text, true), set_config('finance.event_books', "books", true);
  END IF;

  "called" := CASE TG_TABLE_NAME
    WHEN 'finance_entry' THEN "raw"->>'description'
    WHEN 'finance_document' THEN "raw"->>'description'
    WHEN 'finance_rule' THEN "raw"->>'match'
    WHEN 'finance_member' THEN "raw"->>'email'
    WHEN 'finance_rate' THEN "raw"->>'currency'
    WHEN 'finance_watched_currency' THEN "raw"->>'currency'
    WHEN 'finance_posting' THEN (SELECT a."name" FROM "finance_account" a WHERE a."id" = "raw"->>'account_id')
    WHEN 'finance_budget' THEN (SELECT a."name" FROM "finance_account" a WHERE a."id" = "raw"->>'category_id')
    WHEN 'finance_reconciliation' THEN (SELECT a."name" FROM "finance_account" a WHERE a."id" = "raw"->>'account_id')
    WHEN 'finance_entry_tag' THEN (SELECT t."name" FROM "finance_tag" t WHERE t."id" = "raw"->>'tag_id')
    WHEN 'finance_attachment' THEN (SELECT f."name" FROM "finance_file" f WHERE f."id" = "raw"->>'file_id')
    ELSE "raw"->>'name'
  END;

  INSERT INTO "finance_audit_change" ("event_id", "table_name", "row_id", "item_id", "label", "derived", "before", "after")
  VALUES (
    "event",
    TG_TABLE_NAME,
    coalesce("raw"->>'id', concat_ws(':', "raw"->>'entry_id', "raw"->>'tag_id', "raw"->>'file_id', "raw"->>'category_id', "raw"->>'month', "raw"->>'currency'), ''),
    coalesce(
      "raw"->>'entry_id',
      CASE TG_TABLE_NAME
        WHEN 'finance_budget' THEN "raw"->>'category_id'
        WHEN 'finance_reconciliation' THEN "raw"->>'account_id'
        WHEN 'finance_rate' THEN "raw"->>'currency'
        WHEN 'finance_watched_currency' THEN "raw"->>'currency'
        WHEN 'finance_workspace' THEN 'settings'
        ELSE "raw"->>'id'
      END
    ),
    "called",
    coalesce(current_setting('finance.derived', true), '') = 'on',
    "was",
    "is"
  );
  RETURN NULL;
END;
$$;--> statement-breakpoint
DO $$
DECLARE
  "name" text;
BEGIN
  FOREACH "name" IN ARRAY ARRAY[
    'finance_workspace', 'finance_account', 'finance_recurring', 'finance_document', 'finance_entry', 'finance_posting',
    'finance_reconciliation', 'finance_attachment', 'finance_payee', 'finance_tag', 'finance_entry_tag', 'finance_rate',
    'finance_watched_currency', 'finance_budget', 'finance_goal', 'finance_rule', 'finance_member'
  ] LOOP
    EXECUTE format('CREATE TRIGGER "Audit" AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "finance_audit_row"()', "name");
  END LOOP;
END;
$$;--> statement-breakpoint
CREATE FUNCTION "finance_audit_locked"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'finance_audit_event' THEN
      IF NOT EXISTS (SELECT 1 FROM "finance_workspace" w WHERE w."id" = to_jsonb(OLD)->>'workspace_id') THEN RETURN OLD; END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM "finance_audit_event" e WHERE e."id" = (to_jsonb(OLD)->>'event_id')::bigint) THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'the audit log can not be changed' USING ERRCODE = 'insufficient_privilege';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "finance_audit_event_locked" BEFORE UPDATE OR DELETE ON "finance_audit_event" FOR EACH ROW EXECUTE FUNCTION "finance_audit_locked"();--> statement-breakpoint
CREATE TRIGGER "finance_audit_change_locked" BEFORE UPDATE OR DELETE ON "finance_audit_change" FOR EACH ROW EXECUTE FUNCTION "finance_audit_locked"();--> statement-breakpoint
CREATE TRIGGER "finance_audit_event_kept" BEFORE TRUNCATE ON "finance_audit_event" FOR EACH STATEMENT EXECUTE FUNCTION "finance_audit_locked"();--> statement-breakpoint
CREATE TRIGGER "finance_audit_change_kept" BEFORE TRUNCATE ON "finance_audit_change" FOR EACH STATEMENT EXECUTE FUNCTION "finance_audit_locked"();
