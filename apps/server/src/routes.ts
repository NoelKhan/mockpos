import {
  PosError,
  escposFromText,
  escposOpenDrawer,
  renderInvoiceText,
  renderZReportText,
  type CategoryInput,
  type CustomerInput,
  type Fulfillment,
  type IngredientInput,
  type ItemInput,
  type ModifierGroupInput,
  type OrderInput,
  type OrderStatus,
  type PaymentInput,
  type PosEngine,
  type PrintJob,
  type RefundInput,
  type SettingsPatch,
  type StaffInput,
  type StockAdjustInput,
} from '@mockpos/core';
import type { PrinterService } from './printer';

export interface RouteContext {
  engine: PosEngine;
  body: unknown;
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  /** Issues a signed token for a staff id (used by login). */
  signToken: (staffId: string) => string;
  printer: PrinterService;
}

export interface RouteDef {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  summary: string;
  tag: string;
  auth?: boolean;
  status?: number;
  rateLimit?: 'login';
  handler: (ctx: RouteContext) => Promise<unknown>;
}

function obj(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new PosError('VALIDATION_ERROR', 'Request body must be a JSON object');
  }
  return body as Record<string, unknown>;
}

const withId = (c: RouteContext) => ({ ...obj(c.body), id: c.params.id });
const csv = (v?: string) =>
  v
    ? v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
const STATUSES: OrderStatus[] = ['open', 'paid', 'refunded', 'void'];
const FULFILLMENTS: Fulfillment[] = ['queued', 'preparing', 'ready', 'completed'];

function parseLimit(v: string | undefined, fallback: number) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 500) : fallback;
}

