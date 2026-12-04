import { useId, useState } from "react";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { SeitenEinstellung } from "@/components/SeitenEinstellung";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Search, Mail, Phone, Building2, Trash2, Pencil, Sparkles, Check, MapPin } from "lucide-react";

type KontaktTyp = "kontakt" | "kunde" | "lieferant" | "beides";
interface KontaktForm {
  id?: number;
  typ: KontaktTyp;
  name: string;
  vorname: string;
  zusatz: string;
  email: string;
  telefon: string;
  firma: string;
  strasse: string;
  hausnummer: string;
  plz: string;
  ort: string;
  land: string;
  ustIdNr: string;
  zahlungszielTage: string;
  kategorieId: string;
  debitornummer: string;
  kreditornummer: string;
  bemerkung: string;
}

const LEER: KontaktForm = {
  typ: "kontakt", name: "", vorname: "", zusatz: "", email: "", telefon: "", firma: "",
  strasse: "", hausnummer: "", plz: "", ort: "", land: "Deutschland", ustIdNr: "",
  zahlungszielTage: "", kategorieId: "", debitornummer: "", kreditornummer: "", bemerkung: "",
};

const TYP_LABEL: Record<KontaktTyp, string> = {
  kontakt: "Kontakt", kunde: "Kunde", lieferant: "Lieferant", beides: "Kunde + Lieferant",
};

function TextFeld({ label, wert, setzen, typ, placeholder }: {
  label: string; wert: string; setzen: (wert: string) => void; typ?: string; placeholder?: string;
}) {
  const id = useId();
  return <div><Label htmlFor={id}>{label}</Label><Input id={id} type={typ} value={wert} placeholder={placeholder} onChange={(e) => setzen(e.target.value)} /></div>;
}

