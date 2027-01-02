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

it.each(['demo:items', 'demo:staff', 'demo:settings'])(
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

const ingredient = (id: string) => ({ id }) as never;

it('a failed write is forgotten and later ones are still saved', async () => {
  const store = new FlakyStore();
  const repo = new JsonStoreRepository(store, 'demo');
  store.failing = 'demo:ingredients';
  await expect(repo.ingredients.put(ingredient('a'))).rejects.toThrow('Storage is full');

  store.failing = null;
  await repo.ingredients.put(ingredient('b'));
  const reopened = new JsonStoreRepository(store, 'demo');
  expect((await reopened.ingredients.all()).map((i) => i.id)).toEqual(['b']);
  expect((await repo.ingredients.all()).map((i) => i.id)).toEqual(['b']);
});

it('a failed removal leaves the record in place', async () => {
  const store = new FlakyStore();
  const repo = new JsonStoreRepository(store, 'demo');
  await repo.ingredients.put(ingredient('a'));
  store.failing = 'demo:ingredients';
  await expect(repo.ingredients.remove('a')).rejects.toThrow('Storage is full');
  expect(await repo.ingredients.all()).toHaveLength(1);
});

it('a failed first setup leaves records it did not write alone', async () => {
  const store = new FlakyStore();
  await new JsonStoreRepository(store, 'demo').customers.put(ingredient('regular'));
  store.failing = 'demo:items';
  await expect(engineOn(store).seedIfEmpty()).rejects.toThrow('Storage is full');
  expect(await new JsonStoreRepository(store, 'demo').customers.all()).toHaveLength(1);
});

it('a demo reset that fails can be set up again', async () => {
  const store = new FlakyStore();
  const engine = engineOn(store);
  await engine.seedIfEmpty();
  store.failing = 'demo:items';
  await expect(engine.resetDemoData()).rejects.toThrow('Storage is full');

  store.failing = null;
  const reopened = engineOn(store);
  expect(await reopened.seedIfEmpty()).toBe(true);
  await reopened.login('1234');
});
