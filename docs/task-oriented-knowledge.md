# Task-oriented knowledge structures

## Product contract

New generated assets use six public card types:

- `framework`: an overview of an ordered method;
- `step`: one independently usable action under a framework;
- `guide`: one coherent standalone recommendation set;
- `collection`: source framing for related questions;
- `question`: a practice question whose source supplied no answer;
- `qa`: a question paired only with the answer supplied by the source.

The generated hierarchy is limited to one parent plus ordered children. Frameworks contain steps; collections contain questions or Q&A cards; guides remain standalone. Historical flat cards load as internal `legacy` assets and are not falsely presented as newly classified.

Question cards use `answer_status=not_provided` and store no answer text. Q&A cards use `answer_status=source_provided` and require non-empty question and answer evidence references. The system does not generate interview answers.

## Review boundary

One source generation set creates one review task. The task is the unit of work shown in the queue, while every card retains its own decision, revision, reviewer, timestamp and audit event.

Individual confirmation never confirms relatives. “Confirm eligible cards” is a server-side atomic action with optimistic task version checking. Cards with stale revisions, invalid hierarchy or evidence references, missing source answers, or referenced low/unknown-reliability evidence are excluded. Excluded cards remain available for focused individual review; OCR Regions are read-only diagnostic provenance and are not approval units.

A task becomes complete only when every active member is confirmed, edited-and-confirmed or rejected. Deleting a parent with active children requires an explicit `delete_set` or `detach_children` choice.

## Retrieval behavior

Retrieval detects, or accepts an explicit override for, `task_solving`, `practice` and `general` intent without rewriting the original query.

- Task solving boosts guides, steps, frameworks and source-provided Q&A.
- Practice boosts question and Q&A leaves.
- Overview wording can promote a framework and retain ordered-step navigation.
- At most two results from one parent group are admitted before other relevant groups, reducing collection crowding.

Searchable text includes type-appropriate grounded fields and the parent title. A question-only card contributes no answer content. Results expose type, answer status, parent context, evidence and source.

## Deterministic verification and non-goals

`evaluation/decomposition-golden.v1.json` contains four human-authored synthetic structures: Agent evaluation, role interview questions, interview Q&A and resume guidance. `evaluation/retrieval-golden.v1.json` contains labeled task, practice and overview queries.

Run:

```powershell
npm run evaluate:decomposition
npm run evaluate:retrieval
```

These suites are deterministic contract checks using fake providers. They do not claim live DeepSeek quality, live-source accuracy or population-level retrieval performance. The MVP does not provide manual hierarchy authoring, arbitrary reparenting, generated answers, spaced repetition or taxonomy administration.
