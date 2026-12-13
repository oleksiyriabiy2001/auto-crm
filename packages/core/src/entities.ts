import { z } from 'zod'
import {
  CurrencySchema,
  DaySchema,
  IdSchema,
  MoneyMinorSchema,
  QuantitySchema,
  TextSchema,
  UtcTimestampSchema,
} from './primitives'
import { RoleSchema } from './roles'
import { MovementTypeSchema } from './stock'

// Columns every synced table carries. `server_seq` stays in the database and
// the adapter: core only sees it through the opaque pull cursor.
const syncedRow = {
  id: IdSchema,
  tenantId: IdSchema,
  createdAt: UtcTimestampSchema,
  updatedAt: UtcTimestampSchema,
  deletedAt: UtcTimestampSchema.nullable(),
  version: z.int().positive(),
}

export const TenantSchema = z.object({
  id: IdSchema,
  name: TextSchema,
  status: z.enum(['active', 'suspended']),
})
export type Tenant = z.infer<typeof TenantSchema>

export const ProfileSchema = z.object({
  id: IdSchema,
  displayName: TextSchema,
})
export type Profile = z.infer<typeof ProfileSchema>

export const MembershipSchema = z.object({
  id: IdSchema,
  tenantId: IdSchema,
  userId: IdSchema,
  role: RoleSchema,
  isActive: z.boolean(),
})
export type Membership = z.infer<typeof MembershipSchema>

// The fields a user edits. Shared by the category row and its operations.
export const CategoryFieldsSchema = z.object({
  name: TextSchema,
  // Null for a top-level category.
  parentId: IdSchema.nullable(),
})

export const CategorySchema = z.object({
  ...syncedRow,
  ...CategoryFieldsSchema.shape,
})
export type Category = z.infer<typeof CategorySchema>

export const ProductUnitSchema = z.enum(['pcs', 'l', 'kg', 'set', 'm'])
export type ProductUnit = z.infer<typeof ProductUnitSchema>

// The fields a user edits. Shared by the product row and its operations.
export const ProductFieldsSchema = z.object({
  sku: TextSchema.nullable(),
  name: TextSchema,
  description: TextSchema.nullable(),
  categoryId: IdSchema.nullable(),
  unit: ProductUnitSchema,
  costPriceMinor: MoneyMinorSchema.nullable(),
  salePriceMinor: MoneyMinorSchema.nullable(),
  currency: CurrencySchema,
  minStock: QuantitySchema.min(0).nullable(),
  locationNote: TextSchema.nullable(),
  isActive: z.boolean(),
})
export type ProductFields = z.infer<typeof ProductFieldsSchema>

export const ProductSchema = z.object({
  ...syncedRow,
  ...ProductFieldsSchema.shape,
})
export type Product = z.infer<typeof ProductSchema>

export const BarcodeSymbologySchema = z.enum(['ean13', 'ean8', 'upca', 'code128'])

// The fields of a barcode. Shared by the barcode row and its operations.
export const BarcodeFieldsSchema = z.object({
  barcode: TextSchema,
  // Null when unknown, e.g. imported from CSV.
  symbology: BarcodeSymbologySchema.nullable(),
})

export const ProductBarcodeSchema = z.object({
  ...syncedRow,
  productId: IdSchema,
  ...BarcodeFieldsSchema.shape,
})
export type ProductBarcode = z.infer<typeof ProductBarcodeSchema>

// The fields a device records for a movement. Price and cost are copied in,
// so history stays correct when the product changes later.
export const MovementFieldsSchema = z.object({
  productId: IdSchema,
  type: MovementTypeSchema,
  quantityDelta: QuantitySchema,
  unitCostMinor: MoneyMinorSchema.nullable(),
  unitPriceMinor: MoneyMinorSchema.nullable(),
  currency: CurrencySchema,
  note: TextSchema.nullable(),
  occurredAt: UtcTimestampSchema,
})

