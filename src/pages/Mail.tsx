import { heuteLokal } from "@/lib/format";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  RefreshCw, Search, Paperclip, Brain, Settings2, X, Pencil, Printer, Star, PinOff,
  Reply, ExternalLink, Plus, Trash2, ToggleLeft, ToggleRight, MailPlus, UserPlus, Copy, ChevronDown, Languages,
} from "lucide-react";
import { Link } from "react-router";
import { MailVerfassen, VerfassenSchliessenDialog, type VerfassenStart } from "./MailVerfassen";
import { AnhangVorschauDialog } from "@/components/AnhangVorschauDialog";
import { SplitButton } from "@/components/SplitButton";
import { SeitenEinstellung } from "@/components/SeitenEinstellung";
import { ladeWeiterleitungsAnhaenge } from "@/lib/mailWeiterleitung";

function datumFmt(d: string | Date | null): string {
  if (!d) return "—";
  const dt = new Date(d);
  const heute = new Date().toDateString();
  if (dt.toDateString() === heute) return dt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return dt.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

type FilterWahl = "alle" | "ungelesen" | "gelesen" | "markiert" | "gesendet" | "empfangen";
type SortWahl = "datum_desc" | "datum_asc" | "absender_asc" | "absender_desc" | "groesse_desc" | "groesse_asc";

type Tab =
  | { typ: "mail"; id: number; betreff: string }
  | { typ: "verfassen"; schluessel: number; start: VerfassenStart };

function ladeBreite(key: string, fallback: number): number {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
}

function nutzeBreite(key: string, fallback: number, min: number, max: number) {
  const [breite, setBreite] = useState(() => Math.min(max, Math.max(min, ladeBreite(key, fallback))));
  const set = (v: number) => {
    const n = Math.min(max, Math.max(min, v));
    setBreite(n);
    localStorage.setItem(key, String(n));
  };
  return [breite, set] as const;
}

/** Stabiler Tab-Vergleich (Keep-alive macht Objekt-Identität fragil). */
function gleicherTab(a: Tab, b: Tab): boolean {
  return a.typ === "mail" && b.typ === "mail" ? a.id === b.id : a.typ === "verfassen" && b.typ === "verfassen" && a.schluessel === b.schluessel;
}

function Resizer({ onDrag }: { onDrag: (dx: number) => void }) {
  const start = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const bewegen = (ev: MouseEvent) => onDrag(ev.clientX - startX);
    const ende = () => {
      window.removeEventListener("mousemove", bewegen);
      window.removeEventListener("mouseup", ende);
    };
    window.addEventListener("mousemove", bewegen);
    window.addEventListener("mouseup", ende);
  };
  return (
    <div
      onMouseDown={start}
      className="w-1.5 shrink-0 cursor-col-resize rounded bg-neutral-200 hover:bg-teal-400 transition-colors"
      title="Breite ziehen"
    />
  );
}

