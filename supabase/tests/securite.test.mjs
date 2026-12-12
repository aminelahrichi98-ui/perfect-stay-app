import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
const R = new URL("../migrations/", import.meta.url).pathname;

await db.exec(`
  create role authenticated;
  create role anon;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  grant usage on schema public to authenticated;
  grant usage on schema auth to authenticated;
`);
const FICHIERS = ["0001_fondations.sql", "0002_logements.sql", "0003_calendrier.sql", "0005_comptabilite.sql", "0007_operations.sql", "0008_taches.sql", "0009_crm_marketing.sql", "0010_strategie_rh.sql", "0011_versements_sejour.sql", "0012_menage_encaisse_par.sql", "0013_estimateur.sql", "0014_creative_intelligence.sql", "0015_estimateur_v2.sql", "0016_estimateur_pdf.sql", "0017_recrutement.sql", "0018_recrutement_poste_actuel.sql", "0019_recrutement_postes.sql", "0020_meta_ads.sql"];
for (let passe = 0; passe < 2; passe++) {
  for (const f of FICHIERS) await db.exec(readFileSync(R + f, "utf8")); // la 2e passe vérifie que les scripts sont relançables
  if (passe === 0) await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated;`);
}
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated;`);
console.log("✔ scripts 0001, 0002, 0003, 0005, 0007 et 0008 exécutés deux fois sans erreur");

// Comptes : le premier devient administrateur grâce au déclencheur
const ids = {};
const creer = async (nom, email) => {
  const r = await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, JSON.stringify({ prenom: nom })]);
  ids[nom] = r.rows[0].id;
};
await creer("amine", "amine@x.ma");
const admin = (await db.query(`select is_admin from public.profiles where id=$1`, [ids.amine])).rows[0];
assert.equal(admin.is_admin, true);
console.log("✔ le premier compte est administrateur");

await creer("abdel", "abdel@x.ma"); // pas de profil auto : 2e compte
const nbProfils = (await db.query(`select count(*)::int n from public.profiles`)).rows[0].n;
assert.equal(nbProfils, 1);
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'abdel@x.ma','Abdel','K','equipe')`, [ids.abdel]);
await db.query(`insert into public.permissions (user_id,module,can_view,can_edit) values ($1,'logements',true,true),($1,'parametres',true,true)`, [ids.abdel]);
await creer("proprio", "p@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'p@x.ma','Pro','P','proprietaire')`, [ids.proprio]);
await creer("equipe2", "e2@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'e2@x.ma','E','2','equipe')`, [ids.equipe2]);

const comme = async (qui, sql, params = []) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${ids[qui]}', false);`);
  try { return await db.query(sql, params); }
  finally { await db.exec(`reset role;`); }
};
const echoue = async (qui, sql, params, motif) => {
  let err = null;
  try { await comme(qui, sql, params); } catch (e) { err = e; }
  assert.ok(err, `devrait échouer : ${motif}`);
};

// Abdelkarim crée un logement avec ses tarifs
const lg = (await comme("abdel", `insert into public.logements (nom, ville, frais_menage, taux_commission) values ('Villa Test','Marrakech',300,15) returning id`)).rows[0].id;
console.log("✔ Abdelkarim peut créer un logement");

// Un propriétaire sans droit Logements ne voit rien
assert.equal((await comme("proprio", `select * from public.logements`)).rows.length, 0);
assert.equal((await comme("equipe2", `select * from public.logements`)).rows.length, 0);
console.log("✔ propriétaire et membre sans droit ne voient aucun logement");

// Taux invalide refusé
await echoue("abdel", `insert into public.logements (nom, taux_commission) values ('X', 120)`, [], "taux > 100");
console.log("✔ taux de commission > 100 % refusé");

// Rattachement : seulement un compte propriétaire
await comme("abdel", `insert into public.logement_proprietaires values ($1,$2)`, [lg, ids.proprio]);
await echoue("abdel", `insert into public.logement_proprietaires values ($1,$2)`, [lg, ids.equipe2], "compte non propriétaire");
console.log("✔ seul un compte Propriétaire peut être rattaché");

// Abdelkarim voit la liste des propriétaires (pour les rattacher) mais pas les autres comptes via cette règle
const vus = (await comme("abdel", `select type from public.profiles`)).rows.map(r => r.type);
assert.ok(vus.includes("proprietaire"));
console.log("✔ liste des propriétaires accessible pour le rattachement");

// Documents
await comme("abdel", `insert into public.documents (logement_id,type,nom,chemin,televerse_par) values ($1,'etat_des_lieux','EDL','a/b.jpg',$2)`, [lg, ids.abdel]);
await echoue("abdel", `insert into public.documents (logement_id,type,nom,chemin) values ($1,'fiche_police','FP','a/c.pdf')`, [lg], "fiche de police sans droit");
await db.query(`insert into public.documents (logement_id,type,nom,chemin) values ($1,'fiche_police','FP','a/c.pdf')`, [lg]);
const vusDocs = (await comme("abdel", `select type from public.documents`)).rows.map(r => r.type);
assert.deepEqual(vusDocs, ["etat_des_lieux"]);
console.log("✔ fiches de police invisibles et non ajoutables sans droit explicite");

const maj = await comme("abdel", `update public.documents set horodatage = now() - interval '1 day' where type='etat_des_lieux' returning id`);
assert.equal(maj.rows.length, 0); // la règle de sécurité ignore la tentative : rien n'est modifié
// Même avec un accès « serveur » (qui contourne les règles), le déclencheur interdit la modification
let trig = null; try { await db.query(`update public.documents set horodatage = now() - interval '1 day'`); } catch (e) { trig = e; }
assert.ok(trig && /ne peut pas être modifié/.test(trig.message));
const del = await comme("abdel", `delete from public.documents where type='etat_des_lieux' returning id`);
assert.equal(del.rows.length, 0);
console.log("✔ état des lieux : horodatage non modifiable, suppression réservée à l'administrateur");
const delAdmin = await comme("amine", `delete from public.documents where type='etat_des_lieux' returning id`);
assert.equal(delAdmin.rows.length, 1);
console.log("✔ l'administrateur peut le supprimer");

// Droit aux fiches de police
await db.query(`insert into public.permissions values ($1,'documents_sensibles',true,true)`, [ids.abdel]);
await comme("abdel", `insert into public.documents (logement_id,type,nom,chemin) values ($1,'fiche_police','FP2','a/d.pdf')`, [lg]);
console.log("✔ avec le droit explicite, les fiches de police sont accessibles");

// Versements : invisibles pour Abdelkarim
await db.query(`insert into public.versements (logement_id,date_versement,montant_recu,taux_commission) values ($1,'2026-09-01',5000,20)`, [lg]);
assert.equal((await comme("abdel", `select * from public.versements`)).rows.length, 0);
assert.equal((await comme("amine", `select * from public.versements`)).rows.length, 1);
await echoue("abdel", `insert into public.versements (logement_id,date_versement,montant_recu,taux_commission) values ($1,'2026-09-02',100,20)`, [lg], "versement sans droit comptabilité");
console.log("✔ versements invisibles et non saisissables pour Abdelkarim");

// Identifiant d'ancienne app unique (pas de doublon à la relance)
await db.query(`insert into public.logements (nom, ancien_id) values ('Ancien 1','old-1')`);
let dup = null; try { await db.query(`insert into public.logements (nom, ancien_id) values ('Ancien 1 bis','old-1')`); } catch (e) { dup = e; }
assert.ok(dup);
console.log("✔ un même logement de l'ancienne app ne peut pas être importé deux fois");

// Suppression d'un logement : administrateur seulement
assert.equal((await comme("abdel", `delete from public.logements where id=$1 returning id`, [lg])).rows.length, 0);
console.log("✔ Abdelkarim ne peut pas supprimer un logement");

// ---------- Phase 3 : réservations et ménages ----------
await db.query(`insert into public.permissions values ($1,'calendrier',true,true),($1,'menage',true,true)`, [ids.abdel]);
const ical = (await db.query(`insert into public.logement_ical (logement_id, url) values ($1,'https://example.com/a.ics') returning id`, [lg])).rows[0].id;
const resa = (await db.query(`insert into public.reservations (logement_id, ical_id, uid, arrivee, depart) values ($1,$2,'uid-1','2026-10-10','2026-10-14') returning id`, [lg, ical])).rows[0].id;
assert.equal((await comme("abdel", `select * from public.reservations`)).rows.length, 1);
assert.equal((await comme("equipe2", `select * from public.reservations`)).rows.length, 0);
assert.equal((await comme("proprio", `select * from public.reservations`)).rows.length, 0);
console.log("✔ réservations lisibles avec le droit Calendrier seulement");

await echoue("abdel", `insert into public.reservations (logement_id, uid, arrivee, depart) values ($1,'x','2026-11-01','2026-11-03')`, [lg], "écriture directe");
const maj2 = await comme("abdel", `update public.reservations set statut='annulee' returning id`);
assert.equal(maj2.rows.length, 0);
console.log("✔ aucune écriture directe sur les réservations (seule la synchronisation serveur le peut)");

