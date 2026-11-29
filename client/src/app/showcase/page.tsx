import Link from 'next/link';
import Navbar from '../../components/shared/Navbar';
import Footer from '../../components/shared/Footer';

export const metadata = { title: 'ATHLIX | Engineering showcase', description: 'Explainable karate training and club operations: architecture, public demo and measured engineering evidence.' };
const sections = [
  ['The problem', 'Practice records, attendance and tournament brackets often live in separate tools. A connected karate-club workflow is our product hypothesis; demand and coaching usefulness still need validation.'],
  ['The solution', 'ATHLIX connects private athlete records, coaching bookings, academy attendance and versioned tournament operations. The public demonstration uses fictional records isolated in browser memory.'],
  ['Explainable computer vision', 'MediaPipe landmarks feed explicit geometry and bounded movement heuristics. The private Python worker limits decoding and inference, rejects uncertain observations and deletes temporary media. The public sample uses authored geometry, not measured model output.'],
  ['Intended users', 'Athletes track practice, coaches manage authorized clients, academy owners maintain attendance and reviewed organizers manage karate divisions. Public signup grants athlete access only.'],
  ['Authentication and privacy', 'Firebase identity is verified by Express. Access tokens stay in memory; rotating refresh credentials use HttpOnly cookies behind a fixed auth proxy. Protected writes check current roles, ownership, sessions and record versions.'],
  ['Implemented, experimental and planned', 'Account workspaces and club/event operations have source and controlled integration coverage. Kata feedback is experimental. Public demo athletes, attendance and pose points are sample-only. Permissioned coach-labeled evaluation and customer interviews are next steps. Payments remain disabled.'],
  ['Engineering evidence', 'Baseline 6e31fb2 on 29 November 2026 passed 561 JavaScript tests, 37 Python tests, 40 accessibility cases and 560 branding viewport checks. Those dated results do not assert that later code passed or measure coaching accuracy.'],
  ['Known limits and roadmap', 'No force measurement, injury prediction, official judging score, 3D reconstruction or accuracy percentage is claimed. The focused next step is a supervised karate-club pilot with consented examples, human annotations and reviewed operations.'],
];

export default function Showcase() {
  return <><Navbar /><main className="mx-auto max-w-6xl px-5 pb-20 pt-32 text-text-primary sm:px-8">
    <p className="text-sm font-semibold uppercase tracking-widest text-accent">BUILDFEST 2026 · engineering showcase</p>
    <h1 className="mt-5 font-display text-4xl font-bold leading-tight sm:text-6xl">Explainable movement.<br />Useful club operations.</h1>
    <p className="mt-6 max-w-2xl text-lg text-text-secondary">Explore a karate-first prototype in three minutes, then inspect its architecture and evidence.</p>
    <div className="my-8 flex flex-wrap gap-3"><Link href="/demo" className="rounded-md bg-accent px-6 py-3 font-bold text-accent-ink">Open interactive demo</Link><a href="https://github.com/pratikcoder01/Athlix" className="rounded-md border border-border-strong px-6 py-3 font-semibold">Inspect GitHub source</a></div>
    <section className="my-12 rounded-2xl border border-border bg-surface p-6 sm:p-8"><h2 className="text-2xl font-bold">Architecture and data flow</h2><ol className="mt-6 grid gap-4 md:grid-cols-4">{['Next.js / React interface and fixed auth proxy','Express / Firebase identity and authorization','MongoDB / Socket.IO records and authorized refresh hints','Private FastAPI / MediaPipe bounded worker'].map(step=><li key={step} className="rounded-lg border border-border p-4">{step}</li>)}</ol><p className="mt-5 text-text-secondary">Consented video → authenticated proxy → private admission queue → bounded inference → heuristic report → temporary-media deletion. Public demo → browser memory → local rendering/download, independent of hosted inference.</p></section>
    <div className="grid gap-8 md:grid-cols-2">{sections.map(([title,body])=><section key={title} className="border-t border-border pt-6"><h2 className="text-2xl font-bold">{title}</h2><p className="mt-4 leading-relaxed text-text-secondary">{body}</p></section>)}</div>
    <section className="mt-12 border-t border-border pt-6"><h2 className="text-2xl font-bold">Evidence and attribution</h2><a className="mt-4 inline-block underline" href="https://github.com/pratikcoder01/Athlix/actions/runs/46261670382">Actual dated baseline CI</a><p className="mt-4 text-text-secondary">Existing contributor history is preserved in Git. This competition increment began 29 November 2026, independently of earlier development. The owner reports organizer approval and permissioned footage are available; approval reference and the actual clip have not yet been supplied for this package.</p><a className="mt-4 inline-block underline" href="https://github.com/pratikcoder01/Athlix/graphs/contributors">Contributor history</a></section>
  </main><Footer /></>;
}
