'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import {
  passwordResetRequestSchema,
  passwordResetSchema,
  registerSchema as registerValidation
} from '@/lib/validators';
import { photographyNotice, termsChecklist } from '@/lib/consentContent';
import ProfilePhotoUploader from './ProfilePhotoUploader';
import styles from './AuthForm.module.css';

const loginSchema = z.object({
  identifier: z.string().min(2),
  password: z.string().min(6)
});

const RATE_LIMITED = 'Too many attempts. Please wait a minute and try again.';

function resetAdminMode() {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem('adminMode', 'false');
  }
}

// Moves focus once the element is on screen (after a step change or a failed check).
function useFocusRequest() {
  const [request, setRequest] = useState(null);
  useEffect(() => {
    if (!request) return;
    document.getElementById(request.id)?.focus();
  }, [request]);
  return (id) => setRequest({ id, at: Date.now() });
}

function FormField({ id, label, hint, error, prefix, ...inputProps }) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ');
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={`${styles.inputWrap} ${prefix ? styles.hasPrefix : ''}`}>
        {prefix ? (
          <span className={styles.prefix} aria-hidden="true">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...inputProps}
        />
      </div>
      {hint ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className={styles.fieldError}>
          {error}
        </p>
      ) : null}
    </div>
  );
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
      'preferredContactMethod',
      'phoneNumber',
      'email',
      'password'
    ]
  },
  { title: 'Photos', fields: ['profilePhotoUrl', 'profilePhotoOriginalUrl', 'avatarChoice', 'avatarPhotoUrl'] },
  { title: 'Community terms', fields: termsChecklist.map((term) => term.key) },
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
  Object.fromEntries(termsChecklist.map((term) => [term.key, true])),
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
    preferredName: formState.preferredName.trim() || null,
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
    photoNoticeAgreed: formState.photoNoticeAgreed
  };
}

