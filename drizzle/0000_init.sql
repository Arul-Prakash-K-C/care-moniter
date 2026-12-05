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
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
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
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"phone_number" text,
	"phone_number_verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_phone_number_unique" UNIQUE("phone_number")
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
CREATE TABLE "care_alert" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"channel" text NOT NULL,
	"message" text NOT NULL,
	"sent_at" timestamp with time zone,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_allergy" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"substance" text NOT NULL,
	"reaction" text,
	"recorded_by" text NOT NULL,
	"fact_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"verification" text DEFAULT 'auto' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_audit_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid,
	"actor_user_id" text,
	"event_type" text NOT NULL,
	"resource_type" text,
	"resource_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_brief" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"template" text DEFAULT 'emergency' NOT NULL,
	"snapshot" jsonb NOT NULL,
	"generated_by" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_circle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_circle_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"user_id" text,
	"role" text NOT NULL,
	"status" text NOT NULL,
	"invited_phone_hash" text,
	"invited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_circle_member_circle_user" UNIQUE("circle_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "care_condition" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"text" text NOT NULL,
	"first_documented_date" date,
	"last_documented_date" date,
	"fact_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"verification" text DEFAULT 'auto' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_consent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"policy_version" text NOT NULL,
	"status" text NOT NULL,
	"granted_by_user_id" text,
	"granted_at" timestamp with time zone NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"method" text NOT NULL,
	"guardian_relation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"provider_id" uuid,
	"document_type" text DEFAULT 'other' NOT NULL,
	"document_date" date,
	"title" text NOT NULL,
	"source" text NOT NULL,
	"language" text,
	"page_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"uploaded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_document_page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"page_no" integer NOT NULL,
	"storage_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"sha256" text NOT NULL,
	"ocr_text" text,
	"text_method" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_document_page_doc_page" UNIQUE("document_id","page_no")
);
--> statement-breakpoint
CREATE TABLE "care_emergency_card" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"fields" jsonb NOT NULL,
	"snapshot" jsonb NOT NULL,
	"rotated_at" timestamp with time zone,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_emergency_card_circle_id_unique" UNIQUE("circle_id"),
	CONSTRAINT "care_emergency_card_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "care_encounter" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"provider_id" uuid,
	"kind" text NOT NULL,
	"start_date" date,
	"end_date" date,
	"document_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"completeness" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_fact" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"page_no" integer NOT NULL,
	"kind" text NOT NULL,
	"value" jsonb NOT NULL,
	"original_value" jsonb,
	"source_quote" text DEFAULT '' NOT NULL,
	"confidence" numeric(3, 2) DEFAULT 0 NOT NULL,
	"verification" text DEFAULT 'auto' NOT NULL,
	"verified_by" text,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_lab_result" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"test_name" text NOT NULL,
	"normalised_test" text NOT NULL,
	"value" text NOT NULL,
	"unit" text,
	"reference_range_text" text,
	"flag_as_printed" text,
	"sample_date" date,
	"fact_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_medication" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"generic_name" text NOT NULL,
	"display_name" text NOT NULL,
	"strength" text,
	"form" text,
	"dose" text,
	"frequency" text,
	"route" text,
	"prescriber_provider_id" uuid,
	"first_seen_date" date,
	"last_seen_date" date,
	"status" text DEFAULT 'unconfirmed' NOT NULL,
	"status_set_by" text,
	"is_blood_thinning" boolean DEFAULT false NOT NULL,
	"fact_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_note_back" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"share_id" uuid,
	"text" text NOT NULL,
	"document_id" uuid,
	"author_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_patient" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"date_of_birth" date,
	"sex" text,
	"preferred_language" text,
	"blood_group" text,
	"baseline_function_text" text,
	"devices_text" text,
	"emergency_contacts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"no_known_allergies_confirmed_at" timestamp with time zone,
	"pinned_tests" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_patient_circle_id_unique" UNIQUE("circle_id")
);
--> statement-breakpoint
CREATE TABLE "care_processing_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_provider" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"nickname" text,
	"city" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_rate_limit" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "care_rate_limit_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "care_share" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"brief_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"scope" text NOT NULL,
	"label" text,
	"pin_hash" text NOT NULL,
	"pin_failed_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_share_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "care_share_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"share_id" uuid NOT NULL,
	"event" text NOT NULL,
	"ip_hash" text,
	"user_agent_class" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_task_metric" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"task" text NOT NULL,
	"mode" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"facts_found" integer,
	"questions_asked" integer,
	"effort_rating" smallint,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_voice_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circle_id" uuid NOT NULL,
	"storage_key" text,
	"language" text,
	"transcript" text,
	"last_seen_normal_at" timestamp with time zone,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_alert" ADD CONSTRAINT "care_alert_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_allergy" ADD CONSTRAINT "care_allergy_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_audit_event" ADD CONSTRAINT "care_audit_event_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_audit_event" ADD CONSTRAINT "care_audit_event_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_brief" ADD CONSTRAINT "care_brief_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_brief" ADD CONSTRAINT "care_brief_generated_by_user_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_circle" ADD CONSTRAINT "care_circle_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_circle_member" ADD CONSTRAINT "care_circle_member_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_circle_member" ADD CONSTRAINT "care_circle_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_circle_member" ADD CONSTRAINT "care_circle_member_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_condition" ADD CONSTRAINT "care_condition_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_consent" ADD CONSTRAINT "care_consent_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_consent" ADD CONSTRAINT "care_consent_granted_by_user_id_user_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_document" ADD CONSTRAINT "care_document_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_document" ADD CONSTRAINT "care_document_provider_id_care_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."care_provider"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_document" ADD CONSTRAINT "care_document_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_document_page" ADD CONSTRAINT "care_document_page_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_document_page" ADD CONSTRAINT "care_document_page_document_id_care_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."care_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_emergency_card" ADD CONSTRAINT "care_emergency_card_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_encounter" ADD CONSTRAINT "care_encounter_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_encounter" ADD CONSTRAINT "care_encounter_provider_id_care_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."care_provider"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_fact" ADD CONSTRAINT "care_fact_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_fact" ADD CONSTRAINT "care_fact_document_id_care_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."care_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_fact" ADD CONSTRAINT "care_fact_verified_by_user_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_lab_result" ADD CONSTRAINT "care_lab_result_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_lab_result" ADD CONSTRAINT "care_lab_result_fact_id_care_fact_id_fk" FOREIGN KEY ("fact_id") REFERENCES "public"."care_fact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_medication" ADD CONSTRAINT "care_medication_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_medication" ADD CONSTRAINT "care_medication_prescriber_provider_id_care_provider_id_fk" FOREIGN KEY ("prescriber_provider_id") REFERENCES "public"."care_provider"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_medication" ADD CONSTRAINT "care_medication_status_set_by_user_id_fk" FOREIGN KEY ("status_set_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_note_back" ADD CONSTRAINT "care_note_back_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_note_back" ADD CONSTRAINT "care_note_back_share_id_care_share_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."care_share"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_note_back" ADD CONSTRAINT "care_note_back_document_id_care_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."care_document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_patient" ADD CONSTRAINT "care_patient_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_processing_job" ADD CONSTRAINT "care_processing_job_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_processing_job" ADD CONSTRAINT "care_processing_job_document_id_care_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."care_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_provider" ADD CONSTRAINT "care_provider_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_share" ADD CONSTRAINT "care_share_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_share" ADD CONSTRAINT "care_share_brief_id_care_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."care_brief"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_share" ADD CONSTRAINT "care_share_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_share_access" ADD CONSTRAINT "care_share_access_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_share_access" ADD CONSTRAINT "care_share_access_share_id_care_share_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."care_share"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_task_metric" ADD CONSTRAINT "care_task_metric_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_voice_note" ADD CONSTRAINT "care_voice_note_circle_id_care_circle_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."care_circle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_voice_note" ADD CONSTRAINT "care_voice_note_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "care_alert_circle_idx" ON "care_alert" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_allergy_circle_idx" ON "care_allergy" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_audit_event_circle_idx" ON "care_audit_event" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_brief_circle_idx" ON "care_brief" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_circle_member_circle_idx" ON "care_circle_member" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_circle_member_user_idx" ON "care_circle_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "care_condition_circle_idx" ON "care_condition" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_consent_circle_idx" ON "care_consent" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_document_circle_idx" ON "care_document" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_document_page_circle_idx" ON "care_document_page" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_document_page_sha_idx" ON "care_document_page" USING btree ("circle_id","sha256");--> statement-breakpoint
CREATE INDEX "care_encounter_circle_idx" ON "care_encounter" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_fact_circle_idx" ON "care_fact" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_fact_document_idx" ON "care_fact" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "care_lab_result_circle_idx" ON "care_lab_result" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_medication_circle_idx" ON "care_medication" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_note_back_circle_idx" ON "care_note_back" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_processing_job_circle_idx" ON "care_processing_job" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_processing_job_status_idx" ON "care_processing_job" USING btree ("status");--> statement-breakpoint
CREATE INDEX "care_provider_circle_idx" ON "care_provider" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_share_circle_idx" ON "care_share" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_share_access_circle_idx" ON "care_share_access" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_share_access_share_idx" ON "care_share_access" USING btree ("share_id");--> statement-breakpoint
CREATE INDEX "care_task_metric_circle_idx" ON "care_task_metric" USING btree ("circle_id");--> statement-breakpoint
CREATE INDEX "care_voice_note_circle_idx" ON "care_voice_note" USING btree ("circle_id");--> statement-breakpoint
-- Defence in depth: RLS on with no policy. The app authorises in care/access.ts.
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rate_limit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "verification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_alert" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_allergy" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_audit_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_brief" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_circle" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_circle_member" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_condition" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_consent" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_document" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_document_page" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_emergency_card" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_encounter" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_fact" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_lab_result" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_medication" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_note_back" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_patient" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_processing_job" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_provider" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_rate_limit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_share" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_share_access" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_task_metric" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "care_voice_note" ENABLE ROW LEVEL SECURITY;
