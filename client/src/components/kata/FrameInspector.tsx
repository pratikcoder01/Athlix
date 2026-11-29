'use client';

type Frame = { timestamp: number; landmarks?: { visibility: number }[] | null; metrics?: { angles?: Record<string, number> } | null };
/** Displays existing observations only; never fills an absent angle with a score. */
export default function FrameInspector({ frames, currentTime }: { frames: Frame[]; currentTime: number }) {
  const sorted = frames.filter(f=>Number.isFinite(f.timestamp));
  const frame = sorted.reduce<Frame | undefined>((best,f)=>!best || Math.abs(f.timestamp-currentTime)<Math.abs(best.timestamp-currentTime)?f:best,undefined);
  const visible = frame?.landmarks?.filter(p=>Number.isFinite(p.visibility)&&p.visibility>=.8).length ?? 0;
  function download() {
    const report = { schemaVersion:1, kind:'observed-pose-analysis', frames:sorted, limitations:['Landmark visibility is not technique accuracy','Monocular estimates are camera dependent','Not force, injury prediction or official judging'], retention:'Downloaded locally by user; no new server persistence' };
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='athlix-pose-observations.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="my-5 rounded-xl border border-border p-4" aria-label="Current pose observations"><div className="flex flex-wrap items-center justify-between gap-4"><h3 className="font-bold">Frame observations · {frame?.timestamp.toFixed(2) ?? 'unavailable'}s</h3><button onClick={download} className="min-h-11 rounded border border-border-strong px-4 py-2 focus-visible:outline-2 focus-visible:outline-accent">Download analysis observations</button></div><p className="mt-3 text-sm text-text-secondary">{visible} / {frame?.landmarks?.length ?? 0} landmarks at visibility ≥ 0.8. Visibility is an observation indicator, not recognition accuracy. Use a fixed camera, clear lighting and whole-body framing.</p><dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">{Object.entries(frame?.metrics?.angles ?? {}).map(([joint,value])=><div key={joint}><dt className="text-sm text-text-secondary">{joint.replaceAll('_',' ')}</dt><dd className="font-mono">{Number.isFinite(value)?value.toFixed(1)+'°':'Unobserved'}</dd></div>)}</dl>{!frame?.landmarks && <p className="mt-3">Pose not observed in this sample; no inferred angle is supplied.</p>}</section>;
}
