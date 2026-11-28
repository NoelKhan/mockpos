import type { Category, MenuItem, ModifierGroup, Settings, Station } from './types';

export interface SeedData {
  settings: Settings;
  categories: Category[];
  modifierGroups: ModifierGroup[];
  items: MenuItem[];
}

export const DEMO_STAFF = [
  { name: 'Noel', role: 'manager', pin: '1234' },
  { name: 'Sam', role: 'cashier', pin: '2222' },
  { name: 'Bailey', role: 'barista', pin: '3333' },
] as const;

export function defaultSettings(timezone = 'Australia/Sydney'): Settings {
  return {
    businessName: 'Daily Grind Cafe',
    address: '12 Bean Street, Brewtown',
    phone: '(02) 5550 0123',
    taxId: 'ABN 51 824 753 556',
    currency: 'AUD',
    locale: 'en-AU',
    timezone,
    taxRate: 10,
    taxName: 'GST',
    taxMode: 'inclusive',
    tipPresets: [10, 15, 20],
    invoicePrefix: 'INV',
    receiptFooter: 'Thanks for visiting! Training receipt - not a real tax invoice.',
    requireOpenShift: true,
    region: 'AU',
    tables: [
      { label: '1', seats: 2 },
      { label: '2', seats: 2 },
      { label: '3', seats: 2 },
      { label: '4', seats: 4 },
      { label: '5', seats: 4 },
      { label: '6', seats: 4 },
      { label: '7', seats: 6 },
      { label: '8', seats: 6 },
    ],
    happyHours: [],
    loyaltyEnabled: true,
    loyaltyStampsForReward: 10,
    printerHost: 'virtual',
    printerPort: 9100,
  };
}

type Mod = [id: string, name: string, priceDelta: number, isDefault?: boolean];

function group(
  id: string,
  name: string,
  sortOrder: number,
  opts: { selection?: 'single' | 'multiple'; required?: boolean; maxSelect?: number },
  mods: Mod[],
): ModifierGroup {
  return {
    id,
    name,
    sortOrder,
    selection: opts.selection ?? 'single',
    required: opts.required ?? false,
    maxSelect: opts.maxSelect ?? 0,
    modifiers: mods.map(([mid, mname, priceDelta, isDefault]) => ({
      id: mid,
      name: mname,
      priceDelta,
      isDefault: isDefault ?? false,
      available: true,
      stock: null,
      parLevel: 0,
      recipe: [],
    })),
  };
}

