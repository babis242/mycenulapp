// src/features/emploi-du-temps/pages/InformerEnseignantsWhatsAppPage.tsx
//
// Informer les enseignants par WhatsApp (bouton « WhatsApp » de la page Validation, ou accès direct).
// L'admin/responsable choisit : la SEMAINE, les SPÉCIALITÉS (tout sélectionner, par cycle, ou une à
// une) et les SEMESTRES. La page affiche alors TOUS les enseignants programmés dans cette
// sélection, avec pour chacun son programme de la semaine (jour, créneau, salle, spécialité(s)) et un
// bouton qui ouvre WhatsApp (wa.me) avec le message déjà rédigé — uniquement les cours de CET
// enseignant. Message en anglais si tous ses cours sont en HND, en français sinon.
//
// Depuis la page Validation, la sélection est pré-remplie (cycle, semestre, semaine dans l'URL).
// Les cours qui débutent (message « syllabus + consignes ») restent proposés.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Loader2, MessageCircle, ArrowLeft, Copy, Check, Search, ChevronDown } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { bornesCreneau } from '@/lib/creneaux';
import { getInfosNotificationWhatsApp, type EnseignantWhatsApp, type CoursWhatsApp } from '../api';
import {
  getCoursDebutantsParEnseignant,
  construireMessageDebutCours,
  type CoursDebutant,
} from '../coursDebutants';
import SelecteurPerimetre from '@/features/referentiel/responsables/components/SelecteurPerimetre';
import {
  listSpecialitesPourPerimetre,
  type SpecialitePourPerimetre,
} from '@/features/referentiel/responsables/api';

const JOURS_EN: Record<string, string> = {
  Lundi: 'Monday',
  Mardi: 'Tuesday',
  Mercredi: 'Wednesday',
  Jeudi: 'Thursday',
  Vendredi: 'Friday',
  Samedi: 'Saturday',
  Dimanche: 'Sunday',
};
const JOUR_ORDRE: Record<string, number> = {
  Lundi: 0, Mardi: 1, Mercredi: 2, Jeudi: 3, Vendredi: 4, Samedi: 5,
};
const SEMESTRES = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'];

function traduireJour(jour: string, anglais: boolean): string {
  return anglais ? (JOURS_EN[jour] ?? jour) : jour;
}

