import type { Translation } from './en';

/** French interface text; TypeScript and `__tests__/i18n-test.ts` keep it in step with `en.ts`. */
const fr: Translation = {
  common: {
    cancel: 'Annuler',
    appName: 'DiveVision',
    beta: 'Bêta',
    back: 'Retour',
  },
  footer: {
    project: 'Un projet d’Alexandre Hennequin',
  },
  field: {
    showPassword: 'Afficher le mot de passe',
    hidePassword: 'Masquer le mot de passe',
  },
  language: {
    label: 'Langue',
    change: 'Langue : {{name}}. Changer de langue',
  },
  config: {
    notConfigured: "DiveVision n'est pas configuré",
  },
  signIn: {
    signInTitle: 'Connexion',
    signUpTitle: 'Créer un compte',
    subtitle: 'Améliorez vos photos sous-marines.',
    email: 'E-mail',
    password: 'Mot de passe',
    signInButton: 'Se connecter',
    signUpButton: "S'inscrire",
    toSignUp: 'Nouveau ici ? Créer un compte',
    toSignIn: 'Déjà un compte ? Se connecter',
    confirmEmail: 'Consultez votre boîte mail pour confirmer votre adresse, puis connectez-vous.',
  },
  gallery: {
    title: 'Mes photos',
    account: 'Compte',
    upload: 'Envoyer une photo',
    empty: 'Aucune photo pour le moment. Envoyez une photo sous-marine pour l’améliorer.',
    loadMore: 'Charger plus',
    tileLabel: 'Photo du {{date}}, {{status}}',
    quota: {
      nearPhotos: 'Vous avez enregistré {{used}} photos sur {{limit}}.',
      nearUploads: 'Vous avez envoyé {{used}} photos sur {{limit}} aujourd’hui.',
      photosTitle: 'Limite de photos atteinte',
      photosBody: 'Supprimez une photo pour en envoyer une autre.',
      dailyTitle: 'Limite d’envois quotidienne atteinte',
      dailyBody: 'Les envois reprendront à {{time}}.',
      dailyBodyNoTime: 'Les envois reprendront demain.',
    },
    today: "Aujourd'hui",
    yesterday: 'Hier',
    emptyTitle: 'Redonnez des couleurs à vos photos de plongée',
    emptyHint: 'JPEG ou PNG, 25 Mo maximum.',
    emptyUpload: 'Envoyer votre première photo',
  },
  photo: {
    title: 'Photo',
    notFound: "Cette photo n'existe pas",
    back: 'Retour à mes photos',
    waiting: "En attente d'amélioration…",
    enhancing: 'Amélioration de votre photo…',
    failed: "L'amélioration a échoué. Supprimez cette photo et envoyez-la à nouveau pour réessayer.",
    notFoundHint: 'Elle a peut-être été supprimée.',
    download: 'Télécharger',
    share: 'Partager',
    downloadOriginal: "Télécharger l'originale",
    delete: 'Supprimer la photo',
    deletePrompt: 'Supprimer cette photo et sa version améliorée ? Cette action est irréversible.',
    deleteConfirm: 'Supprimer',
  },
  status: {
    pending: "En attente",
    processing: 'Amélioration…',
    retrying: 'Nouvelle tentative',
    completed: 'Améliorée',
    failed: 'Échec',
  },
  beforeAfter: {
    label: 'Comparaison avant et après',
    hint: "Affiche davantage de la photo d'origine quand la valeur augmente",
    value: "{{percent}} % d'origine",
    original: 'Originale',
    enhanced: 'Améliorée',
    showOriginal: "Afficher l'originale",
    showEnhanced: 'Afficher la photo améliorée',
  },
  crash: {
    title: 'Quelque chose s’est mal passé',
    body: 'La page a rencontré une erreur inattendue. Vos photos sont en sécurité.',
    reload: 'Recharger',
    back: 'Retour à mes photos',
  },
  account: {
    title: 'Compte',
    errorReports: 'Envoyer des rapports d’erreur anonymes',
    errorReportsHint:
      'Quand l’app plante, un rapport sans votre nom, votre e-mail, vos photos ni vos liens m’aide à corriger le problème.',
    signedInAs: 'Connecté en tant que',
    signOut: 'Se déconnecter',
    deleteHeading: 'Supprimer le compte',
    deleteExplanation:
      "Supprime définitivement votre compte et toutes les photos que vous avez envoyées, originales et améliorées.",
    delete: 'Supprimer mon compte',
    deletePrompt: 'Supprimer votre compte et toutes vos photos ? Cette action est irréversible.',
    deleteConfirm: 'Tout supprimer',
  },
  errors: {
    generic: "Une erreur s'est produite. Veuillez réessayer.",
    api: {
      status: {
        400: 'La requête a été refusée. Veuillez réessayer.',
        401: 'Votre session a expiré. Veuillez vous reconnecter.',
        404: "Cet élément n'existe plus.",
        413: 'Cette photo est trop volumineuse.',
        429: 'Vous avez atteint une limite. Veuillez réessayer plus tard.',
        502: "DiveVision n'a pas pu terminer l'opération. Veuillez réessayer.",
        503: 'DiveVision est occupé en ce moment. Veuillez réessayer dans un instant.',
      },
      code: {
        photo_limit_reached:
          "Vous avez atteint votre limite de photos. Supprimez-en pour en envoyer d'autres.",
        daily_upload_limit_reached:
          "Vous avez atteint votre limite d'envois quotidienne. Réessayez demain.",
      },
      failed: 'La requête a échoué ({{status}}). Veuillez réessayer.',
    },
    auth: {
      generic: 'Connexion impossible. Veuillez réessayer.',
      invalid_credentials: 'E-mail ou mot de passe incorrect.',
      email_not_confirmed: "Confirmez d'abord votre adresse e-mail avec le lien que nous vous avons envoyé.",
      user_already_exists: 'Un compte existe déjà avec cet e-mail. Connectez-vous plutôt.',
      email_exists: 'Un compte existe déjà avec cet e-mail. Connectez-vous plutôt.',
      weak_password: 'Choisissez un mot de passe plus robuste.',
      validation_failed: 'Vérifiez votre adresse e-mail et votre mot de passe.',
      over_request_rate_limit: 'Trop de tentatives. Patientez un instant puis réessayez.',
      over_email_send_rate_limit: 'Trop de tentatives. Patientez un instant puis réessayez.',
      signup_disabled: 'Les inscriptions sont fermées pour le moment.',
    },
    signIn: {
      missingFields: 'Saisissez votre e-mail et votre mot de passe.',
    },
    image: {
      fetchFailed: "Impossible de récupérer l'image. Vérifiez votre connexion et réessayez.",
      shareFailed: "Impossible de partager l'image. Veuillez réessayer.",
    },
    pick: {
      unsupportedFormat: 'Seules les photos JPEG et PNG sont prises en charge.',
      tooLarge: 'Cette photo dépasse 25 Mo.',
      unreadable: 'Impossible de lire le fichier sélectionné.',
    },
  },
};

export default fr;
