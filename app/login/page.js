import Link from 'next/link';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { LoginForm } from '@/components/AuthForm';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAuthCoverPhoto } from '@/lib/authCover';
import { redirect } from 'next/navigation';
import shell from '@/components/AuthShell.module.css';

export const metadata = {
  title: 'Log in | Manchester Gents'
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
  const photo = await getAuthCoverPhoto();

  return (
    <div className={shell.page}>
      <NavBar />
      <AuthShell
        photo={photo}
        title={
          <>
            Welcome <br />
            back
          </>
        }
      >
        <p className={shell.lede}>Sign in with your email or Instagram username.</p>
        <LoginForm redirectTo={redirectTo} />
        <p className={shell.aside}>
          <Link href={`/forgot-password${redirectQuery}`} className={shell.textLink}>
            Forgot your password?
          </Link>
        </p>
        <p className={`${shell.aside} ${shell.asideGap}`}>
          New here?{' '}
          <Link href={`/register${redirectQuery}`} className={shell.textLink}>
            Join the club
          </Link>
        </p>
      </AuthShell>
      <Footer />
    </div>
  );
}
