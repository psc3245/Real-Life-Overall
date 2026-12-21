CREATE TABLE "cap_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"habit_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"weekly" integer,
	"step" integer,
	"every_weeks" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "capped_habits" ADD COLUMN "moved_from_habit_id" uuid;--> statement-breakpoint
ALTER TABLE "habits" ADD COLUMN "moved_from_cap_id" uuid;--> statement-breakpoint
ALTER TABLE "cap_limits" ADD CONSTRAINT "cap_limits_habit_id_capped_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."capped_habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cap_limits_habit_id_from_date_index" ON "cap_limits" USING btree ("habit_id","from_date");--> statement-breakpoint
ALTER TABLE "capped_habits" ADD CONSTRAINT "capped_habits_moved_from_habit_id_habits_id_fk" FOREIGN KEY ("moved_from_habit_id") REFERENCES "public"."habits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_moved_from_cap_id_capped_habits_id_fk" FOREIGN KEY ("moved_from_cap_id") REFERENCES "public"."capped_habits"("id") ON DELETE set null ON UPDATE no action;