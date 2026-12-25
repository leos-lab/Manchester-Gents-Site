'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import {
  passwordResetRequestSchema,
  passwordResetSchema,
  registerSchema as registerValidation
} from '@/lib/validators';
import { photographyNotice, REFERENCE_PHOTO_NOTE, termsChecklist } from '@/lib/consentContent';
import ProfilePhotoUploader from './ProfilePhotoUploader';
import { resetAdminMode } from './AdminModeProvider';
import Field from './ui/Field';
import PasswordField from './ui/PasswordField';
import Choices from './ui/Choices';
import SettingRow from './ui/SettingRow';
import Switch from './ui/Switch';
import StepProgress from './ui/StepProgress';

import styles from './AuthForm.module.css';
import { buttonClass } from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { safeNext } from '@/lib/safeNext';
import { verifyEmailHref } from '@/lib/emailCheck';
import { friendlyError } from '@/lib/friendlyError';
import { ADULTS_ONLY } from '@/lib/adultsOnly';

const goldButton = buttonClass({ variant: 'gold', block: true });
const lineButton = buttonClass({ variant: 'line', block: true });

const loginSchema = z.object({
  identifier: z.string().min(2),
  password: z.string().min(6)
});

const RATE_LIMITED = 'Too many attempts. Please wait a minute and try again.';

// Moves focus once the element is on screen (after a step change or a failed check).
// { scroll: true } also brings it to the top of the screen: iOS Safari doesn't
// scroll to a focused heading, so a new step would open at its foot.
function useFocusRequest() {
  const [request, setRequest] = useState(null);
  useEffect(() => {
    if (!request) return;
    const el = document.getElementById(request.id);
    if (!el) return;
    if (request.scroll) {
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    } else {
      el.focus();
    }
  }, [request]);
  return (id, { scroll = false } = {}) => setRequest({ id, scroll, at: Date.now() });
}

// The heading and opening line of each form.
function FormHead({ title, intro, id }) {
  return (
    <>
      <h2 id={id} className={styles.title}>
        {title}
      </h2>
      {intro ? <p className={styles.intro}>{intro}</p> : null}
    </>
  );
}

// A field on these forms: the shared Field, or PasswordField (with Show).
function FormField({ type, ...props }) {
  return type === 'password' ? <PasswordField {...props} /> : <Field type={type} {...props} />;
}

/* ------------------------------------------------------------------ */
/* Register: four steps, one account request at the end               */
/* ------------------------------------------------------------------ */

const STEPS = [
  {
    title: 'About you',
    // In page order, so the first one with a problem gets the focus.
    fields: [
      'firstName',
      'lastName',
      'shareFirstName',
      'preferredName',
      'instagramHandle',
      'hasInstagram',
      'email',
      'phoneNumber',
      'preferredContactMethod',
      'password'
    ]
  },
  { title: 'Photos', fields: ['profilePhotoUrl', 'profilePhotoOriginalUrl', 'avatarChoice', 'avatarPhotoUrl'] },
  { title: 'Community guidelines', fields: ['ageConfirmed', ...termsChecklist.map((term) => term.key)] },
  { title: 'Photography notice', fields: ['photoNoticeAgreed'] }
];
const LAST_STEP = STEPS.length - 1;
const STEP_OF_FIELD = Object.fromEntries(STEPS.flatMap((step, index) => step.fields.map((field) => [field, index])));

// Valid stand-ins for the steps not reached yet. registerSchema's cross-field
// checks (preferred name, Instagram or contact method, profile photo upload)
// only run once every field parses, so earlier steps are checked against the
// full schema with these filled in.
const LATER_STEP_STAND_INS = [
  {},
  { profilePhotoUrl: 'pending', profilePhotoOriginalUrl: 'pending', avatarChoice: 'none', avatarPhotoUrl: null },
  { ageConfirmed: true, ...Object.fromEntries(termsChecklist.map((term) => [term.key, true])) },
  { photoNoticeAgreed: true }
];

