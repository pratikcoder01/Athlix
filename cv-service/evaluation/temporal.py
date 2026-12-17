"""Offline, consent-referenced temporal centroid baseline. Never enabled in live UI.

No shipped dataset, learned artifact or measured human performance is implied.
Uses only Python's standard library; raw videos are not ingested.
"""
import argparse
import hashlib
import json
import math
import statistics
import time
from pathlib import Path

VERSION = 'vision-2d-body-v1'


def load(path):
    if path.stat().st_size > 10_000_000:
        raise ValueError('Input is limited to 10 MB')
    return json.loads(path.read_text(encoding='utf-8'))


def features(frames):
    if not 2 <= len(frames) <= 600:
        raise ValueError('Use 2..600 feature samples')
    last = -1
    for frame in frames:
        stamp, vector = frame['timestamp'], frame['features']
        if not math.isfinite(stamp) or stamp < 0 or not last < stamp <= 900000:
            raise ValueError('Monotonic bounded timestamps required')
        if len(vector) != 4 or any(not math.isfinite(v) or not 0 <= v <= 1 for v in vector):
            raise ValueError('Four normalized joint angles required')
        last = stamp
    # Fixed temporal resampling retains trajectory order, independent of rate.
    result, j = [], 0
    for i in range(16):
        stamp = frames[0]['timestamp'] + i / 15 * (last - frames[0]['timestamp'])
        while j + 1 < len(frames) - 1 and frames[j + 1]['timestamp'] < stamp:
            j += 1
        a, b = frames[j], frames[j + 1]
        alpha = (stamp - a['timestamp']) / (b['timestamp'] - a['timestamp'])
        result.extend(x + alpha * (y - x) for x, y in zip(a['features'], b['features']))
    return result


def ingest(manifest, root):
    records = []
    if not isinstance(manifest, list) or not 1 <= len(manifest) <= 10000:
        raise ValueError('Manifest must contain 1..10000 explicit consented recordings')
    for item in manifest:
        if any(not str(item.get(k, '')).strip() for k in ('athleteId', 'sessionId', 'permissionReference', 'path')):
            raise ValueError('Pseudonymous athlete/session/permission/path required')
        path = (root / item['path']).resolve()
        if not path.is_relative_to(root.resolve()):
            raise ValueError('Reference paths must remain inside dataset directory')
        draft = load(path)
        if draft.get('schemaVersion') != 1 or draft.get('metricVersion') != VERSION or draft.get('reviewStatus') != 'unreviewed':
            raise ValueError('Use the local unreviewed draft schema; review must be independent')
        if draft.get('permissionReference') != item['permissionReference']:
            raise ValueError('Permission provenance mismatch')
        if any(not isinstance(draft.get(k), str) or not 1 <= len(draft[k].strip()) <= limit for k, limit in [('kata', 80), ('associationVariant', 120), ('source', 300), ('modelVersion', 80)]):
            raise ValueError('Reference provenance metadata required')
        if draft.get('cameraView') not in ('front', 'side', 'oblique'):
            raise ValueError('Reference camera view required')
        if draft.get('athletePseudonym', item['athleteId']) != item['athleteId'] or draft.get('sessionId', item['sessionId']) != item['sessionId']:
            raise ValueError('Athlete/session provenance mismatch')
        features(draft['frames'])
        if not isinstance(draft.get('annotations'), list) or len(draft['annotations']) > 100:
            raise ValueError('At most 100 explicit annotations per recording')
        previous_start = -1
        for annotation in draft['annotations']:
            start, end, label = annotation['start'], annotation['end'], annotation['techniqueId']
            if not 0 <= start < end <= draft['frames'][-1]['timestamp'] or not isinstance(label, str) or not 1 <= len(label) <= 80:
                raise ValueError('Invalid technique boundary/label')
            if start < previous_start:
                raise ValueError('Annotations must be ordered')
            previous_start = start
            segment = [f for f in draft['frames'] if start <= f['timestamp'] <= end]
            records.append({'athleteId': item['athleteId'], 'sessionId': item['sessionId'],
                            'permissionReference': item['permissionReference'], 'label': label,
                            'features': features(segment), 'sourceSha256': hashlib.sha256(path.read_bytes()).hexdigest()})
            if len(records) > 10000:
                raise ValueError('One ingestion batch is limited to 10000 annotated segments')
    if not records:
        raise ValueError('No annotated movements; annotate actual recording boundaries first')
    return records


def split(records):
    athletes = sorted({r['athleteId'] for r in records}, key=lambda p: hashlib.sha256(('athlix-split-v1:' + p).encode()).hexdigest())
    if len(athletes) < 3:
        raise ValueError('At least three distinct athletes needed; no clip-level random split')
    train = max(1, min(len(athletes) - 2, int(len(athletes) * .6)))
    validation = max(1, int(len(athletes) * .2))
    assignments = {p: 'train' if i < train else 'validation' if i < train + validation else 'test' for i, p in enumerate(athletes)}
    return [{**r, 'split': assignments[r['athleteId']]} for r in records]