export const StockMovementSchema = z.object({
  ...syncedRow,
  ...MovementFieldsSchema.shape,
  createdBy: IdSchema,
  deviceId: IdSchema,
  // What the movement belongs to: 'receipt' for a receipt's lines. Later a
  // work order points its consumed parts here.
  sourceType: TextSchema.nullable(),
  sourceId: IdSchema.nullable(),
})
export type StockMovement = z.infer<typeof StockMovementSchema>

// ЄДРПОУ (8 digits) for a company, ІПН (10 digits) for a sole trader.
export const TaxIdSchema = z.string().regex(/^(\d{8}|\d{10})$/)

// A Ukrainian IBAN: UA, then 27 digits, with a valid mod-97 checksum.
export const IbanSchema = z.iban().regex(/^UA\d{27}$/)

// The fields an admin edits (SET-1). Shared by the settings row and its
// operation.
export const ShopSettingsFieldsSchema = z.object({
  // The name the shop shows. Starts as the tenant's name, which stays the
  // platform owner's.
  displayName: TextSchema,
  legalName: TextSchema.nullable(),
  address: TextSchema.nullable(),
  phone: TextSchema.nullable(),
  email: z.email().nullable(),
  taxId: TaxIdSchema.nullable(),
  iban: IbanSchema.nullable(),
  // The low-stock threshold of every product that has none of its own.
  defaultMinStock: QuantitySchema.min(0).nullable(),
  // Cash registers and shifts: with them on, a sale is a receipt in an open
  // shift.
  shiftsEnabled: z.boolean(),
})
export type ShopSettingsFields = z.infer<typeof ShopSettingsFieldsSchema>

// One row per shop, created by the server, so its id is the tenant's id.
// It is never deleted: `deletedAt` stays null.
export const ShopSettingsSchema = z.object({
  ...syncedRow,
  ...ShopSettingsFieldsSchema.shape,
})
export type ShopSettings = z.infer<typeof ShopSettingsSchema>

// A place with a cash drawer. Any device can sell at any register; the device
// remembers which one it is at. Admins add, rename and delete them.
export const CashRegisterFieldsSchema = z.object({
  name: TextSchema,
})

export const CashRegisterSchema = z.object({
  ...syncedRow,
  ...CashRegisterFieldsSchema.shape,
})
export type CashRegister = z.infer<typeof CashRegisterSchema>

export const PaymentMethodSchema = z.enum(['cash', 'card', 'transfer'])
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>

// One register's shift on one shop day. Its id comes from the register and
// the day (shiftId), so two devices that open it offline open the same shift.
// Never deleted. A shift left open ends at midnight (shiftState).
export const ShiftSchema = z.object({
  ...syncedRow,
  registerId: IdSchema,
  day: DaySchema,
  openedAt: UtcTimestampSchema,
  openedBy: IdSchema,
  openingCashMinor: MoneyMinorSchema,
  currency: CurrencySchema,
  closedAt: UtcTimestampSchema.nullable(),
  closedBy: IdSchema.nullable(),
  // Counted by the seller at the close, without seeing what was expected.
  closingCashMinor: MoneyMinorSchema.nullable(),
})
export type Shift = z.infer<typeof ShiftSchema>

// How a receipt was paid: an amount per method, adding up to what was due
// (receiptDue). One method holds it all, or it was paid in parts.
export const PaymentsSchema = z.object({
  cashMinor: MoneyMinorSchema,
  cardMinor: MoneyMinorSchema,
  transferMinor: MoneyMinorSchema,
})
export type Payments = z.infer<typeof PaymentsSchema>

// A sale to one customer: its lines are `sale` movements whose source is the
// receipt. Never deleted; only an admin changes it afterwards, correcting how
// it was paid or cancelling it. The seller is `createdBy`. The discount is a
// fixed amount off the whole receipt, at most its priced subtotal
// (receiptSubtotal); the lines keep the prices they sold at.
export const ReceiptSchema = z.object({
  ...syncedRow,
  shiftId: IdSchema,
  payments: PaymentsSchema,
  discountMinor: MoneyMinorSchema,
  currency: CurrencySchema,
  occurredAt: UtcTimestampSchema,
  createdBy: IdSchema,
  // Recorded by mistake: its goods came back as `cancel` movements, and it
  // counts in no report. Null while it stands.
  cancelledAt: UtcTimestampSchema.nullable(),
  cancelledBy: IdSchema.nullable(),
})
export type Receipt = z.infer<typeof ReceiptSchema>

