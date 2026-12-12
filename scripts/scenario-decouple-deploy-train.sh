#!/usr/bin/env bash

# Four PRs board one train that fails to validate only when two of them are together.
# PR A adds a test that fails when the file of PR B exists. Each passes alone, so decouple must split the train.
# Checks that the failed train is closed and its branch is deleted, and that every PR ends merged.
# Usage: scripts/scenario-decouple-deploy-train.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)

testContent="import { existsSync } from 'node:fs';

it('does not meet the pair file of PR B', () => {
    const pairFile = new URL('../../../../changes/pair-$randomId.txt', import.meta.url);

    expect(existsSync(pairFile)).toBe(false);
});"

pullRequestA=$(createPullRequest ".github/actions/deploy-train/tests/pair-$randomId.test.mjs" "$testContent")
pullRequestB=$(createPullRequest "changes/pair-$randomId.txt" "Pair file $randomId")
pullRequestC=$(createPullRequest "changes/decouple-c-$randomId.md" "Plain PR C $randomId")
pullRequestD=$(createPullRequest "changes/decouple-d-$randomId.md" "Plain PR D $randomId")

numbers=("$pullRequestA" "$pullRequestB" "$pullRequestC" "$pullRequestD")

waitUntilMergeable "${numbers[@]}"

for number in "${numbers[@]}"
do
    labelPullRequest "$number"
done

failedTrainBranch=$(trainBranchName "${numbers[@]}")

expect "train branch $failedTrainBranch exists" 300 remoteBranchExists "$failedTrainBranch"

isBranchGone()
{
    ! remoteBranchExists "$1"
}

expect "failed train branch $failedTrainBranch is deleted" 900 isBranchGone "$failedTrainBranch"

for number in "${numbers[@]}"
do
    expect "PR #$number is merged" 1800 isPullRequestState "$number" MERGED
done

finish
