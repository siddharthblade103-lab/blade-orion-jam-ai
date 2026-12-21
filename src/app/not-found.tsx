import Link from "next/link";

export default function NotFound() {
  return (
    <main className="demo-shell not-found-page">
      <p className="eyebrow">A little detour</p>
      <h1>This page isn’t part of the Jam.</h1>
      <p>The address may be out of date. Head back and open a current invite link.</p>
      <Link className="button button-primary" href="/">Back to Jams <span aria-hidden="true">→</span></Link>
    </main>
  );
}
