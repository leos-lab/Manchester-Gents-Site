'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toLondonInputs, fromLondonInputs } from '@/lib/adminTime';
import Field from '@/components/ui/Field';
import Switch from '@/components/ui/Switch';
import SettingRow from '@/components/ui/SettingRow';
import Button from '@/components/ui/Button';
import DangerZone from '@/components/ui/DangerZone';
import PageHeader from '@/components/ui/PageHeader';
import SectionHeading from '@/components/ui/SectionHeading';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import CoverPicker, { untilCoverWords } from './CoverPicker';
import MomentsPreview from './MomentsPreview';
import { call } from './request';
import a from './admin.module.css';
import styles from './NightEditor.module.css';
import { friendlyError } from '@/lib/friendlyError';

const COLOURS = [
  ['backgroundColor', 'Background', '#1c2837'],
  ['primaryColor', 'Main colour', '#ffd460'],
  ['accentColor', 'Accent', '#ffc62d'],
  ['secondaryColor', 'Second colour', '#3e587b'],
  ['textColor', 'Text', '#f7f4ed']
];

// Fields that can be wrong, in the order they appear, with their element ids.
const FIELD_IDS = [
  ['title', 'night-title'],
  ['date', 'night-date'],
  ['start', 'night-start'],
  ['capacity', 'night-capacity'],
  ['galleryUrl', 'night-gallery'],
  ['slug', 'night-slug']
];

const slugify = (text) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

function initialForm(event) {
  const start = toLondonInputs(event?.startTime);
  const end = toLondonInputs(event?.endTime);
  const deadline = toLondonInputs(event?.signupDeadline);
  const colours = Object.fromEntries(COLOURS.map(([key, , fallback]) => [key, event?.[key] || fallback]));
  return {
    title: event?.title || '',
    subtitle: event?.subtitle || '',
    date: start.date,
    start: start.time || '19:00',
    end: end.time,
    location: event?.location || '',
    description: event?.description || '',
    capacity: event?.capacity ? String(event.capacity) : '',
    deadlineDate: deadline.date,
    deadlineTime: deadline.time || (deadline.date ? '18:00' : ''),
    published: event ? Boolean(event.published) : false,
    chatEnabled: event ? event.chatEnabled !== false : true,
    slug: event?.slug || '',
    galleryUrl: event?.galleryUrl || '',
    ...colours
  };
}

// Event.coverFocus { x, y, mobile?: { x, y } } (as lib/covers.js reads it;
// that module loads the database, so it stays out of client code).
function point(value) {
  const x = Number(value?.x);
  const y = Number(value?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)) } : null;
}

function parseCoverFocus(raw) {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  return { focus: point(value) || { x: 50, y: 50 }, mobileFocus: point(value?.mobile) };
}

function initialCover(event) {
  if (!event?.coverImageUrl) return null;
  const { focus, mobileFocus } = parseCoverFocus(event.coverFocus);
  return { url: event.coverImageUrl, focus, mobile: mobileFocus, label: null };
}

