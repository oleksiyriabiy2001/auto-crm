import { z } from 'zod'
import {
  BarcodeFieldsSchema,
  CashEntryKindSchema,
  CashRegisterFieldsSchema,
  CategoryFieldsSchema,
  MovementFieldsSchema,
  PaymentsSchema,
  ProductFieldsSchema,
  ShopSettingsFieldsSchema,
} from './entities'
import { CurrencySchema, DaySchema, IdSchema, MoneyMinorSchema, QuantitySchema, TextSchema, UtcTimestampSchema } from './primitives'
import { cancelMovementId, paymentsTotal, receiptDue, receiptSubtotal, shiftId } from './shifts'
import type { Capability } from './roles'
import type { MovementType } from './stock'
import { validateMovement } from './stock'

// Fields every outbox operation carries. The server dedupes on `id`.
// `tenant_id` is never sent: the server takes it from the user's membership.
const envelope = {
  id: IdSchema,
  clientTimestamp: UtcTimestampSchema,
  deviceId: IdSchema,
}

// The version of the row the edit was based on. Product edits are last write
// wins, so the server uses it for the audit log, not to reject.
const baseVersion = z.int().positive()

// Barcodes go with the create, so a product made from an unknown scan arrives
// in one operation.
const ProductCreateSchema = z.object({
  ...envelope,
  type: z.literal('product.create'),
  payload: z.object({
    id: IdSchema,
    ...ProductFieldsSchema.shape,
    barcodes: z.array(z.object({ id: IdSchema, ...BarcodeFieldsSchema.shape })),
  }),
})

const ProductUpdateSchema = z.object({
  ...envelope,
  type: z.literal('product.update'),
  baseVersion,
  payload: z.object({
    id: IdSchema,
    changes: ProductFieldsSchema.partial().refine(
      (changes) => Object.keys(changes).length > 0,
      { message: 'An update must change at least one field' },
    ),
  }),
})

const ProductDeleteSchema = z.object({
  ...envelope,
  type: z.literal('product.delete'),
  baseVersion,
  payload: z.object({ id: IdSchema }),
})

const ProductRestoreSchema = z.object({
  ...envelope,
  type: z.literal('product.restore'),
  baseVersion,
  payload: z.object({ id: IdSchema }),
})

const BarcodeAddSchema = z.object({
  ...envelope,
  type: z.literal('barcode.add'),
  payload: z.object({ id: IdSchema, productId: IdSchema, ...BarcodeFieldsSchema.shape }),
})

const BarcodeRemoveSchema = z.object({
  ...envelope,
  type: z.literal('barcode.remove'),
  payload: z.object({ id: IdSchema }),
})

const StockMoveSchema = z.object({
  ...envelope,
  type: z.literal('stock.move'),
  payload: z
    .object({ id: IdSchema, ...MovementFieldsSchema.shape })
    .superRefine((movement, ctx) => {
      const error = validateMovement(movement)
      if (error !== null) ctx.addIssue({ code: 'custom', message: error, path: ['quantityDelta'] })
    })
    .refine(({ type }) => type !== 'cancel', { message: 'Only receipt.cancel brings a receipt\'s goods back', path: ['type'] }),
})

const CategoryCreateSchema = z.object({
  ...envelope,
  type: z.literal('category.create'),
  payload: z.object({ id: IdSchema, ...CategoryFieldsSchema.shape }),
})

// Edits are last write wins like products. A move that would put a category
// under one of its own descendants needs the whole tree, so the service checks
// it with createsCategoryCycle and the server re-checks it at push time.
const CategoryUpdateSchema = z.object({
  ...envelope,
  type: z.literal('category.update'),
  baseVersion,
  payload: z
    .object({
      id: IdSchema,
      changes: CategoryFieldsSchema.partial().refine(
        (changes) => Object.keys(changes).length > 0,
        { message: 'An update must change at least one field' },
      ),
    })
    .refine(({ id, changes }) => changes.parentId !== id, {
      message: 'A category cannot be its own parent',
      path: ['changes', 'parentId'],
    }),
})

// Products and subcategories keep pointing at a deleted category, so a
// restore brings the tree back as it was.
const CategoryDeleteSchema = z.object({
  ...envelope,
  type: z.literal('category.delete'),
  baseVersion,
  payload: z.object({ id: IdSchema }),
})

const CategoryRestoreSchema = z.object({
  ...envelope,
  type: z.literal('category.restore'),
  baseVersion,
  payload: z.object({ id: IdSchema }),
})

// SET-1. The row's id is the tenant's id. Edits are last write wins per field,
// like products.
const SettingsUpdateSchema = z.object({
  ...envelope,
  type: z.literal('settings.update'),
  baseVersion,
  payload: z.object({
    id: IdSchema,
    changes: ShopSettingsFieldsSchema.partial().refine(
      (changes) => Object.keys(changes).length > 0,
      { message: 'An update must change at least one field' },
    ),
  }),
})

