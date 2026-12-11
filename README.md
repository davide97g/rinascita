# Trash-Me

Gioco di pulizia 3D in terza persona (ex "Rinascita"). Bidino, un robot a secchio (o Cingo, compattatore cingolato
comprabile a 50 t nello shop, scheda Personaggi: +10% di cestino e passa sopra agli ingombranti), aspira un mondo gigante sommerso
dai rifiuti: ~360 mila oggetti, 7.770 tonnellate su 1,5 km di lato, sei zone ad anelli che si aprono pulendo il 50%
della precedente. I rifiuti volano nel bocchettone; gli ingombranti (46 tipi) sono finti marchi (Moca Mola, Frigo Smog,
Fiot Pando, Container Marsk, Vespina Piaggiola, Trattore Lambroghino, Autobus Iveko…). Dove pulisci rinasce il prato, poi fiori, cespugli e alberi.

- Pulizia a peso e a percentuale: contatore del mondo, barra della zona, crediti = kg riciclati.
- Cestino: quello che aspiri va nel cestino di Bidino (capienza per attrezzo + potenziamento "Cestino più grande").
  Pieno = non aspira più: si scarica nell'anello di un'isola ecologica (rifugio + ~55 sparse a metà di ogni anello, faro
  verde e freccia sopra Bidino). Solo allo scarico i kg diventano crediti. Bonus "Drone corriere": svuota da solo.
  Bonus "Autista" (2,5 t): tasto E, tocco sul cestino o bottone Scarica sul telefono, Bidino guida da solo (×1,5)
  all'isola più vicina e scarica; muoversi a mano lo interrompe.
- Gru (`src/crane.ts`, livello 8): una dietro ogni isola ecologica tranne quella del rifugio, con pedana GRU e pressa.
  Sali sulla pedana: WASD/frecce (joystick) girano il braccio e spostano il carrello; tenendo Spazio (ASPIRA sul
  telefono, a interruttore) la bocchetta gigante scende a 2,4 m dal terreno, si trascina seguendolo e aspira
  fortissimo tutto nel raggio di 5,5 m, ingombranti compresi fino a forza attrezzo + 2. Tutto va dritto nella pressa:
  crediti come uno scarico (senza combo), balle sulla pila, album, missioni, xp. Esc esce. Coop: la posa va agli altri
  (`crane`, ~8/s), chi la vede guidata non può salirci, i crediti vanno nella cassa comune (`lift`, secchiello 8 t a
  400 kg/s sul server).
- Esplorazione (`src/explore.ts`, stato in `State.explore`): 15 luoghi con un nome (3 per zona dalla discarica alla
  costa), segnati da una lanterna ambra con una colonna di luce che passa la foschia; arrivarci a 20 m li scopre
  (cartello col nome, lanterna verde, crediti). 30 casse sepolte (una per luogo, tre a caso per zona): spuntano quando
  sopra resta al massimo un rifiuto, luccicano tra i cumuli prima; camminarci sopra le apre (crediti per zona, 1,5×
  quelle dei luoghi). La mappa (officina, scheda Mappa) è velata dove Bidino non è passato (griglia 96×96, 56 m di
  vista), con luoghi e casse aperte. Coop: esplorazione per giocatore in localStorage per stanza, crediti col
  messaggio `find` (il server paga ogni luogo/cassa una volta per giocatore).
- Piante e oggetti di scena Quaternius (CC0, `src/models/quaternius.ts`): `art/models/nature.glb` e `props.glb`, fatti da
  `bun run prep` (`tools/prep.ts`) dai pack in `~/Downloads/quaternius` (Stylized Nature MegaKit, Fantasy Props MegaKit,
  versioni Standard gratuite). Si caricano dopo l'avvio: querce, abeti e salici diventano CommonTree, Pine e TwistedTree
  (versione semplificata da lontano), i cespugli vicini Bush_Common, e c'è un sottobosco nuovo (felci, piante, trifoglio,
  fiori, funghi, sassi) solo vicino. Betulle, cipressi, pioppi, palme e cactus restano fatti in codice. Chiome con le
  normali arrotondate e senza ombra su sé stesse; foglie rosse dei contorti tinte di verde. Barili, casse, secchio e
  incudine ai lati di ogni banco (`workshopProps`, con le collisioni). Prove: `?noq` = solo modelli fatti in codice.