export function createSeedData(timezone?: string): SeedData {
  const categories: Category[] = [
    { id: 'cat_coffee', name: 'Coffee', color: '#7B4B2A', sortOrder: 1 },
    { id: 'cat_cold', name: 'Iced & Cold', color: '#2F6F8F', sortOrder: 2 },
    { id: 'cat_tea', name: 'Tea & More', color: '#4F7F52', sortOrder: 3 },
    { id: 'cat_bakery', name: 'Bakery', color: '#C98A2B', sortOrder: 4 },
    { id: 'cat_brunch', name: 'Brunch', color: '#B5483A', sortOrder: 5 },
  ];

  const modifierGroups: ModifierGroup[] = [
    group('grp_size', 'Size', 1, { required: true }, [
      ['mod_size_s', 'Small', -50],
      ['mod_size_r', 'Regular', 0, true],
      ['mod_size_l', 'Large', 60],
    ]),
    group('grp_milk', 'Milk', 2, { required: true }, [
      ['mod_milk_full', 'Full Cream', 0, true],
      ['mod_milk_skim', 'Skim', 0],
      ['mod_milk_lf', 'Lactose Free', 50],
      ['mod_milk_soy', 'Soy', 60],
      ['mod_milk_oat', 'Oat', 80],
      ['mod_milk_almond', 'Almond', 80],
    ]),
    group('grp_shots', 'Extra Shots', 3, {}, [
      ['mod_shot_1', '+1 Shot', 80],
      ['mod_shot_2', '+2 Shots', 160],
    ]),
    group('grp_beans', 'Beans', 4, {}, [['mod_decaf', 'Decaf', 50]]),
    group('grp_strength', 'Strength', 5, {}, [
      ['mod_weak', 'Weak', 0],
      ['mod_strong', 'Strong', 0],
    ]),
    group('grp_syrup', 'Syrups', 6, { selection: 'multiple', maxSelect: 3 }, [
      ['mod_syr_vanilla', 'Vanilla', 60],
      ['mod_syr_caramel', 'Caramel', 60],
      ['mod_syr_hazelnut', 'Hazelnut', 60],
      ['mod_syr_sf_vanilla', 'Sugar-free Vanilla', 60],
    ]),
    group('grp_temp', 'Temperature', 7, {}, [
      ['mod_temp_xhot', 'Extra Hot', 0],
      ['mod_temp_warm', 'Warm', 0],
      ['mod_temp_kids', 'Kids Temp', 0],
    ]),
    group('grp_cup', 'Cup', 8, {}, [['mod_own_cup', 'Own Cup', -50]]),
    group('grp_ice', 'Ice', 9, {}, [
      ['mod_ice_light', 'Light Ice', 0],
      ['mod_ice_none', 'No Ice', 0],
    ]),
    group('grp_topping', 'Toppings', 10, { selection: 'multiple', maxSelect: 3 }, [
      ['mod_top_cream', 'Whipped Cream', 50],
      ['mod_top_marsh', 'Marshmallows', 50],
      ['mod_top_icecream', 'Ice Cream', 100],
    ]),
    group('grp_tea', 'Tea Type', 11, { required: true }, [
      ['mod_tea_eb', 'English Breakfast', 0, true],
      ['mod_tea_eg', 'Earl Grey', 0],
      ['mod_tea_pep', 'Peppermint', 0],
      ['mod_tea_green', 'Green', 0],
      ['mod_tea_cham', 'Chamomile', 0],
    ]),
    group('grp_warm', 'Heat Up', 12, {}, [
      ['mod_toasted', 'Toasted', 0],
      ['mod_butter', 'With Butter', 50],
    ]),
    group('grp_eggs', 'Eggs', 13, { required: true }, [
      ['mod_egg_poached', 'Poached', 0, true],
      ['mod_egg_fried', 'Fried', 0],
      ['mod_egg_scram', 'Scrambled', 0],
    ]),
    group('grp_addons', 'Add-ons', 14, { selection: 'multiple' }, [
      ['mod_add_bacon', 'Bacon', 300],
      ['mod_add_avo', 'Avocado', 250],
      ['mod_add_halloumi', 'Halloumi', 300],
      ['mod_add_egg', 'Extra Egg', 200],
      ['mod_add_gf', 'Gluten-free Bread', 150],
    ]),
  ];

  const coffee = [
    'grp_size',
    'grp_milk',
    'grp_shots',
    'grp_beans',
    'grp_strength',
    'grp_syrup',
    'grp_temp',
    'grp_cup',
  ];
  const black = [
    'grp_size',
    'grp_shots',
    'grp_beans',
    'grp_strength',
    'grp_syrup',
    'grp_temp',
    'grp_cup',
  ];
  const iced = [
    'grp_size',
    'grp_milk',
    'grp_shots',
    'grp_beans',
    'grp_syrup',
    'grp_ice',
    'grp_cup',
  ];

  let order = 0;
  const item = (
    id: string,
    categoryId: string,
    name: string,
    icon: string,
    price: number,
    groups: string[],
    station: Station = 'bar',
    description = '',
  ): MenuItem => ({
    id,
    categoryId,
    name,
    icon,
    price,
    description,
    modifierGroupIds: groups,
    available: true,
    taxable: true,
    station,
    sortOrder: ++order,
    stock: null,
    parLevel: 0,
    recipe: [],
    loyaltyStamp:
      ['cat_coffee', 'cat_cold', 'cat_tea'].includes(categoryId) &&
      !['item_oj', 'item_water', 'item_babyccino', 'item_smoothie'].includes(id),
  });

  const items: MenuItem[] = [
    item(
      'item_espresso',
      'cat_coffee',
      'Espresso',
      '☕',
      380,
      ['grp_shots', 'grp_beans', 'grp_strength', 'grp_cup'],
      'bar',
      'Single shot',
    ),
    item(
      'item_long_black',
      'cat_coffee',
      'Long Black',
      '☕',
      450,
      black,
      'bar',
      'Double shot over hot water',
    ),
    item(
      'item_flat_white',
      'cat_coffee',
      'Flat White',
      '☕',
      500,
      coffee,
      'bar',
      'Double shot, silky microfoam',
    ),
    item('item_latte', 'cat_coffee', 'Latte', '🥛', 500, coffee, 'bar', 'More milk, light foam'),
    item(
      'item_cappuccino',
      'cat_coffee',
      'Cappuccino',
      '☕',
      500,
      coffee,
      'bar',
      'Thick foam, chocolate dust',
    ),
    item(
      'item_mocha',
      'cat_coffee',
      'Mocha',
      '🍫',
      580,
      [...coffee, 'grp_topping'],
      'bar',
      'Espresso, chocolate, milk',
    ),
    item(
      'item_magic',
      'cat_coffee',
      'Magic',
      '✨',
      500,
      coffee,
      'bar',
      'Ristretto double, small milk',
    ),
    item(
      'item_batch',
      'cat_coffee',
      'Batch Brew',
      '🫖',
      400,
      ['grp_size', 'grp_cup'],
      'bar',
      'Filter coffee',
    ),
    item(
      'item_hot_choc',
      'cat_coffee',
      'Hot Chocolate',
      '🍫',
      520,
      ['grp_size', 'grp_milk', 'grp_temp', 'grp_topping', 'grp_cup'],
      'bar',
    ),
    item(
      'item_babyccino',
      'cat_coffee',
      'Babyccino',
      '👶',
      100,
      ['grp_milk', 'grp_topping'],
      'bar',
      'Frothed milk for kids',
    ),

    item('item_iced_latte', 'cat_cold', 'Iced Latte', '🧊', 580, iced, 'bar'),
    item(
      'item_iced_coffee',
      'cat_cold',
      'Iced Coffee',
      '🥤',
      650,
      ['grp_size', 'grp_milk', 'grp_shots', 'grp_topping', 'grp_cup'],
      'bar',
      'With ice cream & cream',
    ),
    item('item_iced_mocha', 'cat_cold', 'Iced Mocha', '🧊', 650, iced, 'bar'),
    item(
      'item_iced_black',
      'cat_cold',
      'Iced Long Black',
      '🧊',
      520,
      ['grp_size', 'grp_shots', 'grp_ice', 'grp_cup'],
      'bar',
    ),
    item(
      'item_cold_brew',
      'cat_cold',
      'Cold Brew',
      '🫙',
      580,
      ['grp_size', 'grp_ice', 'grp_cup'],
      'bar',
    ),
    item(
      'item_iced_chai',
      'cat_cold',
      'Iced Chai',
      '🧊',
      620,
      ['grp_size', 'grp_milk', 'grp_ice', 'grp_cup'],
      'bar',
    ),
    item('item_oj', 'cat_cold', 'Orange Juice', '🍊', 550, [], 'bar', 'Cold pressed'),
    item('item_smoothie', 'cat_cold', 'Banana Smoothie', '🍌', 800, ['grp_milk'], 'bar'),

    item(
      'item_chai',
      'cat_tea',
      'Chai Latte',
      '🫖',
      520,
      ['grp_size', 'grp_milk', 'grp_shots', 'grp_temp', 'grp_cup'],
      'bar',
    ),
    item(
      'item_matcha',
      'cat_tea',
      'Matcha Latte',
      '🍵',
      580,
      ['grp_size', 'grp_milk', 'grp_temp', 'grp_cup'],
      'bar',
    ),
    item('item_tea', 'cat_tea', 'Pot of Tea', '🫖', 450, ['grp_tea'], 'bar'),
    item(
      'item_turmeric',
      'cat_tea',
      'Turmeric Latte',
      '🟡',
      550,
      ['grp_size', 'grp_milk', 'grp_temp', 'grp_cup'],
      'bar',
    ),
    item('item_water', 'cat_tea', 'Sparkling Water', '💧', 400, [], 'bar'),

    item('item_croissant', 'cat_bakery', 'Butter Croissant', '🥐', 500, ['grp_warm'], 'kitchen'),
    item(
      'item_almond_croissant',
      'cat_bakery',
      'Almond Croissant',
      '🥐',
      600,
      ['grp_warm'],
      'kitchen',
    ),
    item('item_muffin', 'cat_bakery', 'Blueberry Muffin', '🧁', 500, ['grp_warm'], 'kitchen'),
    item('item_banana_bread', 'cat_bakery', 'Banana Bread', '🍞', 650, ['grp_warm'], 'kitchen'),
    item('item_scroll', 'cat_bakery', 'Cinnamon Scroll', '🌀', 550, ['grp_warm'], 'kitchen'),
    item('item_brownie', 'cat_bakery', 'Brownie (GF)', '🍫', 550, [], 'kitchen'),
    item('item_anzac', 'cat_bakery', 'Anzac Biscuit', '🍪', 300, [], 'kitchen'),

    item(
      'item_avo_toast',
      'cat_brunch',
      'Smashed Avo',
      '🥑',
      1700,
      ['grp_eggs', 'grp_addons'],
      'kitchen',
      'Sourdough, feta, lemon',
    ),
    item(
      'item_eggs_toast',
      'cat_brunch',
      'Eggs on Toast',
      '🍳',
      1500,
      ['grp_eggs', 'grp_addons'],
      'kitchen',
    ),
    item(
      'item_brekkie_roll',
      'cat_brunch',
      'Breakfast Roll',
      '🥪',
      1200,
      ['grp_addons'],
      'kitchen',
      'Bacon, egg, tomato relish',
    ),
    item('item_toastie', 'cat_brunch', 'Ham & Cheese Toastie', '🧀', 950, [], 'kitchen'),
    item(
      'item_granola',
      'cat_brunch',
      'Granola Bowl',
      '🥣',
      1400,
      [],
      'kitchen',
      'Yoghurt, berries, honey',
    ),
  ];

  // Perishables are stock-tracked so students can practise counts, waste and sold-out behaviour.
  const trackedItems: Record<string, [stock: number, par: number]> = {
    item_croissant: [20, 24],
    item_almond_croissant: [12, 12],
    item_muffin: [16, 16],
    item_banana_bread: [10, 12],
    item_scroll: [12, 12],
    item_brownie: [12, 12],
    item_anzac: [30, 30],
  };
  for (const item of items) {
    const t = trackedItems[item.id];
    if (t) [item.stock, item.parLevel] = t;
  }
  const trackedMods: Record<string, [stock: number, par: number]> = {
    mod_milk_oat: [40, 40],
    mod_milk_almond: [30, 30],
    mod_milk_soy: [40, 40],
  };
  for (const g of modifierGroups) {
    for (const m of g.modifiers) {
      const t = trackedMods[m.id];
      if (t) [m.stock, m.parLevel] = t;
    }
  }

  return { settings: defaultSettings(timezone), categories, modifierGroups, items };
}