const INITIAL_REGISTER_STATE = {
  email: '',
  instagramHandle: '',
  hasInstagram: true,
  password: '',
  firstName: '',
  lastName: '',
  preferredName: '',
  shareFirstName: true,
  phoneNumber: '',
  preferredContactMethod: '',
  profilePhotoUrl: '',
  profilePhotoOriginalUrl: '',
  // Public profile photo: 'reference', 'upload' (avatarPhotoUrl) or 'none'.
  avatarChoice: '',
  avatarPhotoUrl: '',
  termsConsentCulture: false,
  termsSafeSpace: false,
  termsNoHate: false,
  termsPrivacy: false,
  termsGuidelines: false,
  ageConfirmed: false,
  photoNoticeAgreed: false
};

// The request body, exactly as before the form was split into steps.
function buildRegisterPayload(formState) {
  return {
    email: formState.email.trim(),
    instagramHandle: formState.hasInstagram ? formState.instagramHandle.trim() : null,
    hasInstagram: formState.hasInstagram,
    preferredContactMethod: formState.preferredContactMethod.trim(),
    password: formState.password,
    firstName: formState.firstName.trim(),
    lastName: formState.lastName.trim(),
    // Only asked for when the first name is hidden.
    preferredName: formState.shareFirstName ? null : formState.preferredName.trim() || null,
    shareFirstName: formState.shareFirstName,
    phoneNumber: formState.phoneNumber.trim(),
    profilePhotoUrl: formState.profilePhotoUrl,
    profilePhotoOriginalUrl: formState.profilePhotoOriginalUrl,
    avatarChoice: formState.avatarChoice,
    avatarPhotoUrl: formState.avatarChoice === 'upload' ? formState.avatarPhotoUrl : null,
    termsConsentCulture: formState.termsConsentCulture,
    termsSafeSpace: formState.termsSafeSpace,
    termsNoHate: formState.termsNoHate,
    termsPrivacy: formState.termsPrivacy,
    termsGuidelines: formState.termsGuidelines,
    ageConfirmed: formState.ageConfirmed,
    photoNoticeAgreed: formState.photoNoticeAgreed
  };
}

// Plainer wording for zod's built-in messages; the rules are unchanged.
function friendlyIssue(issue) {
  const field = issue.path[0];
  if (field === 'email' && issue.code !== 'custom') return 'Enter a valid email address.';
  if (field === 'password' && issue.code === 'too_small') return 'Use at least 8 characters.';
  if (field === 'instagramHandle' && issue.code === 'too_small') return 'Instagram username needs at least 2 characters.';
  // The same names as the labels on the photo step.
  if ((field === 'profilePhotoUrl' || field === 'profilePhotoOriginalUrl') && issue.code === 'too_small') return 'Upload your reference photo.';
  if (field === 'avatarPhotoUrl') return 'Upload your public photo, or choose another option.';
  if (field === 'preferredName') return 'Add the name members see, or switch your full name back on.';
  return issue.message;
}

// Checks steps 0..throughStep. Returns { errors: {field: message}, firstStep, data }.
function checkRegisterSteps(formState, throughStep) {
  const payload = buildRegisterPayload(formState);
  const probe = { ...payload };
  for (let step = throughStep + 1; step <= LAST_STEP; step += 1) {
    Object.assign(probe, LATER_STEP_STAND_INS[step]);
  }

  const errors = {};
  const parsed = registerValidation.safeParse(probe);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (STEP_OF_FIELD[field] === undefined || STEP_OF_FIELD[field] > throughStep) continue;
      if (!errors[field]) errors[field] = friendlyIssue(issue);
    }
  }

  // The form has always asked for a public photo choice (the schema allows none).
  if (throughStep >= 1 && !formState.avatarChoice) {
    errors.avatarChoice = 'Choose your public photo, or pick “Not now”.';
  }

  const fields = Object.keys(errors);
  const firstStep = fields.length ? Math.min(...fields.map((field) => STEP_OF_FIELD[field])) : null;
  return { errors, firstStep, data: parsed.success ? parsed.data : null };
}