- Piazzole: il terreno è piatto fino a 13,5 m dal centro di ogni isola (isola, officina e balle non galleggiano sul
  pendio) e senza alberi fino a 16 m.
- Materiali (`src/trashLook.ts`): stesso materiale unico dei rifiuti, varianti per classe nello shader: ruggine sul
  metallo (meno sugli elettrodomestici), scintille al sole sul metallo pulito, vetro lucido, riflesso d'olio sui sacchi
  scuri; tutti un po' diversi fra loro e sporchi alla base. Prove: `?nolook` mostra i materiali di prima.
- Cumuli (`pileSites` in `src/field.ts`): punti fissi per zona (8 + 7 a zona) con celle piene e cumuli fino a 32 pezzi,
  su una montagnola di terra di 2-5 m; colline più alte lontano dal rifugio, zone più dense. `FIELD_V` = 2: i
  salvataggi con un'altra versione tengono tutto tranne la mappa pulita, pile di balle e boss.
- Officine (`src/workshop.ts`): si compra solo lì, niente bottone Shop né tasto B (dice dove andare). Una al rifugio,
  a sinistra della casetta, e una accanto a ogni isola ecologica (54 in tutto, disegnate solo entro ~150 m). Banco con
  terminale a tubo catodico (crediti e prossimo acquisto, uno schermo condiviso), pannello degli attrezzi e pedana
  gialla: Bidino ci sale e si apre il menu "Officina" (su computer a destra, camera sul banco). Quando c'è qualcosa
  da comprare: avviso, freccia sopra Bidino verso l'officina più vicina per 10 s, fari dei banchi che lampeggiano.
  Il menu ha due righe di schede senza scorrimento (Compra / Diario). Banchi e basamento della Torre hanno ingombro.
- Abilità (`src/abilities.ts`): Magnete (Q, da forza 1): 5 s di risucchio tutto attorno a Bidino, raggio ×2,4,
  flusso ×3, senza tenere premuto; ricarica 28 s. Onda d'urto (F, da forza 3): strappa in un colpo fino a 70 pezzi nel
  raggio (2,6× l'attrezzo), anche di un livello sopra, finché ci stanno nel cestino; ricarica 40 s. Sul telefono due
  bottoni tondi sotto lo Shop. Non nella Sfida del giorno. Ricarica non salvata.
- Pressa e Torre (`src/tower.ts`): quello che scarichi resta nel mondo. Ogni isola ha la sua pila di balle pressate
  (`s.pressed[i]` kg, fino a 3×3×4 balle; si azzera cambiando mondo), le balle dello scarico volano in cima alla pila.
  Al rifugio la Torre cresce con la % di mondo pulita (56 piani 3×3, ~83 m) con un faro ambra che si vede nella
  polvere. Prove: `?pressed=3000` riempie tutte le pile.
- Smontare (`src/breakup.ts`): gli ingombranti (da gomme e sedie in su) quando si staccano da terra si spaccano nei
  loro pezzi veri (la geometria del modello tagliata a blocchi: 3 pezzi per gomme e sedie, 5 frigo e divani, 7 auto,
  9 container, 12 colossi). I pezzi rimbalzano, il metallo fa scintille e il vetro schegge, poi entrano nel bocchettone
  uno alla volta: peso, combo e xp arrivano pezzo per pezzo, album e missioni contano il rifiuto una volta sola.
- Feeling della raccolta: ogni rifiuto ha un materiale (metallo, plastica, vetro, carta, morbido, gomma,
  elettronica) col suo suono; i pezzi resistono (si inclinano, tremano, si stirano) e si strappano da terra con zolle
  e polvere; la combo suona note che salgono sull'accordo della musica ("Tutto Pulito!", funk-pop chiptune a 112 BPM
  in Re maggiore, strofe A/B e pausa, `src/audio.ts`), e la musica aggiunge charleston, cassa,
  arpeggio e rullante con la combo e in frenesia. Vibrazione sul telefono (Android) ai colpi grossi e allo scarico.
