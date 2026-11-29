# Rinascita

Idle game: Bidino, un piccolo robot a secchio, ripulisce un mondo sommerso da plastica, ferro e vestiti usati.
Dove pulisce la natura rinasce: erba, fiori, alberi, animali. Gli aiutanti raccolgono anche a gioco chiuso.

- `bun run dev` — build + server su http://localhost:5297
- `bun run sim` — simula un giocatore e stampa quando rinasce ogni regione (per bilanciare `src/data.ts`)
- `bun run zip` — zip per itch.io

Codice: `src/data.ts` contenuti ed economia, `src/game.ts` regole e salvataggio (localStorage), `src/world.ts` mondo 3D
(Three.js, filtro a pastello, Bidino nitido su layer 1), `src/main.ts` UI e ciclo. Concept in `concept/`, mock di stile in `mock/`.
