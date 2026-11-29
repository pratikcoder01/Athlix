// Browser-local fixtures; pure bracket policy has no transport or database imports.
import { generateSingleElimination, advanceWinners, type SafeBracket } from '../../../server/src/utils/tournamentPolicy';
export const roster = ['Ari', 'Blair', 'Casey', 'Dev', 'Emery', 'Fin', 'Gray', 'Harper'].map((name, i) => ({ id: (i + 1).toString(16).padStart(24, '0'), name: `${name} (sample)` }));
export function newBracket(count = 5) {
  if (!Number.isInteger(count) || count < 2 || count > roster.length) throw Error('Choose 2–8 sample entrants');
  return generateSingleElimination(roster.slice(0, count).map(p => p.id));
}
export function chooseWinner(tree: SafeBracket, round: number, match: number, id: string, expectedVersion: number, version: number) {
  if (version !== expectedVersion) throw Error('This sample result is stale. Review the current bracket.');
  const next: SafeBracket = structuredClone(tree);
  const item = next.rounds[round]?.matches[match];
  if (!item || item.winner || [item.p1, item.p2].some(p => ['BYE', 'TBD'].includes(p)) || ![item.p1, item.p2].includes(id)) throw Error('Choose an undecided match with two ready athletes.');
  item.winner = id; item.score = 'Sample result'; return advanceWinners(next);
}
export function jointAngle(a: number[], b: number[], c: number[]) {
  if ([a,b,c].some(p => p.length !== 2 || p.some(v => !Number.isFinite(v)))) throw Error('Finite 2D coordinates required');
  const u = [a[0]-b[0],a[1]-b[1]], v = [c[0]-b[0],c[1]-b[1]];
  const length = Math.hypot(...u)*Math.hypot(...v); if (length < 1e-8) throw Error('Collapsed limb');
  return Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/length)))*180/Math.PI;
}
export const frames = Array.from({ length: 21 }, (_, i) => {
  const phase = i / 20, shoulder = [100,80], elbow = [70,140];
  const wrist = [30+110*phase, 130-40*Math.sin(phase*Math.PI)];
  return { timestamp: i/10, shoulder, elbow, wrist, angle: jointAngle(shoulder,elbow,wrist), visibility: 0.95, source: 'authored synthetic geometry; not model inference' };
});
