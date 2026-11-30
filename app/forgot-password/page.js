import Link from 'next/link';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { ForgotPasswordForm } from '@/components/AuthForm';
import { getAuthCoverPhoto } from '@/lib/authCover';
import shell from '@/components/AuthShell.module.css';

export const metadata = {
  title: 'Forgot password | Manchester Gents'
};

// The cover photo comes from the database, so render on each request.
export const dynamic = 'force-dynamic';

export default async function ForgotPasswordPage() {
  const photo = await getAuthCoverPhoto();

  return (
    <div className={shell.page}>
      <NavBar />
      <AuthShell
        photo={photo}
        title={
          <>
            Forgot your <br />
            password?
          </>
        }
      >
        <p className={shell.lede}>
          Enter the email or Instagram username on your account and we&rsquo;ll email you a link to set a new
          password.
        </p>
        <ForgotPasswordForm />
        <p className={`${shell.aside} ${shell.asideGap}`}>
          Remembered it?{' '}
          <Link href="/login" className={shell.textLink}>
            Back to log in
          </Link>
        </p>
      </AuthShell>
      <Footer />
    </div>
  );
}
