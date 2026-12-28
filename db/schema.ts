import {
  mysqlTable,
  mysqlEnum,
  serial,
  bigint,
  varchar,
  text,
  int,
  decimal,
  boolean,
  timestamp,
  date,
  index,
  mediumtext,
  unique,
  uniqueIndex,
} from "drizzle-orm/mysql-core";

// ── Firmen-Einstellungen (Singleton, id = 1) ────────────────────────────────
export const companySettings = mysqlTable("company_settings", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  strasse: varchar("strasse", { length: 255 }).notNull(),
  plz: varchar("plz", { length: 20 }).notNull(),
  ort: varchar("ort", { length: 100 }).notNull(),
  land: varchar("land", { length: 100 }).notNull().default("Deutschland"),
  handelsregister: varchar("handelsregister", { length: 100 }),
  steuernummer: varchar("steuernummer", { length: 50 }),
  ustIdNr: varchar("ust_id_nr", { length: 50 }),
  waehrung: varchar("waehrung", { length: 10 }).notNull().default("€"),
  monatsBudget: decimal("monats_budget", { precision: 12, scale: 2 }),
  bankKonto: varchar("bank_konto", { length: 10 }).notNull().default("1200"),
  agentPseudonym: boolean("agent_pseudonym").notNull().default(true),
  email: varchar("email", { length: 320 }),
  telefon: varchar("telefon", { length: 50 }),
  webseite: varchar("webseite", { length: 255 }),
  standardZahlungsziel: int("standard_zahlungsziel").notNull().default(14),
  fussText: text("fuss_text"),
  // DATEV-Export (Buchungsstapel)
  datevBeraternummer: varchar("datev_beraternummer", { length: 20 }),
  datevMandantennummer: varchar("datev_mandantennummer", { length: 20 }),
  datevKontenrahmen: varchar("datev_kontenrahmen", { length: 10 }).notNull().default("SKR03"),
  erloeskonto19: varchar("erloeskonto_19", { length: 10 }).notNull().default("8400"),
  erloeskonto7: varchar("erloeskonto_7", { length: 10 }).notNull().default("8300"),
  erloeskonto0: varchar("erloeskonto_0", { length: 10 }).notNull().default("8120"),
  debitorStartnummer: int("debitor_startnummer").notNull().default(10000),
  kreditorStartnummer: int("kreditor_startnummer").notNull().default(70000),
  aufwandskontoDefault: varchar("aufwandskonto_default", { length: 10 }),
  // Company Control (v1.6): weitere registrierte Kennnummern
  eori: varchar("eori", { length: 30 }),
  betriebsnummer: varchar("betriebsnummer", { length: 30 }), // Agentur fuer Arbeit
  bgMitgliedsnummer: varchar("bg_mitgliedsnummer", { length: 50 }), // Berufsgenossenschaft
  ihk: varchar("ihk", { length: 60 }), // IHK/HWK-Mitgliedsnummer
  glaeubigerId: varchar("glaeubiger_id", { length: 30 }), // SEPA-Lastschrift
  // Design
  akzentfarbe: varchar("akzentfarbe", { length: 30 }).notNull().default("neutral"),
  pdfLayout: varchar("pdf_layout", { length: 30 }).notNull().default("klassisch"),
  // SupportHub-Verbindung (Support-Schluessel vom Dienstleister)
  supportSchluessel: varchar("support_schluessel", { length: 80 }),
  agentAutonomie: varchar("agent_autonomie", { length: 20 }).notNull().default("vorschlag"),
  modulKonfig: text("modul_konfig"),
  backupZuletztAm: timestamp("backup_zuletzt_am"),
  // ICS-Abo (geheime URL fuer Zahlungsziele-Kalender)
  icsToken: varchar("ics_token", { length: 48 }),
  // E-Mail-Versand (SMTP); Passwort liegt verschluesselt vor
  smtpHost: varchar("smtp_host", { length: 255 }),
  smtpPort: int("smtp_port").notNull().default(587),
  smtpUser: varchar("smtp_user", { length: 255 }),
  smtpPasswortEnc: varchar("smtp_passwort_enc", { length: 500 }),
  smtpAbsender: varchar("smtp_absender", { length: 255 }),
  signatur: text("signatur"),
  // Kanzlei-Adresse fuer das Monatspaket (v1.18.0)
  steuerberaterEmail: varchar("steuerberater_email", { length: 320 }),
  // Oeffentliche Basis-URL der Instanz (v1.20.2, PaWaWi-Modell) — fuer absolute
  // Links (ICS-Abo, kuenftige Portal-Links), auch hinter dynv6/LAN-IP
  oeffentlicheUrl: varchar("oeffentliche_url", { length: 255 }),
  // Editor/Mail-Komfort (v1.20): typografische Autokorrektur + Undo-Send-Verzoegerung
  typoKorrektur: boolean("typo_korrektur").notNull().default(true),
  undoSendeSekunden: int("undo_sende_sekunden").notNull().default(0),
  // Notfall-Loeschordner (v1.20.5, Bus #104): geloeschte Mails wandern erst hierhin
  notfallOrdnerAktiv: boolean("notfall_ordner_aktiv").notNull().default(true),
  notfallStunden: int("notfall_stunden").notNull().default(24),
  // Papierkorb-Aufbewahrung in Tagen (v1.21.7) — danach automatisch endgültig löschen
  papierkorbTage: int("papierkorb_tage").notNull().default(14),
  // Übersetzungs-Engine (v1.22.1): selbst-gehostetes LibreTranslate
  libretranslateUrl: varchar("libretranslate_url", { length: 255 }),
  // DSGVO-Blockliste für den Beleg-Import (#217): kommagetrennte Stichworte
  belegBlockliste: text("beleg_blockliste"),
  // Standard-Absenderkonto (v1.21.2, Bus #172): getrennt vom E-Rechnungs-Empfangskonto
  standardKontoId: bigint("standard_konto_id", { mode: "number", unsigned: true }),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

// ── Bankkonten ──────────────────────────────────────────────────────────────
export const bankAccounts = mysqlTable("bank_accounts", {
  id: serial("id").primaryKey(),
  bezeichnung: varchar("bezeichnung", { length: 100 }).notNull(),
  bankName: varchar("bank_name", { length: 255 }).notNull(),
  kontoinhaber: varchar("kontoinhaber", { length: 255 }).notNull(),
  iban: varchar("iban", { length: 40 }).notNull(),
  bic: varchar("bic", { length: 15 }),
  istStandard: boolean("ist_standard").notNull().default(false),
  aktiv: boolean("aktiv").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Kunden ──────────────────────────────────────────────────────────────────
export const customers = mysqlTable(
  "customers",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    synonym: varchar("synonym", { length: 12 }),
    zusatz: varchar("zusatz", { length: 255 }),
    strasse: varchar("strasse", { length: 255 }).notNull(),
    plz: varchar("plz", { length: 20 }).notNull(),
    ort: varchar("ort", { length: 100 }).notNull(),
    land: varchar("land", { length: 100 }).notNull().default("Deutschland"),
    email: varchar("email", { length: 320 }),
    telefon: varchar("telefon", { length: 50 }),
    ustIdNr: varchar("ust_id_nr", { length: 50 }),
    zahlungszielTage: int("zahlungsziel_tage"),
    debitornummer: int("debitornummer"),
    notizen: text("notizen"),
    archiviert: boolean("archiviert").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    nameIdx: index("customers_name_idx").on(t.name),
  }),
);

// ── Produkte / Leistungen ───────────────────────────────────────────────────
export const products = mysqlTable("products", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  artikelnummer: varchar("artikelnummer", { length: 50 }),
  beschreibung: text("beschreibung"),
  einheit: varchar("einheit", { length: 30 }).notNull().default("Stück"),
  preisNetto: decimal("preis_netto", { precision: 12, scale: 2 }).notNull(),
  ekPreisNetto: decimal("ek_preis_netto", { precision: 12, scale: 2 }),
  kategorie: varchar("kategorie", { length: 60 }),
  barcode: varchar("barcode", { length: 60 }),
  mindestbestand: decimal("mindestbestand", { precision: 12, scale: 2 }),
  lagerAktiv: boolean("lager_aktiv").notNull().default(false),
  ustSatz: int("ust_satz").notNull().default(19),
  aktiv: boolean("aktiv").notNull().default(true),
  // Optimistic Locking (v1.21.8): jede Änderung stempelt um — Konflikte werden sichtbar
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Sonderpreise: abweichender VK (Kunde) bzw. EK (Lieferant) je Produkt
export const konditionen = mysqlTable(
  "konditionen",
  {
    id: serial("id").primaryKey(),
    typ: mysqlEnum("typ", ["kunde", "lieferant"]).notNull(),
    partnerId: bigint("partner_id", { mode: "number", unsigned: true }).notNull(),
    productId: bigint("product_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    preisNetto: decimal("preis_netto", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("konditionen_eindeutig").on(t.typ, t.partnerId, t.productId)],
);

// ── Nummernkreise (GoBD: lückenlos, nur hochzählen) ────────────────────────
// typ: "invoice" | "credit_note" | "delivery_note" | "purchase_order"
export const numberSequences = mysqlTable(
  "number_sequences",
  {
    id: serial("id").primaryKey(),
    typ: varchar("typ", { length: 30 }).notNull(),
    jahr: int("jahr").notNull(),
    letzteNummer: int("letzte_nummer").notNull().default(0),
  },
  (t) => ({
    uniqTypJahr: unique("uniq_typ_jahr").on(t.typ, t.jahr),
  }),
);

// ── Rechnungen ──────────────────────────────────────────────────────────────
export const invoices = mysqlTable(
  "invoices",
  {
    id: serial("id").primaryKey(),
    // Nummer wird erst bei Finalisierung vergeben (Entwürfe haben keine)
    nummer: varchar("nummer", { length: 20 }).unique(),
    status: mysqlEnum("status", ["entwurf", "proforma", "finalisiert", "storniert"])
      .notNull()
      .default("entwurf"),
    customerId: bigint("customer_id", { mode: "number", unsigned: true }).notNull(),
    rechnungsdatum: date("rechnungsdatum", { mode: "string" }).notNull(),
    faelligkeitsdatum: date("faelligkeitsdatum", { mode: "string" }).notNull(),
    leistungsdatum: varchar("leistungsdatum", { length: 120 }),
    bankAccountId: bigint("bank_account_id", { mode: "number", unsigned: true }),
    // Kunden-Snapshot (wird beim Anlegen aus dem Kunden kopiert, danach editierbar)
    kundeName: varchar("kunde_name", { length: 255 }).notNull(),
    kundeZusatz: varchar("kunde_zusatz", { length: 255 }),
    kundeStrasse: varchar("kunde_strasse", { length: 255 }).notNull(),
    kundePlz: varchar("kunde_plz", { length: 20 }).notNull(),
    kundeOrt: varchar("kunde_ort", { length: 100 }).notNull(),
    kundeLand: varchar("kunde_land", { length: 100 }).notNull().default("Deutschland"),
    // Firmen- und Bank-Snapshot bei Finalisierung (JSON)
    firmenSnapshot: text("firmen_snapshot"),
    bankSnapshot: text("bank_snapshot"),
    // Summen (serverseitig berechnet)
    netto: decimal("netto", { precision: 12, scale: 2 }).notNull().default("0"),
    ust: decimal("ust", { precision: 12, scale: 2 }).notNull().default("0"),
    brutto: decimal("brutto", { precision: 12, scale: 2 }).notNull().default("0"),
    hauptrabattArt: varchar("hauptrabatt_art", { length: 10 }),
    hauptrabattWert: decimal("hauptrabatt_wert", { precision: 12, scale: 2 }),
    rabattAddieren: boolean("rabatt_addieren").notNull().default(false),
    bezahltBetrag: decimal("bezahlt_betrag", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    // Proforma/Vorschuss (v1.21.0, Bus #123): typ unterscheidet echte Rechnung vs.
    // Proforma (ohne Nummer); abschlagBetrag = geleistete Vorkasse vor Umwandlung
    typ: varchar("typ", { length: 20 }).notNull().default("rechnung"),
    abschlagBetrag: decimal("abschlag_betrag", { precision: 12, scale: 2 }).notNull().default("0"),
    bezahltAm: date("bezahlt_am", { mode: "string" }),
    bereitsBezahlt: boolean("bereits_bezahlt").notNull().default(false),
    pdfNotiz: text("pdf_notiz"),
    bemerkung: text("bemerkung"),
    archiviert: boolean("archiviert").notNull().default(false),
    finalizedAt: timestamp("finalized_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),

    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (t) => ({
    statusIdx: index("invoices_status_idx").on(t.status),
    datumIdx: index("invoices_datum_idx").on(t.rechnungsdatum),
  }),
);

export const invoiceItems = mysqlTable(
  "invoice_items",
  {
    id: serial("id").primaryKey(),
    invoiceId: bigint("invoice_id", { mode: "number", unsigned: true }).notNull(),
    position: int("position").notNull(),
    bezeichnung: varchar("bezeichnung", { length: 500 }).notNull(),
    beschreibung: text("beschreibung"),
    menge: decimal("menge", { precision: 10, scale: 3 }).notNull().default("1"),
    einheit: varchar("einheit", { length: 30 }).notNull().default("Stück"),
    einzelpreis: decimal("einzelpreis", { precision: 12, scale: 2 }).notNull(),
    ustSatz: int("ust_satz").notNull().default(19),
    rabattArt: varchar("rabatt_art", { length: 10 }),
    rabattWert: decimal("rabatt_wert", { precision: 12, scale: 2 }),
  },
  (t) => ({
    invoiceIdx: index("invoice_items_invoice_idx").on(t.invoiceId),
  }),
);

// ── Gutschriften (Storno) ───────────────────────────────────────────────────
export const creditNotes = mysqlTable(
  "credit_notes",
  {
    id: serial("id").primaryKey(),
    nummer: varchar("nummer", { length: 20 }).unique(),
    status: mysqlEnum("status", ["entwurf", "finalisiert"])
      .notNull()
      .default("entwurf"),
    invoiceId: bigint("invoice_id", { mode: "number", unsigned: true }).notNull(),
    datum: date("datum", { mode: "string" }).notNull(),
    grund: text("grund"),
    bankAccountId: bigint("bank_account_id", { mode: "number", unsigned: true }),
    // Kunden-Snapshot
    kundeName: varchar("kunde_name", { length: 255 }).notNull(),
    kundeZusatz: varchar("kunde_zusatz", { length: 255 }),
    kundeStrasse: varchar("kunde_strasse", { length: 255 }).notNull(),
    kundePlz: varchar("kunde_plz", { length: 20 }).notNull(),
    kundeOrt: varchar("kunde_ort", { length: 100 }).notNull(),
    kundeLand: varchar("kunde_land", { length: 100 }).notNull().default("Deutschland"),
    firmenSnapshot: text("firmen_snapshot"),
    netto: decimal("netto", { precision: 12, scale: 2 }).notNull().default("0"),
    ust: decimal("ust", { precision: 12, scale: 2 }).notNull().default("0"),
    brutto: decimal("brutto", { precision: 12, scale: 2 }).notNull().default("0"),
    finalizedAt: timestamp("finalized_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (t) => ({
    invoiceIdx: index("credit_notes_invoice_idx").on(t.invoiceId),
  }),
);

export const creditNoteItems = mysqlTable(
  "credit_note_items",
  {
    id: serial("id").primaryKey(),
    creditNoteId: bigint("credit_note_id", { mode: "number", unsigned: true }).notNull(),
    position: int("position").notNull(),
    bezeichnung: varchar("bezeichnung", { length: 500 }).notNull(),
    beschreibung: text("beschreibung"),
    menge: decimal("menge", { precision: 10, scale: 3 }).notNull().default("1"),
    einheit: varchar("einheit", { length: 30 }).notNull().default("Stück"),
    einzelpreis: decimal("einzelpreis", { precision: 12, scale: 2 }).notNull(),
    ustSatz: int("ust_satz").notNull().default(19),
  },
  (t) => ({
    creditIdx: index("credit_note_items_credit_idx").on(t.creditNoteId),
  }),
);

// ── Types ───────────────────────────────────────────────────────────────────
export type CompanySettings = typeof companySettings.$inferSelect;
export type BankAccount = typeof bankAccounts.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type CreditNote = typeof creditNotes.$inferSelect;
export type CreditNoteItem = typeof creditNoteItems.$inferSelect;

// ── Lieferanten ─────────────────────────────────────────────────────────────
export const suppliers = mysqlTable(
  "suppliers",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    synonym: varchar("synonym", { length: 12 }),
    zusatz: varchar("zusatz", { length: 255 }),
    strasse: varchar("strasse", { length: 255 }).notNull(),
    plz: varchar("plz", { length: 20 }).notNull(),
    ort: varchar("ort", { length: 100 }).notNull(),
    land: varchar("land", { length: 100 }).notNull().default("Deutschland"),
    email: varchar("email", { length: 320 }),
    telefon: varchar("telefon", { length: 50 }),
    ustIdNr: varchar("ust_id_nr", { length: 50 }),
    notizen: text("notizen"),
    archiviert: boolean("archiviert").notNull().default(false),
    // Regelwerk (v1.6): Standard-Kategorie -> Konto/USt-Vorschlag im Post Manager
    kategorieId: bigint("kategorie_id", { mode: "number", unsigned: true }).references(
      () => kategorien.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    nameIdx: index("suppliers_name_idx").on(t.name),
  }),
);

// ── Bestellungen (Einkauf) ──────────────────────────────────────────────────
export const purchaseOrders = mysqlTable(
  "purchase_orders",
  {
    id: serial("id").primaryKey(),
    nummer: varchar("nummer", { length: 20 }).unique(),
    status: mysqlEnum("status", [
      "entwurf",
      "bestellt",
      "teilgeliefert",
      "geliefert",
      "storniert",
    ])
      .notNull()
      .default("entwurf"),
    supplierId: bigint("supplier_id", { mode: "number", unsigned: true }).notNull(),
    bestelldatum: date("bestelldatum", { mode: "string" }).notNull(),
    lieferdatum: date("lieferdatum", { mode: "string" }),
    // Lieferanten-Snapshot
    lieferantName: varchar("lieferant_name", { length: 255 }).notNull(),
    lieferantZusatz: varchar("lieferant_zusatz", { length: 255 }),
    lieferantStrasse: varchar("lieferant_strasse", { length: 255 }).notNull(),
    lieferantPlz: varchar("lieferant_plz", { length: 20 }).notNull(),
    lieferantOrt: varchar("lieferant_ort", { length: 100 }).notNull(),
    lieferantLand: varchar("lieferant_land", { length: 100 })
      .notNull()
      .default("Deutschland"),
    firmenSnapshot: text("firmen_snapshot"),
    pdfNotiz: text("pdf_notiz"),
    bemerkung: text("bemerkung"),
    netto: decimal("netto", { precision: 12, scale: 2 }).notNull().default("0"),
    ust: decimal("ust", { precision: 12, scale: 2 }).notNull().default("0"),
    brutto: decimal("brutto", { precision: 12, scale: 2 }).notNull().default("0"),
    bestelltAt: timestamp("bestellt_at"),
    geliefertAm: date("geliefert_am", { mode: "string" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),

    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (t) => ({
    statusIdx: index("po_status_idx").on(t.status),
    supplierIdx: index("po_supplier_idx").on(t.supplierId),
  }),
);

export const purchaseOrderItems = mysqlTable(
  "purchase_order_items",
  {
    id: serial("id").primaryKey(),
    purchaseOrderId: bigint("purchase_order_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    position: int("position").notNull(),
    bezeichnung: varchar("bezeichnung", { length: 500 }).notNull(),
    beschreibung: text("beschreibung"),
    menge: decimal("menge", { precision: 10, scale: 3 }).notNull().default("1"),
    einheit: varchar("einheit", { length: 30 }).notNull().default("Stück"),
    einzelpreis: decimal("einzelpreis", { precision: 12, scale: 2 }).notNull(),
    ustSatz: int("ust_satz").notNull().default(19),
  },
  (t) => ({
    poIdx: index("po_items_po_idx").on(t.purchaseOrderId),
  }),
);

// ── Lieferscheine (Verkauf, ohne Preise) ────────────────────────────────────
export const deliveryNotes = mysqlTable(
  "delivery_notes",
  {
    id: serial("id").primaryKey(),
    nummer: varchar("nummer", { length: 20 }).unique(),
    status: mysqlEnum("status", ["entwurf", "finalisiert", "storniert"])
      .notNull()
      .default("entwurf"),
    customerId: bigint("customer_id", { mode: "number", unsigned: true }).notNull(),
    invoiceId: bigint("invoice_id", { mode: "number", unsigned: true }),
    datum: date("datum", { mode: "string" }).notNull(),
    // Kunden-Snapshot
    kundeName: varchar("kunde_name", { length: 255 }).notNull(),
    kundeZusatz: varchar("kunde_zusatz", { length: 255 }),
    kundeStrasse: varchar("kunde_strasse", { length: 255 }).notNull(),
    kundePlz: varchar("kunde_plz", { length: 20 }).notNull(),
    kundeOrt: varchar("kunde_ort", { length: 100 }).notNull(),
    kundeLand: varchar("kunde_land", { length: 100 }).notNull().default("Deutschland"),
    firmenSnapshot: text("firmen_snapshot"),
    pdfNotiz: text("pdf_notiz"),
    bemerkung: text("bemerkung"),
    finalizedAt: timestamp("finalized_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (t) => ({
    customerIdx: index("dn_customer_idx").on(t.customerId),
    invoiceIdx: index("dn_invoice_idx").on(t.invoiceId),
  }),
);

export const deliveryNoteItems = mysqlTable(
  "delivery_note_items",
  {
    id: serial("id").primaryKey(),
    deliveryNoteId: bigint("delivery_note_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    position: int("position").notNull(),
    bezeichnung: varchar("bezeichnung", { length: 500 }).notNull(),
    beschreibung: text("beschreibung"),
    menge: decimal("menge", { precision: 10, scale: 3 }).notNull().default("1"),
    einheit: varchar("einheit", { length: 30 }).notNull().default("Stück"),
  },
  (t) => ({
    dnIdx: index("dn_items_dn_idx").on(t.deliveryNoteId),
  }),
);

export type Supplier = typeof suppliers.$inferSelect;
export type PurchaseOrder = typeof purchaseOrders.$inferSelect;
export type PurchaseOrderItem = typeof purchaseOrderItems.$inferSelect;
export type DeliveryNote = typeof deliveryNotes.$inferSelect;
export type DeliveryNoteItem = typeof deliveryNoteItems.$inferSelect;

export const users = mysqlTable("users", {
  id: serial("id").primaryKey(),
  unionId: varchar("unionId", { length: 255 }).notNull().unique(),
  username: varchar("username", { length: 100 }).unique(),
  passwordHash: varchar("passwordHash", { length: 255 }),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 320 }),
  avatar: text("avatar"),
  role: mysqlEnum("role", ["user", "admin", "kanzlei", "steuerberater"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  lastSignInAt: timestamp("lastSignInAt").defaultNow().notNull(),
  mailKontoIds: text("mail_konto_ids"), // JSON: [1,2,…] — null = alle Konten sichtbar
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ── Mahnwesen (Zahlungserinnerungen/Mahnungen zu Rechnungen) ────────────────
export const reminders = mysqlTable(
  "reminders",
  {
    id: serial("id").primaryKey(),
    invoiceId: bigint("invoice_id", { mode: "number", unsigned: true }).notNull(),
    stufe: int("stufe").notNull(), // 1 = Zahlungserinnerung, 2 = 1. Mahnung, 3 = 2. Mahnung
    datum: date("datum", { mode: "string" }).notNull(),
    zahlungsfrist: date("zahlungsfrist", { mode: "string" }).notNull(),
    offenBetrag: decimal("offen_betrag", { precision: 12, scale: 2 }).notNull(),
    bemerkung: text("bemerkung"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => ({
    reIdx: index("reminders_invoice_idx").on(t.invoiceId),
  }),
);

// ── Angebote ────────────────────────────────────────────────────────────────
export const offers = mysqlTable(
  "offers",
  {
    id: serial("id").primaryKey(),
    nummer: varchar("nummer", { length: 20 }).unique(),
    status: mysqlEnum("status", [
      "entwurf",
      "offen",
      "bestaetigt",
      "abgelehnt",
      "umgewandelt",
      "storniert",
    ])
      .notNull()
      .default("entwurf"),
    customerId: bigint("customer_id", { mode: "number", unsigned: true }).notNull(),
    datum: date("datum", { mode: "string" }).notNull(),
    gueltigBis: date("gueltig_bis", { mode: "string" }),
    kundeName: varchar("kunde_name", { length: 255 }).notNull(),
    kundeZusatz: varchar("kunde_zusatz", { length: 255 }),
    kundeStrasse: varchar("kunde_strasse", { length: 255 }).notNull(),
    kundePlz: varchar("kunde_plz", { length: 20 }).notNull(),
    kundeOrt: varchar("kunde_ort", { length: 100 }).notNull(),
    kundeLand: varchar("kunde_land", { length: 100 }).notNull().default("Deutschland"),
    firmenSnapshot: text("firmen_snapshot"),
    netto: decimal("netto", { precision: 12, scale: 2 }).notNull().default("0"),
    ust: decimal("ust", { precision: 12, scale: 2 }).notNull().default("0"),
    brutto: decimal("brutto", { precision: 12, scale: 2 }).notNull().default("0"),
    pdfNotiz: text("pdf_notiz"),
    bemerkung: text("bemerkung"),
    convertedInvoiceId: bigint("converted_invoice_id", { mode: "number", unsigned: true }),
    finalizedAt: timestamp("finalized_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (t) => ({
    statusIdx: index("offers_status_idx").on(t.status),
  }),
);

export const offerItems = mysqlTable(
  "offer_items",
  {
    id: serial("id").primaryKey(),
    offerId: bigint("offer_id", { mode: "number", unsigned: true }).notNull(),
    position: int("position").notNull(),
    bezeichnung: varchar("bezeichnung", { length: 255 }).notNull(),
    beschreibung: text("beschreibung"),
    menge: decimal("menge", { precision: 12, scale: 3 }).notNull(),
    einheit: varchar("einheit", { length: 30 }).notNull().default("Stück"),
    einzelpreis: decimal("einzelpreis", { precision: 12, scale: 2 }).notNull(),
    ustSatz: int("ust_satz").notNull().default(19),
  },
  (t) => ({
    angebotIdx: index("offer_items_offer_idx").on(t.offerId),
  }),
);

export type Reminder = typeof reminders.$inferSelect;
export type Offer = typeof offers.$inferSelect;
export type OfferItem = typeof offerItems.$inferSelect;

// Versandprotokoll fuer E-Mails (Nachvollziehbarkeit)
export const mailLog = mysqlTable("mail_log", {
  id: serial("id").primaryKey(),
  belegArt: varchar("beleg_art", { length: 30 }).notNull(),
  belegId: bigint("beleg_id", { mode: "number", unsigned: true }).notNull(),
  empfaenger: varchar("empfaenger", { length: 320 }).notNull(),
  betreff: varchar("betreff", { length: 500 }).notNull(),
  erfolg: boolean("erfolg").notNull(),
  fehler: text("fehler"),
  gesendetAm: timestamp("gesendet_am").notNull().defaultNow(),
});

// Eingangsrechnungen (empfangene E-Rechnungen)
export const incomingInvoices = mysqlTable(
  "incoming_invoices",
  {
    id: serial("id").primaryKey(),
    lieferantName: varchar("lieferant_name", { length: 255 }).notNull(),
    lieferantKennung: varchar("lieferant_kennung", { length: 255 }),
    nummer: varchar("nummer", { length: 100 }).notNull(),
    rechnungsdatum: date("rechnungsdatum", { mode: "string" }).notNull(),
    faelligkeitsdatum: date("faelligkeitsdatum", { mode: "string" }),
    netto: decimal("netto", { precision: 12, scale: 2 }).notNull(),
    ust: decimal("ust", { precision: 12, scale: 2 }).notNull(),
    brutto: decimal("brutto", { precision: 12, scale: 2 }).notNull(),
    waehrung: varchar("waehrung", { length: 10 }).notNull().default("EUR"),
    typ: varchar("typ", { length: 20 }).notNull().default("rechnung"), // rechnung / gutschrift (v1.19)
    betragBank: decimal("betrag_bank", { precision: 12, scale: 2 }), // EUR-Ist bei Fremdwährung (v1.19)
    bezahltAm: date("bezahlt_am", { mode: "string" }),
    // Teilzahlung (v1.21.4): Summe der zugebuchten Zahlungen; bezahltAm gilt nur,
    // wenn bezahltBetrag >= brutto (Bus #177)
    bezahltBetrag: decimal("bezahlt_betrag", { precision: 12, scale: 2 }).notNull().default("0"),
    positionenJson: text("positionen_json"),
    originalXml: text("original_xml"),
    bemerkung: text("bemerkung"),
    // Kontierung (v1.2): Aufwandskonto + Gegenkonto fuer den DATEV-Export
    konto: varchar("konto", { length: 10 }),
    gegenkonto: varchar("gegenkonto", { length: 10 }),
    kategorieId: bigint("kategorie_id", { mode: "number", unsigned: true }),
    belegBase64: text("beleg_base64"), // Beleg-Datei (PDF/JPG) als base64 — GoBD-Archiv in der DB
    belegMime: varchar("beleg_mime", { length: 60 }),
    // Persistenter OCR-Text (v1.20.2, PaWaWi-Modell dokument.text): einmal extrahiert,
    // dauerhaft suchbar — kein Re-OCR pro Anfrage
    ocrText: text("ocr_text"),
    // Beleg-Freigabe light (v1.19): neu → geprueft → freigegeben
    freigabe: varchar("freigabe", { length: 20 }).notNull().default("neu"),
    freigegebenAm: timestamp("freigegeben_am"),
    freigegebenVon: varchar("freigegeben_von", { length: 100 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("incoming_eindeutig").on(t.lieferantName, t.nummer)],
);

// ── Klaerungen am Beleg (Kanzlei-Arbeitsplatz, v1.19): Rückfrage der Kanzlei,
// Antwort des Mandanten, Status offen → beantwortet → geklaert ─────────────
export const belegKlaerungen = mysqlTable("beleg_klaerungen", {
  id: serial("id").primaryKey(),
  incomingInvoiceId: bigint("incoming_invoice_id", { mode: "number", unsigned: true }).notNull(),
  frage: text("frage").notNull(),
  antwort: text("antwort"),
  status: varchar("status", { length: 20 }).notNull().default("offen"), // offen / beantwortet / geklaert
  frageVon: varchar("frage_von", { length: 100 }).notNull(), // Benutzername der Kanzlei
  antwortVon: varchar("antwort_von", { length: 100 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

// ── Kundendokumente (#250): Dokumentenarchiv pro Kunde (Akte) — Labor, Bescheide,
// Verträge etc. als eigene Datensätze mit Kategorie, base64 (MEDIUMTEXT) ──────
export const kundeDokumente = mysqlTable("kunde_dokumente", {
  id: serial("id").primaryKey(),
  customerId: bigint("customer_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => kontakte.kundenId, { onDelete: "cascade" }),
  dateiname: varchar("dateiname", { length: 255 }).notNull(),
  base64: mediumtext("base64").notNull(),
  mime: varchar("mime", { length: 60 }).notNull(),
  kategorie: varchar("kategorie", { length: 60 }).notNull().default("sonstiges"),
  bemerkung: text("bemerkung"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Kanzlei-Zugriffsprotokoll (GoBD): jeder lesender Zugriff der Rolle kanzlei ─
export const kanzleiLog = mysqlTable("kanzlei_log", {
  id: serial("id").primaryKey(),
  userId: bigint("user_id", { mode: "number", unsigned: true }),
  benutzername: varchar("benutzername", { length: 100 }),
  pfad: varchar("pfad", { length: 255 }).notNull(), // tRPC-Prozedur (z. B. invoices.get)
  erstelltAm: timestamp("erstellt_am").notNull().defaultNow(),
});

// Lagerbewegungen: Bestand = Summe aller Bewegungen je Produkt (auditfest)
export const lagerBewegungen = mysqlTable("lager_bewegungen", {
  id: serial("id").primaryKey(),
  productId: bigint("product_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  typ: mysqlEnum("typ", ["zugang", "abgang", "korrektur", "inventur"]).notNull(),
  menge: decimal("menge", { precision: 12, scale: 2 }).notNull(), // vorzeichenbehaftet
  datum: date("datum", { mode: "string" }).notNull(),
  bemerkung: varchar("bemerkung", { length: 500 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Serien-Rechnungen: wiederkehrende Belege (Vorlage, kein GoBD-Beleg)
export const invoiceSeries = mysqlTable("invoice_series", {
  id: serial("id").primaryKey(),
  customerId: bigint("customer_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => kontakte.kundenId, { onDelete: "cascade" }),
  titel: varchar("titel", { length: 255 }).notNull(),
  intervallTage: int("intervall_tage").notNull().default(30),
  naechsteFaellig: date("naechste_faellig", { mode: "string" }).notNull(),
  itemsJson: text("items_json").notNull(),
  bemerkung: text("bemerkung"),
  aktiv: boolean("aktiv").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Support-Meldungen: In-App-Reports (Frage/Problem/Idee/Fehler), lokal protokolliert
export const supportMeldungen = mysqlTable("support_meldungen", {
  id: serial("id").primaryKey(),
  typ: mysqlEnum("typ", ["frage", "problem", "idee", "fehler"]).notNull(),
  betreff: varchar("betreff", { length: 200 }).notNull(),
  nachricht: text("nachricht").notNull(),
  kontext: text("kontext"),
  benutzer: varchar("benutzer", { length: 255 }).notNull(),
  instanz: varchar("instanz", { length: 255 }).notNull(),
  version: varchar("version", { length: 20 }).notNull(),
  status: mysqlEnum("status", ["gesendet", "fehlgeschlagen"]).notNull(),
  fehler: varchar("fehler", { length: 500 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Agent-API (Kimi Claw): Tokens, Aufgabenliste, Aktions-Log ─────────────
export const agentTokens = mysqlTable("agent_tokens", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  aktiv: boolean("aktiv").notNull().default(true),
  // Granulare Autonomie (v1.17.0): JSON-Array erlaubter Empfaenger (Adressen oder @domains)
  // fuer Direktversand auch in Stufe "vorschlag". null = keine Freigaben.
  freigabeEmpfaenger: text("freigabe_empfaenger"),
  // v1.24.0 (#268): null = Instanz-Standard; true/false = Token-spezifisch
  pseudonymisierung: boolean("pseudonymisierung"),
  // Zusätzliche Vollautomatik pro Token; globale Vollautomatik bleibt Fallback
  vollautomatik: boolean("vollautomatik").notNull().default(false),
  letzteNutzung: timestamp("letzte_nutzung"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const agentAufgaben = mysqlTable("agent_aufgaben", {
  id: serial("id").primaryKey(),
  text: varchar("text", { length: 500 }).notNull(),
  erledigt: boolean("erledigt").notNull().default(false),
  erledigtAm: timestamp("erledigt_am"),
  // Wiedervorlage-Felder (v1.17.0)
  faelligAm: date("faellig_am", { mode: "string" }),
  prioritaet: varchar("prioritaet", { length: 10 }).notNull().default("normal"), // niedrig/normal/hoch
  referenzJson: text("referenz_json"), // {art: "mail"|"rechnung"|"beleg", id: number}
  quelle: varchar("quelle", { length: 20 }).notNull().default("mensch"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Idempotenz-Keys: Retry nach Timeout liefert die gespeicherte Antwort (v1.17.0)
export const agentIdempotenz = mysqlTable("agent_idempotenz", {
  id: serial("id").primaryKey(),
  schluessel: varchar("schluessel", { length: 128 }).notNull(),
  endpunkt: varchar("endpunkt", { length: 255 }).notNull(),
  status: int("status").notNull(),
  antwortJson: text("antwort_json"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Webhooks: Ereignis → URL (v1.17.0). Feuert mail.neu + bankbuchung.neu.
export const webhooks = mysqlTable("webhooks", {
  id: serial("id").primaryKey(),
  ereignis: varchar("ereignis", { length: 40 }).notNull(), // mail.neu / bankbuchung.neu
  url: varchar("url", { length: 1000 }).notNull(),
  aktiv: boolean("aktiv").notNull().default(true),
  fehler: int("fehler").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const agentLog = mysqlTable("agent_log", {
  id: serial("id").primaryKey(),
  aktion: varchar("aktion", { length: 100 }).notNull(),
  details: text("details"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Bank-Regeln: Auto-Kategorisierung (Muster auf name/zweck) ──────────────
export const bankRegeln = mysqlTable("bank_regeln", {
  id: serial("id").primaryKey(),
  kategorieId: bigint("kategorie_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => kategorien.id, { onDelete: "cascade" }),
  pattern: varchar("pattern", { length: 500 }).notNull(),
  feld: mysqlEnum("feld", ["name", "zweck"]).notNull().default("name"),
  prio: int("prio").notNull().default(10),
  aktiv: boolean("aktiv").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Posteingang (Post Manager): eingescannte Belege & Dokumente ─────────────
// Der Beleg (base64 in MEDIUMTEXT) liegt unveraenderbar in der DB — die
// naechtliche mysqldump-Sicherung deckt ihn damit automatisch mit ab (GoBD).
export const postEingang = mysqlTable("post_eingang", {
  id: serial("id").primaryKey(),
  typ: mysqlEnum("typ", ["rechnung", "lieferschein", "gutschrift", "sonstiges"]).notNull().default("rechnung"),
  status: mysqlEnum("status", ["neu", "gebucht", "abgelegt"]).notNull().default("neu"),
  originalname: varchar("originalname", { length: 255 }).notNull(),
  mime: varchar("mime", { length: 100 }).notNull(),
  groesse: int("groesse").notNull(),
  dateiInhalt: mediumtext("datei_inhalt").notNull(), // base64
  absenderLieferantId: bigint("absender_lieferant_id", { mode: "number", unsigned: true }).references(
    () => suppliers.id,
    { onDelete: "set null" },
  ),
  absenderFreitext: varchar("absender_freitext", { length: 255 }),
  stichwort: varchar("stichwort", { length: 255 }),
  rechnungsnummer: varchar("rechnungsnummer", { length: 100 }),
  betrag: decimal("betrag", { precision: 12, scale: 2 }),
  ustSatz: int("ust_satz").notNull().default(19),
  rechnungsdatum: date("rechnungsdatum", { mode: "string" }),
  faelligAm: date("faellig_am", { mode: "string" }),
  wiedervorlageAm: date("wiedervorlage_am", { mode: "string" }),
  konto: varchar("konto", { length: 10 }),
  gegenkonto: varchar("gegenkonto", { length: 10 }),
  kategorieId: bigint("kategorie_id", { mode: "number", unsigned: true }).references(
    () => kategorien.id,
    { onDelete: "set null" },
  ),
  quelle: varchar("quelle", { length: 120 }).notNull().default("upload"),
  notizen: text("notizen"),
  incomingInvoiceId: bigint("incoming_invoice_id", { mode: "number", unsigned: true }).references(
    () => incomingInvoices.id,
    { onDelete: "set null" },
  ),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

// ── E-Mail-Konten: mehrere Postfaecher fuer den E-Mail-Eingang (IMAP) ───────
export const emailKonten = mysqlTable("email_konten", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  host: varchar("host", { length: 255 }).notNull(),
  port: int("port").notNull().default(993),
  tls: boolean("tls").notNull().default(true),
  benutzer: varchar("benutzer", { length: 255 }).notNull(),
  passwortEnc: varchar("passwort_enc", { length: 500 }).notNull(),
  ordner: varchar("ordner", { length: 100 }).notNull().default("INBOX"),
  ordnerListe: text("ordner_liste"), // JSON: entdeckte Fächer (auto beim ersten Sync)
  uidvaliditaet: text("uidvaliditaet"), // JSON {ordner: uidValidity} — bei Server-Wechsel Cache-Invalidierung (v1.20.4)
  smtpHost: varchar("smtp_host", { length: 255 }),
  smtpPort: int("smtp_port"),
  smtpBenutzer: varchar("smtp_benutzer", { length: 255 }),
  smtpPasswortEnc: varchar("smtp_passwort_enc", { length: 500 }),
  smtpAbsender: varchar("smtp_absender", { length: 255 }),
  route: mysqlEnum("route", ["rechnung", "sonstiges"]).notNull().default("rechnung"),
  intervallMinuten: int("intervall_minuten").notNull().default(10),
  aktiv: boolean("aktiv").notNull().default(true),
  letzterAbruf: timestamp("letzter_abruf"),
  letzterFehler: varchar("letzter_fehler", { length: 500 }),
  // Pro-Konto-Signaturen (v1.20): schlagen die globale Signatur
  signaturNeu: text("signatur_neu"),
  signaturAntwort: text("signatur_antwort"),
  // Signatur-Steuerung (v1.22.0): pro Konto an/aus + Platzierung unten/über Zitat
  signaturAktiv: boolean("signatur_aktiv").notNull().default(true),
  signaturPosition: varchar("signatur_position", { length: 10 }).notNull().default("unten"),
  // Abwesenheitsnotiz (v1.20): serverseitig, Frequenz-Limit 1×/4 Tage je Absender
  abwesenheitAktiv: boolean("abwesenheit_aktiv").notNull().default(false),
  abwesenheitVon: varchar("abwesenheit_von", { length: 10 }),
  abwesenheitBis: varchar("abwesenheit_bis", { length: 10 }),
  abwesenheitText: text("abwesenheit_text"),
  abwesenheitNurKontakte: boolean("abwesenheit_nur_kontakte").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Textbausteine (v1.20): Kuerzel + TAB im Editor expandiert ───────────────
export const mailBausteine = mysqlTable("mail_bausteine", {
  id: serial("id").primaryKey(),
  kuerzel: varchar("kuerzel", { length: 40 }).notNull().unique(),
  titel: varchar("titel", { length: 120 }).notNull(),
  inhalt: text("inhalt").notNull(), // HTML
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Auto-Reply-Log (v1.20): Frequenz-Limit der Abwesenheitsnotiz ────────────
export const mailAutoreplyLog = mysqlTable("mail_autoreply_log", {
  id: serial("id").primaryKey(),
  kontoId: bigint("konto_id", { mode: "number", unsigned: true }).notNull(),
  absender: varchar("absender", { length: 320 }).notNull(),
  gesendetAm: timestamp("gesendet_am").notNull().defaultNow(),
});

// ── Mail-Postfach: empfangene Mails (IMAP-Abruf legt sie hier ab) ──────────
export const mailMails = mysqlTable("mail_mails", {
  id: serial("id").primaryKey(),
  kontoId: bigint("konto_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => emailKonten.id, { onDelete: "cascade" }),
  ordner: varchar("ordner", { length: 100 }).notNull().default("INBOX"),
  uid: bigint("uid", { mode: "number", unsigned: true }).notNull(),
  messageId: varchar("message_id", { length: 255 }),
  betreff: varchar("betreff", { length: 500 }),
  absenderName: varchar("absender_name", { length: 255 }),
  absenderAdresse: varchar("absender_adresse", { length: 320 }),
  empfaenger: text("empfaenger"),
  datum: timestamp("datum"),
  textPlain: text("text_plain"),
  textHtml: text("text_html"),
  anhaenge: text("anhaenge"), // JSON: [{name, mime, groesse, postEingangId?}]
  gelesen: boolean("gelesen").notNull().default(false),
  markiert: boolean("markiert").notNull().default(false),
  // Papierkorb (v1.21.7): weiches Löschen — gesetzt = im Papierkorb, NULL = aktiv
  geloeschtAm: timestamp("geloescht_am"),
  // Übersetzung (v1.22.1): gecachte deutsche Übersetzung des Mailtexts
  uebersetzungDeutsch: text("uebersetzung_deutsch"),
  uebersetzungAm: timestamp("uebersetzung_am"),
  // #213: Fehler der IMAP-Gesendet-Ablage (sichtbar in der Mail-Ansicht, nie still)
  ablageFehler: text("ablage_fehler"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
},
  (t) => [
    uniqueIndex("mail_eindeutig").on(t.kontoId, t.ordner, t.uid),
    index("mail_datum_idx").on(t.datum),
  ],
);

// ── Mail-Regeln: Auto-Routing eingehender Mails (Absender/Betreff-Muster) ──
export const mailRegeln = mysqlTable("mail_regeln", {
  id: serial("id").primaryKey(),
  pattern: varchar("pattern", { length: 500 }).notNull(),
  feld: mysqlEnum("feld", ["absender", "betreff"]).notNull().default("absender"),
  postTyp: mysqlEnum("post_typ", ["rechnung", "sonstiges"]).notNull().default("rechnung"),
  kategorieId: bigint("kategorie_id", { mode: "number", unsigned: true }),
  prio: int("prio").notNull().default(10),
  aktiv: boolean("aktiv").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Mail-Entwürfe (beim Verfassen speichern) ───────────────────────────────
export const mailEntwuerfe = mysqlTable("mail_entwuerfe", {
  id: serial("id").primaryKey(),
  empfaenger: varchar("empfaenger", { length: 500 }),
  cc: varchar("cc", { length: 500 }),
  bcc: varchar("bcc", { length: 500 }),
  kontoId: bigint("konto_id", { mode: "number", unsigned: true }),
  betreff: varchar("betreff", { length: 500 }),
  text: text("text"),
  // Anhaenge als JSON [{dateiname, base64, mime}] + Antwort-Verknuepfung (v1.17.0)
  anhaenge: text("anhaenge"),
  inReplyTo: varchar("in_reply_to", { length: 500 }),
  referenzen: varchar("referenzen", { length: 1000 }),
  quelle: varchar("quelle", { length: 20 }).notNull().default("mensch"), // mensch / agent
  // Ausgang-Zwischenpforte (v1.18.0): entwurf = in der Entwuerfe-Liste,
  // ausgang = Versand laeuft/fehlgeschlagen (gegen Doppelklick + Verlust)
  status: varchar("status", { length: 20 }).notNull().default("entwurf"),
  versandVersuchAm: timestamp("versand_versuch_am"),
  versandFehler: text("versand_fehler"),
  // Geplante Zustellung (v1.20): Undo-Send (Sekunden) + Senden-Später (Datum/Zeit)
  geplantesSendenAm: timestamp("geplantes_senden_am"),
  versandVersuche: int("versand_versuche").notNull().default(0), // Retry-Zaehler (v1.20.4)
  // Papierkorb (v1.21.7): weiches Löschen auch für Entwürfe
  geloeschtAm: timestamp("geloescht_am"),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Kontaktstamm (v1.23.0): gemeinsame Kartei für Kontakte/Kunden/Lieferanten ─
// kundenId/lieferantId bleiben die bisherigen, in Belegen referenzierten IDs.
// Dadurch können Kunde und Lieferant denselben Stammkontakt nutzen, ohne dass
// sich Bestandsbelege oder Nummernkreise ändern. customers/suppliers bleiben
// ausschließlich als Migrationsquelle und ID-Historie erhalten.
export const kontakte = mysqlTable(
  "kontakte",
  {
    id: serial("id").primaryKey(),
    typ: mysqlEnum("typ", ["kontakt", "kunde", "lieferant", "beides"]).notNull().default("kontakt"),
    kundenId: bigint("kunden_id", { mode: "number", unsigned: true }),
    lieferantId: bigint("lieferant_id", { mode: "number", unsigned: true }),
    name: varchar("name", { length: 255 }).notNull(),
    vorname: varchar("vorname", { length: 255 }),
    zusatz: varchar("zusatz", { length: 255 }),
    email: varchar("email", { length: 320 }),
    telefon: varchar("telefon", { length: 60 }),
    firma: varchar("firma", { length: 255 }),
    strasse: varchar("strasse", { length: 255 }),
    hausnummer: varchar("hausnummer", { length: 30 }),
    plz: varchar("plz", { length: 20 }),
    ort: varchar("ort", { length: 100 }),
    land: varchar("land", { length: 100 }).notNull().default("Deutschland"),
    ustIdNr: varchar("ust_id_nr", { length: 50 }),
    zahlungszielTage: int("zahlungsziel_tage"),
    kategorieId: bigint("kategorie_id", { mode: "number", unsigned: true }),
    debitornummer: int("debitornummer"),
    kreditornummer: int("kreditornummer"),
    synonym: varchar("synonym", { length: 12 }),
    notiz: text("notiz"), // Altbestand der Mail-Kartei; neue Schreibwege nutzen bemerkung
    bemerkung: text("bemerkung"),
    archiviert: boolean("archiviert").notNull().default(false),
    quelle: varchar("quelle", { length: 40 }).notNull().default("manuell"), // mail / kunde / lieferant / manuell
    erstelltVon: varchar("erstellt_von", { length: 40 }).notNull().default("mensch"), // agent / mensch / system
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (t) => [
    index("kontakte_email_idx").on(t.email),
    index("kontakte_name_plz_idx").on(t.name, t.plz),
    uniqueIndex("kontakte_kunde_uniq").on(t.kundenId),
    uniqueIndex("kontakte_lieferant_uniq").on(t.lieferantId),
  ],
);

// Zusätzliche Liefer-/Rechnungsadressen; die Hauptadresse bleibt am Kontakt.
export const kontaktAdressen = mysqlTable(
  "kontakt_adressen",
  {
    id: serial("id").primaryKey(),
    kontaktId: bigint("kontakt_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => kontakte.id, { onDelete: "cascade" }),
    bezeichnung: varchar("bezeichnung", { length: 100 }).notNull().default("Weitere Adresse"),
    name: varchar("name", { length: 255 }),
    zusatz: varchar("zusatz", { length: 255 }),
    strasse: varchar("strasse", { length: 255 }).notNull(),
    hausnummer: varchar("hausnummer", { length: 30 }),
    plz: varchar("plz", { length: 20 }).notNull(),
    ort: varchar("ort", { length: 100 }).notNull(),
    land: varchar("land", { length: 100 }).notNull().default("Deutschland"),
    bemerkung: text("bemerkung"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("kontakt_adressen_kontakt_idx").on(t.kontaktId)],
);

// ── Kalender: Termine (ICS-Feed für Google & Co., Agent-endpunkte) ─────────
export const termine = mysqlTable("termine", {
  id: serial("id").primaryKey(),
  datum: date("datum", { mode: "string" }).notNull(),
  startZeit: varchar("start_zeit", { length: 5 }), // HH:MM oder null = ganztägig
  endZeit: varchar("end_zeit", { length: 5 }),
  titel: varchar("titel", { length: 255 }).notNull(),
  beschreibung: text("beschreibung"),
  farbe: varchar("farbe", { length: 12 }),
  quelle: varchar("quelle", { length: 40 }).notNull().default("manuell"), // manuell / mail / beleg / agent
  mailId: bigint("mail_id", { mode: "number", unsigned: true }),
  kundenId: bigint("kunden_id", { mode: "number", unsigned: true }), // v1.17.0: Kundenbezug
  erinnereAm: timestamp("erinnere_am"), // v1.17.0: Erinnerung (ICS-VALARM)
  serie: varchar("serie", { length: 20 }), // v1.17.0: woechentlich/14taegig/monatlich (Vorkommen werden materialisiert)
  serieId: varchar("serie_id", { length: 36 }), // gemeinsame Kennung aller Vorkommen einer Serie
  erstelltVon: varchar("erstellt_von", { length: 40 }).notNull().default("mensch"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

// ── Kontenrahmen SKR03/SKR04 (Seed aus skr-data.ts, Basisdaten MIT-lizenziert)
export const kontenrahmen = mysqlTable(
  "kontenrahmen",
  {
    id: serial("id").primaryKey(),
    rahmen: mysqlEnum("rahmen", ["SKR03", "SKR04"]).notNull(),
    konto: varchar("konto", { length: 10 }).notNull(),
    bezeichnung: varchar("bezeichnung", { length: 255 }).notNull(),
    klasse: int("klasse").notNull(),
    gruppe: varchar("gruppe", { length: 120 }),
  },
  (t) => [uniqueIndex("kontenrahmen_eindeutig").on(t.rahmen, t.konto)],
);

// ── Kategorien: Schnellauswahl, die auf Konten des gewaehlten Rahmens mappt ──
export const kategorien = mysqlTable("kategorien", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  konto: varchar("konto", { length: 10 }),
  typ: varchar("typ", { length: 10 }).notNull().default("ausgabe"),
  ustSatz: int("ust_satz").notNull().default(19),
  sortierung: int("sortierung").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ── Banking (v1.3): Import-Chargen und persistente Bank-Transaktionen ──────
export const bankImporte = mysqlTable("bank_importe", {
  id: serial("id").primaryKey(),
  bankAccountId: bigint("bank_account_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => bankAccounts.id, { onDelete: "cascade" }),
  dateiname: varchar("dateiname", { length: 255 }).notNull(),
  vorlage: varchar("vorlage", { length: 60 }).notNull().default("Bank-CSV"),
  zeilen: int("zeilen").notNull().default(0),
  duplikate: int("duplikate").notNull().default(0),
  summeEin: decimal("summe_ein", { precision: 14, scale: 2 }).notNull().default("0"),
  summeAus: decimal("summe_aus", { precision: 14, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const bankTransaktionen = mysqlTable(
  "bank_transaktionen",
  {
    id: serial("id").primaryKey(),
    bankAccountId: bigint("bank_account_id", { mode: "number", unsigned: true })
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "cascade" }),
    importId: bigint("import_id", { mode: "number", unsigned: true }).references(
      () => bankImporte.id,
      { onDelete: "set null" },
    ),
    datum: date("datum", { mode: "string" }).notNull(),
    name: varchar("name", { length: 255 }).notNull().default(""),
    zweck: text("zweck"),
    betrag: decimal("betrag", { precision: 14, scale: 2 }).notNull(), // + Eingang / - Ausgang
    gebuehr: decimal("gebuehr", { precision: 12, scale: 2 }),
    saldoNach: decimal("saldo_nach", { precision: 14, scale: 2 }),
    hash: varchar("hash", { length: 64 }).notNull(), // Duplikat-Erkennung je Konto
    quellId: varchar("quell_id", { length: 40 }), // Anbieter-ID (z. B. SumUp) — formatübergreifende Duplikat-Erkennung
    kategorieId: bigint("kategorie_id", { mode: "number", unsigned: true }), // Kontierung (DATEV)
    status: mysqlEnum("status", ["offen", "zugeordnet", "ignoriert"]).notNull().default("offen"),
    invoiceId: bigint("invoice_id", { mode: "number", unsigned: true }).references(
      () => invoices.id,
      { onDelete: "set null" },
    ),
    incomingInvoiceId: bigint("incoming_invoice_id", { mode: "number", unsigned: true }).references(
      () => incomingInvoices.id,
      { onDelete: "set null" },
    ),
    zugeordneterBetrag: decimal("zugeordneter_betrag", { precision: 14, scale: 2 }),
    zugeordnetAm: timestamp("zugeordnet_am"),
    // v1.24.0 (#266): Link zu bereits bezahltem Ziel; Reversal ändert keinen Zahlungsstand
    zahlungsneutral: boolean("zahlungsneutral").notNull().default(false),
    bemerkung: varchar("bemerkung", { length: 500 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bank_tx_hash_uniq").on(t.bankAccountId, t.hash),
    index("bank_tx_quell_idx").on(t.quellId),
    index("bank_tx_kategorie_idx").on(t.kategorieId),
    index("bank_tx_konto_datum").on(t.bankAccountId, t.datum),
    index("bank_tx_status").on(t.status),
  ],
);

// ── Company Control (v1.6): freie Kennwerte mit optionaler Beleg-Verknuepfung ──
export const companyKennwerte = mysqlTable("company_kennwerte", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  wert: varchar("wert", { length: 255 }).notNull(),
  postEingangId: bigint("post_eingang_id", { mode: "number", unsigned: true }).references(
    () => postEingang.id,
    { onDelete: "set null" },
  ),
  sortierung: int("sortierung").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});


// ── Zeiterfassung (v1.7): Mitarbeiter und GoBD-feste Zeiteintraege ─────────
export const mitarbeiter = mysqlTable("mitarbeiter", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  farbe: varchar("farbe", { length: 7 }).notNull().default("#0f766e"),
  stundensatz: decimal("stundensatz", { precision: 8, scale: 2 }),
  aktiv: boolean("aktiv").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const zeiteintraege = mysqlTable("zeiteintraege", {
  id: serial("id").primaryKey(),
  mitarbeiterId: bigint("mitarbeiter_id", { mode: "number", unsigned: true })
    .notNull()
    .references(() => mitarbeiter.id, { onDelete: "cascade" }),
  customerId: bigint("customer_id", { mode: "number", unsigned: true }).references(
    () => customers.id,
    { onDelete: "set null" },
  ),
  von: timestamp("von").notNull(),
  bis: timestamp("bis"), // NULL = laufend gestempelt
  notiz: varchar("notiz", { length: 255 }),
  quelle: mysqlEnum("quelle", ["stempel", "manuell"]).notNull().default("stempel"),
  gesperrt: boolean("gesperrt").notNull().default(false), // GoBD: nach Freigabe unveraenderbar
  invoiceId: bigint("invoice_id", { mode: "number", unsigned: true }).references(
    () => invoices.id,
    { onDelete: "set null" },
  ), // gesetzt, sobald in einer Rechnung abgerechnet
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
