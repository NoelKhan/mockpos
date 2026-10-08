let counter = 0;

/** Collision-resistant enough for a single venue; avoids crypto APIs missing in React Native. */
export function newId(prefix: string): string {
  counter = (counter + 1) % 46656;
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${time}${counter.toString(36).padStart(3, '0')}${rand}`;
}