let sens = null; try { await db.query(`insert into public.reservations (logement_id, uid, arrivee, depart) values ($1,'y','2026-11-05','2026-11-05')`, [lg]); } catch (e) { sens = e; }
assert.ok(sens);
let doublon = null; try { await db.query(`insert into public.reservations (logement_id, ical_id, uid, arrivee, depart) values ($1,$2,'uid-1','2026-12-01','2026-12-03')`, [lg, ical]); } catch (e) { doublon = e; }
assert.ok(doublon);
console.log("✔ départ avant arrivée refusé, pas de doublon pour un même événement iCal");

// Tâches : un ménage automatique par réservation, visible via le droit Ménage
await db.query(`insert into public.taches (titre, type, logement_id, reservation_id, responsable_id, echeance, cree_auto) values ('Ménage — Villa Test','menage',$1,$2,$3,'2026-10-14',true)`, [lg, resa, ids.abdel]);
await db.query(`insert into public.taches (titre, type, pole) values ('Relancer le comptable','tache','Comptabilité')`);
const vuesAbdel = (await comme("abdel", `select titre from public.taches`)).rows.map((r) => r.titre);
assert.deepEqual(vuesAbdel, ["Ménage — Villa Test"]);
console.log("✔ avec le droit Ménage, on voit les ménages mais pas les autres tâches");
let deuxMenages = null; try { await db.query(`insert into public.taches (titre, type, logement_id, reservation_id) values ('Doublon','menage',$1,$2)`, [lg, resa]); } catch (e) { deuxMenages = e; }
assert.ok(deuxMenages);
console.log("✔ un seul ménage automatique par réservation");

// Un prestataire ne voit que les tâches qui lui sont attribuées
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'pr@x.ma','Pre','S','prestataire')`, [ (await db.query(`insert into auth.users (email) values ('pr@x.ma') returning id`)).rows[0].id ]);
const prest = (await db.query(`select id from public.profiles where email='pr@x.ma'`)).rows[0].id;
ids.prest = prest;
await db.query(`insert into public.taches (titre, type, responsable_id) values ('Ménage assigné','menage',$1)`, [prest]);
const vuesPrest = (await comme("prest", `select titre from public.taches`)).rows.map((r) => r.titre);
assert.deepEqual(vuesPrest, ["Ménage assigné"]);
const majPrest = await comme("prest", `update public.taches set statut='termine' where titre='Ménage assigné' returning id`);
assert.equal(majPrest.rows.length, 1);
const majAutre = await comme("prest", `update public.taches set statut='termine' where titre='Relancer le comptable' returning id`);
assert.equal(majAutre.rows.length, 0);
console.log("✔ un prestataire ne voit et ne termine que ses propres tâches");

// Réglage « responsable des ménages »
await db.query(`update public.entreprise set responsable_menage=$1 where id=1`, [ids.abdel]);
assert.equal((await comme("abdel", `select responsable_menage from public.entreprise`)).rows[0].responsable_menage, ids.abdel);
console.log("✔ le responsable des ménages par défaut est lisible pour le calendrier");


// ---------- Phase 4 : comptabilité, factures, Espace propriétaire ----------
await creer("proprio2", "p2@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'p2@x.ma','Pro','Deux','proprietaire')`, [ids.proprio2]);
const lg2 = (await db.query(`insert into public.logements (nom, ville) values ('Appart Autre','Casablanca') returning id`)).rows[0].id;
await db.query(`insert into public.logement_proprietaires values ($1,$2)`, [lg2, ids.proprio2]);
await db.query(`insert into public.versements (logement_id,date_versement,montant_recu,frais_menage,taux_commission) values ($1,'2026-09-05',3000,200,18)`, [lg2]);
await db.query(
  `insert into public.depenses (date_depense, logement_id, categorie, description, montant) values
   ('2026-09-10',$1,'maintenance','Plomberie',450), ('2026-09-11',$1,'marketing','Publicité',1000), ('2026-09-12',$2,'maintenance','Serrure',300)`,
  [lg, lg2],
);

// Dépenses : comptabilité seulement
assert.equal((await comme("abdel", `select * from public.depenses`)).rows.length, 0);
assert.equal((await comme("amine", `select * from public.depenses`)).rows.length, 3);
await echoue("abdel", `insert into public.depenses (date_depense, categorie, montant) values ('2026-09-20','linge',100)`, [], "dépense sans droit comptabilité");
let negatif = null; try { await db.query(`insert into public.depenses (date_depense, categorie, montant) values ('2026-09-20','linge',-5)`); } catch (e) { negatif = e; }
assert.ok(negatif);
let categorieInconnue = null; try { await db.query(`insert into public.depenses (date_depense, categorie, montant) values ('2026-09-20','vacances',50)`); } catch (e) { categorieInconnue = e; }
assert.ok(categorieInconnue);
console.log("✔ dépenses : comptabilité seulement, montant positif, catégories contrôlées");

// Espace propriétaire : chacun ne voit QUE ses logements, via des vues limitées
const vue = async (qui, nom) => (await comme(qui, `select * from public.${nom}`)).rows;
const l1 = await vue("proprio", "proprietaire_logements");
assert.deepEqual(l1.map((r) => r.nom), ["Villa Test"]);
assert.ok(!("code_acces" in l1[0]) && !("wifi_mot_de_passe" in l1[0]) && !("notes" in l1[0]) && !("taux_commission" in l1[0]));
assert.deepEqual((await vue("proprio2", "proprietaire_logements")).map((r) => r.nom), ["Appart Autre"]);
assert.equal((await vue("equipe2", "proprietaire_logements")).length, 0);
assert.equal((await vue("proprio", "proprietaire_versements")).length, 1);
assert.equal(Number((await vue("proprio2", "proprietaire_versements"))[0].montant_recu), 3000);
const maint = await vue("proprio", "proprietaire_maintenance");
assert.deepEqual(maint, []); // la maintenance vient des frais d'incidents (testés plus bas), jamais des dépenses internes
assert.equal((await vue("proprio", "proprietaire_reservations")).length, 1);
assert.equal((await vue("proprio2", "proprietaire_reservations")).length, 0);
console.log("✔ chaque propriétaire ne voit que ses logements, ses versements, sa maintenance et son calendrier");

for (const t of ["logements", "versements", "depenses", "reservations", "documents"]) {
  assert.equal((await comme("proprio", `select * from public.${t}`)).rows.length, 0, `le propriétaire ne doit pas lire ${t}`);
}
console.log("✔ un propriétaire ne peut lire aucune table interne directement");

await db.exec(`set role anon;`);
let anonErr = null; try { await db.query(`select * from public.proprietaire_logements`); } catch (e) { anonErr = e; }
await db.exec(`reset role;`);
assert.ok(anonErr);
console.log("✔ un visiteur non connecté ne voit rien des vues propriétaire");

// Factures : numérotation continue, sans trou, chronologique
const emettre = (logement, mois, date, ttc = 940) =>
  db.query(
    `select * from public.emettre_facture($1,$2,$3,'{"nom":"M. Alami"}','{"raison_sociale":"Perfect Stay"}','[]',$4,20,$5,$6,$7)`,
    [logement, mois, date, Math.round((ttc / 1.2) * 100) / 100, Math.round((ttc - ttc / 1.2) * 100) / 100, ttc, ids.amine],
  );
const f1 = (await emettre(lg, "2026-09-01", "2026-10-01")).rows[0];
const f2 = (await emettre(lg2, "2026-09-01", "2026-10-01")).rows[0];
assert.equal(f1.numero, "PS-2026-0001");
assert.equal(f2.numero, "PS-2026-0002");
let doublonFacture = null; try { await emettre(lg, "2026-09-01", "2026-10-02"); } catch (e) { doublonFacture = e; }
assert.ok(doublonFacture, "une seule facture active par logement et par mois");
const f3 = (await emettre(lg2, "2026-08-01", "2026-10-02")).rows[0];
assert.equal(f3.numero, "PS-2026-0003", "l'échec précédent ne doit pas consommer de numéro");
let antidatee = null; try { await emettre(lg, "2026-07-01", "2026-09-15"); } catch (e) { antidatee = e; }
assert.ok(antidatee, "pas de facture antidatée");
const f4 = (await emettre(lg, "2026-07-01", "2026-10-03")).rows[0];
assert.equal(f4.numero, "PS-2026-0004", "pas de trou dans la numérotation");
const f5 = (await emettre(lg, "2027-01-01", "2027-01-05")).rows[0];
assert.equal(f5.numero, "PS-2027-0001", "la numérotation repart à 1 chaque année");
console.log("✔ factures : PS-AAAA-NNNN continues, sans trou, chronologiques, une seule par logement et par mois");

// Factures figées
let modif = null; try { await db.query(`update public.factures set total_ttc = 1 where id=$1`, [f1.id]); } catch (e) { modif = e; }
assert.ok(modif);
let supp = null; try { await db.query(`delete from public.factures where id=$1`, [f1.id]); } catch (e) { supp = e; }
assert.ok(supp);
await db.query(`update public.factures set chemin_pdf='lg/f1.pdf' where id=$1`, [f1.id]);
await db.query(`update public.factures set statut='annulee' where id=$1`, [f4.id]);
console.log("✔ une facture émise ne se modifie ni ne se supprime (seuls le PDF et l'annulation changent)");