export const routes: RouteDef[] = [
  {
    method: 'POST',
    path: '/auth/login',
    summary: 'Sign in with a staff PIN',
    tag: 'auth',
    auth: false,
    rateLimit: 'login',
    handler: async (c) => {
      const staff = await c.engine.authenticate(String(obj(c.body).pin ?? ''));
      return { staff, token: c.signToken(staff.id) };
    },
  },

  {
    method: 'GET',
    path: '/catalog',
    summary: 'Categories, items and modifier groups',
    tag: 'catalog',
    handler: (c) => c.engine.getCatalog(),
  },
  {
    method: 'POST',
    path: '/categories',
    summary: 'Create a category (manager)',
    tag: 'catalog',
    status: 201,
    handler: (c) => c.engine.upsertCategory(obj(c.body) as CategoryInput),
  },
  {
    method: 'PUT',
    path: '/categories/:id',
    summary: 'Update a category (manager)',
    tag: 'catalog',
    handler: (c) => c.engine.upsertCategory(withId(c) as CategoryInput),
  },
  {
    method: 'DELETE',
    path: '/categories/:id',
    summary: 'Delete an empty category (manager)',
    tag: 'catalog',
    handler: async (c) => {
      await c.engine.deleteCategory(c.params.id!);
      return null;
    },
  },
  {
    method: 'POST',
    path: '/items',
    summary: 'Create a menu item (manager)',
    tag: 'catalog',
    status: 201,
    handler: (c) => c.engine.upsertItem(obj(c.body) as ItemInput),
  },
  {
    method: 'PUT',
    path: '/items/:id',
    summary: 'Update a menu item (manager)',
    tag: 'catalog',
    handler: (c) => c.engine.upsertItem(withId(c) as ItemInput),
  },
  {
    method: 'PATCH',
    path: '/items/:id/availability',
    summary: 'Mark an item sold out / available',
    tag: 'catalog',
    handler: (c) => c.engine.setItemAvailability(c.params.id!, obj(c.body).available === true),
  },
  {
    method: 'DELETE',
    path: '/items/:id',
    summary: 'Delete a menu item (manager)',
    tag: 'catalog',
    handler: async (c) => {
      await c.engine.deleteItem(c.params.id!);
      return null;
    },
  },
  {
    method: 'POST',
    path: '/modifier-groups',
    summary: 'Create a modifier group (manager)',
    tag: 'catalog',
    status: 201,
    handler: (c) => c.engine.upsertModifierGroup(obj(c.body) as ModifierGroupInput),
  },
  {
    method: 'PUT',
    path: '/modifier-groups/:id',
    summary: 'Update a modifier group (manager)',
    tag: 'catalog',
    handler: (c) => c.engine.upsertModifierGroup(withId(c) as ModifierGroupInput),
  },
  {
    method: 'DELETE',
    path: '/modifier-groups/:id',
    summary: 'Delete a modifier group (manager)',
    tag: 'catalog',
    handler: async (c) => {
      await c.engine.deleteModifierGroup(c.params.id!);
      return null;
    },
  },

  {
    method: 'GET',
    path: '/settings',
    summary: 'Business, tax and invoice settings',
    tag: 'settings',
    handler: (c) => c.engine.getSettings(),
  },
  {
    method: 'PATCH',
    path: '/settings',
    summary: 'Update settings (manager)',
    tag: 'settings',
    handler: (c) => c.engine.updateSettings(obj(c.body) as SettingsPatch),
  },
  {
    method: 'GET',
    path: '/staff',
    summary: 'List staff (manager)',
    tag: 'settings',
    handler: (c) => c.engine.listStaff(),
  },
  {
    method: 'POST',
    path: '/staff',
    summary: 'Create a staff member (manager)',
    tag: 'settings',
    status: 201,
    handler: (c) => c.engine.upsertStaff(obj(c.body) as StaffInput),
  },
  {
    method: 'PUT',
    path: '/staff/:id',
    summary: 'Update a staff member (manager)',
    tag: 'settings',
    handler: (c) => c.engine.upsertStaff(withId(c) as StaffInput),
  },

  {
    method: 'GET',
    path: '/orders',
    summary: 'List orders (filters: businessDate, status, fulfillment, limit)',
    tag: 'orders',
    handler: (c) =>
      c.engine.listOrders({
        businessDate: c.query.businessDate,
        statuses: csv(c.query.status)?.filter((s): s is OrderStatus =>
          STATUSES.includes(s as OrderStatus),
        ),
        fulfillments: csv(c.query.fulfillment)?.filter((s): s is Fulfillment =>
          FULFILLMENTS.includes(s as Fulfillment),
        ),
        limit: parseLimit(c.query.limit, 200),
      }),
  },
  {
    method: 'POST',
    path: '/orders',
    summary: 'Create an open order (server prices it)',
    tag: 'orders',
    status: 201,
    handler: (c) => c.engine.saveOrder(obj(c.body) as OrderInput),
  },
  {
    method: 'GET',
    path: '/orders/:id',
    summary: 'Get an order',
    tag: 'orders',
    handler: (c) => c.engine.getOrder(c.params.id!),
  },
  {
    method: 'PUT',
    path: '/orders/:id',
    summary: 'Replace the contents of an open order',
    tag: 'orders',
    handler: (c) => c.engine.saveOrder(withId(c) as OrderInput),
  },
  {
    method: 'POST',
    path: '/orders/:id/payments',
    summary: 'Take a (partial) payment',
    tag: 'orders',
    status: 201,
    handler: (c) => c.engine.payOrder(c.params.id!, obj(c.body) as PaymentInput),
  },
  {
    method: 'PATCH',
    path: '/orders/:id/fulfillment',
    summary: 'Move a ticket through queued/preparing/ready/completed',
    tag: 'orders',
    handler: (c) => c.engine.setFulfillment(c.params.id!, obj(c.body).fulfillment as Fulfillment),
  },
  {
    method: 'POST',
    path: '/orders/:id/void',
    summary: 'Void an unpaid order',
    tag: 'orders',
    handler: (c) => c.engine.voidOrder(c.params.id!, String(obj(c.body).reason ?? '')),
  },
  {
    method: 'POST',
    path: '/orders/:id/refund',
    summary: 'Refund all or part of an order and issue a credit note (manager)',
    tag: 'orders',
    handler: (c) => c.engine.refundOrder(c.params.id!, obj(c.body) as RefundInput),
  },
  {
    method: 'GET',
    path: '/orders/:id/refunds/:refundId/credit-note',
    summary: 'Credit / adjustment note for one refund',
    tag: 'orders',
    handler: (c) => c.engine.getCreditNote(c.params.id!, c.params.refundId!),
  },
  {
    method: 'GET',
    path: '/orders/:id/compliance',
    summary: 'Check an invoice (or credit note via ?refundId) against the regional tax rules',
    tag: 'orders',
    handler: (c) => c.engine.getCompliance(c.params.id!, c.query.refundId),
  },
  {
    method: 'GET',
    path: '/orders/:id/invoice',
    summary: 'Invoice data for an order',
    tag: 'orders',
    handler: (c) => c.engine.getInvoice(c.params.id!),
  },

  {
    method: 'GET',
    path: '/shifts/current',
    summary: 'The open cash-drawer shift, or null',
    tag: 'shifts',
    handler: (c) => c.engine.getCurrentShift(),
  },
  {
    method: 'POST',
    path: '/shifts/open',
    summary: 'Open a shift with a starting float',
    tag: 'shifts',
    status: 201,
    handler: (c) => c.engine.openShift(Number(obj(c.body).openingFloat)),
  },
  {
    method: 'POST',
    path: '/shifts/close',
    summary: 'Close the shift with a cash count',
    tag: 'shifts',
    handler: (c) => {
      const b = obj(c.body);
      return c.engine.closeShift(Number(b.countedCash), typeof b.note === 'string' ? b.note : '');
    },
  },
  {
    method: 'GET',
    path: '/shifts',
    summary: 'Shift history',
    tag: 'shifts',
    handler: (c) => c.engine.listShifts(parseLimit(c.query.limit, 30)),
  },

  {
    method: 'GET',
    path: '/customers',
    summary: 'Search customers (?search=)',
    tag: 'customers',
    handler: (c) => c.engine.listCustomers(c.query.search ?? ''),
  },
  {
    method: 'POST',
    path: '/customers',
    summary: 'Create a customer / loyalty card',
    tag: 'customers',
    status: 201,
    handler: (c) => c.engine.upsertCustomer(obj(c.body) as CustomerInput),
  },
  {
    method: 'PUT',
    path: '/customers/:id',
    summary: 'Update a customer',
    tag: 'customers',
    handler: (c) => c.engine.upsertCustomer(withId(c) as CustomerInput),
  },

  {
    method: 'GET',
    path: '/inventory',
    summary: 'Stock levels, par levels and recent movements',
    tag: 'inventory',
    handler: (c) => c.engine.getInventory(),
  },
  {
    method: 'GET',
    path: '/ingredients',
    summary: 'Ingredients used by recipes, with stock',
    tag: 'inventory',
    handler: (c) => c.engine.getIngredients(),
  },
  {
    method: 'POST',
    path: '/ingredients',
    summary: 'Create an ingredient',
    tag: 'inventory',
    status: 201,
    handler: (c) => c.engine.upsertIngredient(obj(c.body) as IngredientInput),
  },
  {
    method: 'PUT',
    path: '/ingredients/:id',
    summary: 'Update an ingredient',
    tag: 'inventory',
    handler: (c) => c.engine.upsertIngredient(withId(c) as IngredientInput),
  },
  {
    method: 'DELETE',
    path: '/ingredients/:id',
    summary: 'Delete an ingredient and remove it from recipes',
    tag: 'inventory',
    handler: async (c) => {
      await c.engine.deleteIngredient(c.params.id!);
      return null;
    },
  },
  {
    method: 'POST',
    path: '/inventory/adjustments',
    summary: 'Record a delivery, waste or stock count',
    tag: 'inventory',
    status: 201,
    handler: (c) => c.engine.adjustStock(obj(c.body) as StockAdjustInput),
  },

  {
    method: 'GET',
    path: '/pickup-board',
    summary: 'Public: orders being prepared and ready (customer display)',
    tag: 'display',
    auth: false,
    handler: (c) => c.engine.getPickupBoard(),
  },

  {
    method: 'POST',
    path: '/print',
    summary: 'Send an invoice, credit note, Z report or test page to the thermal printer',
    tag: 'printer',
    handler: async (c) => {
      c.engine.assertCan('printer.use');
      const job = obj(c.body) as unknown as PrintJob;
      const settings = await c.engine.getSettings();
      let bytes: Uint8Array;
      switch (job.kind) {
        case 'invoice':
        case 'credit_note': {
          const doc =
            job.kind === 'invoice'
              ? await c.engine.getInvoice(String(job.orderId))
              : await c.engine.getCreditNote(String(job.orderId), String(job.refundId));
          bytes = escposFromText(renderInvoiceText(doc, 42), {
            headlineLines: 1,
            openDrawer: job.openDrawer === true,
          });
          break;
        }
        case 'z_report':
          bytes = escposFromText(renderZReportText(await c.engine.getZReport(job.date), 42), {
            headlineLines: 2,
          });
          break;
        case 'drawer':
          bytes = escposOpenDrawer();
          break;
        case 'test':
          bytes = escposFromText(
            [
              settings.businessName,
              'PRINTER TEST',
              new Date().toISOString(),
              '',
              '123456789012345678901234567890123456789012',
              'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz',
              '0123456789 !"#$%&()*+,-./:;<=>?@',
              '',
              'If you can read this, the printer works.',
            ].join('\n'),
            { headlineLines: 2 },
          );
          break;
        default:
          throw new PosError('VALIDATION_ERROR', 'Unknown print job kind', 'kind');
      }
      return c.printer.send(settings, bytes, job.kind);
    },
  },
  {
    method: 'GET',
    path: '/printer/jobs',
    summary: 'Recent print jobs (virtual printer shows what the paper would say)',
    tag: 'printer',
    handler: async (c) => {
      c.engine.assertCan('printer.use');
      return c.printer.list();
    },
  },

  {
    method: 'GET',
    path: '/reports/daily',
    summary: 'Daily sales report (manager)',
    tag: 'reports',
    handler: (c) => c.engine.getDailyReport(c.query.date),
  },
  {
    method: 'GET',
    path: '/reports/z',
    summary: 'End-of-day (Z) report with tax, refunds, invoice range and drawer (manager)',
    tag: 'reports',
    handler: (c) => c.engine.getZReport(c.query.date),
  },
];

/** Minimal OpenAPI 3 description generated from the route table. */
export function buildOpenApi(version: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of routes) {
    const p = `/api/v1${r.path.replace(/:(\w+)/g, '{$1}')}`;
    paths[p] ??= {};
    paths[p][r.method.toLowerCase()] = {
      summary: r.summary,
      tags: [r.tag],
      security: r.auth === false ? [] : [{ bearerAuth: [] }],
      parameters: [...r.path.matchAll(/:(\w+)/g)].map((m) => ({
        name: m[1],
        in: 'path',
        required: true,
        schema: { type: 'string' },
      })),
      responses: {
        [String(r.status ?? 200)]: { description: 'Success envelope { success, data, errors }' },
        '401': { description: 'Missing or invalid token' },
        '403': { description: 'Role not permitted' },
        '422': { description: 'Validation error' },
      },
    };
  }
  paths['/api/v1/health'] = {
    get: {
      summary: 'Health check',
      tags: ['system'],
      security: [],
      responses: { '200': { description: 'OK' } },
    },
  };
  return {
    openapi: '3.0.3',
    info: {
      title: 'MockPOS API',
      version,
      description: 'Cafe POS training API. Auth: PIN login returns a bearer token.',
    },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    },
    paths,
  };
}