export default function MailPostfach() {
  const postfaecher = trpc.postfach.postfaecher.useQuery();
  const [linksBreite, setLinksBreite] = nutzeBreite("mail-spalte-links", 240, 160, 380);
  const [listeBreite, setListeBreite] = nutzeBreite("mail-spalte-liste", 400, 280, 640);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [aktiv, setAktiv] = useState<Tab | null>(null);
  const [abschlussAktion, setAbschlussAktion] = useState<"loeschen" | "entwurf" | "senden" | "aenderungVerwerfen" | null>(null);
  const [aktionZiel, setAktionZiel] = useState<number | null>(null); // schluessel des Verfassen-Tabs
  const [schliessenDialog, setSchliessenDialog] = useState<number | null>(null);
  const [vorschau, setVorschau] = useState<number | null>(null);
  const [kontoId, setKontoId] = useState<number | null>(null);
  const [ordner, setOrdner] = useState<string | null>(null);
  // Toolbar-State (fester Block oben, unabhaengig von Spaltenbreite)
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<FilterWahl>("alle");
  const [sortWahl, setSortWahl] = useState<SortWahl>("datum_desc");
  const [seite, setSeite] = useState(1);
  const [fehlerPopup, setFehlerPopup] = useState(false);
  const [vollbild, setVollbild] = useState(false);
  // v1.21.5: Live-Zustände der Verfassen-Tabs (Dirty-Flag + Inhalt fürs Lösen)
  const verfassenZustaende = useRef(new Map<number, VerfassenStart & { unsaved: boolean }>());
  const utils = trpc.useUtils();

  const oeffneTab = (id: number, betreff: string) => {
    const vorhanden = tabs.find((x) => x.typ === "mail" && x.id === id);
    if (vorhanden) { setAktiv(vorhanden); return; }
    const tab: Tab = { typ: "mail", id, betreff };
    setTabs((t) => [...t, tab]);
    setAktiv(tab);
  };
  const oeffneVerfassen = (start: VerfassenStart) => {
    const tab: Tab = { typ: "verfassen", schluessel: Date.now(), start };
    setTabs((t) => [...t, tab]);
    setAktiv(tab);
  };
  const schliesseTab = (tab: Tab) => {
    if (tab.typ === "verfassen") {
      // v1.21.5: Nur fragen, wenn es UNGESPEICHERTE Änderungen gibt —
      // ein unveränderter gespeicherter Entwurf schließt ohne Dialog.
      const z = verfassenZustaende.current.get(tab.schluessel);
      if (z?.unsaved) { setSchliessenDialog(tab.schluessel); return; }
      verfassenZustaende.current.delete(tab.schluessel);
      setTabs((t) => t.filter((x) => !gleicherTab(x, tab)));
      if (aktiv && gleicherTab(aktiv, tab)) setAktiv(null);
      return;
    }
    setTabs((t) => t.filter((x) => !gleicherTab(x, tab)));
    if (aktiv && gleicherTab(aktiv, tab)) setAktiv(null);
  };

  /** v1.21.5: Lösen = ECHTES Browser-Fenster. Der Tab wandert komplett —
   *  Entwurf wird vorher gespeichert, das Popup lädt ihn frisch vom Server.
   *  Beim Schließen des Popups landet er wieder als Tab hier (Storage-Signal). */
  const loeseFenster = async (t: Tab) => {
    if (t.typ === "mail") {
      window.open(`/mail-fenster?typ=mail&id=${t.id}`, "_blank", "width=1100,height=850");
      setTabs((alle) => alle.filter((x) => !gleicherTab(x, t)));
      if (aktiv && gleicherTab(aktiv, t)) setAktiv(null);
      return;
    }
    const z = verfassenZustaende.current.get(t.schluessel) ?? { ...t.start, unsaved: true };
    try {
      const r = await utils.client.postfach.entwurfSpeichern.mutate({
        id: z.entwurfId ?? undefined,
        empfaenger: z.empfaenger ?? "", cc: z.cc ?? "", bcc: z.bcc ?? "",
        kontoId: z.kontoId ?? undefined, betreff: z.betreff ?? "",
        text: z.html ?? "", anhaenge: z.anhaenge?.length ? z.anhaenge : undefined,
      });
      const w = window.open(`/mail-fenster?typ=verfassen&id=${r.id}`, "_blank", "width=1100,height=850");
      if (!w) { setFehlerPopup(true); return; }
      verfassenZustaende.current.delete(t.schluessel);
      setTabs((alle) => alle.filter((x) => !gleicherTab(x, t)));
      if (aktiv && gleicherTab(aktiv, t)) setAktiv(null);
      utils.postfach.entwuerfe.invalidate();
    } catch (e) {
      alert(`Fenster konnte nicht gelöst werden: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // Escape schließt die Vollbild-Vorschau (v1.22.3)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setVollbild(false); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  // Rückkehr aus dem gelösten Fenster: Entwurf/Mail wieder als Tab öffnen
  useEffect(() => {
    const beiStorage = (ev: StorageEvent) => {
      if (ev.key !== "rewawi-mailfenster" || !ev.newValue) return;
      try {
        const d = JSON.parse(ev.newValue) as { typ?: string; id?: number; aktion?: string };
        if (d.aktion === "zurueck" && d.typ === "verfassen" && d.id) {
          utils.postfach.entwurfEinzel.fetch({ id: d.id }).then((e) => {
            let anhaengeParsed: { dateiname: string; base64: string; mime: string }[] = [];
            try { anhaengeParsed = e.anhaenge ? JSON.parse(e.anhaenge) : []; } catch { /* egal */ }
            oeffneVerfassen({
              empfaenger: e.empfaenger ?? "", cc: e.cc ?? "", bcc: e.bcc ?? "",
              betreff: e.betreff ?? "", html: e.text ?? "<p><br></p>",
              kontoId: e.kontoId ?? null, entwurfId: e.id, anhaenge: anhaengeParsed,
            });
          }).catch(() => undefined);
          utils.postfach.entwuerfe.invalidate();
        }
        if (d.aktion === "zurueck" && d.typ === "mail" && d.id) oeffneTab(d.id, "");
        if (d.aktion === "geschlossen") { utils.postfach.entwuerfe.invalidate(); utils.postfach.liste.invalidate(); }
      } catch { /* ungültiges Signal ignorieren */ }
    };
    window.addEventListener("storage", beiStorage);
    return () => window.removeEventListener("storage", beiStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs]);

  // Konsistenz-Wache: aktiv darf nie auf einen nicht mehr existierenden Tab zeigen
  useEffect(() => {
    if (!aktiv) return;
    const existiert = tabs.some((t) =>
      aktiv.typ === "mail" ? t.typ === "mail" && t.id === aktiv.id : t.typ === "verfassen" && t.schluessel === aktiv.schluessel,
    );
    if (!existiert) setAktiv(null);
  }, [tabs, aktiv]);

  return (
    <div className="flex h-[calc(100vh-3.5rem)] gap-3">
      {/* ── Spalte 1: Konten + Ordner + Regeln (Office-Stil) ── */}
      <div style={{ width: linksBreite }} className="shrink-0">
        <Seitenleiste
          kontoId={kontoId} setKontoId={(v) => { setKontoId(v); setOrdner(null); }}
          ordner={ordner} setOrdner={setOrdner}
          onVerfassen={() => oeffneVerfassen({ kontoId })}
          onEntwurfOeffnen={(e) => oeffneVerfassen({
            empfaenger: e.empfaenger ?? "", cc: e.cc ?? "", bcc: e.bcc ?? "",
            betreff: e.betreff ?? "", html: e.text ?? "<p><br></p>",
            kontoId: e.kontoId ?? kontoId, entwurfId: e.id,
            anhaenge: e.anhaengeParsed,
          })}
          onGesendetKopie={(e) => oeffneVerfassen({
            // Versand-Beleg bleibt unangetastet: immer als KOPIE öffnen (neuer Entwurf)
            empfaenger: e.empfaenger ?? "", cc: e.cc ?? "", bcc: e.bcc ?? "",
            betreff: e.betreff ?? "", html: e.text ?? "<p><br></p>",
            kontoId: e.kontoId ?? kontoId, entwurfId: null,
            anhaenge: e.anhaengeParsed,
          })}
        />
      </div>
      <Resizer onDrag={(dx) => setLinksBreite(linksBreite + dx)} />

      {/* ── Mitte + Rechts: Tabs ODER Liste+Vorschau ── */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-2 flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => setAktiv(null)}
            className={`shrink-0 rounded-t-md border border-b-0 px-3 py-1.5 text-sm ${aktiv === null ? "border-neutral-300 bg-white font-medium" : "border-transparent bg-neutral-100 text-neutral-500 hover:bg-neutral-200"}`}
          >
            Postfach
          </button>
          {/* #175: Der obere Verfassen-Tab ist weg — Verfassen läuft über den „Mail schreiben"-Button in der Sidebar */}
          {tabs.map((t) => {
            const istAktiv = aktiv === t;
            const label = t.typ === "mail" ? (t.betreff || "(kein Betreff)") : "✉ Verfassen";
            const key = t.typ === "mail" ? `m${t.id}` : `v${t.schluessel}`;
            return (
              <div
                key={key}
                className={`flex shrink-0 items-center gap-1 rounded-t-md border border-b-0 px-3 py-1.5 text-sm ${istAktiv ? "border-neutral-300 bg-white font-medium" : "border-transparent bg-neutral-100 text-neutral-500 hover:bg-neutral-200"}`}
              >
                <button onClick={() => setAktiv(t)} className="max-w-40 truncate" title={label}>{label}</button>
                <button
                  onClick={() => loeseFenster(t)}
                  className="rounded p-0.5 hover:bg-neutral-300"
                  title="Als eigenes Browser-Fenster lösen (Tab wandert ins Popup)"
                >
                  <PinOff className="h-3 w-3" />
                </button>
                <button onClick={() => schliesseTab(t)} className="rounded p-0.5 hover:bg-neutral-300"><X className="h-3 w-3" /></button>
              </div>
            );
          })}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <SeitenEinstellung bereich="mailkonten" titel="Mail-Konten" />
          </div>
        </div>

        {aktiv === null && (
          <div className="mb-2 flex items-center gap-1.5 overflow-x-auto rounded-lg border border-neutral-200 bg-white p-2">
            <Select value={kontoId === null ? "alle" : String(kontoId)} onValueChange={(v) => { setKontoId(v === "alle" ? null : Number(v)); setSeite(1); }}>
              <SelectTrigger className="h-8 w-28 shrink-0 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="alle">Alle Postfächer</SelectItem>
                {(postfaecher.data ?? []).map((k) => (
                  <SelectItem key={k.id} value={String(k.id)}>{k.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filter} onValueChange={(v) => { setFilter(v as FilterWahl); setSeite(1); }}>
              <SelectTrigger className="h-8 w-32 shrink-0 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="alle">Alle Mails</SelectItem>
                <SelectItem value="ungelesen">Ungelesen</SelectItem>
                <SelectItem value="gelesen">Gelesen</SelectItem>
                <SelectItem value="markiert">Markierte</SelectItem>
                <SelectItem value="empfangen">Empfangene</SelectItem>
                <SelectItem value="gesendet">Gesendete</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sortWahl} onValueChange={(v) => setSortWahl(v as SortWahl)}>
              <SelectTrigger className="h-8 w-36 shrink-0 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="datum_desc">Datum ↓</SelectItem>
                <SelectItem value="datum_asc">Datum ↑</SelectItem>
                <SelectItem value="absender_asc">Absender A–Z</SelectItem>
                <SelectItem value="absender_desc">Absender Z–A</SelectItem>
                <SelectItem value="groesse_desc">Größe ↓</SelectItem>
                <SelectItem value="groesse_asc">Größe ↑</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative min-w-[140px] flex-1">
              <Search className="absolute left-2.5 top-2 h-4 w-4 text-neutral-400" />
              <Input
                value={q}
                onChange={(e) => { setQ(e.target.value); setSeite(1); }}
                placeholder="Suche: Name, Betreff, Text · from:/to:/subject:/text: · has:attachment · before:/after:JJJJ-MM-TT"
                className={`h-8 pl-8 text-sm ${q.trim() ? "ring-2 ring-teal-400 border-teal-300" : ""}`}
              />
              {q.trim() && (
                <button
                  onClick={() => setQ("")}
                  title="Suche leeren"
                  className="absolute right-2 top-1.5 rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Liste + Vorschau (bleibt gemountet, nur versteckt) */}
        <div className={`relative min-h-0 flex-1 gap-3 ${aktiv === null ? "flex" : "hidden"}`}>
          {/* Spalte 2: Liste (mittig, Outlook) */}
          <div style={{ width: listeBreite }} className="shrink-0">
            <MailListe
              key={`${kontoId ?? "alle"}|${ordner ?? "alle"}`}
              kontoId={kontoId} ordner={ordner}
              vorschau={vorschau} onVorschau={setVorschau}
              q={q} filter={filter} sortWahl={sortWahl}
              seite={seite} setSeite={setSeite}
              onEntwurfKopie={(e) => oeffneVerfassen({
                empfaenger: e.empfaenger ?? "", cc: e.cc ?? "", bcc: e.bcc ?? "",
                betreff: e.betreff ?? "", html: e.text ?? "<p><br></p>",
                kontoId: e.kontoId ?? kontoId, entwurfId: null,
                anhaenge: e.anhaengeParsed,
              })}
            />
          </div>
          <Resizer onDrag={(dx) => setListeBreite(listeBreite + dx)} />
          {/* Spalte 3: Vorschau (rechts, Outlook-Lesefenster) */}
          {vorschau !== null && (
            <div className={vollbild ? "fixed inset-0 z-50 flex flex-col overflow-y-auto bg-white p-4" : "contents"}>
              {vollbild && (
                <div className="mb-2 flex justify-end">
                  <Button size="sm" variant="outline" onClick={() => setVollbild(false)}>Vollbild schließen (Esc)</Button>
                </div>
              )}
              <div className={vollbild ? "flex min-h-0 flex-1 flex-col" : "contents"}>
                <MailDetail
                  key={vorschau}
                  id={vorschau}
                  kompakt
                  onAntworten={oeffneVerfassen}
                  onTabOeffnen={oeffneTab}
                  onAusklappen={() => {
                    const m = vorschau;
                    oeffneTab(m, "");
                    setVorschau(null);
                    setVollbild(false);
                  }}
                  onSchliessen={() => { setVorschau(null); setVollbild(false); }}
                />
              </div>
            </div>
          )}
          {vorschau !== null && !vollbild && (
            <button
              className="absolute right-2 top-2 z-10 rounded-md border border-neutral-200 bg-white/90 px-2 py-1 text-xs text-neutral-500 hover:text-teal-700"
              title="Vorschau im Vollbild"
              onClick={() => setVollbild(true)}
            >
              ⛶ Vollbild
            </button>
          )}
        </div>

        {/* Angedockte Tabs: KEEP-ALIVE — alle bleiben gemountet (State/Scroll/Text bleibt),
            nur der aktive ist sichtbar. Gelöste Tabs leben als echte Browser-Fenster. */}
        {tabs.map((t) => {
          const istAktiv = aktiv !== null && (
            (aktiv.typ === "mail" && t.typ === "mail" && aktiv.id === t.id) ||
            (aktiv.typ === "verfassen" && t.typ === "verfassen" && aktiv.schluessel === t.schluessel)
          );
          const schluessel = t.typ === "mail" ? `m${t.id}` : `v${t.schluessel}`;
          return (
            <div key={schluessel} className={istAktiv ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              {t.typ === "mail" ? (
                <MailDetail id={t.id} kompakt={false} onAntworten={oeffneVerfassen} onTabOeffnen={oeffneTab} onZurueck={() => setAktiv(null)} />
              ) : (
                <MailVerfassen
                  start={t.start}
                  abschlussAktion={aktionZiel === t.schluessel ? abschlussAktion : null}
                  onZustand={(z) => { verfassenZustaende.current.set(t.schluessel, z); }}
                  onAktionErledigt={() => {
                    verfassenZustaende.current.delete(t.schluessel);
                    setTabs((alle) => alle.filter((x) => !gleicherTab(x, t)));
                    if (istAktiv) setAktiv(null);
                    setAbschlussAktion(null);
                    setAktionZiel(null);
                  }}
                />
              )}
            </div>
          );
        })}
      </div>

      {fehlerPopup && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-xl">
          Der Browser hat das Popup blockiert. Bitte Popups für diese Seite erlauben und erneut „Lösen" klicken.
          <button className="ml-2 font-medium underline" onClick={() => setFehlerPopup(false)}>OK</button>
        </div>
      )}

      {schliessenDialog !== null && (() => {
        const dlg = tabs.find((t) => t.typ === "verfassen" && t.schluessel === schliessenDialog);
        return dlg ? (
          <VerfassenSchliessenDialog
            istEntwurf={dlg.typ === "verfassen" && Boolean(dlg.start.entwurfId)}
            onWahl={(aktion) => { setAbschlussAktion(aktion); setAktionZiel(schliessenDialog); setSchliessenDialog(null); }}
            onAbbrechen={() => setSchliessenDialog(null)}
          />
        ) : null;
      })()}
    </div>
  );
}

/* ═══ Spalte 1
}

/* ═══ Spalte 1: Konten + Ordner + Regeln ═══ */
/* ── Postfach-Reihenfolge + Ordner-Favoriten (pro Gerät, localStorage) ── */
type OrdnerFavorit = { kontoId: number; kontoName: string; ordner: string };

function ladeJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function Seitenleiste({ kontoId, setKontoId, ordner, setOrdner, onVerfassen, onEntwurfOeffnen, onGesendetKopie }: {
  kontoId: number | null; setKontoId: (v: number | null) => void;
  ordner: string | null; setOrdner: (v: string | null) => void;
  onVerfassen: () => void;
  onEntwurfOeffnen: (e: EntwurfEintrag) => void;
  onGesendetKopie: (e: EntwurfEintrag) => void;
}) {
  const postfaecher = trpc.postfach.postfaecher.useQuery();
  const sync = trpc.postfach.syncJetzt.useMutation({ onSuccess: () => postfaecher.refetch() });
  const ordnerErstellen = trpc.postfach.ordnerErstellen.useMutation({ onSettled: () => postfaecher.refetch() });
  const ordnerUmbenennen = trpc.postfach.ordnerUmbenennen.useMutation({ onSettled: () => postfaecher.refetch() });
  const ordnerLoeschen = trpc.postfach.ordnerLoeschen.useMutation({ onSettled: () => postfaecher.refetch() });
  const [reihenfolge, setReihenfolge] = useState<number[]>(() => ladeJson("mail-konto-reihenfolge", []));
  const [favoriten, setFavoriten] = useState<OrdnerFavorit[]>(() => ladeJson("mail-ordner-favoriten", []));
  const [kontext, setKontext] = useState<{ x: number; y: number; fav: OrdnerFavorit } | null>(null);
  const [kontoKontext, setKontoKontext] = useState<{ x: number; y: number; kontoId: number; kontoName: string } | null>(null);
  const [dragKonto, setDragKonto] = useState<number | null>(null);
  // #128.5: Klappbare Ordner je Konto (Betterbird-Standard; Default: aktives Konto offen)
  const [aufgeklappt, setAufgeklappt] = useState<Record<number, boolean>>({});

  // Konten in gespeicherter Reihenfolge (unbekannte hinten anhängen)
  const kontenSortiert = [...(postfaecher.data ?? [])].sort((a, b) => {
    const ia = reihenfolge.indexOf(a.id);
    const ib = reihenfolge.indexOf(b.id);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  const speichereReihenfolge = (ids: number[]) => {
    setReihenfolge(ids);
    localStorage.setItem("mail-konto-reihenfolge", JSON.stringify(ids));
  };
  const verschiebeKonto = (vonId: number, aufId: number) => {
    const ids = kontenSortiert.map((k) => k.id).filter((id) => id !== vonId);
    ids.splice(ids.indexOf(aufId), 0, vonId);
    speichereReihenfolge(ids);
  };
  const speichereFavoriten = (liste: OrdnerFavorit[]) => {
    setFavoriten(liste);
    localStorage.setItem("mail-ordner-favoriten", JSON.stringify(liste));
  };
  const istFavorit = (kId: number, o: string) => favoriten.some((f) => f.kontoId === kId && f.ordner === o);
  const umschalteFavorit = (fav: OrdnerFavorit) => {
    speichereFavoriten(
      istFavorit(fav.kontoId, fav.ordner)
        ? favoriten.filter((f) => !(f.kontoId === fav.kontoId && f.ordner === fav.ordner))
        : [...favoriten, fav],
    );
  };

  return (
    <div className="h-full space-y-1 overflow-y-auto rounded-lg border border-neutral-200 bg-white p-3" onClick={() => { setKontext(null); setKontoKontext(null); }}>
      {/* #168: prominenter „Mail schreiben"-Button direkt über den Postfächern */}
      <Button className="mb-2 w-full" onClick={onVerfassen}>
        <Pencil className="mr-1.5 h-4 w-4" /> Mail schreiben
      </Button>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">Postfächer</span>
        <Link to="/einstellungen" title="Konten verwalten">
          <Settings2 className="h-3.5 w-3.5 text-neutral-400 hover:text-neutral-600" />
        </Link>
      </div>

      {/* ── Favoriten-Fächer (per Rechtsklick auf einen Ordner) ── */}
      {favoriten.length > 0 && (
        <div className="mb-2 rounded-md border border-amber-200 bg-amber-50/60 p-1.5">
          <span className="mb-1 flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-amber-700">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> Favoriten
          </span>
          {favoriten.map((f) => (
            <button
              key={`${f.kontoId}|${f.ordner}`}
              onClick={() => { setKontoId(f.kontoId); setOrdner(f.ordner); }}
              onContextMenu={(e) => { e.preventDefault(); setKontext({ x: e.clientX, y: e.clientY, fav: f }); }}
              className={`flex w-full items-center gap-1.5 truncate rounded px-2 py-1 text-left text-xs ${kontoId === f.kontoId && ordner === f.ordner ? "bg-amber-100 font-medium" : "hover:bg-amber-100/70"}`}
              title={`${f.kontoName} → ${f.ordner} (Rechtsklick: entfernen)`}
            >
              <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
              <span className="truncate">{f.ordner}</span>
              <span className="truncate text-amber-600/70">· {f.kontoName}</span>
            </button>
          ))}
        </div>
      )}

      <button
        onClick={() => setKontoId(null)}
        className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${kontoId === null ? "bg-neutral-100 font-medium" : "hover:bg-neutral-50"}`}
      >
        Alle Konten
      </button>
      {kontenSortiert.map((k) => (
        <div
          key={k.id}
          draggable
          onDragStart={() => setDragKonto(k.id)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); if (dragKonto !== null && dragKonto !== k.id) verschiebeKonto(dragKonto, k.id); setDragKonto(null); }}
          onDragEnd={() => setDragKonto(null)}
          className={dragKonto === k.id ? "opacity-40" : ""}
          title="Ziehen zum Umsortieren"
        >
          <div className="flex items-center gap-1">
            <button
              onClick={() => setAufgeklappt((a) => ({ ...a, [k.id]: !(a[k.id] ?? (kontoId === k.id)) }))}
              className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              title="Ordner ein-/ausklappen"
            >
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${(aufgeklappt[k.id] ?? (kontoId === k.id)) ? "" : "-rotate-90"}`} />
            </button>
            <button
              onClick={() => setKontoId(k.id)}
              onContextMenu={(e) => { e.preventDefault(); setKontext(null); setKontoKontext({ x: e.clientX, y: e.clientY, kontoId: k.id, kontoName: k.name }); }}
              className={`flex-1 cursor-grab truncate rounded-md px-2 py-1.5 text-left text-sm active:cursor-grabbing ${kontoId === k.id && !ordner ? "bg-neutral-100 font-medium" : "hover:bg-neutral-50"}`}
              title={`${k.benutzer} (Rechtsklick: Neuer Ordner)`}
            >
              {k.name}
            </button>
            <button
              title="Jetzt abrufen (alle Fächer)"
              disabled={sync.isPending}
              onClick={() => sync.mutate({ kontoId: k.id })}
              className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sync.isPending ? "animate-spin" : ""}`} />
            </button>
          </div>
          {(aufgeklappt[k.id] ?? (kontoId === k.id)) && k.ordner.map((o) => (
            <button
              key={o.name}
              onClick={() => setOrdner(ordner === o.name ? null : o.name)}
              onContextMenu={(e) => { e.preventDefault(); setKontext({ x: e.clientX, y: e.clientY, fav: { kontoId: k.id, kontoName: k.name, ordner: o.name } }); }}
              className={`ml-3 flex w-[calc(100%-12px)] items-center justify-between rounded-md px-2 py-1 text-left text-xs ${ordner === o.name ? "bg-neutral-100 font-medium" : "hover:bg-neutral-50 text-neutral-600"}`}
              title={`${o.name} (Rechtsklick: Favorit)`}
            >
              <span className="flex min-w-0 items-center gap-1 truncate">
                {istFavorit(k.id, o.name) && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />}
                <span className="truncate">{o.name}</span>
              </span>
              <span className="text-neutral-400">
                {o.ungelesen > 0 ? <Badge variant="default" className="text-[10px]">{o.ungelesen}</Badge> : o.anzahl > 0 ? o.anzahl : ""}
              </span>
            </button>
          ))}
          {k.letzterFehler && <p className="ml-3 mt-0.5 text-[10px] text-red-500" title={k.letzterFehler}>Abruffehler</p>}
        </div>
      ))}
      {(postfaecher.data ?? []).length === 0 && !postfaecher.isLoading && (
        <p className="px-2 py-4 text-xs text-neutral-400">
          Noch keine Konten — in den <Link to="/einstellungen" className="underline">Einstellungen</Link> anlegen.
        </p>
      )}
      <EntwuerfeSektion onOeffnen={onEntwurfOeffnen} />
      <AusgangSektion />
      <GesendetSektion onKopie={onGesendetKopie} />
      <PapierkorbSektion />
      <RegelnSektion />

      {/* ── Rechtsklick-Menü (Favoriten + Ordner-Aktionen) ── */}
      {kontext && (
        <div
          className="fixed z-50 rounded-md border border-neutral-200 bg-white py-1 shadow-xl"
          style={{ left: kontext.x, top: kontext.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-neutral-100"
            onClick={() => { umschalteFavorit(kontext.fav); setKontext(null); }}
          >
            <Star className={`h-3.5 w-3.5 ${istFavorit(kontext.fav.kontoId, kontext.fav.ordner) ? "fill-amber-400 text-amber-400" : "text-neutral-400"}`} />
            {istFavorit(kontext.fav.kontoId, kontext.fav.ordner) ? "Aus Favoriten entfernen" : "Zu Favoriten hinzufügen"}
          </button>
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-neutral-100"
            onClick={() => {
              const neu = window.prompt(`Ordner „${kontext.fav.ordner}" umbenennen in:`, kontext.fav.ordner);
              if (neu?.trim() && neu.trim() !== kontext.fav.ordner) {
                ordnerUmbenennen.mutate({ kontoId: kontext.fav.kontoId, alt: kontext.fav.ordner, neu: neu.trim() });
              }
              setKontext(null);
            }}
          >
            <Pencil className="h-3.5 w-3.5 text-neutral-400" /> Ordner umbenennen
          </button>
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-red-600 hover:bg-red-50"
            onClick={() => {
              if (window.confirm(`Ordner „${kontext.fav.ordner}" wirklich löschen? (Mails darin werden serverseitig mitgelöscht!)`)) {
                ordnerLoeschen.mutate({ kontoId: kontext.fav.kontoId, name: kontext.fav.ordner });
              }
              setKontext(null);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Ordner löschen
          </button>
        </div>
      )}

      {/* ── Rechtsklick-Menü (Konto: Neuer Ordner) ── */}
      {kontoKontext && (
        <div
          className="fixed z-50 rounded-md border border-neutral-200 bg-white py-1 shadow-xl"
          style={{ left: kontoKontext.x, top: kontoKontext.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-neutral-100"
            onClick={() => {
              const name = window.prompt(`Neuer Ordner in „${kontoKontext.kontoName}" (Unterordner mit /, z. B. INBOX/Buchhaltung):`, "");
              if (name?.trim()) ordnerErstellen.mutate({ kontoId: kontoKontext.kontoId, name: name.trim() });
              setKontoKontext(null);
            }}
          >
            <Plus className="h-3.5 w-3.5 text-neutral-400" /> Neuer Ordner …
          </button>
        </div>
      )}
    </div>
  );
}

/* ═══ Adress-Interaktion: Klick auf Absender/Empfänger ═══ */
function AdressChip({ name, adresse, onKlick }: {
  name: string | null; adresse: string; onKlick: (v: { name: string | null; adresse: string }) => void;
}) {
  return (
    <button
      onClick={() => onKlick({ name, adresse })}
      className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700 hover:bg-teal-100 hover:text-teal-800"
      title={`${adresse} — Aktionen anzeigen`}
    >
      {name ? `${name} ‹${adresse}›` : adresse}
    </button>
  );
}

function AdressDialog({ name, adresse, kontoId, onMail, onSchliessen }: {
  name: string | null; adresse: string; kontoId: number | null;
  onMail: (s: VerfassenStart) => void; onSchliessen: () => void;
}) {
  const utils = trpc.useUtils();
  const anlegen = trpc.kontakte.anlegen.useMutation();
  const [kontakt, setKontakt] = useState<{ id: number; name: string; firma: string | null; telefon: string | null } | "laden" | null>("laden");
  const [kopiert, setKopiert] = useState(false);
  const [erstellt, setErstellt] = useState<number | null>(null);

  useEffect(() => {
    let aktiv = true;
    utils.kontakte.liste.fetch({ q: adresse })
      .then((r) => { if (aktiv) setKontakt(r.find((k) => k.email?.toLowerCase() === adresse.toLowerCase()) ?? null); })
      .catch(() => aktiv && setKontakt(null));
    return () => { aktiv = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adresse]);

  const kopieren = async () => {
    try {
      await navigator.clipboard.writeText(adresse);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 1500);
    } catch {
      window.prompt("Adresse kopieren (Strg+C):", adresse); // HTTP-Fallback
    }
  };

  const kontaktErstellen = () => {
    anlegen.mutate(
      { name: name ?? adresse.split("@")[0], email: adresse },
      { onSuccess: (r) => { setErstellt(r.id); utils.kontakte.liste.invalidate(); } },
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={onSchliessen}>
      <div className="w-80 rounded-xl border border-neutral-200 bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-sm font-semibold">{name ?? adresse.split("@")[0]}</span>
          <button onClick={onSchliessen} className="rounded p-1 text-neutral-400 hover:bg-neutral-100"><X className="h-4 w-4" /></button>
        </div>
        <p className="mb-3 break-all text-xs text-neutral-500">{adresse}</p>

        {kontakt === "laden" ? (
          <p className="mb-3 text-xs text-neutral-400">Kartei wird geprüft …</p>
        ) : kontakt ? (
          <div className="mb-3 rounded-md bg-teal-50 p-2 text-xs">
            <p className="font-medium text-teal-800">Kontakt in der Kartei #{kontakt.id}</p>
            <p className="text-teal-700">{kontakt.name}{kontakt.firma ? ` · ${kontakt.firma}` : ""}{kontakt.telefon ? ` · ${kontakt.telefon}` : ""}</p>
            <Link to="/kontakte" className="mt-1 inline-block text-teal-700 underline">In Kartei öffnen</Link>
          </div>
        ) : erstellt ? (
          <p className="mb-3 rounded-md bg-green-50 p-2 text-xs text-green-800">Kontakt erstellt (#{erstellt}) — sichtbar in der Kartei.</p>
        ) : (
          <p className="mb-3 text-xs text-neutral-400">Noch kein Kontakt in der Kartei.</p>
        )}

        <div className="flex flex-col gap-1.5">
          <Button size="sm" onClick={() => { onMail({ kontoId, empfaenger: adresse, betreff: "", html: "<p><br></p>" }); onSchliessen(); }}>
            <MailPlus className="mr-1.5 h-4 w-4" /> Mail an {adresse.split("@")[0]}
          </Button>
          {!kontakt && !erstellt && kontakt !== "laden" && (
            <Button size="sm" variant="outline" onClick={kontaktErstellen} disabled={anlegen.isPending}>
              <UserPlus className="mr-1.5 h-4 w-4" /> Kontakt erstellen
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={kopieren}>
            <Copy className="mr-1.5 h-4 w-4" /> {kopiert ? "Kopiert ✓" : "Adresse kopieren"}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ═══ Entwürfe (inkl. KI-vorbereitete, Quelle „agent") ═══ */
interface EntwurfEintrag {
  id: number; empfaenger: string | null; cc: string | null; bcc: string | null;
  kontoId: number | null; betreff: string | null; text: string | null;
  anhaenge: string | null; quelle: string; updatedAt: string | Date;
  anhaengeParsed?: { dateiname: string; base64: string; mime: string }[];
}

function EntwuerfeSektion({ onOeffnen }: { onOeffnen: (e: EntwurfEintrag) => void }) {
  const entwuerfe = trpc.postfach.entwuerfe.useQuery(undefined, { refetchInterval: 30000 });
  const liste = ((entwuerfe.data ?? []) as (EntwurfEintrag & { status?: string })[]).filter(
    (e) => (e.status ?? "entwurf") === "entwurf",
  );
  if (liste.length === 0) return null;
  return (
    <div className="mt-3 border-t border-neutral-100 pt-2">
      <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">Entwürfe ({liste.length})</span>
      <div className="mt-1 space-y-0.5">
        {liste.map((e) => {
          let anhaengeParsed: EntwurfEintrag["anhaengeParsed"] = [];
          try { anhaengeParsed = e.anhaenge ? JSON.parse(e.anhaenge) : []; } catch { /* egal */ }
          return (
            <button
              key={e.id}
              onClick={() => onOeffnen({ ...e, anhaengeParsed })}
              className="w-full truncate rounded-md px-2 py-1.5 text-left text-xs hover:bg-teal-50"
              title={e.empfaenger ?? ""}
            >
              <span className="flex items-center gap-1.5">
                {e.quelle === "agent" && <Brain className="h-3 w-3 shrink-0 text-teal-600" />}
                <span className="truncate font-medium">{e.betreff || "(kein Betreff)"}</span>
                {(anhaengeParsed?.length ?? 0) > 0 && <span className="text-neutral-400">📎{anhaengeParsed!.length}</span>}
              </span>
              <span className="block truncate text-neutral-400">an {e.empfaenger || "—"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ═══ Ausgang (Zwischenpforte: Versand läuft / fehlgeschlagen) ═══ */
/** v1.21.7: Versendete Entwürfe = Versand-Belege (nichts geht mehr nach „Senden" verloren).
 *  Öffnen immer als Kopie — der Beleg selbst bleibt unverändert. */
function GesendetSektion({ onKopie }: { onKopie: (e: EntwurfEintrag) => void }) {
  const liste = trpc.postfach.entwuerfeGesendet.useQuery(undefined, { refetchInterval: 30000 });
  const [offen, setOffen] = useState(false);
  const eintraege = (liste.data ?? []) as EntwurfEintrag[];
  if (eintraege.length === 0) return null;
  return (
    <div className="mt-3 border-t border-neutral-100 pt-2">
      <button className="flex w-full items-center gap-1 text-xs font-medium uppercase tracking-wide text-teal-700" onClick={() => setOffen(!offen)}>
        <ChevronDown className={`h-3 w-3 transition-transform ${offen ? "" : "-rotate-90"}`} />
        Gesendet ({eintraege.length})
      </button>
      {offen && (
        <div className="mt-1 space-y-0.5">
          {eintraege.map((e) => {
            let anhaengeParsed: EntwurfEintrag["anhaengeParsed"] = [];
            try { anhaengeParsed = e.anhaenge ? JSON.parse(e.anhaenge) : []; } catch { /* egal */ }
            return (
              <button
                key={e.id}
                className="w-full rounded-md bg-teal-50/50 px-2 py-1.5 text-left text-xs hover:bg-teal-50"
                title={`Versendet ${new Date(e.updatedAt).toLocaleString("de-DE")} — als Kopie erneut verwenden`}
                onClick={() => onKopie({ ...e, anhaengeParsed })}
              >
                <span className="block truncate font-medium">{e.betreff || "(kein Betreff)"}</span>
                <span className="block truncate text-neutral-500">an {e.empfaenger || "—"} · {new Date(e.updatedAt).toLocaleDateString("de-DE")}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** v1.21.7: Papierkorb — weich gelöschte Mails + Entwürfe, mit Wiederherstellen. */
function PapierkorbSektion() {
  const utils = trpc.useUtils();
  const [offen, setOffen] = useState(false);
  const [bestaetigen, setBestaetigen] = useState<{ typ: "mail" | "entwurf"; id: number; betreff: string } | null>(null);
  const liste = trpc.postfach.papierkorb.useQuery(undefined, { refetchInterval: 30000 });
  const wiederherstellen = trpc.postfach.wiederherstellen.useMutation({
    onSuccess: () => { utils.postfach.papierkorb.invalidate(); utils.postfach.liste.invalidate(); utils.postfach.entwuerfe.invalidate(); utils.postfach.postfaecher.invalidate(); },
  });
  const endgueltig = trpc.postfach.endgueltigLoeschen.useMutation({
    onSuccess: () => { utils.postfach.papierkorb.invalidate(); },
  });
  const anzahl = (liste.data?.mails.length ?? 0) + (liste.data?.entwuerfe.length ?? 0);
  return (
    <div className="mt-3 border-t border-neutral-100 pt-2">
      <button
        className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium ${anzahl > 0 ? "text-neutral-700 hover:bg-neutral-100" : "text-neutral-400"}`}
        onClick={() => setOffen(true)}
        title="Weich gelöschte Mails und Entwürfe — wiederherstellen oder endgültig löschen"
      >
        <Trash2 className="h-3.5 w-3.5" /> Papierkorb{anzahl > 0 ? ` (${anzahl})` : ""}
      </button>
      <Dialog open={offen} onOpenChange={setOffen}>
        <DialogContent className="flex max-h-[80vh] max-w-2xl flex-col">
          <DialogHeader>
            <DialogTitle>Papierkorb</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-neutral-500">
            Gelöschte Mails und Entwürfe bleiben hier erhalten (Aufbewahrung: Einstellungen → Mail).
            „Wiederherstellen" holt sie zurück, „Endgültig löschen" entfernt sie auch vom Mailserver.
          </p>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {anzahl === 0 && <p className="py-8 text-center text-sm text-neutral-400">Der Papierkorb ist leer.</p>}
            {(liste.data?.entwuerfe ?? []).map((e) => (
              <div key={`e${e.id}`} className="flex items-center gap-2 rounded-md border border-neutral-100 px-3 py-2 text-sm">
                <Pencil className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.betreff || "(kein Betreff)"} <span className="text-xs text-neutral-400">(Entwurf)</span></span>
                  <span className="block truncate text-xs text-neutral-500">an {e.empfaenger || "—"} · gelöscht {e.geloeschtAm ? new Date(e.geloeschtAm).toLocaleString("de-DE") : "—"}</span>
                </div>
                <Button size="sm" variant="outline" disabled={wiederherstellen.isPending} onClick={() => wiederherstellen.mutate({ typ: "entwurf", id: e.id })}>Wiederherstellen</Button>
                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setBestaetigen({ typ: "entwurf", id: e.id, betreff: e.betreff || "(kein Betreff)" })}>Endgültig</Button>
              </div>
            ))}
            {(liste.data?.mails ?? []).map((m) => (
              <div key={`m${m.id}`} className="flex items-center gap-2 rounded-md border border-neutral-100 px-3 py-2 text-sm">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.betreff || "(kein Betreff)"}</span>
                  <span className="block truncate text-xs text-neutral-500">{m.absenderName || "—"} · gelöscht {m.geloeschtAm ? new Date(m.geloeschtAm).toLocaleString("de-DE") : "—"}</span>
                </div>
                <Button size="sm" variant="outline" disabled={wiederherstellen.isPending} onClick={() => wiederherstellen.mutate({ typ: "mail", id: m.id })}>Wiederherstellen</Button>
                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setBestaetigen({ typ: "mail", id: m.id, betreff: m.betreff || "(kein Betreff)" })}>Endgültig</Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog open={bestaetigen !== null} onOpenChange={(o) => !o && setBestaetigen(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Endgültig löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              „{bestaetigen?.betreff}" wird endgültig entfernt{bestaetigen?.typ === "mail" ? " — auch vom Mailserver" : ""}. Das kann nicht rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => { if (bestaetigen) endgueltig.mutate({ typ: bestaetigen.typ, id: bestaetigen.id }); setBestaetigen(null); }}
            >
              Endgültig löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AusgangSektion() {
  const utils = trpc.useUtils();
  const entwuerfe = trpc.postfach.entwuerfe.useQuery(undefined, { refetchInterval: 10000 });
  const entwurfSenden = trpc.postfach.entwurfSenden.useMutation({ onSettled: () => entwuerfe.refetch() });
  const ausgangZurueck = trpc.postfach.ausgangZurueck.useMutation({ onSettled: () => entwuerfe.refetch() });
  void utils;
  const liste = ((entwuerfe.data ?? []) as { id: number; betreff: string | null; empfaenger: string | null; status?: string; versandFehler?: string | null; geplantesSendenAm?: string | Date | null }[])
    .filter((e) => e.status === "ausgang");
  if (liste.length === 0) return null;
  return (
    <div className="mt-3 border-t border-neutral-100 pt-2">
      <span className={`text-xs font-medium uppercase tracking-wide ${liste.some((e) => e.versandFehler) ? "text-red-600" : "text-amber-600"}`}>
        Ausgang ({liste.length}){liste.some((e) => e.versandFehler) ? " — Versandfehler!" : ""}
      </span>
      <div className="mt-1 space-y-0.5">
        {liste.map((e) => (
          <div key={e.id} className="rounded-md bg-amber-50/70 px-2 py-1.5 text-xs">
            <span className="block truncate font-medium">{e.betreff || "(kein Betreff)"}</span>
            <span className="block truncate text-neutral-500">an {e.empfaenger || "—"}</span>
            {e.versandFehler ? (
              <>
                <span className="mt-0.5 block text-red-600" title={e.versandFehler}>Fehler: {e.versandFehler.slice(0, 80)}</span>
                <span className="mt-1 flex gap-2">
                  <button
                    className="text-teal-700 hover:underline"
                    disabled={entwurfSenden.isPending}
                    onClick={() => entwurfSenden.mutate({ id: e.id })}
                  >
                    Erneut senden
                  </button>
                  <button
                    className="text-neutral-500 hover:underline"
                    onClick={() => ausgangZurueck.mutate({ id: e.id })}
                  >
                    → Entwürfe
                  </button>
                </span>
              </>
            ) : e.geplantesSendenAm ? (
              <>
                <span className="mt-0.5 block text-amber-700">
                  geplant: {new Date(e.geplantesSendenAm).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                </span>
                <button
                  className="mt-0.5 text-teal-700 hover:underline"
                  onClick={() => ausgangZurueck.mutate({ id: e.id })}
                >
                  Rückgängig (zurück zu Entwürfen)
                </button>
              </>
            ) : (
              <span className="mt-0.5 flex flex-col gap-1 text-amber-700">
                <span className="flex items-center gap-1.5">
                  <RefreshCw className="h-3 w-3 animate-spin" /> wird versendet …
                </span>
                <span className="flex gap-2">
                  <button
                    className="text-teal-700 hover:underline"
                    disabled={entwurfSenden.isPending}
                    onClick={() => entwurfSenden.mutate({ id: e.id })}
                    title="Versand erneut anstoßen"
                  >
                    Erneut senden
                  </button>
                  <button
                    className="text-neutral-500 hover:underline"
                    onClick={() => ausgangZurueck.mutate({ id: e.id })}
                    title="Zurück in die Entwürfe (bearbeitbar)"
                  >
                    Bearbeiten
                  </button>
                </span>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══ Auto-Routing-Regeln (Seitenleiste) ═══ */
function RegelnSektion() {
  const regeln = trpc.postfach.regeln.useQuery();
  const kategorien = trpc.kontierung.kategorien.useQuery();
  const anlegen = trpc.postfach.regelAnlegen.useMutation({ onSuccess: () => regeln.refetch() });
  const loeschen = trpc.postfach.regelLoeschen.useMutation({ onSuccess: () => regeln.refetch() });
  const umschalten = trpc.postfach.regelUmschalten.useMutation({ onSuccess: () => regeln.refetch() });

  const [offen, setOffen] = useState(false);
  const [pattern, setPattern] = useState("");
  const [feld, setFeld] = useState<"absender" | "betreff">("absender");
  const [postTyp, setPostTyp] = useState<"rechnung" | "sonstiges">("rechnung");
  const [kategorieId, setKategorieId] = useState<string>("");

  return (
    <div className="mt-4 border-t border-neutral-200 pt-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">Auto-Regeln</span>
        <button
          onClick={() => setOffen(!offen)}
          className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
          title="Neue Regel"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      {(regeln.data ?? []).map((r) => (
        <div key={r.id} className="mb-1 flex items-center gap-1 rounded-md bg-neutral-50 px-2 py-1 text-xs">
          <button onClick={() => umschalten.mutate({ id: r.id, aktiv: !r.aktiv })} title={r.aktiv ? "Deaktivieren" : "Aktivieren"}>
            {r.aktiv ? <ToggleRight className="h-3.5 w-3.5 text-teal-600" /> : <ToggleLeft className="h-3.5 w-3.5 text-neutral-400" />}
          </button>
          <span className="min-w-0 flex-1 truncate" title={`${r.feld}: ${r.pattern}`}>
            {r.pattern} → {r.postTyp}
          </span>
          <button onClick={() => loeschen.mutate({ id: r.id })} className="text-neutral-400 hover:text-red-600">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}
      {(regeln.data ?? []).length === 0 && (
        <p className="px-1 py-1 text-[11px] text-neutral-400">Keine Regeln — Mails landen im Konto-Standard.</p>
      )}
      {offen && (
        <div className="mt-2 space-y-1.5 rounded-md border border-neutral-200 p-2">
          <Input
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder="Muster (z. B. Stadtwerke|Strom)"
            className="h-8 text-xs"
          />
          <div className="flex gap-1">
            <Select value={feld} onValueChange={(v) => setFeld(v as typeof feld)}>
              <SelectTrigger className="h-8 flex-1 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="absender">Absender</SelectItem>
                <SelectItem value="betreff">Betreff</SelectItem>
              </SelectContent>
            </Select>
            <Select value={postTyp} onValueChange={(v) => setPostTyp(v as typeof postTyp)}>
              <SelectTrigger className="h-8 flex-1 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="rechnung">Rechnung</SelectItem>
                <SelectItem value="sonstiges">Sonstiges</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Select value={kategorieId} onValueChange={setKategorieId}>
            <SelectTrigger className="h-8 w-full text-xs"><SelectValue placeholder="Kategorie (optional)" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">— keine —</SelectItem>
              {(kategorien.data ?? []).map((k: { id: number; name: string }) => (
                <SelectItem key={k.id} value={String(k.id)}>{k.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            className="w-full"
            disabled={!pattern.trim() || anlegen.isPending}
            onClick={() =>
              anlegen.mutate(
                { pattern: pattern.trim(), feld, postTyp, kategorieId: kategorieId ? Number(kategorieId) : null },
                { onSuccess: () => { setPattern(""); setKategorieId(""); setOffen(false); } },
              )
            }
          >
            Regel anlegen
          </Button>
        </div>
      )}
    </div>
  );
}

/* ═══ Spalte 2: Mail-Liste ═══ */
function MailListe({ kontoId, ordner, vorschau, onVorschau, q, filter, sortWahl, seite, setSeite, onEntwurfKopie }: {
  kontoId: number | null; ordner: string | null;
  vorschau: number | null; onVorschau: (v: number | null) => void;
  q: string;
  filter: FilterWahl;
  sortWahl: SortWahl;
  seite: number;
  setSeite: (v: number) => void;
  onEntwurfKopie: (e: EntwurfEintrag) => void;
}) {

  const [sortBy, sortDir] = sortWahl.split("_") as ["datum" | "absender" | "groesse", "asc" | "desc"];
  const liste = trpc.postfach.liste.useQuery({
    kontoId: kontoId ?? undefined,
    ordner: ordner ?? undefined,
    q: q || undefined,
    filter: filter === "alle" ? undefined : filter,
    sortBy,
    sortDir,
    seite,
  });
  const gesamtSeiten = liste.data ? Math.max(1, Math.ceil(liste.data.gesamt / liste.data.proSeite)) : 1;
  const markieren = trpc.postfach.markieren.useMutation();
  // #128.7: Kontextmenü pro Mail-Zeile (Rechtsklick)
  const [kontext, setKontext] = useState<{ x: number; y: number; mail: MailZeile } | null>(null);
  const gelesenSetzen = trpc.postfach.gelesenSetzen.useMutation({ onSuccess: () => liste.refetch() });
  const verschieben = trpc.postfach.mailVerschieben.useMutation({ onSuccess: () => { liste.refetch(); setKontext(null); } });
  const loeschen = trpc.postfach.mailLoeschen.useMutation({ onSuccess: () => { liste.refetch(); setKontext(null); } });
  // v1.21.9: .eml-Export + Drag-out (DownloadURL = Chromium-Datei-Download)
  const utils = trpc.useUtils();
  const emlCache = useRef(new Map<number, { dateiname: string; base64: string } | "lädt">());
  const emlVorbereiten = async (mailId: number) => {
    if (emlCache.current.has(mailId)) return;
    emlCache.current.set(mailId, "lädt");
    try {
      const r = await utils.postfach.eml.fetch({ mailId });
      emlCache.current.set(mailId, { dateiname: r.dateiname, base64: r.base64 });
    } catch { emlCache.current.delete(mailId); }
  };
  const emlDragStart = (e: React.DragEvent, m: { id: number; betreff: string | null }) => {
    e.dataTransfer.effectAllowed = "copy";
    const c = emlCache.current.get(m.id);
    if (c && c !== "lädt") {
      e.dataTransfer.setData("DownloadURL", `message/rfc822:${c.dateiname}:data:message/rfc822;base64,${c.base64}`);
    } else {
      void emlVorbereiten(m.id); // beim nächsten Ziehen ist die Datei fertig
    }
    e.dataTransfer.setData("text/plain", m.betreff ?? "(kein Betreff)");
  };

  return (
    <div className="flex h-full flex-col rounded-lg border border-neutral-200 bg-white">
      <div className="border-b border-neutral-200" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {liste.error && <p className="p-4 text-sm text-red-600">Fehler beim Laden: {liste.error.message}</p>}
        {liste.isLoading && <p className="p-4 text-sm text-neutral-400">Lade …</p>}
        {liste.data?.mails.length === 0 && (
          <p className="p-4 text-sm text-neutral-400">
            Keine Mails — Sync-Button am Konto drücken oder Intervall abwarten.
            {q?.trim() ? (
              <>
                <br />
                <span className="text-amber-700">
                  Hinweis: Die Suche nach „{q.trim()}" ist aktiv — Begriff im Suchfenster ändern/leeren oder anderen Ordner wählen.
                </span>
              </>
            ) : null}
          </p>
        )}
        {(liste.data?.mails ?? []).map((m) => (
          <button
            key={m.id}
            draggable
            onPointerEnter={() => { void emlVorbereiten(m.id); }}
            onDragStart={(e) => emlDragStart(e, m)}
            title="Klick = Vorschau · Ziehen = als .eml in andere Programme exportieren"
            onClick={() => onVorschau(vorschau === m.id ? null : m.id)}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setKontext({ x: e.clientX, y: e.clientY, mail: m }); }}
            className={`flex w-full flex-col border-b border-neutral-100 px-3 py-2 text-left hover:bg-neutral-50 ${vorschau === m.id ? "bg-teal-50 border-l-2 border-l-teal-600" : ""} ${!m.gelesen ? "bg-teal-50/30" : ""}`}
          >
            <div className="flex w-full items-center gap-2">
              <span className={`h-2 w-2 shrink-0 rounded-full ${!m.gelesen ? "bg-teal-600" : "bg-transparent"}`} />
              <span className={`min-w-0 flex-1 truncate text-sm ${!m.gelesen ? "font-semibold" : "font-medium"}`}>
                {m.absenderName || m.absenderAdresse || "—"}
              </span>
              <span className="shrink-0 text-[11px] tabular-nums text-neutral-400">{datumFmt(m.datum)}</span>
            </div>
            <div className="mt-0.5 flex w-full items-center gap-2 pl-4">
              <span className={`min-w-0 flex-1 truncate text-xs ${!m.gelesen ? "text-neutral-700" : "text-neutral-500"}`}>
                {m.betreff || "(kein Betreff)"}
              </span>
              <Brain
                className={`h-3.5 w-3.5 shrink-0 ${m.markiert ? "text-teal-600 fill-teal-600/20" : "text-neutral-300 hover:text-neutral-500"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  markieren.mutate({ id: m.id, markiert: !m.markiert }, { onSuccess: () => liste.refetch() });
                }}
              />
              {m.anzahlAnhaenge > 0 && <Paperclip className="h-3 w-3 shrink-0 text-neutral-400" />}
            </div>
          </button>
        ))}

        {/* v1.22.7: gesendete Entwürfe als Suchergebnisse (eigene Versendungen finden) */}
        {(liste.data?.entwuerfeGesendet ?? []).length > 0 && (
          <div className="border-t border-neutral-200 bg-teal-50/40 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-teal-700">
            Eigene Versendungen (Entwürfe)
          </div>
        )}
        {(liste.data?.entwuerfeGesendet ?? []).map((e) => {
          let anhaengeParsed: EntwurfEintrag["anhaengeParsed"] = [];
          try { anhaengeParsed = e.anhaenge ? JSON.parse(e.anhaenge) : []; } catch { /* egal */ }
          return (
            <button
              key={`e${e.id}`}
              onClick={() => onEntwurfKopie({ ...e, anhaengeParsed })}
              className="flex w-full flex-col border-b border-teal-100 bg-teal-50/30 px-3 py-2 text-left hover:bg-teal-50"
              title="Als Kopie erneut verwenden (der Versand-Beleg bleibt unverändert)"
            >
              <div className="flex w-full items-center gap-2">
                <Badge variant="outline" className="shrink-0 border-teal-300 text-[10px] text-teal-700">Entwurf</Badge>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-700">
                  {e.betreff || "(kein Betreff)"}
                </span>
                <span className="shrink-0 text-[11px] tabular-nums text-neutral-400">{e.updatedAt ? datumFmt(e.updatedAt) : "—"}</span>
              </div>
              <div className="mt-0.5 flex w-full items-center gap-2 pl-4">
                <span className="min-w-0 flex-1 truncate text-xs text-neutral-500">an {e.empfaenger || "—"}</span>
                {(anhaengeParsed?.length ?? 0) > 0 && <Paperclip className="h-3 w-3 shrink-0 text-neutral-400" />}
              </div>
            </button>
          );
        })}
      </div>
      {liste.data && liste.data.gesamt > liste.data.proSeite && (
        <div className="flex items-center justify-between border-t border-neutral-200 px-2.5 py-1.5 text-sm">
          <Button variant="ghost" size="sm" disabled={seite <= 1} onClick={() => setSeite(seite - 1)}>←</Button>
          <span className="text-[11px] text-neutral-500">{seite}/{gesamtSeiten}</span>
          <Button variant="ghost" size="sm" disabled={seite >= gesamtSeiten} onClick={() => setSeite(seite + 1)}>→</Button>
        </div>
      )}

      {/* #128.7: Kontextmenü (Rechtsklick auf eine Mail-Zeile) */}
      {kontext && (
        <MailKontextMenue
          x={kontext.x} y={kontext.y} mail={kontext.mail}
          onSchliessen={() => setKontext(null)}
          onOeffnen={() => { onVorschau(kontext.mail.id); setKontext(null); }}
          onAntworten={() => { onVorschau(kontext.mail.id); setKontext(null); }}
          onVerschieben={(ziel) => verschieben.mutate({ mailId: kontext.mail.id, ordner: ziel })}
          onGelesenUmschalten={() => gelesenSetzen.mutate({ mailId: kontext.mail.id, gelesen: !kontext.mail.gelesen })}
          onMarkieren={() => markieren.mutate({ id: kontext.mail.id, markiert: !kontext.mail.markiert }, { onSuccess: () => { liste.refetch(); setKontext(null); } })}
          onLoeschen={() => {
            if (window.confirm("Mail löschen? Sie wandert in den Notfall-Löschordner.")) loeschen.mutate({ mailId: kontext.mail.id });
          }}
        />
      )}
    </div>
  );
}

type MailZeile = { id: number; betreff: string | null; gelesen: boolean; markiert: boolean };

/* #128.7: Kontextmenü-Komponente (Betterbird-Standard) */
function MailKontextMenue({ x, y, mail, onSchliessen, onOeffnen, onAntworten, onVerschieben, onGelesenUmschalten, onMarkieren, onLoeschen }: {
  x: number; y: number; mail: MailZeile;
  onSchliessen: () => void;
  onOeffnen: () => void;
  onAntworten: () => void;
  onVerschieben: (ziel: string) => void;
  onGelesenUmschalten: () => void;
  onMarkieren: () => void;
  onLoeschen: () => void;
}) {
  const postfaecher = trpc.postfach.postfaecher.useQuery();

  // Sammel-Fix: schließt bei Klick außerhalb UND bei Escape
  useEffect(() => {
    const klick = (e: MouseEvent) => {
      const ziel = e.target as HTMLElement;
      if (!ziel.closest("[data-mailkontext]")) onSchliessen();
    };
    const taste = (e: KeyboardEvent) => { if (e.key === "Escape") onSchliessen(); };
    document.addEventListener("mousedown", klick);
    document.addEventListener("keydown", taste);
    return () => {
      document.removeEventListener("mousedown", klick);
      document.removeEventListener("keydown", taste);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const eintrag = (label: string, aktion: () => void, klasse = "") => (
    <button
      onClick={aktion}
      className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-neutral-100 ${klasse}`}
    >
      {label}
    </button>
  );
  return (
    <div
      data-mailkontext
      className="fixed z-50 w-52 rounded-md border border-neutral-200 bg-white py-1 shadow-xl"
      style={{ left: Math.min(x, window.innerWidth - 220), top: Math.min(y, window.innerHeight - 300) }}
      onClick={(e) => e.stopPropagation()}
    >
      {eintrag("Öffnen", onOeffnen)}
      {eintrag("Antworten", onAntworten)}
      {eintrag("Weiterleiten", onAntworten)}
      <div className="my-1 border-t border-neutral-100" />
      {eintrag(mail.gelesen ? "Als ungelesen markieren" : "Als gelesen markieren", onGelesenUmschalten)}
      {eintrag(mail.markiert ? "Markierung entfernen" : "Markieren", onMarkieren)}
      <div className="my-1 border-t border-neutral-100" />
      <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-neutral-400">Verschieben in …</div>
      {(postfaecher.data ?? []).flatMap((k) => k.ordner.map((o) => (
        <button
          key={`${k.id}|${o.name}`}
          onClick={() => onVerschieben(o.name)}
          className="block w-full px-5 py-1 text-left text-xs hover:bg-neutral-100"
        >
          {o.name} <span className="text-neutral-400">· {k.name}</span>
        </button>
      )))}
      <div className="my-1 border-t border-neutral-100" />
      {eintrag("Löschen (Notfall-Ordner)", onLoeschen, "text-red-600")}
      <div className="my-1 border-t border-neutral-100" />
      {eintrag("Schließen", onSchliessen, "text-neutral-400")}
    </div>
  );
}

/* Zitat-Block für Antworten/Weiterleiten (mail-sicheres HTML) */
function zitatBlock(m: { betreff?: string | null; absenderName?: string | null; absenderAdresse?: string | null; datum?: Date | string | null; textPlain?: string | null; textHtml?: string | null }): string {
  const kopf = `--- Originalnachricht --- Von: ${m.absenderName ?? m.absenderAdresse ?? "?"} · ${m.betreff ?? ""}`;
  const inhalt = m.textHtml ?? (m.textPlain ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
  return `<blockquote style="border-left:2px solid #d6d3d1;padding-left:8px;color:#57534e"><p style="font-size:12px;color:#78716c">${kopf.replace(/</g, "&lt;")}</p>${inhalt}</blockquote>`;
}

/* Sprachheuristik (v1.22.1): dominieren englische Stopwörter? Dann Übersetzen-Button. */
function istNichtDeutsch(text: string): boolean {
  const w = text.toLowerCase().slice(0, 8000);
  const z = (liste: string[]) => liste.reduce((a, wort) => a + (w.match(new RegExp(`\\b${wort}\\b`, "g"))?.length ?? 0), 0);
  const de = z(["der", "die", "das", "und", "ist", "mit", "für", "eine", "einer", "nicht", "sehr", "geehrte", "danke", "bitte", "auf", "von", "zu"]);
  const en = z(["the", "and", "is", "are", "with", "for", "hello", "thanks", "please", "this", "that", "have", "you", "your", "we", "not"]);
  if (de >= 4 && de > en * 1.5) return false;
  return en >= 4 && en > de * 1.5;
}

/* ═══ Spalte 3: Detail / Vorschau ═══ */
export function MailDetail({ id, kompakt, onAntworten, onTabOeffnen, onAusklappen, onSchliessen, onZurueck }: {
  id: number;
  kompakt: boolean;
  onAntworten: (m: VerfassenStart) => void;
  onTabOeffnen: (id: number, betreff: string) => void;
  onAusklappen?: () => void;
  onSchliessen?: () => void;
  onZurueck?: () => void;
}) {
  const mail = trpc.postfach.einzel.useQuery({ id });
  const utils = trpc.useUtils();
  const alsBeleg = trpc.postfach.alsBeleg.useMutation();
  const markieren = trpc.postfach.markieren.useMutation();
  const [belegOk, setBelegOk] = useState<string | null>(null);
  const [adressDialog, setAdressDialog] = useState<{ name: string | null; adresse: string } | null>(null);
  const [weiterleitung, setWeiterleitung] = useState<"idle" | "laedt">("idle");
  const [weiterleitungsFehler, setWeiterleitungsFehler] = useState("");
  // v1.22.1: Übersetzung (lokale LibreTranslate, Cache) + Original/Toggle
  const [uebersetzung, setUebersetzung] = useState<{ text: string; gecached: boolean } | null>(null);
  const [ansicht, setAnsicht] = useState<"original" | "uebersetzung" | "beide">("original");
  const [uebersetzungFehler, setUebersetzungFehler] = useState("");
  // v1.22.5 (#241): Chunk-Loop mit Fortschrittsanzeige (Teil x/y) — langsame Instanzen
  const [fortschritt, setFortschritt] = useState<{ index: number; anzahl: number } | null>(null);
  const [gekuerzt, setGekuerzt] = useState(false);
  const starteUebersetzung = async () => {
    setUebersetzungFehler("");
    const teile: string[] = [];
    try {
      let anzahl = 1;
      for (let i = 0; i < anzahl; i++) {
        setFortschritt({ index: i + 1, anzahl });
        // #242: 2-Spalten-Streaming — jeder fertige Block erscheint sofort rechts
        setAnsicht("beide");
        const r = await utils.postfach.uebersetzenChunk.fetch({ mailId: id, index: i });
        anzahl = r.anzahl;
        if (r.gekuerzt) setGekuerzt(true);
        teile.push(r.text);
        setUebersetzung({ text: teile.join("\n\n"), gecached: false });
      }
      const volltext = teile.join("\n\n");
      await utils.client.postfach.uebersetzenFinal.mutate({ mailId: id, volltext });
      setUebersetzung({ text: volltext, gecached: false });
      setFortschritt(null);
    } catch (e) {
      setUebersetzungFehler(e instanceof Error ? e.message : String(e));
      setFortschritt(null);
    }
  };
  useEffect(() => {
    setUebersetzung(null);
    setAnsicht("original");
    setUebersetzungFehler("");
    setGekuerzt(false);
    if (mail.data?.uebersetzungDeutsch) {
      setUebersetzung({ text: mail.data.uebersetzungDeutsch, gecached: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // #128.2: Anhangsvorschau (Overlay vor Download)
  const [vorschau, setVorschau] = useState<{ index: number; name: string; mime: string; base64: string } | null>(null);
  // #128.6: Bilderblocker (externe Bilder standardmäßig blockiert)
  const [bilderErlaubt, setBilderErlaubt] = useState(false);
  const terminAnlegen = trpc.kalender.anlegen.useMutation();

  const anhangInhalt = async (index: number): Promise<{ base64: string; dateiname: string; mime: string }> => {
    const meta = mail.data?.anhaengeMeta?.[index] as { inhalt?: string; name?: string; mime?: string } | undefined;
    if (meta?.inhalt) {
      return { base64: meta.inhalt, dateiname: meta.name ?? "anhang", mime: meta.mime ?? "application/octet-stream" };
    }
    return utils.postfach.anhang.fetch({ mailId: id, index });
  };

  // #128.2: Anhang-Klick → Vorschau-Overlay (PDF/Bild/Text/Office), Download per Button
  const anhangVorschau = async (index: number) => {
    const meta = mail.data?.anhaengeMeta?.[index] as { name?: string; mime?: string } | undefined;
    const r = await anhangInhalt(index);
    setVorschau({ index, name: meta?.name ?? r.dateiname, mime: r.mime, base64: r.base64 });
  };

  if (mail.isLoading) return <div className="flex-1 rounded-lg border border-neutral-200 bg-white p-5 text-sm text-neutral-400">Lade …</div>;
  if (!mail.data) return <div className="flex-1 rounded-lg border border-neutral-200 bg-white p-5 text-sm text-red-600">Mail nicht gefunden.</div>;
  const m = mail.data;

  const originalKoerper = m.textHtml && (() => {
    const sichtbar = m.textHtml
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return sichtbar.length > 0;
  })() ? (
    <iframe
      sandbox=""
      title="Mail-Inhalt"
      srcDoc={
        bilderErlaubt || (JSON.parse(localStorage.getItem("mail-bilder-absender") ?? "[]") as string[]).includes(m.absenderAdresse ?? "")
          ? m.textHtml
          : m.textHtml.replace(/<img([^>]*?)src=["']https?:\/\/[^"']*["']/gi, '<div$1style="display:inline-block;min-width:60px;padding:6px 10px;border:1px dashed #d6d3d1;border-radius:6px;color:#a8a29e;font-size:11px" data-blocked-img="1">[externes Bild]</div')
      }
      className="h-full min-h-[380px] w-full rounded-md border border-neutral-100"
    />
  ) : (m.textPlain ?? "").trim() ? (
    <pre className="whitespace-pre-wrap font-sans text-sm text-neutral-800">{(m.textPlain ?? "").replace(/\t/g, "    ")}</pre>
  ) : (
    <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-neutral-200 p-6 text-center">
      <Paperclip className="h-8 w-8 text-neutral-300" />
      <p className="max-w-sm text-sm text-neutral-500">
        Diese Nachricht hat keinen Textkörper — der Inhalt steckt in der Termin-Einladung (siehe Karte oben) bzw. den Anhängen.
      </p>
    </div>
  );

  // v1.22.1: Button-Handler (Split-Buttons)
  const antworten = () => {
    const zitatHtml = zitatBlock(m);
    onAntworten({
      kontoId: m.kontoId,
      empfaenger: m.absenderAdresse ?? "",
      betreff: m.betreff?.startsWith("Re:") ? m.betreff : `Re: ${m.betreff ?? ""}`,
      html: `<p><br></p>${zitatHtml}`,
      inReplyTo: m.messageId ?? null,
      references: m.messageId ?? null,
    });
  };
  const allenAntworten = () => {
    const zitatHtml = zitatBlock(m);
    const andere = (m.empfaenger ?? "")
      .split(",")
      .map((x: string) => x.trim())
      .filter((x: string) => x && !x.includes("@"));
    onAntworten({
      kontoId: m.kontoId,
      empfaenger: m.absenderAdresse ?? "",
      cc: andere.join(", "),
      betreff: m.betreff?.startsWith("Re:") ? m.betreff : `Re: ${m.betreff ?? ""}`,
      html: `<p><br></p>${zitatHtml}`,
      inReplyTo: m.messageId ?? null,
      references: m.messageId ?? null,
    });
  };
  const weiterleiten = async () => {
    if (weiterleitung === "laedt") return;
    setWeiterleitung("laedt");
    setWeiterleitungsFehler("");
    try {
      // Inline → Post Manager → IMAP: derselbe vollständige Pfad wie beim
      // Öffnen eines Anhangs. Erst danach darf der Verfassen-Tab öffnen.
      const anhaenge = await ladeWeiterleitungsAnhaenge(m.anhaengeMeta, anhangInhalt);
      const zitatHtml = zitatBlock(m);
      onAntworten({
        kontoId: m.kontoId,
        betreff: m.betreff?.startsWith("Fwd:") ? m.betreff : `Fwd: ${m.betreff ?? ""}`,
        html: `<p><br></p>${zitatHtml}`,
        anhaenge,
      });
    } catch (e) {
      setWeiterleitungsFehler(`Weiterleitung nicht geöffnet — ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setWeiterleitung("idle");
    }
  };
  const emlDownload = async () => {
    const r = await utils.postfach.eml.fetch({ mailId: id });
    const a = document.createElement("a");
    a.href = `data:message/rfc822;base64,${r.base64}`;
    a.download = r.dateiname;
    a.click();
  };
  const druckenPdf = () => {
    // #242: Wenn die Übersetzung sichtbar ist, wird auch diese gedruckt (nicht das Original)
    const inhalt = ansicht !== "original" && uebersetzung
      ? `<pre style="white-space:pre-wrap">${uebersetzung.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre>`
      : (m.textHtml ?? `<pre style="white-space:pre-wrap">${(m.textPlain ?? "").replace(/</g, "&lt;")}</pre>`);
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${(m.betreff ?? "(kein Betreff)").replace(/</g, "&lt;")}</title>
<style>body{font-family:Arial,sans-serif;max-width:800px;margin:24px auto;color:#171412}.kopf{border-bottom:2px solid #0f766e;padding-bottom:8px;margin-bottom:16px}.kopf h1{font-size:18px;color:#0f766e}.meta{font-size:12px;color:#57534e}</style>
</head><body>
<div class="kopf"><h1>${(m.betreff ?? "(kein Betreff)").replace(/</g, "&lt;")}</h1>
<div class="meta"><b>Von:</b> ${(m.absenderName ? `${m.absenderName} &lt;${m.absenderAdresse}&gt;` : m.absenderAdresse ?? "—")}<br>
<b>An:</b> ${(m.empfaenger ?? "—").replace(/</g, "&lt;")}<br>
<b>Datum:</b> ${m.datum ? new Date(m.datum).toLocaleString("de-DE") : "—"}</div></div>
${inhalt}
<script>window.onload = () => setTimeout(() => window.print(), 250);</script>
</body></html>`);
    w.document.close();
  };


  return (
    <div className="flex min-w-0 flex-1 flex-col rounded-lg border border-neutral-200 bg-white">
      <div className="border-b border-neutral-200 p-3.5">
        <div className="mb-1.5 flex items-center gap-1.5">
          {onZurueck && (
            <button onClick={onZurueck} className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs text-neutral-500 hover:bg-neutral-100" title="Zurück zur Liste">
              <Reply className="h-3.5 w-3.5 -scale-x-100" /> Liste
            </button>
          )}
          {kompakt && onSchliessen && (
            <button onClick={onSchliessen} className="rounded p-1 text-neutral-400 hover:bg-neutral-100" title="Vorschau schließen">
              <X className="h-4 w-4" />
            </button>
          )}
          <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{m.betreff || "(kein Betreff)"}</h2>
          <span title={m.markiert ? "Markierung entfernen" : "Markieren"}>
            <Brain
              className={`h-4 w-4 shrink-0 cursor-pointer ${m.markiert ? "text-teal-600 fill-teal-600/20" : "text-neutral-300 hover:text-neutral-500"}`}
              onClick={() => markieren.mutate({ id, markiert: !m.markiert }, { onSuccess: () => mail.refetch() })}
            />
          </span>
          {kompakt && onAusklappen && (
            <button onClick={onAusklappen} className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700" title="In Tab ausklappen">
              <ExternalLink className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="text-xs text-neutral-600">
          <div className="flex flex-wrap items-center gap-1">
            <strong>Von:</strong>
            {m.absenderAdresse
              ? <AdressChip name={m.absenderName} adresse={m.absenderAdresse} onKlick={setAdressDialog} />
              : <span className="text-neutral-400">—</span>}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            <strong>An:</strong>
            {(m.empfaenger ?? "").split(",").map((x) => x.trim()).filter((x) => x.includes("@")).length > 0
              ? (m.empfaenger ?? "").split(",").map((x) => x.trim()).filter((x) => x.includes("@")).map((x) => {
                  const match = x.match(/^"?([^"<]+)"?\s*<([^>]+)>$/);
                  return <AdressChip key={x} name={match ? match[1].trim() : null} adresse={match ? match[2].trim() : x} onKlick={setAdressDialog} />;
                })
              : <span className="text-neutral-400">{m.empfaenger || "—"}</span>}
          </div>
          <div className="mt-0.5">{m.datum ? new Date(m.datum).toLocaleString("de-DE") : "—"} · {m.ordner}</div>
        </div>
        {adressDialog && (
          <AdressDialog
            name={adressDialog.name}
            adresse={adressDialog.adresse}
            kontoId={m.kontoId}
            onMail={onAntworten}
            onSchliessen={() => setAdressDialog(null)}
          />
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <SplitButton
            label="Antworten"
            icon={<Reply className="mr-1.5 h-4 w-4" />}
            onKlick={antworten}
            eintraege={[
              { label: "Allen antworten", onKlick: allenAntworten },
              { label: weiterleitung === "laedt" ? "Anhänge werden geladen …" : "Weiterleiten", onKlick: weiterleiten },
            ]}
          />
          <SplitButton
            label="Drucken"
            icon={<Printer className="mr-1.5 h-4 w-4" />}
            onKlick={druckenPdf}
            eintraege={[
              { label: "Als Beleg", onKlick: () => alsBeleg.mutate({ mailId: id }, { onSuccess: (r) => setBelegOk(`Beleg #${r.belegId} angelegt`) }) },
              { label: "Export .eml", onKlick: emlDownload },
            ]}
          />
          {istNichtDeutsch(m.textPlain ?? m.textHtml ?? "") && !uebersetzung && (
            <Button variant="outline" size="sm" disabled={fortschritt !== null} onClick={starteUebersetzung}>
              <Languages className="mr-1.5 h-4 w-4" /> {fortschritt ? `Teil ${fortschritt.index}/${fortschritt.anzahl} …` : "Übersetzen"}
            </Button>
          )}
          {uebersetzung && (
            <div className="flex rounded-md border border-neutral-200 text-xs">
              {(["original", "beide", "uebersetzung"] as const).map((a) => (
                <button
                  key={a}
                  className={`px-2.5 py-1.5 first:rounded-l-md last:rounded-r-md ${ansicht === a ? "bg-teal-600 text-white" : "text-neutral-600 hover:bg-neutral-50"}`}
                  onClick={() => setAnsicht(a)}
                >
                  {a === "original" ? "Original" : a === "beide" ? "Beide" : "Übersetzung"}
                </button>
              ))}
            </div>
          )}
          <Button
            variant="outline" size="sm"
            onClick={() => onTabOeffnen(id, m.betreff ?? "")}
            title="Diese Mail in einem extra Tab öffnen"
          >
            <ExternalLink className="mr-1.5 h-4 w-4" /> Tab öffnen
          </Button>
          <Button
            size="sm" variant="ghost"
            className="text-red-600"
            title="Löschen — wandert in den Notfall-Löschordner (Aufbewahrung konfigurierbar), nicht endgültig"
            onClick={() => {
              if (!window.confirm("Mail löschen? Sie wandert in den Notfall-Löschordner (Aufbewahrung konfigurierbar).")) return;
              utils.client.postfach.mailLoeschen.mutate({ mailId: id })
                .then(() => { utils.postfach.liste.invalidate(); utils.postfach.postfaecher.invalidate(); onSchliessen?.(); onZurueck?.(); })
                .catch((e) => alert(`Löschen fehlgeschlagen: ${e.message}`));
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
        {weiterleitung === "laedt" && <p className="mt-1.5 text-xs text-neutral-500">Anhänge werden für die Weiterleitung vollständig geladen …</p>}
        {weiterleitungsFehler && <p className="mt-1.5 rounded-md bg-red-50 px-3 py-1.5 text-xs text-red-700">{weiterleitungsFehler}</p>}
        {uebersetzungFehler && <p className="mt-1.5 text-xs text-red-600">{uebersetzungFehler}</p>}
        {belegOk && <p className="mt-2 rounded-md bg-green-50 px-3 py-1.5 text-xs text-green-800">{belegOk} — Betrag in Eingangsbelege nachtragen.</p>}
      {m.ablageFehler && (
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <b>Hinweis:</b> Die Ablage auf dem Mailserver ist fehlgeschlagen ({m.ablageFehler}). Diese Mail liegt nur lokal vor — sie wurde aber versendet und ist nicht verloren.
        </p>
      )}
        {alsBeleg.error && <p className="mt-2 rounded-md bg-amber-50 px-3 py-1.5 text-xs text-amber-800">{alsBeleg.error.message}</p>}
        {m.anhaengeMeta.length > 0 && (
          <div className="mt-2.5 max-h-28 overflow-y-auto rounded-md border border-neutral-100 p-1.5 flex flex-wrap gap-1.5" title="Anhänge (scrollbar)">
            {m.anhaengeMeta.map((a, i) => {
              const hatInhalt = Boolean(a.postEingangId) || Boolean((a as { inhalt?: string }).inhalt);
              return (
                <div key={i} className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${hatInhalt ? "cursor-pointer border-neutral-200 hover:border-teal-300 hover:bg-teal-50" : "border-neutral-200"}`}
                  onClick={() => hatInhalt && anhangVorschau(i)}
                  title={hatInhalt ? "Anhang-Vorschau öffnen" : "Anhang (nur Metadaten)"}
                >
                  <Paperclip className="h-3 w-3 text-neutral-500" />
                  <span className="max-w-32 truncate">{a.name}</span>
                  <span className="text-neutral-400">({Math.round(a.groesse / 1024)} KB)</span>
                  {a.postEingangId && (
                    <button
                      className="text-teal-700 hover:underline"
                      disabled={alsBeleg.isPending}
                      onClick={(e) => { e.stopPropagation(); alsBeleg.mutate({ mailId: id, anhangIndex: i }, { onSuccess: (r) => setBelegOk(`Beleg #${r.belegId} angelegt`) }); }}
                    >
                      → Beleg
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* #128.1: iCalendar-Terminmail lesbar machen (Outlook-Einladung/-Absage) */}
      <ICalKarte mailId={id} textPlain={m.textPlain} textHtml={m.textHtml} anhaenge={m.anhaengeMeta} onTermin={(n) => terminAnlegen.mutate(n)} />

      {/* #128.6: Bilderblocker — externe Bilder blockiert bis „Bilder laden" */}
      {m.textHtml && (() => {
        const hatExterneBilder = /<img[^>]*src=["']https?:\/\//i.test(m.textHtml);
        if (!hatExterneBilder) return null;
        const freigegeben = (JSON.parse(localStorage.getItem("mail-bilder-absender") ?? "[]") as string[]).includes(m.absenderAdresse ?? "");
        
        if (bilderErlaubt || freigegeben) return null;
        return (
          <div className="mx-3.5 mb-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <span>Diese Mail enthält externe Bilder (blockiert aus Sicherheitsgründen).</span>
            <button className="font-medium text-teal-700 hover:underline" onClick={() => setBilderErlaubt(true)}>Bilder laden</button>
            <button
              className="text-neutral-500 hover:underline"
              onClick={() => {
                const liste = JSON.parse(localStorage.getItem("mail-bilder-absender") ?? "[]") as string[];
                if (m.absenderAdresse && !liste.includes(m.absenderAdresse)) {
                  liste.push(m.absenderAdresse);
                  localStorage.setItem("mail-bilder-absender", JSON.stringify(liste));
                }
                setBilderErlaubt(true);
              }}
            >
              immer von diesem Absender laden
            </button>
          </div>
        );
      })()}

      <div className="relative min-h-0 flex-1 overflow-y-auto p-3.5">
        {ansicht === "beide" && uebersetzung ? (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-2">
            <div className="min-w-0">
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-neutral-400">Original</p>
              {originalKoerper}
            </div>
            <div className="min-w-0 border-l border-neutral-200 pl-3">
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-teal-600">
                Übersetzung {fortschritt ? `(Teil ${fortschritt.index}/${fortschritt.anzahl} läuft …)` : ""}
              </p>
              <pre className="whitespace-pre-wrap font-sans text-sm text-neutral-800">{uebersetzung.text}</pre>
            </div>
          </div>
        ) : ansicht === "uebersetzung" && uebersetzung ? (
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs text-teal-800">
              <Languages className="h-3.5 w-3.5" /> automatisch übersetzt (lokale Instanz){gekuerzt ? " · Text gekürzt (sehr lange Mail)" : ""}
              <button className="ml-2 text-teal-600 hover:underline" onClick={starteUebersetzung} disabled={fortschritt !== null}>
                {fortschritt ? `Teil ${fortschritt.index}/${fortschritt.anzahl} …` : "neu übersetzen"}
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm text-neutral-800">{uebersetzung.text}</pre>
          </div>
        ) : originalKoerper}
        {fortschritt && ansicht !== "beide" && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80">
            <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-white px-4 py-2 text-sm text-teal-800 shadow-lg">
              <RefreshCw className="h-4 w-4 animate-spin" /> Teil {fortschritt.index}/{fortschritt.anzahl} wird übersetzt …
            </div>
          </div>
        )}
      </div>

      {/* #128.2 + v1.21.5: Anhangsvorschau-Overlay (gemeinsame Komponente, auch Office) */}
      {vorschau && (
        <AnhangVorschauDialog
          dateiname={vorschau.name}
          mime={vorschau.mime}
          base64={vorschau.base64}
          onSchliessen={() => setVorschau(null)}
        />
      )}
    </div>

  );
}

/* #128.1: iCalendar-Karte (Outlook-Terminmails: Einladung/Absage/Änderung) */
function ICalKarte({ mailId, textPlain, textHtml, anhaenge, onTermin }: {
  mailId: number;
  textPlain: string | null;
  textHtml: string | null;
  anhaenge: { name?: string; mime?: string; inhalt?: string }[];
  onTermin: (n: { datum: string; startZeit?: string | null; endZeit?: string | null; titel: string; beschreibung?: string | null; mailId?: number | null }) => void;
}) {
  const utils = trpc.useUtils();
  const [daten, setDaten] = useState<import("../../api/lib/icalParse").ICalDaten | null>(null);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    let aktiv = true;
    void (async () => {
      const { enthaeltICal, parseICal } = await import("../../api/lib/icalParse");
      // iCal kann im Text ODER als text/calendar-Anhang stecken
      let roh: string | null = null;
      if (textPlain && /BEGIN:VCALENDAR/i.test(textPlain)) roh = textPlain;
      else if (textHtml && /BEGIN:VCALENDAR/i.test(textHtml)) {
        const div = document.createElement("div");
        div.innerHTML = textHtml;
        roh = div.textContent ?? null;
      }
      if (!roh) {
        // v1.21.9: Kalender-Teile heißen oft nur „anhang" und tragen keinen sauberen
        // MIME-Typ — deshalb Kandidaten auch per Inhalt sniffen (BEGIN:VCALENDAR)
        const kandidaten = anhaenge
          .map((a, i) => ({ a, i }))
          .filter(({ a }) =>
            a.mime === "text/calendar" || a.mime === "application/ics" || a.mime === "text/ical" ||
            (a.name ?? "").toLowerCase().endsWith(".ics") ||
            (a.mime?.startsWith("text/") || a.mime === "application/octet-stream" || !a.mime),
          );
        for (const { a, i } of kandidaten) {
          const meta = a as { inhalt?: string };
          let rohBytes: string | null = meta.inhalt ?? null;
          if (!rohBytes) {
            const r = await utils.postfach.anhang.fetch({ mailId, index: i }).catch(() => null);
            rohBytes = r?.base64 ?? null;
          }
          if (rohBytes) {
            const dekodiert = new TextDecoder("utf-8", { fatal: false }).decode(Uint8Array.from(atob(rohBytes), (c) => c.charCodeAt(0)));
            if (/BEGIN:VCALENDAR/i.test(dekodiert)) { roh = dekodiert; break; }
          }
          if (!aktiv) return;
        }
      }
      if (aktiv && roh && enthaeltICal(roh, anhaenge)) setDaten(parseICal(roh));
    })();
    return () => { aktiv = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mailId, textPlain, textHtml]);

  if (!daten || daten.events.length === 0) return null;
  const absage = daten.methode === "CANCEL";
  return (
    <div className={`mx-3.5 mb-3 rounded-lg border p-3 ${absage ? "border-red-200 bg-red-50/60" : "border-teal-200 bg-teal-50/60"}`}>
      <div className="mb-1.5 flex items-center gap-2">
        <Badge variant={absage ? "destructive" : "default"}>{absage ? "Termin-Absage" : "Termin-Einladung"}</Badge>
        <span className="text-xs text-neutral-500">iCalendar</span>
      </div>
      {daten.events.map((e, i) => (
        <div key={i} className="mb-1.5 text-sm">
          <b>{e.titel}</b>
          <div className="text-xs text-neutral-600">
            {e.beginn}{e.ende ? ` – ${e.ende}` : ""}{e.ort ? ` · ${e.ort}` : ""}
          </div>
          {!absage && !ok && (
            <Button
              size="sm" variant="outline" className="mt-1.5 h-7 text-xs"
              onClick={() => {
                const m = e.beginn.match(/^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?/);
                const ende = e.ende?.match(/^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?/);
                onTermin({
                  datum: m ? m[1] : heuteLokal(),
                  startZeit: m?.[2] ?? null,
                  endZeit: ende?.[2] ?? null,
                  titel: e.titel,
                  beschreibung: `Aus Mail #${mailId}${e.ort ? ` · Ort: ${e.ort}` : ""}`,
                  mailId,
                });
                setOk(true);
              }}
            >
              In Kalender übernehmen
            </Button>
          )}
          {ok && <span className="ml-2 text-xs text-teal-700">✓ im Kalender</span>}
        </div>
      ))}
    </div>
  );
}
