import { getSession } from '@/lib/session';
import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { LoginForm } from '@/components/AuthForm';
import { getAuthNight } from '@/lib/authNight';
import { redirect } from 'next/navigation';
import { redirectTarget } from '@/lib/safeNext';
import shell from '@/components/AuthShell.module.css';
import TextLink from '@/components/ui/TextLink';

export const metadata = {
  title: 'Sign in | Manchester Gents'
};

const getRedirectTarget = (searchParams) => redirectTarget(searchParams);

export default async function LoginPage(props) {
  const searchParams = await props.searchParams;
  const redirectTo = getRedirectTarget(searchParams);
  const session = await getSession();
  if (session) {
    redirect(redirectTo);
  }

  const redirectQuery = redirectTo && redirectTo !== '/' ? `?redirect=${encodeURIComponent(redirectTo)}` : '';
  const night = await getAuthNight();

  return (
    <div className={shell.page}>
      <AuthShell night={night} page="login">
        <LoginForm
          redirectTo={redirectTo}
          forgotLink={
            <TextLink tone="inline" href={`/forgot-password${redirectQuery}`}>
              Forgot your password?
            </TextLink>
          }
        />
        <p className={shell.alt}>
          New here?{' '}
          <TextLink tone="inline" href={`/register${redirectQuery}`}>
            Join the club
          </TextLink>
        </p>
      </AuthShell>
      <Footer />
    </div>
  );
}
