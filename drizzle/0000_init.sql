CREATE TYPE "public"."booking_status" AS ENUM('confirmed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."cabin_class" AS ENUM('economy', 'business', 'first');--> statement-breakpoint
CREATE TYPE "public"."flight_status" AS ENUM('scheduled', 'delayed', 'cancelled');--> statement-breakpoint
CREATE TABLE "airlines" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"iata_code" text NOT NULL,
	"country" text NOT NULL,
	CONSTRAINT "airlines_iata_code_unique" UNIQUE("iata_code")
);
--> statement-breakpoint
CREATE TABLE "airports" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"iata_code" text NOT NULL,
	"city" text NOT NULL,
	"country" text NOT NULL,
	"timezone" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	CONSTRAINT "airports_iata_code_unique" UNIQUE("iata_code")
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"flight_id" text NOT NULL,
	"passenger_id" text NOT NULL,
	"cabin_class" "cabin_class" DEFAULT 'economy' NOT NULL,
	"status" "booking_status" DEFAULT 'confirmed' NOT NULL,
	"reference" text NOT NULL,
	"price_cents" integer NOT NULL,
	"is_seed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "bookings_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "flights" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"airline_id" text NOT NULL,
	"route_id" text NOT NULL,
	"flight_number" text NOT NULL,
	"departure_at" timestamp (3) with time zone NOT NULL,
	"arrival_at" timestamp (3) with time zone NOT NULL,
	"status" "flight_status" DEFAULT 'scheduled' NOT NULL,
	"delay_minutes" integer,
	"price_cents" integer NOT NULL,
	"seats_total" integer NOT NULL,
	CONSTRAINT "flights_arrive_after_departure" CHECK ("flights"."arrival_at" > "flights"."departure_at"),
	CONSTRAINT "flights_delay_matches_status" CHECK (("flights"."status" = 'delayed') = ("flights"."delay_minutes" IS NOT NULL)),
	CONSTRAINT "flights_positive_numbers" CHECK ("flights"."price_cents" > 0 AND "flights"."seats_total" > 0)
);
--> statement-breakpoint
CREATE TABLE "passengers" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text NOT NULL,
	"nationality" text NOT NULL,
	"date_of_birth" date NOT NULL,
	"phone" text,
	CONSTRAINT "passengers_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"origin_airport_id" text NOT NULL,
	"destination_airport_id" text NOT NULL,
	"distance_km" integer NOT NULL,
	"duration_minutes" integer NOT NULL,
	CONSTRAINT "routes_airports_differ" CHECK ("routes"."origin_airport_id" <> "routes"."destination_airport_id")
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_flight_id_flights_id_fk" FOREIGN KEY ("flight_id") REFERENCES "public"."flights"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_passenger_id_passengers_id_fk" FOREIGN KEY ("passenger_id") REFERENCES "public"."passengers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flights" ADD CONSTRAINT "flights_airline_id_airlines_id_fk" FOREIGN KEY ("airline_id") REFERENCES "public"."airlines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flights" ADD CONSTRAINT "flights_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_origin_airport_id_airports_id_fk" FOREIGN KEY ("origin_airport_id") REFERENCES "public"."airports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routes" ADD CONSTRAINT "routes_destination_airport_id_airports_id_fk" FOREIGN KEY ("destination_airport_id") REFERENCES "public"."airports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_flight_idx" ON "bookings" USING btree ("flight_id");--> statement-breakpoint
CREATE INDEX "bookings_passenger_idx" ON "bookings" USING btree ("passenger_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_one_confirmed_per_flight" ON "bookings" USING btree ("passenger_id","flight_id") WHERE "bookings"."status" = 'confirmed';--> statement-breakpoint
CREATE INDEX "flights_airline_idx" ON "flights" USING btree ("airline_id");--> statement-breakpoint
CREATE INDEX "flights_route_idx" ON "flights" USING btree ("route_id");--> statement-breakpoint
CREATE INDEX "flights_departure_idx" ON "flights" USING btree ("departure_at");--> statement-breakpoint
CREATE INDEX "flights_price_idx" ON "flights" USING btree ("price_cents");--> statement-breakpoint
CREATE UNIQUE INDEX "routes_origin_destination_unique" ON "routes" USING btree ("origin_airport_id","destination_airport_id");--> statement-breakpoint
CREATE INDEX "routes_destination_idx" ON "routes" USING btree ("destination_airport_id");