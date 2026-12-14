import type { Database } from "bun:sqlite";
import { describe, expect, it, vi } from "vitest";

// Mock the logger module
vi.mock("../../src/lib/observability/logger", () => ({
  logger: new Proxy({}, { get: () => vi.fn() }),
  loggerHelpers: new Proxy({}, { get: () => vi.fn() }),
}));

import { DatabaseError } from "../../src/lib/http/errors";
import {
  safeExecute,
  safeQuery,
  safeQueryAll,
  withTransaction,
} from "../../src/lib/data/database";

describe("database utilities", () => {
  // Create mock database with proper typing
  const createMockDb = () => {
    const mockGet = vi.fn().mockReturnValue({ id: 1, name: "test" });
    const mockAll = vi.fn().mockReturnValue([{ id: 1 }, { id: 2 }]);
    const mockRun = vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 42 });
    
    const mockStatement = {
      get: mockGet,
      all: mockAll,
      run: mockRun,
    };
    
    return {
      prepare: vi.fn(() => mockStatement),
      exec: vi.fn(),
    } as unknown as Database;
  };

  describe("withTransaction", () => {
    it("executes operation within transaction", async () => {
      const mockDb = createMockDb();
      const operation = vi.fn(async () => "result");

      const result = await withTransaction(mockDb, operation);

      expect(result).toBe("result");
      expect(mockDb.exec).toHaveBeenLastCalledWith("COMMIT");
    });

    it("throws DatabaseError on operation failure", async () => {
      const mockDb = createMockDb();
      await expect(withTransaction(mockDb, async () => {
        throw new Error("Operation failed");
      })).rejects.toThrow(DatabaseError);
      expect(mockDb.exec).toHaveBeenLastCalledWith("ROLLBACK");
    });
  });

  describe("safeQuery", () => {
    it("returns result on successful query", async () => {
      const mockDb = createMockDb();
      const mockResult = { id: 1, name: "test" };
      
      const result = await safeQuery(mockDb, "SELECT * FROM users WHERE id = ?", [1]);

      expect(result).toEqual(mockResult);
    });

    it("throws DatabaseError on query failure", async () => {
      const mockDb = createMockDb();
      mockDb.prepare = vi.fn(() => {
        throw new Error("Query failed");
      }) as never;

      await expect(
        safeQuery(mockDb, "INVALID QUERY", [])
      ).rejects.toThrow(DatabaseError);
    });
  });

  describe("safeQueryAll", () => {
    it("returns array of results", async () => {
      const mockDb = createMockDb();
      const mockResults = [{ id: 1 }, { id: 2 }];

      const result = await safeQueryAll(mockDb, "SELECT * FROM users", []);

      expect(result).toEqual(mockResults);
    });

    it("throws DatabaseError on query failure", async () => {
      const mockDb = createMockDb();
      mockDb.prepare = vi.fn(() => {
        throw new Error("Query failed");
      }) as never;

      await expect(
        safeQueryAll(mockDb, "INVALID QUERY", [])
      ).rejects.toThrow(DatabaseError);
    });
  });

  describe("safeExecute", () => {
    it("returns changes and lastInsertRowid on success", async () => {
      const mockDb = createMockDb();
      const mockResult = { changes: 1, lastInsertRowid: 42 };

      const result = await safeExecute(
        mockDb,
        "INSERT INTO users (name) VALUES (?)",
        ["test"]
      );

      expect(result).toEqual(mockResult);
    });

    it("throws DatabaseError on execution failure", async () => {
      const mockDb = createMockDb();
      mockDb.prepare = vi.fn(() => {
        throw new Error("Execution failed");
      }) as never;

      await expect(
        safeExecute(mockDb, "INVALID STATEMENT", [])
      ).rejects.toThrow(DatabaseError);
    });
  });
});