// Money given back for returned goods, with shifts on: its lines are `return`
// movements whose source is the refund, adding the goods back to stock. The
// amount (the payments' total) starts at the products' prices; the seller may
// change it. Never edited or deleted. The seller is `createdBy`.
export const RefundSchema = z.object({
  ...syncedRow,
  shiftId: IdSchema,
  payments: PaymentsSchema,
  currency: CurrencySchema,
  occurredAt: UtcTimestampSchema,
  createdBy: IdSchema,
})
export type Refund = z.infer<typeof RefundSchema>

export const CashEntryKindSchema = z.enum(['in', 'out'])
export type CashEntryKind = z.infer<typeof CashEntryKindSchema>

// Cash put into a shift's drawer or taken out of it (change brought in, a
// supplier paid, cash taken to the bank), with why. Never edited or deleted:
// a mistake is undone with an opposite entry. The person is `createdBy`.
export const CashEntrySchema = z.object({
  ...syncedRow,
  shiftId: IdSchema,
  kind: CashEntryKindSchema,
  amountMinor: MoneyMinorSchema.positive(),
  note: TextSchema,
  currency: CurrencySchema,
  occurredAt: UtcTimestampSchema,
  createdBy: IdSchema,
})
export type CashEntry = z.infer<typeof CashEntrySchema>

// Written by the server only (AUD-1), and pulled by admins.
const auditFields = {
  id: IdSchema,
  tenantId: IdSchema,
  actorId: IdSchema,
  // The actor's display name when the entry was pulled; null when the server
  // could not read it (no membership in the shop any more).
  actorName: TextSchema.nullable(),
  entityId: IdSchema,
  at: UtcTimestampSchema,
}

// One product field before and after, as the server stored it: an edit the
// last-write-wins rule overwrote stays readable here.
export const FieldChangeSchema = z.object({ old: z.unknown(), new: z.unknown() })
export type FieldChange = z.infer<typeof FieldChangeSchema>

const MoneyChangeSchema = z.object({ old: MoneyMinorSchema, new: MoneyMinorSchema })

export const AuditLogEntrySchema = z.union([
  // Changed fields keyed by their camelCase name; a delete or restore changes
  // deletedAt.
  z.object({
    ...auditFields,
    entity: z.literal('product'),
    action: z.enum(['update', 'delete', 'restore']),
    changes: z.record(z.string(), FieldChangeSchema),
  }),
  // Changed settings fields keyed by their camelCase name.
  z.object({
    ...auditFields,
    entity: z.literal('shop_settings'),
    action: z.literal('update'),
    changes: z.record(z.string(), FieldChangeSchema),
  }),
  z.object({
    ...auditFields,
    entity: z.literal('stock_movement'),
    action: z.literal('adjustment'),
    changes: z.object({ productId: IdSchema, quantityDelta: QuantitySchema, note: TextSchema }),
  }),
  // An admin corrected a shift's opening or counted cash. An ordinary close
  // is not logged.
  z.object({
    ...auditFields,
    entity: z.literal('shift'),
    action: z.literal('correct'),
    changes: z.object({
      openingCashMinor: MoneyChangeSchema.optional(),
      closingCashMinor: MoneyChangeSchema.optional(),
    }),
  }),
  z.object({
    ...auditFields,
    entity: z.literal('receipt'),
    action: z.literal('correctPayments'),
    changes: z.object({ payments: z.object({ old: PaymentsSchema, new: PaymentsSchema }) }),
  }),
  z.object({
    ...auditFields,
    entity: z.literal('receipt'),
    action: z.literal('cancel'),
    changes: z.object({}),
  }),
])
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>
