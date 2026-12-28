import { useEffect, useState } from "react";
import { trpc } from "@/providers/trpc";
import { ZAHLUNGSZIELE_TAGE } from "@contracts/invoicing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus } from "lucide-react";
import { Benutzerverwaltung } from "@/components/Benutzerverwaltung";
import { EmailEingang } from "@/components/EmailEingang";
import { KategorienVerwaltung } from "@/components/KategorienVerwaltung";
import { AKZENTFARBEN, PDF_LAYOUTS, akzentAnwenden } from "@/lib/design";

interface FirmenForm {
  name: string;
  strasse: string;
  plz: string;
  ort: string;
  land: string;
  handelsregister: string;
  steuernummer: string;
  ustIdNr: string;
  waehrung: string;
  email: string;
  telefon: string;
  webseite: string;
  standardZahlungsziel: number;
  fussText: string;
  datevBeraternummer: string;
  datevMandantennummer: string;
  datevKontenrahmen: string;
  erloeskonto19: string;
  erloeskonto7: string;
  erloeskonto0: string;
  debitorStartnummer: number;
  kreditorStartnummer: number;
  aufwandskontoDefault: string;
  steuerberaterEmail: string;
  akzentfarbe: string;
  pdfLayout: string;
  typoKorrektur: boolean;
  undoSendeSekunden: number;
  oeffentlicheUrl: string;
  notfallOrdnerAktiv: boolean;
  notfallStunden: number;
  papierkorbTage: number;
  libretranslateUrl: string | null;
  belegBlockliste: string | null;
  standardKontoId: number | null;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpAbsender: string;
  signatur: string;
  smtpPasswort: string;
}

interface BankForm {
  id?: number;
  bezeichnung: string;
  bankName: string;
  kontoinhaber: string;
  iban: string;
  bic: string;
}

const leereBank: BankForm = {
  bezeichnung: "",
  bankName: "",
  kontoinhaber: "",
  iban: "",
  bic: "",
};