def validate(records):
    people, sessions = {}, {}
    for r in records:
        if not r.get('permissionReference') or not r.get('athleteId') or not r.get('sessionId') or r.get('split') not in ('train', 'validation', 'test'):
            raise ValueError('Explicit permission, athlete, session and split required')
        if r['athleteId'] in people and people[r['athleteId']] != r['split']:
            raise ValueError('Athlete leakage across splits')
        if r['sessionId'] in sessions and sessions[r['sessionId']] != (r['athleteId'], r['split']):
            raise ValueError('Session identity/split conflict')
        people[r['athleteId']], sessions[r['sessionId']] = r['split'], (r['athleteId'], r['split'])
        if len(r['features']) != 64 or any(not math.isfinite(v) or not 0 <= v <= 1 for v in r['features']):
            raise ValueError('Invalid resampled trajectory')


def train(records, rejection_distance):
    validate(records)
    if not math.isfinite(rejection_distance) or not 0 < rejection_distance <= 8:
        raise ValueError('Explicit validation-selected rejection distance required')
    grouped = {}
    for row in records:
        if row['split'] == 'train' and row['label'] != 'unknown':
            grouped.setdefault(row['label'], []).append(row['features'])
    if len(grouped) < 2:
        raise ValueError('At least two labeled classes needed in training athletes')
    return {'schemaVersion': 1, 'metricVersion': VERSION, 'method': 'temporal-centroid-offline-v1',
            'enabledForLive': False, 'rejectionDistance': rejection_distance,
            'classes': {label: [statistics.mean(column) for column in zip(*rows)] for label, rows in sorted(grouped.items())},
            'limitations': 'Research baseline only. No review authority, calibrated confidence or coaching validity.'}


def predict(model, vector):
    distances = [(math.dist(vector, center), label) for label, center in model['classes'].items()]
    distance, label = min(distances)
    return label if distance <= model['rejectionDistance'] else 'unknown'


def evaluate(records, model, selected_split):
    validate(records)
    rows = [r for r in records if r['split'] == selected_split]
    if not rows:
        raise ValueError('Selected held-out split is empty')
    labels = sorted(set(model['classes']) | {r['label'] for r in rows} | {'unknown'})
    confusion = {a: {b: 0 for b in labels} for a in labels}
    latencies = []
    for row in rows:
        start = time.perf_counter()
        guess = predict(model, row['features'])
        latencies.append((time.perf_counter() - start) * 1000)
        confusion[row['label']][guess] += 1
    per_class = {}
    for label in labels:
        tp = confusion[label][label]
        predicted, actual = sum(confusion[a][label] for a in labels), sum(confusion[label].values())
        precision, recall = tp / predicted if predicted else 0, tp / actual if actual else 0
        per_class[label] = {'precision': precision, 'recall': recall, 'f1': 2 * precision * recall / (precision + recall) if precision + recall else 0, 'support': actual}
    rejected = sum(confusion[a]['unknown'] for a in labels)
    return {'evaluationSplit': selected_split, 'athletes': len({r['athleteId'] for r in rows}), 'observations': len(rows),
            'perClass': per_class, 'confusionMatrix': confusion, 'rejectionCoverage': rejected / len(rows),
            'acceptedCoverage': 1 - rejected / len(rows), 'meanInferenceMs': statistics.mean(latencies),
            'latencyEnvironment': 'Offline Python centroid only; excludes camera/pose inference and browser runtime',
            'limitations': 'No confidence calibration, injury assessment or official judging validation; report annotation disagreement and camera subgroups separately.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['ingest', 'split', 'validate', 'train', 'evaluate'])
    parser.add_argument('input', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--model', type=Path)
    parser.add_argument('--distance', type=float)
    parser.add_argument('--split', choices=['validation', 'test'], default='test')
    args = parser.parse_args()
    data = load(args.input)
    if args.command == 'ingest':
        result = ingest(data, args.input.parent)
    elif args.command == 'split':
        result = split(data)
    elif args.command == 'validate':
        validate(data)
        result = {'valid': True, 'records': len(data)}
    elif args.command == 'train':
        if args.distance is None:
            parser.error('--distance must be selected using validation athletes, never the test set')
        result = train(data, args.distance)
    else:
        if not args.model:
            parser.error('--model required')
        result = evaluate(data, load(args.model), args.split)
    text = json.dumps(result, indent=2, allow_nan=False)
    if args.output:
        args.output.write_text(text + '\n', encoding='utf-8')
    else:
        print(text)


if __name__ == '__main__':
    main()
