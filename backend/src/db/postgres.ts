import { AsyncLocalStorage } from "node:async_hooks";
import type { Database as SQLite } from "bun:sqlite";

export type Database = SQLite | Postgres;
type Param = string | number | boolean | null | Uint8Array;

export interface QueryClient {
  unsafe(sql: string, params: Param[]): PromiseLike<Array<{ id?: number }> & { count: number }>;
}

interface Pool extends QueryClient {
  begin<T>(fn: (client: QueryClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

// Each request keeps its own transaction connection, even when calls overlap.
export class Postgres {
  private readonly transactionClient = new AsyncLocalStorage<QueryClient>();
  constructor(private readonly pool: Pool) {}

  transaction<T>(operation: () => Promise<T>) {
    return this.pool.begin((client) => this.transactionClient.run(client, operation));
  }

  prepare(query: string) {
    let index = 0;
    const sql = query.replace(/\?/g, () => `$${++index}`);
    const execute = (params: Param[]) => {
      const client = this.transactionClient.getStore() ?? this.pool;
      return client.unsafe(sql, params);
    };
    return {
      get: async (...params: Param[]) => (await execute(params))[0],
      all: (...params: Param[]) => execute(params),
      run: async (...params: Param[]) => {
        const rows = await execute(params);
        return { changes: rows.count, lastInsertRowid: rows[0]?.id ?? 0 };
      },
    };
  }

  query(sql: string) {
    return this.prepare(sql);
  }

  close() {
    return this.pool.close();
  }
}
