'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { termsChecklist } from '@/lib/consentContent';
import { profileUpdateSchema } from '@/lib/validators';
import ProfilePhotoUploader from './ProfilePhotoUploader';
import ui from './profile/profile.module.css';

// "Your details" editor on the profile page: names, how your name is shown,
// contact details and the private reference photo. Saves through
// PATCH /api/profile, which also re-records the community terms, so the
// member must have agreed to those first (see CommunityTerms).
export default function ProfileForm({ user, onDone }) {
  const router = useRouter();
  const { update: updateSession } = useSession();
  const [formState, setFormState] = useState({
    firstName: user.firstName || '',
    lastName: user.lastName || '',
    preferredName: user.preferredName || '',
    shareFirstName: typeof user.shareFirstName === 'boolean' ? user.shareFirstName : true,
    phoneNumber: user.phoneNumber || '',
    preferredContactMethod: user.preferredContactMethod || '',
    profilePhotoUrl: user.profilePhotoUrl || '',
    profilePhotoOriginalUrl: user.profilePhotoOriginalUrl || ''
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState(null);
  const termsAgreed = termsChecklist.every((term) => user[term.key]);

  const set = (field, value) => {
    setError(null);
    setFormState((prev) => ({ ...prev, [field]: value }));
  };
  const handleChange = (field) => (event) => set(field, event.target.value);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (!termsAgreed) {
      setError('Please agree to the community terms below before saving your details.');
      return;
    }
    if (formState.shareFirstName === false && !formState.preferredName.trim()) {
      setError('Please provide a preferred name if you do not want your first name displayed.');
      return;
    }

    const payload = {
      firstName: formState.firstName.trim(),
      lastName: formState.lastName.trim(),
      preferredName: formState.preferredName.trim() || null,
      shareFirstName: formState.shareFirstName,
      phoneNumber: formState.phoneNumber.trim(),
      preferredContactMethod: formState.preferredContactMethod.trim(),
      profilePhotoUrl: formState.profilePhotoUrl || null,
      profilePhotoOriginalUrl: formState.profilePhotoOriginalUrl || null,
      ...Object.fromEntries(termsChecklist.map((term) => [term.key, Boolean(user[term.key])]))
    };

    const parsed = profileUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.errors[0]?.message || 'Please review your details and try again.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data)
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Unable to update your profile.');
      }
      await updateSession();
      router.refresh();
      onDone?.({ saved: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={ui.form} aria-label="Edit your details">
      <div className={ui.pair}>
        <Field id="pf-first" label="First name" value={formState.firstName} onChange={handleChange('firstName')} required autoComplete="given-name" />
        <Field id="pf-last" label="Last name" value={formState.lastName} onChange={handleChange('lastName')} required autoComplete="family-name" />
      </div>

      <fieldset className={ui.choices}>
        <legend>Share my first name with members</legend>
        <label className={ui.choice}>
          <input type="radio" name="shareFirstName" checked={formState.shareFirstName === true} onChange={() => set('shareFirstName', true)} />
          <span>Yes</span>
        </label>
        <label className={ui.choice}>
          <input type="radio" name="shareFirstName" checked={formState.shareFirstName === false} onChange={() => set('shareFirstName', false)} />
          <span>No</span>
        </label>
      </fieldset>

      {formState.shareFirstName === false ? (
        <Field
          id="pf-preferred"
          label="Preferred name"
          hint="Shown to members instead of your first name."
          value={formState.preferredName}
          onChange={handleChange('preferredName')}
          placeholder="How should we address you?"
          required
        />
      ) : null}

      <Field
        id="pf-phone"
        label="Phone number (optional)"
        type="tel"
        value={formState.phoneNumber}
        onChange={handleChange('phoneNumber')}
        autoComplete="tel"
      />
      <Field
        id="pf-contact"
        label="Preferred contact method (optional)"
        value={formState.preferredContactMethod}
        onChange={handleChange('preferredContactMethod')}
        placeholder="A phone, email or other channel"
      />

      <div className={ui.field}>
        <ProfilePhotoUploader
          value={{
            originalUrl: formState.profilePhotoOriginalUrl,
            croppedUrl: formState.profilePhotoUrl
          }}
          onChange={({ originalUrl, croppedUrl }) => {
            setError(null);
            setFormState((prev) => ({
              ...prev,
              profilePhotoOriginalUrl: originalUrl,
              profilePhotoUrl: croppedUrl
            }));
          }}
        />
      </div>

      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={ui.row} style={{ marginTop: '1.25rem' }}>
        <button type="submit" className={ui.primary} disabled={isSaving}>
          {isSaving ? 'Saving…' : 'Save details'}
        </button>
        <button type="button" className={ui.secondary} onClick={() => onDone?.({ saved: false })} disabled={isSaving}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, hint, ...inputProps }) {
  return (
    <div className={ui.field}>
      <label htmlFor={id} className={ui.label}>
        {label}
      </label>
      <input id={id} className={ui.input} aria-describedby={hint ? `${id}-hint` : undefined} {...inputProps} />
      {hint ? (
        <p id={`${id}-hint`} className={ui.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