// Personne ne peut émettre une facture depuis l'application des utilisateurs
let emissionDirecte = null;
try {
  await comme("amine", `select public.emettre_facture($1,'2026-06-01','2026-10-04','{}','{}','[]',1,20,0.17,1,null)`, [lg]);
} catch (e) { emissionDirecte = e; }
assert.ok(emissionDirecte);
assert.equal((await comme("amine", `select * from public.facture_sequences`)).rows.length, 0);
console.log("✔ l'émission d'une facture et ses numéros ne sont pas accessibles aux utilisateurs");

// Qui lit les factures et les rapports ?
await db.query(`insert into public.rapports_mensuels (logement_id, mois, resume) values ($1,'2026-09-01','{}'), ($2,'2026-09-01','{}')`, [lg, lg2]);
assert.deepEqual((await comme("proprio", `select numero from public.factures order by numero`)).rows.map((r) => r.numero), ["PS-2026-0001", "PS-2026-0004", "PS-2027-0001"]);
assert.deepEqual((await comme("proprio2", `select numero from public.factures order by numero`)).rows.map((r) => r.numero), ["PS-2026-0002", "PS-2026-0003"]);
assert.equal((await comme("proprio", `select * from public.rapports_mensuels`)).rows.length, 1);
assert.equal((await comme("abdel", `select * from public.factures`)).rows.length, 0);
assert.equal((await comme("amine", `select * from public.factures`)).rows.length, 5);
await db.query(`insert into public.permissions values ($1,'comptabilite',true,false)`, [ids.equipe2]);
assert.equal((await comme("equipe2", `select * from public.factures`)).rows.length, 5);
assert.equal((await comme("equipe2", `select * from public.rapports_mensuels`)).rows.length, 2);
console.log("✔ factures et rapports : propriétaire (les siens), comptabilité (tous), les autres rien");

// Un logement supprimé ne fait pas disparaître sa facture
const lg3 = (await db.query(`insert into public.logements (nom) values ('Éphémère') returning id`)).rows[0].id;
const f6 = (await emettre(lg3, "2027-02-01", "2027-02-02")).rows[0];
await db.query(`delete from public.logements where id=$1`, [lg3]);
const restante = (await db.query(`select numero, logement_id from public.factures where id=$1`, [f6.id])).rows[0];
assert.equal(restante.numero, f6.numero);
assert.equal(restante.logement_id, null);
console.log("✔ supprimer un logement conserve ses factures (obligation de conservation)");

// Vues de la comptabilité : uniquement avec le droit Comptabilité, et sans données sensibles
assert.equal((await comme("abdel", `select * from public.comptabilite_logements`)).rows.length, 0);
assert.equal((await comme("proprio", `select * from public.comptabilite_logements`)).rows.length, 0);
const vuesCompta = (await comme("equipe2", `select * from public.comptabilite_logements`)).rows;
assert.ok(vuesCompta.length >= 2);
assert.ok(!("code_acces" in vuesCompta[0]) && !("wifi_mot_de_passe" in vuesCompta[0]) && !("notes" in vuesCompta[0]));
assert.ok((await comme("equipe2", `select * from public.comptabilite_reservations`)).rows.length >= 1);
assert.equal((await comme("abdel", `select * from public.comptabilite_reservations`)).rows.length, 0);
console.log("✔ le comptable voit les logements utiles à la saisie, sans codes d'accès ni notes ; les autres rien");

