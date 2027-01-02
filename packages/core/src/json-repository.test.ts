import { expect, it } from 'vitest';
import { PosEngine } from './engine';
import { JsonStoreRepository, MemoryStore } from './json-repository';

/** A device store that refuses writes to one key until told otherwise. */
class FlakyStore extends MemoryStore {
  failing: string | null = null;
  override async setItem(key: string, value: string) {
    if (key === this.failing) throw new Error('Storage is full');
    await super.setItem(key, value);
  }
}

const engineOn = (store: FlakyStore) =>
  new PosEngine({ repo: new JsonStoreRepository(store, 'demo') });

it.each(['demo:items', 'demo:staff'])(
  'seeds the demo again after a first try that failed writing %s',
  async (key) => {
    const store = new FlakyStore();
    store.failing = key;
    await expect(engineOn(store).seedIfEmpty()).rejects.toThrow('Storage is full');

    store.failing = null;
    const engine = engineOn(store);
    expect(await engine.seedIfEmpty()).toBe(true);
    await engine.login('1234');
    expect((await engine.getCatalog()).items.length).toBeGreaterThan(0);
  },
);

it('keeps saving a collection after one write to it fails', async () => {
  const store = new FlakyStore();
  const repo = new JsonStoreRepository(store, 'demo');
  const ingredient = (id: string) => ({ id }) as never;
  store.failing = 'demo:ingredients';
  await expect(repo.ingredients.put(ingredient('a'))).rejects.toThrow('Storage is full');

  store.failing = null;
  await repo.ingredients.put(ingredient('b'));
  const reopened = new JsonStoreRepository(store, 'demo');
  expect((await reopened.ingredients.all()).map((i) => i.id)).toContain('b');
});
