#!/usr/bin/env bash

# Two PRs conflict with each other and a third one does not conflict with anything.
# The train must board the third PR with one of the two, and never with both of them.
# Waits for the depart runs of the three PRs to finish and then checks the branches.
# Usage: scripts/scenario-merge-conflict.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
first=$(createPullRequest "changes/conflict-$randomId.md" "First version $randomId")
second=$(createPullRequest "changes/conflict-$randomId.md" "Second version $randomId")
independent=$(createPullRequest "changes/independent-$randomId.md" "Independent PR $randomId")

waitUntilMergeable "$first" "$second" "$independent"

since=$(sinceNow)

labelPullRequest "$first"
labelPullRequest "$second"
labelPullRequest "$independent"

# Succeeds when the independent PR boarded on a train or has auto merge on its own.
independentBoarded()
{
    trainBranchListing "$independent" || hasAutoMerge "$independent"
}

expect "depart runs of PR #$first, #$second and #$independent completed" 600 departRunsCompleted "$since" "$first" "$second" "$independent"
expect "PR #$independent boarded" 60 independentBoarded
expectNot "no train lists both conflicting PRs" trainBranchListing "$first" "$second"

finish
