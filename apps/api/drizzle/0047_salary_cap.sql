CREATE TYPE "public"."cap_kind" AS ENUM('check', 'count', 'time');--> statement-breakpoint
CREATE TABLE "cap_clear_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cap_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"habit_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cap_hits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"habit_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"hit" numeric(5, 1) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capped_habits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "cap_kind" NOT NULL,
	"unit" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salary_caps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"cap" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cap_clear_days" ADD CONSTRAINT "cap_clear_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cap_entries" ADD CONSTRAINT "cap_entries_habit_id_capped_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."capped_habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cap_hits" ADD CONSTRAINT "cap_hits_habit_id_capped_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."capped_habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capped_habits" ADD CONSTRAINT "capped_habits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_caps" ADD CONSTRAINT "salary_caps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cap_clear_days_user_id_local_date_index" ON "cap_clear_days" USING btree ("user_id","local_date");--> statement-breakpoint
CREATE UNIQUE INDEX "cap_entries_habit_id_local_date_index" ON "cap_entries" USING btree ("habit_id","local_date");--> statement-breakpoint
CREATE UNIQUE INDEX "cap_hits_habit_id_from_date_index" ON "cap_hits" USING btree ("habit_id","from_date");--> statement-breakpoint
CREATE INDEX "capped_habits_user_id_index" ON "capped_habits" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "salary_caps_user_id_from_date_index" ON "salary_caps" USING btree ("user_id","from_date");