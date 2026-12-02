/*
 * Berge & Bois — chantiers réels servant de référence.
 * Pour chaque chantier terminé : ce qui a été saisi dans le logiciel (projet)
 * et ce qui a réellement été posé / facturé (reel). Le banc d'essai vérifie
 * que le logiciel retombe sur ces chiffres, à la tolérance près.
 *
 * Exemple (à remplacer par un vrai chantier) :
 *   {nom: 'Terrasse pin 5 × 4 m — chantier X, 2025',
 *    projet: {type: 'terrasse', L: 5, W: 4, H: 0.6, essence: 'pin4'},
 *    reel: {volBois: 0.82, beton: 0.35, ttc: 6400},
 *    tolerance: 0.08}           // 8 % : chutes et ajustements de chantier
 */
window.BB_CAS_REELS = [
];
