ALTER TYPE "public"."onboarding_stage" ADD VALUE 'profile' BEFORE 'discovery';--> statement-breakpoint
ALTER TYPE "public"."onboarding_stage" ADD VALUE 'goals' BEFORE 'discovery';--> statement-breakpoint
ALTER TABLE "onboarding_sessions" ADD COLUMN "goals" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "background" jsonb DEFAULT '{}'::jsonb NOT NULL;