# Brani

`tracks.json` dice al gioco quale brano suona in ogni momento:

- `tema` — di giorno (quasi sempre)
- `notte` — di notte (ciclo giorno-notte)
- `sfida` — nella Sfida del giorno (riparte da capo a ogni tentativo)

Ogni voce ha `file` (in questa cartella) con `loopStart` / `loopEnd` in secondi (l'intro suona una volta, poi gira
il loop, preciso al campione), oppure `from` un altro momento: stesso brano con `rate` (velocità, cambia anche
l'altezza), `lowpass` (Hz, ovattato) e `gain`. Fra momenti sullo stesso brano la velocità scivola; con file diversi
c'è una dissolvenza. Senza `tracks.json` resta la musica sintetizzata.

`junkyard-groove.mp3`: "Junkyard Groove" (Suno, di Davide), 103 BPM. Loop 23,03 s → 103,01 s (80 s, 140 battiti)
trovato confrontando cromagramma + MFCC sui battiti; la coda del loop sfuma (150 ms) in
quello che precede l'inizio, così il giunto non scatta. Notte: 0,84× e filtro a 1,5 kHz; sfida: 1,12×.
