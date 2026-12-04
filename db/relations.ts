import { relations } from "drizzle-orm";
import {
  invoices,
  invoiceItems,
  creditNotes,
  creditNoteItems,
  kontakte,
  bankAccounts,
  purchaseOrders,
  purchaseOrderItems,
  deliveryNotes,
  deliveryNoteItems,
  reminders,
  offers,
  offerItems,
  products,
  konditionen,
} from "./schema";

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  customer: one(kontakte, {
    fields: [invoices.customerId],
    references: [kontakte.kundenId],
  }),
  bankAccount: one(bankAccounts, {
    fields: [invoices.bankAccountId],
    references: [bankAccounts.id],
  }),
  items: many(invoiceItems),
  creditNotes: many(creditNotes),
  deliveryNotes: many(deliveryNotes),
  reminders: many(reminders),
}));

export const invoiceItemsRelations = relations(invoiceItems, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceItems.invoiceId],
    references: [invoices.id],
  }),
}));

export const creditNotesRelations = relations(creditNotes, ({ one, many }) => ({
  invoice: one(invoices, {
    fields: [creditNotes.invoiceId],
    references: [invoices.id],
  }),
  items: many(creditNoteItems),
}));

export const creditNoteItemsRelations = relations(creditNoteItems, ({ one }) => ({
  creditNote: one(creditNotes, {
    fields: [creditNoteItems.creditNoteId],
    references: [creditNotes.id],
  }),
}));

export const kontakteRelations = relations(kontakte, ({ many }) => ({
  purchaseOrders: many(purchaseOrders),
  invoices: many(invoices),
  deliveryNotes: many(deliveryNotes),
  offers: many(offers),
}));

export const purchaseOrdersRelations = relations(purchaseOrders, ({ one, many }) => ({
  supplier: one(kontakte, {
    fields: [purchaseOrders.supplierId],
    references: [kontakte.lieferantId],
  }),
  items: many(purchaseOrderItems),
}));

export const purchaseOrderItemsRelations = relations(
  purchaseOrderItems,
  ({ one }) => ({
    purchaseOrder: one(purchaseOrders, {
      fields: [purchaseOrderItems.purchaseOrderId],
      references: [purchaseOrders.id],
    }),
  }),
);

export const deliveryNotesRelations = relations(deliveryNotes, ({ one, many }) => ({
  customer: one(kontakte, {
    fields: [deliveryNotes.customerId],
    references: [kontakte.kundenId],
  }),
  invoice: one(invoices, {
    fields: [deliveryNotes.invoiceId],
    references: [invoices.id],
  }),
  items: many(deliveryNoteItems),
}));

export const deliveryNoteItemsRelations = relations(
  deliveryNoteItems,
  ({ one }) => ({
    deliveryNote: one(deliveryNotes, {
      fields: [deliveryNoteItems.deliveryNoteId],
      references: [deliveryNotes.id],
    }),
  }),
);

export const remindersRelations = relations(reminders, ({ one }) => ({
  invoice: one(invoices, {
    fields: [reminders.invoiceId],
    references: [invoices.id],
  }),
}));

export const offersRelations = relations(offers, ({ one, many }) => ({
  customer: one(kontakte, {
    fields: [offers.customerId],
    references: [kontakte.kundenId],
  }),
  items: many(offerItems),
}));

export const offerItemsRelations = relations(offerItems, ({ one }) => ({
  offer: one(offers, {
    fields: [offerItems.offerId],
    references: [offers.id],
  }),
}));


export const konditionenRelations = relations(konditionen, ({ one }) => ({
  product: one(products, {
    fields: [konditionen.productId],
    references: [products.id],
  }),
}));
