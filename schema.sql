-- ReWaWi - Datenbankschema (ohne Daten)
-- Frische Installation: mysql -u root -p DATENBANK < schema.sql
-- Stand: 2026-07-24 (v1.0.0)
SET FOREIGN_KEY_CHECKS=0;
SET NAMES utf8mb4;

DROP TABLE IF EXISTS `bank_accounts`;
CREATE TABLE `bank_accounts` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `bezeichnung` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `bank_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kontoinhaber` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `iban` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `bic` varchar(15) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ist_standard` tinyint(1) NOT NULL DEFAULT '0',
  `aktiv` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=30001;

DROP TABLE IF EXISTS `company_settings`;
CREATE TABLE `company_settings` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `handelsregister` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `steuernummer` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ust_id_nr` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(320) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `telefon` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `webseite` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `standard_zahlungsziel` int NOT NULL DEFAULT '14',
  `fuss_text` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `datev_beraternummer` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `datev_mandantennummer` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `datev_kontenrahmen` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SKR03',
  `erloeskonto_19` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '8400',
  `erloeskonto_7` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '8300',
  `erloeskonto_0` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '8120',
  `debitor_startnummer` int NOT NULL DEFAULT '10000',
  `akzentfarbe` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'neutral',
  `pdf_layout` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'klassisch',
  `smtp_host` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `smtp_port` int NOT NULL DEFAULT '587',
  `smtp_user` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `smtp_passwort_enc` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `smtp_absender` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `support_schluessel` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ics_token` varchar(48) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kreditor_startnummer` int NOT NULL DEFAULT '70000',
  `aufwandskonto_default` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `eori` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `betriebsnummer` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bg_mitgliedsnummer` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ihk` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `glaeubiger_id` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=60002;

DROP TABLE IF EXISTS `credit_note_items`;
CREATE TABLE `credit_note_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `credit_note_id` bigint unsigned NOT NULL,
  `position` int NOT NULL,
  `bezeichnung` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `beschreibung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `menge` decimal(10,3) NOT NULL DEFAULT '1',
  `einheit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Stück',
  `einzelpreis` decimal(12,2) NOT NULL,
  `ust_satz` int NOT NULL DEFAULT '19',
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `id` (`id`),
  KEY `credit_note_items_credit_idx` (`credit_note_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2030001;

