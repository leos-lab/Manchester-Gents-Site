import Link from 'next/link';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import { ResetPasswordForm } from '@/components/AuthForm';
import { getAuthCoverPhoto } from '@/lib/authCover';
import shell from '@/components/AuthShell.module.css';

export const metadata = {
  title: 'Reset password | Manchester Gents'
};

export default async function ResetPasswordPage(props) {
  const searchParams = await props.searchParams;
  const token = typeof searchParams?.token === 'string' ? searchParams.token : '';
  const photo = await getAuthCoverPhoto();

  return (
    <div className={shell.page}>
      <NavBar />
      <AuthShell
        photo={photo}
        title={
          <>
            Choose a new <br />
            password
          </>
        }
      >
        <p className={shell.lede}>
          Set a new password to get back into your account. If the reset token from your email isn&rsquo;t filled
          in, paste it below.
        </p>
        <ResetPasswordForm token={token} />
        <p className={`${shell.aside} ${shell.asideGap}`}>
          Already sorted?{' '}
          <Link href="/login" className={shell.textLink}>
            Back to log in
          </Link>
        </p>
      </AuthShell>
      <Footer />
    </div>
  );
}
