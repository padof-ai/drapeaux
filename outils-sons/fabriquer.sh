#!/bin/bash
# Refait les sons du Grand Prix dans public/sons-course/ (Python 3 avec numpy et scipy, et ffmpeg).
set -e
cd "$(dirname "$0")"
T=$(mktemp -d)
python3 trompette.py "$T" && python3 starter.py "$T" && python3 galop.py "$T" && python3 saut.py "$T" && python3 chute.py "$T" && python3 broute.py "$T" && python3 noel.py "$T"
D=../public/sons-course
mp3() { ffmpeg -loglevel error -y -i "$1" -codec:a libmp3lame -q:a 2 "$2"; }
mp3 "$T/depart-appel.wav" "$D/depart.mp3"
mp3 "$T/starter-amorce.wav" "$D/starter.mp3"
cp "$T/galop-net.wav" "$D/galop.wav"   # en WAV : la boucle doit tourner sans blanc
mp3 "$T/saut-steeple.wav" "$D/saut.mp3"
mp3 "$T/chute-hennissement.wav" "$D/chute.mp3"
mp3 "$T/chute-riviere-hennissement.wav" "$D/chute-riviere.mp3"
mp3 "$T/chute-mur-hennissement.wav" "$D/chute-mur.mp3"
mp3 "$T/broute-hennissement.wav" "$D/broute.mp3"
mp3 "$T/depart-noel.wav" "$D/depart-noel.mp3"
cp "$T/grelots-noel.wav" "$D/grelots.wav"   # boucle, jouée avec le galop (option Noël)
rm -rf "$T"
echo "Sons refaits dans public/sons-course/"
