// Sign-up (POST /api/register) validation: the first problem as plain words
// and the field it's about, so the form can point at it. Our own schema
// messages pass through; Zod's built-in wording is replaced per field.
import { isRawError } from './friendlyError.js';

const FIELD_MESSAGES = {
  email: 'Enter a valid email address.',
  password: { too_small: 'Use at least 8 characters for your password.', too_big: 'That password is too long.' },
  instagramHandle: 'That doesn’t look like an Instagram username.',
  firstName: { too_small: 'Please provide your first name.', too_big: 'Keep your first name to 60 characters or fewer.' },
  lastName: { too_small: 'Please provide your last name.', too_big: 'Keep your last name to 60 characters or fewer.' },
  preferredName: 'Keep your preferred name to 60 characters or fewer.',
  shareFirstName: 'Choose whether to show your first name.',
  phoneNumber: { too_small: 'Please provide at least 7 digits.', too_big: 'That phone number is too long.' },
  preferredContactMethod: { too_small: 'Please let us know how to reach you.', too_big: 'Keep how to reach you to 200 characters or fewer.' },
  profilePhotoUrl: 'Please upload a private reference photo.',
  profilePhotoOriginalUrl: 'Please upload a private reference photo.',
  avatarPhotoUrl: 'Upload your profile photo, or choose another option.',
  avatarChoice: 'Choose a profile photo option.'
};

export const REGISTER_FALLBACK = 'Check your details and try again.';

export function registerValidationError(error) {
  const issue = error?.issues?.[0];
  const field = typeof issue?.path?.[0] === 'string' ? issue.path[0] : null;
  if (issue?.message && !isRawError(issue.message)) return { error: issue.message, field };
  const plain = FIELD_MESSAGES[field];
  const message = typeof plain === 'string' ? plain : plain?.[issue?.code] || plain?.too_small;
  return { error: message || REGISTER_FALLBACK, field };
}