// ============================ Phase 5 : opérations ============================
await creer("presta", "presta@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'presta@x.ma','Pres','Ta','prestataire')`, [ids.presta]);
await db.query(`insert into public.permissions values ($1,'menage',true,true),($1,'checklists',true,true),($1,'taches',true,true)`, [ids.presta]);
await creer("chef", "chef@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'chef@x.ma','Chef','C','equipe')`, [ids.chef]);
await db.query(
  `insert into public.permissions values ($1,'menage',true,true),($1,'maintenance',true,true),($1,'stock',true,true),($1,'checklists',true,true),($1,'onboarding',true,true)`,
  [ids.chef],
);

// Ménages : le prestataire ne voit que les siens, même avec les droits « Ménage » et « Tâches »
const t1 = (await db.query(`insert into public.taches (titre,type,logement_id,responsable_id,echeance) values ('Ménage A','menage',$1,$2,'2026-10-10') returning id`, [lg, ids.presta])).rows[0].id;
const t2 = (await db.query(`insert into public.taches (titre,type,logement_id,echeance) values ('Ménage B','menage',$1,'2026-10-11') returning id`, [lg2])).rows[0].id;
assert.deepEqual((await comme("presta", `select titre from public.taches`)).rows.map((r) => r.titre), ["Ménage A"]);
assert.equal((await comme("chef", `select * from public.taches where titre in ('Ménage A','Ménage B')`)).rows.length, 2);
assert.equal((await comme("equipe2", `select * from public.taches where titre in ('Ménage A','Ménage B')`)).rows.length, 0);
console.log("✔ un prestataire ne voit que les ménages qui lui sont attribués");

// Le prestataire avance sa tâche, rien d'autre
await comme("presta", `update public.taches set statut='en_cours' where id=$1`, [t1]);
await echoue("presta", `update public.taches set echeance='2026-12-01' where id=$1`, [t1], "changer l'échéance");
await echoue("presta", `update public.taches set responsable_id=null where id=$1`, [t1], "se retirer la tâche");
await echoue("presta", `update public.taches set controle='valide' where id=$1`, [t1], "se valider lui-même");
await echoue("presta", `update public.taches set statut='annule' where id=$1`, [t1], "annuler");
assert.equal((await comme("presta", `update public.taches set statut='termine' where id=$1 returning controle, termine_le`, [t1])).rows[0].controle, "en_attente");
const autre = await comme("presta", `update public.taches set statut='termine' where id=$1 returning id`, [t2]);
assert.equal(autre.rows.length, 0);
console.log("✔ le prestataire change l'avancement de sa tâche (jamais le reste) ; terminé = à contrôler");

// Le contrôle qualité appartient à l'équipe
await comme("chef", `update public.taches set controle='valide', controle_par=$2, controle_le=now() where id=$1`, [t1, ids.chef]);
assert.equal((await comme("chef", `select controle from public.taches where id=$1`, [t1])).rows[0].controle, "valide");
await comme("chef", `update public.taches set statut='a_faire', controle='a_refaire', controle_note='Salle de bain' where id=$1`, [t1]);
assert.equal((await comme("presta", `select controle from public.taches where id=$1`, [t1])).rows[0].controle, "a_refaire");
console.log("✔ Abdelkarim valide ou renvoie un ménage à refaire");

// Check-lists
const modeles = (await comme("chef", `select id, nom from public.checklist_modeles order by nom`)).rows;
assert.equal(modeles.length, 3);
assert.equal((await comme("presta", `select * from public.checklist_modeles`)).rows.length, 0);
const cl = (await comme("chef", `insert into public.checklists (nom, logement_id, tache_id) values ('Ménage A',$1,$2) returning id`, [lg, t1])).rows[0].id;
const pt = (await comme("chef", `insert into public.checklist_points (checklist_id, ordre, libelle) values ($1,1,'Lits'),($1,2,'Sols') returning id`, [cl])).rows;
const cl2 = (await comme("chef", `insert into public.checklists (nom, logement_id, tache_id) values ('Ménage B',$1,$2) returning id`, [lg2, t2])).rows[0].id;
await comme("chef", `insert into public.checklist_points (checklist_id, ordre, libelle) values ($1,1,'Lits')`, [cl2]);
assert.equal((await comme("presta", `select * from public.checklists`)).rows.length, 1);
assert.equal((await comme("presta", `select * from public.checklist_points`)).rows.length, 2);
const coche = (await comme("presta", `update public.checklist_points set fait=true where id=$1 returning fait_le, fait_par`, [pt[0].id])).rows[0];
assert.ok(coche.fait_le);
assert.equal(coche.fait_par, ids.presta);
await echoue("presta", `update public.checklist_points set libelle='Rien' where id=$1`, [pt[0].id], "changer le libellé");
await echoue("presta", `insert into public.checklists (nom, logement_id, tache_id) values ('X',$1,$2)`, [lg2, t2], "créer une check-list sur la tâche d'un autre");
await comme("presta", `insert into public.checklist_photos (checklist_id, point_id, chemin, chemin_vignette) values ($1,$2,'a.jpg','b.jpg')`, [cl, pt[0].id]);
await echoue("presta", `insert into public.checklist_photos (checklist_id, chemin, chemin_vignette) values ($1,'a.jpg','b.jpg')`, [cl2], "photo sur la check-list d'un autre");
assert.equal((await comme("presta", `update public.checklist_photos set pris_le = now() - interval '1 day' returning id`)).rows.length, 0); // antidater : aucune ligne modifiable
console.log("✔ check-lists : copies des modèles, cochage horodaté par la base, photos, cloisonnement des prestataires");

// Logements vus par les opérations
const opsPresta = (await comme("presta", `select id, code_acces from public.operations_logements`)).rows;
assert.equal(opsPresta.length, 1);
assert.equal(opsPresta[0].id, lg);
assert.equal((await comme("equipe2", `select * from public.operations_logements`)).rows.length, 0);
const opsChef = (await comme("chef", `select id, code_acces from public.operations_logements`)).rows;
assert.ok(opsChef.length >= 2);
assert.ok(opsChef.every((l) => l.code_acces === null));
console.log("✔ les opérations voient les logements utiles ; le code d'accès seulement pour le prestataire concerné ou avec le droit Logements");

// Maintenance : frais avancés, visibles du propriétaire concerné seulement
const inc = (await comme("chef", `insert into public.incidents (logement_id, titre, type) values ($1,'Chauffe-eau HS','panne') returning id`, [lg])).rows[0].id;
await comme("chef", `insert into public.incident_frais (incident_id, description, montant) values ($1,'Pièce',450),($1,'Main d''œuvre',300)`, [inc]);
assert.equal((await comme("chef", `select count(*)::int n from public.incident_frais`)).rows[0].n, 2);
assert.equal((await comme("proprio", `select sum(montant)::numeric s from public.proprietaire_maintenance`)).rows[0].s, "750.00");
assert.equal((await comme("proprio2", `select * from public.proprietaire_maintenance`)).rows.length, 0);
assert.equal((await comme("proprio", `select * from public.incidents`)).rows.length, 0);
assert.equal((await comme("presta", `select * from public.incidents`)).rows.length, 0);
assert.equal((await comme("equipe2", `select * from public.incident_frais`)).rows.length, 0);
await comme("chef", `update public.incidents set remboursement='sans_objet' where id=$1`, [inc]);
assert.equal((await comme("proprio", `select * from public.proprietaire_maintenance`)).rows.length, 0);
await comme("chef", `update public.incidents set remboursement='a_rembourser' where id=$1`, [inc]);
await echoue("chef", `insert into public.incident_frais (incident_id, montant) values ($1,0)`, [inc], "frais à zéro");
console.log("✔ maintenance : frais avancés visibles du propriétaire concerné uniquement");

// Stock : historique non modifiable, niveaux calculés
const art = (await comme("chef", `select id, nom from public.stock_articles order by nom`)).rows;
assert.equal(art.length, 7);
const draps = art.find((a) => a.nom === "Draps").id;
await comme("chef", `insert into public.stock_mouvements (article_id, logement_id, type, quantite) values ($1,null,'entree',20)`, [draps]);
await comme("chef", `insert into public.stock_mouvements (article_id, logement_id, type, quantite) values ($1,null,'transfert',-6),($1,$2,'transfert',6)`, [draps, lg]);
const niveaux = (await comme("chef", `select logement_id, quantite from public.stock_niveaux where article_id=$1 order by quantite`, [draps])).rows;
assert.deepEqual(niveaux.map((n) => n.quantite), [6, 14]);
assert.equal((await comme("chef", `update public.stock_mouvements set quantite=99 returning id`)).rows.length, 0); // historique non modifiable
assert.equal((await comme("chef", `delete from public.stock_mouvements returning id`)).rows.length, 0); // historique non effaçable
assert.equal((await db.query(`select count(*)::int n from public.stock_mouvements`)).rows[0].n, 3);
assert.equal((await comme("equipe2", `select * from public.stock_niveaux`)).rows.length, 0);
assert.equal((await comme("equipe2", `select * from public.stock_articles`)).rows.length, 0);
console.log("✔ stock : historique infalsifiable, niveaux calculés, droit Stock requis");

// Onboarding
await comme("chef", `insert into public.onboarding_etapes (logement_id, cle) values ($1,'visite')`, [lg]);
const et = (await comme("chef", `update public.onboarding_etapes set fait=true where logement_id=$1 and cle='visite' returning fait_le, fait_par`, [lg])).rows[0];
assert.ok(et.fait_le);
assert.equal(et.fait_par, ids.chef);
await echoue("equipe2", `insert into public.onboarding_etapes (logement_id, cle) values ($1,'photos')`, [lg], "onboarding sans le droit");
await echoue("chef", `insert into public.onboarding_etapes (logement_id, cle) values ($1,'inconnue')`, [lg], "étape inconnue");
console.log("✔ onboarding : étapes horodatées, droit Onboarding requis");

// ============================ Phase 6 : tâches ============================
await creer("collab", "collab@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'collab@x.ma','Col','Lab','equipe')`, [ids.collab]);
await db.query(`insert into public.permissions values ($1,'taches',true,true)`, [ids.collab]);
const tp = (await comme("collab", `insert into public.taches (titre, pole, echeance) values ('Relancer le syndic','Opérations','2026-10-12') returning id`)).rows[0].id;
await comme("collab", `insert into public.tache_sous_taches (tache_id, libelle) values ($1,'Appeler'),($1,'Écrire')`, [tp]);
const sous = (await comme("collab", `select id from public.tache_sous_taches where tache_id=$1 order by libelle`, [tp])).rows;
assert.equal(sous.length, 2);
const coche2 = (await comme("collab", `update public.tache_sous_taches set fait=true where id=$1 returning fait_le`, [sous[0].id])).rows[0];
assert.ok(coche2.fait_le);
// Sans le droit Tâches : rien (ni la tâche, ni ses sous-tâches, ni les récurrences)
assert.equal((await comme("equipe2", `select * from public.tache_sous_taches`)).rows.length, 0);
assert.equal((await comme("equipe2", `select * from public.tache_recurrences`)).rows.length, 0);
await echoue("equipe2", `insert into public.tache_sous_taches (tache_id, libelle) values ($1,'X')`, [tp], "sous-tâche sans droit");
// Le prestataire n'accède qu'aux éléments des tâches qui lui sont attribuées
assert.equal((await comme("presta", `select * from public.tache_sous_taches where tache_id=$1`, [tp])).rows.length, 0);
await db.query(`insert into public.tache_sous_taches (tache_id, libelle) values ($1,'Détail ménage')`, [t1]);
assert.equal((await comme("presta", `select * from public.tache_sous_taches`)).rows.length, 1);
assert.equal((await comme("presta", `select * from public.tache_recurrences`)).rows.length, 0);
// La récurrence demandée d'office existe, et une règle ne crée jamais deux fois la même date
const rec = (await comme("collab", `select id, titre, frequence from public.tache_recurrences`)).rows;
assert.equal(rec.length, 1);
assert.equal(rec[0].titre, "Comptabilité du mois");
assert.equal(rec[0].frequence, "dernier_jour_mois");
await db.query(`insert into public.taches (titre, echeance, recurrence_id) values ('Comptabilité du mois','2026-10-31',$1)`, [rec[0].id]);
let doublonRec = null; try { await db.query(`insert into public.taches (titre, echeance, recurrence_id) values ('Comptabilité du mois','2026-10-31',$1)`, [rec[0].id]); } catch (e) { doublonRec = e; }
assert.ok(doublonRec);
console.log("✔ tâches : sous-tâches horodatées, droits Tâches, prestataire cloisonné, récurrence sans doublon");

// ============================ Phase 7 : CRM et marketing ============================
await creer("sales", "sales@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'sales@x.ma','Sa','Les','equipe')`, [ids.sales]);
await db.query(`insert into public.permissions values ($1,'crm',true,true)`, [ids.sales]);
const lead = (await comme("sales", `insert into public.crm_leads (nom, telephone, source) values ('Mme Alaoui','0612345678','meta') returning id`)).rows[0].id;
await comme("sales", `update public.crm_leads set etape='appele' where id=$1`, [lead]);
await comme("sales", `update public.crm_leads set etape='rdv' where id=$1`, [lead]);
await comme("sales", `update public.crm_leads set notes='RDV jeudi' where id=$1`, [lead]); // pas de changement d'étape : rien dans l'historique
const histo = (await comme("sales", `select etape from public.crm_etapes where lead_id=$1 order by date_etape, etape`, [lead])).rows.map((r) => r.etape).sort();
assert.deepEqual(histo, ["appele", "nouveau", "rdv"]);
await comme("sales", `insert into public.crm_appels (lead_id, resultat, auteur_id) values ($1,'rdv_pris',$2)`, [lead, ids.sales]);
await echoue("sales", `update public.crm_leads set etape='inconnue' where id=$1`, [lead], "étape inconnue");
await echoue("sales", `insert into public.crm_appels (lead_id, resultat) values ($1,'bizarre')`, [lead], "résultat d'appel inconnu");
// Même lead Meta reçu deux fois : un seul enregistrement
await db.query(`insert into public.crm_leads (nom, meta_lead_id) values ('Meta 1','L-1')`);
let doublonMeta = null; try { await db.query(`insert into public.crm_leads (nom, meta_lead_id) values ('Meta 1 bis','L-1')`); } catch (e) { doublonMeta = e; }
assert.ok(doublonMeta);
// Cloisonnement : CRM réservé à ceux qui ont le droit (Abdelkarim, comptable, prestataire : rien)
for (const qui of ["abdel", "equipe2", "chef", "presta", "proprio"]) {
  assert.equal((await comme(qui, `select * from public.crm_leads`)).rows.length, 0, `${qui} ne doit pas voir le CRM`);
  assert.equal((await comme(qui, `select * from public.crm_appels`)).rows.length, 0);
  assert.equal((await comme(qui, `select * from public.crm_etapes`)).rows.length, 0);
}
await echoue("abdel", `insert into public.crm_leads (nom) values ('Intrus')`, [], "lead sans droit CRM");
await echoue("sales", `insert into public.crm_etapes (lead_id, etape) values ($1,'signe')`, [lead], "falsifier l'historique des étapes");
console.log("✔ CRM : historique des étapes automatique, doublons Meta bloqués, réservé au droit CRM");

// Marketing
await creer("marketeur", "marketeur@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'marketeur@x.ma','Mar','Keting','equipe')`, [ids.marketeur]);
await db.query(`insert into public.permissions values ($1,'marketing',true,true)`, [ids.marketeur]);
await comme("marketeur", `insert into public.marketing_depenses (date_depense, canal, campagne, montant) values ('2026-10-03','meta','Octobre – Marrakech',1500)`);
await comme("marketeur", `insert into public.marketing_publications (date_publication, reseau, sujet) values ('2026-10-12','instagram','Visite de la Villa Targa')`);
assert.equal((await comme("marketeur", `select * from public.marketing_depenses`)).rows.length, 1);
assert.equal((await comme("marketeur", `select * from public.crm_leads`)).rows.length, 0); // le marketing ne voit pas les leads eux-mêmes
for (const qui of ["abdel", "equipe2", "sales"]) {
  assert.equal((await comme(qui, `select * from public.marketing_depenses`)).rows.length, 0);
  assert.equal((await comme(qui, `select * from public.marketing_publications`)).rows.length, 0);
}
await echoue("marketeur", `insert into public.marketing_depenses (date_depense, canal, montant) values ('2026-10-03','tiktok',10)`, [], "canal inconnu");
await echoue("marketeur", `insert into public.marketing_depenses (date_depense, canal, montant) values ('2026-10-03','meta',0)`, [], "montant nul");
console.log("✔ marketing : dépenses et publications réservées au droit Marketing, canaux contrôlés");

// ============================ Phase 8 : stratégie et RH ============================
await creer("rhmanager", "rh@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'rh@x.ma','R','H','equipe')`, [ids.rhmanager]);
await db.query(`insert into public.permissions values ($1,'rh',true,true),($1,'strategie',true,false)`, [ids.rhmanager]);
const membre = (await comme("rhmanager", `insert into public.rh_membres (nom, role, type_contrat) values ('Abdelkarim','Responsable opérations','cdi') returning id`)).rows[0].id;
await comme("rhmanager", `insert into public.rh_documents (membre_id, nom, chemin) values ($1,'Contrat.pdf','rh/x.pdf')`, [membre]);
const poste = (await comme("rhmanager", `insert into public.rh_recrutements (poste) values ('Agent de ménage') returning id`)).rows[0].id;
await comme("rhmanager", `insert into public.rh_candidats (recrutement_id, nom) values ($1,'Candidat A')`, [poste]);
for (const qui of ["abdel", "equipe2", "chef", "sales", "marketeur", "presta", "proprio", "collab"]) {
  for (const t of ["rh_membres", "rh_documents", "rh_recrutements", "rh_candidats"]) {
    assert.equal((await comme(qui, `select * from public.${t}`)).rows.length, 0, `${qui} ne doit pas lire ${t}`);
  }
}
await echoue("abdel", `insert into public.rh_membres (nom) values ('Intrus')`, [], "fiche RH sans droit");
await echoue("rhmanager", `insert into public.rh_candidats (recrutement_id, nom, etape) values ($1,'X','inconnue')`, [poste], "étape de candidat inconnue");
// Stratégie : lecture seule pour qui n'a que « Voir »
await db.query(`insert into public.strategie_notes (titre, type) values ('Ouvrir Casablanca en 2027','decision')`);
assert.equal((await comme("rhmanager", `select * from public.strategie_notes`)).rows.length, 1);
await echoue("rhmanager", `insert into public.strategie_notes (titre) values ('Non')`, [], "écriture avec droit en lecture seule");
assert.equal((await comme("abdel", `select * from public.strategie_notes`)).rows.length, 0);
console.log("✔ RH et stratégie : réservés à leurs droits, Abdelkarim n'y accède pas");

// ============================ Versements : séjour et canal ============================
const vs = (await comme("amine", `insert into public.versements (logement_id, date_versement, arrivee, depart, canal, montant_recu, frais_menage, taux_commission) values ($1,'2026-10-06','2026-10-05','2026-10-08','airbnb',3000,300,15) returning id`, [lg])).rows[0].id;
assert.ok(vs);
await echoue("amine", `insert into public.versements (logement_id, date_versement, canal, montant_recu, frais_menage, taux_commission) values ($1,'2026-10-08','tripadvisor',3000,300,15)`, [lg], "canal inconnu");
await echoue("amine", `insert into public.versements (logement_id, date_versement, arrivee, depart, montant_recu, frais_menage, taux_commission) values ($1,'2026-10-08','2026-10-08','2026-10-05',3000,300,15)`, [lg], "check-out avant le check-in");
await comme("amine", `insert into public.versements (logement_id, date_versement, montant_recu, frais_menage, taux_commission) values ($1,'2026-10-09',2000,300,15)`, [lg]); // anciens versements sans séjour : toujours acceptés
console.log("✔ versements : séjour (check-in/out) et canal contrôlés, anciens versements conservés");

// ============================ Ménage : encaissé par le gestionnaire ou le propriétaire ============================
assert.equal((await comme("amine", `select menage_encaisse_par from public.comptabilite_logements where id=$1`, [lg])).rows[0].menage_encaisse_par, "gestionnaire");
await comme("amine", `update public.logements set menage_encaisse_par='proprietaire' where id=$1`, [lg]);
await echoue("amine", `update public.logements set menage_encaisse_par='voyageur' where id=$1`, [lg], "encaissement du ménage inconnu");
assert.equal((await comme("amine", `select menage_proprietaire from public.versements where id=$1`, [vs])).rows[0].menage_proprietaire, false);
console.log("✔ ménage : réglage par logement contrôlé, versements existants inchangés");

// ============================ Estimateur ============================
const est = `insert into public.estimations (prenom, quartier, type_bien, standing, brut_bas, brut_haut, net_bas, net_haut) values ('Karim','Maarif','2ch','premium',100000,140000,65600,91840) returning id`;
const idEst = (await comme("amine", est)).rows[0].id;
assert.ok(idEst);
await echoue("abdel", est, [], "estimation sans droit");
assert.equal((await comme("abdel", `select * from public.estimations`)).rows.length, 0);
await db.query(`insert into public.permissions (user_id,module,can_view,can_edit) values ($1,'estimateur',true,false)`, [ids.abdel]);
assert.equal((await comme("abdel", `select * from public.estimations`)).rows.length, 1);
await echoue("abdel", est, [], "estimation avec droit en lecture seule");
assert.equal((await comme("abdel", `delete from public.estimations where id=$1`, [idEst])).rowCount, 0);
await echoue("amine", `insert into public.estimations (prenom, quartier, type_bien, standing, brut_bas, brut_haut, net_bas, net_haut) values ('X','Maarif','chateau','premium',1,2,1,2)`, [], "type de bien inconnu");
await echoue("amine", `insert into public.estimations (prenom, quartier, type_bien, standing, brut_bas, brut_haut, net_bas, net_haut) values ('X','Maarif','2ch','premium',1,2,5,2)`, [], "fourchette nette inversée");
console.log("✔ estimateur : réservé au droit « Estimateur », suppression par un administrateur seulement");

// ============================ Creative Intelligence ============================
// « marketeur » a le droit Marketing ; Abdelkarim ne l'a pas ; le prestataire n'y accède jamais.
const ang = (await comme("marketeur", `insert into public.ci_angles (nom, segment, hook) values ('Vacance locative','longue','Votre loyer dort ?') returning id, code`)).rows[0];
assert.match(ang.code, /^ANG-\d{3}$/);
const ang2 = (await comme("marketeur", `insert into public.ci_angles (nom) values ('Temps perdu') returning code`)).rows[0];
assert.notEqual(ang.code, ang2.code);
assert.equal((await comme("abdel", `select * from public.ci_angles`)).rows.length, 0);
await echoue("abdel", `insert into public.ci_angles (nom) values ('Interdit')`, [], "angle sans droit marketing");
await echoue("marketeur", `insert into public.ci_angles (nom, statut) values ('X','gagnant')`, [], "statut d'angle inconnu");
console.log("✔ angles : code automatique, réservés au droit Marketing");

const cre = `insert into public.ci_creatives (code, angle_id, type_image, version, meta_ad_id) values ($1,$2,$3,$4,$5) returning id`;
await comme("marketeur", cre, [`${ang.code}-DATA-V1`, ang.id, "data", 1, "120210000000000001"]);
await echoue("marketeur", cre, [`${ang.code}-DATA-V1b`, ang.id, "data", 1, null], "même angle, même type, même version");
await echoue("marketeur", cre, [`${ang.code}-PHOTO-V1`, ang.id, "photo", 1, "120210000000000001"], "identifiant Meta déjà utilisé par une autre image");
await echoue("marketeur", cre, [`${ang.code}-VID-V1`, ang.id, "video", 1, null], "type vidéo refusé : images statiques uniquement");
await echoue("marketeur", cre, [`${ang.code}-HOOK-V1`, ang.id, "bold_hook", 1, "abc"], "identifiant Meta non numérique");
await echoue("marketeur", `delete from public.ci_angles where id=$1`, [ang.id], "angle qui a encore des images");
console.log("✔ images : version unique par angle et type, identifiant Meta unique, pas de vidéo");

const perf = `insert into public.ci_performances (meta_ad_id, date_debut, date_fin, depenses, impressions, clics, leads) values ($1,$2,$3,$4,$5,$6,$7)`;
await comme("marketeur", perf, ["120210000000000001", "2026-11-01", "2026-11-01", 12.5, 1240, 18, 2]);
await echoue("marketeur", perf, ["120210000000000001", "2026-11-01", "2026-11-01", 1, 1, 1, 1], "même annonce, même jour : doublon");
await echoue("marketeur", perf, ["120210000000000001", "2026-11-03", "2026-11-02", 1, 1, 1, 1], "période inversée");
await echoue("marketeur", perf, ["120210000000000001", "2026-11-04", "2026-11-04", -1, 1, 1, 1], "dépense négative");
// Une annonce sans image associée est conservée telle quelle : elle n'est rattachée à rien
await comme("marketeur", perf, ["120210000000000099", "2026-11-01", "2026-11-01", 4, 300, 2, 0]);
const liees = (await comme("marketeur", `select c.code from public.ci_performances p join public.ci_creatives c on c.meta_ad_id = p.meta_ad_id`)).rows;
assert.equal(liees.length, 1);
assert.equal((await comme("abdel", `select * from public.ci_performances`)).rows.length, 0);
console.log("✔ performances : pas de doublon, annonces non associées conservées sans rattachement");

// ---- Chaîne complète : fichier CSV Meta -> import -> réimport -> totaux par image -> recommandation
const { analyserMeta, sortDeLaLigne, totaliser, indicateurs, recommander, REGLAGES_DEPART } = await import("../../src/lib/creative.ts");
const csvMeta = [
  "Jour;Nom de la publicité;ID de la publicité;Montant dépensé (EUR);Impressions;Clics sur un lien;Prospects",
  "02/11/2026;ANG Data V1;120210000000000001;9,50;1 500;22;1",
  "03/11/2026;ANG Data V1;120210000000000001;8,00;1 400;19;1",
  "02/11/2026;Inconnue;120210000000000077;3,00;200;1;0",
  ";Total;;20,50;3 100;42;2",
].join("\n");
const importerCsv = async () => {
  const a = analyserMeta(csvMeta);
  assert.ok(a.ok);
  const deja = (await comme("marketeur", `select meta_ad_id, date_debut::text d, date_fin::text f from public.ci_performances`)).rows.map((r) => ({ adId: r.meta_ad_id, debut: r.d, fin: r.f }));
  const sorts = a.lignes.map((l) => sortDeLaLigne(l, deja));
  for (const l of a.lignes) {
    await comme(
      "marketeur",
      `insert into public.ci_performances (meta_ad_id, nom_annonce, date_debut, date_fin, depenses, impressions, clics, leads) values ($1,$2,$3,$4,$5,$6,$7,$8)
       on conflict (meta_ad_id, date_debut, date_fin) do update set depenses = excluded.depenses, impressions = excluded.impressions, clics = excluded.clics, leads = excluded.leads`,
      [l.adId, l.nom, l.debut, l.fin, l.depenses, l.impressions, l.clics, l.leads],
    );
  }
  return sorts;
};
assert.deepEqual(await importerCsv(), ["nouvelle", "nouvelle", "nouvelle"]);
const apresUn = (await comme("marketeur", `select count(*)::int n from public.ci_performances`)).rows[0].n;
assert.deepEqual(await importerCsv(), ["mise_a_jour", "mise_a_jour", "mise_a_jour"]);
assert.equal((await comme("marketeur", `select count(*)::int n from public.ci_performances`)).rows[0].n, apresUn); // aucun doublon
const parImage = (await comme("marketeur", `select c.code, p.depenses::float8 depenses, p.impressions, p.clics, p.leads from public.ci_performances p join public.ci_creatives c on c.meta_ad_id = p.meta_ad_id order by p.date_debut`)).rows;
const tot = indicateurs(totaliser(parImage));
assert.deepEqual([tot.depenses, tot.impressions, tot.clics, tot.leads, tot.cpl], [30, 4140, 59, 4, 7.5]); // 12,50 + 9,50 + 8,00 sur 4 leads
assert.equal(recommander(tot, { ...REGLAGES_DEPART, cplConfirme: true }).statut, "CONTINUE");
const orphelines = (await comme("marketeur", `select distinct p.meta_ad_id from public.ci_performances p left join public.ci_creatives c on c.meta_ad_id = p.meta_ad_id where c.id is null order by 1`)).rows.map((r) => r.meta_ad_id);
assert.deepEqual(orphelines, ["120210000000000077", "120210000000000099"]);
console.log("✔ chaîne complète : CSV Meta importé, réimporté sans doublon, totaux et recommandation par image, annonces inconnues laissées de côté");

assert.equal((await comme("marketeur", `select cpl_cible, cpl_confirme from public.ci_reglages`)).rows[0].cpl_confirme, false);
await echoue("marketeur", `insert into public.ci_reglages (id) values (false)`, [], "une seule ligne de réglages");
assert.equal((await comme("abdel", `update public.ci_reglages set cpl_cible = 1 returning id`)).rowCount, 0);
console.log("✔ réglages : une seule ligne, modifiable avec le droit Marketing seulement");

// ============================ Estimateur v2 : base marché, versions, estimations liées au CRM ============================
// Les estimations existantes ne changent pas : modèle v1, statut « validee »
assert.deepEqual((await comme("amine", `select statut, modele_document, numero_version from public.estimations where id=$1`, [idEst])).rows[0], { statut: "validee", modele_document: "v1", numero_version: 1 });

// Paramètres : lus avec le droit Estimateur, modifiés par un administrateur seulement
assert.equal(Number((await comme("abdel", `select taux_commission from public.estimateur_parametres`)).rows[0].taux_commission), 0.2);
assert.equal((await comme("abdel", `update public.estimateur_parametres set taux_commission = 0.1 returning id`)).rowCount, 0);
await echoue("abdel", `insert into public.estimateur_offres (titre, actif) values ('Offre pirate', true)`, [], "offre créée sans être administrateur");
assert.equal((await comme("amine", `update public.estimateur_parametres set taux_commission = 0.2 returning id`)).rowCount, 1);
await echoue("amine", `update public.estimateur_parametres set fraicheur_recente_jours = 100, fraicheur_alerte_jours = 90`, [], "seuils de fraîcheur inversés");
assert.equal((await comme("amine", `select actif from public.estimateur_offres`)).rows[0].actif, false); // offre de bienvenue désactivée tant qu'elle n'est pas confirmée
console.log("✔ estimateur v2 : paramètres réservés à l'administrateur, offre de bienvenue désactivée par défaut");

// Logements des prospects : mêmes droits que le CRM
const leadV2 = (await comme("amine", `insert into public.crm_leads (nom, telephone, ville) values ('Salma Bennani','0612345678','Casablanca') returning id`)).rows[0].id;
const bienV2 = (await comme("amine", `insert into public.crm_biens (lead_id, ville, quartier, type_logement, chambres, surface, loyer_longue_duree) values ($1,'Casablanca','Ferme Bretonne','appartement',1,62,6500) returning id`, [leadV2])).rows[0].id;
assert.equal((await comme("abdel", `select * from public.crm_biens`)).rows.length, 0);
await echoue("amine", `insert into public.crm_biens (lead_id, chambres) values ($1, 45)`, [leadV2], "nombre de chambres impossible");
console.log("✔ logements des prospects : invisibles sans le droit CRM, valeurs contrôlées");

// Quartiers et alias : un alias ne désigne qu'un seul quartier d'une ville
const qFB = (await comme("amine", `insert into public.marche_quartiers (ville, ville_cle, nom, cle) values ('Casablanca','casablanca','Ferme Bretonne','ferme bretonne') returning id`)).rows[0].id;
const qCFC = (await comme("amine", `insert into public.marche_quartiers (ville, ville_cle, nom, cle) values ('Casablanca','casablanca','Casa Finance City','casa finance city') returning id`)).rows[0].id;
await comme("amine", `insert into public.marche_alias (quartier_id, ville_cle, alias, cle) values ($1,'casablanca','CFC','cfc')`, [qCFC]);
await echoue("amine", `insert into public.marche_alias (quartier_id, ville_cle, alias, cle) values ($1,'casablanca','Cfc','cfc')`, [qFB], "alias déjà attribué à un autre quartier");
await echoue("abdel", `insert into public.marche_quartiers (ville, ville_cle, nom, cle) values ('Rabat','rabat','Agdal','agdal')`, [], "quartier ajouté avec un droit en lecture seule");
console.log("✔ quartiers : alias uniques par ville, écriture réservée au droit « Estimateur – modifier »");

// Segments : un studio n'est pas un appartement d'une chambre
const seg = `insert into public.marche_segments (quartier_id, type_logement, chambres, standing) values ($1,$2,$3,$4) returning id`;
const segFB1 = (await comme("amine", seg, [qFB, "appartement", 1, null])).rows[0].id;
const segFB0 = (await comme("amine", seg, [qFB, "studio", 0, null])).rows[0].id;
assert.notEqual(segFB1, segFB0);
await echoue("amine", seg, [qFB, "appartement", 1, null], "segment en double");
await echoue("amine", seg, [qFB, "studio", 1, null], "studio avec une chambre");
console.log("✔ segments : studio et 1 chambre distincts, pas de doublon");

// Versions : une seule active, chiffres figés après validation
const ver = `insert into public.marche_versions (segment_id, numero, active, revenu_annuel_bas, revenu_annuel_haut, devise) values ($1,$2,$3,$4,$5,'MAD') returning id`;
const v1 = (await comme("amine", ver, [segFB1, 1, true, 139076, 174509])).rows[0].id;
await echoue("amine", ver, [segFB1, 2, true, 150000, 190000], "deux versions actives");
await echoue("amine", `update public.marche_versions set revenu_annuel_bas = 1 where id=$1`, [v1], "modifier une version validée");
await comme("amine", `update public.marche_versions set notes = 'Vérifiée avec la capture' where id=$1`, [v1]);
await comme("amine", `insert into public.marche_comparables (version_id, nom, revenu_annuel_bas, revenu_annuel_haut, url) values ($1,'Studio lumineux',120000,150000,'https://www.airbnb.com/rooms/1')`, [v1]);
await echoue("amine", `insert into public.marche_comparables (version_id, nom, url) values ($1,'Lien suspect','javascript:alert(1)')`, [v1], "lien de comparable non https");
console.log("✔ versions : une seule active par segment, chiffres non modifiables, liens https uniquement");

// Estimation v2 liée au lead : modifiable en brouillon, figée une fois validée
const estV2 = (await comme("amine", `insert into public.estimations (prenom, quartier, type_bien, statut, modele_document, lead_id, bien_id, segment_version_id, snapshot, brut_bas, brut_haut, net_bas, net_haut)
  values ('Salma','Ferme Bretonne','studio_1ch','brouillon','v2',$1,$2,$3,'{"revenu":139076}',139076,174509,91234,114478) returning id`, [leadV2, bienV2, v1])).rows[0].id;
await comme("amine", `update public.estimations set snapshot = '{"revenu":139076,"loyer":6500}' where id=$1`, [estV2]);
await comme("amine", `update public.estimations set statut = 'validee', validee_le = now() where id=$1`, [estV2]);
await echoue("amine", `update public.estimations set net_bas = 120000 where id=$1`, [estV2], "modifier une estimation validée");
await echoue("amine", `update public.estimations set snapshot = '{}' where id=$1`, [estV2], "réécrire les données d'une estimation validée");
await echoue("amine", `update public.estimations set statut = 'brouillon' where id=$1`, [estV2], "remettre une estimation validée en brouillon");
await comme("amine", `update public.estimations set statut = 'envoyee', envoyee_le = now() where id=$1`, [estV2]);
assert.equal((await comme("abdel", `update public.estimations set statut = 'archivee' where id=$1 returning id`, [estV2])).rowCount, 0); // droit en lecture seule
assert.equal((await comme("amine", `delete from public.estimations where id=$1 returning id`, [estV2])).rowCount, 0); // même un administrateur ne supprime pas une estimation envoyée
assert.equal((await comme("amine", `delete from public.estimations where id=$1 returning id`, [idEst])).rowCount, 0); // ni une estimation v1 (historique)
console.log("✔ estimations v2 : brouillon modifiable, chiffres figés après validation, envoi enregistré");

// Actualisation de la base marché : l'estimation déjà faite garde ses chiffres (test 8)
await comme("amine", `update public.marche_versions set active = false, statut = 'remplacee' where id=$1`, [v1]);
await comme("amine", ver, [segFB1, 2, true, 150000, 190000]);
const garde = (await comme("amine", `select e.snapshot, e.net_bas::float8 net_bas, v.revenu_annuel_bas::float8 bas from public.estimations e join public.marche_versions v on v.id = e.segment_version_id where e.id=$1`, [estV2])).rows[0];
assert.deepEqual([garde.snapshot.revenu, garde.net_bas, garde.bas], [139076, 91234, 139076]);
console.log("✔ versioning : une nouvelle version de marché ne modifie pas une estimation existante");

// Événements : ajoutés, jamais modifiés ni supprimés
await comme("amine", `insert into public.estimation_evenements (estimation_id, lead_id, type) values ($1,$2,'envoyee')`, [estV2, leadV2]);
assert.equal((await comme("amine", `update public.estimation_evenements set type='validee' returning id`)).rowCount, 0);
assert.equal((await comme("amine", `delete from public.estimation_evenements returning id`)).rowCount, 0);
await echoue("amine", `insert into public.estimation_evenements (estimation_id, type) values ($1,'pdf_ouvert')`, [estV2], "événement inventé (ouverture de PDF non suivie)");
console.log("✔ événements : historique en ajout seul");

// Imports : un import validé ne se supprime pas
const impOk = (await comme("amine", `insert into public.marche_imports (statut) values ('valide') returning id`)).rows[0].id;
const impBr = (await comme("amine", `insert into public.marche_imports (statut) values ('brouillon') returning id`)).rows[0].id;
const impBr2 = (await comme("amine", `insert into public.marche_imports (statut) values ('brouillon') returning id`)).rows[0].id;
assert.equal((await comme("amine", `delete from public.marche_imports where id=$1 returning id`, [impOk])).rowCount, 0);
assert.equal((await comme("amine", `delete from public.marche_imports where id=$1 returning id`, [impBr])).rowCount, 1);
await echoue("amine", `insert into public.marche_captures (import_id, chemin, type_mime, taille) values ($1,'x.gif','image/gif',10)`, [impOk], "format de capture refusé");
assert.deepEqual((await db.query(`select public, file_size_limit::int taille, allowed_mime_types types from storage.buckets where id='marche'`)).rows[0], { public: false, taille: 15728640, types: ["image/png", "image/jpeg", "image/webp", "application/pdf"] });
await comme("amine", `insert into public.marche_captures (import_id, chemin, nom, type_mime, taille) values ($1,'imports/x/rapport.pdf','rapport.pdf','application/pdf',1782579)`, [impBr2]);
console.log("✔ imports : brouillons supprimables, imports validés conservés, rapports PDF acceptés, autres formats refusés (aussi dans le stockage privé)");

// ============================ Recrutement : candidats ============================
await creer("recruteur", "recruteur@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'recruteur@x.ma','Rec','R','equipe')`, [ids.recruteur]);
await db.query(`insert into public.permissions values ($1,'recrutement',true,true)`, [ids.recruteur]);
await creer("lecteurrec", "lecteurrec@x.ma");
await db.query(`insert into public.profiles (id,email,prenom,nom,type) values ($1,'lecteurrec@x.ma','Lec','T','equipe')`, [ids.lecteurrec]);
await db.query(`insert into public.permissions values ($1,'recrutement',true,false)`, [ids.lecteurrec]);
await db.query(`insert into public.permissions values ($1,'recrutement',true,true)`, [ids.presta]); // un prestataire n'y accède jamais, même avec le droit coché par erreur

const cand = (await comme("recruteur", `insert into public.candidats (nom, telephone, poste) values ('Samira B.','0612345678','setter') returning id, statut, note_vocale, experience, notes, onboarding, date_ajout`)).rows[0];
assert.deepEqual([cand.statut, cand.note_vocale, cand.experience, cand.notes, cand.onboarding], ["nouveau", 0, false, "", []]);
assert.ok(cand.date_ajout, "date d'ajout automatique");
const champs = (await comme("recruteur", `select poste_actuel, experience_poste from public.candidats where id=$1`, [cand.id])).rows[0];
assert.deepEqual([champs.poste_actuel, champs.experience_poste], ["", ""]);
await comme("recruteur", `update public.candidats set poste_actuel='Télévendeuse', experience_poste='2 ans chez Marjane' where id=$1`, [cand.id]);
assert.deepEqual(Object.values((await comme("recruteur", `select poste_actuel, experience_poste from public.candidats where id=$1`, [cand.id])).rows[0]), ["Télévendeuse", "2 ans chez Marjane"]);
await echoue("recruteur", `insert into public.candidats (nom, telephone, poste) values ('  ','0612345678','setter')`, [], "nom vide");
for (const tel of ["123", "+212612345678", "0812345678", "06123456789", ""]) await echoue("recruteur", `insert into public.candidats (nom, telephone, poste) values ('X',$1,'setter')`, [tel], `téléphone ${tel}`);
await echoue("recruteur", `insert into public.candidats (nom, telephone, poste, note_vocale) values ('X','0612345678','setter',6)`, [], "note 6");
await echoue("recruteur", `insert into public.candidats (nom, telephone, poste, note_vocale) values ('X','0612345678','setter',-1)`, [], "note négative");
await echoue("recruteur", `insert into public.candidats (nom, telephone, poste, statut) values ('X','0612345678','setter','licencie')`, [], "statut inconnu");
await echoue("recruteur", `insert into public.candidats (nom, telephone, poste) values ('X','0612345678','')`, [], "poste vide");
await echoue("recruteur", `update public.candidats set onboarding = '{"a":1}' where id=$1`, [cand.id], "onboarding qui n'est pas une liste");

// Statut en un clic et progression de l'onboarding
await comme("recruteur", `update public.candidats set statut='recrute' where id=$1`, [cand.id]);
await comme("recruteur", `update public.candidats set onboarding = '["convention","acces_crm"]' where id=$1`, [cand.id]);
const relu = (await comme("recruteur", `select statut, onboarding from public.candidats where id=$1`, [cand.id])).rows[0];
assert.deepEqual([relu.statut, relu.onboarding], ["recrute", ["convention", "acces_crm"]]);

// Droits : lecture seule pour « Voir » ; rien pour les autres, même avec le droit RH ; prestataire exclu
assert.equal((await comme("lecteurrec", `select * from public.candidats`)).rows.length, 1);
await echoue("lecteurrec", `insert into public.candidats (nom, telephone, poste) values ('Intrus','0612345678','setter')`, [], "ajout en lecture seule");
assert.equal((await comme("lecteurrec", `update public.candidats set statut='refuse' returning id`)).rowCount, 0);
assert.equal((await comme("lecteurrec", `delete from public.candidats returning id`)).rowCount, 0);
for (const qui of ["abdel", "equipe2", "rhmanager", "chef", "sales", "marketeur", "presta", "proprio"]) {
  assert.equal((await comme(qui, `select * from public.candidats`)).rows.length, 0, `${qui} ne doit pas lire les candidats`);
}
await echoue("presta", `insert into public.candidats (nom, telephone, poste) values ('Intrus','0612345678','setter')`, [], "prestataire");
await echoue("rhmanager", `insert into public.candidats (nom, telephone, poste) values ('Intrus','0612345678','setter')`, [], "droit RH sans droit Recrutement");
assert.equal((await comme("amine", `select * from public.candidats`)).rows.length, 1); // l'administrateur passe sans droit à cocher
assert.equal((await comme("recruteur", `delete from public.candidats where id=$1 returning id`, [cand.id])).rowCount, 1);
console.log("✔ recrutement : candidats contrôlés (téléphone marocain, note 0-5, statut), droit Recrutement requis, prestataire exclu");

// Postes de recrutement : créés dans l'application, avec leur équipe / pôle
assert.deepEqual((await db.query(`select code, pole from public.recrutement_postes order by code`)).rows.map((r) => [r.code, r.pole]), [["check_in", "Opérations"], ["menage", "Opérations"], ["setter", "Sales / CRM"]]);
await comme("recruteur", `insert into public.recrutement_postes (code, nom, pole) values ('closer','Closer','Sales / CRM')`);
await echoue("recruteur", `insert into public.recrutement_postes (code, nom, pole) values ('closer','Closer bis','Sales / CRM')`, [], "identifiant de poste en double");
for (const code of ["Closer Bad!", "", "a-b"]) await echoue("recruteur", `insert into public.recrutement_postes (code, nom, pole) values ($1,'X','Sales / CRM')`, [code], `identifiant ${code}`);
await echoue("recruteur", `insert into public.recrutement_postes (code, nom, pole) values ('sans_nom','  ','Sales / CRM')`, [], "nom de poste vide");
await echoue("recruteur", `insert into public.recrutement_postes (code, nom, pole) values ('sans_pole','X','')`, [], "pôle vide");
// Un candidat ne peut être rattaché qu'à un poste qui existe ; un poste qui a des candidats ne se supprime pas
await echoue("recruteur", `insert into public.candidats (nom, telephone, poste) values ('X','0612345678','inconnu')`, [], "poste inexistant");
const cc = (await comme("recruteur", `insert into public.candidats (nom, telephone, poste) values ('Candidat closer','0612345678','closer') returning id`)).rows[0].id;
await echoue("recruteur", `delete from public.recrutement_postes where code='closer'`, [], "poste avec candidats");
await comme("recruteur", `update public.recrutement_postes set nom='Closer senior', pole='Marketing' where code='closer'`); // renommer / changer de pôle : sans effet sur les candidats
assert.equal((await comme("recruteur", `select poste from public.candidats where id=$1`, [cc])).rows[0].poste, "closer");
await comme("recruteur", `update public.recrutement_postes set code='closer_vente' where code='closer'`); // l'identifiant suit sur les candidats
assert.equal((await comme("recruteur", `select poste from public.candidats where id=$1`, [cc])).rows[0].poste, "closer_vente");
await comme("recruteur", `delete from public.candidats where id=$1`, [cc]);
assert.equal((await comme("recruteur", `delete from public.recrutement_postes where code='closer_vente' returning code`)).rowCount, 1);
// Droits : lecture seule pour « Voir » ; rien pour les autres, même avec le droit RH ; prestataire exclu
assert.equal((await comme("lecteurrec", `select * from public.recrutement_postes`)).rows.length, 3);
await echoue("lecteurrec", `insert into public.recrutement_postes (code, nom, pole) values ('intrus','Intrus','Sales / CRM')`, [], "ajout de poste en lecture seule");
assert.equal((await comme("lecteurrec", `update public.recrutement_postes set nom='X' returning code`)).rowCount, 0);
assert.equal((await comme("lecteurrec", `delete from public.recrutement_postes returning code`)).rowCount, 0);
for (const qui of ["abdel", "equipe2", "rhmanager", "chef", "sales", "marketeur", "presta", "proprio"]) {
  assert.equal((await comme(qui, `select * from public.recrutement_postes`)).rows.length, 0, `${qui} ne doit pas lire les postes de recrutement`);
}
await echoue("presta", `insert into public.recrutement_postes (code, nom, pole) values ('intrus','Intrus','Sales / CRM')`, [], "prestataire");
assert.equal((await comme("amine", `select * from public.recrutement_postes`)).rows.length, 3);
console.log("✔ postes de recrutement : identifiant et pôle contrôlés, candidats liés à un poste existant, suppression refusée tant qu'il a des candidats, mêmes droits que les candidats");

// ============================ Marketing : lecture automatique de Meta Ads ============================
// L'écriture se fait côté serveur (clé « service », qui contourne les règles) ; l'application ne peut que lire.
await db.query(`insert into public.meta_annonces (meta_ad_id, nom, campagne_id, campagne_nom, statut, miniature_url) values ('120210000000001','Audit V1','7','Audit','ACTIVE','https://cdn.test/i.jpg')`);
await db.query(`insert into public.meta_synchros (statut, declencheur, lignes, annonces) values ('ok','cron',42,3)`);
await db.query(`insert into public.meta_rapports (jour, contenu, commentaire, modele) values ('2026-12-11', '{"hier":{"leads":6}}', '{"resume":"ok"}', 'claude-sonnet-5-5')`);
for (const t of ["meta_annonces", "meta_synchros", "meta_rapports"]) {
  assert.equal((await comme("marketeur", `select * from public.${t}`)).rows.length, 1, `${t} lisible avec le droit Marketing`);
  assert.equal((await comme("amine", `select * from public.${t}`)).rows.length, 1);
  for (const qui of ["abdel", "equipe2", "rhmanager", "presta", "proprio", "recruteur"]) assert.equal((await comme(qui, `select * from public.${t}`)).rows.length, 0, `${qui} ne doit pas lire ${t}`);
}
await echoue("marketeur", `insert into public.meta_annonces (meta_ad_id, nom) values ('120210000000002','Intrus')`, [], "écriture depuis l'application sur meta_annonces");
await echoue("marketeur", `insert into public.meta_rapports (jour, contenu) values ('2026-12-12','{}')`, [], "écriture depuis l'application sur meta_rapports");
await echoue("amine", `insert into public.meta_synchros (statut) values ('ok')`, [], "même un administrateur n'écrit pas dans le journal depuis l'application");
assert.equal((await comme("marketeur", `update public.meta_rapports set modele='x' returning jour`)).rowCount, 0);
assert.equal((await comme("marketeur", `delete from public.meta_synchros returning id`)).rowCount, 0);
// Contrôles de cohérence
for (const [sql, motif] of [
  [`insert into public.meta_annonces (meta_ad_id) values ('abc')`, "identifiant de publicité invalide"],
  [`insert into public.meta_annonces (meta_ad_id, miniature_url) values ('120210000000009','http://cdn.test/i.jpg')`, "miniature en http"],
  [`insert into public.meta_synchros (statut) values ('termine')`, "statut de mise à jour inconnu"],
  [`insert into public.meta_synchros (declencheur) values ('robot')`, "déclencheur inconnu"],
]) {
  let err = null;
  try { await db.query(sql); } catch (e) { err = e; }
  assert.ok(err, `devrait échouer : ${motif}`);
}
// Une ligne par publicité et par jour : relancer la mise à jour met à jour, ne double jamais une dépense
const jour = `insert into public.ci_performances (meta_ad_id, date_debut, date_fin, depenses, impressions, clics, leads, devise) values ('120210000000001','2026-12-11','2026-12-11',$1,3000,60,$2,'MAD') on conflict (meta_ad_id, date_debut, date_fin) do update set depenses = excluded.depenses, leads = excluded.leads`;
await db.query(jour, [100, 5]);
await db.query(jour, [110, 6]);
const rows = (await db.query(`select depenses::float8 d, leads from public.ci_performances where meta_ad_id='120210000000001' and date_debut='2026-12-11'`)).rows;
assert.deepEqual(rows, [{ d: 110, leads: 6 }]);
console.log("✔ Meta Ads : lecture réservée au droit Marketing, aucune écriture depuis l'application, valeurs contrôlées, une ligne par publicité et par jour");

console.log("\nTOUS LES CONTRÔLES SQL SONT OK");
