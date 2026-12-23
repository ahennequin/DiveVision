import type { LegalDocument, LegalPage } from './types';

import { CONTACT_EMAIL as EMAIL } from '@/lib/contact';

const privacy: LegalDocument = {
  title: 'Politique de confidentialité',
  intro:
    'Cette politique explique quelles données personnelles DiveVision traite, pourquoi, qui d’autre les traite et quels droits s’appliquent. DiveVision améliore des photos sous-marines ; le service est gratuit, sans publicité, et en version bêta.',
  sections: [
    {
      heading: 'Qui est responsable',
      blocks: [
        `DiveVision est édité par Alexandre Hennequin, responsable du traitement. Contact : ${EMAIL}.`,
        'L’application est servie depuis divevision.alexandrehennequin.com. DiveVision est un projet personnel, pas une entreprise.',
      ],
    },
    {
      heading: 'Quelles données sont traitées',
      blocks: [
        [
          'Compte : l’adresse e-mail et un mot de passe (conservé uniquement sous forme d’empreinte par le service de connexion), ainsi que la trace de la version des Conditions et de la Politique de confidentialité acceptée et de sa date, et le choix sur les rapports d’erreurs.',
          'Photos : chaque photo envoyée (l’original) et sa version améliorée.',
          'Date et lieu de prise de vue : la date à laquelle une photo a été prise et, lorsque la photo en contient une, la position GPS de la prise de vue. Ce sont des données personnelles. Elles sont conservées avec la photo et visibles uniquement par son propriétaire.',
          'Compteurs d’usage : le nombre de photos conservées et le nombre de photos envoyées aujourd’hui, pour appliquer les limites de 50 photos conservées et de 10 envois par jour.',
          'Journaux techniques : journaux des requêtes et des erreurs du serveur, conservés sur le serveur.',
          'Rapports d’erreurs (voir plus bas), lorsqu’ils sont activés.',
        ],
      ],
    },
    {
      heading: 'Pourquoi, et sur quelle base légale',
      blocks: [
        [
          'Créer et faire fonctionner le compte, conserver les photos et les améliorer : exécution du service demandé (article 6.1.b du RGPD).',
          'Assurer la sécurité et le bon fonctionnement du service, appliquer les limites et corriger les erreurs : intérêt légitime (article 6.1.f du RGPD).',
          'Garder la trace de l’acceptation des Conditions et de cette politique : obligation légale et intérêt légitime à pouvoir la démontrer.',
        ],
        'Les photos ne servent pas à entraîner un modèle, ne sont pas vendues et ne servent ni à la publicité ni au profilage.',
      ],
    },
    {
      heading: 'Vos photos',
      blocks: [
        'Vos photos sont conservées jusqu’à ce que vous les supprimiez. Supprimer une photo efface son original et sa version améliorée. Supprimer le compte efface toutes les photos et les données du compte.',
        'Aujourd’hui, vous seul pouvez voir vos photos, leur date de prise de vue et leur lieu. Si un jour il devient possible de montrer une photo ou son site de plongée à d’autres, ce sera votre choix, photo par photo, et cette politique sera mise à jour auparavant.',
      ],
    },
    {
      heading: 'Qui d’autre traite les données',
      blocks: [
        [
          'Supabase (hébergé dans l’UE) : connexion, base de données et stockage des photos.',
          'L’hébergeur du serveur : fait tourner l’API de DiveVision et le traitement d’amélioration, et conserve leurs journaux. Son nom figure dans les mentions légales.',
          'Sentry (hébergé, région UE) : reçoit les rapports d’erreurs de l’application et des serveurs, décrits ci-dessous.',
        ],
        'Ces prestataires agissent pour le compte de l’éditeur, en tant que sous-traitants. Les données ne sont pas vendues et ne sont communiquées à personne d’autre, sauf si la loi l’exige.',
      ],
    },
    {
      heading: 'Rapports d’erreurs',
      blocks: [
        'Lorsque l’application plante ou rencontre une erreur inattendue, elle peut envoyer un rapport à Sentry hébergé (région UE). Les rapports ne contiennent que l’erreur et son contexte technique : aucun identifiant d’utilisateur, aucune adresse e-mail, aucune photo, aucune adresse de photo et aucun enregistrement de session. Aucune donnée de performance n’est collectée.',
        'L’interrupteur « Envoyer des rapports d’erreurs anonymes » de l’écran Compte désactive cet envoi. Il est activé par défaut, suit votre compte et est mémorisé sur l’appareil lorsque vous êtes déconnecté. Les serveurs signalent leurs propres erreurs de la même façon, avec les mêmes exclusions.',
      ],
    },
    {
      heading: 'Cookies et stockage local',
      blocks: [
        'DiveVision utilise le stockage local du navigateur uniquement pour ce dont le service a besoin : votre session de connexion, la langue et l’apparence choisies, et le choix sur les rapports d’erreurs. Il n’y a ni publicité ni suivi, donc aucun bandeau de consentement.',
      ],
    },
    {
      heading: 'Âge',
      blocks: [
        'DiveVision est réservé aux personnes âgées de 16 ans ou plus. Accepter les Conditions à l’inscription le confirme.',
      ],
    },
    {
      heading: 'Vos droits',
      blocks: [
        `Vous pouvez à tout moment exercer vos droits d’accès, de rectification, d’effacement, de portabilité et de limitation, et vous opposer au traitement. Vous pouvez supprimer vos photos et votre compte dans l’application ; pour tout autre cas, écrivez à ${EMAIL}.`,
        'Vous avez également le droit d’introduire une réclamation auprès de la CNIL (cnil.fr).',
      ],
    },
    {
      heading: 'Modifications',
      blocks: [
        'Lorsque cette politique change sur le fond, sa version et sa date changent en haut de cette page. La version acceptée à l’inscription est enregistrée avec votre compte.',
      ],
    },
  ],
};

