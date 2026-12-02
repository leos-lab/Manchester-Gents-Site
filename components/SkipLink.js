'use client';

// "Skip to the page" for keyboard users: the first Tab stop on every page.
// Pages put the nav inside their cover, so this goes to the page's heading
// (or its <main>) rather than relying on an id every page would need.
export default function SkipLink() {
  function skip(e) {
    const main = document.querySelector('main');
    const target = main?.querySelector('h1') || main;
    if (!target) return;
    e.preventDefault();
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus();
    target.scrollIntoView({ block: 'start' });
  }
  return (
    <a href="#main" className="skipLink" onClick={skip}>
      Skip to the page
    </a>
  );
}
