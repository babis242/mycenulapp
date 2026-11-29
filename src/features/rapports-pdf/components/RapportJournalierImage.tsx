// src/features/rapports-pdf/components/RapportJournalierImage.tsx
import { forwardRef, useEffect, useRef, useState } from 'react';
import { Download, Loader2, Share2 } from 'lucide-react';
import {
  elementVersPng,
  partagerImage,
  telechargerBlob,
} from '../lib/exportImage';

// ── Données attendues (indépendantes du reste de l'app : on adapte le
//    rapport existant vers ce format, voir l'exemple d'intégration) ──
export interface DonneesImageJournee {
  dateISO: string; // YYYY-MM-DD
  genereLe: string; // ex. "27/11/2026 à 18h00"
  programmes: number;
  effectues: number;
  justifiees: number;
  nonJustifiees: number;
  aVenir: number;
  annules: number;
  retards: {
    enseignant: string;
    minutes: number;
    cours: string;
    specialite?: string;
    creneau: string;
  }[];
  absences: {
    enseignant: string;
    cours: string;
    specialite?: string;
    creneau: string;
    statut: 'justifiee' | 'en_attente' | 'non_justifiee' | string;
    motif?: string | null;
  }[];
}

const L = 1080; // largeur de l'image

const S = {
  carte: {
    width: L,
    background: '#f4f4f5',
    fontFamily: "Nunito, 'Helvetica Neue', Arial, sans-serif",
    color: '#111',
  } as const,
};

function Pastille({
  texte,
  fond,
  couleur,
}: {
  texte: string;
  fond: string;
  couleur: string;
}) {
  return (
    <span
      style={{
        fontSize: 13,
        fontWeight: 800,
        padding: '3px 11px',
        borderRadius: 99,
        whiteSpace: 'nowrap',
        background: fond,
        color: couleur,
      }}
    >
      {texte}
    </span>
  );
}

function Ligne({
  nom,
  detail,
  pastille,
}: {
  nom: string;
  detail: string;
  pastille?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 14,
        alignItems: 'center',
        padding: '13px 24px',
        borderTop: '1px solid #f4f4f5',
        fontSize: 16,
      }}
    >
      <span style={{ fontWeight: 800, minWidth: 230 }}>{nom}</span>
      <span style={{ color: '#52525b', fontWeight: 600, flex: 1 }}>
        {detail}
      </span>
      {pastille}
    </div>
  );
}

function Bloc({
  titre,
  nombre,
  fond,
  couleur,
  accent,
  children,
}: {
  titre: string;
  nombre: number;
  fond: string;
  couleur: string;
  accent: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        marginTop: 22,
        background: '#fff',
        borderRadius: 22,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '16px 24px',
          fontWeight: 900,
          fontSize: 19,
          background: fond,
          color: couleur,
        }}
      >
        {titre}
        <span
          style={{
            marginLeft: 'auto',
            fontSize: 14,
            fontWeight: 800,
            padding: '3px 12px',
            borderRadius: 99,
            background: accent,
            color: '#fff',
          }}
        >
          {nombre}
        </span>
      </div>
      {children}
    </div>
  );
}

function SousTitre({ texte }: { texte: string }) {
  return (
    <div
      style={{
        padding: '10px 24px 4px',
        fontSize: 13,
        fontWeight: 800,
        color: '#a1a1aa',
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        borderTop: '1px solid #f4f4f5',
      }}
    >
      {texte}
    </div>
  );
}

function Chiffre({
  valeur,
  libelle,
  couleur = '#111',
}: {
  valeur: number;
  libelle: string;
  couleur?: string;
}) {
  return (
    <div style={{ background: '#fff', borderRadius: 20, padding: '20px 22px' }}>
      <div
        style={{ fontSize: 44, fontWeight: 900, lineHeight: 1, color: couleur }}
      >
        {valeur}
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: '#71717a' }}>
        {libelle}
      </div>
    </div>
  );
}

// L'image elle-même (largeur fixe 1080 px, hauteur selon le contenu).
export const CarteRapportJournee = forwardRef<
  HTMLDivElement,
  { d: DonneesImageJournee }
