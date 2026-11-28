import type { Catalog, Order, OrderType, PaymentMethod } from '@mockpos/core';

/** What a correctly rung-up order for the customer's request looks like. */
export interface LineExpectation {
  item: string;
  quantity?: number;
  /** Option names that must be on the line. */
  include?: string[];
  /** Option names that must not be on the line. */
  exclude?: string[];
  /** Text the line note must contain (case-insensitive). */
  note?: string;
}

export interface Expectation {
  lines: LineExpectation[];
  type?: OrderType;
  table?: string;
  payment?: PaymentMethod;
  tip?: boolean;
  customer?: boolean;
}

export interface Scenario {
  id: string;
  title: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  /** What the customer says. */
  brief: string;
  /** Reminder of what to practise, shown after the attempt. */
  lesson: string;
  /** Seconds that count as a fast attempt. */
  targetSeconds: number;
  expect: Expectation;
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'first-sale',
    title: 'First sale',
    level: 'Beginner',
    brief: 'One flat white, regular size, to take away. I will pay cash.',
    lesson:
      'Defaults are already selected for size and milk. Only change what the customer asked for.',
    targetSeconds: 60,
    expect: {
      lines: [{ item: 'Flat White', quantity: 1, include: ['Regular', 'Full Cream'] }],
      type: 'takeaway',
      payment: 'cash',
    },
  },
  {
    id: 'oat-latte',
    title: 'Customised latte',
    level: 'Beginner',
    brief: 'A large oat latte with an extra shot, takeaway, on my card.',
    lesson: 'Options change the price. Check the line total before you charge.',
    targetSeconds: 75,
    expect: {
      lines: [{ item: 'Latte', quantity: 1, include: ['Large', 'Oat', '+1 Shot'] }],
      type: 'takeaway',
      payment: 'card',
    },
  },
  {
    id: 'two-cappuccinos',
    title: 'Two different drinks',
    level: 'Intermediate',
    brief: 'Two cappuccinos please. One with soy milk, the other regular. Takeaway, cash.',
    lesson: 'Two drinks with different options are two separate lines, not quantity 2.',
    targetSeconds: 90,
    expect: {
      lines: [
        { item: 'Cappuccino', quantity: 1, include: ['Soy'] },
        { item: 'Cappuccino', quantity: 1, include: ['Full Cream'], exclude: ['Soy'] },
      ],
      type: 'takeaway',
      payment: 'cash',
    },
  },
  {
    id: 'allergy',
    title: 'Allergy note',
    level: 'Intermediate',
    brief:
      'A small latte with almond milk, no wait, I have a nut allergy so make it oat. Put the allergy on the order. Cash.',
    lesson: 'Allergies go in the line note so the barista sees them on the ticket.',
    targetSeconds: 90,
    expect: {
      lines: [
        { item: 'Latte', quantity: 1, include: ['Small', 'Oat'], exclude: ['Almond'], note: 'nut' },
      ],
      type: 'takeaway',
      payment: 'cash',
    },
  },
  {
    id: 'dine-in-table',
    title: 'Table service',
    level: 'Intermediate',
    brief:
      'We are at table 3. A long black and a cappuccino with a vanilla syrup. I will pay by card and add a tip.',
    lesson:
      'Dine-in orders need the table so the runner can find the customer. Tips are added at payment.',
    targetSeconds: 120,
    expect: {
      lines: [
        { item: 'Long Black', quantity: 1 },
        { item: 'Cappuccino', quantity: 1, include: ['Vanilla'] },
      ],
      type: 'dine_in',
      table: '3',
      payment: 'card',
      tip: true,
    },
  },
  {
    id: 'regular-customer',
    title: 'Regular with stamps',
    level: 'Advanced',
    brief:
      'Same as always: two flat whites, oat milk, one with an extra shot. Put it on my loyalty card, then cash.',
    lesson:
      'Attach the customer before payment so stamps are earned and the receipt can show their details.',
    targetSeconds: 150,
    expect: {
      lines: [
        { item: 'Flat White', quantity: 1, include: ['Oat', '+1 Shot'] },
        { item: 'Flat White', quantity: 1, include: ['Oat'], exclude: ['+1 Shot'] },
      ],
      payment: 'cash',
      customer: true,
    },
  },
];

