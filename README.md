# RideApp — Photobooth IA

Prototype événementiel générant un portrait photoréaliste à partir d'une photo
visiteur et des références RideApp : combinaison, moto et circuit Paul Ricard.

La photo importée simule la future caméra. Le navigateur en dérive automatiquement
une référence pleine définition et un cadrage visage/cheveux afin de renforcer la
ressemblance et la conservation de la morphologie.

## Installation

Prérequis : Node.js 20 ou supérieur et une clé OpenRouter créditée.

1. Copier `.env.example` vers `.env`.
2. Ajouter `OPENROUTER_API_KEY`.
3. Lancer `npm start`.
4. Ouvrir `http://127.0.0.1:3100`.

Le modèle par défaut est `bytedance-seed/seedream-4.5`, configurable avec
`OPENROUTER_MODEL`.

Les photos sont envoyées à OpenRouter uniquement pendant la génération. Elles ne
sont pas enregistrées par le serveur local. Le fichier `.env` est exclu de Git.
