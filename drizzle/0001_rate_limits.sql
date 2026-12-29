CREATE TABLE "rate_limits" (
	"caller" text PRIMARY KEY NOT NULL,
	"window_start" timestamp (3) with time zone NOT NULL,
	"requests" integer NOT NULL
);