- Gamification: livelli con titoli (xp = kg), combo con parole crescenti e bonus crediti fino a +60%, frenesia
  "SUPER ASPIRA!" a combo 80 (portata ×1,5, flusso ×2 per 9 s), 3 missioni a rotazione con premio, rifiuti d'oro
  (ogni 1-2 min, fascio dorato, 60 s per prenderli), 27 trofei, album dei 28 rifiuti con stelle, traguardi ogni 10%
  di zona. Animazioni: coriandoli, vortice del risucchio, balle allo scarico, monete che volano ai crediti, mucchio
  di rifiuti sopra Bidino, farfalle e uccelli dove è pulito, salto di Bidino e FOV a ogni colpo grosso.
- Apertura: si parte con la Bocchetta (forza 0) che aspira solo le minuzie del cortile (polvere, briciole, mozziconi,
  tappi, carte di caramella, foglie, cicche: strato a parte in `field.ts`), piano e con la camera bassa e vicina; la
  Pinza (350 g, ~1 min) apre lattine e bottiglie, poi la scala rapida fino allo Spiritello (~9 min). Tutorial guidato
  (`src/tutorial.ts`, scheda in basso + freccia, si salta; passo in `State.tut`).
- Shop: 8 attrezzi (forza 0-6: bocchetta → pinza → Dysan → Spiritello → Kercher → spazzatrice → turbina → buco nero),
- Eventi a sorpresa (`src/events.ts`): dopo il Dysan e il tutorial (o 7 minuti), ogni 3,5-5 minuti di gioco attivo uno tra
  Pioggia d'oro (rifiuti d'oro dal cielo), Scarico abusivo (un camion scarica una montagna di sacchi e scatole da
  aspirare), Ora di punta (crediti ×2 per 45 s) e Tromba d'aria (un vortice ti butta i rifiuti nel bocchettone).
  Valgono ~35-40 s del guadagno recente: +10-15% in una sessione. Chip col timer in basso.
- Boss di zona (`src/boss.ts`, modelli `src/models/bosses.ts`): al 30% di ogni zona compare il suo boss fatto di
  rifiuti (Il Materassone, Re dei Sacchi, Frigo-Kong, Il Ciclope di copertoni, Montagna di Moca Mola, La Balena di
  plastica). Si aspira a pezzi con un attrezzo di forza almeno pari, barra della vita in basso, premio grosso e trofeo.
  Ignorarlo non blocca niente; vita e posto restano nel salvataggio (`s.surprise`).
- Zone con un carattere: discarica a colline di rifiuti grigio-brune, periferia con asfalto, capannoni, muri rotti e
  lampioni, valle col fiume, pianura a campi arati con casolari, balle di fieno e filari di pioppi, costa con spiaggia,
  onde e schiuma, ombrelloni e pontili. Lo scenario è fuso in una mesh per riquadro da 192 m, con collisioni.
- Cumuli in tutte le zone: i pezzi si assestano con gravità, attrito e collisioni col terreno e tra i rifiuti del cumulo.
  Se togli un appoggio possono cadere o rotolare e l’aspiratore li trova nella nuova posizione. I cumuli usano gli stessi
  rifiuti dei salvataggi precedenti. Lo smog si dirada nei quartieri ripuliti.
- Altri mondi (prestigio): pulito il 95% del mondo, nella scheda Mappa si parte per un mondo nuovo (Campagna → Città →
  Neve → Deserto → Campagna II…), con un'altra mappa, nomi e colori delle zone, scenario e pesi dei rifiuti. Si riparte
  con la pinza (crediti, attrezzi, potenziamenti, robot e bonus azzerati); restano personaggi, album, trofei, livelli.
  Ogni mondo pulito dà +50% di crediti e di velocità dei robot per sempre. I salvataggi vecchi sono il mondo 1.
- Finale del mondo (`src/finale.ts`): al 95% la camera sale sul mondo pulito, partono i fuochi d'artificio (un solo
  `THREE.Points`) e arriva la pagella (tempo, kg, tipi trovati, livello, luoghi e casse; insieme anche la squadra con
  l'MVP e i robot). Da lì si parte per il mondo nuovo o si resta. Una volta per mondo (`trashme-finale-*` in
  localStorage), poi "Rivedi il finale" nella scheda Mappa.
- Mondi insieme: la stanza ha il suo mondo (`world` sul server, `?cw=N` nell'indirizzo, scelto prima di generare il
  campo). "Tutti in …" (dalla pagella o dalla Mappa, dopo almeno 10 minuti nel mondo) azzera campo, salvadanaio,
  robot, bonus e attrezzi di tutti e manda `moved`: ogni client ricarica nel mondo nuovo. Chi entra col mondo
  sbagliato riceve `moved` e ricarica. Il bonus prestigio vale anche sul server (crediti e robot).
