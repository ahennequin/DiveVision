import type { LegalDocument, LegalPage } from './types';

import { CONTACT_EMAIL as EMAIL } from '@/lib/contact';

const privacy: LegalDocument = {
  title: 'Privacy policy',
  intro:
    'This policy explains what personal data DiveVision handles, why, who else handles it, and what rights apply. DiveVision enhances underwater photos; it is free, without ads, and in beta.',
  sections: [
    {
      heading: 'Who is responsible',
      blocks: [
        `DiveVision is published by Alexandre Hennequin, who is the data controller. Contact: ${EMAIL}.`,
        'The app is served from divevision.alexandrehennequin.com. DiveVision is a personal project, not a company.',
      ],
    },
    {
      heading: 'What data is handled',
      blocks: [
        [
          'Account: the email address and a password (stored only as a hash by the sign-in service), plus a record of the Terms and Privacy policy version accepted and when, and the choice about error reports.',
          'Photos: each photo uploaded (the original) and its enhanced version.',
          'Photo capture date and location: the date a photo was taken and, when the photo carries one, the GPS position where it was taken. Both are personal data. They are stored with the photo and are visible only to its owner.',
          'Usage counts: how many photos are stored and how many were uploaded today, to apply the limits of 50 stored photos and 10 uploads per day.',
          'Technical logs: server logs of requests and errors, kept on the server.',
          'Error reports (see below), when enabled.',
        ],
      ],
    },
    {
      heading: 'Why, and on what legal basis',
      blocks: [
        [
          'Creating and running the account, storing photos and enhancing them: performance of the service requested (Article 6(1)(b) GDPR).',
          'Keeping the service secure and working, applying the limits and fixing errors: legitimate interest (Article 6(1)(f) GDPR).',
          'Recording the acceptance of the Terms and this policy: legal obligation and legitimate interest in being able to show it.',
        ],
        'Photo data is not used to train any model, is not sold, and is not used for advertising or profiling.',
      ],
    },
    {
      heading: 'Your photos',
      blocks: [
        'Photos are kept until they are deleted. Deleting a photo removes its original and its enhanced version. Deleting the account removes all photos and the account data.',
        'Today only the owner can see a photo, its capture date and its location. If showing a photo or its dive site to others ever becomes possible, it will be the owner’s choice, photo by photo, and this policy will be updated first.',
      ],
    },
    {
      heading: 'Who else handles the data',
      blocks: [
        [
          'Supabase (hosted in the EU): sign-in, the database and photo storage.',
          'The server host: runs the DiveVision API and the enhancement worker, and keeps their logs. Its name is given in the legal notice.',
          'Sentry (hosted, EU region): receives error reports from the app and the servers, described below.',
        ],
        'These providers act on behalf of the publisher as processors. Data is not sold and is not shared with anyone else, except where the law requires it.',
      ],
    },
    {
      heading: 'Error reports',
      blocks: [
        'When the app crashes or hits an unexpected error, it can send a report to hosted Sentry (EU region). Reports carry the error and technical context only: no user identifier, no email address, no photo, no photo address and no session recording. No performance data is collected.',
        'The “Send anonymous error reports” switch on the Account screen turns this off. It is on by default, applies to the account, and is remembered on the device while signed out. The servers report their own errors the same way, with the same exclusions.',
      ],
    },
    {
      heading: 'Cookies and local storage',
      blocks: [
        'DiveVision uses the browser’s local storage only for what the service needs: the sign-in session, the chosen language and appearance, and the error report choice. There is no advertising and no tracking, so no consent banner is shown.',
      ],
    },
    {
      heading: 'Age',
      blocks: [
        'DiveVision is for people aged 16 or older. Accepting the Terms at sign-up confirms it.',
      ],
    },
    {
      heading: 'Your rights',
      blocks: [
        `The right to access, correct, delete, export and restrict the data, and to object to its use, can be exercised at any time. Photos and the account can be deleted in the app; for anything else, write to ${EMAIL}.`,
        'There is also the right to lodge a complaint with the CNIL, the French data protection authority (cnil.fr).',
      ],
    },
    {
      heading: 'Changes',
      blocks: [
        'When this policy changes in substance, its version and date change at the top of this page. The version accepted at sign-up is recorded with the account.',
      ],
    },
  ],
};

