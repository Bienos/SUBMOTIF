# Set Maker learning / listening validation protocol (not executed)

Status: **protocol and tooling only. No human study has been run; no result in this repository comes from human data.**

## Questions
1. Can a listener who has done the Return lesson tell, unhinted, which of two real transitions has the lows leaving earlier? (`transfer_trials`, kind `repeat`)
2. Do the app's computational measures (Development chart lanes, chapter lanes, masking estimate) agree with listener judgements on rendered material? These are heuristics; agreement is an empirical question, not an assumption.
3. Does a person's marking of "kick / no kick / bass only" agree with the analyser's pulse flag? (Expected to disagree sometimes; the flag is never an instrument label.)

## Design (minimum)
- Controlled lessons (`controlled_lessons.rs`): exactly one voice differs between takes (verified bit-exact in tests), level policy stated per lesson.
- Negative controls: pairs with no real difference (identical takes, bass-only vs clap-only passages). The false-positive rate on controls is reported next to accuracy.
- Order randomised per presentation; both takes must be played before answering; "unsure" is always available and reported, never silently dropped.
- Level matching: RMS match is disclosed; loudness-matched and unmatched conditions are separate rows.
- Participants consent; data stays local; export is CSV only on the participant's action.

## CSV
`participant,item_id,condition,control,answer,correct` (see `tools/validation_metrics.py`). Run `python3 tools/validation_metrics.py results.csv`.

## Analysis
Accuracy per condition with Wilson 95% interval, unsure share, control false-positive rate. No significance claims below the pre-registered sample size (to be set by the owner before any study).

## Not covered / outstanding
Participant recruitment, ethics review where required, sample size, DJ-expert panel. These need people and are owner decisions.
