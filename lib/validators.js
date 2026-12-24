import { z } from 'zod';

// The forms run these in the browser, where the site's security policy blocks
// eval. Zod tries it for speed unless told not to, and each try is logged as a
// blocked script.
z.config({ jitless: true });

// Shown to people as it is (a name longer than the box on the form allows).
const tooLong = (max) => `String must contain at most ${max} character(s)`;

const consentError = { error: 'All terms must be accepted.' };

const optionalString = (schema) =>
  z
    .union([schema, z.literal(''), z.null()])
    .transform((value) => (value ? value : null))
    .optional();

const instagramHandleSchema = z
  .string()
  .min(2, 'Instagram handles need at least 2 characters.')
  .regex(/^[a-z0-9_.]+$/i, 'Instagram handles can only use letters, numbers, full stops and underscores.');

export const registerSchema = z
  .object({
    email: z.string().email().max(254, tooLong(254)),
    instagramHandle: optionalString(instagramHandleSchema),
    hasInstagram: z.boolean().optional().default(true),
    preferredContactMethod: optionalString(z.string().min(3, 'Please let us know how to reach you.').max(200, tooLong(200))),
    password: z.string().min(8).max(200, tooLong(200)),
    firstName: z.string().min(1, 'Please provide your first name.').max(60, tooLong(60)),
    lastName: z.string().min(1, 'Please provide your last name.').max(60, tooLong(60)),
    preferredName: optionalString(z.string().min(1, 'Preferred name must have at least one character.').max(60, tooLong(60))),
    shareFirstName: z.boolean(),
    phoneNumber: optionalString(z.string().min(7, 'Please provide at least 7 digits.').max(30, tooLong(30))),
    profilePhotoUrl: z.string().min(1, 'Please upload a private reference photo.').max(2000, tooLong(2000)),
    profilePhotoOriginalUrl: z.string().min(1, 'Please upload a private reference photo.').max(2000, tooLong(2000)),
    // Public profile photo: a copy of the reference photo, a different upload
    // (avatarPhotoUrl, a sign-up upload), or none for now.
    avatarChoice: z.enum(['reference', 'upload', 'none']).optional(),
    avatarPhotoUrl: optionalString(z.string().max(2000, tooLong(2000))),
    termsConsentCulture: z.literal(true, consentError),
    termsSafeSpace: z.literal(true, consentError),
    termsNoHate: z.literal(true, consentError),
    termsPrivacy: z.literal(true, consentError),
    termsGuidelines: z.literal(true, consentError),
    photoNoticeAgreed: z.literal(true, { error: 'Please accept the photography notice to continue.' }),
    ageConfirmed: z.literal(true, { error: 'Please confirm you’re 18 or over. Manchester Gents is for adults only.' }),
    // Emails about nights and club news; members can turn them off later.
    emailNews: z.boolean().optional()
  })
  .superRefine((data, ctx) => {
    if (data.avatarChoice === 'upload' && !data.avatarPhotoUrl) {
      ctx.addIssue({ code: 'custom', message: 'Upload your profile photo, or choose another option.', path: ['avatarPhotoUrl'] });
    }
    if (data.shareFirstName === false && !data.preferredName) {
      ctx.addIssue({
        code: 'custom',
        message: 'Please provide a preferred name if you do not want your first name displayed.',
        path: ['preferredName']
      });
    }
    const hasInstagram = data.hasInstagram !== false;
    if (hasInstagram && !data.instagramHandle) {
      ctx.addIssue({
        code: 'custom',
        message: 'Instagram username is required unless you opt out.',
        path: ['instagramHandle']
      });
    }
    // No Instagram: email (always required) is enough; another contact is optional.
  });

export const eventSchema = z.object({
  title: z.string().min(3).max(120),
  slug: z
    .string()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9-]+$/i),
  subtitle: z.string().max(200).optional(),
  description: z.string().max(10000).optional(),
  location: z.string().max(300).optional(),
  startTime: z.string(),
  endTime: z.string().optional(),
  galleryUrl: optionalString(z.string().url('Gallery link must be a valid URL starting with http or https.')),
  primaryColor: z.string().max(40).optional(),
  secondaryColor: z.string().max(40).optional(),
  accentColor: z.string().max(40).optional(),
  backgroundColor: z.string().max(40).optional(),
  textColor: z.string().max(40).optional(),
  signupDeadline: z.string().optional(),
  // null clears it (no limit).
  capacity: z.number().int().positive().nullable().optional(),
  published: z.boolean().optional(),
  // The night's chat: off hides it for everyone.
  chatEnabled: z.boolean().optional()
});

export const eventSignupSchema = z.object({
  specialRequests: optionalString(z.string().max(1000, 'Special requests should be under 1000 characters.')).optional()
});

export const placeholderUserSchema = z.object({
  firstName: z.string().min(1, 'First name is required.').max(60),
  preferredName: optionalString(z.string().min(1, 'Preferred name should have at least one character.').max(60)),
  instagramHandle: instagramHandleSchema
});

export const placeholderBatchSchema = z.object({
  users: z.array(placeholderUserSchema).min(1, 'Please provide at least one placeholder member.').max(100, 'Add at most 100 people at a time.')
});

export const profileUpdateSchema = z
  .object({
    firstName: z.string().min(1, 'Please provide your first name.').max(60, tooLong(60)),
    lastName: z.string().min(1, 'Please provide your last name.').max(60, tooLong(60)),
    preferredName: optionalString(z.string().min(1, 'Preferred name must have at least one character.').max(60, tooLong(60))),
    shareFirstName: z.boolean(),
    phoneNumber: optionalString(z.string().min(7, 'Please provide at least 7 digits.').max(30, tooLong(30))),
    preferredContactMethod: optionalString(z.string().min(3, 'Please let us know how to reach you.').max(200, tooLong(200))),
    profilePhotoUrl: optionalString(z.string().max(2000, tooLong(2000))),
    profilePhotoOriginalUrl: optionalString(z.string().max(2000, tooLong(2000))),
    termsConsentCulture: z.literal(true, consentError),
    termsSafeSpace: z.literal(true, consentError),
    termsNoHate: z.literal(true, consentError),
    termsPrivacy: z.literal(true, consentError),
    termsGuidelines: z.literal(true, consentError)
  })
  .superRefine((data, ctx) => {
    if (data.shareFirstName === false && !data.preferredName) {
      ctx.addIssue({
        code: 'custom',
        message: 'Please provide a preferred name if you do not want your first name displayed.',
        path: ['preferredName']
      });
    }
  });

export const passwordResetRequestSchema = z.object({
  identifier: z.string().min(2, 'Please enter your email or Instagram username.').max(254, tooLong(254))
});

export const passwordResetSchema = z.object({
  token: z.string().min(10, 'Reset link is missing or invalid.').max(200, tooLong(200)),
  password: z.string().min(8, 'Use at least 8 characters.').max(200, 'That password is too long.')
});