const terms: LegalDocument = {
  title: 'Conditions d’utilisation',
  intro:
    'Ces conditions s’appliquent à l’utilisation de DiveVision, un service qui améliore des photos sous-marines. Créer un compte vaut acceptation.',
  sections: [
    {
      heading: 'Le service',
      blocks: [
        'DiveVision améliore les couleurs de photos sous-marines grâce à un modèle d’amélioration d’image. C’est une bêta gratuite, exploitée par Alexandre Hennequin comme projet non commercial, sans publicité. Le service peut évoluer, être interrompu ou être retiré.',
      ],
    },
    {
      heading: 'Qui peut l’utiliser',
      blocks: [
        'L’utilisation est ouverte aux personnes âgées de 16 ans ou plus. Une personne, un compte ; le mot de passe doit rester secret et le compte reste sous la responsabilité de son titulaire.',
      ],
    },
    {
      heading: 'Vos photos',
      blocks: [
        'Les photos restent la propriété de la personne qui en détient les droits. Envoyer une photo confirme que vous pouvez le faire, et accorde uniquement l’autorisation nécessaire pour la conserver et l’améliorer pour le titulaire du compte.',
        'Il ne faut pas envoyer de photos illicites, ni de photos que vous n’avez pas le droit de partager.',
      ],
    },
    {
      heading: 'Limites et usage raisonnable',
      blocks: [
        'Chaque compte peut conserver 50 photos et en envoyer 10 par jour. Les fichiers doivent être au format JPEG ou PNG et peser 25 Mo au maximum. Il est interdit de contourner les limites, de surcharger le service ou de l’attaquer ; le compte peut alors être fermé.',
      ],
    },
    {
      heading: 'Résultats',
      blocks: [
        'L’amélioration est automatique. Les résultats peuvent différer de ce que vous attendiez, et les images améliorées sont fournies en l’état, sans promesse sur leur qualité ni sur leur adéquation à un usage.',
      ],
    },
    {
      heading: 'Disponibilité et responsabilité',
      blocks: [
        'Le service est fourni en l’état, pendant la bêta, sans garantie de disponibilité ni de conservation des photos. Il est conseillé de télécharger les photos importantes depuis la galerie. Dans la mesure permise par la loi, l’éditeur n’est pas responsable des dommages indirects ni des pertes de données.',
      ],
    },
    {
      heading: 'Fermeture d’un compte',
      blocks: [
        'Vous pouvez supprimer votre compte à tout moment depuis l’écran Compte, ce qui supprime aussi vos photos. L’éditeur peut suspendre ou fermer un compte qui ne respecte pas ces conditions.',
      ],
    },
    {
      heading: 'Modifications, droit applicable et contact',
      blocks: [
        `Lorsque ces conditions changent sur le fond, leur version et leur date changent en haut de cette page. Le droit français s’applique. Questions : ${EMAIL}.`,
      ],
    },
  ],
};