// ── Dates (lundi de la semaine, sans décalage de fuseau) ──────────
const pad = (n: number) => String(n).padStart(2, '0');
function versISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function lundiDe(iso: string): string {
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(a, m - 1, j);
  const decalage = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - decalage);
  return versISO(d);
}
// Par défaut : la semaine en cours ; le dimanche, la semaine qui commence demain.
function semaineParDefaut(): string {
  const d = new Date();
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return lundiDe(versISO(d));
}
function formaterJJMM(iso: string, plusJours = 0): string {
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(a, m - 1, j + plusJours);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

// wa.me attend uniquement des chiffres, indicatif pays inclus. Un numéro local camerounais
// (9 chiffres, sans le 0 initial) est supposé être en +237 si aucun indicatif n'est présent.
function formaterNumeroWhatsapp(numero: string): string {
  const chiffres = numero.replace(/\D/g, '');
  if (chiffres.startsWith('237')) return chiffres;
  if (chiffres.length === 9) return `237${chiffres}`;
  return chiffres;
}

interface CoursCycle extends CoursWhatsApp {
  cycle: string;
}
interface EnseignantProgramme {
  enseignantId: string;
  nom: string;
  numeroWhatsapp: string | null;
  numeroCellulaire: string | null;
  cours: CoursCycle[];
}
interface DebutantCycle {
  cours: CoursDebutant;
  estHND: boolean;
}

function construireMessage(e: EnseignantProgramme, semaine: string): string {
  const estHND = e.cours.length > 0 && e.cours.every((c) => c.cycle.toUpperCase() === 'HND');
  const du = formaterJJMM(semaine);
  const au = formaterJJMM(semaine, 5);
  if (estHND) {
    const lignes = e.cours.map(
      (c) =>
        `- ${traduireJour(c.jour, true)}, ${c.creneau}: ${c.ueNom}, room ${
          c.salleCode ?? 'to be confirmed'
        } (${c.specialites.filter(Boolean).join(', ') || 'N/A'})`
    );
    return [
      `Good day Sir/Madam ${e.nom},`,
      '',
      `Your timetable for the week of ${du} to ${au}:`,
      '',
      ...lignes,
      '',
      'The timetable will be available at the forums, and you may also consult it from your personal account.',
      '',
      'Thank you.',
    ].join('\n');
  }
  const lignes = e.cours.map(
    (c) =>
      `- ${c.jour}, ${c.creneau} : ${c.ueNom}, salle ${c.salleCode ?? 'à confirmer'} (${
        c.specialites.filter(Boolean).join(', ') || 'N/A'
      })`
  );
  return [
    `Bonjour Monsieur/Madame ${e.nom},`,
    '',
    `Votre programme pour la semaine du ${du} au ${au} :`,
    '',
    ...lignes,
    '',
    "L'emploi du temps sera disponible au niveau des forums, et vous pourrez également le consulter dans votre compte personnel.",
    '',
    'Merci.',
  ].join('\n');
}

export default function InformerEnseignantsWhatsAppPage() {
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const enLigne = useOnlineStatus();
  const perimetreIds =
    user?.role === 'responsable' ? user.perimetre_specialite_ids ?? [] : null;

  // Pré-remplissage depuis la page Validation (facultatif).
  const cycleUrl = (searchParams.get('cycle') || '').split('::')[0];
  const semestreUrl = searchParams.get('semestre') || '';
  const semaineUrl = searchParams.get('semaine') || '';

  const [semaine, setSemaine] = useState<string>(
    semaineUrl ? lundiDe(semaineUrl) : semaineParDefaut()
  );
  const [specialites, setSpecialites] = useState<SpecialitePourPerimetre[]>([]);
  const [chargementSpec, setChargementSpec] = useState(true);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [recherche, setRecherche] = useState('');
  const [semestres, setSemestres] = useState<Set<string>>(
    new Set(semestreUrl ? [semestreUrl] : [])
  );
  const [specOuvert, setSpecOuvert] = useState(!cycleUrl);

  const [enseignants, setEnseignants] = useState<EnseignantProgramme[]>([]);
  const [debutants, setDebutants] = useState<Map<string, DebutantCycle[]>>(new Map());
  const [chargement, setChargement] = useState(false);
  const [aCharge, setACharge] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [filtreNom, setFiltreNom] = useState('');
  const [copie, setCopie] = useState<string | null>(null);
  const jeton = useRef(0);

  // Liste des spécialités (limitée au périmètre d'un responsable).
  useEffect(() => {
    if (!enLigne) return;
    (async () => {
      setChargementSpec(true);
      try {
        let liste = await listSpecialitesPourPerimetre();
        if (perimetreIds) {
          const autorisees = new Set(perimetreIds);
          liste = liste.filter((s) => autorisees.has(s.id));
        }
        setSpecialites(liste);
        if (cycleUrl) {
          setSelection(
            new Set(liste.filter((s) => s.cycle === cycleUrl).map((s) => s.id))
          );
        }
      } catch (err) {
        setErreur(err instanceof Error ? err.message : 'Erreur de chargement des spécialités.');
      } finally {
        setChargementSpec(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enLigne]);

  function basculerSemestre(s: string) {
    setSemestres((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  async function afficher() {
    if (selection.size === 0 || semestres.size === 0) return;
    const moi = ++jeton.current;
    setChargement(true);
    setErreur(null);
    try {
      // Un appel par (cycle, semestre) : on connaît ainsi le cycle de chaque cours (langue du message).
      const parCycle = new Map<string, string[]>();
      for (const s of specialites) {
        if (!selection.has(s.id)) continue;
        const c = s.cycle || '';
        parCycle.set(c, [...(parCycle.get(c) ?? []), s.id]);
      }
      const fusion = new Map<string, EnseignantProgramme>();
      const fusionDeb = new Map<string, DebutantCycle[]>();
      for (const [cycle, ids] of parCycle) {
        for (const sem of Array.from(semestres).sort()) {
          const donnees: EnseignantWhatsApp[] = await getInfosNotificationWhatsApp(ids, semaine, sem);
          for (const e of donnees) {
            let cible = fusion.get(e.enseignantId);
            if (!cible) {
              cible = {
                enseignantId: e.enseignantId,
                nom: e.nom,
                numeroWhatsapp: e.numeroWhatsapp,
                numeroCellulaire: e.numeroCellulaire,
                cours: [],
              };
              fusion.set(e.enseignantId, cible);
            }
            for (const c of e.cours) {
              const doublon = cible.cours.some(
                (x) =>
                  x.ueNom === c.ueNom && x.jour === c.jour && x.creneau === c.creneau
              );
              if (!doublon) cible.cours.push({ ...c, cycle });
              else {
                // Même séance vue depuis un autre cycle/semestre (tronc commun) : on fusionne les spécialités.
                const ex = cible.cours.find(
                  (x) => x.ueNom === c.ueNom && x.jour === c.jour && x.creneau === c.creneau
                )!;
                ex.specialites = Array.from(new Set([...ex.specialites, ...c.specialites]));
              }
            }
          }
          try {
            const deb = await getCoursDebutantsParEnseignant(ids, semaine, sem);
            for (const [ensId, liste] of deb) {
              const actuel = fusionDeb.get(ensId) ?? [];
              for (const c of liste) {
                if (!actuel.some((x) => x.cours.ueNom === c.ueNom)) {
                  actuel.push({ cours: c, estHND: cycle.toUpperCase() === 'HND' });
                }
              }
              fusionDeb.set(ensId, actuel);
            }
          } catch {
            /* les cours qui débutent sont facultatifs */
          }
        }
      }
      if (moi !== jeton.current) return; // une sélection plus récente a pris le relais
      for (const e of fusion.values()) {
        e.cours.sort(
          (a, b) =>
            (JOUR_ORDRE[a.jour] ?? 0) - (JOUR_ORDRE[b.jour] ?? 0) ||
            (bornesCreneau(a.creneau)?.debut ?? 0) - (bornesCreneau(b.creneau)?.debut ?? 0)
        );
      }
      setEnseignants(Array.from(fusion.values()).sort((a, b) => a.nom.localeCompare(b.nom)));
      setDebutants(fusionDeb);
      setACharge(true);
    } catch (err) {
      if (moi === jeton.current)
        setErreur(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      if (moi === jeton.current) setChargement(false);
    }
  }

  // Si on arrive depuis la page Validation, la sélection est complète : on affiche directement.
  const autoLance = useRef(false);
  useEffect(() => {
    if (autoLance.current) return;
    if (cycleUrl && semestreUrl && semaineUrl && selection.size > 0 && semestres.size > 0) {
      autoLance.current = true;
      void afficher();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, semestres]);

  function ouvrirWhatsApp(e: EnseignantProgramme, message: string) {
    const numero = e.numeroWhatsapp || e.numeroCellulaire;
    const lien = numero
      ? `https://wa.me/${formaterNumeroWhatsapp(numero)}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(lien, '_blank');
  }

  async function copier(id: string, message: string) {
    try {
      await navigator.clipboard.writeText(message);
      setCopie(id);
      setTimeout(() => setCopie((c) => (c === id ? null : c)), 1500);
    } catch {
      /* presse-papiers indisponible */
    }
  }

  const visibles = useMemo(() => {
    const q = filtreNom.trim().toLowerCase();
    return q ? enseignants.filter((e) => e.nom.toLowerCase().includes(q)) : enseignants;
  }, [enseignants, filtreNom]);
  const sansNumero = enseignants.filter((e) => !(e.numeroWhatsapp || e.numeroCellulaire)).length;
  const retourValidation =
    searchParams.get('cycle') && semestreUrl && semaineUrl
      ? `/emploi-du-temps/validation?cycle=${encodeURIComponent(
          searchParams.get('cycle') || ''
        )}&semestre=${encodeURIComponent(semestreUrl)}&semaine=${semaineUrl}`
      : '/emploi-du-temps/validation';

  return (
    <div className="p-4 md:p-6 max-w-4xl">
      <Link
        to={retourValidation}
        className="inline-flex items-center gap-2 text-sm font-bold text-gray-500 hover:text-gray-800 mb-4"
      >
        <ArrowLeft size={16} /> Retour à la validation
      </Link>

      <h1 className="text-xl font-extrabold text-gray-900 mb-1">
        Informer les enseignants via WhatsApp
      </h1>
      <p className="text-sm text-gray-500 mb-5">
        Choisissez la semaine, les spécialités et les semestres : la page liste tous les enseignants
        programmés avec leur programme de la semaine.
      </p>

      {!enLigne ? (
        <p className="text-sm text-gray-500">Fonction disponible uniquement en ligne.</p>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-4 mb-5">
            <div className="flex flex-wrap items-end gap-4">
              <label className="text-xs font-bold text-gray-500">
                Semaine (lundi)
                <input
                  type="date"
                  value={semaine}
                  onChange={(ev) => ev.target.value && setSemaine(lundiDe(ev.target.value))}
                  className="block mt-1 border border-gray-200 rounded-lg px-3 py-2 text-sm font-bold text-gray-900"
                />
              </label>
              <p className="text-xs text-gray-500 pb-2">
                du {formaterJJMM(semaine)} au {formaterJJMM(semaine, 5)}
              </p>
            </div>

            <div>
              <p className="text-xs font-bold text-gray-500 mb-2">Semestres</p>
              <div className="flex flex-wrap gap-2">
                {SEMESTRES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => basculerSemestre(s)}
                    className={`rounded-full px-4 py-1.5 text-sm font-bold border ${
                      semestres.has(s)
                        ? 'bg-green-600 border-green-600 text-white'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {s}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setSemestres(semestres.size === SEMESTRES.length ? new Set() : new Set(SEMESTRES))
                  }
                  className="rounded-full px-4 py-1.5 text-sm font-bold text-green-700 hover:bg-green-50"
                >
                  {semestres.size === SEMESTRES.length ? 'Tout décocher' : 'Tous'}
                </button>
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setSpecOuvert((o) => !o)}
                className="flex items-center gap-2 text-xs font-bold text-gray-500"
              >
                Spécialités ({selection.size} sélectionnée{selection.size > 1 ? 's' : ''})
                <ChevronDown size={14} className={specOuvert ? 'rotate-180' : ''} />
              </button>
              {specOuvert && (
                <div className="mt-2">
                  <SelecteurPerimetre
                    specialites={specialites}
                    chargement={chargementSpec}
                    selection={selection}
                    onChange={setSelection}
                    recherche={recherche}
                    onRecherche={setRecherche}
                  />
                </div>
              )}
            </div>

            <button
              onClick={() => void afficher()}
              disabled={chargement || selection.size === 0 || semestres.size === 0}
              className="flex items-center gap-2 bg-green-600 rounded-full px-5 py-2.5 text-sm font-bold text-white hover:bg-green-700 disabled:opacity-40"
            >
              {chargement ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} />}
              Afficher les enseignants programmés
            </button>
            {(selection.size === 0 || semestres.size === 0) && (
              <p className="text-xs text-gray-400">
                Sélectionnez au moins une spécialité et un semestre.
              </p>
            )}
          </div>

          {erreur && <p className="text-sm text-red-600 mb-3">{erreur}</p>}

          {chargement ? (
            <div className="flex items-center gap-2 text-gray-500 text-sm">
              <Loader2 size={16} className="animate-spin" /> Chargement…
            </div>
          ) : aCharge && enseignants.length === 0 ? (
            <p className="text-sm text-gray-500">
              Aucun enseignant programmé pour cette sélection et cette semaine.
            </p>
          ) : aCharge ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-sm font-extrabold text-gray-900">
                  {enseignants.length} enseignant{enseignants.length > 1 ? 's' : ''} programmé
                  {enseignants.length > 1 ? 's' : ''}
                  {sansNumero > 0 && (
                    <span className="ml-2 text-xs font-bold text-amber-700">
                      {sansNumero} sans numéro enregistré
                    </span>
                  )}
                </p>
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    value={filtreNom}
                    onChange={(ev) => setFiltreNom(ev.target.value)}
                    placeholder="Rechercher un enseignant"
                    className="border border-gray-200 rounded-full pl-9 pr-3 py-2 text-sm"
                  />
                </div>
              </div>

              {visibles.map((e) => {
                const numero = e.numeroWhatsapp || e.numeroCellulaire;
                const message = construireMessage(e, semaine);
                const anglais =
                  e.cours.length > 0 && e.cours.every((c) => c.cycle.toUpperCase() === 'HND');
                return (
                  <div key={e.enseignantId} className="bg-white rounded-2xl border border-gray-100 p-4">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div>
                        <p className="font-bold text-gray-900">{e.nom}</p>
                        <p className="text-xs text-gray-500">
                          {numero ? numero : 'Aucun numéro WhatsApp/cellulaire enregistré'}
                          {' · '}
                          {e.cours.length} cours
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() => void copier(e.enseignantId, message)}
                          className="flex items-center gap-2 border border-gray-200 rounded-full px-3 py-2 text-xs font-bold text-gray-600 hover:bg-gray-50"
                        >
                          {copie === e.enseignantId ? <Check size={14} /> : <Copy size={14} />}
                          {copie === e.enseignantId ? 'Copié' : 'Copier'}
                        </button>
                        <button
                          onClick={() => ouvrirWhatsApp(e, message)}
                          className="flex items-center gap-2 bg-green-600 rounded-full px-4 py-2 text-sm font-bold text-white hover:bg-green-700"
                        >
                          <MessageCircle size={16} /> Ouvrir WhatsApp
                        </button>
                      </div>
                    </div>

                    <ul className="mt-3 space-y-1">
                      {e.cours.map((c, i) => (
                        <li key={i} className="text-sm text-gray-700">
                          <span className="font-bold text-gray-900">
                            {traduireJour(c.jour, anglais)} · {c.creneau}
                          </span>{' '}
                          — {c.ueNom}
                          <span className="text-xs text-gray-500">
                            {' '}
                            · {c.salleCode ?? (anglais ? 'room TBC' : 'salle à confirmer')} ·{' '}
                            {c.specialites.filter(Boolean).join(', ') || 'N/A'}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {(debutants.get(e.enseignantId) ?? []).length > 0 && (
                      <div className="mt-3 pt-3 border-t border-gray-100 space-y-2">
                        <p className="text-xs font-extrabold text-gray-400 uppercase tracking-wide">
                          Cours qui débutent
                        </p>
                        {(debutants.get(e.enseignantId) ?? []).map(({ cours: c, estHND }) => (
                          <div
                            key={c.ueNom}
                            className="flex items-center justify-between gap-3 flex-wrap"
                          >
                            <div>
                              <p className="text-sm font-bold text-gray-900">{c.ueNom}</p>
                              <p className="text-xs text-gray-500">
                                {traduireJour(c.jour, estHND)} · {c.creneau}
                                {!c.syllabusUrl && ' · syllabus introuvable'}
                              </p>
                            </div>
                            <button
                              onClick={() => ouvrirWhatsApp(e, construireMessageDebutCours(c, estHND))}
                              className="flex items-center gap-2 bg-green-600 rounded-full px-4 py-2 text-sm font-bold text-white hover:bg-green-700"
                            >
                              <MessageCircle size={16} /> Syllabus + consignes
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}