- Stile (scheda dello shop): 8 cappelli, 7 vernici, 4 scie per Bidino e Cingo; si sbloccano con livelli, trofei,
  rifiuti d'oro trovati o si comprano coi crediti (`src/cosmetics.ts`, modelli in `src/models/accessories.ts`,
  scie in `src/trail.ts`). Test: `?hat=corona&paint=oro&trail=arcobaleno`.
- Robot che crescono: più robot di un tipo hai, più quel tipo sale di livello (2 a 5, 3 a 15, 4 a 30, 5 a 60):
  più grandi, distintivo col numero, finiture cromate (oro dal 4), lampeggiante, alettone, spazzole in più, e +10% di
  kg/s a livello (anche a gioco chiuso).
- Robot: lavorano in tempo reale nella zona dove sei (li vedi aspirare), fuori scena nelle altre, e a gioco chiuso
  (60%, 100% con "Turni di notte"). Il server salva lo stato e i kg/s dei robot; al ritorno dice quanto tempo è
  passato col suo orologio e il gioco mostra il recupero con il mondo che si pulisce sotto gli occhi.

- Atmosfera "polvere" (`src/atmosphere.ts`, `src/smog.ts`, `src/daynight.ts`): finché la zona è sporca l'aria è
  ambra e spessa (nebbia corta, sole velato con alone, luce calda e morbida, pulviscolo nel vento, seppia e grana
  sullo schermo), oltre il bordo una skyline di cumuli, torri di balle compattate e gru che sfuma nella foschia. Pulendo
  l'aria si schiarisce: all'80% di zona pulita è limpida. HUD da strumentazione d'officina (pannelli fuliggine,
  etichette ambra, cifre JetBrains Mono, titoli Big Shoulders). Confronto con SCRAPSCRAP: `concept/gap-scrapscrap.md`.
  Test: `?dust=0..1` blocca la polvere.
- Confronti col mondo vero (`src/compare.ts`): a ogni soglia di tonnellate raccolte (0,1 t … 50.000 t) un banner tipo
  "Come il Brasile in un'ora", lo storico nella scheda Mappa. Rifiuti urbani annui per paese: World Bank, What a Waste
  2.0 (CC BY 4.0); Italia: ISPRA, Rapporto Rifiuti Urbani 2025 (29,9 Mt nel 2024).
- Audio: il pulsante Audio apre il pannello con due slider, Musica ed Effetti (rumori + ambiente), salvati nel browser;
  M è il muto di tutto. Brani opzionali in `music/` (`tema.mp3`, `notte.mp3`, `sfida.mp3`, fatti con Suno): se ci sono
  prendono il posto del synth e si danno il cambio in dissolvenza (notte di notte, sfida nella Sfida del giorno).
- Sfida del giorno (`src/daily.ts`, `src/dailyBoard.ts`): 3 minuti in un'arena di 60×60 m generata dalla data di Roma
  (piazzale, parco o spiaggia), uguale per tutti quel giorno. Attrezzo fisso (Kercher da gara, cestino 200 kg), isola
  ecologica sul lato nord, tre rifiuti d'oro da +60 kg. Punti = kg scaricati + bonus combo + oro; il cestino a fine
  tempo vale metà. Classifica per giorno sul server dei punteggi (gioco `trash-me-daily-AAAA-MM-GG`, conta il
  migliore), nick del portale (`vg-player`), senza rete record locale e invio in coda. Scena a parte: il mondo resta
  fermo e al ritorno i robot recuperano il tempo. Bottone sul titolo e nello shop.

