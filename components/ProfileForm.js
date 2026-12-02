'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';

import Field from '@/components/ui/Field';
import FormMessage from '@/components/ui/FormMessage';
import { termsChecklist } from '@/lib/consentContent';
import { profileUpdateSchema } from '@/lib/validators';
import ProfilePhotoUploader from './ProfilePhotoUploader';
import ui from './profile/profile.module.css';
import { buttonClass } from '@/components/ui/Button';
import { friendlyError } from '@/lib/friendlyError';

// Groups of fields a "Change" link opens on its own.
const GROUPS = ['name', 'phone', 'contact', 'photo'];

// The private details editor on the profile page: names, contact details and
// the private reference photo. How your name shows to members is its own
// setting (NameShownRow in components/profile/ProfileDetails.js). `only` opens one
// group in place ('name', 'phone', 'contact' or 'photo'); without it, all of
// them. Either way it saves every detail through PATCH /api/profile, which
// also re-records the community terms, so the member must have agreed to
// those first (see CommunityTerms).
export default function ProfileForm({ user, onDone, only }) {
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
  const shows = (group) => !GROUPS.includes(only) || only === group;

  const set = (field, value) => {
    setError(null);
    setFormState((prev) => ({ ...prev, [field]: value }));
  };
  const handleChange = (field) => (event) => set(field, event.target.value);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);

    if (!termsAgreed) {
      setError('Please agree to the community guidelines below before saving your details.');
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
      setError(friendlyError(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={ui.form} aria-label="Change your details">
      {shows('name') ? (
        <>
          <div className={ui.pair}>
            <Field id="pf-first" label="First name" value={formState.firstName} onChange={handleChange('firstName')} required autoComplete="given-name" />
            <Field id="pf-last" label="Last name" value={formState.lastName} onChange={handleChange('lastName')} required autoComplete="family-name" />
          </div>
        </>
      ) : null}

      {shows('phone') ? (
        <Field
          id="pf-phone"
          label={only === 'phone' ? 'Number' : 'Phone (optional)'}
          hint={only === 'phone' ? 'Optional. Only the organisers see it.' : undefined}
          type="tel"
          value={formState.phoneNumber}
          onChange={handleChange('phoneNumber')}
          autoComplete="tel"
        />
      ) : null}

      {shows('contact') ? (
        <Field
          id="pf-contact"
          label={only === 'contact' ? 'How to reach you' : 'Other way to reach you (optional)'}
          hint={only === 'contact' ? 'Optional. For example WhatsApp.' : 'For example WhatsApp.'}
          value={formState.preferredContactMethod}
          onChange={handleChange('preferredContactMethod')}
          placeholder="WhatsApp, a call or a text"
        />
      ) : null}

      {shows('photo') ? (
        <div className={ui.uploader}>
          <ProfilePhotoUploader
            label="Reference photo"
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
      ) : null}

      <FormMessage tone="error">{error}</FormMessage>
      <div className={ui.buttons}>
        <button type="submit" className={buttonClass({ size: 'sm' })} disabled={isSaving}>
          {isSaving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={() => onDone?.({ saved: false })} disabled={isSaving}>
          Cancel
        </button>
      </div>
    </form>
  );
}
