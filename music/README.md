# Brani

Metti qui gli mp3 fatti con Suno, con questi nomi esatti:

- `tema.mp3` — il tema del gioco (si sente quasi sempre)
- `notte.mp3` — di notte (ciclo giorno-notte)
- `sfida.mp3` — nella Sfida del giorno (riparte da capo a ogni tentativo)

Ogni brano va in loop. Se ne manca uno si usa `tema.mp3`; senza file resta la musica sintetizzata.
Il volume si regola dallo slider Musica (pulsante Audio). `bun run build` li copia in `dist/music/`.