- Gioca insieme (`src/coop.ts`, server `../../videogiochi/coop/trash-me.ts`): multiplayer cooperativo online, separato
  dal gioco da soli. Bottone "Gioca insieme" sul titolo → "Crea partita" o codice di 4 lettere + "Entra" (nick del
  portale `vg-player`); link da condividere `?coop=ABCD` (bottone Invita: Web Share sul telefono, altrimenti copia).
  Max 20 membri per squadra. Ogni partita è nuova da zero nel mondo 1 (Bocchetta, minuzie, senza tutorial): il salvataggio da
  soli non si legge né si scrive (niente localStorage, niente `/api/save`, niente foto prima/dopo); Esci ricarica
  il gioco da soli.
  - In comune (deciso dal server): il mondo (ogni raccolto sparisce per tutti, a pacchetti ogni ~100 ms; chi entra o
    rientra riceve il bitset dei raccolti), il salvadanaio dei crediti (gli scarichi ci versano, gli acquisti passano
    dal server con sì/no: nessuno spende crediti che non ci sono), robot e bonus. Giorno e notte seguono l'ora della
    stanza. Per ciascuno: cestino, attrezzi, potenziamenti, personaggio, stile (comprati dal salvadanaio); livelli,
    missioni, trofei restano sul dispositivo e non si salvano.
  - Classifica squadre: un punteggio e un piazzamento per stanza, visibili a tutti i membri. Contano i kg scaricati,
    prima di bonus e spese. Una squadra entra in classifica con almeno due membri e uno scarico. Il piazzamento
    resta su SQLite anche dopo la chiusura della stanza. Chi esce conserva il posto e può rientrare.
  - Robot: li fa lavorare solo l'host (il primo collegato ancora presente, ⚙ nella lista); se esce passa al
    successivo. Gli altri li vedono girare e i loro raccolti arrivano dal server.
  - Gli altri si vedono: personaggio con cappello e vernice, attrezzo, nome sopra, posizione interpolata (10 al
    secondo), sbuffi quando aspirano, i pezzi che raccolgono qui vicino volano nel loro bocchettone, balle allo
    scarico e il cartellino "Marco ha scaricato 3,2 kg". HUD della stanza in basso a sinistra (codice, giocatori con
    i kg versati, robot, stato della connessione; sul telefono si apre toccando il codice).
  - Spenti in partita insieme: eventi a sorpresa, boss, Sfida del giorno, "Ricomincia",
    recupero a gioco chiuso. Ricaricando con `?coop=ABCD` si rientra con mondo, salvadanaio e i propri attrezzi (li
    tiene il server per id segreto); il cestino e i livelli ripartono. La stanza vive nella memoria del server e
    sparisce 6 ore dopo che è uscito l'ultimo.

- Italia (`src/real/`): dopo i quattro mondi a tema (Campagna, Città, Neve, Deserto) si viaggia in posti veri.
  Il finale del Deserto e la scheda Mappa aprono la mappa d'Italia (`src/real/picker.ts`: ~16.000 città, paesi e
  frazioni da `art/italia/luoghi.json`, ricerca per nome). Il primo posto è libero; dopo, un posto pulito sblocca
  quelli entro 25 km. Il posto diventa il livello: 1,5 km attorno al centro con strade, piazze, fiumi, parchi, mare,
  rilievo e gli edifici di OpenStreetMap con l'altezza vera (`src/real/buildings.ts`, muri con finestre e persiane
  disegnate nello shader, tetti in coppi), zone con i nomi delle piazze e dei quartieri, luoghi da esplorare dai
  monumenti, chiese e parchi del posto. Gli edifici bloccano il passo, tranne attorno al rifugio e alle isole
  ecologiche. Oltre 700 m il posto finisce in mare.
  - Niente di inventato: il server sposta il centro nello spazio aperto vero più vicino (piazza, parco, piazzale)
    per il rifugio, le isole ecologiche vanno nello slargo vero più vicino al loro posto, quindi tutti gli edifici
    restano in piedi. Collisioni sulla sagoma vera di ogni edificio (muri e cortili), la camera si avvicina a Bidino
    quando un palazzo le sta davanti. Rilievo vero fino a 90 m di dislivello (oltre si schiaccia). Zone e luoghi da
    esplorare hanno solo nomi veri: se una zona non ha posti con un nome, non ne ha.
  - Cartelli delle vie (`src/real/signs.ts`): i nomi veri delle strade, ai due capi di ogni via e ogni ~120 m;
    targa sul muro del palazzo d'angolo quando c'è, altrimenti su un palo. Le scritte si disegnano solo sui 40
    cartelli più vicini.
  - La mappa d'Italia si zooma (rotella, pizzico, doppio clic, bottoni + − e "Italia") e si trascina; con lo zoom
    compaiono i nomi di città, paesi e frazioni.
  - Il pacchetto del posto lo prepara il server (`GET /coop/luogo?lat&lon&name`, `src/real/serve.ts` buildato in
    `../../videogiochi/coop/luoghi.js` con `bun run luoghi`): legge le tile vettoriali OpenMapTiles di tutta Italia
    (`italy.pmtiles`, 1,6 GB, quello del mini PC in `~/atlante/tiles/`) e il rilievo Terrarium di AWS, ~0,8 s la
    prima volta e poi in cache su disco (`v1-<lat>_<lon>.json.gz`, ~100-300 KB). Si accende con
    `LUOGHI_PMTILES=/percorso/italy.pmtiles` (e `LUOGHI_CACHE`), altrimenti risponde 404.
  - Da soli il posto sta nel salvataggio (`place`, più `italia` coi posti già puliti); in partita insieme la stanza
    tiene `place` e `done`, il viaggio porta il posto scelto a tutti (`?luogo=lat,lon,nome` nel link).
  - `bun run bake lat lon [nome]` prepara un posto da riga di comando (`tools/out/`, con un PNG delle classi);
    `bun tools/real-places.ts 12` rifà l'elenco dei posti dalle tile.
  - Mappe © OpenStreetMap contributors, OpenMapTiles; rilievo Terrarium (Mapzen, AWS Open Data).