function AdressenBereich({ kontaktId }: { kontaktId: number }) {
  const utils = trpc.useUtils();
  const adressen = trpc.kontakte.adressen.useQuery({ kontaktId });
  const [offen, setOffen] = useState(false);
  const [form, setForm] = useState({ bezeichnung: "Lieferadresse", name: "", zusatz: "", strasse: "", hausnummer: "", plz: "", ort: "", land: "Deutschland", bemerkung: "" });
  const anlegen = trpc.kontakte.adresseAnlegen.useMutation({
    onSuccess: () => {
      utils.kontakte.adressen.invalidate({ kontaktId });
      setOffen(false);
      setForm({ bezeichnung: "Lieferadresse", name: "", zusatz: "", strasse: "", hausnummer: "", plz: "", ort: "", land: "Deutschland", bemerkung: "" });
    },
  });
  const loeschen = trpc.kontakte.adresseLoeschen.useMutation({ onSuccess: () => utils.kontakte.adressen.invalidate({ kontaktId }) });
  const set = (feld: keyof typeof form) => (wert: string) => setForm((alt) => ({ ...alt, [feld]: wert }));

  return <div className="col-span-1 sm:col-span-2 rounded-lg border border-neutral-200 p-3">
    <div className="mb-3 flex items-center justify-between gap-2">
      <div><h3 className="text-sm font-semibold">Weitere Adressen</h3><p className="text-xs text-neutral-500">Zum Beispiel Liefer-, Rechnungs- oder Standortadressen.</p></div>
      <Button type="button" variant="outline" size="sm" onClick={() => setOffen(!offen)}><Plus className="mr-1 h-4 w-4" />Adresse</Button>
    </div>
    <div className="space-y-2">
      {(adressen.data ?? []).map((a) => <div key={a.id} className="flex items-start justify-between gap-2 rounded-md bg-neutral-50 p-2 text-sm">
        <div><div className="font-medium">{a.bezeichnung}{a.name ? ` · ${a.name}` : ""}</div>
          <div className="text-neutral-600">{a.strasse}{a.hausnummer ? ` ${a.hausnummer}` : ""}, {a.plz} {a.ort}{a.land ? `, ${a.land}` : ""}</div>
          {a.bemerkung && <div className="text-xs text-neutral-500">{a.bemerkung}</div>}</div>
        <Button type="button" variant="ghost" size="sm" className="text-red-600" onClick={() => confirm("Zusatzadresse löschen?") && loeschen.mutate({ id: a.id })}><Trash2 className="h-4 w-4" /></Button>
      </div>)}
      {adressen.data?.length === 0 && <p className="text-xs text-neutral-400">Keine Zusatzadressen vorhanden.</p>}
    </div>
    {offen && <div className="mt-3 grid grid-cols-1 gap-3 border-t border-neutral-200 pt-3 sm:grid-cols-2">
      <TextFeld label="Bezeichnung *" wert={form.bezeichnung} setzen={set("bezeichnung")} />
      <TextFeld label="Empfängername" wert={form.name} setzen={set("name")} />
      <div className="col-span-1 sm:col-span-2"><TextFeld label="Adresszusatz" wert={form.zusatz} setzen={set("zusatz")} /></div>
      <TextFeld label="Straße *" wert={form.strasse} setzen={set("strasse")} />
      <TextFeld label="Hausnummer" wert={form.hausnummer} setzen={set("hausnummer")} />
      <TextFeld label="PLZ *" wert={form.plz} setzen={set("plz")} />
      <TextFeld label="Ort *" wert={form.ort} setzen={set("ort")} />
      <div className="col-span-1 sm:col-span-2"><TextFeld label="Land" wert={form.land} setzen={set("land")} /></div>
      <div className="col-span-1 sm:col-span-2"><Label>Bemerkung</Label><Textarea value={form.bemerkung} onChange={(e) => set("bemerkung")(e.target.value)} rows={2} /></div>
      {anlegen.error && <p className="col-span-1 sm:col-span-2 text-sm text-red-600">{anlegen.error.message}</p>}
      <div className="col-span-1 sm:col-span-2 flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOffen(false)}>Abbrechen</Button>
        <Button type="button" disabled={!form.bezeichnung.trim() || !form.strasse.trim() || !form.plz.trim() || !form.ort.trim() || anlegen.isPending} onClick={() => anlegen.mutate({
          kontaktId, bezeichnung: form.bezeichnung, name: form.name || null, zusatz: form.zusatz || null,
          strasse: form.strasse, hausnummer: form.hausnummer || null, plz: form.plz, ort: form.ort,
          land: form.land || "Deutschland", bemerkung: form.bemerkung || null,
        })}>Adresse speichern</Button></div>
    </div>}
  </div>;
}

