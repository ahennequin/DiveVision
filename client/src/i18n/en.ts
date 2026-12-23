/** English interface text. `fr.ts` must define exactly the same keys (see `__tests__/i18n-test.ts`). */
const en = {
  common: {
    cancel: 'Cancel',
    appName: 'DiveVision',
    beta: 'Beta',
    back: 'Back',
  },
  footer: {
    project: 'A project by Alexandre Hennequin',
  },
  field: {
    showPassword: 'Show password',
    hidePassword: 'Hide password',
  },
  language: {
    label: 'Language',
    change: 'Language: {{name}}. Change language',
  },
  config: {
    notConfigured: 'DiveVision is not configured',
  },
  signIn: {
    signInTitle: 'Sign in',
    signUpTitle: 'Create an account',
    subtitle: 'Enhance your underwater photos.',
    email: 'Email',
    password: 'Password',
    signInButton: 'Sign in',
    signUpButton: 'Sign up',
    toSignUp: 'New here? Create an account',
    toSignIn: 'Have an account? Sign in',
    confirmEmail: 'Check your inbox to confirm your email, then sign in.',
  },
  gallery: {
    title: 'My photos',
    account: 'Account',
    upload: 'Upload a photo',
    empty: 'No photos yet. Upload an underwater photo to enhance it.',
    loadMore: 'Load more',
    tileLabel: 'Photo from {{date}}, {{status}}',
    quota: {
      nearPhotos: 'You have stored {{used}} of {{limit}} photos.',
      nearUploads: 'You have uploaded {{used}} of {{limit}} photos today.',
      photosTitle: 'Photo limit reached',
      photosBody: 'Delete a photo to upload another.',
      dailyTitle: 'Daily upload limit reached',
      dailyBody: 'Uploads reopen at {{time}}.',
      dailyBodyNoTime: 'Uploads reopen tomorrow.',
    },
  },
  photo: {
    title: 'Photo',
    notFound: 'This photo does not exist',
    back: 'Back to my photos',
    waiting: 'Waiting to be enhanced…',
    enhancing: 'Enhancing your photo…',
    failed: 'Enhancement failed. Delete this photo and upload it again to retry.',
    notFoundHint: 'It may have been deleted.',
    download: 'Download',
    share: 'Share',
    downloadOriginal: 'Download the original',
    delete: 'Delete photo',
    deletePrompt: 'Delete this photo and its enhanced version? This cannot be undone.',
    deleteConfirm: 'Delete',
  },
  status: {
    pending: 'Queued',
    processing: 'Enhancing…',
    completed: 'Enhanced',
    failed: 'Failed',
  },
  beforeAfter: {
    label: 'Before and after comparison',
    hint: 'Shows more of the original photo as the value increases',
    value: '{{percent}}% original',
    original: 'Original',
    enhanced: 'Enhanced',
    showOriginal: 'Show the original',
    showEnhanced: 'Show the enhanced photo',
  },
  crash: {
    title: 'Something went wrong',
    body: 'The page hit an unexpected error. Your photos are safe.',
    reload: 'Reload',
    back: 'Back to my photos',
  },
  account: {
    title: 'Account',
    errorReports: 'Send anonymous error reports',
    errorReportsHint:
      'When the app crashes, a report without your name, email, photos or links helps me fix it.',
    signedInAs: 'Signed in as',
    signOut: 'Sign out',
    deleteHeading: 'Delete account',
    deleteExplanation:
      'Permanently deletes your account and every photo you uploaded, original and enhanced.',
    delete: 'Delete my account',
    deletePrompt: 'Delete your account and all your photos? This cannot be undone.',
    deleteConfirm: 'Delete everything',
  },
  errors: {
    generic: 'Something went wrong. Please try again.',
    api: {
      status: {
        400: 'The request was refused. Please try again.',
        401: 'Your session has expired. Please sign in again.',
        404: 'This item no longer exists.',
        413: 'This photo is too large.',
        429: 'You have reached a limit. Please try again later.',
        502: 'DiveVision could not complete that. Please try again.',
        503: 'DiveVision is busy right now. Please try again in a moment.',
      },
      code: {
        photo_limit_reached: 'You have reached your photo limit. Delete some photos to upload more.',
        daily_upload_limit_reached:
          'You have reached your daily upload limit. Try again tomorrow.',
      },
      failed: 'The request failed ({{status}}). Please try again.',
    },
    auth: {
      generic: 'Could not sign you in. Please try again.',
      invalid_credentials: 'Wrong email or password.',
      email_not_confirmed: 'Confirm your email first, using the link we sent you.',
      user_already_exists: 'An account with this email already exists. Sign in instead.',
      email_exists: 'An account with this email already exists. Sign in instead.',
      weak_password: 'Choose a stronger password.',
      validation_failed: 'Check your email address and password.',
      over_request_rate_limit: 'Too many attempts. Please wait a moment and try again.',
      over_email_send_rate_limit: 'Too many attempts. Please wait a moment and try again.',
      signup_disabled: 'Sign-ups are closed right now.',
    },
    signIn: {
      missingFields: 'Enter your email and password.',
    },
    image: {
      fetchFailed: 'Could not get the image. Check your connection and try again.',
      shareFailed: 'Could not share the image. Please try again.',
    },
    pick: {
      unsupportedFormat: 'Only JPEG and PNG photos are supported.',
      tooLarge: 'This photo is larger than 25 MB.',
      unreadable: 'Could not read the selected file.',
    },
  },
};

export type Translation = typeof en;
export default en;