- Abilità a livelli (`src/abilities.ts`, scheda Abilità dell'officina): Magnete e Onda d'urto hanno potenziamenti
  separati (Magnete: raggio, durata, forza, ricarica; Onda: raggio, pezzi per colpo, ricarica, forza oltre
  l'attrezzo). Non ripartono cambiando attrezzo, solo cambiando mondo. La somma dei livelli dà il rango (Base,
  Turbo, Mega, Ultra, Giga, Tamarro supremo, Leggenda del parcheggio): colori e numero degli anelli, coriandoli e
  fuochi a ogni colpo; ogni livello fa la scritta tamarra al centro, un rango nuovo anche i fuochi d'artificio. In
  partita insieme li compra il server (`buy` `abil`) e li tiene per giocatore.
- Mappa grande ovunque (`src/mapView.ts`): tasto Tab o bottone Mappa in alto. In partita insieme si vedono gli altri:
  passandoci sopra si accendono, toccandoli (o dalla lista accanto, o dalla lista della stanza in basso) chiede
  "Raggiungi X?" e Bidino arriva accanto in un lampo. Da lì, o toccando il proprio nome nella lista della stanza,
  "Cambia nome" a partita in corso (messaggio `nick` al server: etichette, lista e classifica si aggiornano per
  tutti; il nome resta anche per le classifiche del sito).

## Comandi

- `bun run dev` — build + http://localhost:5297 (il salvataggio online usa `bun ../../videogiochi/scores/server.ts` su :8790,
  senza server resta tutto in localStorage)
- `bun run sim [ore]` — giocatore simulato: quando compra gli attrezzi, quando apre le zone, quanto ci mette (bilancia `src/data.ts`)
- `bun run check` — typecheck
- `bun run zip` — zip per itch.io

Partita insieme in locale: `COOP_DEV=1 PORT=8793 bun ../../videogiochi/coop/trash-me.ts` (con `COOP_DEV=1` accetta
`?give=N` che versa crediti nel salvadanaio), poi `?coop=new` crea, `?coop=ABCD` entra, `?coopport=8794` server su
un'altra porta (solo in locale), `?coop=ABCD&bot` un secondo giocatore che aspira e scarica da solo. In console
`tm.coop` (`players()`, `remotes()`, `host`, `buy(k, id)`).

