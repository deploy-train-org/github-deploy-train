#!/usr/bin/env bash

# Four PRs board one train that fails to validate only when two of them are together.
# PR A adds a test that fails when the file of PR B exists. Each passes alone, so decouple must split the train.
# Both files end up on the base branch, so the test only fails on a train branch and only for a few minutes.
# A last PR removes both files and the scenario waits for it, so the next scenario starts on a clean base branch.
# Checks that the failed train is closed and its branch is deleted, that PR A and PR B never merge on the same train and that every PR ends merged.
# Usage: scripts/scenario-decouple-deploy-train.sh

source "$(dirname "$0")/lib.sh"

prepareWorktree

randomId=$(newRandomId)

armedSeconds=1200
armedUntil=$(( ($(date +%s) + armedSeconds) * 1000 ))

testContent="import { existsSync } from 'node:fs';

it('does not meet the pair file of PR B on a train while armed', () => {
    const pairFile = new URL('../../../../changes/pair-$randomId.txt', import.meta.url);
    const isTrain = (process.env.GITHUB_HEAD_REF ?? '').startsWith('deploy-train-to-');
    const isArmed = Date.now() < $armedUntil;

    expect(isTrain && isArmed && existsSync(pairFile)).toBe(false);
});"

pullRequestA=$(createPullRequest ".github/actions/deploy-train/tests/pair-$randomId.test.mjs" "$testContent")
pullRequestB=$(createPullRequest "changes/pair-$randomId.txt" "Pair file $randomId")
pullRequestC=$(createPullRequest "changes/decouple-c-$randomId.md" "Plain PR C $randomId")
pullRequestD=$(createPullRequest "changes/decouple-d-$randomId.md" "Plain PR D $randomId")

numbers=("$pullRequestA" "$pullRequestB" "$pullRequestC" "$pullRequestD")

waitUntilMergeable "${numbers[@]}"
stopIfFailed

labelPullRequests "${numbers[@]}"

expect "a train lists the four PRs" 300 trainBranchListing "${numbers[@]}"
stopIfFailed

failedTrainBranch=$(trainBranchListing "${numbers[@]}")
failedTrainNumber=$(trainPullRequestNumber "$failedTrainBranch")

expect "failed train carried exactly the four PRs" 0 trainHasSize "$failedTrainBranch" 4
expectOutput "failed train PR $failedTrainNumber is closed, not merged" 900 CLOSED pullRequestState "$failedTrainNumber"
expect "failed train branch $failedTrainBranch is deleted" 300 isBranchGone "$failedTrainBranch"

for number in "${numbers[@]}"
do
    expectOutput "PR #$number is merged" 1800 MERGED pullRequestState "$number"
done

expect "PR #$pullRequestC merged on a decoupled train titled with its position" 0 titleIsDecoupled "$(mergedTrainNumberListing "$pullRequestC")"
expectNot "no merged train lists both PR #$pullRequestA and PR #$pullRequestB" trainBranchListingInState MERGED "$pullRequestA" "$pullRequestB"
expectNot "the failed train never merged" trainBranchListingInState MERGED "${numbers[@]}"

cleanup=$(createRemovalPullRequest ".github/actions/deploy-train/tests/pair-$randomId.test.mjs" "changes/pair-$randomId.txt")

waitUntilMergeable "$cleanup"
labelPullRequest "$cleanup"

expectOutput "the PR that removes the pair files is merged, which leaves the base branch clean" 1800 MERGED pullRequestState "$cleanup"

finish
