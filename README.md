# ARENA 7 - Prototype serveur 1v1 en ligne

Salons par code entre amis, serveur autoritaire, hébergement Render gratuit.
Aucun compte, aucune file d'attente aléatoire : un joueur crée un salon,
partage le code de 5 caractères, son ami rejoint avec le code.

## Ce que contient le prototype

- `server.js` : serveur Node.js + WebSocket (`ws`, la bibliothèque la plus simple et fiable).
  Il sert aussi la page de test et simule le match (30 images par seconde).
- `public/index.html` : page client minimale pour tester à deux (clavier ZQSD/flèches,
  Espace pour tirer, boutons tactiles sur téléphone).
- `test.js` : tests automatisés (deux clients simulés, salon, code, actions, état identique).

## Choix de gameplay du prototype (documenté)

Chaque joueur contrôle **un seul joueur de champ** (pas toute une équipe, pas de bots
dans ce prototype) : c'est le plus jouable et le plus lisible pour valider le réseau.
Le serveur fait autorité sur tout : positions, balle, buts, score, temps.

- Match de 2 minutes, remise en jeu au centre après un but, balle au joueur qui encaisse.
- Tir avec Espace (ou bouton TIR), visée haut/bas avec les touches de direction.
- Défense : toucher le porteur récupère la balle (ceinturage simplifié, sans faute pour l'instant).
- Balle libre : rebonds sur les lignes, ramassage au contact si elle n'est pas trop rapide.
- Revanche possible à la fin du match, sans recréer de salon.

Ce n'est pas encore le handball complet d'ARENA 7 (équipes, bots, arbitre, règles fines) :
c'est la brique réseau qui prouve que deux appareils jouent le même match.

## Tester en local (sur un ordinateur)

```bash
npm install
npm start
```

Puis ouvrir `http://localhost:3000` dans deux onglets (ou deux appareils sur le même wifi
avec l'adresse IP de l'ordinateur). Tests automatisés :

```bash
npm test
```

## Déployer sur Render gratuit (étapes exactes pour Lenny)

Render gratuit : pas de carte bancaire. Le serveur s'endort après 15 minutes sans joueur ;
le premier joueur attend environ une minute le temps du réveil, ensuite ça joue normalement.

1. **Créer le compte Render** (à faire par Lenny lui-même) : aller sur
   [render.com](https://render.com), bouton **Get Started**, s'inscrire avec son e-mail
   ou son compte GitHub/Google. Ne pas ajouter de carte bancaire.
2. **Mettre le code quelque part que Render peut lire** : le plus simple est un dépôt
   GitHub (gratuit) contenant ce dossier (`server.js`, `package.json`, `public/`).
   Alternative sans GitHub : Render propose aussi le déploiement depuis un dépôt public.
   Pistache peut préparer le dossier, Lenny crée le compte GitHub/Render lui-même.
3. Dans Render : bouton **New +** en haut à droite, puis **Web Service**.
4. Connecter le dépôt GitHub et le sélectionner.
5. Remplir les réglages :
   - **Name** : `arena-7-1v1` (ou autre nom libre)
   - **Region** : Frankfurt (la plus proche de la France, moins de latence)
   - **Branch** : `main`
   - **Runtime** : Node
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - **Instance Type / Plan** : **Free** (important, ne pas choisir un plan payant)
6. Cliquer **Create Web Service** et attendre la fin du déploiement (quelques minutes).
7. Render donne une adresse du type `https://arena-7-1v1.onrender.com`.
   L'ouvrir, créer un salon, partager le code à un ami : il ouvre la même adresse
   et rejoint avec le code.

Le serveur écoute sur le port fourni par Render (`process.env.PORT`), rien à régler.
La page de test et le WebSocket passent par la même adresse (wss en https, automatique).

## Limites connues du prototype

- 2 joueurs maximum par salon, pas de spectateurs, pas de coop en ligne pour l'instant.
- Pas de prédiction côté client : sur une connexion lente, le jeu peut sembler en retard.
  C'est l'amélioration suivante si le prototype plaît.
- Si un joueur ferme la page, le match se met en attente ; le salon disparaît quand
  les deux sont partis. Pas de reconnexion automatique pour l'instant.
- Render gratuit s'endort après 15 minutes sans trafic : première connexion lente
  (environ une minute), c'est normal et gratuit.
- Aucune donnée n'est sauvegardée (pas de comptes, pas de statistiques), donc rien à perdre
  quand le serveur redémarre.