Parametri per i test: `?play` salta il titolo, `?bot` autopilota, `?notut` senza tutorial, `?reset`, `?offline` niente server, `?give=1e6`,
`?tool=kercher`, `?clean=2` (pulisce le prime zone), `?bots=rumba:3,camion:1`, `?away=3600` (finge un'ora via),
`?at=x,z`, `?touch` pad del telefono, `?daily` dritti nella Sfida del giorno (`?daily=2026-12-01` un altro giorno,
`?dailysec=20` partita corta che non va in classifica, `?daily&bot` autopilota), `?api=8799` server dei punteggi su un'altra porta (solo in locale), `?low`, `?gold` rifiuto d'oro dopo 2 s, `?perf` ms per sezione, draw call,
`?at=x,z`, `?world=N` (mondo N, 0 = Campagna), `?luogo=45.5481,11.5466,Vicenza` (un posto vero; in locale chiede
il pacchetto al server coop su `?coopport`), `?touch` pad del telefono, `?low`, `?gold` rifiuto d'oro dopo 2 s, `?perf` ms per sezione, draw call,
triangoli, frame lunghi e qualità (`?perf=gpu` aspetta anche la GPU: ~7-8 ms sono attesa fissa, a scena vuota).
Giorno-notte e foto: `?time=0..1` blocca l'ora (0 alba, 0.33 mezzogiorno, 0.62 ora dorata, 0.68 tramonto,
0.73 crepuscolo, 0.85 notte, 0.96 prima dell'alba), `?day=60` giorno di 60 s, `?reshoot` rifà le foto "prima".
Eventi e boss: `?event=pioggia|scarico|punta|tromba` (parte dopo 2 s di gioco attivo), `?evfast` (uno ogni 30 s),
`?evnear` (tutto vicino), `?boss=0..5` (boss di prova davanti a Bidino, non salvato), `?bosshp=0.2`, `?bossd=8`
(distanza), `?sdebug` (stato in chiaro); in console `tm.surprise.start('pioggia')`, `tm.surprise.boss.spawn(3)`.
Anteprima dei boss: `tools/preview-boss.html?b=0..5` o `?all` (build in `tools/preview-boss.ts`).

Prestazioni: i rifiuti sono InstancedMesh per tipo × 3 livelli di dettaglio (meshoptimizer all'avvio), riempite
solo coi chunk inquadrati; robot, attrezzi e Bidino fondono le parti ferme (`src/models/optimize.ts`, scopre le parti
animate facendo girare l'animazione); la risoluzione cala da sola se i frame rallentano.

## Codice

- `src/data.ts` rifiuti, zone, attrezzi, potenziamenti, robot, bonus (economia)
- `src/field.ts` il mondo procedurale: celle da 4 m, 8 slot ciascuna + colossi su reticolo; bitset dei raccolti (RLE)
- `src/game.ts` stato, acquisti, robot per zona, lavoro "astratto" e a gioco chiuso
- `src/coop.ts` partita insieme: rete (raccolti, crediti, acquisti), gli altri giocatori, HUD della stanza, ingresso dal titolo
- `src/sync.ts` salvataggio sul server dei videogiochi (`/api/save/trash-me`, id segreto `vg-player`)
- `src/terrain.ts` terreno + texture dello sporco, `src/trashView.ts` rifiuti instanziati a chunk (culling + LOD), `src/nature.ts` la rinascita
- `src/models/` modelli fatti in codice: `kit.ts` helper, `brands.ts` atlante delle etichette, `trash.ts`, `bidino.ts`, `cingo.ts`, `tools.ts`, `robots.ts`, `trees.ts`
  (11 alberi: querce, platano, abeti, betulle, cipressi, pioppo, salice), `optimize.ts`
  (anteprime: `tools/preview-trash.html`, `tools/preview-gear.html`)
- `src/tutorial.ts` il tutorial dell'apertura (scheda, frecce, passi)
  (anteprime: `tools/preview-trash.html`, `tools/preview-gear.html`; livelli della musica: `tools/audio-check.html`)
- `src/fun.ts` livelli, combo, missioni, trofei, album (solo logica); `src/fx.ts` coriandoli, vortice, balle, oro, farfalle e uccelli
- `src/worlds.ts` temi dei mondi, forma e superfici delle zone, dove sta lo scenario, collisioni, regole del prestigio;
  `src/scenery.ts` modelli dello scenario e cielo del tema; `src/worldsUi.ts` vista Mondi e viaggio
- `src/main.ts` render, Bidino, risucchio, robot, HUD e shop; `src/props.ts` rifugio e recinto
- `src/daynight.ts` giorno-notte (~22 min di gioco: tinge cielo, nebbia e luci senza sostituirli; stelle, luna,
  lucciole, lampioni), `src/beforeAfter.ts` foto prima/dopo delle zone (IndexedDB) con la tendina,
  `src/share.ts` bottone Condividi (foto con cartolina o clip di 6 s, Web Share o download)
- `src/old/` la vecchia versione idle (riferimento)
