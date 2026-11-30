import Link from 'next/link';
import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { ResetPasswordForm } from '@/components/AuthForm';
import { getAuthNight } from '@/lib/authNight';
import shell from '@/components/AuthShell.module.css';

export const metadata = {
  title: 'Set a new password | Manchester Gents'
};

export default async function ResetPasswordPage(props) {
  const searchParams = await props.searchParams;
  const token = typeof searchParams?.token === 'string' ? searchParams.token : '';
  const night = await getAuthNight();

  return (
    <div className={shell.page}>
      <AuthShell night={night} page="password">
        <ResetPasswordForm token={token} />
        <p className={shell.alt}>
          Already sorted?{' '}
          <Link href="/login" className={shell.textLink}>
            Back to sign in
          </Link>
        </p>
      </AuthShell>
      <Footer />
    </div>
  );
}