const terms: LegalDocument = {
  title: 'Terms of use',
  intro:
    'These terms apply to the use of DiveVision, a service that enhances underwater photos. Creating an account means accepting them.',
  sections: [
    {
      heading: 'The service',
      blocks: [
        'DiveVision enhances the colours of underwater photos with an image enhancement model. It is a free beta, run by Alexandre Hennequin as a non-commercial project, without ads. It may change, be interrupted or be withdrawn.',
      ],
    },
    {
      heading: 'Who may use it',
      blocks: [
        'Use is open to people aged 16 or older. One person, one account; the password must be kept secret and the account is the owner’s responsibility.',
      ],
    },
    {
      heading: 'Your photos',
      blocks: [
        'The photos remain the property of whoever holds the rights to them. Uploading a photo confirms that the uploader may do so, and grants only the permission needed to store it and enhance it for the owner of the account.',
        'Photos that are unlawful, or that the uploader has no right to share, must not be uploaded.',
      ],
    },
    {
      heading: 'Limits and fair use',
      blocks: [
        'Each account may store 50 photos and upload 10 photos per day. Files must be JPEG or PNG and at most 25 MB. Attempts to get around the limits, to overload the service or to attack it are not allowed and may lead to the account being closed.',
      ],
    },
    {
      heading: 'Results',
      blocks: [
        'Enhancement is automatic. Results can differ from what was expected, and enhanced images are provided as they are, without any promise about their quality or fitness for a purpose.',
      ],
    },
    {
      heading: 'Availability and liability',
      blocks: [
        'The service is provided as it is, during the beta, with no guarantee of availability or of keeping the photos. Downloading important photos from the gallery is advised. To the extent the law allows, the publisher is not liable for indirect damage or loss of data.',
      ],
    },
    {
      heading: 'Closing an account',
      blocks: [
        'The account can be deleted at any time from the Account screen, which removes the photos with it. The publisher may suspend or close an account that breaks these terms.',
      ],
    },
    {
      heading: 'Changes, law and contact',
      blocks: [
        `When these terms change in substance, their version and date change at the top of this page. French law applies. Questions: ${EMAIL}.`,
      ],
    },
  ],
};

const notice: LegalDocument = {
  title: 'Legal notice',
  intro: 'Information about the publisher and the host of DiveVision, as the law requires.',
  sections: [
    {
      heading: 'Publisher',
      blocks: [
        [
          'Name: Alexandre Hennequin, an individual, publishing the service on a non-professional basis.',
          `Contact: ${EMAIL}`,
          'Publication director: Alexandre Hennequin',
          'Address: to be provided through the host named below, once chosen; the host can pass it on to the authorities.',
        ],
      ],
    },
    {
      heading: 'Host',
      blocks: [
        [
          'Server host: [TO BE COMPLETED BEFORE LAUNCH: host name]',
          'Address: [TO BE COMPLETED BEFORE LAUNCH: host postal address]',
          'Sign-in, database and photo storage: Supabase, hosted in the EU.',
        ],
      ],
    },
    {
      heading: 'Site',
      blocks: ['divevision.alexandrehennequin.com'],
    },
    {
      heading: 'Intellectual property',
      blocks: [
        'The DiveVision name, logo and interface belong to the publisher. The software and data it builds on are listed on the Credits page with their licences.',
      ],
    },
    {
      heading: 'Personal data',
      blocks: ['See the Privacy policy for what is collected and the rights that apply.'],
    },
  ],
};

const credits: LegalDocument = {
  title: 'Credits',
  intro:
    'DiveVision is a free, ad-free, non-commercial project. It builds on the work of others, credited here.',
  sections: [
    {
      heading: 'Enhancement model',
      blocks: [
        'Photos are enhanced with the U-shape Transformer for underwater image enhancement (Peng, Zhu and Bian), used under its MIT licence.',
        'The model weights used were trained on the LSUI dataset, which is licensed for non-commercial use. This is why DiveVision is free, without ads and non-commercial.',
      ],
    },
    {
      heading: 'Datasets',
      blocks: [
        'LSUI (Large Scale Underwater Image dataset) and UIEB (Underwater Image Enhancement Benchmark) are used to evaluate the models, never to serve photos. Their authors and licences are those given by their publishers.',
      ],
    },
    {
      heading: 'Software and services',
      blocks: [
        'The app is built with open-source software, among them Expo, React Native, FastAPI, PyTorch and Supabase. Each project remains under its own licence.',
      ],
    },
  ],
};

/** The four English legal texts, keyed by page. */
const documents: Record<LegalPage, LegalDocument> = {
  privacy,
  terms,
  notice,
  credits,
};
export default documents;
