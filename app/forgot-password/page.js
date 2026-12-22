import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { ForgotPasswordForm } from '@/components/AuthForm';
import { getAuthNight } from '@/lib/authNight';
import shell from '@/components/AuthShell.module.css';
import TextLink from '@/components/ui/TextLink';

export const metadata = {
  title: 'Forgot your password? | Manchester Gents'
};

// The night on the cover comes from the database, so render on each request.
export const dynamic = 'force-dynamic';

export default async function ForgotPasswordPage() {
  const night = await getAuthNight();

  return (
    <div className={shell.page}>
      <AuthShell night={night} page="password">
        <ForgotPasswordForm />
        <p className={shell.alt}>
          <TextLink tone="inline" href="/login">
            Back to sign in
          </TextLink>
        </p>
      </AuthShell>
      <Footer />
    </div>
  );
}