DROP TABLE IF EXISTS `credit_notes`;
CREATE TABLE `credit_notes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `nummer` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('entwurf','finalisiert') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'entwurf',
  `invoice_id` bigint unsigned NOT NULL,
  `datum` date NOT NULL,
  `grund` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bank_account_id` bigint unsigned DEFAULT NULL,
  `kunde_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kunde_strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `firmen_snapshot` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `netto` decimal(12,2) NOT NULL DEFAULT '0',
  `ust` decimal(12,2) NOT NULL DEFAULT '0',
  `brutto` decimal(12,2) NOT NULL DEFAULT '0',
  `archiviert` tinyint(1) NOT NULL DEFAULT '0',
  `finalized_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `credit_notes_nummer_unique` (`nummer`),
  UNIQUE KEY `id` (`id`),
  KEY `credit_notes_invoice_idx` (`invoice_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2030001;

DROP TABLE IF EXISTS `kontakt_adressen`;
DROP TABLE IF EXISTS `kontakte`;
CREATE TABLE `kontakte` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `typ` enum('kontakt','kunde','lieferant','beides') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'kontakt',
  `kunden_id` bigint unsigned DEFAULT NULL,
  `lieferant_id` bigint unsigned DEFAULT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `vorname` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(320) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `telefon` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `firma` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `strasse` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `hausnummer` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `plz` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ort` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `ust_id_nr` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `zahlungsziel_tage` int DEFAULT NULL,
  `kategorie_id` bigint unsigned DEFAULT NULL,
  `debitornummer` int DEFAULT NULL,
  `kreditornummer` int DEFAULT NULL,
  `synonym` varchar(12) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notiz` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `archiviert` tinyint(1) NOT NULL DEFAULT '0',
  `quelle` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'manuell',
  `erstellt_von` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'mensch',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `kontakte_email_idx` (`email`),
  KEY `kontakte_name_plz_idx` (`name`,`plz`),
  UNIQUE KEY `kontakte_kunde_uniq` (`kunden_id`),
  UNIQUE KEY `kontakte_lieferant_uniq` (`lieferant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `kontakt_adressen` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `kontakt_id` bigint unsigned NOT NULL,
  `bezeichnung` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Weitere Adresse',
  `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `hausnummer` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `kontakt_adressen_kontakt_idx` (`kontakt_id`),
  CONSTRAINT `fk_kontakt_adressen_kontakt` FOREIGN KEY (`kontakt_id`) REFERENCES `kontakte` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `kunde_dokumente`;
CREATE TABLE `kunde_dokumente` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `customer_id` bigint unsigned NOT NULL,
  `dateiname` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `base64` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kategorie` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'sonstiges',
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `kunde_dokumente_kunde` (`customer_id`),
  CONSTRAINT `fk_kunde_dokumente_stamm` FOREIGN KEY (`customer_id`) REFERENCES `kontakte` (`kunden_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `customers`;
CREATE TABLE `customers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `email` varchar(320) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `telefon` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ust_id_nr` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `zahlungsziel_tage` int DEFAULT NULL,
  `notizen` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `archiviert` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `debitornummer` int DEFAULT NULL,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `id` (`id`),
  KEY `customers_name_idx` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=10000001;

DROP TABLE IF EXISTS `delivery_note_items`;
CREATE TABLE `delivery_note_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `delivery_note_id` bigint unsigned NOT NULL,
  `position` int NOT NULL,
  `bezeichnung` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `beschreibung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `menge` decimal(10,3) NOT NULL DEFAULT '1',
  `einheit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Stück',
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `dn_items_dn_idx` (`delivery_note_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2000001;

DROP TABLE IF EXISTS `delivery_notes`;
CREATE TABLE `delivery_notes` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `nummer` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('entwurf','finalisiert','storniert') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'entwurf',
  `customer_id` bigint unsigned NOT NULL,
  `invoice_id` bigint unsigned DEFAULT NULL,
  `datum` date NOT NULL,
  `kunde_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kunde_strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `firmen_snapshot` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `pdf_notiz` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `finalized_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `dn_customer_idx` (`customer_id`),
  KEY `dn_invoice_idx` (`invoice_id`),
  UNIQUE KEY `nummer` (`nummer`),
  UNIQUE KEY `delivery_notes_nummer_unique` (`nummer`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2000001;

DROP TABLE IF EXISTS `incoming_invoices`;
CREATE TABLE `incoming_invoices` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `lieferant_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lieferant_kennung` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `nummer` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `rechnungsdatum` date NOT NULL,
  `faelligkeitsdatum` date DEFAULT NULL,
  `netto` decimal(12,2) NOT NULL,
  `ust` decimal(12,2) NOT NULL,
  `brutto` decimal(12,2) NOT NULL,
  `waehrung` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'EUR',
  `bezahlt_am` date DEFAULT NULL,
  `positionen_json` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `original_xml` mediumtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `konto` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gegenkonto` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `incoming_eindeutig` (`lieferant_name`,`nummer`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=30001;

DROP TABLE IF EXISTS `invoice_items`;
CREATE TABLE `invoice_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `invoice_id` bigint unsigned NOT NULL,
  `position` int NOT NULL,
  `bezeichnung` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `beschreibung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `menge` decimal(10,3) NOT NULL DEFAULT '1',
  `einheit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Stück',
  `einzelpreis` decimal(12,2) NOT NULL,
  `ust_satz` int NOT NULL DEFAULT '19',
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `id` (`id`),
  KEY `invoice_items_invoice_idx` (`invoice_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=14120001;

DROP TABLE IF EXISTS `invoice_series`;
CREATE TABLE `invoice_series` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `customer_id` bigint unsigned NOT NULL,
  `titel` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `intervall_tage` int NOT NULL DEFAULT '30',
  `naechste_faellig` date NOT NULL,
  `items_json` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `aktiv` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `invoice_series_customer` (`customer_id`),
  CONSTRAINT `invoice_series_stamm_fk` FOREIGN KEY (`customer_id`) REFERENCES `kontakte` (`kunden_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `invoices`;
CREATE TABLE `invoices` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `nummer` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('entwurf','finalisiert','storniert') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'entwurf',
  `customer_id` bigint unsigned NOT NULL,
  `rechnungsdatum` date NOT NULL,
  `faelligkeitsdatum` date NOT NULL,
  `leistungsdatum` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bank_account_id` bigint unsigned DEFAULT NULL,
  `kunde_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kunde_strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `firmen_snapshot` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bank_snapshot` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `netto` decimal(12,2) NOT NULL DEFAULT '0',
  `ust` decimal(12,2) NOT NULL DEFAULT '0',
  `brutto` decimal(12,2) NOT NULL DEFAULT '0',
  `bezahlt_betrag` decimal(12,2) NOT NULL DEFAULT '0',
  `bezahlt_am` date DEFAULT NULL,
  `bereits_bezahlt` tinyint(1) NOT NULL DEFAULT '0',
  `pdf_notiz` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `finalized_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `invoices_nummer_unique` (`nummer`),
  UNIQUE KEY `id` (`id`),
  KEY `invoices_status_idx` (`status`),
  KEY `invoices_datum_idx` (`rechnungsdatum`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=14382525;

DROP TABLE IF EXISTS `konditionen`;
CREATE TABLE `konditionen` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `typ` enum('kunde','lieferant') COLLATE utf8mb4_unicode_ci NOT NULL,
  `partner_id` bigint unsigned NOT NULL,
  `product_id` bigint unsigned NOT NULL,
  `preis_netto` decimal(12,2) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `konditionen_eindeutig` (`typ`,`partner_id`,`product_id`),
  KEY `konditionen_product_fk` (`product_id`),
  CONSTRAINT `konditionen_product_fk` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=30001;

DROP TABLE IF EXISTS `lager_bewegungen`;
CREATE TABLE `lager_bewegungen` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `product_id` bigint unsigned NOT NULL,
  `typ` enum('zugang','abgang','korrektur','inventur') COLLATE utf8mb4_unicode_ci NOT NULL,
  `menge` decimal(12,2) NOT NULL,
  `datum` date NOT NULL,
  `bemerkung` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `lager_bewegungen_product` (`product_id`),
  CONSTRAINT `lager_bewegungen_product_fk` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=30001;

DROP TABLE IF EXISTS `mail_log`;
CREATE TABLE `mail_log` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `beleg_art` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `beleg_id` bigint unsigned NOT NULL,
  `empfaenger` varchar(320) COLLATE utf8mb4_unicode_ci NOT NULL,
  `betreff` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `erfolg` tinyint(1) NOT NULL,
  `fehler` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gesendet_am` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `mail_log_beleg` (`beleg_art`,`beleg_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=30001;

DROP TABLE IF EXISTS `number_sequences`;
CREATE TABLE `number_sequences` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `typ` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `jahr` int NOT NULL,
  `letzte_nummer` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `uniq_typ_jahr` (`typ`,`jahr`),
  UNIQUE KEY `id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=10030001;

DROP TABLE IF EXISTS `offer_items`;
CREATE TABLE `offer_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `offer_id` bigint unsigned NOT NULL,
  `position` int NOT NULL,
  `bezeichnung` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `beschreibung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `menge` decimal(12,3) NOT NULL,
  `einheit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Stück',
  `einzelpreis` decimal(12,2) NOT NULL,
  `ust_satz` int NOT NULL DEFAULT '19',
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `offer_items_offer_idx` (`offer_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2000001;

DROP TABLE IF EXISTS `offers`;
CREATE TABLE `offers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `nummer` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('entwurf','finalisiert','umgewandelt','storniert') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'entwurf',
  `customer_id` bigint unsigned NOT NULL,
  `datum` date NOT NULL,
  `gueltig_bis` date DEFAULT NULL,
  `kunde_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kunde_strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kunde_land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `firmen_snapshot` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `netto` decimal(12,2) NOT NULL DEFAULT '0',
  `ust` decimal(12,2) NOT NULL DEFAULT '0',
  `brutto` decimal(12,2) NOT NULL DEFAULT '0',
  `pdf_notiz` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `converted_invoice_id` bigint unsigned DEFAULT NULL,
  `finalized_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `offers_status_idx` (`status`),
  UNIQUE KEY `nummer` (`nummer`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2000001;

DROP TABLE IF EXISTS `products`;
CREATE TABLE `products` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `artikelnummer` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `beschreibung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `einheit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Stück',
  `preis_netto` decimal(12,2) NOT NULL,
  `ek_preis_netto` decimal(12,2) DEFAULT NULL,
  `ust_satz` int NOT NULL DEFAULT '19',
  `aktiv` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `kategorie` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `barcode` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `mindestbestand` decimal(12,2) DEFAULT NULL,
  `lager_aktiv` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2120001;

DROP TABLE IF EXISTS `purchase_order_items`;
CREATE TABLE `purchase_order_items` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `purchase_order_id` bigint unsigned NOT NULL,
  `position` int NOT NULL,
  `bezeichnung` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `beschreibung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `menge` decimal(10,3) NOT NULL DEFAULT '1',
  `einheit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Stück',
  `einzelpreis` decimal(12,2) NOT NULL,
  `ust_satz` int NOT NULL DEFAULT '19',
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `po_items_po_idx` (`purchase_order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2000001;

DROP TABLE IF EXISTS `purchase_orders`;
CREATE TABLE `purchase_orders` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `nummer` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` enum('entwurf','bestellt','teilgeliefert','geliefert','storniert') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'entwurf',
  `supplier_id` bigint unsigned NOT NULL,
  `bestelldatum` date NOT NULL,
  `lieferdatum` date DEFAULT NULL,
  `lieferant_name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lieferant_zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lieferant_strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lieferant_plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lieferant_ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lieferant_land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `firmen_snapshot` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `pdf_notiz` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `netto` decimal(12,2) NOT NULL DEFAULT '0',
  `ust` decimal(12,2) NOT NULL DEFAULT '0',
  `brutto` decimal(12,2) NOT NULL DEFAULT '0',
  `bestellt_at` timestamp NULL DEFAULT NULL,
  `geliefert_am` date DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `po_status_idx` (`status`),
  KEY `po_supplier_idx` (`supplier_id`),
  UNIQUE KEY `nummer` (`nummer`),
  UNIQUE KEY `purchase_orders_nummer_unique` (`nummer`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2000001;

DROP TABLE IF EXISTS `reminders`;
CREATE TABLE `reminders` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `invoice_id` bigint unsigned NOT NULL,
  `stufe` int NOT NULL,
  `datum` date NOT NULL,
  `zahlungsfrist` date NOT NULL,
  `offen_betrag` decimal(12,2) NOT NULL,
  `bemerkung` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `reminders_invoice_idx` (`invoice_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=1121248;

DROP TABLE IF EXISTS `suppliers`;
CREATE TABLE `suppliers` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `zusatz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `strasse` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `plz` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ort` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `land` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Deutschland',
  `email` varchar(320) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `telefon` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ust_id_nr` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `notizen` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kategorie_id` bigint unsigned DEFAULT NULL,
  `archiviert` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  KEY `suppliers_name_idx` (`name`)
,
  KEY `suppliers_kategorie` (`kategorie_id`),
  CONSTRAINT `suppliers_kategorie_fk` FOREIGN KEY (`kategorie_id`) REFERENCES `kategorien` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=2030001;

DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `unionId` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `passwordHash` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(320) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `avatar` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `role` enum('user','admin') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'user',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `lastSignInAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) /*T![clustered_index] CLUSTERED */,
  UNIQUE KEY `users_unionId_unique` (`unionId`),
  UNIQUE KEY `users_username_unique` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci AUTO_INCREMENT=24090001;

--
-- Table structure for table `support_meldungen`
--

DROP TABLE IF EXISTS `support_meldungen`;
CREATE TABLE `support_meldungen` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `typ` enum('frage','problem','idee','fehler') COLLATE utf8mb4_unicode_ci NOT NULL,
  `betreff` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nachricht` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `kontext` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `benutzer` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `instanz` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('gesendet','fehlgeschlagen') COLLATE utf8mb4_unicode_ci NOT NULL,
  `fehler` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `post_eingang`
--

DROP TABLE IF EXISTS `post_eingang`;
CREATE TABLE `post_eingang` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `typ` enum('rechnung','lieferschein','gutschrift','sonstiges') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'rechnung',
  `status` enum('neu','gebucht','abgelegt') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'neu',
  `originalname` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mime` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `groesse` int NOT NULL,
  `datei_inhalt` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `absender_lieferant_id` bigint unsigned DEFAULT NULL,
  `absender_freitext` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `stichwort` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `rechnungsnummer` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `betrag` decimal(12,2) DEFAULT NULL,
  `ust_satz` int NOT NULL DEFAULT '19',
  `rechnungsdatum` date DEFAULT NULL,
  `faellig_am` date DEFAULT NULL,
  `wiedervorlage_am` date DEFAULT NULL,
  `konto` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `gegenkonto` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kategorie_id` bigint unsigned DEFAULT NULL,
  `quelle` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'upload',
  `notizen` text COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `incoming_invoice_id` bigint unsigned DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `post_eingang_lieferant` (`absender_lieferant_id`),
  KEY `post_eingang_kategorie` (`kategorie_id`),
  KEY `post_eingang_eingang` (`incoming_invoice_id`),
  CONSTRAINT `post_eingang_stamm_fk` FOREIGN KEY (`absender_lieferant_id`) REFERENCES `kontakte` (`lieferant_id`) ON DELETE SET NULL,
  CONSTRAINT `post_eingang_kategorie_fk` FOREIGN KEY (`kategorie_id`) REFERENCES `kategorien` (`id`) ON DELETE SET NULL,
  CONSTRAINT `post_eingang_eingang_fk` FOREIGN KEY (`incoming_invoice_id`) REFERENCES `incoming_invoices` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `email_konten`
--

DROP TABLE IF EXISTS `email_konten`;
CREATE TABLE `email_konten` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `host` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `port` int NOT NULL DEFAULT '993',
  `tls` tinyint(1) NOT NULL DEFAULT '1',
  `benutzer` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `passwort_enc` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ordner` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'INBOX',
  `route` enum('rechnung','sonstiges') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'rechnung',
  `intervall_minuten` int NOT NULL DEFAULT '10',
  `aktiv` tinyint(1) NOT NULL DEFAULT '1',
  `letzter_abruf` timestamp NULL DEFAULT NULL,
  `letzter_fehler` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `kontenrahmen`
--

DROP TABLE IF EXISTS `kontenrahmen`;
CREATE TABLE `kontenrahmen` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `rahmen` enum('SKR03','SKR04') COLLATE utf8mb4_unicode_ci NOT NULL,
  `konto` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `bezeichnung` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `klasse` int NOT NULL,
  `gruppe` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `kontenrahmen_eindeutig` (`rahmen`,`konto`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Table structure for table `kategorien`
--

DROP TABLE IF EXISTS `kategorien`;
CREATE TABLE `kategorien` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `konto` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ust_satz` int NOT NULL DEFAULT '19',
  `sortierung` int NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── v1.3: Banking ─────────────────────────────────────────────────────────
DROP TABLE IF EXISTS `bank_transaktionen`;
DROP TABLE IF EXISTS `bank_importe`;
CREATE TABLE `bank_importe` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `bank_account_id` bigint unsigned NOT NULL,
  `dateiname` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `vorlage` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Bank-CSV',
  `zeilen` int NOT NULL DEFAULT '0',
  `duplikate` int NOT NULL DEFAULT '0',
  `summe_ein` decimal(14,2) NOT NULL DEFAULT '0.00',
  `summe_aus` decimal(14,2) NOT NULL DEFAULT '0.00',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `bank_importe_konto` (`bank_account_id`),
  CONSTRAINT `bank_importe_konto_fk` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `bank_transaktionen` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `bank_account_id` bigint unsigned NOT NULL,
  `import_id` bigint unsigned DEFAULT NULL,
  `datum` date NOT NULL,
  `name` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `zweck` text COLLATE utf8mb4_unicode_ci,
  `betrag` decimal(14,2) NOT NULL,
  `gebuehr` decimal(12,2) DEFAULT NULL,
  `saldo_nach` decimal(14,2) DEFAULT NULL,
  `hash` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('offen','zugeordnet','ignoriert') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'offen',
  `invoice_id` bigint unsigned DEFAULT NULL,
  `incoming_invoice_id` bigint unsigned DEFAULT NULL,
  `zugeordneter_betrag` decimal(14,2) DEFAULT NULL,
  `zugeordnet_am` timestamp NULL DEFAULT NULL,
  `zahlungsneutral` tinyint(1) NOT NULL DEFAULT '0',
  `bemerkung` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `bank_tx_hash_uniq` (`bank_account_id`,`hash`),
  KEY `bank_tx_konto_datum` (`bank_account_id`,`datum`),
  KEY `bank_tx_status` (`status`),
  KEY `bank_tx_invoice` (`invoice_id`),
  KEY `bank_tx_incoming` (`incoming_invoice_id`),
  CONSTRAINT `bank_tx_konto_fk` FOREIGN KEY (`bank_account_id`) REFERENCES `bank_accounts` (`id`) ON DELETE CASCADE,
  CONSTRAINT `bank_tx_import_fk` FOREIGN KEY (`import_id`) REFERENCES `bank_importe` (`id`) ON DELETE SET NULL,
  CONSTRAINT `bank_tx_invoice_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`) ON DELETE SET NULL,
  CONSTRAINT `bank_tx_incoming_fk` FOREIGN KEY (`incoming_invoice_id`) REFERENCES `incoming_invoices` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── v1.6: Company Control — freie Kennwerte ──
DROP TABLE IF EXISTS `company_kennwerte`;
CREATE TABLE `company_kennwerte` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wert` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `post_eingang_id` bigint unsigned DEFAULT NULL,
  `sortierung` int NOT NULL DEFAULT '0',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `company_kennwerte_beleg` (`post_eingang_id`),
  CONSTRAINT `company_kennwerte_beleg_fk` FOREIGN KEY (`post_eingang_id`) REFERENCES `post_eingang` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ── v1.7: Zeiterfassung ──
DROP TABLE IF EXISTS `zeiteintraege`;
DROP TABLE IF EXISTS `mitarbeiter`;
CREATE TABLE `mitarbeiter` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `farbe` varchar(7) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#0f766e',
  `stundensatz` decimal(8,2) DEFAULT NULL,
  `aktiv` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `zeiteintraege` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `mitarbeiter_id` bigint unsigned NOT NULL,
  `customer_id` bigint unsigned DEFAULT NULL,
  `von` timestamp NOT NULL,
  `bis` timestamp NULL DEFAULT NULL,
  `notiz` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `quelle` enum('stempel','manuell') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'stempel',
  `gesperrt` tinyint(1) NOT NULL DEFAULT '0',
  `invoice_id` bigint unsigned DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `zeiteintraege_mitarbeiter` (`mitarbeiter_id`),
  KEY `zeiteintraege_kunde` (`customer_id`),
  KEY `zeiteintraege_rechnung` (`invoice_id`),
  KEY `zeiteintraege_von` (`von`),
  CONSTRAINT `zeiteintraege_mitarbeiter_fk` FOREIGN KEY (`mitarbeiter_id`) REFERENCES `mitarbeiter` (`id`) ON DELETE CASCADE,
  CONSTRAINT `zeiteintraege_stamm_fk` FOREIGN KEY (`customer_id`) REFERENCES `kontakte` (`kunden_id`) ON DELETE SET NULL,
  CONSTRAINT `zeiteintraege_rechnung_fk` FOREIGN KEY (`invoice_id`) REFERENCES `invoices` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS=1;