export default function Kontakte() {
  const utils = trpc.useUtils();
  const [q, setQ] = useState("");
  const [typFilter, setTypFilter] = useState<"alle" | KontaktTyp>("alle");
  const [inklArchivierte, setInklArchivierte] = useState(false);
  const [dialog, setDialog] = useState<KontaktForm | null>(null);
  const [extraktionOffen, setExtraktionOffen] = useState(false);
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const liste = trpc.kontakte.liste.useQuery({ q: q || undefined, typ: typFilter === "alle" ? undefined : typFilter, inklArchivierte });
  const kategorien = trpc.kontierung.kategorien.useQuery();
  const vorschau = trpc.kontakte.extraktionVorschau.useQuery({}, { enabled: extraktionOffen });
  const aktualisieren = trpc.kontakte.aktualisieren.useMutation({ onSuccess: () => { utils.kontakte.liste.invalidate(); setDialog(null); } });
  const anlegen = trpc.kontakte.anlegen.useMutation({ onSuccess: () => { utils.kontakte.liste.invalidate(); setDialog(null); } });
  const archivieren = trpc.kontakte.loeschen.useMutation({ onSuccess: () => utils.kontakte.liste.invalidate() });
  const uebernehmen = trpc.kontakte.extraktionUebernehmen.useMutation({ onSuccess: () => { utils.kontakte.liste.invalidate(); vorschau.refetch(); setAuswahl(new Set()); } });

  const bearbeiten = (k: NonNullable<typeof liste.data>[number]) => setDialog({
    id: k.id, typ: k.typ, name: k.name, vorname: k.vorname ?? "", zusatz: k.zusatz ?? "",
    email: k.email ?? "", telefon: k.telefon ?? "", firma: k.firma ?? "", strasse: k.strasse ?? "",
    hausnummer: k.hausnummer ?? "", plz: k.plz ?? "", ort: k.ort ?? "", land: k.land,
    ustIdNr: k.ustIdNr ?? "", zahlungszielTage: k.zahlungszielTage == null ? "" : String(k.zahlungszielTage),
    kategorieId: k.kategorieId == null ? "" : String(k.kategorieId),
    debitornummer: k.debitornummer == null ? "" : String(k.debitornummer),
    kreditornummer: k.kreditornummer == null ? "" : String(k.kreditornummer),
    bemerkung: k.bemerkung ?? k.notiz ?? "",
  });

  const speichern = () => {
    if (!dialog) return;
    const daten = {
      typ: dialog.typ, name: dialog.name, vorname: dialog.vorname || null, zusatz: dialog.zusatz || null,
      email: dialog.email || null, telefon: dialog.telefon || null, firma: dialog.firma || null,
      strasse: dialog.strasse || null, hausnummer: dialog.hausnummer || null, plz: dialog.plz || null,
      ort: dialog.ort || null, land: dialog.land || "Deutschland", ustIdNr: dialog.ustIdNr || null,
      zahlungszielTage: dialog.zahlungszielTage ? Number(dialog.zahlungszielTage) : null,
      kategorieId: dialog.kategorieId ? Number(dialog.kategorieId) : null,
      debitornummer: dialog.debitornummer ? Number(dialog.debitornummer) : null,
      kreditornummer: dialog.kreditornummer ? Number(dialog.kreditornummer) : null,
      bemerkung: dialog.bemerkung || null,
    };
    if (dialog.id) aktualisieren.mutate({ id: dialog.id, ...daten }); else anlegen.mutate(daten);
  };
  const set = (feld: keyof KontaktForm) => (wert: string) => setDialog((alt) => alt ? { ...alt, [feld]: wert } : alt);

  return <div>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-semibold tracking-tight">Kontaktstamm</h1>
      <SeitenEinstellung bereich="mailkonten" titel="Mail-Konten" />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-neutral-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, E-Mail, Ort …" className="w-56 pl-8" /></div>
        <Select value={typFilter} onValueChange={(v) => setTypFilter(v as "alle" | KontaktTyp)}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="alle">Alle Typen</SelectItem>{Object.entries(TYP_LABEL).map(([wert, label]) => <SelectItem key={wert} value={wert}>{label}</SelectItem>)}</SelectContent></Select>
        <Button variant="outline" onClick={() => { setExtraktionOffen(true); setAuswahl(new Set()); }}><Sparkles className="mr-1.5 h-4 w-4" />Aus Mails extrahieren</Button>
        <Button onClick={() => setDialog({ ...LEER })}><Plus className="mr-1.5 h-4 w-4" />Neuer Kontakt</Button>
      </div>
    </div>
    <label className="mb-4 flex w-fit items-center gap-2 text-sm text-neutral-600"><input type="checkbox" checked={inklArchivierte} onChange={(e) => setInklArchivierte(e.target.checked)} />Archivierte anzeigen</label>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {(liste.data ?? []).map((k) => <div key={k.id} className="rounded-lg border border-neutral-200 bg-white p-4 hover:shadow-sm">
        <div className="mb-2 flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="truncate font-semibold">{k.name}</h3>{k.vorname && <div className="text-xs text-neutral-500">{k.vorname}</div>}</div><div className="flex shrink-0 gap-1"><Badge variant={k.typ === "kontakt" ? "secondary" : "default"}>{TYP_LABEL[k.typ]}</Badge>{k.archiviert && <Badge variant="outline">archiviert</Badge>}</div></div>
        <div className="space-y-1 text-sm text-neutral-600">
          {k.email && <div className="flex items-center gap-1.5 truncate"><Mail className="h-3.5 w-3.5 shrink-0 text-neutral-400" /><a href={`mailto:${k.email}`} className="truncate text-teal-700 hover:underline">{k.email}</a></div>}
          {k.telefon && <div className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 text-neutral-400" /><span>{k.telefon}</span></div>}
          {k.firma && <div className="flex items-center gap-1.5 truncate"><Building2 className="h-3.5 w-3.5 text-neutral-400" /><span>{k.firma}</span></div>}
          {(k.strasse || k.plz || k.ort) && <div className="flex items-start gap-1.5"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" /><span>{[k.strasse, k.hausnummer].filter(Boolean).join(" ")}{k.strasse && ", "}{k.plz} {k.ort}</span></div>}
          {k.bemerkung && <p className="line-clamp-2 text-xs text-neutral-400">{k.bemerkung}</p>}
        </div>
        <div className="mt-3 flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => bearbeiten(k)}><Pencil className="mr-1 h-4 w-4" />Bearbeiten</Button>
          {k.archiviert
            ? <Button variant="ghost" size="sm" onClick={() => aktualisieren.mutate({ id: k.id, archiviert: false })}>Reaktivieren</Button>
            : <Button variant="ghost" size="sm" className="text-red-600" onClick={() => confirm(`Kontakt „${k.name}“ archivieren? Belege und IDs bleiben erhalten.`) && archivieren.mutate({ id: k.id })}><Trash2 className="mr-1 h-4 w-4" />Archivieren</Button>}
        </div>
      </div>)}
    </div>
    {(liste.data ?? []).length === 0 && !liste.isLoading && <p className="rounded-lg border border-dashed border-neutral-300 bg-white p-8 text-center text-sm text-neutral-400">Keine Kontakte gefunden.</p>}

    {dialog && <Dialog open onOpenChange={(o) => !o && setDialog(null)}><DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{dialog.id ? "Kontakt bearbeiten" : "Neuer Kontakt"}</DialogTitle></DialogHeader>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><Label>Typ</Label><Select value={dialog.typ} onValueChange={(v) => setDialog({ ...dialog, typ: v as KontaktTyp })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(TYP_LABEL).map(([wert, label]) => <SelectItem key={wert} value={wert}>{label}</SelectItem>)}</SelectContent></Select></div>
        <TextFeld label="Name / Firma *" wert={dialog.name} setzen={set("name")} />
        <TextFeld label="Vorname / Ansprechpartner" wert={dialog.vorname} setzen={set("vorname")} />
        <TextFeld label="Firma (falls abweichend)" wert={dialog.firma} setzen={set("firma")} />
        <TextFeld label="E-Mail" wert={dialog.email} setzen={set("email")} typ="email" />
        <TextFeld label="Telefon" wert={dialog.telefon} setzen={set("telefon")} />
        <div className="col-span-1 sm:col-span-2"><TextFeld label="Adresszusatz" wert={dialog.zusatz} setzen={set("zusatz")} placeholder="z. Hd. …, c/o …" /></div>
        <TextFeld label="Straße" wert={dialog.strasse} setzen={set("strasse")} />
        <TextFeld label="Hausnummer" wert={dialog.hausnummer} setzen={set("hausnummer")} />
        <TextFeld label="PLZ" wert={dialog.plz} setzen={set("plz")} />
        <TextFeld label="Ort" wert={dialog.ort} setzen={set("ort")} />
        <div className="col-span-1 sm:col-span-2"><TextFeld label="Land" wert={dialog.land} setzen={set("land")} /></div>
        <TextFeld label="USt-IdNr." wert={dialog.ustIdNr} setzen={set("ustIdNr")} />
        {(dialog.typ === "kunde" || dialog.typ === "beides") && <TextFeld label="Zahlungsziel (Tage)" wert={dialog.zahlungszielTage} setzen={set("zahlungszielTage")} typ="number" />}
        {(dialog.typ === "lieferant" || dialog.typ === "beides") && <div><Label>Standard-Kategorie</Label><Select value={dialog.kategorieId || "0"} onValueChange={(v) => setDialog({ ...dialog, kategorieId: v === "0" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="0">— keine —</SelectItem>{(kategorien.data ?? []).map((kat) => <SelectItem key={kat.id} value={String(kat.id)}>{kat.name}{kat.konto ? ` (${kat.konto})` : ""}</SelectItem>)}</SelectContent></Select></div>}
        {(dialog.typ === "kunde" || dialog.typ === "beides") && <TextFeld label="Debitornummer" wert={dialog.debitornummer} setzen={set("debitornummer")} typ="number" />}
        {(dialog.typ === "lieferant" || dialog.typ === "beides") && <TextFeld label="Kreditornummer" wert={dialog.kreditornummer} setzen={set("kreditornummer")} typ="number" />}
        <div className="col-span-1 sm:col-span-2"><Label>Bemerkung (intern)</Label><Textarea value={dialog.bemerkung} onChange={(e) => setDialog({ ...dialog, bemerkung: e.target.value })} rows={3} /></div>
        {dialog.id && <AdressenBereich kontaktId={dialog.id} />}
      </div>
      {(anlegen.error ?? aktualisieren.error) && <p className="text-sm text-red-600">{(anlegen.error ?? aktualisieren.error)?.message}</p>}
      <DialogFooter><Button variant="ghost" onClick={() => setDialog(null)}>Abbrechen</Button><Button onClick={speichern} disabled={!dialog.name.trim() || anlegen.isPending || aktualisieren.isPending}>Speichern</Button></DialogFooter>
    </DialogContent></Dialog>}

    {extraktionOffen && <Dialog open onOpenChange={(o) => !o && setExtraktionOffen(false)}><DialogContent className="flex max-h-[90vh] w-[95vw] max-w-2xl flex-col overflow-y-auto"><DialogHeader><DialogTitle>Kontakte aus Mail-Absendern extrahieren</DialogTitle></DialogHeader>
      <p className="text-xs text-neutral-500">Serverseitige Extraktion aus Absender-Metadaten, ohne Mail-Inhalte. Wähle aus, was übernommen werden soll:</p>
      {vorschau.isLoading && <p className="text-sm text-neutral-400">Analysiere …</p>}
      {vorschau.data && <><div className="mb-2 flex items-center justify-between text-sm"><span>{vorschau.data.anzahl} Absender gefunden · <strong>{vorschau.data.neu} neu</strong></span><div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setAuswahl(new Set(vorschau.data!.kandidaten.filter((k) => !k.bereitsVorhanden).map((k) => k.email)))}>Alle neuen</Button><Button variant="ghost" size="sm" onClick={() => setAuswahl(new Set())}>Keine</Button></div></div>
        <div className="max-h-80 space-y-1 overflow-y-auto rounded-md border border-neutral-200 p-2">{vorschau.data.kandidaten.map((k) => <label key={k.email} className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${k.bereitsVorhanden ? "opacity-40" : "hover:bg-neutral-50 cursor-pointer"}`}><input type="checkbox" className="h-4 w-4" disabled={k.bereitsVorhanden} checked={auswahl.has(k.email)} onChange={(e) => { const neu = new Set(auswahl); if (e.target.checked) neu.add(k.email); else neu.delete(k.email); setAuswahl(neu); }} /><span className="w-52 truncate font-medium">{k.name}</span><span className="min-w-0 flex-1 truncate text-neutral-500">{k.email}</span><span className="text-xs text-neutral-400">{k.mailAnzahl}×</span>{k.bereitsVorhanden && <Badge variant="outline">vorhanden</Badge>}</label>)}</div></>}
      {uebernehmen.error && <p className="text-sm text-red-600">{uebernehmen.error.message}</p>}
      <DialogFooter><Button variant="ghost" onClick={() => setExtraktionOffen(false)}>Schließen</Button><Button disabled={auswahl.size === 0 || uebernehmen.isPending} onClick={() => { const kandidaten = (vorschau.data?.kandidaten ?? []).filter((k) => auswahl.has(k.email)).map((k) => ({ email: k.email, name: k.name })); uebernehmen.mutate({ kandidaten }); }}><Check className="mr-1.5 h-4 w-4" />{auswahl.size} übernehmen</Button></DialogFooter>
    </DialogContent></Dialog>}
  </div>;
}