// Cash registers, admins only. A deleted register keeps its shifts.
const RegisterCreateSchema = z.object({
  ...envelope,
  type: z.literal('register.create'),
  payload: z.object({ id: IdSchema, ...CashRegisterFieldsSchema.shape }),
})

const RegisterUpdateSchema = z.object({
  ...envelope,
  type: z.literal('register.update'),
  baseVersion,
  payload: z.object({
    id: IdSchema,
    changes: CashRegisterFieldsSchema.partial().refine(
      (changes) => Object.keys(changes).length > 0,
      { message: 'An update must change at least one field' },
    ),
  }),
})

const RegisterDeleteSchema = z.object({
  ...envelope,
  type: z.literal('register.delete'),
  baseVersion,
  payload: z.object({ id: IdSchema }),
})

// Opening a shift that is already open (another device did it offline) joins
// it: the first opening's cash stays. The id must be the one shiftId gives.
const ShiftOpenSchema = z.object({
  ...envelope,
  type: z.literal('shift.open'),
  payload: z
    .object({
      id: IdSchema,
      registerId: IdSchema,
      day: DaySchema,
      openingCashMinor: MoneyMinorSchema,
      currency: CurrencySchema,
      openedAt: UtcTimestampSchema,
    })
    .refine(({ id, registerId, day }) => id === shiftId(registerId, day), {
      message: 'A shift\'s id comes from its register and day',
      path: ['id'],
    }),
})

// Closing a closed shift changes nothing; the first close stays.
const ShiftCloseSchema = z.object({
  ...envelope,
  type: z.literal('shift.close'),
  payload: z.object({
    id: IdSchema,
    closingCashMinor: MoneyMinorSchema,
    closedAt: UtcTimestampSchema,
  }),
})

// One customer's purchase: the receipt and its lines, as `sale` movements, in
// one operation. Copied prices, like every movement.
const ReceiptLineSchema = z.object({
  id: IdSchema,
  productId: IdSchema,
  quantityDelta: QuantitySchema.refine((quantity) => quantity < 0, { message: 'A sale takes stock out' }),
  unitPriceMinor: MoneyMinorSchema.nullable(),
  unitCostMinor: MoneyMinorSchema.nullable(),
})

const ReceiptCreateSchema = z.object({
  ...envelope,
  type: z.literal('receipt.create'),
  payload: z
    .object({
      id: IdSchema,
      shiftId: IdSchema,
      payments: PaymentsSchema,
      discountMinor: MoneyMinorSchema,
      currency: CurrencySchema,
      occurredAt: UtcTimestampSchema,
      lines: z.array(ReceiptLineSchema).min(1),
    })
    .refine(({ id, lines }) => new Set([id, ...lines.map((line) => line.id)]).size === lines.length + 1, {
      message: 'Every line needs its own id',
      path: ['lines'],
    })
    .refine(({ discountMinor, lines }) => discountMinor <= receiptSubtotal(lines), {
      message: 'A discount cannot be more than the receipt\'s priced lines',
      path: ['discountMinor'],
    })
    .refine(({ payments, discountMinor, lines }) => paymentsTotal(payments) === receiptDue(lines, discountMinor), {
      message: 'The payments must add up to what is due',
      path: ['payments'],
    }),
})

// Goods a customer returned, and the money given back, in one operation:
// the refund and its lines, as `return` movements. Any amount, paid out any
// way: it is what the seller agreed with the customer.
const RefundLineSchema = z.object({
  id: IdSchema,
  productId: IdSchema,
  quantityDelta: QuantitySchema.refine((quantity) => quantity > 0, { message: 'A return brings stock back' }),
  unitPriceMinor: MoneyMinorSchema.nullable(),
  unitCostMinor: MoneyMinorSchema.nullable(),
})

const RefundCreateSchema = z.object({
  ...envelope,
  type: z.literal('refund.create'),
  payload: z
    .object({
      id: IdSchema,
      shiftId: IdSchema,
      payments: PaymentsSchema,
      currency: CurrencySchema,
      occurredAt: UtcTimestampSchema,
      lines: z.array(RefundLineSchema).min(1),
    })
    .refine(({ id, lines }) => new Set([id, ...lines.map((line) => line.id)]).size === lines.length + 1, {
      message: 'Every line needs its own id',
      path: ['lines'],
    }),
})

// Admins correct a shift afterwards (SHF-6): its opening cash, or the cash
// counted at its close once someone closed it. Last write wins, like product
// fields; the server logs the old value.
const ShiftCorrectSchema = z.object({
  ...envelope,
  type: z.literal('shift.correct'),
  payload: z
    .object({
      id: IdSchema,
      openingCashMinor: MoneyMinorSchema.optional(),
      closingCashMinor: MoneyMinorSchema.optional(),
    })
    .refine(({ openingCashMinor, closingCashMinor }) => openingCashMinor !== undefined || closingCashMinor !== undefined, {
      message: 'A correction must change something',
    }),
})