>(function CarteRapportJournee({ d }, ref) {
  const taux = d.programmes > 0 ? (d.effectues / d.programmes) * 100 : 0;
  const date = new Date(`${d.dateISO}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const absNon = d.absences.filter(
    (a) => a.statut !== 'justifiee' && a.statut !== 'en_attente'
  );
  const absAttente = d.absences.filter((a) => a.statut === 'en_attente');
  const absJust = d.absences.filter((a) => a.statut === 'justifiee');
  const rien = d.retards.length === 0 && d.absences.length === 0;
  const detail = (x: { cours: string; specialite?: string; creneau: string }) =>
    `${x.cours}${x.specialite ? ` · ${x.specialite}` : ''}`;

  return (
    <div ref={ref} style={S.carte}>
      <div
        style={{
          background: '#dc2626',
          color: '#fff',
          padding: '34px 44px 30px',
          display: 'flex',
          alignItems: 'center',
          gap: 22,
        }}
      >
        <img
          src="/logo-cenulape.png"
          alt=""
          style={{
            height: 74,
            background: '#fff',
            borderRadius: 14,
            padding: 8,
          }}
        />
        <div>
          <div style={{ fontSize: 34, fontWeight: 900, letterSpacing: -0.5 }}>
            Rapport de la journée
          </div>
          <div
            style={{
              fontSize: 19,
              opacity: 0.9,
              marginTop: 4,
              fontWeight: 600,
              textTransform: 'capitalize',
            }}
          >
            {date} · Service de la scolarité
          </div>
        </div>
      </div>

      <div style={{ padding: '30px 44px 12px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 16,
          }}
        >
          <Chiffre valeur={d.programmes} libelle="Cours programmés" />
          <Chiffre
            valeur={d.effectues}
            libelle="Cours effectués"
            couleur="#16a34a"
          />
          <Chiffre
            valeur={d.justifiees}
            libelle="Absences justifiées"
            couleur="#2563eb"
          />
          <Chiffre
            valeur={d.nonJustifiees}
            libelle="Absences non justifiées"
            couleur="#dc2626"
          />
        </div>

        <div
          style={{
            marginTop: 18,
            background: '#fff',
            borderRadius: 20,
            padding: '20px 24px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontWeight: 800,
              fontSize: 17,
              marginBottom: 10,
            }}
          >
            <span>Taux de réalisation</span>
            <span style={{ color: '#16a34a' }}>
              {taux.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %
            </span>
          </div>
          <div
            style={{
              height: 18,
              background: '#e4e4e7',
              borderRadius: 99,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${Math.min(100, taux)}%`,
                background: '#16a34a',
                borderRadius: 99,
              }}
            />
          </div>
          {(d.aVenir > 0 || d.annules > 0) && (
            <div
              style={{
                marginTop: 10,
                fontSize: 14,
                fontWeight: 700,
                color: '#71717a',
              }}
            >
              {d.aVenir > 0 && `${d.aVenir} cours pas encore tenus. `}
              {d.annules > 0 && `${d.annules} cours annulés (non comptés).`}
            </div>
          )}
        </div>

        {rien && (
          <div
            style={{
              marginTop: 22,
              background: '#f0fdf4',
              color: '#15803d',
              borderRadius: 22,
              padding: '26px 24px',
              textAlign: 'center',
              fontWeight: 900,
              fontSize: 19,
            }}
          >
            ✅ Aucun retard ni absence d'enseignant aujourd'hui
          </div>
        )}

        {d.retards.length > 0 && (
          <Bloc
            titre="⏱ Enseignants en retard"
            nombre={d.retards.length}
            fond="#fffbeb"
            couleur="#b45309"
            accent="#d97706"
          >
            {d.retards.map((x, i) => (
              <Ligne
                key={i}
                nom={x.enseignant}
                detail={`${detail(x)} · ${x.creneau}`}
                pastille={
                  <Pastille
                    texte={`+ ${x.minutes} min`}
                    fond="#fef3c7"
                    couleur="#b45309"
                  />
                }
              />
            ))}
          </Bloc>
        )}

        {d.absences.length > 0 && (
          <Bloc
            titre="🚫 Absences des enseignants"
            nombre={d.absences.length}
            fond="#fef2f2"
            couleur="#b91c1c"
            accent="#dc2626"
          >
            {absNon.length > 0 && (
              <>
                <SousTitre texte={`Non justifiées (${absNon.length})`} />
                {absNon.map((x, i) => (
                  <Ligne
                    key={i}
                    nom={x.enseignant}
                    detail={detail(x)}
                    pastille={
                      <Pastille
                        texte={x.creneau}
                        fond="#fee2e2"
                        couleur="#b91c1c"
                      />
                    }
                  />
                ))}
              </>
            )}
            {absAttente.length > 0 && (
              <>
                <SousTitre
                  texte={`Justificatif en attente (${absAttente.length})`}
                />
                {absAttente.map((x, i) => (
                  <Ligne
                    key={i}
                    nom={x.enseignant}
                    detail={detail(x)}
                    pastille={
                      <Pastille
                        texte={x.creneau}
                        fond="#fef3c7"
                        couleur="#b45309"
                      />
                    }
                  />
                ))}
              </>
            )}
            {absJust.length > 0 && (
              <>
                <SousTitre texte={`Justifiées (${absJust.length})`} />
                {absJust.map((x, i) => (
                  <Ligne
                    key={i}
                    nom={x.enseignant}
                    detail={`${detail(x)}${x.motif ? ` — ${x.motif}` : ''}`}
                    pastille={
                      <Pastille
                        texte={x.creneau}
                        fond="#dbeafe"
                        couleur="#1d4ed8"
                      />
                    }
                  />
                ))}
              </>
            )}
          </Bloc>
        )}
      </div>

      <div
        style={{
          textAlign: 'center',
          padding: 22,
          color: '#a1a1aa',
          fontSize: 14,
          fontWeight: 700,
        }}
      >
        CENULAPE · Rapport généré automatiquement le {d.genereLe}
      </div>
    </div>
  );
});

