#!/usr/bin/env bash

# Two trains are open at the same time. Train 1 carries PR A and PR C. Train 2 carries PR B and PR D.
# PR B conflicts with PR A, so once train 1 merges, train 2 conflicts with the base branch and recall must call it back.
# Checks that train 2 is closed and its branch deleted, and that PR D, which did nothing wrong, boards again and merges.
# PR B conflicts for real, so it must stay open.
# Usage: scripts/scenario-recall-deploy-train.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)
pullRequestA=$(createPullRequest "changes/recall-$randomId.md" "Version of PR A $randomId")
pullRequestB=$(createPullRequest "changes/recall-$randomId.md" "Version of PR B $randomId")
pullRequestC=$(createPullRequest "changes/recall-c-$randomId.md" "Independent PR C $randomId")
pullRequestD=$(createPullRequest "changes/recall-d-$randomId.md" "Independent PR D $randomId")

waitUntilMergeable "$pullRequestA" "$pullRequestB" "$pullRequestC" "$pullRequestD"
stopIfFailed

labelPullRequests "$pullRequestA" "$pullRequestC"

expect "train 1 lists PR #$pullRequestA and PR #$pullRequestC" 300 trainBranchListing "$pullRequestA" "$pullRequestC"
stopIfFailed

firstTrainBranch=$(trainBranchListing "$pullRequestA" "$pullRequestC")
firstTrainNumber=$(trainPullRequestNumber "$firstTrainBranch")

labelPullRequests "$pullRequestB" "$pullRequestD"

expect "train 2 lists PR #$pullRequestB and PR #$pullRequestD" 300 trainBranchListing "$pullRequestB" "$pullRequestD"
stopIfFailed

secondTrainBranch=$(trainBranchListing "$pullRequestB" "$pullRequestD")
secondTrainNumber=$(trainPullRequestNumber "$secondTrainBranch")

expectOutput "train 1 is merged" 1800 MERGED pullRequestState "$firstTrainNumber"
expectOutput "train 2 is closed, not merged" 900 CLOSED pullRequestState "$secondTrainNumber"
expect "train 2 branch $secondTrainBranch is deleted" 300 isBranchGone "$secondTrainBranch"
expectOutput "PR #$pullRequestA is merged" 300 MERGED pullRequestState "$pullRequestA"
expectOutput "PR #$pullRequestC is merged" 300 MERGED pullRequestState "$pullRequestC"
expectOutput "PR #$pullRequestD is merged, so recall did not leave it behind" 1800 MERGED pullRequestState "$pullRequestD"
expect "PR #$pullRequestB conflicts with $baseBranch" 300 isConflicting "$pullRequestB"
expectOutput "PR #$pullRequestB stays open" 0 OPEN pullRequestState "$pullRequestB"

finish
