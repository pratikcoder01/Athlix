# Permissioned angle evaluation workflow

Follow `docs/AI_EVALUATION.md` before collection. Keep permission records and raw
clips outside Git. Each clip needs a checksum, permission/retention reference,
person/session identifiers, fixed model/runtime manifest and camera protocol.
Independent qualified annotators should record angles and disagreement; do not
call a single ambiguous annotation unquestionable ground truth.

CSV columns: `permission_ref,person_id,split,human_angle_deg,predicted_angle_deg`.
Use stable pseudonyms and person-disjoint `train`, `validation`, `test` splits.
An empty prediction records an unobserved sample; never replace it with zero.
Run `python evaluation/evaluate.py consented-observations.csv` from cv-service.
The command reports held-out mean absolute angle error and missing observations,
rejecting missing permission references, person leakage and nonfinite values.
Permission-reference presence is not legal verification of the permission itself.

Report total clips/participants, exclusions by reason, camera/lighting groups,
annotation disagreement, confidence intervals and failures alongside this metric.
This script is an evaluation aid, not a completed benchmark. Its unit fixtures
measure only software behavior. No accuracy, official scoring, injury or coaching
benefit claim follows from successful script execution.
