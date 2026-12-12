#!/usr/bin/env bash

# Two PRs board a train and two more are labeled while that train is still waiting to merge.
# The late PRs must board a second train of their own and must not join the first one, since it already departed.
# Checks that the trains do not mix early and late PRs and that every PR ends merged.
# Usage: scripts/scenario-late-arrival.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
earlyFirst=$(createPullRequest "changes/late-early-1-$randomId.md" "Early PR 1 $randomId")
earlySecond=$(createPullRequest "changes/late-early-2-$randomId.md" "Early PR 2 $randomId")
lateFirst=$(createPullRequest "changes/late-late-1-$randomId.md" "Late PR 1 $randomId")
lateSecond=$(createPullRequest "changes/late-late-2-$randomId.md" "Late PR 2 $randomId")

waitUntilMergeable "$earlyFirst" "$earlySecond" "$lateFirst" "$lateSecond"
stopIfFailed

labelPullRequests "$earlyFirst" "$earlySecond"

expect "the first train lists the early PRs" 300 trainBranchListing "$earlyFirst" "$earlySecond"
stopIfFailed

firstTrainBranch=$(trainBranchListing "$earlyFirst" "$earlySecond")

labelPullRequests "$lateFirst" "$lateSecond"

expect "a second train lists the late PRs" 300 trainBranchListing "$lateFirst" "$lateSecond"
stopIfFailed

secondTrainBranch=$(trainBranchListing "$lateFirst" "$lateSecond")

expectNot "the late PRs did not board the first train" test "$firstTrainBranch" = "$secondTrainBranch"
expect "the first train still carries exactly the early PRs" 0 trainHasSize "$firstTrainBranch" 2
expect "the second train carries exactly the late PRs" 0 trainHasSize "$secondTrainBranch" 2
expectNot "no train lists an early PR with a late PR" trainBranchListing "$earlyFirst" "$lateFirst"
expectNot "no train lists the other early PR with the other late PR" trainBranchListing "$earlySecond" "$lateSecond"

for number in "$earlyFirst" "$earlySecond" "$lateFirst" "$lateSecond"
do
    expectOutput "PR #$number is merged" 3600 MERGED pullRequestState "$number"
done

finish
