import { bigint, customType, numeric, timestamp } from "drizzle-orm/pg-core";

/** Raw bytes (encrypted keys, proofs, hashes). */
export const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
});

/** A token amount in base units (USDC 6 decimals, HBAR tinybar): never a float. */
export const amount = (name: string) => bigint(name, { mode: "bigint" });

/** An oracle price scaled by 10^decimals; numeric because 18-decimal prices can exceed bigint. */
export const scaledPrice = (name: string) => numeric(name, { mode: "bigint" });

/** Unix milliseconds as reported by Supra and Hedera. */
export const unixMs = (name: string) => bigint(name, { mode: "number" });

export const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date());
