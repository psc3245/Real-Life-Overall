CREATE TYPE "public"."cut_event_kind" AS ENUM('block', 'slip');--> statement-breakpoint
CREATE TABLE "cut_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"habit_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	"kind" "cut_event_kind" NOT NULL,
	"minutes" smallint,
	"trigger" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cut_events" ADD CONSTRAINT "cut_events_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cut_events_habit_id_local_date_index" ON "cut_events" USING btree ("habit_id","local_date");