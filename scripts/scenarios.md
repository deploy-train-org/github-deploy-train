# Deploy train scenarios

Each scenario creates real branches and PRs, so run it only against a test repository.
Run one at a time, since they share the labels and the trains. Each one refuses to start while labeled PRs or open trains exist, and it closes what it left open when it ends.

The columns say what is set up, what must happen and what must not.

| Scenario | Situation | Must happen | Must not happen |
|---|---|---|---|
| `scenario-single-pull-request.sh` | One PR is labeled ready | Auto merge is enabled on the PR itself, the PR merges, no run fails | A train lists it, the PR is marked as on a train |
| `scenario-deploy-train.sh [2-10]` | Several PRs are labeled together | One train lists exactly them, titled and targeted right, with auto merge and one merge commit per PR. Each PR is marked as on a train. The train and every PR merge | A second train lists them, a stranger PR rides along, a run fails |
| `scenario-merge-conflict.sh` | Two PRs conflict with each other and a third is independent | The independent PR rides a train with exactly one of the two. Exactly one of the two merges and the other stays open and conflicting | Both conflicting PRs on one train, a run fails |
| `scenario-unmergeable-does-not-block.sh` | A PR conflicts with the base branch and an independent PR is labeled with it | The independent PR boards alone and merges | The conflicting PR boards, has auto merge or is marked as on a train, the independent PR waits for it |
| `scenario-label-immediately.sh` | PRs are labeled right after they open, before GitHub computes the mergeability | Every PR boards and merges | A PR is left behind with no train and no auto merge |
| `scenario-late-arrival.sh` | Two PRs board a train and two more are labeled while it still waits to merge | The late PRs board a second train, apart from the first. All four merge | A train mixes early and late PRs |
| `scenario-overflow.sh [n above 10]` | More PRs are labeled together than a train carries | No train carries more than 10 PRs and every PR boards and merges | A train above the limit, a PR that never boards |
| `scenario-decouple-deploy-train.sh` | Four PRs board one train and validate fails only when PR A and PR B are together | The failed train closes and its branch goes away. Decoupled trains are titled with their position. Every PR merges and A and B never share a merged train. A last PR removes the pair files | The failed train merges |
| `scenario-merge-queue-failure.sh` | Several PRs (four by default, more than a train carries with a quantity argument) board trains and the deploy of any merge group with PR A, the only defective PR, fails inside the merge queue | The failed train closes and its branch goes away. Decoupled trains carry the rest and every PR but A merges. PR A stays open | The failed train merges, PR A reaches the base branch, a PR waits forever |
| `scenario-recall-deploy-train.sh` | Two trains are open and the first merges, which makes the second conflict with the base branch | The second train closes and its branch goes away. PR D, which did nothing wrong, boards again and merges. PR B conflicts for real and stays open | PR D left behind with no one to board it again |
| `scenario-clear-labels.sh` | A PR merges and another is closed with both labels | Both labels leave each PR. A reopened PR does not board by itself | A label stays on a PR that is no longer open |

## Not covered

- Trains to the `qa` branch, which has a smaller limit per train.
- `max-wait-minutes` above zero.
- A PR that receives a new commit after it boarded.
- A manual run of the workflows with `workflow_dispatch`.

## Order

Run them in the order of the table. The first ones are the cheapest and show whether the base works.