// Plainer wording for zod's built-in messages; the rules are unchanged.
function friendlyIssue(issue) {
  const field = issue.path[0];
  if (field === 'email' && issue.code !== 'custom') return 'Enter a valid email address.';
  if (field === 'password' && issue.code === 'too_small') return 'Use at least 6 characters.';
  if (field === 'instagramHandle' && issue.code === 'too_small') return 'Instagram username needs at least 2 characters.';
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
    for (const issue of parsed.error.errors) {
      const field = issue.path[0];
      if (STEP_OF_FIELD[field] === undefined || STEP_OF_FIELD[field] > throughStep) continue;
      if (!errors[field]) errors[field] = friendlyIssue(issue);
    }
  }

  // The form has always asked for a public photo choice (the schema allows none).
  if (throughStep >= 1 && !formState.avatarChoice) {
    errors.avatarChoice = 'Choose a profile photo, or pick “Not now”.';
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
    focus(headingId);
  };

  // Where to put the focus for a field with a problem.
  const focusTargetFor = (field) => {
    if (field === 'profilePhotoOriginalUrl') return fieldId('profilePhotoUrl');
    if (field === 'shareFirstName') return fieldId('shareFirstName');
    if (field === 'hasInstagram') return fieldId('instagramHandle');
    return fieldId(field);
  };

  const showErrors = (errors, targetStep) => {
    setFieldErrors(errors);
    const first = STEPS[targetStep].fields.find((field) => errors[field]);
    if (targetStep !== step) setStep(targetStep);
    if (first) focus(focusTargetFor(first));
  };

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
      showErrors({ instagramHandle: 'That Instagram username already has an account. Log in instead, or check the spelling.' }, 0);
      return;
    }
    if (status === 409 && /email/i.test(message || '')) {
      showErrors({ email: 'That email already has an account. Log in instead, or use a different email.' }, 0);
      return;
    }
    if (status === 400 && /photo/i.test(message || '')) {
      showErrors({ profilePhotoUrl: message }, 1);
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
        body: JSON.stringify(data)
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
      router.push(redirectTo || '/');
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
  const termsMissing = termsChecklist.some((term) => fieldErrors[term.key]);
  const photoError = errorFor('profilePhotoUrl') || errorFor('profilePhotoOriginalUrl');
  const upcoming = STEPS.slice(step + 1).map((s, index) => `${step + 2 + index} ${s.title}`);

  const loginLine = (
    <>
      Already a member?{' '}
      <Link href={loginHref} className={styles.textLink}>
        Log in
      </Link>
    </>
  );

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate aria-labelledby={headingId}>
      <div className={styles.stepHead}>
        <h2 id={headingId} className={styles.stepTitle} tabIndex={-1}>
          Step {step + 1} of {STEPS.length} · <span className={styles.stepName}>{STEPS[step].title}</span>
        </h2>
        <div
          className={styles.progress}
          role="progressbar"
          aria-label="Sign-up progress"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={step + 1}
          aria-valuetext={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step].title}`}
        >
          {STEPS.map((s, index) => (
            <span key={s.title} className={index <= step ? styles.done : undefined} />
          ))}
        </div>
      </div>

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

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Can other members see your first name?</legend>
          <div className={styles.choices}>
            <label className={styles.choice}>
              <input
                id={fieldId('shareFirstName')}
                type="radio"
                name={`${uid}-share-first-name`}
                checked={formState.shareFirstName === true}
                onChange={() => update('shareFirstName', true)}
              />
              Yes, show my first name
            </label>
            <label className={styles.choice}>
              <input
                type="radio"
                name={`${uid}-share-first-name`}
                checked={formState.shareFirstName === false}
                onChange={() => update('shareFirstName', false)}
              />
              No, use a preferred name
            </label>
          </div>
        </fieldset>

        <FormField
          id={fieldId('preferredName')}
          label={formState.shareFirstName ? 'Preferred name (optional)' : 'Preferred name'}
          type="text"
          autoComplete="nickname"
          placeholder="How should we address you?"
          hint={formState.shareFirstName ? null : 'Members see this instead of your first name.'}
          value={formState.preferredName}
          onChange={handleChange('preferredName')}
          error={errorFor('preferredName')}
          required={!formState.shareFirstName}
        />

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
        ) : (
          <FormField
            id={fieldId('preferredContactMethod')}
            label="Preferred contact method"
            type="text"
            placeholder="A phone number, email or other way to reach you"
            value={formState.preferredContactMethod}
            onChange={handleChange('preferredContactMethod')}
            error={errorFor('preferredContactMethod')}
            required
          />
        )}
        <button
          type="button"
          className={styles.textButton}
          onClick={() => {
            setFormState((prev) => ({ ...prev, hasInstagram: !prev.hasInstagram }));
            clearErrors('instagramHandle', 'preferredContactMethod', 'hasInstagram');
          }}
        >
          {formState.hasInstagram ? 'I don’t have Instagram' : 'I do have Instagram'}
        </button>

        <FormField
          id={fieldId('phoneNumber')}
          label="Phone number (optional)"
          type="tel"
          autoComplete="tel"
          placeholder="Include your country code if outside the UK"
          value={formState.phoneNumber}
          onChange={handleChange('phoneNumber')}
          error={errorFor('phoneNumber')}
        />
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
          id={fieldId('password')}
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 6 characters"
          value={formState.password}
          onChange={handleChange('password')}
          error={errorFor('password')}
          required
        />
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

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>Your public photo</legend>
          <p className={styles.copy}>
            Members see it on your profile and next to your messages. Your reference photo stays private unless you
            choose to use it here. You can change it any time.
          </p>
          <div className={`${styles.choices} ${styles.choicesColumn}`}>
            {[
              ['reference', 'Use my reference photo'],
              ['upload', 'Upload a different photo'],
              ['none', 'Not now']
            ].map(([value, label], index) => (
              <label key={value} className={styles.choice}>
                <input
                  id={index === 0 ? fieldId('avatarChoice') : undefined}
                  type="radio"
                  name={`${uid}-avatar-choice`}
                  value={value}
                  checked={formState.avatarChoice === value}
                  aria-describedby={errorFor('avatarChoice') ? `${fieldId('avatarChoice')}-error` : undefined}
                  onChange={() => {
                    update('avatarChoice', value);
                    clearErrors('avatarPhotoUrl');
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          {errorFor('avatarChoice') ? (
            <p id={`${fieldId('avatarChoice')}-error`} className={styles.fieldError}>
              {errorFor('avatarChoice')}
            </p>
          ) : null}
        </fieldset>

        {formState.avatarChoice === 'upload' ? (
          <div
            id={fieldId('avatarPhotoUrl')}
            className={styles.photoBox}
            tabIndex={-1}
            aria-describedby={errorFor('avatarPhotoUrl') ? `${fieldId('avatarPhotoUrl')}-error` : undefined}
          >
            <ProfilePhotoUploader
              required
              label="Profile photo"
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
          Manchester Gents is a curated community. Please read each commitment and tap to agree.
        </p>
        <div className={styles.terms}>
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
                <span className={styles.termTitle}>{term.title}</span>
                <span className={styles.termText}>{term.description}</span>
                <span className={styles.termState}>{agreed ? 'Agreed' : 'Tap to agree'}</span>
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
          <span className={styles.termTitle}>Photography notice</span>
          <span className={styles.termText}>I have read and accept the photography notice above.</span>
          <span className={styles.termState}>{formState.photoNoticeAgreed ? 'Agreed' : 'Tap to agree'}</span>
        </button>
        <p className={styles.note}>You can review or update your consents at any time on your member profile.</p>
      </div>

      {/* What needs fixing on this step, announced to screen readers. */}
      {formError || hasFieldErrors ? (
        <p role="alert" className={styles.alert}>
          {formError ||
            (termsMissing
              ? 'Please agree to every term to continue.'
              : fieldErrors.photoNoticeAgreed || 'Please check the highlighted fields.')}
        </p>
      ) : null}

      <div className={styles.actions}>
        {step > 0 ? (
          <button type="button" className={styles.secondary} onClick={handleBack} disabled={isSubmitting}>
            Back
          </button>
        ) : null}
        <button type="submit" className={styles.primary} disabled={isSubmitting}>
          {step < LAST_STEP ? 'Continue' : isSubmitting ? 'Creating account…' : 'Create account'}
        </button>
        {step === 0 ? <span className={styles.actionsAside}>{loginLine}</span> : null}
      </div>

      {upcoming.length ? <p className={styles.note}>Next: {upcoming.join(' · ')}</p> : null}
      {step > 0 ? <p className={styles.after}>{loginLine}</p> : null}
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
    case 'Account not found.':
      return 'We couldn’t find an account with that email or Instagram username.';
    case 'Incorrect password.':
      return 'That password isn’t right. Try again, or reset it below.';
    case 'Missing credentials.':
      return 'Please enter your email or Instagram username and your password.';
    case 'CredentialsSignin':
      return 'Those details didn’t match an account. Please check them and try again.';
    default:
      return error;
  }
}

export function LoginForm({ redirectTo = '/' }) {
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
      if (!result || result.error) {
        setError(loginErrorMessage(result?.error));
        return;
      }
      resetAdminMode();
      router.push(redirectTo || '/');
      router.refresh();
    } catch (err) {
      setError('We couldn’t sign you in right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate>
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
      <button type="submit" disabled={isSubmitting} className={`${styles.primary} ${styles.block}`}>
        {isSubmitting ? 'Logging in…' : 'Log in'}
      </button>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Forgotten and reset password                                       */
/* ------------------------------------------------------------------ */

export function ForgotPasswordForm() {
  const uid = useId();
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const parsed = passwordResetRequestSchema.safeParse({ identifier });
    if (!parsed.success) {
      setError(parsed.error.errors?.[0]?.message || 'Please enter your email or Instagram username.');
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
      setSuccess("If your account exists, we'll email you a reset link shortly.");
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate>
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
      {success ? (
        <p role="status" className={styles.success}>
          {success}
        </p>
      ) : null}
      <button type="submit" disabled={isSubmitting} className={`${styles.primary} ${styles.block}`}>
        {isSubmitting ? 'Sending link…' : 'Send reset link'}
      </button>
    </form>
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
      setError(parsed.error.errors?.[0]?.message || 'Please double-check your details.');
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
      setSuccess('Password updated. You can now log in.');
      setFormState((prev) => ({ ...prev, password: '', confirmPassword: '' }));
      router.prefetch('/login');
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const linkError = tokenValid === false && formState.token && !error;

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate>
      {!showTokenField && (
        <>
          <input type="hidden" value={formState.token} readOnly />
          <p className={styles.hint}>Reset link applied from your email.</p>
          <button type="button" className={styles.textButton} onClick={() => setShowTokenField(true)}>
            Use a different link
          </button>
        </>
      )}
      {showTokenField && (
        <FormField
          id={`${uid}-token`}
          label="Reset token"
          type="text"
          value={formState.token}
          onChange={handleChange('token')}
          required
          autoComplete="one-time-code"
        />
      )}
      <FormField
        id={`${uid}-password`}
        label="New password"
        type="password"
        placeholder="At least 6 characters"
        value={formState.password}
        onChange={handleChange('password')}
        required
        autoComplete="new-password"
      />
      <FormField
        id={`${uid}-confirm`}
        label="Confirm new password"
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
      <button type="submit" disabled={isSubmitting} className={`${styles.primary} ${styles.block}`}>
        {isSubmitting ? 'Updating…' : 'Update password'}
      </button>
    </form>
  );
}
