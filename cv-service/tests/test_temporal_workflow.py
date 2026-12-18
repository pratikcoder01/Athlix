"""Numeric software fixtures, not a permissioned athlete benchmark."""
import unittest
import tempfile
import json
from pathlib import Path
from evaluation.temporal import features, split, validate, train, evaluate, ingest


class TemporalWorkflowTests(unittest.TestCase):
    def test_ingestion_checks_local_provenance_and_paths(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            item = {'athleteId': 'pseudonym', 'sessionId': 'session', 'permissionReference': 'numeric-fixture', 'path': 'draft.json'}
            draft = {'schemaVersion': 1, 'metricVersion': 'vision-2d-body-v1', 'reviewStatus': 'unreviewed',
                     'permissionReference': 'numeric-fixture', 'kata': 'Unit fixture', 'associationVariant': 'test', 'source': 'numeric only', 'modelVersion': 'test', 'cameraView': 'front',
                     'frames': [{'timestamp': 0, 'features': [.2] * 4}, {'timestamp': 100, 'features': [.4] * 4}],
                     'annotations': [{'start': 0, 'end': 100, 'techniqueId': 'unknown'}]}
            (root / 'draft.json').write_text(json.dumps(draft), encoding='utf-8')
            self.assertEqual(len(ingest([item], root)), 1)
            with self.assertRaises(ValueError):
                ingest([{**item, 'path': '../outside.json'}], root)
            with self.assertRaises(ValueError):
                ingest([{**item, 'permissionReference': 'different'}], root)
    def rows(self):
        return [{'athleteId': person, 'sessionId': person + label, 'permissionReference': 'numeric-unit-test',
                 'label': label, 'features': [value] * 64} for person in ['a', 'b', 'c', 'd', 'e']
                for label, value in [('arm-motion', .2), ('leg-motion', .8)]]

    def test_split_has_no_athlete_leakage_and_is_reproducible(self):
        rows = split(self.rows())
        validate(rows)
        self.assertEqual(rows, split(self.rows()))
        self.assertEqual({r['split'] for r in rows}, {'train', 'validation', 'test'})
        rows.append({**rows[0], 'split': 'test' if rows[0]['split'] != 'test' else 'train'})
        with self.assertRaises(ValueError):
            validate(rows)

    def test_feature_order_is_temporal_and_invalid_samples_rejected(self):
        vector = features([{'timestamp': 0, 'features': [0] * 4}, {'timestamp': 100, 'features': [1] * 4}])
        self.assertEqual(len(vector), 64)
        self.assertEqual(vector[:4], [0] * 4)
        self.assertEqual(vector[-4:], [1] * 4)
        with self.assertRaises(ValueError):
            features([{'timestamp': 0, 'features': [0] * 4}] * 2)

    def test_offline_export_stays_disabled_and_evaluation_reports_rejection(self):
        rows = split(self.rows())
        model = train(rows, .1)
        self.assertFalse(model['enabledForLive'])
        result = evaluate(rows, model, 'test')
        self.assertIn('confusionMatrix', result)
        self.assertIn('f1', result['perClass']['arm-motion'])
        self.assertGreaterEqual(result['meanInferenceMs'], 0)
        self.assertEqual(result['acceptedCoverage'], 1)
        rows.append({**next(r for r in rows if r['split'] == 'test'), 'label': 'unknown', 'features': [.5] * 64})
        self.assertGreater(evaluate(rows, model, 'test')['rejectionCoverage'], 0)
        with self.assertRaises(ValueError):
            split(self.rows()[:2])