const notice: LegalDocument = {
  title: 'Mentions légales',
  intro: 'Informations sur l’éditeur et l’hébergeur de DiveVision, telles que la loi les exige.',
  sections: [
    {
      heading: 'Éditeur',
      blocks: [
        [
          'Nom : Alexandre Hennequin, personne physique, éditant le service à titre non professionnel.',
          `Contact : ${EMAIL}`,
          'Directeur de la publication : Alexandre Hennequin',
          'Adresse : à fournir par l’intermédiaire de l’hébergeur nommé ci-dessous, une fois choisi ; l’hébergeur peut la transmettre aux autorités.',
        ],
      ],
    },
    {
      heading: 'Hébergeur',
      blocks: [
        [
          'Hébergeur du serveur : [À COMPLÉTER AVANT LE LANCEMENT : nom de l’hébergeur]',
          'Adresse : [À COMPLÉTER AVANT LE LANCEMENT : adresse postale de l’hébergeur]',
          'Connexion, base de données et stockage des photos : Supabase, hébergé dans l’UE.',
        ],
      ],
    },
    {
      heading: 'Site',
      blocks: ['divevision.alexandrehennequin.com'],
    },
    {
      heading: 'Propriété intellectuelle',
      blocks: [
        'Le nom, le logo et l’interface de DiveVision appartiennent à l’éditeur. Les logiciels et les données sur lesquels il s’appuie sont listés, avec leurs licences, sur la page Crédits.',
      ],
    },
    {
      heading: 'Données personnelles',
      blocks: [
        'Voir la Politique de confidentialité pour les données collectées et les droits applicables.',
      ],
    },
  ],
};

const credits: LegalDocument = {
  title: 'Crédits',
  intro:
    'DiveVision est un projet gratuit, sans publicité et non commercial. Il s’appuie sur le travail d’autres personnes, mentionné ici.',
  sections: [
    {
      heading: 'Modèle d’amélioration',
      blocks: [
        'Les photos sont améliorées avec le U-shape Transformer pour l’amélioration d’images sous-marines (Peng, Zhu et Bian), utilisé sous licence MIT.',
        'Les poids du modèle utilisés ont été entraînés sur le jeu de données LSUI, dont la licence est réservée à un usage non commercial. C’est pourquoi DiveVision est gratuit, sans publicité et non commercial.',
      ],
    },
    {
      heading: 'Jeux de données',
      blocks: [
        'LSUI (Large Scale Underwater Image dataset) et UIEB (Underwater Image Enhancement Benchmark) servent à évaluer les modèles, jamais à servir des photos. Leurs auteurs et leurs licences sont ceux indiqués par leurs éditeurs.',
      ],
    },
    {
      heading: 'Logiciels et services',
      blocks: [
        'L’application est construite avec des logiciels libres, dont Expo, React Native, FastAPI, PyTorch et Supabase. Chaque projet reste sous sa propre licence.',
      ],
    },
  ],
};

/** The four French legal texts, keyed by page. */
const documents: Record<LegalPage, LegalDocument> = {
  privacy,
  terms,
  notice,
  credits,
};
export default documents;