/** Scenarios whose items and options all exist on the current menu. */
export function availableScenarios(catalog: Catalog): Scenario[] {
  const itemNames = new Set(
    catalog.items.filter((i) => i.available).map((i) => i.name.toLowerCase()),
  );
  const optionNames = new Set(
    catalog.modifierGroups.flatMap((g) =>
      g.modifiers.filter((m) => m.available).map((m) => m.name.toLowerCase()),
    ),
  );
  return SCENARIOS.filter((s) =>
    s.expect.lines.every(
      (l) =>
        itemNames.has(l.item.toLowerCase()) &&
        [...(l.include ?? []), ...(l.exclude ?? [])].every((o) => optionNames.has(o.toLowerCase())),
    ),
  );
}

export interface ScoreCheck {
  label: string;
  ok: boolean;
  weight: number;
  detail?: string;
}

export interface Attempt {
  scenarioId: string;
  orderNumber: number;
  score: number;
  stars: 0 | 1 | 2 | 3;
  seconds: number;
  fast: boolean;
  at: string;
}

export interface ScoreResult {
  score: number;
  stars: 0 | 1 | 2 | 3;
  fast: boolean;
  checks: ScoreCheck[];
}

type ScorableOrder = Pick<
  Order,
  'lines' | 'type' | 'tableLabel' | 'payments' | 'tipTotal' | 'customerId' | 'status'
>;

const norm = (v: string) => v.trim().toLowerCase();

export function starsFor(score: number): 0 | 1 | 2 | 3 {
  return score >= 90 ? 3 : score >= 70 ? 2 : score >= 50 ? 1 : 0;
}

/** Compares an order the trainee rang up against what the customer asked for. */
export function scoreOrder(scenario: Scenario, order: ScorableOrder, seconds: number): ScoreResult {
  const checks: ScoreCheck[] = [];
  const add = (label: string, ok: boolean, weight: number, detail?: string) =>
    checks.push({ label, ok, weight, detail });

  const unused = [...order.lines];
  let matched = 0;

  for (const want of scenario.expect.lines) {
    const index = unused.findIndex((l) => norm(l.name) === norm(want.item));
    if (index === -1) {
      add(`${want.item} on the order`, false, 3, 'Not found. Check you picked the right drink.');
      continue;
    }
    const [line] = unused.splice(index, 1);
    if (!line) continue;
    matched += 1;
    const options = line.modifiers.map((m) => norm(m.name));
    add(`${want.item} on the order`, true, 3);
    add(
      `${want.item}: quantity`,
      line.quantity === (want.quantity ?? 1),
      2,
      `You rang up ${line.quantity}.`,
    );
    for (const opt of want.include ?? []) {
      add(`${want.item}: ${opt}`, options.includes(norm(opt)), 2, `${opt} is missing.`);
    }
    for (const opt of want.exclude ?? []) {
      add(
        `${want.item}: no ${opt}`,
        !options.includes(norm(opt)),
        2,
        `${opt} should not be there.`,
      );
    }
    if (want.note) {
      add(
        `${want.item}: note about "${want.note}"`,
        norm(line.note).includes(norm(want.note)),
        2,
        'Add the request to the line note.',
      );
    }
  }

  add(
    'Nothing extra on the order',
    unused.length === 0 && matched === scenario.expect.lines.length,
    2,
    unused.length > 0 ? `${unused.length} extra item${unused.length === 1 ? '' : 's'}.` : undefined,
  );

  const { type, table, payment, tip, customer } = scenario.expect;
  if (type)
    add(`Order type: ${type === 'dine_in' ? 'dine-in' : 'takeaway'}`, order.type === type, 2);
  if (table)
    add(`Table ${table}`, norm(order.tableLabel) === norm(table), 2, 'Set the table on the order.');
  if (payment) {
    const paid = order.status === 'paid' || order.status === 'refunded';
    add(
      `Paid by ${payment}`,
      paid && order.payments.some((p) => p.method === payment),
      3,
      paid ? 'Wrong payment method.' : 'The order is not paid yet.',
    );
  }
  if (tip) add('Tip added', order.tipTotal > 0, 1, 'The customer wanted to leave a tip.');
  if (customer)
    add('Customer attached', !!order.customerId, 2, 'Pick the customer on the register.');

  const total = checks.reduce((t, c) => t + c.weight, 0);
  const earned = checks.reduce((t, c) => t + (c.ok ? c.weight : 0), 0);
  const score = total === 0 ? 0 : Math.round((earned / total) * 100);
  return {
    score,
    stars: starsFor(score),
    fast: seconds <= scenario.targetSeconds,
    checks,
  };
}