export function RegisterForm({ redirectTo = '/', loginHref = '/login' }) {
  const router = useRouter();
  const uid = useId();
  const fieldId = (field) => `${uid}-${field}`;
  const headingId = `${uid}-step-heading`;
  const focus = useFocusRequest();

  const [step, setStep] = useState(0);
  const [formState, setFormState] = useState(INITIAL_REGISTER_STATE);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearErrors = (...fields) => {
    setFieldErrors((prev) => {
      if (!fields.some((field) => prev[field])) return prev;
      const next = { ...prev };
      fields.forEach((field) => delete next[field]);
      return next;
    });
  };

  const update = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
    clearErrors(field);
  };

  const handleChange = (field) => (event) => update(field, event.target.value);

  const handleToggle = (field) => () => {
    setFormState((prev) => ({ ...prev, [field]: !prev[field] }));
    clearErrors(field);
  };

  const goToStep = (next) => {
    setStep(next);
    focus(headingId, { scroll: true });
  };

  // Where to put the focus for a field with a problem.
  const focusTargetFor = (field) => {
    if (field === 'profilePhotoOriginalUrl') return fieldId('profilePhotoUrl');
    if (field === 'shareFirstName') return fieldId('shareFirstName');
    if (field === 'hasInstagram') return fieldId('instagramHandle');
    return fieldId(field);
  };

  // Errors the server sent (an email already in use): the form can't check
  // those itself, so they stay until the field changes.
  const serverErrorFields = useRef(new Set());

  const showErrors = (errors, targetStep, { fromServer = false } = {}) => {
    serverErrorFields.current = fromServer ? new Set(Object.keys(errors)) : new Set();
    setFieldErrors(errors);
    const first = STEPS[targetStep].fields.find((field) => errors[field]);
    if (targetStep !== step) setStep(targetStep);
    if (first) focus(focusTargetFor(first));
  };

  // Once errors are showing, drop each one as soon as its field is valid
  // (also ones whose field has gone, like a preferred name after "Show my
  // full name" is switched back on), so the summary goes with the last one.
  useEffect(() => {
    if (!Object.keys(fieldErrors).length) return;
    const { errors } = checkRegisterSteps(formState, step);
    setFieldErrors((prev) => {
      const fixed = Object.keys(prev).filter((field) => !errors[field] && !serverErrorFields.current.has(field));
      if (!fixed.length) return prev;
      const next = { ...prev };
      fixed.forEach((field) => delete next[field]);
      return next;
    });
    // fieldErrors is left out on purpose: this runs when the answers change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formState, step]);

  const handleContinue = () => {
    setFormError(null);
    const { errors, firstStep } = checkRegisterSteps(formState, step);
    if (firstStep !== null) {
      showErrors(errors, firstStep);
      return;
    }
    setFieldErrors({});
    goToStep(step + 1);
  };

  const handleBack = () => {
    setFormError(null);
    setFieldErrors({});
    goToStep(Math.max(0, step - 1));
  };

  // Sends the user back to the step a server error is about.
  const handleServerError = (status, message, data) => {
    if (status === 429) {
      setFormError(message || RATE_LIMITED);
      return;
    }
    if (data?.maintenance) {
      setFormError('The site is down for maintenance. Please try again in a few minutes.');
      return;
    }
    if (status === 409 && /instagram/i.test(message || '')) {
      showErrors({ instagramHandle: 'That Instagram username already has an account. Log in instead, or check the spelling.' }, 0, { fromServer: true });
      return;
    }
    if (status === 409 && /email/i.test(message || '')) {
      showErrors({ email: 'That email already has an account. Log in instead, or use a different email.' }, 0, { fromServer: true });
      return;
    }
    if (status === 400 && /photo/i.test(message || '')) {
      showErrors({ profilePhotoUrl: message }, 1, { fromServer: true });
      return;
    }
    setFormError(message || 'Unable to create account.');
  };

  const handleCreateAccount = async () => {
    setFormError(null);
    const { errors, firstStep, data } = checkRegisterSteps(formState, LAST_STEP);
    if (firstStep !== null || !data) {
      if (firstStep !== null) showErrors(errors, firstStep);
      else setFormError('Please double-check the fields and try again.');
      return;
    }
    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, ageConfirmed: formState.ageConfirmed === true })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        handleServerError(res.status, body?.error, body);
        return;
      }
      await signIn('credentials', {
        redirect: false,
        identifier: data.email,
        password: data.password
      });
      resetAdminMode();
      // They've been emailed a link: "Check your email", then where they were going.
      router.push(verifyEmailHref(safeNext(redirectTo)));
      router.refresh();
    } catch (err) {
      setFormError(err?.message && err.message !== 'Failed to fetch' ? err.message : 'Unable to create account. Check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    if (step < LAST_STEP) handleContinue();
    else handleCreateAccount();
  };

  const errorFor = (field) => fieldErrors[field];
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const termsMissing = fieldErrors.ageConfirmed || termsChecklist.some((term) => fieldErrors[term.key]);
  const photoError = errorFor('profilePhotoUrl') || errorFor('profilePhotoOriginalUrl');
  const nextStep = STEPS[step + 1] || null;

  const loginLine = (
    <>
      Already a member?{' '}
      <TextLink tone="inline" href={loginHref}>
        Sign in
      </TextLink>
    </>
  );

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate aria-labelledby={headingId}>
      <StepProgress
        className={styles.stepHead}
        step={step + 1}
        total={STEPS.length}
        title={STEPS[step].title}
        next={nextStep ? nextStep.title.toLowerCase() : null}
        as="h2"
        id={headingId}
        label="Sign-up progress"
      />

      {/* Every step stays mounted (hidden when not current), so uploads and
          answers survive going Back and forward. */}
      <div className={styles.panel} hidden={step !== 0}>
        <div className={styles.pair}>
          <FormField
            id={fieldId('firstName')}
            label="First name"
            type="text"
            autoComplete="given-name"
            value={formState.firstName}
            onChange={handleChange('firstName')}
            error={errorFor('firstName')}
            required
          />
          <FormField
            id={fieldId('lastName')}
            label="Last name"
            type="text"
            autoComplete="family-name"
            value={formState.lastName}
            onChange={handleChange('lastName')}
            error={errorFor('lastName')}
            required
          />
        </div>

        <SettingRow
          title="Show my full name to members"
          control={
            <Switch
              id={fieldId('shareFirstName')}
              checked={formState.shareFirstName}
              onChange={(value) => update('shareFirstName', value)}
              label="Show my full name to members"
            />
          }
        >
          Off: members see only a name you choose, such as a nickname.
        </SettingRow>

        {formState.shareFirstName ? null : (
          <FormField
            id={fieldId('preferredName')}
            label="The name members see"
            type="text"
            autoComplete="nickname"
            hint="Members see this instead of your full name."
            value={formState.preferredName}
            onChange={handleChange('preferredName')}
            error={errorFor('preferredName')}
            required
          />
        )}

        {formState.hasInstagram ? (
          <FormField
            id={fieldId('instagramHandle')}
            label="Instagram username"
            type="text"
            prefix="@"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={formState.instagramHandle}
            onChange={handleChange('instagramHandle')}
            error={errorFor('instagramHandle')}
            required
          />
        ) : null}
        <TextLink tone="inline" className={styles.textButton}
          onClick={() => {
            setFormState((prev) => ({ ...prev, hasInstagram: !prev.hasInstagram }));
            clearErrors('instagramHandle', 'preferredContactMethod', 'hasInstagram');
          }}
        >
          {formState.hasInstagram ? 'I don’t have Instagram' : 'I do have Instagram'}
        </TextLink>

        <div className={styles.pair}>
          <FormField
            id={fieldId('email')}
            label="Email"
            type="email"
            autoComplete="email"
            value={formState.email}
            onChange={handleChange('email')}
            error={errorFor('email')}
            required
          />
          <FormField
            id={fieldId('phoneNumber')}
            label="Phone (optional)"
            type="tel"
            autoComplete="tel"
            value={formState.phoneNumber}
            onChange={handleChange('phoneNumber')}
            error={errorFor('phoneNumber')}
          />
        </div>
        {/* No Instagram: email is enough, so this is optional (as in the app). */}
        {formState.hasInstagram ? null : (
          <FormField
            id={fieldId('preferredContactMethod')}
            label="Other way to reach you (optional)"
            hint="For example WhatsApp."
            type="text"
            value={formState.preferredContactMethod}
            onChange={handleChange('preferredContactMethod')}
            error={errorFor('preferredContactMethod')}
          />
        )}
        <p className={styles.note}>We’ll email you about your account and the nights you’re going to.</p>
        <FormField
          id={fieldId('password')}
          label="Password"
          hint={errorFor('password') ? undefined : 'Use at least 8 characters.'}
          type="password"
          autoComplete="new-password"
          value={formState.password}
          onChange={handleChange('password')}
          error={errorFor('password')}
          required
        />
        {/* In a new tab: leaving would lose what they've typed. */}
        <p className={styles.note}>
          We use what you tell us to run your membership.{' '}
          <TextLink tone="inline" href="/privacy" target="_blank">
            Read the privacy policy
          </TextLink>
          .
        </p>
      </div>

      <div className={styles.panel} hidden={step !== 1}>
        <div
          id={fieldId('profilePhotoUrl')}
          className={styles.photoBox}
          tabIndex={-1}
          aria-describedby={photoError ? `${fieldId('profilePhotoUrl')}-error` : undefined}
        >
          <ProfilePhotoUploader
            required
            label="Reference photo"
            note={REFERENCE_PHOTO_NOTE}
            value={{
              originalUrl: formState.profilePhotoOriginalUrl,
              croppedUrl: formState.profilePhotoUrl
            }}
            onChange={({ originalUrl, croppedUrl }) => {
              setFormState((prev) => ({
                ...prev,
                profilePhotoOriginalUrl: originalUrl,
                profilePhotoUrl: croppedUrl
              }));
              clearErrors('profilePhotoUrl', 'profilePhotoOriginalUrl');
            }}
          />
          {photoError ? (
            <p id={`${fieldId('profilePhotoUrl')}-error`} className={styles.fieldError}>
              {photoError}
            </p>
          ) : null}
        </div>

        <Choices
          legend="Your public photo"
          hint="Members see it on your profile and next to your messages. You can change it any time."
          name={`${uid}-avatar-choice`}
          id={fieldId('avatarChoice')}
          column
          value={formState.avatarChoice}
          error={errorFor('avatarChoice')}
          onChange={(value) => {
            update('avatarChoice', value);
            clearErrors('avatarPhotoUrl');
          }}
          options={[
            { value: 'reference', label: 'Use my reference photo' },
            { value: 'upload', label: 'Upload a different photo' },
            { value: 'none', label: 'Not now' }
          ]}
        />

        {formState.avatarChoice === 'upload' ? (
          <div
            id={fieldId('avatarPhotoUrl')}
            className={styles.photoBox}
            tabIndex={-1}
            aria-describedby={errorFor('avatarPhotoUrl') ? `${fieldId('avatarPhotoUrl')}-error` : undefined}
          >
            <ProfilePhotoUploader
              required
              label="Your public photo"
              note="Shown to other members. A clear photo of you works best."
              value={{ originalUrl: formState.avatarPhotoUrl, croppedUrl: formState.avatarPhotoUrl }}
              onChange={({ croppedUrl }) => update('avatarPhotoUrl', croppedUrl)}
            />
            {errorFor('avatarPhotoUrl') ? (
              <p id={`${fieldId('avatarPhotoUrl')}-error`} className={styles.fieldError}>
                {errorFor('avatarPhotoUrl')}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={styles.panel} hidden={step !== 2}>
        <p className={styles.copy}>
          Every member agrees to these. Read each one and tick it to agree.{' '}
          <TextLink tone="inline" href="/guidelines" target="_blank">
            Read the full community guidelines
          </TextLink>
          .
        </p>
        <div className={styles.terms}>
          <button
            id={fieldId('ageConfirmed')}
            type="button"
            className={`${styles.termCard} ${fieldErrors.ageConfirmed ? styles.missing : ''}`}
            aria-pressed={formState.ageConfirmed}
            onClick={handleToggle('ageConfirmed')}
          >
            <span className={styles.tick} aria-hidden="true" />
            <span className={styles.termWords}>
              <span className={styles.termTitle}>18 or over</span>
              <span className={styles.termText}>
                I’m 18 or over. Manchester Gents nights, this website and the app are for adults only.
              </span>
            </span>
          </button>
          {termsChecklist.map((term) => {
            const agreed = formState[term.key];
            return (
              <button
                key={term.key}
                id={fieldId(term.key)}
                type="button"
                className={`${styles.termCard} ${fieldErrors[term.key] ? styles.missing : ''}`}
                aria-pressed={agreed}
                onClick={handleToggle(term.key)}
              >
                <span className={styles.tick} aria-hidden="true" />
                <span className={styles.termWords}>
                  <span className={styles.termTitle}>{term.title}</span>
                  <span className={styles.termText}>{term.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.panel} hidden={step !== 3}>
        <div className={styles.notice}>
          {photographyNotice.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          <p>
            For any questions or image-removal requests, contact us on Instagram{' '}
            <a
              href={`https://instagram.com/${photographyNotice.contact.instagramHandle}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              @{photographyNotice.contact.instagramHandle}
            </a>{' '}
            or email <a href={`mailto:${photographyNotice.contact.email}`}>{photographyNotice.contact.email}</a>.
          </p>
        </div>
        <button
          id={fieldId('photoNoticeAgreed')}
          type="button"
          className={`${styles.termCard} ${fieldErrors.photoNoticeAgreed ? styles.missing : ''}`}
          aria-pressed={formState.photoNoticeAgreed}
          onClick={handleToggle('photoNoticeAgreed')}
        >
          <span className={styles.tick} aria-hidden="true" />
          <span className={styles.termWords}>
            <span className={styles.termTitle}>I agree to the photography notice</span>
            <span className={styles.termText}>I’ve read the notice above.</span>
          </span>
        </button>
        <p className={styles.note}>You can read the notice again any time from your profile.</p>
      </div>

      {/* What needs fixing on this step, announced to screen readers. */}
      {formError || hasFieldErrors ? (
        <p role="alert" className={styles.alert}>
          {formError ||
            (termsMissing
              ? fieldErrors.ageConfirmed && !termsChecklist.some((term) => fieldErrors[term.key])
                ? fieldErrors.ageConfirmed
                : 'Please agree to every term to continue.'
              : fieldErrors.photoNoticeAgreed || 'Please check the highlighted fields.')}
        </p>
      ) : null}

      <div className={styles.actions}>
        {step > 0 ? (
          <button type="button" className={lineButton} onClick={handleBack} disabled={isSubmitting}>
            Back
          </button>
        ) : null}
        <button type="submit" className={goldButton} disabled={isSubmitting}>
          {step < LAST_STEP ? 'Continue' : isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
      </div>

      <p className={styles.after}>{loginLine}</p>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Log in                                                             */
/* ------------------------------------------------------------------ */

function loginErrorMessage(error) {
  if (!error) return 'We couldn’t sign you in. Please try again.';
  if (/too many/i.test(error)) return RATE_LIMITED;
  switch (error) {
    case 'Your email, handle or password isn’t right.':
      return 'Your email, Instagram username or password isn’t right. Try again, or reset your password below.';
    case 'Missing credentials.':
      return 'Please enter your email or Instagram username and your password.';
    case 'CredentialsSignin':
      return 'Those details didn’t match an account. Please check them and try again.';
    default:
      return error;
  }
}

// intro: why they're here ("Sign in to see the photos from …"), when known.
export function LoginForm({ redirectTo = '/', forgotLink = null, intro = null }) {
  const router = useRouter();
  const uid = useId();
  const [formState, setFormState] = useState({ identifier: '', password: '' });
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (field) => (event) => {
    setFormState((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const parsed = loginSchema.safeParse(formState);
    if (!parsed.success) {
      setError('Please enter your email or Instagram username and your password.');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await signIn('credentials', {
        redirect: false,
        identifier: parsed.data.identifier,
        password: parsed.data.password
      });
      if (result?.error === ADULTS_ONLY) {
        router.push('/adults-only');
        return;
      }
      if (!result || result.error) {
        setError(loginErrorMessage(result?.error));
        return;
      }
      resetAdminMode();
      router.push(safeNext(redirectTo));
      router.refresh();
    } catch (err) {
      setError('We couldn’t sign you in right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate aria-labelledby={`${uid}-title`}>
      <FormHead id={`${uid}-title`} title="Sign in" intro={intro} />
      <FormField
        id={`${uid}-identifier`}
        label="Email or Instagram username"
        type="text"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={formState.identifier}
        onChange={handleChange('identifier')}
        required
      />
      <FormField
        id={`${uid}-password`}
        label="Password"
        type="password"
        autoComplete="current-password"
        value={formState.password}
        onChange={handleChange('password')}
        required
      />
      {error ? (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={isSubmitting} className={`${goldButton} ${styles.submit}`}>
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </button>
      {forgotLink ? <p className={styles.rowEnd}>{forgotLink}</p> : null}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Forgotten and reset password                                       */
/* ------------------------------------------------------------------ */

export function ForgotPasswordForm() {
  const uid = useId();
  const focus = useFocusRequest();
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState(null);
  // The identifier the link went to, once it's sent.
  const [success, setSuccess] = useState(null);
  const [resent, setResent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    const again = Boolean(success);
    const parsed = passwordResetRequestSchema.safeParse({ identifier });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please enter your email or Instagram username.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data)
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to send reset link right now.');
      }
      setSuccess(parsed.data.identifier);
      setResent(again);
      if (!again) focus(`${uid}-sent`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate aria-labelledby={success ? `${uid}-sent` : `${uid}-title`}>
      {success ? (
        <>
          <h2 id={`${uid}-sent`} className={styles.title} tabIndex={-1}>
            Check your email
          </h2>
          <p role="status" className={styles.success}>
            If {success} has an account, we’ve sent a link to its email to set a new password.
            {resent ? ' We’ve sent it again.' : ''} Nothing there after a few minutes? Look in junk, or send it again.
          </p>
          {error ? (
            <p role="alert" className={styles.alert}>
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={isSubmitting} className={lineButton}>
            {isSubmitting ? 'Sending…' : 'Send it again'}
          </button>
          <TextLink tone="inline" className={styles.textButton}
            onClick={() => {
              setSuccess(null);
              setResent(false);
              setError(null);
              focus(`${uid}-identifier`);
            }}
          >
            Use a different email or username
          </TextLink>
        </>
      ) : (
        <ForgotPasswordFields
          uid={uid}
          identifier={identifier}
          setIdentifier={setIdentifier}
          error={error}
          isSubmitting={isSubmitting}
        />
      )}
    </form>
  );
}

function ForgotPasswordFields({ uid, identifier, setIdentifier, error, isSubmitting }) {
  return (
    <>
      <FormHead
        id={`${uid}-title`}
        title="Forgot your password?"
        intro="Enter the email or Instagram username on your account and we’ll email you a link to set a new one."
      />
      <FormField
        id={`${uid}-identifier`}
        label="Email or Instagram username"
        type="text"
        value={identifier}
        onChange={(event) => setIdentifier(event.target.value)}
        required
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
      />
      {error ? (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={isSubmitting} className={`${goldButton} ${styles.submit}`}>
        {isSubmitting ? 'Sending…' : 'Email me a link'}
      </button>
    </>
  );
}

export function ResetPasswordForm({ token = '' }) {
  const router = useRouter();
  const uid = useId();
  const [formState, setFormState] = useState({ token, password: '', confirmPassword: '' });
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingToken, setIsCheckingToken] = useState(Boolean(token));
  const [tokenValid, setTokenValid] = useState(token ? null : false);
  const [showTokenField, setShowTokenField] = useState(!token);

  useEffect(() => {
    let cancelled = false;
    if (!formState.token) {
      setTokenValid(false);
      setIsCheckingToken(false);
      return () => {};
    }

    setIsCheckingToken(true);
    setTokenValid(null);

    const checkToken = async () => {
      try {
        const res = await fetch(`/api/auth/reset-password?token=${encodeURIComponent(formState.token)}`);
        const data = await res.json().catch(() => ({ valid: false }));
        if (!cancelled) {
          setTokenValid(Boolean(data.valid));
        }
      } catch (err) {
        if (!cancelled) {
          setTokenValid(false);
        }
      } finally {
        if (!cancelled) {
          setIsCheckingToken(false);
        }
      }
    };
    checkToken();

    return () => {
      cancelled = true;
    };
  }, [formState.token]);

  const handleChange = (field) => (event) => {
    setFormState((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const parsed = passwordResetSchema.safeParse({
      token: formState.token,
      password: formState.password
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please double-check your details.');
      return;
    }
    if (formState.password !== formState.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (tokenValid === false) {
      setError('This reset link is invalid or has expired.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data)
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Unable to reset password right now.');
      }
      // Sign straight in, then ask them to check their details (an out-of-date
      // email is often why they needed a reset link from an admin).
      const signedIn = data.identifier
        ? await signIn('credentials', { identifier: data.identifier, password: parsed.data.password, redirect: false })
        : null;
      if (signedIn?.ok) {
        router.push('/profile?review=1');
        return;
      }
      if (signedIn?.error === ADULTS_ONLY) {
        router.push('/adults-only');
        return;
      }
      setSuccess('Password saved. You can sign in with it now.');
      setFormState((prev) => ({ ...prev, password: '', confirmPassword: '' }));
      router.prefetch('/login');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const linkError = tokenValid === false && formState.token && !error;

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate aria-labelledby={`${uid}-title`}>
      <FormHead id={`${uid}-title`} title="Set a new password" intro="Choose a new password for your account. You’ll be signed in straight after." />
      {!showTokenField && (
        <>
          <input type="hidden" value={formState.token} readOnly />
          <p className={styles.hint}>Reset link applied from your email.</p>
          <TextLink tone="inline" className={styles.textButton} onClick={() => setShowTokenField(true)}>
            Use a different link
          </TextLink>
        </>
      )}
      {showTokenField && (
        <FormField
          id={`${uid}-token`}
          label="Code from the email"
          hint="Paste it here if the link from the email didn’t fill it in."
          type="text"
          value={formState.token}
          onChange={handleChange('token')}
          required
          autoComplete="one-time-code"
        />
      )}
      {showTokenField || linkError ? (
        <p className={styles.hint}>
          No email, or the link has run out?{' '}
          <TextLink tone="inline" href="/forgot-password">
            Ask for a new link
          </TextLink>
        </p>
      ) : null}
      <FormField
        id={`${uid}-password`}
        label="New password"
        hint="Use at least 8 characters."
        type="password"
        value={formState.password}
        onChange={handleChange('password')}
        required
        autoComplete="new-password"
      />
      <FormField
        id={`${uid}-confirm`}
        label="Type it again"
        type="password"
        value={formState.confirmPassword}
        onChange={handleChange('confirmPassword')}
        required
        autoComplete="new-password"
      />
      {isCheckingToken ? (
        <p role="status" className={styles.hint}>
          Checking your reset link…
        </p>
      ) : null}
      {error || linkError ? (
        <p role="alert" className={styles.alert}>
          {error || 'This reset link is invalid or has expired.'}
        </p>
      ) : null}
      {success ? (
        <p role="status" className={styles.success}>
          {success}
        </p>
      ) : null}
      <button type="submit" disabled={isSubmitting} className={`${goldButton} ${styles.submit}`}>
        {isSubmitting ? 'Saving…' : 'Save and sign in'}
      </button>
    </form>
  );
}
