"""Aggregate consented human-angle comparisons; never report classifier accuracy."""
import argparse
import csv
import json
import math
from pathlib import Path

def evaluate(rows):
    people = {}
    errors = []
    excluded = 0
    for row in rows:
        if not row.get('permission_ref', '').strip():
            raise ValueError('Every observation requires a permission reference')
        person, split = row.get('person_id'), row.get('split')
        if not person or split not in ('train', 'validation', 'test'):
            raise ValueError('Person identifier and explicit split required')
        if person in people and people[person] != split:
            raise ValueError('Person leakage across evaluation splits')
        people[person] = split
        truth = float(row['human_angle_deg'])
        if not math.isfinite(truth) or not 0 <= truth <= 180:
            raise ValueError('Human angle must be finite and bounded')
        if not row.get('predicted_angle_deg', '').strip():
            excluded += 1
            continue
        prediction = float(row['predicted_angle_deg'])
        if not math.isfinite(prediction) or not 0 <= prediction <= 180:
            raise ValueError('Predicted angle must be finite and bounded')
        if split == 'test':
            errors.append(abs(prediction-truth))
    return {'metric': 'held-out angle mean absolute error in degrees', 'test_observations': len(errors),
            'mean_absolute_error_deg': sum(errors)/len(errors) if errors else None,
            'unobserved_rows_all_splits': excluded, 'total_rows': len(rows),
            'limits': 'Not technique accuracy or coaching usefulness. Human annotation disagreement, camera subgroups and uncertainty intervals require separate reporting.'}

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('csv_file', type=Path)
    args = parser.parse_args()
    with args.csv_file.open(newline='', encoding='utf-8') as source:
        print(json.dumps(evaluate(list(csv.DictReader(source))), indent=2))
