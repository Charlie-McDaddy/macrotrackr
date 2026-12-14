import { expect, test } from "bun:test";
import { connectPostgres } from "../../src/db";
import { safeExecute, safeQuery, withTransaction } from "../../src/lib/data/database";
import { getMacroDensitySummary } from "../../src/modules/reporting/service";

// Opt in explicitly. Never use the application database URL for tests.
const url = process.env.TEST_POSTGRES_URL;

test.skipIf(!url)("Postgres keeps meal writes and reports in the same transaction", async () => {
  const db = connectPostgres(url!);
  const email = `${crypto.randomUUID()}@example.invalid`;
  try {
    await expect(withTransaction(db, async () => {
      const { lastInsertRowid } = await safeExecute(db,
        "INSERT INTO users (email, first_name, last_name) VALUES (?, ?, ?) RETURNING id",
        [email, "Test", "User"],
      );
      expect(Number(lastInsertRowid)).toBeGreaterThan(0);
      await safeExecute(db,
        "INSERT INTO macro_entries (user_id, protein, carbs, fats, entry_date, entry_time) VALUES (?, ?, ?, ?, ?, ?)",
        [Number(lastInsertRowid), 10.5, 20, 5, "2026-01-05", "12:00"],
      );
      const rows = await getMacroDensitySummary({
        db, userId: String(lastInsertRowid), groupBy: "week",
      });
      expect(rows).toEqual([{
        period: "2026-W01", protein: 10.5, carbs: 20, fats: 5, calories: 167, count: 1,
      }]);
      throw new Error("rollback test data");
    })).rejects.toThrow("rollback test data");
    expect(await safeQuery(db, "SELECT id FROM users WHERE email = ?", [email])).toBeUndefined();
  } finally {
    await db.close();
  }
});
