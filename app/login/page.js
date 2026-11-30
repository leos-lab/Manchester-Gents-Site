import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { LoginForm } from '@/components/AuthForm';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAuthNight } from '@/lib/authNight';
import { redirect } from 'next/navigation';
import shell from '@/components/AuthShell.module.css';
import TextLink from '@/components/ui/TextLink';

export const metadata = {
  title: 'Sign in | Manchester Gents'
};

function getRedirectTarget(searchParams) {
  const candidate =
    (typeof searchParams?.redirect === 'string' && searchParams.redirect) ||
    (typeof searchParams?.from === 'string' && searchParams.from) ||
    (typeof searchParams?.callbackUrl === 'string' && searchParams.callbackUrl) ||
    '/';
  if (!candidate.startsWith('/')) {
    return '/';
  }
  return candidate;
}

export default async function LoginPage(props) {
  const searchParams = await props.searchParams;
  const redirectTo = getRedirectTarget(searchParams);
  const session = await getServerSession(authOptions);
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
