/** Lance une action serveur ; renvoie un message d'erreur (jamais d'exception) pour ne pas faire planter l'écran. */
export async function essayer(action: () => Promise<{ erreur?: string } | undefined>): Promise<string | undefined> {
  try {
    return (await action())?.erreur;
  } catch {
    return "L'enregistrement a échoué (connexion ?). Réessayez dans un instant.";
  }
}
