import { getSession } from '@/lib/session';
import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { RegisterForm } from '@/components/AuthForm';
import { getAuthNight } from '@/lib/authNight';
import { redirect } from 'next/navigation';
import { redirectTarget } from '@/lib/safeNext';
import shell from '@/components/AuthShell.module.css';

export const metadata = {
  title: 'Join Manchester Gents'
};

const getRedirectTarget = (searchParams) => redirectTarget(searchParams);

export default async function RegisterPage(props) {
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
      <AuthShell night={night} page="register">
        <RegisterForm redirectTo={redirectTo} loginHref={`/login${redirectQuery}`} />
      </AuthShell>
      <Footer />
    </div>
  );
}