// How a standing receipt was paid, corrected by an admin. The payments still
// add up to what was due, which needs the receipt's lines: the service and
// the server check it. Last write wins.
const ReceiptCorrectPaymentsSchema = z.object({
  ...envelope,
  type: z.literal('receipt.correctPayments'),
  payload: z.object({ id: IdSchema, payments: PaymentsSchema }),
})

// A receipt recorded by mistake, cancelled by an admin: each sale line comes
// back as a `cancel` movement at the receipt's time, so the sale day nets to
// nothing. No money changes hands. A line's id comes from its sale's
// (cancelMovementId), so two admins cancelling offline write the same lines;
// the second cancel changes nothing. The server checks the lines against
// the receipt's own.
const CancelLineSchema = z.object({
  id: IdSchema,
  saleMovementId: IdSchema,
  productId: IdSchema,
  quantityDelta: QuantitySchema.refine((quantity) => quantity > 0, { message: 'A cancel brings stock back' }),
  unitPriceMinor: MoneyMinorSchema.nullable(),
  unitCostMinor: MoneyMinorSchema.nullable(),
})

const ReceiptCancelSchema = z.object({
  ...envelope,
  type: z.literal('receipt.cancel'),
  payload: z.object({
    id: IdSchema,
    cancelledAt: UtcTimestampSchema,
    // The receipt's, copied onto its lines.
    occurredAt: UtcTimestampSchema,
    currency: CurrencySchema,
    lines: z
      .array(CancelLineSchema.refine(({ id, saleMovementId }) => id === cancelMovementId(saleMovementId), {
        message: 'A cancel line\'s id comes from its sale',
        path: ['id'],
      }))
      .min(1),
  }),
})

// Cash put into or taken out of a shift's drawer, by anyone at the register.
const CashEntryCreateSchema = z.object({
  ...envelope,
  type: z.literal('cashEntry.create'),
  payload: z.object({
    id: IdSchema,
    shiftId: IdSchema,
    kind: CashEntryKindSchema,
    amountMinor: MoneyMinorSchema.positive(),
    note: TextSchema,
    currency: CurrencySchema,
    occurredAt: UtcTimestampSchema,
  }),
})

export const OperationSchema = z.discriminatedUnion('type', [
  CategoryCreateSchema,
  CategoryUpdateSchema,
  CategoryDeleteSchema,
  CategoryRestoreSchema,
  ProductCreateSchema,
  ProductUpdateSchema,
  ProductDeleteSchema,
  ProductRestoreSchema,
  BarcodeAddSchema,
  BarcodeRemoveSchema,
  StockMoveSchema,
  SettingsUpdateSchema,
  RegisterCreateSchema,
  RegisterUpdateSchema,
  RegisterDeleteSchema,
  ShiftOpenSchema,
  ShiftCloseSchema,
  ReceiptCreateSchema,
  RefundCreateSchema,
  ShiftCorrectSchema,
  ReceiptCorrectPaymentsSchema,
  ReceiptCancelSchema,
  CashEntryCreateSchema,
])
export type Operation = z.infer<typeof OperationSchema>
export type OperationType = Operation['type']

const MOVEMENT_CAPABILITY: Record<MovementType, Capability> = {
  receive: 'recordMovement',
  sale: 'recordMovement',
  consume: 'recordMovement',
  // Setting a starting count can stand in for an adjustment, so it is
  // admin-only. Staff record new stock as `receive`.
  initial: 'adjustStock',
  adjustment: 'adjustStock',
  write_off: 'adjustStock',
  // Any seller takes a return back (the shop's answer).
  return: 'recordMovement',
  // Never recorded by hand (stock.move refuses it): it comes with
  // receipt.cancel.
  cancel: 'correctShifts',
}

// The capability needed to record a movement of `type`, so screens offer only
// the types the role may record.
export const movementCapability = (type: MovementType): Capability => MOVEMENT_CAPABILITY[type]

// The capability the server checks at push time before applying `operation`.
export const requiredCapability = (operation: Operation): Capability => {
  switch (operation.type) {
    case 'category.create':
    case 'category.update':
    case 'category.delete':
    case 'category.restore':
      return 'manageCategories'
    case 'product.create':
      return 'createProduct'
    case 'barcode.add':
      return 'addBarcode'
    case 'product.update':
    case 'barcode.remove':
      return 'editProduct'
    case 'product.delete':
    case 'product.restore':
      return 'deleteProduct'
    case 'stock.move':
      return movementCapability(operation.payload.type)
    case 'settings.update':
      return 'manageSettings'
    case 'register.create':
    case 'register.update':
    case 'register.delete':
      return 'manageRegisters'
    case 'shift.open':
    case 'shift.close':
    case 'cashEntry.create':
      return 'workShifts'
    case 'receipt.create':
    case 'refund.create':
      return 'recordMovement'
    case 'shift.correct':
    case 'receipt.correctPayments':
    case 'receipt.cancel':
      return 'correctShifts'
  }
}
