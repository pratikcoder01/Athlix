import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('angle_evaluation', Path(__file__).resolve().parents[1] / 'evaluation/evaluate.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

def row(**changes):
    return dict(permission_ref='synthetic-unit-fixture', person_id='fictional-a', split='test', human_angle_deg='90', predicted_angle_deg='100', **changes)

class EvaluationWorkflowTests(unittest.TestCase):
    def test_actual_error_and_missing_observations_are_separate(self):
        missing = row(); missing['predicted_angle_deg'] = ''
        result = module.evaluate([row(), missing])
        self.assertEqual(result['mean_absolute_error_deg'], 10)
        self.assertEqual(result['test_observations'], 1)
        self.assertEqual(result['unobserved_rows_all_splits'], 1)

    def test_permission_and_person_split_are_required(self):
        missing = row(); missing['permission_ref'] = ''
        with self.assertRaises(ValueError): module.evaluate([missing])
        other = row(); other['split'] = 'train'
        with self.assertRaises(ValueError): module.evaluate([row(), other])

    def test_nonfinite_values_rejected_and_empty_test_metric_not_fabricated(self):
        invalid = row(); invalid['predicted_angle_deg'] = 'NaN'
        with self.assertRaises(ValueError): module.evaluate([invalid])
        self.assertIsNone(module.evaluate([])['mean_absolute_error_deg'])