// Aperçu réduit à la largeur de l'écran + boutons Télécharger / Partager.
export default function RapportJournalierImage({
  donnees,
}: {
  donnees: DonneesImageJournee;
}) {
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<HTMLDivElement>(null);
  const [echelle, setEchelle] = useState(1);
  const [hauteur, setHauteur] = useState(0);
  const [action, setAction] = useState<'dl' | 'partage' | null>(null);
  const [erreur, setErreur] = useState('');
  const [urlImage, setUrlImage] = useState<string | null>(null);

  useEffect(() => {
    const maj = () => {
      const w = conteneur.current?.clientWidth ?? L;
      setEchelle(Math.min(1, w / L));
      setHauteur(carte.current?.offsetHeight ?? 0);
    };
    maj();
    const ro = new ResizeObserver(maj);
    if (conteneur.current) ro.observe(conteneur.current);
    if (carte.current) ro.observe(carte.current);
    return () => ro.disconnect();
  }, [donnees]);

  const nomFichier = `rapport-journee-${donnees.dateISO}.png`;

  async function lancer(type: 'dl' | 'partage') {
    if (!carte.current) return;
    setErreur('');
    setAction(type);
    try {
      const blob = await elementVersPng(carte.current);
      setUrlImage((ancien) => {
        if (ancien) URL.revokeObjectURL(ancien);
        return URL.createObjectURL(blob);
      });
      if (type === 'dl') telechargerBlob(blob, nomFichier);
      else await partagerImage(blob, nomFichier, 'Rapport de la journée');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Échec de la génération.');
    } finally {
      setAction(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          onClick={() => lancer('dl')}
          disabled={action !== null}
          className="flex items-center gap-1.5 bg-red-600 rounded-full px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
        >
          {action === 'dl' ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Download size={14} />
          )}
          Télécharger l'image
        </button>
        <button
          onClick={() => lancer('partage')}
          disabled={action !== null}
          className="flex items-center gap-1.5 bg-green-600 rounded-full px-4 py-2.5 text-xs font-bold text-white hover:bg-green-700 disabled:opacity-60"
        >
          {action === 'partage' ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Share2 size={14} />
          )}
          Partager (WhatsApp)
        </button>
      </div>
      {erreur && (
        <p className="text-xs font-semibold text-red-600 mb-3">{erreur}</p>
      )}

      {urlImage && (
        <div className="bg-white rounded-2xl p-4 mb-4">
          <p className="text-xs font-bold text-green-700 mb-2">
            Image générée. Si le téléchargement ne démarre pas, appuie
            longuement sur l'image pour l'enregistrer.
          </p>
          <img
            src={urlImage}
            alt="Rapport de la journée"
            className="w-full rounded-xl"
          />
          <a
            href={urlImage}
            download={nomFichier}
            className="inline-block mt-2 text-xs font-bold text-red-600 underline"
          >
            Télécharger via ce lien
          </a>
        </div>
      )}

      <div ref={conteneur} className="w-full overflow-hidden rounded-2xl">
        <div style={{ height: hauteur * echelle }}>
          <div
            style={{
              width: L,
              transform: `scale(${echelle})`,
              transformOrigin: 'top left',
            }}
          >
            <CarteRapportJournee ref={carte} d={donnees} />
          </div>
        </div>
      </div>
    </div>
  );
}