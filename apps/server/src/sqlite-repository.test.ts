import { expect, it } from 'vitest';
import { SqliteRepository } from './sqlite-repository';

it('reports the original error when SQLite has already rolled back', async () => {
  const repo = new SqliteRepository(':memory:');
  const { db } = repo as unknown as { db: { exec(sql: string): void } };
  // SQLite ends the transaction itself on errors such as a full disk.
  const failing = repo.transaction(async () => {
    db.exec('ROLLBACK');
    throw new Error('database or disk is full');
  });
  await expect(failing).rejects.toThrow('database or disk is full');
  expect(await repo.transaction(async () => 'next one works')).toBe('next one works');
});