// The night editor: plain fields on the left, the cover on the right, and the
// home page at its four moments underneath. Used for a new night
// (/admin/create-event) and a night's Details tab.
// event: the night (dates as ISO strings) or null; going: how many are going.
export default function NightEditor({ event = null, going = 0, apiBase, siteSlug }) {
  const router = useRouter();
  const [form, setForm] = useState(() => initialForm(event));
  const [cover, setCover] = useState(() => initialCover(event));
  const [saved, setSaved] = useState(() => ({ form: initialForm(event), cover: initialCover(event) }));
  const [slugTouched, setSlugTouched] = useState(Boolean(event));
  const [venueCover, setVenueCover] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [errors, setErrors] = useState({});
  const [moreOpen, setMoreOpen] = useState(!event);
  const [dialog, confirm] = useConfirm();
  const leaving = useRef(false);

  const set = (key) => (e) => {
    const value = e?.target ? e.target.value : e;
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === 'title' && !slugTouched) {
        const year = (next.date || '').slice(0, 4);
        next.slug = slugify(`${value}${year ? ` ${year}` : ''}`);
      }
      if (key === 'date' && !slugTouched) {
        next.slug = slugify(`${next.title}${value ? ` ${value.slice(0, 4)}` : ''}`);
      }
      return next;
    });
    setStatus(null);
    setErrors((errs) => (errs[key] ? { ...errs, [key]: null } : errs));
  };

  const datePassed = useMemo(() => {
    if (!form.date || form.date === saved.form.date) return false;
    const iso = fromLondonInputs(form.date, form.start || '19:00');
    return Boolean(iso) && new Date(iso) < new Date();
  }, [form.date, form.start, saved.form.date]);
  const startIso = useMemo(() => (form.date ? fromLondonInputs(form.date, form.start || '19:00') : null), [form.date, form.start]);
  const coverChanged = JSON.stringify(cover && { u: cover.url, f: cover.focus, m: cover.mobile }) !== JSON.stringify(saved.cover && { u: saved.cover.url, f: saved.cover.focus, m: saved.cover.mobile });
  const dirty = JSON.stringify(form) !== JSON.stringify(saved.form) || coverChanged;

  // Unsaved changes: ask before following a link away (the tabs, All nights,
  // the sidebar) and let the browser ask before a reload or closing the tab.
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e) => {
      if (leaving.current || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const here = window.location;
      if (url.pathname === here.pathname && url.search === here.search) return;
      e.preventDefault();
      e.stopPropagation();
      confirm({
        title: 'Leave without saving?',
        body: `Your changes to ${form.title.trim() || 'this night'} haven’t been saved.`,
        action: 'Leave without saving',
        cancel: 'Keep editing',
        danger: true
      }).then((ok) => {
        if (!ok) return;
        leaving.current = true;
        router.push(`${url.pathname}${url.search}${url.hash}`, { scroll: url.pathname !== here.pathname });
      });
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('click', onClick, true);
    };
  }, [dirty, confirm, router, form.title]);

  // What the home page shows if there's no cover of its own.
  const previewCover = cover?.url
    ? { url: cover.url, focus: cover.focus, mobileFocus: cover.mobile }
    : venueCover?.coverImageUrl
      ? { url: venueCover.coverImageUrl, focus: { x: 50, y: 50 }, mobileFocus: null }
      : null;

  const lead = (() => {
    const state = !event ? 'A new night.' : event.published ? (going ? `Published, and ${event.capacity ? `${going} of ${event.capacity}` : going} ${going === 1 && !event.capacity ? 'is' : 'are'} going.` : 'Published. No one has said they’re coming yet.') : 'A draft, so only admins can see it.';
    const past = Boolean(startIso) && new Date(startIso) < new Date();
    const coverLine = cover?.url ? '' : ` It doesn’t have a cover yet. ${untilCoverWords({ venueTitle: venueCover?.title || null, past })}`;
    return `${state}${coverLine}`;
  })();

  // Every problem at once, keyed by field, in the order the form shows them.
  function check() {
    const errs = {};
    if (form.title.trim().length < 3) errs.title = 'Give the night a name of at least three letters.';
    if (!form.date) errs.date = 'Choose the date.';
    else if (!startIso) errs.start = 'Choose the start time.';
    const capacity = form.capacity.trim() ? Number(form.capacity) : null;
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) errs.capacity = 'A whole number, or empty for no limit.';
    if (form.galleryUrl.trim() && !/^https?:\/\//.test(form.galleryUrl.trim())) errs.galleryUrl = 'The link should start with https://.';
    if (slugify(form.slug).length < 3) errs.slug = 'The web address needs at least three letters or numbers.';
    return errs;
  }

  function payload() {
    const slug = slugify(form.slug);
    let endIso = '';
    if (form.end) {
      endIso = fromLondonInputs(form.date, form.end);
      if (endIso && new Date(endIso) <= new Date(startIso)) endIso = new Date(new Date(endIso).getTime() + 86_400_000).toISOString();
    }
    const deadline = form.deadlineDate ? fromLondonInputs(form.deadlineDate, form.deadlineTime || '18:00') : '';
    const capacity = form.capacity.trim() ? Number(form.capacity) : null;
    const body = {
      title: form.title.trim(),
      slug,
      subtitle: form.subtitle.trim(),
      description: form.description.trim(),
      location: form.location.trim(),
      startTime: startIso,
      endTime: endIso || '',
      signupDeadline: deadline || '',
      galleryUrl: form.galleryUrl.trim(),
      published: form.published,
      chatEnabled: form.chatEnabled,
      ...Object.fromEntries(COLOURS.map(([key]) => [key, form[key]]))
    };
    // A new night has no limit unless one is set; an existing one can be cleared.
    if (capacity !== null || event) body.capacity = capacity;
    return body;
  }

  async function saveCover(eventId) {
    if (!coverChanged) return;
    await call(`/api/events/${eventId}/cover`, {
      method: 'PATCH',
      body: cover?.url
        ? { coverImageUrl: cover.url, coverFocus: { ...cover.focus, mobile: cover.mobile || null } }
        : { coverImageUrl: null }
    });
  }

  async function save() {
    setStatus(null);
    const errs = check();
    setErrors(errs);
    const first = FIELD_IDS.find(([key]) => errs[key]);
    if (first) {
      if (first[0] === 'slug' || first[0] === 'galleryUrl') setMoreOpen(true);
      requestAnimationFrame(() => document.getElementById(first[1])?.focus());
      return;
    }
    const body = payload();
    setBusy(true);
    try {
      if (event) {
        await call(`/api/events/${event.id}`, { method: 'PUT', body });
        await saveCover(event.id);
        setSaved({ form: { ...form, slug: body.slug }, cover });
        setForm((f) => ({ ...f, slug: body.slug }));
        setStatus({ ok: 'Saved.' });
        if (body.slug !== event.slug) router.replace(`/events/${body.slug}/admin?tab=details`);
        else router.refresh();
      } else {
        const { event: created } = await call('/api/events', { method: 'POST', body });
        await saveCover(created.id);
        router.push(`/events/${created.slug}/admin?tab=details&created=1`);
      }
    } catch (e) {
      setStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      title: `Delete ${event.title}?`,
      body: `Its guest list${going ? ` (${going} going)` : ''} and its chat go with it. Photos in its gallery stay on the photo server. This can’t be undone.`,
      action: `Delete ${event.title}`,
      danger: true
    });
    if (!ok) return;
    setBusy(true);
    try {
      await call(`/api/events/${event.id}`, { method: 'DELETE' });
      router.push('/admin/events');
    } catch (e) {
      setStatus({ error: friendlyError(e) });
      setBusy(false);
    }
  }

  const buttons = (
    <>
      {event ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={!dirty || busy}
          onClick={() => {
            setForm(saved.form);
            setCover(saved.cover);
            setStatus(null);
            setErrors({});
          }}
        >
          Discard changes
        </Button>
      ) : null}
      <Button size="sm" disabled={busy || (event && !dirty)} onClick={save}>
        {busy ? 'Saving…' : event ? 'Save changes' : form.published ? 'Publish the night' : 'Save as a draft'}
      </Button>
    </>
  );

  return (
    <div className={styles.editor}>
      {event ? (
        <div className={styles.head}>
          <p className={styles.lead}>{lead}</p>
          <div className={styles.buttons}>{buttons}</div>
        </div>
      ) : (
        <PageHeader title={form.title.trim() || 'Plan a night'} back={{ href: '/admin/events', label: 'All nights' }} lead={lead} actions={buttons} />
      )}
      {status && !dirty ? (
        <p className={status.error ? a.error : a.status} role="status">
          {status.error || status.ok}
        </p>
      ) : null}

      <div className={styles.ed}>
        <div className={styles.form}>
          <SectionHeading size="small">The night</SectionHeading>
          <Field id="night-title" label="Name" hint="For example, Burns Night." value={form.title} onChange={set('title')} error={errors.title} required />
          <Field
            label="A line under the name"
            hint="For example, haggis, whisky and a ceilidh band."
            value={form.subtitle}
            onChange={set('subtitle')}
          />
          <div className={a.row3}>
            <Field id="night-date" label="Date" type="date" value={form.date} onChange={set('date')} error={errors.date} required />
            <Field id="night-start" label="Starts" type="time" value={form.start} onChange={set('start')} error={errors.start} required />
            <Field label="Ends" type="time" value={form.end} onChange={set('end')} />
          </div>
          {datePassed ? <p className={styles.warn}>That date has passed. Save it anyway if you’re adding a night that’s already happened.</p> : null}
          <Field
            label="Venue"
            hint="The venue’s name, then a comma and the address, for example The Lodge, 3 Hardman Square. The home page’s sentence uses the name."
            value={form.location}
            onChange={set('location')}
          />
          <Field as="textarea" label="What’s the night like?" value={form.description} onChange={set('description')} rows={5} />

          <SectionHeading size="small">Places</SectionHeading>
          <div className={a.row3}>
            <Field
              id="night-capacity"
              label="How many can come"
              inputMode="numeric"
              value={form.capacity}
              onChange={set('capacity')}
              placeholder="No limit"
              error={errors.capacity}
            />
            <Field label="Sign-ups close" type="date" value={form.deadlineDate} onChange={set('deadlineDate')} />
            <Field label="At" type="time" value={form.deadlineTime} onChange={set('deadlineTime')} disabled={!form.deadlineDate} />
          </div>
          <p className={a.hint}>
            When it’s full, new sign-ups join the waiting list. Leave the close date empty to keep sign-ups open until the night.
          </p>

          <SectionHeading size="small">Who can see it</SectionHeading>
          <SettingRow title="Published" control={<Switch checked={form.published} onChange={set('published')} label="Published" />}>
            Members can see it and sign up. Turn off to hide it again as a draft.
          </SettingRow>
          <SettingRow title="Chat for the night" control={<Switch checked={form.chatEnabled} onChange={set('chatEnabled')} label="Chat for the night" />}>
            Everyone going can talk before the night.
          </SettingRow>

          <details className={styles.more} open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
            <summary>More options</summary>
            <Field
              id="night-slug"
              error={errors.slug}
              label="Web address"
              hint={`manchestergents.com/events/${slugify(form.slug) || '…'}${event && form.slug !== saved.form.slug ? '. Links already shared to the old address will stop working.' : ''}`}
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set('slug')(e.target.value.toLowerCase().replace(/\s+/g, '-'));
              }}
            />
            <Field
              id="night-gallery"
              label="Link to an outside gallery, if there is one"
              type="url"
              value={form.galleryUrl}
              onChange={set('galleryUrl')}
              placeholder="Optional"
              error={errors.galleryUrl}
            />
            <div className={styles.colours}>
              <span id="colours-label">Colours for the night’s page</span>
              <div className={styles.sws} role="group" aria-labelledby="colours-label">
                {COLOURS.map(([key, label]) => (
                  <label key={key} className={styles.swatch} title={label}>
                    <input type="color" value={form[key]} onChange={set(key)} aria-label={label} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </details>

          {event ? (
            <DangerZone
              title="Delete this night"
              action={
                <Button variant="danger" size="sm" onClick={remove} disabled={busy}>
                  Delete {event.title}
                </Button>
              }
            >
              Removes the night, its guest list and its chat for everyone. This can’t be undone.
            </DangerZone>
          ) : null}
        </div>

        <CoverPicker
          eventId={event?.id || null}
          title={form.title}
          location={form.location}
          startTime={startIso}
          cover={cover}
          onChange={(next) => {
            setCover(next);
            setStatus(null);
          }}
          onVenueCover={setVenueCover}
          apiBase={apiBase}
          siteSlug={siteSlug}
        />
      </div>

      <MomentsPreview night={{ title: form.title, location: form.location, startTime: startIso }} cover={previewCover} seed={event?.id || form.slug} />
      {dirty ? (
        <div className={styles.saveBar} role="region" aria-label="Unsaved changes">
          <p className={status?.error ? a.error : styles.saveText} role="status">
            {status?.error || (Object.values(errors).some(Boolean) ? 'Some details need a look. They’re marked above.' : 'You have changes that aren’t saved yet.')}
          </p>
          <div className={styles.buttons}>{buttons}</div>
        </div>
      ) : null}
      {dialog}
    </div>
  );
}
