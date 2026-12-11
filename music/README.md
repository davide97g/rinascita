# Brani

`tracks.json` dice al gioco quale brano suona in ogni momento:

- `tema` — di giorno (quasi sempre): può essere una scaletta (`playlist`) di brani che si alternano
- `notte` — di notte (ciclo giorno-notte)
- `sfida` — nella Sfida del giorno (riparte da capo a ogni tentativo)

Ogni voce ha `file` (in questa cartella) con `loopStart` / `loopEnd` in secondi (l'intro suona una volta, poi gira
il loop, preciso al campione), oppure `from` un altro momento: stesso brano con `rate` (velocità, cambia anche
l'altezza), `lowpass` (Hz, ovattato) e `gain`. Fra momenti sullo stesso brano la velocità scivola; con file diversi
c'è una dissolvenza. Senza `tracks.json` resta la musica sintetizzata.

`junkyard-groove.mp3`: "Junkyard Groove" (Suno, di Davide), 103 BPM. Loop 23,03 s → 103,01 s (80 s, 140 battiti)
trovato confrontando cromagramma + MFCC sui battiti; la coda del loop sfuma (150 ms) in
quello che precede l'inizio, così il giunto non scatta. Notte: 0,84× e filtro a 1,5 kHz; sfida: 1,12×.

Scaletta del giorno (`playlist`): ogni brano suona una volta (o, con `loopStart`/`loopEnd`, intro + `loops` giri del
loop), poi 2,5 s prima della fine c'è la dissolvenza nel prossimo; `gain` per brano. La notte usa il brano corrente
rallentato e ovattato. Ordine: Junkyard Groove (intro + 2 giri), Scrapyard Dawn (146 s), Gears of Wonder (138 s).

`scrapyard-dawn.mp3`, `gears-of-wonder.mp3`: brani di Davide (2026-12-11), -14,6 LUFS contro i -15,3 di Junkyard
Groove: guadagno 0,92.
