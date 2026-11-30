import Link from "next/link";
import { redirect } from "next/navigation";
import { NavWordmark } from "@/components/NavBar";
import { Cover, NightActions, NightSentence } from "@/components/night";
import LinkButton from "@/components/ui/LinkButton";
import Note from "@/components/ui/Note";
import { getComingSoonConfig } from "@/lib/comingSoonConfig";
import { daysUntil, numberWords } from "@/lib/tonight";
import styles from "./page.module.css";

export const metadata = {
  title: "Coming soon | Manchester Gents",
  description:
    "The new Manchester Gents site is nearly ready. Watch Instagram for the announcement.",
};

// The countdown, from the date the gate switches off.
function countdown(disableAt, now) {
  const days = disableAt ? daysUntil({ startTime: disableAt }, now) : null;
  if (days === null || days < 0) return "The new site is nearly ready.";
  if (days === 0) return "The new site opens today.";
  if (days === 1) return "The new site opens tomorrow.";
  const words = numberWords(days);
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} days until the new site opens.`;
}

export default async function ComingSoonPage(props) {
  const searchParams = await props.searchParams;
  const showAdminAccess = searchParams?.admin !== undefined;
  const config = await getComingSoonConfig();

  const disableAtMs = config?.disableAt ? new Date(config.disableAt).getTime() : null;
  const hasExpired = disableAtMs !== null && !Number.isNaN(disableAtMs) && Date.now() >= disableAtMs;
  const gateActive = (config?.enabled ?? true) && !hasExpired;

  if (!gateActive) {
    redirect("/");
  }

  return (
    <main className={styles.page}>
      <Cover seed="coming-soon" top={<NavWordmark />} className={styles.cover}>
        <NightSentence sub="We’re putting the finishing touches to it. Follow us on Instagram for the announcement.">
          {countdown(config?.disableAt, new Date())}
        </NightSentence>
        <NightActions>
          <LinkButton href="https://www.instagram.com/manchestergents/">Follow @manchestergents</LinkButton>
        </NightActions>
        {showAdminAccess ? (
          <Note title="Admin access" className={styles.admin}>
            <p>Sign in as an admin to preview the full site and switch the coming-soon page off.</p>
            <p>
              <Link href="/login?admin=1">Go to admin sign in</Link>
            </p>
          </Note>
        ) : null}
      </Cover>
    </main>
  );
}