export default function SettingsPage() {
  const utils = trpc.useUtils();
  const settings = trpc.settings.get.useQuery();
  const sequenzen = trpc.settings.sequences.useQuery();
  const banken = trpc.bank.list.useQuery();
  const mailKonten = trpc.emailKonten.liste.useQuery();

  const [firma, setFirma] = useState<FirmenForm | null>(null);
  const [bankDialog, setBankDialog] = useState(false);
  const [bankForm, setBankForm] = useState<BankForm>(leereBank);
  const [meldung, setMeldung] = useState("");
  const [seqWerte, setSeqWerte] = useState<Record<string, string>>({});

  // Direkt-Anker: /einstellungen#bereich → zur Sektion scrollen + kurz aufleuchten
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (!hash) return;
    const t = setTimeout(() => {
      const el = document.getElementById(hash);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("anker-aufleuchten");
      setTimeout(() => el.classList.remove("anker-aufleuchten"), 1800);
    }, 350);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!settings.data || firma) return;
    const s = settings.data;
    setFirma({
      name: s.name,
      strasse: s.strasse,
      plz: s.plz,
      ort: s.ort,
      land: s.land,
      handelsregister: s.handelsregister ?? "",
      steuernummer: s.steuernummer ?? "",
      ustIdNr: s.ustIdNr ?? "",
      waehrung: s.waehrung ?? "€",
      email: s.email ?? "",
      telefon: s.telefon ?? "",
      webseite: s.webseite ?? "",
      standardZahlungsziel: s.standardZahlungsziel,
      fussText: s.fussText ?? "",
      datevBeraternummer: s.datevBeraternummer ?? "",
      datevMandantennummer: s.datevMandantennummer ?? "",
      datevKontenrahmen: s.datevKontenrahmen,
      erloeskonto19: s.erloeskonto19,
      erloeskonto7: s.erloeskonto7,
      erloeskonto0: s.erloeskonto0,
      debitorStartnummer: s.debitorStartnummer,
      kreditorStartnummer: s.kreditorStartnummer,
      aufwandskontoDefault: s.aufwandskontoDefault ?? "",
      steuerberaterEmail: s.steuerberaterEmail ?? "",
      akzentfarbe: s.akzentfarbe,
      pdfLayout: s.pdfLayout,
      typoKorrektur: s.typoKorrektur ?? true,
      undoSendeSekunden: s.undoSendeSekunden ?? 0,
      oeffentlicheUrl: s.oeffentlicheUrl ?? "",
      notfallOrdnerAktiv: s.notfallOrdnerAktiv ?? true,
      notfallStunden: s.notfallStunden ?? 24,
      papierkorbTage: s.papierkorbTage ?? 14,
      libretranslateUrl: s.libretranslateUrl ?? null,
      belegBlockliste: s.belegBlockliste ?? null,
      standardKontoId: s.standardKontoId ?? null,
      smtpHost: s.smtpHost ?? "",
      smtpPort: s.smtpPort,
      smtpUser: s.smtpUser ?? "",
      smtpAbsender: s.smtpAbsender ?? "",
      signatur: s.signatur ?? "",
      smtpPasswort: "",
    });
  }, [settings.data, firma]);

  const speichernFirma = trpc.settings.update.useMutation({
    onSuccess: () => {
      utils.settings.get.invalidate();
      setMeldung("Firmendaten gespeichert.");
      setTimeout(() => setMeldung(""), 3000);
    },
  });

  const speichernBank = trpc.bank.create.useMutation({
    onSuccess: () => {
      utils.bank.list.invalidate();
      setBankDialog(false);
    },
  });
  const updateBank = trpc.bank.update.useMutation({
    onSuccess: () => {
      utils.bank.list.invalidate();
      setBankDialog(false);
    },
  });
  const setStandard = trpc.bank.setStandard.useMutation({
    onSuccess: () => utils.bank.list.invalidate(),
  });
  const setAktiv = trpc.bank.setAktiv.useMutation({
    onSuccess: () => utils.bank.list.invalidate(),
  });
  const setSeq = trpc.settings.setSequenceStart.useMutation({
    onSuccess: () => utils.settings.sequences.invalidate(),
  });
  const smtpTest = trpc.mail.smtpTest.useMutation();

  if (!firma) return <p className="text-sm text-neutral-500">Lade …</p>;

  const bankAbsenden = () => {
    const daten = {
      bezeichnung: bankForm.bezeichnung,
      bankName: bankForm.bankName,
      kontoinhaber: bankForm.kontoinhaber,
      iban: bankForm.iban.replace(/\s/g, ""),
      bic: bankForm.bic || null,
    };
    if (bankForm.id) {
      updateBank.mutate({ id: bankForm.id, data: daten });
    } else {
      speichernBank.mutate(daten);
    }
  };

  const bankFehler = speichernBank.error ?? updateBank.error;

  return (
    <div className="space-y-8">
      <h1 className="text-xl font-semibold tracking-tight">Einstellungen</h1>

      {/* ── Firmendaten ── */}
      <section id="firma" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="mb-4 text-sm font-medium text-neutral-700">
          Firmendaten (erscheinen auf allen Belegen)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="col-span-3">
            <Label>Firmenname *</Label>
            <Input
              value={firma.name}
              onChange={(e) => setFirma({ ...firma, name: e.target.value })}
            />
          </div>
          <div>
            <Label>Straße *</Label>
            <Input
              value={firma.strasse}
              onChange={(e) => setFirma({ ...firma, strasse: e.target.value })}
            />
          </div>
          <div>
            <Label>PLZ *</Label>
            <Input
              value={firma.plz}
              onChange={(e) => setFirma({ ...firma, plz: e.target.value })}
            />
          </div>
          <div>
            <Label>Ort *</Label>
            <Input
              value={firma.ort}
              onChange={(e) => setFirma({ ...firma, ort: e.target.value })}
            />
          </div>
          <div>
            <Label>Handelsregister</Label>
            <Input
              value={firma.handelsregister}
              onChange={(e) => setFirma({ ...firma, handelsregister: e.target.value })}
            />
          </div>
          <div>
            <Label>Steuernummer</Label>
            <Input
              value={firma.steuernummer}
              onChange={(e) => setFirma({ ...firma, steuernummer: e.target.value })}
            />
          </div>
          <div>
            <Label>USt-IdNr.</Label>
            <Input
              value={firma.ustIdNr}
              onChange={(e) => setFirma({ ...firma, ustIdNr: e.target.value })}
            />
          </div>
              <div>
                <Label>Währung (Symbol/Code)</Label>
                <Input
                  className="w-28"
                  value={firma.waehrung}
                  onChange={(e) => setFirma({ ...firma, waehrung: e.target.value })}
                  placeholder="€"
                />
                <p className="mt-1 text-xs text-neutral-400">Wird bei Rabatt-Festwerten u. a. angezeigt (z. B. €, $, CHF).</p>
              </div>
          <div>
            <Label>E-Mail</Label>
            <Input
              value={firma.email}
              onChange={(e) => setFirma({ ...firma, email: e.target.value })}
            />
          </div>
          <div>
            <Label>Telefon</Label>
            <Input
              value={firma.telefon}
              onChange={(e) => setFirma({ ...firma, telefon: e.target.value })}
            />
          </div>
          <div>
            <Label>Webseite</Label>
            <Input
              value={firma.webseite}
              onChange={(e) => setFirma({ ...firma, webseite: e.target.value })}
            />
          </div>
          <div>
            <Label>Standard-Zahlungsziel</Label>
            <Select
              value={String(firma.standardZahlungsziel)}
              onValueChange={(v) =>
                setFirma({ ...firma, standardZahlungsziel: Number(v) })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ZAHLUNGSZIELE_TAGE.map((t) => (
                  <SelectItem key={t} value={String(t)}>
                    {t === 0 ? "sofort" : `${t} Tage`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label>Fußtext auf Belegen (optional)</Label>
            <Textarea
              value={firma.fussText}
              onChange={(e) => setFirma({ ...firma, fussText: e.target.value })}
              rows={2}
              placeholder="z. B. Hinweis auf Terminabsagen, Versandinformationen …"
            />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button
            onClick={() =>
              speichernFirma.mutate({
                ...firma,
                handelsregister: firma.handelsregister || null,
                steuernummer: firma.steuernummer || null,
                ustIdNr: firma.ustIdNr || null,
                waehrung: firma.waehrung || "€",
                email: firma.email || null,
                telefon: firma.telefon || null,
                webseite: firma.webseite || null,
                fussText: firma.fussText || null,
                datevBeraternummer: firma.datevBeraternummer || null,
                datevMandantennummer: firma.datevMandantennummer || null,
                steuerberaterEmail: firma.steuerberaterEmail || null,
                datevKontenrahmen: firma.datevKontenrahmen as "SKR03" | "SKR04",
                akzentfarbe: firma.akzentfarbe as "neutral" | "blau" | "gruen" | "bernstein" | "violett" | "rot",
                pdfLayout: firma.pdfLayout as "klassisch" | "modern" | "kompakt",
                typoKorrektur: firma.typoKorrektur,
                undoSendeSekunden: firma.undoSendeSekunden,
                oeffentlicheUrl: firma.oeffentlicheUrl || null,
                notfallOrdnerAktiv: firma.notfallOrdnerAktiv,
                notfallStunden: firma.notfallStunden,
                papierkorbTage: firma.papierkorbTage,
                libretranslateUrl: firma.libretranslateUrl || null,
                belegBlockliste: firma.belegBlockliste || null,
                standardKontoId: firma.standardKontoId ?? null,
                smtpHost: firma.smtpHost || null,
                smtpPort: firma.smtpPort,
                smtpUser: firma.smtpUser || null,
                smtpAbsender: firma.smtpAbsender || null,
                signatur: firma.signatur || null,
                ...(firma.smtpPasswort ? { smtpPasswort: firma.smtpPasswort } : {}),
              })
            }
            disabled={speichernFirma.isPending}
          >
            Firmendaten speichern
          </Button>
          {meldung && <span className="text-sm text-green-600">{meldung}</span>}
          {speichernFirma.error && (
            <span className="text-sm text-red-600">{speichernFirma.error.message}</span>
          )}
        </div>
        <p className="mt-2 text-xs text-neutral-400">
          Hinweis: Bereits finalisierte Belege behalten ihre damaligen Firmendaten
          (Snapshot) — Änderungen wirken nur auf neue Belege.
        </p>
      </section>

      {/* ── Design ── */}
      <section id="design" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="mb-1 text-sm font-medium text-neutral-700">Design</h2>
        <p className="mb-4 text-xs text-neutral-400">
          Die Akzentfarbe färbt Buttons und Auswahlen im Programm; das Layout
          bestimmt das Aussehen der PDF-Belege (Rechnungen, Angebote …).
        </p>

        <div className="mb-5">
          <Label>Öffentliche URL der Instanz</Label>
          <Input
            value={firma.oeffentlicheUrl}
            onChange={(e) => setFirma({ ...firma, oeffentlicheUrl: e.target.value })}
            placeholder="https://rewawi.praxios.dynv6.net"
          />
          <p className="mt-1 text-xs text-neutral-400">
            Wird für absolute Links genutzt (ICS-Kalender-Abo, künftige Portal-Links) —
            wichtig hinter dynv6/LAN-IP, damit externe Links von überall erreichbar sind.
            Leer = aktuelle Adresse im Browser.
          </p>
        </div>

        <Label className="mb-2 block">Akzentfarbe</Label>
        <div className="mb-5 flex flex-wrap gap-2.5">
          {AKZENTFARBEN.map((f) => (
            <button
              key={f.id}
              type="button"
              title={f.label}
              onClick={() => {
                setFirma({ ...firma, akzentfarbe: f.id });
                akzentAnwenden(f.id); // Live-Vorschau
              }}
              className={`h-9 w-9 rounded-full transition-all ${
                firma.akzentfarbe === f.id
                  ? "ring-2 ring-neutral-800 ring-offset-2"
                  : "hover:scale-110"
              }`}
              style={{ backgroundColor: f.hex }}
            />
          ))}
          <span className="ml-1 self-center text-xs text-neutral-500">
            {AKZENTFARBEN.find((f) => f.id === firma.akzentfarbe)?.label}
          </span>
        </div>

        <Label className="mb-2 block">Rechnungs-Layout (PDF)</Label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {PDF_LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setFirma({ ...firma, pdfLayout: l.id })}
              className={`rounded-lg border p-3 text-left transition-colors ${
                firma.pdfLayout === l.id
                  ? "border-neutral-800 bg-neutral-50"
                  : "border-neutral-200 hover:border-neutral-300"
              }`}
            >
              <div className="text-sm font-medium">{l.label}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-neutral-500">
                {l.beschreibung}
              </div>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-neutral-400">
          Wird mit „Firmendaten speichern" (oben) übernommen und gilt für alle
          neu erzeugten PDFs.
        </p>
      </section>

      {/* ── E-Mail (SMTP) ── */}
      <section id="smtp" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="mb-1 text-sm font-medium text-neutral-700">E-Mail-Versand (SMTP)</h2>
        <p className="mb-4 text-xs text-neutral-400">
          Für den direkten Versand von Rechnungen, Angeboten und Gutschriften.
          Die Zugangsdaten deines Mail-Providers (Postfach der eigenen Domain);
          das Passwort wird verschlüsselt gespeichert. Speichern erfolgt oben
          über „Firmendaten speichern".
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Label>SMTP-Server</Label>
            <Input
              value={firma.smtpHost}
              onChange={(e) => setFirma({ ...firma, smtpHost: e.target.value })}
              placeholder="z. B. smtp.domain.de"
            />
          </div>
          <div>
            <Label>Port</Label>
            <Input
              type="number"
              value={firma.smtpPort}
              onChange={(e) => setFirma({ ...firma, smtpPort: Number(e.target.value) || 587 })}
              placeholder="587 (STARTTLS) oder 465 (SSL)"
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Benutzername (meist die E-Mail-Adresse)</Label>
            <Input
              value={firma.smtpUser}
              onChange={(e) => setFirma({ ...firma, smtpUser: e.target.value })}
              placeholder="z. B. rechnung@deine-domain.de"
            />
          </div>
          <div>
            <Label>Passwort {settings.data?.smtpPasswortGesetzt && <span className="text-neutral-400">(gesetzt — leer lassen = behalten)</span>}</Label>
            <Input
              type="password"
              value={firma.smtpPasswort}
              onChange={(e) => setFirma({ ...firma, smtpPasswort: e.target.value })}
              autoComplete="new-password"
              placeholder={settings.data?.smtpPasswortGesetzt ? "••••••••" : "Passwort des Postfachs"}
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Absendername (optional)</Label>
            <Input
              value={firma.smtpAbsender}
              onChange={(e) => setFirma({ ...firma, smtpAbsender: e.target.value })}
              placeholder="z. B. IMTZ GmbH — Buchhaltung"
            />
          </div>
              <div className="sm:col-span-2">
                <Label>Signatur (wird an Mails angehängt — globale; Konto-Signaturen in den Mail-Konten schlagen sie)</Label>
                <Textarea
                  value={firma.signatur}
                  onChange={(e) => setFirma({ ...firma, signatur: e.target.value })}
                  rows={5}
                  placeholder={"Mit freundlichen Grüßen\n…"}
                />
              </div>
          <div className="flex items-end">
            <Button
              variant="outline"
              size="sm"
              disabled={smtpTest.isPending || !firma.smtpHost || !firma.smtpUser}
              onClick={() => smtpTest.mutate()}
            >
              {smtpTest.isPending ? "Prüfe …" : "Verbindung testen"}
            </Button>
          </div>
          <div className="flex items-center gap-4 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-neutral-600">
              <input
                type="checkbox"
                checked={firma.typoKorrektur}
                onChange={(e) => setFirma({ ...firma, typoKorrektur: e.target.checked })}
              />
              Typografische Autokorrektur im Editor (-- → —, … → …, (c) → ©)
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-600">
              Undo-Send:
              <select
                className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-xs"
                value={String(firma.undoSendeSekunden)}
                onChange={(e) => setFirma({ ...firma, undoSendeSekunden: Number(e.target.value) })}
              >
                <option value="0">aus</option>
                <option value="5">5 s</option>
                <option value="10">10 s</option>
                <option value="20">20 s</option>
                <option value="30">30 s</option>
              </select>
              <span className="text-xs text-neutral-400">(Mail liegt X s im Ausgang — „Rückgängig" holt sie zurück)</span>
            </label>
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Label className="shrink-0">Standard-Absenderkonto</Label>
            <select
              className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-xs"
              value={String(firma.standardKontoId ?? "")}
              onChange={(e) => setFirma({ ...firma, standardKontoId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">— Firmen-SMTP (wie bisher)</option>
              {(mailKonten.data ?? []).map((k) => (
                <option key={k.id} value={String(k.id)}>{k.name} ({k.benutzer})</option>
              ))}
            </select>
            <span className="text-xs text-neutral-400">unabhängig vom E-Rechnungs-Empfangskonto (Bus #172)</span>
          </div>
          <div className="flex items-center gap-4 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-neutral-600">
              <input
                type="checkbox"
                checked={firma.notfallOrdnerAktiv}
                onChange={(e) => setFirma({ ...firma, notfallOrdnerAktiv: e.target.checked })}
              />
              Notfall-Löschordner: gelöschte Mails wandern erst dorthin (statt endgültig weg)
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-600">
              Aufbewahrung:
              <Input
                type="number" min={1} max={720}
                className="h-8 w-20 text-xs"
                value={firma.notfallStunden}
                onChange={(e) => setFirma({ ...firma, notfallStunden: Number(e.target.value) || 24 })}
              />
              <span className="text-xs text-neutral-400">Stunden (danach endgültig gelöscht)</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-600">
              Papierkorb-Aufbewahrung:
              <Input
                type="number" min={1} max={365}
                className="h-8 w-20 text-xs"
                value={firma.papierkorbTage}
                onChange={(e) => setFirma({ ...firma, papierkorbTage: Number(e.target.value) || 14 })}
              />
              <span className="text-xs text-neutral-400">Tage — gelöschte Mails + Entwürfe sind so lange wiederherstellbar</span>
            </label>
            <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-600">
              LibreTranslate-URL:
              <Input
                className="h-8 w-72 text-xs"
                value={firma.libretranslateUrl ?? ""}
                onChange={(e) => setFirma({ ...firma, libretranslateUrl: e.target.value || null })}
                placeholder="http://praxiswerk-translate:5000"
              />
              <span className="text-xs text-neutral-400">selbst-gehostete Übersetzungs-Engine (leer = Standard-Container)</span>
            </label>
            <label className="block text-sm text-neutral-600">
              <span className="mb-1 block">DSGVO-Blockliste für Beleg-Import (kommagetrennt):</span>
              <textarea
                rows={3}
                className="w-full rounded-md border border-neutral-200 px-2 py-1.5 text-xs"
                value={firma.belegBlockliste ?? ""}
                onChange={(e) => setFirma({ ...firma, belegBlockliste: e.target.value || null })}
                placeholder="befund, diagnostik, laborbefund, anamnese, patient, arztbrief, therapieplan, zytokin, tumor, diagnose, medikationsplan"
              />
              <span className="text-xs text-neutral-400">Medizinische Dokumente mit diesen Stichworten werden nicht automatisch als Beleg angelegt (außer echte Rechnungs-Signale). Leer = Standardliste.</span>
            </label>
          </div>
        </div>
        {smtpTest.isSuccess && (
          <p className="mt-2 text-sm text-green-600">✓ Verbindung erfolgreich.</p>
        )}
        {smtpTest.error && (
          <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {smtpTest.error.message}
          </p>
        )}
        <p className="mt-2 text-xs text-neutral-400">
          Hinweis: Erst speichern, dann testen. Der Versand von Beleg-E-Mails an
          Kunden sollte auf einer eigenen Domain-Adresse erfolgen (Zustellbarkeit,
          Seriosität) — nicht über Freemailer.
        </p>
      </section>

      {/* ── DATEV-Export ── */}
      <section id="datev" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="mb-1 text-sm font-medium text-neutral-700">DATEV-Export (Buchungsstapel)</h2>
        <p className="mb-4 text-xs text-neutral-400">
          Die Werte erfragst du am besten kurz bei deinem Steuerberater (Berater-/Mandantennummer,
          Kontenrahmen, Erlöskonten). Sie stehen im Kopf jeder Export-Datei.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <Label>Beraternummer</Label>
            <Input
              value={firma.datevBeraternummer}
              onChange={(e) => setFirma({ ...firma, datevBeraternummer: e.target.value })}
              placeholder="z. B. 1234567"
            />
          </div>
          <div>
            <Label>Mandantennummer</Label>
            <Input
              value={firma.datevMandantennummer}
              onChange={(e) => setFirma({ ...firma, datevMandantennummer: e.target.value })}
              placeholder="z. B. 10001"
            />
          </div>
          <div>
            <Label>Kontenrahmen</Label>
            <Select
              value={firma.datevKontenrahmen}
              onValueChange={(v) => setFirma({ ...firma, datevKontenrahmen: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SKR03">SKR 03</SelectItem>
                <SelectItem value="SKR04">SKR 04</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Erlöskonto 19 %</Label>
            <Input
              value={firma.erloeskonto19}
              onChange={(e) => setFirma({ ...firma, erloeskonto19: e.target.value })}
            />
          </div>
          <div>
            <Label>Erlöskonto 7 %</Label>
            <Input
              value={firma.erloeskonto7}
              onChange={(e) => setFirma({ ...firma, erloeskonto7: e.target.value })}
            />
          </div>
          <div>
            <Label>Erlöskonto 0 % (steuerfrei)</Label>
            <Input
              value={firma.erloeskonto0}
              onChange={(e) => setFirma({ ...firma, erloeskonto0: e.target.value })}
            />
          </div>
          <div>
            <Label>Debitor-Startnummer</Label>
            <Input
              type="number"
              value={firma.debitorStartnummer}
              onChange={(e) =>
                setFirma({ ...firma, debitorStartnummer: Number(e.target.value) || 10000 })
              }
            />
          </div>
          <div>
            <Label>Kreditor-Startnummer</Label>
            <Input
              type="number"
              value={firma.kreditorStartnummer}
              onChange={(e) =>
                setFirma({ ...firma, kreditorStartnummer: Number(e.target.value) || 70000 })
              }
            />
          </div>
          <div>
            <Label>Standard-Aufwandskonto</Label>
            <Input
              value={firma.aufwandskontoDefault}
              onChange={(e) => setFirma({ ...firma, aufwandskontoDefault: e.target.value })}
              placeholder={firma.datevKontenrahmen === "SKR04" ? "z. B. 6305" : "z. B. 4900"}
            />
          </div>
          <div>
            <Label>Kanzlei-Adresse (für das Monatspaket)</Label>
            <Input
              type="email"
              value={firma.steuerberaterEmail}
              onChange={(e) => setFirma({ ...firma, steuerberaterEmail: e.target.value })}
              placeholder="buchhaltung@kanzlei.de"
            />
          </div>
        </div>
        <p className="mt-3 text-xs text-neutral-400">
          Der DATEV-Export (Buchungsstapel + Belegbilder) liegt jetzt in der <a href="/berichte" className="underline">Berichtszentrale</a>.
        </p>
      </section>

      {/* ── Kategorien (Kontierung) ── */}
      <div id="kategorien"><KategorienVerwaltung /></div>

      {/* ── E-Mail-Eingang ── */}
      <div id="mailkonten"><EmailEingang /></div>

      {/* ── Bankkonten ── */}
      <section id="bankkonten" className="rounded-lg border border-neutral-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-neutral-700">Bankkonten</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setBankForm(leereBank);
              setBankDialog(true);
            }}
          >
            <Plus className="mr-1 h-4 w-4" /> Konto hinzufügen
          </Button>
        </div>
                <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs text-neutral-500">
              <th className="px-2 py-2 font-medium">Bezeichnung</th>
              <th className="px-2 py-2 font-medium">Bank</th>
              <th className="px-2 py-2 font-medium">IBAN</th>
              <th className="px-2 py-2 font-medium">Status</th>
              <th className="px-2 py-2 text-right font-medium">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {(banken.data ?? []).map((b) => (
              <tr key={b.id} className="border-b border-neutral-100 last:border-0">
                <td className="px-2 py-2.5 font-medium">{b.bezeichnung}</td>
                <td className="px-2 py-2.5 text-neutral-600">{b.bankName}</td>
                <td className="px-2 py-2.5 font-mono text-xs text-neutral-600">
                  {b.iban.replace(/(.{4})/g, "$1 ").trim()}
                </td>
                <td className="px-2 py-2.5">
                  {b.istStandard && <Badge>Standard</Badge>}{" "}
                  {!b.aktiv && <Badge variant="secondary">inaktiv</Badge>}
                </td>
                <td className="px-2 py-2.5 text-right">
                  {!b.istStandard && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setStandard.mutate({ id: b.id })}
                    >
                      Als Standard
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setBankForm({
                        id: b.id,
                        bezeichnung: b.bezeichnung,
                        bankName: b.bankName,
                        kontoinhaber: b.kontoinhaber,
                        iban: b.iban,
                        bic: b.bic ?? "",
                      });
                      setBankDialog(true);
                    }}
                  >
                    Bearbeiten
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setAktiv.mutate({ id: b.id, aktiv: !b.aktiv })}
                  >
                    {b.aktiv ? "Deaktivieren" : "Aktivieren"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>

      <ModulSection />

      <AgentApiSection />

      {/* ── Nummernkreise ── */}
      <section id="nummernkreise" className="rounded-lg border border-neutral-200 bg-white p-5">
        <h2 className="mb-2 text-sm font-medium text-neutral-700">Nummernkreise</h2>
        <p className="mb-4 text-xs text-neutral-500">
          Zeigt die jeweils nächste vergebene Nummer. Korrektur nur aufwärts möglich
          (GoBD: keine Lücken, keine Rücksetzung).
        </p>
                <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs text-neutral-500">
              <th className="px-2 py-2 font-medium">Kreis</th>
              <th className="px-2 py-2 font-medium">Letzte Nummer</th>
              <th className="px-2 py-2 font-medium">Nächste Nummer</th>
              <th className="px-2 py-2 text-right font-medium">Korrektur</th>
            </tr>
          </thead>
          <tbody>
            {(sequenzen.data ?? []).map((s) => {
              const key = `${s.typ}-${s.jahr}`;
              const naechste =
                s.typ === "invoice"
                  ? `${s.jahr}-${String(s.letzteNummer + 1).padStart(3, "0")}`
                  : `ST/${String(s.letzteNummer + 1).padStart(4, "0")}`;
              return (
                <tr key={key} className="border-b border-neutral-100 last:border-0">
                  <td className="px-2 py-2.5 font-medium">
                    {s.typ === "invoice" ? `Rechnungen ${s.jahr}` : "Gutschriften"}
                  </td>
                  <td className="px-2 py-2.5 text-neutral-600">
                    {s.typ === "invoice"
                      ? `${s.jahr}-${String(s.letzteNummer).padStart(3, "0")}`
                      : `ST/${String(s.letzteNummer).padStart(4, "0")}`}
                  </td>
                  <td className="px-2 py-2.5 font-medium">{naechste}</td>
                  <td className="px-2 py-2.5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Input
                        className="w-28 text-right"
                        placeholder={String(s.letzteNummer + 1)}
                        value={seqWerte[key] ?? ""}
                        onChange={(e) =>
                          setSeqWerte({ ...seqWerte, [key]: e.target.value })
                        }
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!seqWerte[key]}
                        onClick={() =>
                          setSeq.mutate(
                            {
                              typ: s.typ as "invoice" | "credit_note",
                              jahr: s.jahr,
                              naechsteNummer: Number(seqWerte[key]),
                            },
                            {
                              onSuccess: () =>
                                setSeqWerte({ ...seqWerte, [key]: "" }),
                            },
                          )
                        }
                      >
                        Setzen
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        {setSeq.error && <p className="mt-2 text-sm text-red-600">{setSeq.error.message}</p>}
      </section>

      {/* ── Benutzerverwaltung (nur Admin sichtbar) ── */}
      <span id="benutzer" />
      <Benutzerverwaltung />

      {/* ── Bank-Dialog ── */}
      <Dialog open={bankDialog} onOpenChange={setBankDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {bankForm.id ? "Bankkonto bearbeiten" : "Neues Bankkonto"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Bezeichnung *</Label>
              <Input
                value={bankForm.bezeichnung}
                onChange={(e) =>
                  setBankForm({ ...bankForm, bezeichnung: e.target.value })
                }
                placeholder="z. B. Geschäftskonto"
              />
            </div>
            <div>
              <Label>Bank *</Label>
              <Input
                value={bankForm.bankName}
                onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                placeholder="z. B. SUMUP LIMITED"
              />
            </div>
            <div className="col-span-2">
              <Label>Kontoinhaber *</Label>
              <Input
                value={bankForm.kontoinhaber}
                onChange={(e) =>
                  setBankForm({ ...bankForm, kontoinhaber: e.target.value })
                }
              />
            </div>
            <div className="col-span-2">
              <Label>IBAN *</Label>
              <Input
                value={bankForm.iban}
                onChange={(e) => setBankForm({ ...bankForm, iban: e.target.value })}
                placeholder="IE55 SUMU 9903 6512 1193 01"
              />
            </div>
            <div>
              <Label>BIC</Label>
              <Input
                value={bankForm.bic}
                onChange={(e) => setBankForm({ ...bankForm, bic: e.target.value })}
              />
            </div>
          </div>
          {bankFehler && <p className="text-sm text-red-600">{bankFehler.message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setBankDialog(false)}>
              Abbrechen
            </Button>
            <Button
              onClick={bankAbsenden}
              disabled={
                !bankForm.bezeichnung ||
                !bankForm.bankName ||
                !bankForm.kontoinhaber ||
                !bankForm.iban
              }
            >
              Speichern
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Agent-API (Kimi Claw): Token, Autonomie-Stufe, Endpunkte, Aktions-Log. */
function AgentApiSection() {
  const utils = trpc.useUtils();
  const status = trpc.settings.agentStatus.useQuery();
  const erstellen = trpc.settings.agentTokenErstellen.useMutation({
    onSuccess: () => utils.settings.agentStatus.invalidate(),
  });
  const umschalten = trpc.settings.agentTokenUmschalten.useMutation({
    onSuccess: () => utils.settings.agentStatus.invalidate(),
  });
  const autonomie = trpc.settings.agentAutonomieSetzen.useMutation({
    onSuccess: () => utils.settings.agentStatus.invalidate(),
  });
  const pseudoUmschalten = trpc.settings.agentPseudonymSetzen.useMutation({
    onSuccess: () => utils.settings.agentStatus.invalidate(),
  });
  const tokenEinstellungen = trpc.settings.agentTokenEinstellungen.useMutation({
    onSuccess: () => utils.settings.agentStatus.invalidate(),
  });
  const [neuerName, setNeuerName] = useState("");
  const [frisch, setFrisch] = useState<string | null>(null);
  const host = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <section id="agent" className="rounded-lg border border-neutral-200 bg-white p-5">
      <h2 className="mb-2 text-sm font-medium text-neutral-700">Agent-API (Kimi Claw)</h2>
      <p className="mb-4 text-xs text-neutral-500">
        REST-Endpunkte unter <code>/api/agent/*</code> für externe Agenten. Token nur per
        Bearer — der Klartext wird bei der Anlage <strong>einmalig</strong> gezeigt.
      </p>

      {/* Autonomie-Stufe */}
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md bg-neutral-50 px-3 py-2">
        <span className="text-sm">Autonomie-Stufe:</span>
        {(["vorschlag", "vollautomatik"] as const).map((st) => (
          <Button
            key={st}
            size="sm"
            variant={status.data?.autonomie === st ? "default" : "outline"}
            onClick={() => autonomie.mutate({ stufe: st })}
          >
            {st === "vorschlag" ? "Vorschlag (empfohlen)" : "Vollautomatik"}
          </Button>
        ))}
        <span className="text-xs text-neutral-500">
          „Vorschlag“: Lesen + Entwürfe/Aufgaben. „Vollautomatik“: zusätzlich E-Mail-Versand.
          Umstellen, wenn die Vorschläge eine Weile korrekt waren.
        </span>
      </div>

      {/* Pseudonymisierung (DSGVO) */}
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-teal-200 bg-teal-50 px-3 py-2">
        <span className="text-sm">Pseudonymisierung (DSGVO):</span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => pseudoUmschalten.mutate({ aktiv: !(status.data?.pseudonym !== false) })}
          disabled={pseudoUmschalten.isPending}
        >
          {status.data?.pseudonym !== false ? "Aktiv — KI sieht Synonyme (K-0001)" : "Deaktiviert — KI sieht Klarnamen"}
        </Button>
        <span className="text-xs text-neutral-500">
          An: Kunden/Lieferanten erscheinen als K-/L-Nummern, Bank-Gegenstellen maskiert.
          Ergänzt keinen AVV mit dem KI-Anbieter und den VVT-Eintrag — siehe Bus-Notiz.
        </span>
      </div>

      {/* Neues Token */}
      <div className="mb-4 flex items-end gap-2">
        <div className="flex-1">
          <Label>Neues Token</Label>
          <Input
            value={neuerName}
            onChange={(e) => setNeuerName(e.target.value)}
            placeholder="Name, z. B. Kimi Claw Laptop"
          />
        </div>
        <Button
          disabled={neuerName.trim().length < 2 || erstellen.isPending}
          onClick={() =>
            erstellen.mutate({ name: neuerName.trim() }, {
              onSuccess: (d) => { setFrisch(d.token); setNeuerName(""); },
            })
          }
        >
          Erstellen
        </Button>
      </div>
      {frisch && (
        <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3">
          <p className="mb-1 text-sm font-medium text-amber-900">
            Token — jetzt einmalig kopieren, danach nie wieder sichtbar:
          </p>
          <code className="block break-all rounded bg-white px-2 py-1 text-xs">{frisch}</code>
          <Button variant="ghost" size="sm" className="mt-1" onClick={() => navigator.clipboard.writeText(frisch)}>
            Kopieren
          </Button>
        </div>
      )}

      {/* Token-Liste */}
      <table className="mb-4 w-full text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-left text-xs text-neutral-500">
            <th className="py-2 font-medium">Name</th>
            <th className="py-2 font-medium">Status</th>
            <th className="py-2 font-medium">Pseudonymisierung</th>
            <th className="py-2 font-medium">Vollautomatik</th>
            <th className="py-2 font-medium">Letzte Nutzung</th>
            <th className="py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {(status.data?.tokens ?? []).map((t) => (
            <tr key={t.id} className="border-b border-neutral-100 last:border-0">
              <td className="py-2">{t.name}</td>
              <td className="py-2">{t.aktiv ? "aktiv" : "deaktiviert"}</td>
              <td className="py-2">
                <select
                  aria-label={`Pseudonymisierung ${t.name}`}
                  className="rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs"
                  value={t.pseudonymisierung == null ? "instanz" : t.pseudonymisierung ? "pseudonym" : "klartext"}
                  onChange={(e) => tokenEinstellungen.mutate({
                    id: t.id,
                    pseudonymisierung: e.target.value === "instanz" ? null : e.target.value === "pseudonym",
                  })}
                >
                  <option value="instanz">Instanz-Standard</option>
                  <option value="pseudonym">Pseudonyme</option>
                  <option value="klartext">Klartext</option>
                </select>
              </td>
              <td className="py-2">
                <Button
                  size="sm"
                  variant={t.vollautomatik ? "default" : "outline"}
                  onClick={() => tokenEinstellungen.mutate({ id: t.id, vollautomatik: !t.vollautomatik })}
                >
                  {t.vollautomatik ? "erlaubt" : "gesperrt"}
                </Button>
              </td>
              <td className="py-2 text-neutral-500">
                {t.letzteNutzung ? new Date(t.letzteNutzung).toLocaleString("de-DE") : "noch nie"}
              </td>
              <td className="py-2 text-right">
                <Button variant="ghost" size="sm" onClick={() => umschalten.mutate({ id: t.id, aktiv: !t.aktiv })}>
                  {t.aktiv ? "Deaktivieren" : "Aktivieren"}
                </Button>
              </td>
            </tr>
          ))}
          {(status.data?.tokens ?? []).length === 0 && (
            <tr><td colSpan={6} className="py-2 text-neutral-400">Noch keine Tokens.</td></tr>
          )}
        </tbody>
      </table>

      {/* Endpunkt-Doku */}
      <details className="mb-4">
        <summary className="cursor-pointer text-sm font-medium text-neutral-700">Endpunkte (für Claw-Konfiguration)</summary>
        <pre className="mt-2 overflow-x-auto rounded-md bg-neutral-50 p-3 text-xs leading-relaxed">{`GET  ${host}/api/agent/status
GET  ${host}/api/agent/offene-rechnungen
GET  ${host}/api/agent/entwuerfe
GET  ${host}/api/agent/kunden-ohne-rechnung?tage=30
GET  ${host}/api/agent/mahnungen
GET  ${host}/api/agent/import-status
GET  ${host}/api/agent/aufgaben
POST ${host}/api/agent/aufgaben          {"text":"…"}
POST ${host}/api/agent/aufgaben/:id/erledigt
POST ${host}/api/agent/kunde             {"name":"…","email":"…"}
POST ${host}/api/agent/rechnung-entwurf  {"kunde":"Müller","items":[{"bezeichnung":"…","einzelpreis":"49.00"}]}
POST ${host}/api/agent/rechnung/:id/versenden   (nur Vollautomatik)
Header: Authorization: Bearer ax_…`}</pre>
      </details>

      {/* Letzte Aktionen */}
      <h3 className="mb-2 text-xs font-medium text-neutral-600">Letzte Agent-Aktionen</h3>
      <table className="w-full text-xs">
        <tbody>
          {(status.data?.letzteAktionen ?? []).map((a) => (
            <tr key={a.id} className="border-b border-neutral-100 last:border-0">
              <td className="py-1.5 text-neutral-500">{new Date(a.createdAt).toLocaleString("de-DE")}</td>
              <td className="py-1.5 font-medium">{a.aktion}</td>
              <td className="py-1.5 max-w-xs truncate text-neutral-500">{a.details ?? ""}</td>
            </tr>
          ))}
          {(status.data?.letzteAktionen ?? []).length === 0 && (
            <tr><td className="py-1.5 text-neutral-400">Noch keine Aktionen.</td></tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

/** Modul-Konfiguration: Features pro Instanz ein-/ausschalten. */
function ModulSection() {
  const utils = trpc.useUtils();
  const module = trpc.settings.moduleUebersicht.useQuery();
  const setzen = trpc.settings.modulSetzen.useMutation({
    onSuccess: () => {
      utils.settings.moduleUebersicht.invalidate();
      utils.settings.get.invalidate();
    },
  });

  return (
    <section id="module" className="rounded-lg border border-neutral-200 bg-white p-5">
      <h2 className="mb-2 text-sm font-medium text-neutral-700">Module</h2>
      <p className="mb-4 text-xs text-neutral-500">
        Features pro Instanz ein-/ausschalten — Sidebar und API folgen sofort.
        Deaktivieren löscht <strong>keine</strong> Daten; Wiederaktivieren stellt alles wieder her.
      </p>
      <div className="space-y-2">
        {(module.data ?? []).map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-3 rounded-md border border-neutral-200 px-3 py-2.5">
            <div>
              <div className="text-sm font-medium">{m.titel}</div>
              <div className="text-xs text-neutral-500">{m.beschreibung}</div>
            </div>
            <Button
              size="sm"
              variant={m.aktiv ? "default" : "outline"}
              disabled={setzen.isPending}
              onClick={() => setzen.mutate({ modul: m.id, aktiv: !m.aktiv })}
            >
              {m.aktiv ? "Aktiv" : "Deaktiviert"}
            </Button>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-neutral-400">
        Neue Module kommen per Update (Einstellungen → Update — sobald der Hub-Befehl steht).
      </p>
    </section>
  );
}
